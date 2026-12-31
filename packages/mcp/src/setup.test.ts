import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { VERSION } from "./prompt.ts";
import { clientServers, cmdLine, fromSource, mergeFlags, realRun, registeredScopes, repositoryRoot, runSetup, serverCommand, type LauncherSetup, type PanelDeps, type RunResult, type SetupDeps } from "./setup.ts";
import { lang, T } from "./texts/index.ts";

const PKG = `@aigentrica/mcp@${VERSION}`;

/** Fake dependencies: it records the commands and answers with `answers` (per program) or with success. */
function fake(platform: NodeJS.Platform, answers: Record<string, Partial<RunResult>> = {}, nodeVersion = "22.12.0") {
  const calls: string[][] = [];
  let output = "";
  const deps: SetupDeps = {
    platform,
    nodeVersion,
    run(command, args) {
      calls.push([command, ...args]);
      const key = [command, ...args.slice(0, 2)].join(" ");
      return { status: 0, stdout: "", stderr: "", ...(answers[key] ?? answers[command]) };
    },
    exists: () => true,
    out: (text) => (output += text),
  };
  return { deps, calls, output: () => output };
}

test("add: npx su Mac e Linux, cmd /c npx su Windows, ambito user, registrazione precedente sostituita", async () => {
  for (const platform of ["darwin", "linux", "win32"] as const) {
    const { deps, calls, output } = fake(platform);
    assert.equal(await runSetup("add", [], deps), 0, platform);
    const server = platform === "win32" ? ["cmd", "/c", "npx", "-y", PKG] : ["npx", "-y", PKG];
    assert.deepEqual(calls, [
      ["claude", "mcp", "remove", "aigentrica", "--scope", "user"],
      ["claude", "mcp", "add", "--scope", "user", "aigentrica", "--", ...server],
    ]);
    assert.match(output(), /registrato in Claude Code \(ambito user: tutti i tuoi progetti\), al posto della registrazione precedente/);
  }
});

test("add: server flags forwarded; first registration without «al posto»; --project and --local gone since F150", async () => {
  const { deps, calls, output } = fake("darwin", { "claude mcp remove": { status: 1 } });
  assert.equal(await runSetup("add", ["--agents", "aisa,aiwda-08", "--panel", "--no-ratings", "--no-update-check"], deps), 0);
  assert.deepEqual(calls[1], ["claude", "mcp", "add", "--scope", "user", "aigentrica", "--", "npx", "-y", PKG, "--agents", "aisa,aiwda-08", "--panel", "--no-update-check"]);
  assert.ok(!output().includes("al posto"));
  for (const mode of ["add", "install"] as const)
    for (const flag of ["--project", "--local"]) {
      const run = fake("linux");
      assert.equal(await runSetup(mode, [flag], run.deps), 1, `${mode} ${flag}`);
      assert.deepEqual(run.calls, []);
      assert.match(run.output(), /solo per il tuo utente[\s\S]*aigentrica-mcp doctor/);
    }
});

test("install: npm install -g of the same version, then node <global folder>/…/server.js with user scope", async () => {
  for (const [platform, root] of [
    ["darwin", "/opt/homebrew/lib/node_modules"],
    ["win32", "C:\\Users\\Ada Rossi\\AppData\\Roaming\\npm\\node_modules"],
  ] as const) {
    const { deps, calls } = fake(platform, { "npm root -g": { stdout: `${root}\n` } });
    assert.equal(await runSetup("install", ["--panel"], deps), 0, platform);
    assert.deepEqual(calls.slice(0, 2), [["npm", "install", "-g", PKG], ["npm", "root", "-g"]]);
    assert.deepEqual(calls[3], ["claude", "mcp", "add", "--scope", "user", "aigentrica", "--", "node", join(root, "@aigentrica", "mcp", "dist", "mcp", "src", "server.js"), "--panel"]);
  }
});

test("install: --from installs a .tgz; --from and --no-auto-update only for install", async () => {
  const { deps, calls } = fake("linux", { "npm root -g": { stdout: "/usr/lib/node_modules" } });
  assert.equal(await runSetup("install", ["--from", "./aigentrica-mcp-0.6.0.tgz"], deps), 0);
  assert.deepEqual(calls[0], ["npm", "install", "-g", "./aigentrica-mcp-0.6.0.tgz"]);
  for (const args of [["--from", "x.tgz"], ["--no-auto-update"]]) {
    const from = fake("linux");
    assert.equal(await runSetup("add", args, from.deps), 1);
    assert.deepEqual(from.calls, []);
  }
});

test("without claude: code 1 and the command to run by hand for that system", async () => {
  const { deps, calls, output } = fake("win32", { claude: { missing: true, status: null } });
  assert.equal(await runSetup("add", [], deps), 1);
  assert.equal(calls.length, 1);
  assert.match(output(), new RegExp(`claude mcp add --scope user aigentrica -- cmd /c npx -y ${PKG.replace(/[.@/]/g, "\\$&")}`));
});

test("without npm, npm failing or old Node: no registration, a clear message", async () => {
  const noNpm = fake("darwin", { npm: { missing: true, status: null } });
  assert.equal(await runSetup("install", [], noNpm.deps), 1);
  assert.match(noNpm.output(), /npm non trovato/);
  const failing = fake("linux", { "npm install -g": { status: 243, stderr: "EACCES" } });
  assert.equal(await runSetup("install", [], failing.deps), 1);
  assert.match(failing.output(), /npm config set prefix[\s\S]*EACCES/);
  assert.ok(!failing.calls.some((c) => c[0] === "claude"));
  const old = fake("linux", {}, "20.11.1");
  assert.equal(await runSetup("add", [], old.deps), 1);
  assert.deepEqual(old.calls, []);
  assert.match(old.output(), /Node\.js 22 o più recente \(in uso 20\.11\.1\)/);
});

test("install: a global folder without the server, or unknown, stops before the registration (F145-06)", async () => {
  for (const [stdout, shown] of [["/usr/lib/node_modules\n", "/usr/lib/node_modules"], ["", T.setup.unknownRoot]] as const) {
    const { deps, calls, output } = fake("linux", { "npm root -g": { stdout } });
    deps.exists = () => false;
    assert.equal(await runSetup("install", [], deps), 1);
    assert.equal(output(), `${T.setup.serverMissing(shown)}\n`);
    assert.ok(!calls.some((c) => c[0] === "claude"));
  }
});

test("claude mcp add failing: code 1, claude's error and manual command", async () => {
  const { deps, output } = fake("linux", { "claude mcp add": { status: 1, stderr: "MCP server aigentrica already exists" } });
  assert.equal(await runSetup("add", [], deps), 1);
  assert.match(output(), /already exists[\s\S]*claude mcp add/);
});

test("opzioni sbagliate: codice 1 senza comandi", async () => {
  for (const args of [["--project", "--local"], ["--agents", "aisa;rm -rf /"], ["--agents", "a b"], ["--sconosciuta"]]) {
    const { deps, calls } = fake("linux");
    assert.equal(await runSetup("add", args, deps), 1, args.join(" "));
    assert.deepEqual(calls, []);
  }
});

test("serverCommand and cmdLine: arguments in quotes for cmd, refused if they contain \" or %", async () => {
  assert.deepEqual(serverCommand("add", "win32", []), ["cmd", "/c", "npx", "-y", PKG]);
  assert.equal(cmdLine("claude", ["mcp", "add", "C:\\Users\\Ada Rossi\\x.js"]), '"claude mcp add "C:\\Users\\Ada Rossi\\x.js""');
  // Quoted: whatever cmd reads as its own, a separator of a .cmd's parameters or an empty argument.
  for (const arg of ["a b", "a&b", "a|b", "a^b", "a>b", "(a)", "a!b", "a=b", "a,b", "a;b", "~1", ""]) assert.equal(cmdLine("npm", [arg]), `"npm "${arg}""`, arg);
  assert.equal(cmdLine("scoop", ["bucket", "add", "tokensave", "https://github.com/a/b"]), '"scoop bucket add tokensave https://github.com/a/b"');
  assert.equal(cmdLine("claude", ["%PATH%"]), undefined);
  assert.equal(cmdLine("claude", ['a"b']), undefined);
});

test("registeredScopes: user and local from ~/.claude.json, project from .mcp.json; unreadable files do not count (F30-08)", async () => {
  const files: Record<string, string> = {
    [join("/casa", ".claude.json")]: JSON.stringify({ mcpServers: { aigentrica: {} }, projects: { "/prog": { mcpServers: { aigentrica: {} } }, "/altro": { mcpServers: {} } } }),
    [join("/prog", ".mcp.json")]: JSON.stringify({ mcpServers: { aigentrica: {} } }),
    [join("/rotto", ".mcp.json")]: "{",
  };
  const read = (path: string) => {
    if (!(path in files)) throw new Error("ENOENT");
    return files[path]!;
  };
  assert.deepEqual(registeredScopes("/casa", "/prog", read), ["user", "project", "local"]);
  assert.deepEqual(registeredScopes("/casa", "/altro", read), ["user"]);
  assert.deepEqual(registeredScopes("/vuota", "/rotto", read), []);
});

test("clientServers (F146): on Windows the local scope is found under the folder written with /, as Claude Code writes it", async () => {
  const folder = join("/lavoro", "prog"); // with \ on Windows
  const read = (path: string) => {
    if (path !== join("/casa", ".claude.json")) throw new Error("ENOENT");
    return JSON.stringify({ projects: { "/lavoro/prog": { mcpServers: { aigentrica: {} } } } });
  };
  assert.deepEqual(clientServers("/casa", folder, read).local, { aigentrica: {} });
});

test("clientServers (#59): on Windows the local scope is found whatever the case of the drive letter, with / or \\", async () => {
  const read = (path: string) => {
    if (path !== join("/casa", ".claude.json")) throw new Error("ENOENT");
    return JSON.stringify({ projects: { "C:/lavoro/prog": { mcpServers: { aigentrica: {} } }, "c:/lavoro/altro": { mcpServers: { vecchio: {} } } } });
  };
  assert.deepEqual(clientServers("/casa", "c:/lavoro/prog", read).local, { aigentrica: {} });
  assert.deepEqual(clientServers("/casa", "C:\\lavoro\\prog", read).local, { aigentrica: {} });
  assert.deepEqual(clientServers("/casa", "C:/lavoro/altro", read).local, { vecchio: {} });
  assert.deepEqual(clientServers("/casa", "/lavoro/prog", read).local, {});
});

test("K10 (F166-06): the local scope is the git repository's, from a subfolder and a worktree too; without git the folder's", () => {
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-repository-")));
  try {
    const [repo, wt, plain] = ["repo", "wt", "plain"].map((name) => join(temp, name)) as [string, string, string];
    for (const dir of [join(repo, "sub"), join(plain, "sub")]) mkdirSync(dir, { recursive: true });
    const git = (...args: string[]) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], { cwd: repo }).status, 0, args.join(" "));
    git("init", "-q");
    git("commit", "-q", "--allow-empty", "-m", "x");
    git("worktree", "add", "-q", wt);
    assert.deepEqual([repo, join(repo, "sub"), wt].map(repositoryRoot), [repo, repo, repo]);
    assert.equal(repositoryRoot(join(plain, "sub")), null);
    writeFileSync(join(temp, ".claude.json"), JSON.stringify({ projects: { [repo]: { mcpServers: { stitch: {} } }, [plain]: { mcpServers: { other: {} } } } }));
    const local = (dir: string) => Object.keys(clientServers(temp, dir).local);
    assert.deepEqual([repo, join(repo, "sub"), wt, plain, join(plain, "sub")].map(local), [["stitch"], ["stitch"], ["stitch"], ["other"], []]);
    // F166-09, tried with claude 2.1.358: a submodule is its own root, the worktree of a bare repository has the bare folder.
    const [bare, bareWt, sub] = [join(temp, "bare.git"), join(temp, "bare-wt"), join(repo, "module")];
    git("clone", "-q", "--bare", repo, bare);
    git("--git-dir", bare, "worktree", "add", "-q", bareWt, "-b", "other");
    git("-c", "protocol.file.allow=always", "submodule", "--quiet", "add", bare, "module");
    assert.deepEqual([bareWt, sub].map(repositoryRoot), [bare, sub]);
    // A .git file that leads nowhere is its own root, not an error.
    writeFileSync(join(plain, ".git"), "gitdir: /nowhere\n");
    assert.equal(repositoryRoot(plain), plain);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("add with AIgentrica also registered in a project: it registers and warns with the command to remove the other (F30-08)", async () => {
  const { deps, output } = fake("darwin");
  deps.registered = () => ["user", "local"];
  assert.equal(await runSetup("add", [], deps), 0);
  assert.match(output(), /registrato anche con ambito local: solo questo progetto/);
  assert.match(output(), /claude mcp remove aigentrica --scope local/);
  assert.ok(!output().includes("--scope user\n"));

  const install = fake("darwin", { "npm root -g": { stdout: "/globale\n" } });
  install.deps.registered = () => ["user", "project"];
  assert.equal(await runSetup("install", [], install.deps), 0);
  assert.match(install.output(), /anche con ambito project/);
  assert.ok(!install.output().includes("anche con ambito user"));

  const single = fake("darwin");
  single.deps.registered = () => ["user"];
  await runSetup("add", [], single.deps);
  assert.ok(!single.output().includes("Attenzione"));
});

const ROOT = "/opt/homebrew/lib/node_modules";
const START = "/casa/.aigentrica/launcher/start.mjs";
/** install with a fake launcher: what it was given and what it answers. */
function withLauncher(setup: Partial<LauncherSetup> | Error, answers: Record<string, Partial<RunResult>> = {}) {
  const run = fake("darwin", { "npm root -g": { stdout: `${ROOT}\n` }, ...answers });
  const given: string[] = [];
  run.deps.launcher = async (packageRoot) => {
    given.push(packageRoot);
    if (setup instanceof Error) throw setup;
    return { node: { node: "/opt/homebrew/bin/node", stable: true }, start: START, first: { version: "2.13.0", message: "2.13.0 installed" }, ...setup };
  };
  return { ...run, given };
}

test("F150-07 install: launcher placed from the global package, first version verified, stable Node and start.mjs registered", async () => {
  const { deps, calls, output, given } = withLauncher({});
  assert.equal(await runSetup("install", ["--panel"], deps), 0);
  assert.deepEqual(given, [join(ROOT, "@aigentrica", "mcp")]);
  assert.deepEqual(calls.at(-1), ["claude", "mcp", "add", "--scope", "user", "aigentrica", "--", "/opt/homebrew/bin/node", START, "--panel"]);
  assert.match(output(), /Lanciatore installato in ~\/\.aigentrica, con la versione verificata 2\.13\.0/);
  assert.match(output(), /Aggiornamento automatico acceso[\s\S]*registry\.npmjs\.org[\s\S]*Sigstore[\s\S]*"autoUpdate": false/);
  assert.match(output(), /AIgentrica 2\.13\.0 registrato in Claude Code/);
  assert.doesNotMatch(output(), /Node registrato/);
});

test("install over an older version that could not be updated: it stays registered and the user reads why", async () => {
  const { deps, output } = withLauncher({ first: { version: "2.13.0", message: "registry not reachable", kept: true } });
  assert.equal(await runSetup("install", [], deps), 0);
  assert.match(output(), /non è stata installata \(registry not reachable\): resta in uso la 2\.13\.0/);
  assert.match(output(), /AIgentrica 2\.13\.0 registrato in Claude Code/);
});

test("F150-07 install: --no-auto-update goes to the launcher, never to the server of the global folder", async () => {
  const off = withLauncher({});
  assert.equal(await runSetup("install", ["--no-auto-update"], off.deps), 0);
  assert.deepEqual(off.calls.at(-1)!.slice(-3), ["/opt/homebrew/bin/node", START, "--no-auto-update"]);
  assert.match(off.output(), /Aggiornamento automatico spento/);
  assert.deepEqual(serverCommand("install", "linux", ["--panel", "--no-auto-update"], "/g"), ["node", join("/g", "@aigentrica", "mcp", "dist", "mcp", "src", "server.js"), "--panel"]);
});

test("F150-07 install: with an npm too old, without a verified version or with a launcher that cannot be placed, the global folder's server as before", async () => {
  const server = join(ROOT, "@aigentrica", "mcp", "dist", "mcp", "src", "server.js");
  for (const [setup, said] of [
    [{ first: { message: "npm 10.9.9 is older than 11.12.0", oldNpm: "10.9.9" } }, /Questo Node ha npm 10\.9\.9[\s\S]*Node 24\.15[\s\S]*senza aggiornamento automatico/],
    [{ first: { message: "nothing newer than 2.13.0 on the registry" } }, /Ancora nessuna versione verificata per il lanciatore \(nothing newer/],
    [new Error("~/.aigentrica is not a private folder of this user"), /Lanciatore non installato in ~\/\.aigentrica \(~\/\.aigentrica is not a private/],
  ] as const) {
    const { deps, calls, output } = withLauncher(setup);
    assert.equal(await runSetup("install", [], deps), 0);
    assert.deepEqual(calls.at(-1), ["claude", "mcp", "add", "--scope", "user", "aigentrica", "--", "node", server]);
    assert.match(output(), said);
    assert.doesNotMatch(output(), /Aggiornamento automatico acceso/);
  }
});

test("F150-07 install: with nvm the Node in use is registered and the user is told it goes away with that version (ADR D8)", async () => {
  const node = "/Users/ada/.nvm/versions/node/v26.12.1/bin/node";
  const { deps, calls, output } = withLauncher({ node: { node, stable: false } });
  assert.equal(await runSetup("install", [], deps), 0);
  assert.equal(calls.at(-1)![7], node);
  assert.match(output(), /Node registrato: \/Users\/ada\/\.nvm[\s\S]*non parte finché non rilanci install/);
});

test("F150-07 (ADR D10): a registration from a clone is kept without --force", async () => {
  const clone = { command: "node", args: ["/lavoro/aigentrica/packages/mcp/src/server.ts", "--panel"] };
  const kept = withLauncher({});
  kept.deps.userEntry = () => clone;
  assert.equal(await runSetup("install", [], kept.deps), 1);
  assert.deepEqual(kept.calls, []);
  assert.match(kept.output(), /da un clone del suo codice[\s\S]*--force/);
  const forced = withLauncher({});
  forced.deps.userEntry = () => clone;
  assert.equal(await runSetup("install", ["--force"], forced.deps), 0);
  assert.equal(forced.calls.at(-1)![8], START);
  assert.equal(fromSource(clone), true);
  for (const entry of [
    { command: "node", args: [START] },
    { command: "node", args: [join(ROOT, "@aigentrica", "mcp", "dist", "mcp", "src", "server.js")] },
    { command: "npx", args: ["-y", PKG] },
    undefined,
    "not an object",
  ])
    assert.equal(fromSource(entry), false, JSON.stringify(entry));
});

test("F159-06: on Windows a missing program is told from a .cmd that fails with the same code 1", { skip: process.platform !== "win32" && "Windows only" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "aigentrica-run-"));
  const path = process.env.PATH;
  try {
    writeFileSync(join(dir, "aigentrica-fails.cmd"), "@exit /b 1\r\n");
    writeFileSync(join(dir, "aigentrica-works.cmd"), "@echo %1\r\n");
    process.env.PATH = `${dir}${delimiter}${path}`;
    const run = realRun("win32");
    assert.equal(run("aigentrica-not-here", ["--version"]).missing, true);
    const fails = run("aigentrica-fails", ["--version"]);
    assert.deepEqual([fails.status, fails.missing], [1, false]);
    const works = run("aigentrica-works", ["--version"]);
    assert.deepEqual([works.status, works.missing, works.stdout.trim()], [0, false, "--version"]);
  } finally {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("SEC-161-35: on Windows a variable with % or \" reaches the program of npm's claude.cmd as it is", { skip: process.platform !== "win32" && "Windows only" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "aigentrica-shim-"));
  const path = process.env.PATH;
  try {
    writeFileSync(join(dir, "cli.js"), "process.stdout.write(JSON.stringify(process.argv.slice(2)));\n");
    writeFileSync(join(dir, "aigentrica-shim.cmd"), '@"%~dp0\\cli.js" %*\r\n');
    process.env.PATH = `${dir}${delimiter}${path}`;
    const args = ["mcp", "add", "--env", 'PROXY=http://u:p%40"x@proxy', "--scope", "user"];
    const ran = realRun("win32")("aigentrica-shim", args);
    assert.equal(ran.status, 0);
    assert.deepEqual(JSON.parse(ran.stdout), args);
  } finally {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("SEC-159-10: at the time limit a program that ignores SIGTERM is killed too", () => {
  const start = Date.now();
  const result = realRun(process.platform)(process.execPath, ["-e", "process.on('SIGTERM', () => {}); setTimeout(() => {}, 20_000)"], { timeout: 1_000 });
  assert.equal(result.status, null);
  assert.ok(Date.now() - start < 10_000);
});

test("UX-161-19: a registration that is already right is not touched; one to replace keeps its options and variables", async () => {
  const same = withLauncher({});
  same.deps.userEntry = () => ({ type: "stdio", command: "/opt/homebrew/bin/node", args: [START, "--agents", "aisa", "--no-panel"], env: {} });
  assert.equal(await runSetup("install", [], same.deps), 0);
  assert.ok(!same.calls.some(([program]) => program === "claude"), "no command to Claude Code");
  assert.ok(same.output().includes(T.setup.same));

  const old = withLauncher({});
  old.deps.userEntry = () => ({ command: "npx", args: ["-y", "@aigentrica/mcp@2.10.0", "--lang", "en", "--no-panel"], env: { HTTPS_PROXY: "http://proxy:8080" } });
  assert.equal(await runSetup("install", ["--lang", "it"], old.deps), 0);
  assert.deepEqual(old.calls.filter(([program]) => program === "claude"), [
    ["claude", "mcp", "remove", "aigentrica", "--scope", "user"],
    ["claude", "mcp", "add", "--env", "HTTPS_PROXY=http://proxy:8080", "--scope", "user", "aigentrica", "--", "/opt/homebrew/bin/node", START, "--no-panel", "--lang", "it"],
  ]);
  assert.ok(old.output().includes(T.setup.kept("--no-panel")));
});

test("UX-161-19: mergeFlags: what is given wins, --panel and --no-panel are one option, an entry the server refuses keeps nothing", () => {
  const entry = (...args: string[]) => ({ command: "node", args: [START, ...args] });
  assert.deepEqual(mergeFlags(entry("--agents", "aisa", "--lang=en"), ["--lang", "it"]), ["--agents", "aisa", "--lang", "it"]);
  assert.deepEqual(mergeFlags(entry("--no-panel"), ["--panel"]), ["--panel"]);
  assert.deepEqual(mergeFlags(entry("--no-ratings", "--no-panel"), []), ["--no-panel"]);
  assert.deepEqual(mergeFlags(entry("--unknown", "x"), ["--panel"]), ["--panel"]);
  for (const other of [undefined, null, { command: "sh", args: ["-c", "x"] }, { args: [1] }]) assert.deepEqual(mergeFlags(other, []), []);
});

/** The last step of install, with the panel's part of the computer faked; `entry`: the registration before. */
async function lastStep(panel: Partial<PanelDeps>, { entry, args = [] }: { entry?: unknown; args?: string[] } = {}) {
  const { deps, calls, output } = withLauncher({});
  const asked: string[] = [];
  let saved = 0;
  const { ask, ...others } = panel;
  deps.userEntry = () => entry;
  deps.panel = {
    icon: true,
    isOff: async () => false,
    turnOff: async () => ++saved > 0,
    ...others,
    ...(ask && { ask: (question: string) => (asked.push(question), ask(question)) }),
  };
  assert.equal(await runSetup("install", args, deps), 0);
  return { ran: calls.filter(([, , command]) => command === "panel"), asked, saved, output: output() };
}
const REGISTERED = { command: "/opt/homebrew/bin/node", args: [START] };
const PANEL = ["/opt/homebrew/bin/node", START, "panel"];
const BOTH = [[...PANEL, "--icon", "--lang", lang], [...PANEL, "--lang", lang]];

test("R-161-24: install ends by offering the icon and the panel, by the version just registered", async () => {
  const t = T.setup;
  const yes = await lastStep({ ask: async () => true }, { entry: REGISTERED });
  assert.deepEqual([yes.ran, yes.asked], [BOTH, [t.panelQuestion]]);
  assert.deepEqual((await lastStep({ ask: async () => false }, { entry: REGISTERED })).ran, []);
  const noTerminal = await lastStep({});
  assert.deepEqual(noTerminal.ran, []);
  for (const line of [t.iconByHand, t.panelByHand, t.panelIsOn]) assert.ok(noTerminal.output.includes(line), line);
  const linux = await lastStep({ icon: false, ask: async () => assert.fail("no question without an icon") }, { entry: REGISTERED });
  assert.ok(!linux.output.includes(t.iconByHand) && linux.output.includes(t.panelByHand));
});

test("F165-06: the first installation asks once whether to use the panel; a «no» is saved, without icon or page", async () => {
  const t = T.setup;
  const yes = await lastStep({ ask: async () => true });
  assert.deepEqual([yes.ran, yes.asked, yes.saved], [BOTH, [t.panelUse], 0]);
  assert.ok(yes.output.includes("~/.aigentrica/history/") && yes.output.includes("90"), "what is saved is said before the choice");

  const no = await lastStep({ ask: async () => false });
  assert.deepEqual([no.ran, no.asked, no.saved], [[], [t.panelUse], 1]);
  assert.ok(no.output.endsWith(`${t.panelOff}\n`));

  // Ctrl-C is not a choice; a choice that cannot be saved is not announced.
  const nobody = await lastStep({ ask: async () => undefined });
  assert.deepEqual([nobody.ran, nobody.saved], [[], 0]);
  assert.ok(nobody.output.endsWith(`${t.panelIsOn}\n`));
  const refused = await lastStep({ ask: async () => false, turnOff: async (say) => (say("not saved"), false) });
  assert.ok(refused.output.endsWith("not saved\n"));

  const linux = await lastStep({ icon: false, ask: async () => true });
  assert.deepEqual([linux.ran, linux.asked], [[], [t.panelUse]]);
  assert.ok(linux.output.endsWith(`${t.panelByHand}\n`));
});

test("F165-06: a choice already made is not asked again", async () => {
  const t = T.setup;
  const never = async () => assert.fail("no question");
  for (const entry of [undefined, REGISTERED]) {
    const off = await lastStep({ ask: never, isOff: async () => true }, { entry });
    assert.deepEqual(off.ran, []);
    assert.ok(off.output.endsWith(`${t.panelStaysOff}\n`));
  }
  assert.deepEqual((await lastStep({ ask: async () => true }, { args: ["--panel"] })).asked, [t.panelQuestion]);
});

test("F165-07: install --drop takes one option out of the registration; the others and its variables stay, the panel is not asked again", async () => {
  const entry = { command: "/opt/homebrew/bin/node", args: [START, "--lang", "it", "--no-panel", "--no-history"], env: { HTTPS_PROXY: "http://proxy:8080" } };
  const { deps, calls, output } = withLauncher({});
  deps.userEntry = () => entry;
  const asked: string[] = [];
  deps.panel = { icon: true, isOff: async () => false, turnOff: async () => assert.fail("nothing to turn off"), ask: async (question) => (asked.push(question), false) };
  assert.equal(await runSetup("install", ["--drop", "no-panel"], deps), 0);
  assert.deepEqual(calls.at(-1), ["claude", "mcp", "add", "--env", "HTTPS_PROXY=http://proxy:8080", "--scope", "user", "aigentrica", "--", "/opt/homebrew/bin/node", START, "--lang", "it", "--no-history"]);
  assert.ok(output().includes(T.setup.dropped("--no-panel")));
  assert.deepEqual(asked, [T.setup.panelQuestion], "not «Do you want to use the panel?»: AIgentrica was already registered");

  // An option that is not there: said, and the registration stays as it is.
  const same = withLauncher({});
  same.deps.userEntry = () => entry;
  assert.equal(await runSetup("install", ["--drop", "panel"], same.deps), 0);
  assert.ok(same.output().includes(T.setup.notThere("--panel")) && same.output().includes(T.setup.same));
  assert.ok(!same.calls.some(([command]) => command === "claude"));

  // An option with its value, in both forms.
  for (const lang of [["--lang", "it"], ["--lang=it"]]) assert.deepEqual(mergeFlags({ command: "node", args: [START, ...lang, "--no-panel"] }, [], ["--lang"]), ["--no-panel"]);

  // Only install, only the server's options.
  const names = "lang, agents, panel, no-panel, no-history, no-update-check, no-auto-update";
  for (const [mode, args, said] of [["install", ["--drop", "force"], T.setup.badDrop(names)], ["add", ["--drop", "no-panel"], T.setup.onlyInstall]] as const) {
    const wrong = withLauncher({});
    assert.equal(await runSetup(mode, [...args], wrong.deps), 1);
    assert.ok(wrong.output().includes(said));
    assert.deepEqual(wrong.calls, []);
  }
});

test("install --client codex: isolated package, no Claude setup, identical registration is a no-op", async () => {
  for (const platform of ["linux", "darwin", "win32"] as const) {
    const list = { stdout: '[{"name":"other"}]' };
    const { deps, calls } = fake(platform, { "codex mcp list": list });
    deps.userEntry = () => assert.fail("Claude configuration read");
    const options = ["--client", "codex", "--lang", "it", "--agents", "aisa"];
    assert.equal(await runSetup("install", options, deps), 0);
    const prefix = calls[1]?.[3];
    assert.ok(prefix?.endsWith(VERSION));
    assert.ok(prefix);
    const args = [join(prefix, "node_modules", "@aigentrica", "mcp", "dist", "mcp", "src", "server.js"),
      "--lang", "it", "--agents", "aisa", "--no-panel", "--no-history", "--no-update-check", "--no-auto-update"];
    assert.deepEqual(calls, [
      ["codex", "mcp", "list", "--json"],
      ["npm", "install", "--prefix", prefix, "--ignore-scripts", PKG],
      ["codex", "mcp", "add", "aigentrica", "--", process.execPath, ...args],
    ]);
    list.stdout = JSON.stringify([{ name: "aigentrica", enabled: true, transport: { type: "stdio", command: process.execPath, args } }]);
    calls.length = 0;
    assert.equal(await runSetup("install", options, deps), 0);
    assert.deepEqual(calls, [["codex", "mcp", "list", "--json"]]);
  }
});

test("Codex: stop on unavailable CLI, bad output or conflicting entry without disclosing configuration", async () => {
  for (const result of [{ missing: true }, { status: 1 }, { stdout: "private-value" }, { stdout: "{}" },
    { stdout: '[{"name":"aigentrica","enabled":true,"transport":{"type":"http","url":"private-value"}}]' }]) {
    const { deps, calls, output } = fake("linux", { codex: result });
    assert.equal(await runSetup("install", ["--client=codex"], deps), 1);
    assert.equal(calls.length, 1);
    assert.doesNotMatch(output(), /private-value/);
  }
});

test("Codex: reject incompatible options before any command", async () => {
  const { deps, calls } = fake("linux");
  for (const args of [["--client=other"], ["--client=codex", "--client=codex"], ["--client=codex", "--panel", "--no-panel"], ["--use-history"], ["--use-launcher"], ["--client=codex", "--use-history"], ["--client=codex", "--panel", "--use-history", "--no-history"], ["--client=codex", "--force"]]) {
    assert.equal(await runSetup("install", args, deps), 1);
  }
  assert.equal(await runSetup("add", ["--client=codex"], deps), 1);
  assert.equal(calls.length, 0);
});

test("Codex: report npm and registration failures without falling back to Claude", async () => {
  for (const command of ["npm", "codex mcp add"]) {
    const { deps, calls } = fake("linux", { "codex mcp list": { stdout: "[]" }, [command]: { status: 1 } });
    assert.equal(await runSetup("install", ["--client=codex"], deps), 1);
    assert.equal(calls.length, command === "npm" ? 2 : 3);
  }
});

test("Codex: panel and session history require separate choices", async () => {
  for (const history of [false, true]) {
    const { deps, calls } = fake("linux", { "codex mcp list": { stdout: "[]" } });
    deps.sharedLauncher = () => assert.fail("isolated installs never consult the shared launcher");
    const flags = ["--client=codex", "--panel", ...(history ? ["--use-history"] : [])];
    assert.equal(await runSetup("install", flags, deps), 0);
    assert.deepEqual(calls.at(-1)?.slice(7), ["--panel", ...(history ? [] : ["--no-history"]), "--no-update-check", "--no-auto-update"]);
  }
});

test("Codex: opt into an existing launcher without installing or changing it", async () => {
  const options = ["--client=codex", "--use-launcher"];
  const { deps, calls } = fake("linux", { "codex mcp list": { stdout: "[]" } });
  assert.equal(await runSetup("install", options, deps), 1);
  assert.deepEqual(calls, [["codex", "mcp", "list", "--json"]]);
  deps.sharedLauncher = () => "/example/start.mjs";
  for (const flags of [[], ["--no-auto-update"], ["--no-update-check", "--no-auto-update"]]) {
    calls.length = 0;
    assert.equal(await runSetup("install", [...options, ...flags], deps), 0);
    assert.deepEqual(calls, [
      ["codex", "mcp", "list", "--json"],
      ["codex", "mcp", "add", "aigentrica", "--", process.execPath, "/example/start.mjs", "--no-panel", "--no-history", ...flags],
    ]);
  }
});
