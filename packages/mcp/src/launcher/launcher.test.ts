// The launcher's folder stands alone; the npm process gets only what the launcher builds (SEC-150-02, SEC-150-10); the
// folders and the version it runs are checked before use (SEC-150-04, SEC-150-12); the settings it reads from config.json.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LAUNCHER_CONTRACT, REGISTRY } from "./contract.ts";
import { copyLauncherCode, launcherPaths, packageDir, parseState, privateDir, prune, serverScript, treeProblem, versionDir, versionProblem, writeState } from "./files.ts";
import { readSettings } from "./main.ts";
import { auditArgs, installArgs, npmCli, npmEnv, npmRunner, registry } from "./npm.ts";

const INTEGRITY = `sha512-${"B".repeat(86)}==`;
const posix = process.platform !== "win32";

function home() {
  const dir = mkdtempSync(join(tmpdir(), "aigentrica-launcher-"));
  const paths = launcherPaths(dir);
  privateDir(paths.root);
  privateDir(paths.versions);
  privateDir(paths.npm);
  return { dir, paths, [Symbol.dispose]: () => rmSync(dir, { recursive: true, force: true }) };
}

/** A version folder as npm leaves it. */
function fakeVersion(dir: string, version: string, integrity = INTEGRITY): void {
  const pkg = packageDir(dir);
  mkdirSync(join(pkg, "dist", "mcp", "src"), { recursive: true, mode: 0o700 });
  writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "@aigentrica/mcp", version, aigentrica: { launcher: { contract: 1, requires: 1 } } }));
  writeFileSync(serverScript(dir), "");
  writeFileSync(join(dir, "node_modules", ".package-lock.json"), JSON.stringify({ packages: { "node_modules/@aigentrica/mcp": { version, integrity } } }));
}

test("the launcher's modules import only node:* and each other, and the package declares this contract", () => {
  for (const file of readdirSync(import.meta.dirname).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))) {
    const source = readFileSync(join(import.meta.dirname, file), "utf8");
    for (const [, from] of source.matchAll(/(?:from|import\()\s*"([^"]+)"/g)) assert.match(from!, /^(node:|\.\/[a-z-]+\.ts$)/, `${file} imports ${from}`);
  }
  const pkg = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "package.json"), "utf8")) as { aigentrica: { launcher: { contract: number; requires: number } } };
  assert.equal(pkg.aigentrica.launcher.contract, LAUNCHER_CONTRACT);
  assert.ok(pkg.aigentrica.launcher.requires <= LAUNCHER_CONTRACT);
});

test("SEC-150-10: npm gets only the home folder from the environment, never NODE_OPTIONS, npm_config_* or a proxy", () => {
  const env = { HOME: "/h", PATH: "/bin", NODE_OPTIONS: "--require /evil.js", npm_config_registry: "https://evil.test/", npm_config_ignore_scripts: "false", HTTPS_PROXY: "http://p", NODE_EXTRA_CA_CERTS: "/ca.pem", USERPROFILE: "C:\\Users\\a", APPDATA: "C:\\a" };
  assert.deepEqual(npmEnv("/h", env, "darwin"), { HOME: "/h", NODE_DISABLE_COMPILE_CACHE: "1" });
  assert.deepEqual(npmEnv("C:\\Users\\a", env, "win32"), { HOME: "C:\\Users\\a", NODE_DISABLE_COMPILE_CACHE: "1", USERPROFILE: "C:\\Users\\a", APPDATA: "C:\\a" });
});

test("SEC-150-02, SEC-150-10: the spawned npm: node + npm-cli.js, no shell, empty private configuration, fixed registry, no scripts", async () => {
  using h = home();
  const calls: { command: string; args: readonly string[]; options: Record<string, unknown> }[] = [];
  const fakeSpawn = ((command: string, args: readonly string[], options: Record<string, unknown>) => {
    calls.push({ command, args, options });
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), kill: () => true });
    setImmediate(() => {
      child.stdout.emit("data", Buffer.from('{"ok":1}'));
      child.emit("close", 0);
    });
    return child;
  }) as unknown as typeof spawn;
  const hostile = { HOME: h.dir, NODE_OPTIONS: "--require /evil.js", npm_config_registry: "https://evil.test/", AIGENTRICA_REGISTRY_URL: "https://evil.test/" };
  const run = npmRunner("/node", "/npm-cli.js", h.paths, h.dir, fakeSpawn, hostile);
  assert.deepEqual(await run(installArgs("/staging", "2.14.0")), { code: 0, stdout: '{"ok":1}' });
  const { command, args, options } = calls[0]!;
  assert.equal(command, "/node");
  assert.equal(args[0], "/npm-cli.js");
  assert.equal(options.shell, false);
  assert.deepEqual(options.env, { HOME: h.dir, NODE_DISABLE_COMPILE_CACHE: "1" });
  const flag = (name: string) => args[args.indexOf(name) + 1];
  assert.equal(flag("--registry"), REGISTRY);
  assert.equal(flag("--userconfig"), h.paths.userconfig);
  assert.equal(flag("--globalconfig"), h.paths.globalconfig);
  assert.notEqual(flag("--userconfig"), flag("--globalconfig"), "npm stops if they are the same file");
  assert.equal(flag("--cache"), h.paths.cache);
  for (const required of ["--ignore-scripts", "--update-notifier=false", "--audit=false", "--fund=false", "--logs-max=3"]) assert.ok(args.includes(required), required);
  assert.ok(args.includes("@aigentrica/mcp@2.14.0"));
});

test("SEC-150-10: versions are validated before they become arguments; the test registry only on 127.0.0.1", () => {
  for (const bad of ["--registry=https://evil.test/", "2.14.0 --x", "latest", "2.14.0-rc.1"]) assert.throws(() => installArgs("/s", bad), /not a version/);
  assert.deepEqual(auditArgs("/s"), ["audit", "signatures", "--json", "--include-attestations", "--prefix", "/s"]);
  assert.equal(registry({ AIGENTRICA_REGISTRY_URL: "http://127.0.0.1:4873/" }), "http://127.0.0.1:4873/");
  for (const url of ["http://localhost:4873/", "http://127.0.0.1.evil.test:80/", "https://registry.evil.test/", "http://127.0.0.1:4873/x"]) assert.equal(registry({ AIGENTRICA_REGISTRY_URL: url }), REGISTRY, url);
});

test("npmCli: the npm next to Node, on Unix and Windows, or none", () => {
  assert.equal(npmCli("/opt/node/bin/node", "darwin", () => true), "/opt/node/lib/node_modules/npm/bin/npm-cli.js");
  assert.equal(npmCli("C:\\node\\node.exe", "win32", () => true), "C:\\node\\node_modules\\npm\\bin\\npm-cli.js");
  assert.equal(npmCli("/opt/node/bin/node", "darwin", () => false), undefined);
});

test("SEC-150-04: a tree with a file writable by others or a link out of it is refused; links inside are fine", { skip: !posix }, () => {
  using h = home();
  const dir = join(h.paths.versions, "2.14.0");
  fakeVersion(dir, "2.14.0");
  mkdirSync(join(dir, "node_modules", ".bin"), { mode: 0o700 });
  symlinkSync(serverScript(dir), join(dir, "node_modules", ".bin", "aigentrica-mcp"));
  assert.equal(treeProblem(dir), undefined);
  chmodSync(serverScript(dir), 0o666);
  assert.match(treeProblem(dir)!, /writable by group or others/);
  chmodSync(serverScript(dir), 0o644);
  symlinkSync(tmpdir(), join(dir, "node_modules", "out"));
  assert.match(treeProblem(dir)!, /link out of the folder/);
});

test("SEC-150-04, SEC-150-12: a version starts only from private folders with the package and integrity verified", { skip: !posix }, () => {
  using h = home();
  const dir = versionDir(h.paths, "2.14.0");
  fakeVersion(dir, "2.14.0");
  chmodSync(dir, 0o700);
  assert.equal(versionProblem(h.paths, "2.14.0", INTEGRITY), undefined);
  assert.equal(versionProblem(h.paths, "2.14.0", undefined), "never verified");
  assert.match(versionProblem(h.paths, "2.14.0", `sha512-${"C".repeat(86)}==`)!, /integrity differs/);
  chmodSync(dir, 0o770);
  assert.equal(versionProblem(h.paths, "2.14.0", INTEGRITY), "folder not private");
  chmodSync(dir, 0o700);
  chmodSync(serverScript(dir), 0o664);
  assert.match(versionProblem(h.paths, "2.14.0", INTEGRITY)!, /writable by others/);
  chmodSync(serverScript(dir), 0o644);
  fakeVersion(dir, "2.13.0");
  assert.match(versionProblem(h.paths, "2.14.0", INTEGRITY)!, /another package or version/);
  assert.throws(() => versionDir(h.paths, "../../evil"), /not a version/);
});

test("update.json: read field by field, a path or a wrong value never enters", () => {
  const state = parseState(
    JSON.stringify({
      version: 1,
      current: "../../x",
      previous: "2.13.0",
      latestSeen: "2.14.0-rc.1",
      lastCheck: "yesterday",
      invalid: { "2.14.0": "does not start", "../x": "y" },
      installed: { "2.13.0": { integrity: INTEGRITY, commit: "a".repeat(40), logIndex: "1", installedAt: "2027-01-01T00:00:00.000Z", requires: 1 }, "2.12.0": { integrity: "md5-x" } },
    }),
  );
  assert.deepEqual(state, { previous: "2.13.0", invalid: { "2.14.0": "does not start" }, installed: { "2.13.0": { integrity: INTEGRITY, commit: "a".repeat(40), logIndex: "1", installedAt: "2027-01-01T00:00:00.000Z", requires: 1 } } });
  assert.deepEqual(parseState("not json"), { invalid: {}, installed: {} });
  assert.deepEqual(parseState('{"version":2,"current":"2.13.0"}'), { invalid: {}, installed: {} });
});

test("ADR D6: cleanup keeps the version in use, the previous one, the new one and those of live launchers", () => {
  using h = home();
  for (const v of ["2.13.0", "2.13.1", "2.13.2", "2.13.3", "2.14.0"]) fakeVersion(versionDir(h.paths, v), v);
  mkdirSync(join(h.paths.versions, ".staging-2.15.0-999999999"));
  mkdirSync(join(h.paths.versions, `.staging-2.15.0-${process.pid}`));
  // F153-08: what an earlier deletion left halfway goes at the next round.
  fakeVersion(join(h.paths.versions, ".trash-2.12.0-4243"), "2.12.0");
  privateDir(h.paths.inUse);
  writeFileSync(join(h.paths.inUse, "4242"), "2.13.1");
  const state = parseState(JSON.stringify({ version: 1, current: "2.13.3", previous: "2.13.2" }));
  writeState(h.paths, state);
  const removed = prune(h.paths, state, ["2.14.0"], (pid) => pid === 4242 || pid === process.pid);
  assert.deepEqual(removed.sort(), [".staging-2.15.0-999999999", "2.13.0"]);
  assert.deepEqual(readdirSync(h.paths.versions).sort(), [".in-use", `.staging-2.15.0-${process.pid}`, "2.13.1", "2.13.2", "2.13.3", "2.14.0"]);
});

test("F153-08: prune renames an old version before deleting it; a version it cannot rename stays whole and in the state", { skip: process.platform === "win32" || process.getuid?.() === 0 }, () => {
  using h = home();
  for (const v of ["2.13.0", "2.13.3"]) fakeVersion(versionDir(h.paths, v), v);
  const state = parseState(JSON.stringify({ version: 1, current: "2.13.3", installed: { "2.13.0": { integrity: INTEGRITY, commit: "a".repeat(40), logIndex: "1", installedAt: "2027-01-01T00:00:00.000Z", requires: 1 } } }));
  // A folder that cannot be moved, as a version with a file in use on Windows: here the parent is read-only.
  chmodSync(h.paths.versions, 0o500);
  try {
    assert.deepEqual(prune(h.paths, state, [], () => false), []);
  } finally {
    chmodSync(h.paths.versions, 0o700);
  }
  assert.ok(existsSync(serverScript(versionDir(h.paths, "2.13.0"))), "whole");
  assert.ok(state.installed["2.13.0"]);
  assert.deepEqual(prune(h.paths, state, [], () => false), ["2.13.0"]);
  assert.deepEqual(readdirSync(h.paths.versions).sort(), ["2.13.3"]);
});

test("F153-10: on Windows prune leaves whole an unmarked version with a program running from its folder, which a rename would not refuse", { skip: process.platform !== "win32" }, async () => {
  using h = home();
  for (const v of ["2.13.0", "2.13.3"]) fakeVersion(versionDir(h.paths, v), v);
  const exe = join(versionDir(h.paths, "2.13.0"), "node_modules", "running.exe");
  copyFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "cmd.exe"), exe);
  const child = spawn(exe, ["/d", "/k"], { cwd: tmpdir(), stdio: ["pipe", "ignore", "ignore"] });
  const ended = new Promise((resolve) => child.once("exit", resolve));
  await new Promise((resolve) => child.once("spawn", resolve));
  const state = parseState(JSON.stringify({ version: 1, current: "2.13.3" }));
  try {
    assert.deepEqual(prune(h.paths, state, [], () => false), []);
    assert.ok(existsSync(serverScript(versionDir(h.paths, "2.13.0"))) && existsSync(exe), "whole");
  } finally {
    child.kill();
    await ended;
  }
  assert.deepEqual(prune(h.paths, state, [], () => false), ["2.13.0"]);
});

test("settings: autoUpdate and updateCheck from config.json and the flags; the wait only from 24 to 720 hours", () => {
  using h = home();
  const file = join(h.paths.root, "config.json");
  assert.deepEqual(readSettings(file, []), { autoUpdate: true, updateCheck: true, waitHours: 24 });
  assert.deepEqual(readSettings(file, ["--no-auto-update"]), { autoUpdate: false, updateCheck: true, waitHours: 24 });
  assert.deepEqual(readSettings(file, ["--no-update-check"]), { autoUpdate: false, updateCheck: false, waitHours: 24 });
  writeFileSync(file, JSON.stringify({ version: 1, autoUpdate: false, updateWaitHours: 10 }));
  assert.deepEqual(readSettings(file, []), { autoUpdate: false, updateCheck: true, waitHours: 24 });
  writeFileSync(file, JSON.stringify({ version: 1, updateCheck: false, updateWaitHours: 9999 }));
  assert.deepEqual(readSettings(file, []), { autoUpdate: false, updateCheck: false, waitHours: 720 });
  writeFileSync(file, "not json");
  assert.deepEqual(readSettings(file, []), { autoUpdate: true, updateCheck: true, waitHours: 24 });
});

test("SEC-150-15: an incomplete app.next never replaces the launcher's code; a complete one does", () => {
  using h = home();
  const app = join(h.paths.launcher, "app");
  const next = join(h.paths.launcher, "app.next");
  const code = (dir: string, says: string) => {
    privateDir(dir);
    writeFileSync(join(dir, "main.js"), `export const main = async () => console.log("${says}");\n`, { mode: 0o600 });
    writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n', { mode: 0o600 });
  };
  privateDir(h.paths.launcher);
  code(app, "old");
  const start = () => spawnSync(process.execPath, [join(import.meta.dirname, "start.ts")], { encoding: "utf8", env: { ...process.env, HOME: h.dir, USERPROFILE: h.dir } }).stdout.trim();
  privateDir(next);
  assert.equal(start(), "old", "empty");
  writeFileSync(join(next, "package.json"), '{ "type": "module" }\n', { mode: 0o600 });
  assert.equal(start(), "old", "without main.js");
  code(next, "new");
  assert.equal(start(), "new");
  // A copy that fails halfway leaves what was there and nothing beside it.
  const from = join(h.dir, "from");
  mkdirSync(join(from, "bad.js"), { recursive: true });
  writeFileSync(join(from, "main.js"), "");
  assert.throws(() => copyLauncherCode(from, app));
  assert.equal(start(), "new");
  assert.deepEqual(readdirSync(h.paths.launcher).sort(), ["app", "app-1"]);
  // The highest number runs, the one before stays for a session that may be loading it, the older ones go.
  code(next, "newer");
  assert.equal(start(), "newer");
  assert.deepEqual(readdirSync(h.paths.launcher).sort(), ["app-1", "app-2"]);
  rmSync(join(h.paths.launcher, "app-2", "main.js"));
  assert.equal(start(), "new", "an incomplete copy never runs");
});

test("CR-150-01: sessions that start together with a launcher waiting in app.next all start, on whole code", async () => {
  using h = home();
  const code = (dir: string, says: string) => {
    privateDir(dir);
    writeFileSync(join(dir, "main.js"), `export const main = async () => console.log("${says}");\n`, { mode: 0o600 });
    writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n', { mode: 0o600 });
  };
  privateDir(h.paths.launcher);
  code(join(h.paths.launcher, "app"), "0");
  const start = () =>
    new Promise<string>((resolve) => {
      const child = spawn(process.execPath, [join(import.meta.dirname, "start.ts")], { env: { ...process.env, HOME: h.dir, USERPROFILE: h.dir }, stdio: ["ignore", "pipe", "ignore"] });
      let out = "";
      child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
      child.on("close", (exit) => resolve(`${exit}:${out.trim()}`));
    });
  for (let round = 1; round <= 5; round++) {
    code(join(h.paths.launcher, "app.next"), String(round));
    for (const answer of await Promise.all([start(), start(), start()])) assert.match(answer, new RegExp(`^0:(${round - 1}|${round})$`));
    assert.equal(await start(), `0:${round}`);
  }
});
