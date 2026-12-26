import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, posix, win32 } from "node:path";
import { after, test } from "node:test";
import { MIN_NPM, oldNpmReason } from "./launcher/contract.ts";
import { launcherPaths, packageDir, readState, serverScript, versionDir, writeState } from "./launcher/files.ts";
import { oldNpm } from "./launcher/npm.ts";
import { firstVersion, nodeCandidates, placeLauncher, registeredNode, stableNode, type NodeProbe } from "./launcher-install.ts";
import { VERSION } from "./prompt.ts";
import { nodeWarning, SAFE_NODE, safeMinimum, safeNode } from "./safe-node.ts";
import { startScript, viaLauncher } from "./via-launcher.ts";

const tmp = mkdtempSync(join(tmpdir(), "aigentrica-launcher-install-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

test("ADR D8: the stable Node paths, in order, on macOS, Linux and Windows", () => {
  assert.deepEqual(nodeCandidates("darwin", {}, "/casa"), [
    "/casa/.aigentrica/node/bin/node",
    "/casa/.volta/bin/node",
    "/casa/Library/Application Support/fnm/aliases/default/bin/node",
    "/casa/.fnm/aliases/default/bin/node",
    "/opt/homebrew/bin/node",
    "/usr/local/bin/node",
    "/usr/bin/node",
  ]);
  assert.deepEqual(nodeCandidates("linux", { VOLTA_HOME: "/v", FNM_DIR: "/f", XDG_DATA_HOME: "/d" }, "/casa").slice(1, 4), ["/v/bin/node", "/f/aliases/default/bin/node", "/d/fnm/aliases/default/bin/node"]);
  assert.deepEqual(nodeCandidates("win32", { NVM_SYMLINK: "C:\\nvm4w\\nodejs", ProgramFiles: "D:\\Programmi" }, "C:\\Users\\ada"), ["C:\\Users\\ada\\.aigentrica\\node\\node.exe", "C:\\nvm4w\\nodejs\\node.exe", "D:\\Programmi\\nodejs\\node.exe"]);
});

test("ADR D8: the first candidate with Node 22 or newer and npm next to its real binary, otherwise the Node in use", () => {
  const volta = "/casa/.volta/bin/node";
  const brew = "/opt/homebrew/bin/node";
  const real: Record<string, NodeProbe> = {
    [volta]: { execPath: "/casa/.volta/tools/image/node/26.12.1/bin/node", version: "26.12.1" },
    [brew]: { execPath: "/opt/homebrew/Cellar/node/26.12.1/bin/node", version: "26.12.1" },
    "/usr/bin/node": { execPath: "/usr/bin/node", version: "20.11.1" },
  };
  const npm = (exec: string) => posix.join(posix.dirname(exec), "..", "lib", "node_modules", "npm", "bin", "npm-cli.js");
  const pick = (files: string[]) =>
    stableNode({ platform: "darwin", env: {}, home: "/casa", execPath: "/casa/.nvm/versions/node/v26.12.1/bin/node", exists: (path) => files.includes(path), probe: (path) => real[path] });
  assert.deepEqual(pick([volta, npm(real[volta]!.execPath), brew, npm(real[brew]!.execPath)]), { node: volta, stable: true });
  assert.deepEqual(pick([volta, brew, npm(real[brew]!.execPath)]), { node: brew, stable: true }, "Volta without npm next to its Node: skipped");
  assert.deepEqual(pick(["/usr/bin/node", npm("/usr/bin/node")]), { node: "/casa/.nvm/versions/node/v26.12.1/bin/node", stable: false }, "Node 20: skipped");
  assert.deepEqual(pick([]), { node: "/casa/.nvm/versions/node/v26.12.1/bin/node", stable: false });
  const windows = stableNode({
    platform: "win32",
    env: { NVM_SYMLINK: "C:\\nvm4w\\nodejs" },
    home: "C:\\Users\\ada",
    execPath: "C:\\x\\node.exe",
    exists: (path) => path === "C:\\nvm4w\\nodejs\\node.exe" || path === win32.join("C:\\nvm4w\\nodejs", "node_modules", "npm", "bin", "npm-cli.js"),
    probe: () => ({ execPath: "C:\\nvm4w\\nodejs\\node.exe", version: "24.1.0" }),
  });
  assert.deepEqual(windows, { node: "C:\\nvm4w\\nodejs\\node.exe", stable: true });
});

test("SEC-161-23: the lowest safe version of each line; a line that is over is not safe, a newer one is", () => {
  for (const version of Object.values(SAFE_NODE)) assert.equal(safeNode(version), true);
  for (const version of ["22.23.9", "24.23.0", "26.15.0", "20.19.0", "25.9.0", "23.0.0"]) assert.equal(safeNode(version), false, version);
  for (const version of ["24.24.1", "26.16.0", "27.1.0"]) assert.equal(safeNode(version), true, version);
});

test("SEC-161-23: AIgentrica's own Node comes first, and below the safe minimum only when nothing else fits", () => {
  const own = "/casa/.aigentrica/node/bin/node";
  const volta = "/casa/.volta/bin/node";
  const npm = (exec: string) => posix.join(posix.dirname(exec), "..", "lib", "node_modules", "npm", "bin", "npm-cli.js");
  const pick = (version: string, others: string[] = []) => {
    const files = [own, ...others].flatMap((node) => [node, npm(node)]);
    return stableNode({ platform: "darwin", env: {}, home: "/casa", execPath: "/x/node", exists: (path) => files.includes(path), probe: (path) => ({ execPath: path, version: path === own ? version : "24.1.0" }) }).node;
  };
  assert.equal(pick("26.15.1", [volta]), own);
  assert.equal(pick("26.15.0", [volta]), volta);
  assert.equal(pick("26.15.0"), own);
});

/** A Node folder of this platform with an npm of that version. */
function nodeWith(npm: string): string {
  const dir = join(tmp, `node-${npm}`);
  const [exec, lib] = process.platform === "win32" ? [join(dir, "node.exe"), dir] : [join(dir, "bin", "node"), join(dir, "lib")];
  mkdirSync(join(lib, "node_modules", "npm", "bin"), { recursive: true });
  writeFileSync(join(lib, "node_modules", "npm", "bin", "npm-cli.js"), "");
  writeFileSync(join(lib, "node_modules", "npm", "package.json"), JSON.stringify({ version: npm }));
  return exec;
}

test("SEC-150-13: an npm older than the one with --include-attestations is recognised without starting it", async () => {
  assert.equal(oldNpm(nodeWith("10.9.9")), "10.9.9");
  assert.equal(oldNpm(nodeWith("11.11.0")), "11.11.0");
  assert.equal(oldNpm(nodeWith(MIN_NPM)), undefined);
  assert.equal(oldNpm(nodeWith("12.2.3")), undefined);
  assert.equal(oldNpm(join(tmp, "nessun-node")), undefined);
  // install then registers the global folder's server, and the state says why for the global command.
  const home = join(tmp, "casa-npm-vecchio");
  mkdirSync(launcherPaths(home).root, { recursive: true, mode: 0o700 });
  const first = await firstVersion(home, "10.9.9");
  assert.deepEqual([first.version, first.oldNpm], [undefined, "10.9.9"]);
  assert.equal(readState(launcherPaths(home)).inactive, oldNpmReason("10.9.9"));
});

/** A home with these versions installed and verified, as the update cycle leaves them. */
function homeWith(name: string, ...versions: string[]) {
  const paths = launcherPaths(join(tmp, name));
  const integrity = `sha512-${"A".repeat(86)}==`;
  const add = (version: string) => {
    const dir = versionDir(paths, version);
    mkdirSync(join(packageDir(dir), "dist", "mcp", "src"), { recursive: true, mode: 0o700 });
    writeFileSync(join(packageDir(dir), "package.json"), JSON.stringify({ name: "@aigentrica/mcp", version }));
    writeFileSync(serverScript(dir), "", { mode: 0o644 });
    writeFileSync(join(dir, "node_modules", ".package-lock.json"), JSON.stringify({ packages: { "node_modules/@aigentrica/mcp": { integrity } } }));
    const state = readState(paths);
    state.installed[version] = { integrity, commit: "c".repeat(40), logIndex: "1", installedAt: "2026-12-26T00:00:00.000Z", requires: 1 };
    writeState(paths, state);
  };
  mkdirSync(paths.root, { recursive: true, mode: 0o700 });
  versions.forEach(add);
  return { home: join(tmp, name), add };
}

test("install over an older version installs this one now; the same or a newer one stays (2.20.0 left the user at 2.19.0)", async () => {
  const none = () => assert.fail("no update cycle");
  const same = homeWith("casa-uguale", "2.13.0", VERSION);
  assert.deepEqual(await firstVersion(same.home, "", none), { version: VERSION, message: "already installed" });
  const newer = homeWith("casa-nuova", "999.0.0");
  assert.deepEqual(await firstVersion(newer.home, "", none), { version: "999.0.0", message: "already installed" });

  const older = homeWith("casa-vecchia", "2.13.0");
  writeFileSync(join(older.home, ".aigentrica", "config.json"), JSON.stringify({ autoUpdate: false }));
  const asked: unknown[] = [];
  const first = await firstVersion(older.home, "", async (options) => {
    asked.push([options.home, options.force, options.autoUpdate]);
    older.add(VERSION);
    return { installed: VERSION, message: `${VERSION} installed` };
  });
  assert.deepEqual(first, { version: VERSION, message: `${VERSION} installed` });
  assert.deepEqual(asked, [[older.home, true, true]], "without the wait, with the automatic update off too");
});

test("install over an older version that cannot be updated keeps it and says so; «up to date» is no failure", async () => {
  const { home } = homeWith("casa-tenuta", "2.13.0");
  assert.deepEqual(await firstVersion(home, "", async () => ({ message: "registry not reachable" })), { version: "2.13.0", message: "registry not reachable", kept: true });
  assert.deepEqual(await firstVersion(home, "", async () => ({ message: "up to date" })), { version: "2.13.0", message: "up to date" });
});

/** A built package with its launcher, as npm -g leaves it. */
function builtPackage(): string {
  const root = join(tmp, "globale", "@aigentrica", "mcp");
  const launcher = join(root, "dist", "mcp", "src", "launcher");
  mkdirSync(launcher, { recursive: true });
  for (const name of ["main.js", "bridge.js", "contract.js", "start.js", "main.d.ts", "bridge.test.js"]) writeFileSync(join(launcher, name), `// ${name}\n`, { mode: 0o644 });
  return root;
}

test("F150-07: install places start.mjs and the launcher's modules, private, then app.next while a launcher is there (ADR D4, D7)", () => {
  const paths = launcherPaths(join(tmp, "casa-place"));
  const root = builtPackage();
  assert.equal(placeLauncher(root, paths), "app");
  assert.deepEqual(readdirSync(join(paths.launcher, "app")).sort(), ["bridge.js", "contract.js", "main.js", "package.json"]);
  assert.equal(readFileSync(join(paths.launcher, "app", "package.json"), "utf8"), '{ "type": "module" }\n');
  assert.equal(readFileSync(startScript(paths), "utf8"), "// start.js\n");
  if (process.platform !== "win32") {
    for (const dir of [paths.root, paths.launcher, join(paths.launcher, "app")]) assert.equal(statSync(dir).mode & 0o777, 0o700, dir);
    for (const file of [startScript(paths), join(paths.launcher, "app", "main.js")]) assert.equal(statSync(file).mode & 0o777, 0o600, file);
  }
  assert.equal(placeLauncher(root, paths), "app.next");
  assert.deepEqual(readdirSync(paths.launcher).sort(), ["app", "app.next", "start.mjs"]);
  // Once start.mjs has gone past «app» (CR-150-01), a new install still waits in app.next.
  renameSync(join(paths.launcher, "app"), join(paths.launcher, "app-2"));
  rmSync(join(paths.launcher, "app.next"), { recursive: true });
  assert.equal(placeLauncher(root, paths), "app.next");
  rmSync(join(root, "dist", "mcp", "src", "launcher", "main.js"));
  assert.throws(() => placeLauncher(root, launcherPaths(join(tmp, "casa-vuota"))), /no launcher/);
});

test("F150-07 (ADR D9): the global aigentrica-mcp hands its commands to the launcher only when it has a version", () => {
  const home = join(tmp, "casa-via");
  const paths = launcherPaths(home);
  mkdirSync(paths.launcher, { recursive: true, mode: 0o700 });
  const seen = join(tmp, "argomenti.json");
  writeFileSync(startScript(paths), `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(seen)}, JSON.stringify(process.argv.slice(2)));\nprocess.exit(7);\n`);
  const global = "/usr/lib/node_modules/@aigentrica/mcp/dist/mcp/src/server.js";
  const env = {};
  assert.equal(viaLauncher(global, ["check", "--hook"], home, env), undefined, "no version installed yet: the command runs here");
  writeState(paths, { current: "2.13.0", invalid: {}, installed: { "2.13.0": { integrity: "sha512-x", commit: "a".repeat(40), logIndex: "1", installedAt: "2026-12-22T10:00:00.000Z", requires: 1 } } });
  assert.equal(viaLauncher(global, ["check", "--hook"], home, env), 7);
  assert.deepEqual(JSON.parse(readFileSync(seen, "utf8")), ["check", "--hook"]);
  const withLauncher = readState(paths);
  writeState(paths, { ...withLauncher, inactive: oldNpmReason("10.9.9") });
  assert.equal(viaLauncher(global, ["doctor"], home, env), undefined, "SEC-150-13: the version in use is the global one");
  writeState(paths, withLauncher);
  assert.equal(viaLauncher(global, ["doctor"], home, { AIGENTRICA_LAUNCHER: "1" }), undefined, "inside the launcher's child");
  for (const other of ["/home/ada/.npm/_npx/1/node_modules/@aigentrica/mcp/dist/mcp/src/server.js", "/lavoro/aigentrica/packages/mcp/src/server.ts", join(home, ".aigentrica", "versions", "2.13.0", "node_modules", "@aigentrica", "mcp", "dist", "mcp", "src", "server.js")])
    assert.equal(viaLauncher(other, ["doctor"], home, env), undefined, other);
});

test("SEC-161-23: the version to reach is the minimum of the same line, or of the next for a line that is over", () => {
  assert.equal(safeMinimum("22.12.0"), SAFE_NODE[22]);
  assert.equal(safeMinimum("23.1.0"), SAFE_NODE[24]);
  assert.equal(safeMinimum("20.11.0"), SAFE_NODE[22]);
  assert.deepEqual(nodeWarning(tmp, "24.1.0", process.execPath), { version: "24.1.0", minimum: SAFE_NODE[24], own: false });
  assert.equal(nodeWarning(tmp, SAFE_NODE[24]!), null);
});

test("UX-161-19: the Node of a registration stays only if it starts this launcher, answers and is safe", () => {
  const start = "/casa/.aigentrica/launcher/start.mjs";
  const entry = { command: "/n/node", args: [start, "--no-panel"] };
  const probe = (version: string) => () => ({ execPath: process.execPath, version });
  // With this Node's npm too old for the automatic update (Node 22) the registration is written again.
  assert.deepEqual(registeredNode(entry, start, probe(SAFE_NODE[24]!)), oldNpm() ? undefined : { node: "/n/node", stable: false });
  assert.equal(registeredNode(entry, start, probe("24.1.0")), undefined);
  assert.equal(registeredNode(entry, start, () => undefined), undefined);
  assert.equal(registeredNode({ command: "npx", args: ["-y", "@aigentrica/mcp@2.10.0"] }, start, probe(SAFE_NODE[24]!)), undefined);
  assert.equal(registeredNode(undefined, start, probe(SAFE_NODE[24]!)), undefined);
});
