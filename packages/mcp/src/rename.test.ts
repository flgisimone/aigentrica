// rename (F146-04): temporary homes and projects, a fake `claude mcp` that writes the same files as the real one (tried by
// hand, audit/2026-12-21-f146-nome-strumenti of the site repository). No test touches the real home or starts Claude Code.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { after, test } from "node:test";
import { addProject, registryPath } from "./projects.ts";
import { identifierGaps, runRename, TOOLS } from "./rename.ts";
import { clientServers, NAME, OLD_NAME, type RunResult, type Scope } from "./setup.ts";
import { T } from "./texts/index.ts";
import { noFileLinks } from "../test-support.ts";

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-rename-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;

type Json = Record<string, unknown>;
const ENTRY = { command: "npx", args: ["-y", "@aigentrica/mcp@2.12.2", "--panel"], env: { A: "1" } };
const write = (path: string, value: unknown) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`);
};
const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Json;
const settings = (root: string) => join(root, ".claude", "settings.json");

/** Every file below a folder with its text, to prove that nothing changed. */
const tree = (dir: string) =>
  Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => [join(e.parentPath, e.name), readFileSync(join(e.parentPath, e.name), "utf8")]).sort());

interface Options {
  user?: string[];
  local?: string[];
  /** The answer of `claude` for a command, instead of doing it. */
  refuse?: ((args: string[]) => RunResult | undefined) | undefined;
  env?: NodeJS.ProcessEnv;
  managed?: string[];
}
/** A folder as Claude Code writes it in ~/.claude.json. */
const slashes = (path: string) => path.split(sep).join("/");
/** A home, a project folder and the command run on them. */
function place({ user = [], local = [], refuse, env = {}, managed = [] }: Options = {}) {
  const base = join(temp, String(++n));
  const home = join(base, "home");
  const root = join(base, "progetto");
  mkdirSync(join(home, ".aigentrica"), { recursive: true, mode: 0o700 });
  mkdirSync(root, { recursive: true });
  const entries = (keys: string[]) => Object.fromEntries(keys.map((key) => [key, ENTRY]));
  write(join(home, ".claude.json"), { other: 1, mcpServers: { ...entries(user), stitch: { type: "http" } }, projects: { [slashes(root)]: { mcpServers: entries(local) } } });
  const calls: string[][] = [];
  const claude = (cwd: string) => async (command: string, args: string[]): Promise<RunResult> => {
    calls.push([command, ...args]);
    const answer = refuse?.(args);
    if (answer) return answer;
    const file = join(home, ".claude.json");
    const data = json(file) as { mcpServers: Json; projects: Record<string, { mcpServers: Json }> };
    const servers = args.at(-1) === "user" ? data.mcpServers : data.projects[slashes(cwd)]!.mcpServers;
    if (args[1] === "add-json") servers[args[2]!] = JSON.parse(args[3]!);
    else delete servers[args[2]!];
    write(file, data);
    return { status: 0, stdout: "", stderr: "" };
  };
  const run = async (...args: string[]) => {
    let text = "";
    const code = await runRename(args, { home, cwd: root, env, runIn: claude, managed, out: (chunk) => (text += chunk) });
    return { code, text };
  };
  const keys = (scope: Scope, folder = root) => Object.keys(clientServers(home, folder)[scope]).filter((key) => /aigentrica/i.test(key));
  return { base, home, root, calls, run, keys };
}

const RULES = {
  permissions: { allow: ["mcp__aigentrica", "Bash(ls:*)"], ask: ["mcp__aigentrica__*"], deny: ["mcp__aigentrica__design", "mcp__aigentrica-altro__x"] },
  hooks: {
    PreToolUse: [
      { matcher: "Bash|mcp__aigentrica__agent", hooks: [{ type: "command", command: "a" }] },
      { matcher: "mcp__aigentrica__.*", hooks: [{ type: "command", command: "b" }] },
      { matcher: "mcp__.*", hooks: [{ type: "command", command: "c", if: "mcp__aigentrica__report" }] },
      { matcher: "Edit , mcp__aigentrica__check", hooks: [] },
    ],
    Stop: [{ hooks: [{ type: "command", command: "npx @aigentrica/mcp@2.12.2 check --hook" }] }],
  },
};
const AGENT = "---\nname: cto\ntools: Read, mcp__aigentrica__agent, mcp__aigentrica__library\n---\n\nFirst step: call `mcp__aigentrica__agent`.\n";

test("rename: TOOLS are the server's tools", () => {
  const server = ["mcp-server.ts", "design-tool.ts"].map((file) => readFileSync(join(import.meta.dirname, file), "utf8")).join("");
  assert.deepEqual([...server.matchAll(/registerTool\(\s*"([a-z_]+)"/g)].map((m) => m[1]).sort(), TOOLS);
});

test("rename: without --apply it shows the changes and writes nothing, in every situation", async () => {
  const p = place({ user: [OLD_NAME], local: [OLD_NAME] });
  write(settings(p.root), RULES);
  write(join(p.root, ".mcp.json"), { mcpServers: { [OLD_NAME]: ENTRY } });
  write(join(p.root, ".claude", "agents", "cto.md"), AGENT);
  write(join(p.root, "AGENTS.md"), "Load `mcp__aigentrica__` with ToolSearch");
  const before = tree(p.base);
  const { code, text } = await p.run();
  assert.equal(code, 0);
  assert.deepEqual(tree(p.base), before);
  assert.deepEqual(p.calls, []);
  for (const part of ["permissions.deny: mcp__AIgentrica__design", T.setup.scope.user, T.setup.scope.local, T.rename.agents(1), T.rename.mention("AGENTS.md"), "rename --apply"]) assert.ok(text.includes(part), part);
});

test("rename --apply: one server per scope with the same entry, the new identifiers next to the old ones, the rest untouched", async () => {
  const p = place({ user: [OLD_NAME], local: [OLD_NAME] });
  write(settings(p.root), JSON.stringify({ ...RULES, disabledMcpjsonServers: ["x"] }, null, "\t").replace(/\n/g, "\r\n"));
  write(join(p.root, ".claude", "settings.local.json"), { enabledMcpjsonServers: [OLD_NAME], deniedMcpServers: [{ serverName: OLD_NAME }] });
  write(settings(p.home), { permissions: { deny: ["mcp__aigentrica__report"] }, enabledMcpjsonServers: [OLD_NAME] });
  write(join(p.root, ".mcp.json"), { mcpServers: { a: 1, [OLD_NAME]: ENTRY, z: 2 } });
  write(join(p.root, ".claude", "agents", "cto.md"), AGENT);
  const { code, text } = await p.run("--apply");
  assert.equal(code, 0, text);
  assert.deepEqual([p.keys("user"), p.keys("project"), p.keys("local")], [[NAME], [NAME], [NAME]]);
  assert.deepEqual(clientServers(p.home, p.root).user[NAME], ENTRY);
  assert.deepEqual(Object.keys(json(join(p.root, ".mcp.json")).mcpServers as Json), ["a", NAME, "z"], "in the place of the old one");
  assert.deepEqual(json(settings(p.root)), {
    permissions: {
      allow: ["mcp__aigentrica", "mcp__AIgentrica", "Bash(ls:*)"],
      ask: ["mcp__aigentrica__*", "mcp__AIgentrica__*"],
      deny: ["mcp__aigentrica__design", "mcp__AIgentrica__design", "mcp__aigentrica-altro__x"],
    },
    hooks: {
      PreToolUse: [
        { matcher: "Bash|mcp__aigentrica__agent|mcp__AIgentrica__agent", hooks: [{ type: "command", command: "a" }] },
        { matcher: "mcp__(?:aigentrica|AIgentrica)__.*", hooks: [{ type: "command", command: "b" }] },
        { matcher: "mcp__.*", hooks: [{ type: "command", command: "c", if: "mcp__aigentrica__report" }, { type: "command", command: "c", if: "mcp__AIgentrica__report" }] },
        { matcher: "Edit , mcp__aigentrica__check, mcp__AIgentrica__check", hooks: [] },
      ],
      Stop: RULES.hooks.Stop,
    },
    disabledMcpjsonServers: ["x"],
  });
  assert.match(readFileSync(settings(p.root), "utf8"), /^\{\r\n\t"permissions"/, "indentation and line endings kept");
  assert.deepEqual(json(join(p.root, ".claude", "settings.local.json")), { enabledMcpjsonServers: [OLD_NAME, NAME], deniedMcpServers: [{ serverName: OLD_NAME }, { serverName: NAME }] });
  assert.deepEqual(json(settings(p.home)), { permissions: { deny: ["mcp__aigentrica__report", "mcp__AIgentrica__report"] }, enabledMcpjsonServers: [OLD_NAME] }, "no approval for every project");
  assert.equal(
    readFileSync(join(p.root, ".claude", "agents", "cto.md"), "utf8"),
    "---\nname: cto\ntools: Read, mcp__aigentrica__agent, mcp__AIgentrica__agent, mcp__aigentrica__library, mcp__AIgentrica__library\n---\n\nFirst step: call `mcp__AIgentrica__agent`.\n",
  );
  const done = tree(p.base);
  const again = await p.run("--apply");
  assert.deepEqual([again.code, again.text], [0, `${T.rename.nothing}\n`]);
  assert.deepEqual(tree(p.base), done, "a second run changes nothing");
});

test("rename: subagents with a YAML list, quotes and disallowedTools", async () => {
  const p = place({ local: [OLD_NAME] });
  const file = join(p.root, ".claude", "agents", "x.md");
  write(file, '---\r\ntools:\r\n  - Read\r\n  - "mcp__aigentrica__agent"\r\ndisallowedTools: ["mcp__aigentrica__design", "mcp__AIgentrica__design", "mcp__aigentrica"]\r\n---\r\ntext');
  assert.equal((await p.run("--apply")).code, 0);
  assert.equal(readFileSync(file, "utf8"), '---\r\ntools:\r\n  - Read\r\n  - "mcp__aigentrica__agent"\r\n  - "mcp__AIgentrica__agent"\r\ndisallowedTools: ["mcp__aigentrica__design", "mcp__AIgentrica__design", "mcp__aigentrica", "mcp__AIgentrica"]\r\n---\r\ntext');
});

test("rename: with both keys in a scope the new one stays, and an entry nobody approved is not approved", async () => {
  const p = place({ user: [OLD_NAME, NAME] });
  write(join(p.root, ".mcp.json"), { mcpServers: { [OLD_NAME]: ENTRY, [NAME]: { command: "altro" } } });
  write(settings(p.root), { enabledMcpjsonServers: [OLD_NAME] });
  assert.equal((await p.run("--apply")).code, 0);
  assert.deepEqual([p.keys("user"), p.keys("project")], [[NAME], [NAME]]);
  assert.deepEqual(p.calls.map((c) => c[2]), ["remove"]);
  assert.deepEqual(json(join(p.root, ".mcp.json")), { mcpServers: { [NAME]: { command: "altro" } } });
  assert.deepEqual(json(settings(p.root)), { enabledMcpjsonServers: [OLD_NAME] });
});

test("rename: whatever step fails, everything goes back as it was", async () => {
  const fail: RunResult = { status: 1, stdout: "", stderr: "" };
  let removals = 0;
  const cases: [string, Options["refuse"], string][] = [
    ["no claude", () => ({ status: null, stdout: "", stderr: "", missing: true }), T.rename.noClaude],
    ["add-json refused", (args) => (args[1] === "add-json" ? fail : undefined), T.rename.claudeFailed("add-json", "user")],
    ["remove refused", (args) => (args[1] === "remove" && args[2] === OLD_NAME ? fail : undefined), T.rename.claudeFailed("remove", "user")],
    // The user scope moved already: it goes back too.
    ["second scope refused", (args) => (args[1] === "remove" && args[2] === OLD_NAME && ++removals === 2 ? fail : undefined), T.rename.claudeFailed("remove", "local")],
  ];
  for (const [label, refuse, reason] of cases) {
    const p = place({ user: [OLD_NAME], local: [OLD_NAME], refuse });
    write(settings(p.root), RULES);
    write(join(p.root, ".mcp.json"), { mcpServers: { [OLD_NAME]: ENTRY } });
    write(join(p.root, ".claude", "agents", "cto.md"), AGENT);
    const before = tree(p.base);
    const { code, text } = await p.run("--apply");
    assert.equal(code, 1, label);
    assert.ok(text.includes(T.rename.failed(reason)) && text.includes(T.rename.restored), `${label}: ${text}`);
    const now = tree(p.base);
    // The order of the keys inside ~/.claude.json is Claude Code's: its content is compared, the other files byte by byte.
    const config = join(p.home, ".claude.json");
    assert.deepEqual(JSON.parse(now[config]!), JSON.parse(before[config]!), label);
    assert.deepEqual({ ...now, [config]: "" }, { ...before, [config]: "" }, label);
  }
});

test("rename: what could not be put back is named, and one of the two registrations always stays", async () => {
  let broken = false;
  const p = place({ user: [OLD_NAME], local: [OLD_NAME], refuse: (args) => {
    if (args.at(-1) === "local") broken = true;
    return broken ? { status: 1, stdout: "", stderr: "" } : undefined;
  } });
  const { code, text } = await p.run("--apply");
  assert.equal(code, 1);
  assert.ok(text.includes(T.rename.notRestored) && text.includes(T.setup.scope.user) && !text.includes(T.rename.restored), text);
  assert.deepEqual(p.keys("user"), [NAME]);
});

test("rename: a user-level key with old names in other projects writes nothing without --all, and changes them together with it", async () => {
  const p = place({ user: [OLD_NAME] });
  const other = join(p.base, "altro");
  write(settings(other), { permissions: { deny: ["mcp__aigentrica__design"] } });
  addProject(p.root, undefined, p.home);
  addProject(other, undefined, p.home);
  const before = tree(p.base);
  const preview = await p.run();
  assert.equal(preview.code, 0);
  assert.ok(preview.text.includes(T.rename.others(true)) && preview.text.includes(other) && preview.text.includes("rename --all --apply"), preview.text);
  const stopped = await p.run("--apply");
  assert.equal(stopped.code, 1);
  assert.ok(stopped.text.includes(T.rename.needsAll));
  assert.deepEqual([tree(p.base), p.calls], [before, []]);
  assert.equal((await p.run("--all", "--apply")).code, 0);
  assert.deepEqual(json(settings(other)), { permissions: { deny: ["mcp__aigentrica__design", "mcp__AIgentrica__design"] } });
  assert.deepEqual(p.keys("user"), [NAME]);
});

test("rename: a key only in this project does not wait for the others; a folder that is gone and an unreadable registry are said", async () => {
  const p = place({ local: [OLD_NAME] });
  const other = join(p.base, "altro");
  const gone = join(p.base, "sparito");
  write(join(other, ".mcp.json"), { mcpServers: { [OLD_NAME]: ENTRY } });
  mkdirSync(gone);
  for (const folder of [other, gone]) addProject(folder, undefined, p.home);
  rmSync(gone, { recursive: true });
  const { code, text } = await p.run("--apply");
  assert.equal(code, 0, text);
  assert.ok(text.includes(T.rename.others(false)) && text.includes(T.rename.absent) && text.includes(gone));
  assert.deepEqual([p.keys("local"), p.keys("project", other)], [[NAME], [OLD_NAME]]);

  const q = place({ user: [OLD_NAME] });
  write(registryPath(q.home), "{");
  const before = tree(q.base);
  const stopped = await q.run("--apply");
  assert.equal(stopped.code, 1);
  assert.ok(stopped.text.includes(T.rename.registry));
  assert.deepEqual(tree(q.base), before);
});

test("rename: what it cannot carry over stops --apply: a wildcard deny, a matcher, a broken file, the organisation's settings", async () => {
  const managed = join(temp, "managed.json");
  write(managed, { permissions: { deny: ["mcp__aigentrica__design"] } });
  const cases: [string, (root: string) => void, string[]?][] = [
    ["permissions.deny: mcp__a*", (root) => write(settings(root), { permissions: { deny: ["mcp__a*"] } })],
    ["permissions.ask: mcp__aigen*__design(x)", (root) => write(settings(root), { permissions: { ask: ["mcp__aigen*__design(x)", "mcp__AIgentrica__design(y)"] } })],
    ["hooks.PreToolUse: ^mcp__[a-z]+__", (root) => write(settings(root), { hooks: { PreToolUse: [{ matcher: "^mcp__[a-z]+__", hooks: [] }] } })],
    ["settings.json", (root) => write(settings(root), '{ "permissions": { "deny": ["mcp__aigentrica__design"] }, // comment\n}')],
    [managed, () => undefined, [managed]],
  ];
  for (const [expected, prepare, files] of cases) {
    const p = place({ user: [OLD_NAME], managed: files ?? [] });
    prepare(p.root);
    const before = tree(p.base);
    const { code, text } = await p.run("--apply");
    assert.equal(code, 1, expected);
    assert.ok(text.includes(expected) && text.includes(T.rename.stopped), text);
    assert.deepEqual([tree(p.base), p.calls], [before, []], expected);
  }
  const p = place({ user: [OLD_NAME] });
  write(settings(p.root), { permissions: { allow: ["mcp__a*"], deny: ["mcp__*", "mcp__a*", "mcp__AI*"] } });
  assert.equal((await p.run("--apply")).code, 0, "covered by another rule");
});

test("rename: another configuration folder, wrong options and control characters", async () => {
  const p = place({ user: [OLD_NAME], env: { CLAUDE_CONFIG_DIR: "/x" } });
  assert.deepEqual(await p.run("--apply"), { code: 1, text: `${T.rename.configDir}\n` });
  assert.equal((await p.run("--nope")).code, 2);
  assert.equal((await p.run("a", "b")).code, 2);
  const q = place({ local: [OLD_NAME] });
  write(settings(q.root), { permissions: { deny: ["mcp__aigentrica__x\u001b[2J\u202e"] } });
  assert.doesNotMatch((await q.run()).text, /[\u001b\u202e]/);
});

test("rename: a server turned off in a folder is said, because with the new key it starts again", async () => {
  const p = place({ user: [OLD_NAME] });
  const config = json(join(p.home, ".claude.json"));
  write(join(p.home, ".claude.json"), { ...config, projects: { "/spento": { disabledMcpServers: [OLD_NAME] }, "/ok": { disabledMcpServers: [OLD_NAME, NAME] } } });
  const { text } = await p.run();
  assert.ok(text.includes(T.rename.turnedOff) && text.includes("/spento") && !text.includes("/ok"));
});

test("rename: a project in the home folder itself: its .mcp.json and local settings too, the user's files once", async () => {
  const p = place({ user: [OLD_NAME] });
  write(settings(p.home), { permissions: { deny: ["mcp__aigentrica*"] } });
  write(join(p.home, ".claude", "settings.local.json"), { permissions: { deny: ["mcp__aigentrica__design"] } });
  write(join(p.home, ".mcp.json"), { mcpServers: { [OLD_NAME]: ENTRY } });
  const { code, text } = await p.run(p.home, "--apply");
  assert.equal(code, 0, text);
  assert.deepEqual([p.keys("user"), p.keys("project", p.home)], [[NAME], [NAME]]);
  assert.deepEqual(json(settings(p.home)), { permissions: { deny: ["mcp__aigentrica*", "mcp__AIgentrica*"] } });
  assert.deepEqual(json(join(p.home, ".claude", "settings.local.json")), { permissions: { deny: ["mcp__aigentrica__design", "mcp__AIgentrica__design"] } });
});

test("rename: a linked subagent changes where it is and stays a link", { skip: noFileLinks() }, async () => {
  const p = place({ user: [OLD_NAME] });
  const file = join(p.base, "dotfiles", "x.md");
  write(file, "---\nname: x\ndisallowedTools: mcp__aigentrica__design\n---\n");
  mkdirSync(join(p.home, ".claude", "agents"), { recursive: true });
  symlinkSync(file, join(p.home, ".claude", "agents", "x.md"));
  assert.equal((await p.run("--apply")).code, 0);
  assert.match(readFileSync(file, "utf8"), /mcp__aigentrica__design, mcp__AIgentrica__design/);
  assert.equal(realpathSync.native(join(p.home, ".claude", "agents", "x.md")), realpathSync.native(file));
});

test("rename: a subagent's own hooks and the user's commands are left to the user, and said", async () => {
  const p = place({ user: [OLD_NAME] });
  write(join(p.root, ".claude", "agents", "h.md"), "---\nname: h\nhooks:\n  PreToolUse:\n    - matcher: mcp__aigentrica__design\n---\n");
  write(join(p.home, ".claude", "commands", "c.md"), "---\nallowed-tools: mcp__aigentrica__agent\n---\n");
  const { text } = await p.run();
  const files = [join(".claude", "agents", "h.md"), join(".claude", "commands", "c.md")];
  for (const file of files) assert.ok(text.includes(T.rename.mention(file)), text);
  assert.equal((await p.run("--apply")).code, 0);
  const after = (await p.run("--apply")).text;
  assert.ok(after.startsWith(T.rename.nothing) && files.every((file) => after.includes(T.rename.mention(file))), "said until they are updated");
});

test("rename: on Windows the local key moves under every spelling of the folder", { skip: process.platform !== "win32" }, async () => {
  const p = place({ local: [OLD_NAME] });
  const upper = slashes(p.root).toUpperCase();
  const config = json(join(p.home, ".claude.json")) as { projects: Json };
  write(join(p.home, ".claude.json"), { ...config, projects: { ...config.projects, [upper]: { mcpServers: { [OLD_NAME]: ENTRY } }, "Z:/altro": { mcpServers: { [OLD_NAME]: ENTRY } } } });
  assert.equal((await p.run("--apply")).code, 0);
  const local = (folder: string) => Object.keys(clientServers(p.home, folder).local);
  assert.deepEqual([local(slashes(p.root)), local(upper), local("Z:/altro")], [[NAME], [NAME], [OLD_NAME]]);
});

test("identifierGaps (doctor): only the files that name the key not in use, without the one in use", () => {
  const p = place();
  write(settings(p.root), { permissions: { deny: ["mcp__aigentrica__design"] } });
  write(join(p.root, ".claude", "agents", "a.md"), "---\nname: a\n---\nmcp__aigentrica__agent");
  assert.deepEqual(identifierGaps(p.home, p.root, OLD_NAME), []);
  assert.deepEqual(identifierGaps(p.home, p.root, NAME), [settings(p.root)]);
  write(settings(p.root), { permissions: { deny: ["mcp__aigentrica__design", "mcp__AIgentrica__design"] } });
  assert.deepEqual([identifierGaps(p.home, p.root, NAME), identifierGaps(p.home, p.root, OLD_NAME)], [[], []]);
  assert.ok(existsSync(settings(p.root)));
});
