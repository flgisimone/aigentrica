import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { VERSION } from "./prompt.ts";
import { clientServers, cmdLine, NAME, OLD_NAME, registeredScopes, runSetup, serverCommand, serverKey, type RunResult, type Scope, type SetupDeps } from "./setup.ts";
import { T } from "./texts/index.ts";

const PKG = `@aigentrica/mcp@${VERSION}`;

/** Where AIgentrica is registered, by key: `claude mcp remove` succeeds only there, as the real one. */
type Entries = Partial<Record<string, Scope[]>>;

/** Fake dependencies: it records the commands and answers with `answers` (per program), else as Claude Code with `entries`. */
function fake(platform: NodeJS.Platform, answers: Record<string, Partial<RunResult>> = {}, nodeVersion = "22.12.0", entries: Entries = {}) {
  const calls: string[][] = [];
  const now = new Map(Object.entries(entries).map(([name, scopes]) => [name, new Set(scopes)]));
  let output = "";
  const deps: SetupDeps = {
    platform,
    nodeVersion,
    run(command, args) {
      calls.push([command, ...args]);
      const key = [command, ...args.slice(0, 2)].join(" ");
      const answer = { status: 0, stdout: "", stderr: "", ...(answers[key] ?? answers[command]) };
      if (command !== "claude" || answer.missing) return answer;
      const scope = args[args.indexOf("--scope") + 1] as Scope;
      if (args[1] === "remove") return { ...answer, status: now.get(args[2]!)?.delete(scope) ? 0 : 1 };
      if (args[1] === "add" && answer.status === 0) now.set(args[4]!, (now.get(args[4]!) ?? new Set()).add(scope));
      return answer;
    },
    registered: (name) => [...(now.get(name) ?? [])],
    exists: () => true,
    out: (text) => (output += text),
  };
  /** The registrations left, by key, without the empty ones. */
  const left = () => Object.fromEntries([...now].filter(([, scopes]) => scopes.size > 0).map(([name, scopes]) => [name, [...scopes]]));
  const added = () => calls.find((c) => c[2] === "add")!;
  return { deps, calls, output: () => output, left, added };
}

test("add: npx su Mac e Linux, cmd /c npx su Windows, ambito user, registrazione precedente sostituita", () => {
  for (const platform of ["darwin", "linux", "win32"] as const) {
    const { deps, calls, output } = fake(platform, {}, undefined, { AIgentrica: ["user"] });
    assert.equal(runSetup("add", [], deps), 0, platform);
    const server = platform === "win32" ? ["cmd", "/c", "npx", "-y", PKG] : ["npx", "-y", PKG];
    assert.deepEqual(calls, [
      ["claude", "mcp", "remove", "AIgentrica", "--scope", "user"],
      ["claude", "mcp", "remove", "aigentrica", "--scope", "user"],
      ["claude", "mcp", "add", "--scope", "user", "AIgentrica", "--", ...server],
    ]);
    assert.match(output(), /registrato in Claude Code \(ambito user: tutti i tuoi progetti\), al posto della registrazione precedente/);
  }
});

test("add: --project and --local, server flags forwarded; first registration without «al posto»", () => {
  const { deps, added, output } = fake("darwin");
  assert.equal(runSetup("add", ["--project", "--agents", "aisa,aiwda-08", "--panel", "--no-ratings", "--no-update-check"], deps), 0);
  assert.deepEqual(added(), ["claude", "mcp", "add", "--scope", "project", "AIgentrica", "--", "npx", "-y", PKG, "--agents", "aisa,aiwda-08", "--panel", "--no-update-check"]);
  assert.ok(!output().includes("al posto"));
  const local = fake("linux");
  assert.equal(runSetup("add", ["--local"], local.deps), 0);
  assert.equal(local.added()[4], "local");
});

test("install: npm install -g of the same version, then node <global folder>/…/server.js with user scope", () => {
  for (const [platform, root] of [
    ["darwin", "/opt/homebrew/lib/node_modules"],
    ["win32", "C:\\Users\\Ada Rossi\\AppData\\Roaming\\npm\\node_modules"],
  ] as const) {
    const { deps, calls, added } = fake(platform, { "npm root -g": { stdout: `${root}\n` } });
    assert.equal(runSetup("install", ["--panel"], deps), 0, platform);
    assert.deepEqual(calls.slice(0, 2), [["npm", "install", "-g", PKG], ["npm", "root", "-g"]]);
    assert.deepEqual(added(), ["claude", "mcp", "add", "--scope", "user", "AIgentrica", "--", "node", join(root, "@aigentrica", "mcp", "dist", "mcp", "src", "server.js"), "--panel"]);
  }
});

test("install: --from installs a .tgz; project scopes not allowed", () => {
  const { deps, calls } = fake("linux", { "npm root -g": { stdout: "/usr/lib/node_modules" } });
  assert.equal(runSetup("install", ["--from", "./aigentrica-mcp-0.6.0.tgz"], deps), 0);
  assert.deepEqual(calls[0], ["npm", "install", "-g", "./aigentrica-mcp-0.6.0.tgz"]);
  for (const args of [["--project"], ["--local"]]) {
    const run = fake("linux");
    assert.equal(runSetup("install", args, run.deps), 1);
    assert.deepEqual(run.calls, []);
    assert.match(run.output(), /ambito user/);
  }
  const from = fake("linux");
  assert.equal(runSetup("add", ["--from", "x.tgz"], from.deps), 1);
});

test("without claude: code 1 and the command to run by hand for that system", () => {
  const { deps, calls, output } = fake("win32", { claude: { missing: true, status: null } });
  assert.equal(runSetup("add", [], deps), 1);
  assert.equal(calls.length, 1);
  assert.match(output(), new RegExp(`claude mcp add --scope user AIgentrica -- cmd /c npx -y ${PKG.replace(/[.@/]/g, "\\$&")}`));
});

test("without npm, npm failing or old Node: no registration, a clear message", () => {
  const noNpm = fake("darwin", { npm: { missing: true, status: null } });
  assert.equal(runSetup("install", [], noNpm.deps), 1);
  assert.match(noNpm.output(), /npm non trovato/);
  const failing = fake("linux", { "npm install -g": { status: 243, stderr: "EACCES" } });
  assert.equal(runSetup("install", [], failing.deps), 1);
  assert.match(failing.output(), /npm config set prefix[\s\S]*EACCES/);
  assert.ok(!failing.calls.some((c) => c[0] === "claude"));
  const old = fake("linux", {}, "20.11.1");
  assert.equal(runSetup("add", [], old.deps), 1);
  assert.deepEqual(old.calls, []);
  assert.match(old.output(), /Node\.js 22 o più recente \(in uso 20\.11\.1\)/);
});

test("install: a global folder without the server, or unknown, stops before the registration (F145-06)", () => {
  for (const [stdout, shown] of [["/usr/lib/node_modules\n", "/usr/lib/node_modules"], ["", T.setup.unknownRoot]] as const) {
    const { deps, calls, output } = fake("linux", { "npm root -g": { stdout } });
    deps.exists = () => false;
    assert.equal(runSetup("install", [], deps), 1);
    assert.equal(output(), `${T.setup.serverMissing(shown)}\n`);
    assert.ok(!calls.some((c) => c[0] === "claude"));
  }
});

test("claude mcp add failing: code 1, claude's error and manual command", () => {
  const { deps, output } = fake("linux", { "claude mcp add": { status: 1, stderr: "MCP server aigentrica already exists" } });
  assert.equal(runSetup("add", [], deps), 1);
  assert.match(output(), /already exists[\s\S]*claude mcp add/);
});

test("opzioni sbagliate: codice 1 senza comandi", () => {
  for (const args of [["--project", "--local"], ["--agents", "aisa;rm -rf /"], ["--agents", "a b"], ["--sconosciuta"]]) {
    const { deps, calls } = fake("linux");
    assert.equal(runSetup("add", args, deps), 1, args.join(" "));
    assert.deepEqual(calls, []);
  }
});

test("serverCommand and cmdLine: arguments in quotes for cmd, refused if they contain \" or %", () => {
  assert.deepEqual(serverCommand("add", "win32", []), ["cmd", "/c", "npx", "-y", PKG]);
  assert.equal(cmdLine("claude", ["mcp", "add", "C:\\Users\\Ada Rossi\\x.js"]), '"claude "mcp" "add" "C:\\Users\\Ada Rossi\\x.js""');
  assert.equal(cmdLine("claude", ["%PATH%"]), undefined);
  assert.equal(cmdLine("claude", ['a"b']), undefined);
});

test("registeredScopes: user and local from ~/.claude.json, project from .mcp.json; unreadable files do not count (F30-08)", () => {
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

test("registeredScopes (F146): the new key and the one before it count, or only the name asked for", () => {
  const read = (path: string) => {
    if (path === join("/casa", ".claude.json")) return JSON.stringify({ mcpServers: { AIgentrica: {} } });
    return JSON.stringify({ mcpServers: { aigentrica: {} } });
  };
  assert.deepEqual(registeredScopes("/casa", "/prog", read), ["user", "project"]);
  assert.deepEqual(registeredScopes("/casa", "/prog", read, [NAME]), ["user"]);
  assert.deepEqual(registeredScopes("/casa", "/prog", read, [OLD_NAME]), ["project"]);
});

test("clientServers (F146): on Windows the local scope is found under the folder written with /, as Claude Code writes it", () => {
  const folder = join("/lavoro", "prog"); // with \ on Windows
  const read = (path: string) => {
    if (path !== join("/casa", ".claude.json")) throw new Error("ENOENT");
    return JSON.stringify({ projects: { "/lavoro/prog": { mcpServers: { aigentrica: {} } } } });
  };
  assert.deepEqual(clientServers("/casa", folder, read).local, { aigentrica: {} });
});

test("serverKey (F146): the scope's own key, else the one found nearest to the project, else the new one", () => {
  const servers = (user: string[], project: string[], local: string[]) => {
    const of = (names: string[]) => Object.fromEntries(names.map((name) => [name, {}]));
    return { user: of(user), project: of(project), local: of(local) };
  };
  assert.equal(serverKey(servers([], ["other"], []), "project"), NAME);
  assert.equal(serverKey(servers([], [OLD_NAME], []), "project"), OLD_NAME);
  assert.equal(serverKey(servers([NAME], [OLD_NAME], []), "project"), OLD_NAME);
  assert.equal(serverKey(servers([OLD_NAME], [NAME], []), "project"), NAME);
  assert.equal(serverKey(servers([OLD_NAME], [], []), "project"), OLD_NAME);
  assert.equal(serverKey(servers([OLD_NAME], [], [NAME]), "project"), NAME);
  assert.equal(serverKey(servers([], [OLD_NAME, NAME], []), "project"), NAME, "both: the new one");
});

test("add and install (F146): a registration with the old key keeps it, in its scope or in another; never two servers", () => {
  const run = (mode: "add" | "install", args: string[], entries: Entries) => {
    const f = fake("darwin", { "npm root -g": { stdout: "/globale\n" } }, undefined, entries);
    assert.equal(runSetup(mode, args, f.deps), 0);
    return f;
  };
  // The same scope: updated in place.
  assert.deepEqual(run("add", ["--project"], { aigentrica: ["project"] }).left(), { aigentrica: ["project"] });
  assert.deepEqual(run("add", ["--local"], { aigentrica: ["local"] }).left(), { aigentrica: ["local"] });
  assert.deepEqual(run("install", [], { aigentrica: ["user"] }).left(), { aigentrica: ["user"] });
  // Another scope: the same key, so Claude Code starts one server.
  assert.deepEqual(run("add", ["--project"], { aigentrica: ["user"] }).left(), { aigentrica: ["user", "project"] });
  assert.deepEqual(run("install", [], { aigentrica: ["project"] }).left(), { aigentrica: ["project", "user"] });
  assert.deepEqual(run("add", ["--project"], { AIgentrica: ["user"] }).left(), { AIgentrica: ["user", "project"] });
  // Both in the same scope (an older version run after a newer one): one stays, and the user reads it.
  const both = run("add", ["--project"], { AIgentrica: ["project"], aigentrica: ["project"] });
  assert.deepEqual(both.left(), { AIgentrica: ["project"] });
  assert.ok(both.output().includes(T.setup.doubleRemoved(OLD_NAME, T.setup.scope.project)));
  // Two keys in two scopes: the other one is not touched, but the message says that both servers start.
  const mixed = run("add", ["--project"], { AIgentrica: ["project"], aigentrica: ["user"] });
  assert.deepEqual(mixed.left(), { AIgentrica: ["project"], aigentrica: ["user"] });
  assert.ok(mixed.output().includes(T.setup.otherKey(T.setup.scope.user, OLD_NAME, "user")));
  assert.ok(!mixed.output().includes(T.setup.otherScope(T.setup.scope.user, OLD_NAME, "user")));
});

test("add (F146): claude's own answer wins over the files we read, and the command by hand has the key in use", () => {
  // The files say nothing (CLAUDE_CONFIG_DIR, another way of writing the folder), Claude Code has the old key.
  const unseen = fake("linux", {}, undefined, { aigentrica: ["local"] });
  unseen.deps.registered = () => [];
  assert.equal(runSetup("add", ["--local"], unseen.deps), 0);
  assert.deepEqual(unseen.left(), { aigentrica: ["local"] });
  const missing = fake("linux", { claude: { missing: true, status: null } }, undefined, { aigentrica: ["user"] });
  assert.equal(runSetup("add", [], missing.deps), 1);
  assert.match(missing.output(), /claude mcp add --scope user aigentrica -- npx/);
});

test("add --local with AIgentrica already in user scope: it registers and warns with the command to remove the other (F30-08)", () => {
  const { deps, output } = fake("darwin", {}, undefined, { aigentrica: ["user", "local"] });
  assert.equal(runSetup("add", ["--local"], deps), 0);
  assert.match(output(), /registrato anche con ambito user: tutti i tuoi progetti/);
  assert.match(output(), /claude mcp remove aigentrica --scope user/);
  assert.ok(!output().includes("--scope local\n"));

  const install = fake("darwin", { "npm root -g": { stdout: "/globale\n" } }, undefined, { AIgentrica: ["user", "project"] });
  assert.equal(runSetup("install", [], install.deps), 0);
  assert.match(install.output(), /anche con ambito project/);
  assert.ok(!install.output().includes("anche con ambito user"));

  const single = fake("darwin", {}, undefined, { AIgentrica: ["user"] });
  runSetup("add", [], single.deps);
  assert.ok(!single.output().includes("Attenzione"));
});

test("rename (F54): the «agentrica» entry in the same scope is removed, in another it is reported", () => {
  const { deps, calls, output } = fake("darwin", {}, undefined, { agentrica: ["user", "project"], AIgentrica: ["user"] });
  assert.equal(runSetup("add", [], deps), 0);
  assert.deepEqual(calls.at(-1), ["claude", "mcp", "remove", "agentrica", "--scope", "user"]);
  assert.match(output(), /Tolta la vecchia registrazione «agentrica» \(ambito user/);
  assert.match(output(), /claude mcp remove agentrica --scope project/);
  assert.ok(!calls.some((c) => c.includes("agentrica") && c.includes("project")), "the project's .mcp.json is not touched");
});
