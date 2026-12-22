// migrate (F150-08): what versions before F150 left in a project, found and removed after a confirmation, with a
// separate ok for the files tracked by git. Temporary homes and projects with made-up data; Claude Code's command is a
// spy, git is answered by the test: nothing touches the real ~/.claude.json or ~/.aigentrica.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import type { Run } from "./client-config.ts";
import { STOP_COMMAND } from "./init.ts";
import { allRoots, applyPlan, findItems, gitTracked, planFor, runMigrate, type MigrateIo } from "./migrate.ts";
import { migrateProject, migrations } from "./panel-api.ts";
import { registeredLang } from "./project-lang.ts";
import { addProject, readRegistry, registryPath, runProjects } from "./projects.ts";
import { T } from "./texts/index.ts";

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-migrate-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;

const OLD_HOOK = "npx -y --prefer-offline @aigentrica/mcp@1.1.0 check --hook";
const write = (path: string, value: unknown) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`);
};
const read = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;

/** A home with the user-scope entry and a project made before F150: .mcp.json at 1.1.0 with --lang en, the old Stop hook. */
function place(options: { local?: boolean; user?: boolean; otherServer?: boolean } = {}) {
  const home = join(temp, `home${++n}`);
  const root = join(temp, `project${n}`);
  mkdirSync(join(home, ".aigentrica"), { recursive: true, mode: 0o700 });
  mkdirSync(root, { recursive: true });
  const servers: Record<string, unknown> = { aigentrica: { command: "npx", args: ["-y", "@aigentrica/mcp@1.1.0", "--lang", "en"] } };
  if (options.otherServer) servers.other = { command: "other" };
  write(join(root, ".mcp.json"), { mcpServers: servers });
  write(join(root, ".claude", "settings.json"), { hooks: { Stop: [{ hooks: [{ type: "command", command: OLD_HOOK, timeout: 30 }] }], UserPromptSubmit: [{ hooks: [{ type: "command", command: "echo hi" }] }] }, permissions: { ask: ["Bash(git push:*)"] } });
  const claude: Record<string, unknown> = {};
  if (options.user !== false) claude.mcpServers = { aigentrica: { command: "/opt/homebrew/bin/node", args: [join(home, ".aigentrica", "launcher", "start.mjs")] } };
  if (options.local) claude.projects = { [root]: { mcpServers: { aigentrica: { command: "npx", args: ["-y", "@aigentrica/mcp@1.5.0", "--lang", "it"] } } } };
  write(join(home, ".claude.json"), claude);
  return { home, root };
}

/** Claude Code's command, recorded; `missing` as if it were not installed. */
function spy(missing = false) {
  const calls: Array<{ command: string; args: string[] }> = [];
  const run: Run = async (command, args) => (calls.push({ command, args }), missing ? { status: null, stdout: "", stderr: "", missing: true } : { status: 0, stdout: "", stderr: "" });
  return { calls, run };
}
const none = () => false;

test("findItems: the project entry with its version and language, the local entry, the old hooks of both settings files", () => {
  const { home, root } = place({ local: true });
  write(join(root, ".claude", "settings.local.json"), { hooks: { Stop: [{ hooks: [{ type: "command", command: OLD_HOOK }] }] } });
  const items = findItems(root, { home, tracked: (_, file) => file === ".mcp.json" });
  assert.deepEqual(items, [
    { kind: "project", file: ".mcp.json", tracked: true, version: "1.1.0", lang: "en", removesFile: true },
    { kind: "local", version: "1.5.0", lang: "it" },
    { kind: "hook", file: ".claude/settings.json", tracked: false, command: OLD_HOOK },
    { kind: "hook", file: ".claude/settings.local.json", tracked: false, command: OLD_HOOK },
  ]);
  // The local --lang wins, as the local entry does in Claude Code; the folder is not registered, so it will be.
  const plan = planFor(root, { home, tracked: none });
  assert.equal(plan.lang, "it");
  assert.equal(plan.register, true);
  // A project made by init since F150-07 has nothing to migrate.
  write(join(root, ".claude", "settings.json"), { hooks: { Stop: [{ hooks: [{ type: "command", command: STOP_COMMAND }] }] } });
  rmSync(join(root, ".mcp.json"));
  rmSync(join(root, ".claude", "settings.local.json"));
  assert.deepEqual(findItems(root, { home: join(temp, "nobody"), tracked: none }), []);
});

test("findItems: a .claude folder that is a link out of the project is neither read nor written", () => {
  const { home, root } = place();
  const outside = join(temp, `outside${n}`);
  write(join(outside, "settings.json"), { hooks: { Stop: [{ hooks: [{ type: "command", command: OLD_HOOK }] }] } });
  rmSync(join(root, ".claude"), { recursive: true });
  symlinkSync(outside, join(root, ".claude"), "junction");
  assert.deepEqual(findItems(root, { home, tracked: none }).map((i) => i.kind), ["project"]);
});

test("CR-150-05: a repository git refuses to read counts as tracked; a folder without a repository does not", () => {
  const repo = join(temp, "refused", "inner");
  // git answers 128 to a broken .git, as to a folder of another owner.
  write(join(temp, "refused", ".git"), "not a repository");
  mkdirSync(repo, { recursive: true });
  assert.equal(gitTracked(repo, ".mcp.json"), true);
  const outside = join(temp, "no-repository");
  mkdirSync(outside);
  assert.equal(gitTracked(outside, ".mcp.json"), false);
});

test("applyPlan: tracked files only with the second ok; the language goes to the registry before anything else", async () => {
  const { home, root } = place({ local: true });
  const plan = planFor(root, { home, tracked: () => true });
  const claude = spy();
  const first = await applyPlan(plan, { home, run: claude.run, tracked: false });
  assert.deepEqual(first.applied.map((a) => [a.item.kind, a.outcome]), [["project", "skipped"], ["local", "done"], ["hook", "skipped"]]);
  assert.deepEqual(claude.calls, [{ command: "claude", args: ["mcp", "remove", "aigentrica", "--scope", "local"] }]);
  assert.equal(first.lang, "it");
  const registry = readRegistry(home);
  assert.ok("projects" in registry && registry.projects[0]!.root === root && registry.projects[0]!.lang === "it");
  assert.equal(read(registryPath(home)).version, 3);
  assert.ok(existsSync(join(root, ".mcp.json")), "tracked, without the ok: untouched");

  const second = await applyPlan(planFor(root, { home, tracked: () => true }), { home, run: spy().run, tracked: true });
  assert.ok(second.applied.every((a) => a.outcome === "done"));
  assert.equal(second.lang, undefined, "the registry already has a language: it is not replaced");
  assert.ok(!existsSync(join(root, ".mcp.json")), "only aigentrica in it: the file goes");
  const settings = read(join(root, ".claude", "settings.json")) as { hooks: { Stop: Array<{ hooks: Array<Record<string, unknown>> }>; UserPromptSubmit: unknown }; permissions: unknown };
  assert.deepEqual(settings.hooks.Stop[0]!.hooks[0], { type: "command", command: STOP_COMMAND, timeout: 30 });
  assert.deepEqual(settings.hooks.UserPromptSubmit, [{ hooks: [{ type: "command", command: "echo hi" }] }]);
  assert.deepEqual(settings.permissions, { ask: ["Bash(git push:*)"] });
});

test("applyPlan: another server in .mcp.json stays; without Claude Code the local entry stays and it says so", async () => {
  const { home, root } = place({ otherServer: true, local: true });
  const result = await applyPlan(planFor(root, { home, tracked: none }), { home, run: spy(true).run, tracked: false });
  assert.deepEqual(read(join(root, ".mcp.json")), { mcpServers: { other: { command: "other" } } });
  assert.equal(result.noClaude, true);
  assert.equal(result.applied.find((a) => a.item.kind === "local")?.outcome, "failed");
});

function io(answers: boolean[] | undefined, tracked = none) {
  const lines: string[] = [];
  const claude = spy();
  const value: MigrateIo = {
    out: (text) => lines.push(text),
    ask: answers ? async () => answers.shift() ?? false : undefined,
    run: () => claude.run,
    tracked,
    autoUpdate: () => true,
  };
  return { value, lines, claude };
}

test("runMigrate: preview, then nothing written without a confirmation, without a terminal or without the user entry", async () => {
  const { home, root } = place();
  const before = readFileSync(join(root, ".mcp.json"), "utf8");
  const refused = io([false]);
  assert.equal(await runMigrate([root], home, refused.value), 0);
  assert.ok(refused.lines.includes(T.migrate.preview) && refused.lines.includes(T.migrate.cancelled));
  assert.ok(refused.lines.some((l) => l.includes(T.migrate.projectFile("1.1.0"))));
  const noTerminal = io(undefined);
  assert.equal(await runMigrate([root], home, noTerminal.value), 1);
  assert.ok(noTerminal.lines.includes(T.migrate.needYes));
  const other = place({ user: false });
  const noUser = io([true]);
  assert.equal(await runMigrate([other.root], other.home, noUser.value), 1);
  assert.ok(noUser.lines.includes(T.migrate.noUser));
  assert.equal(readFileSync(join(root, ".mcp.json"), "utf8"), before);
  assert.ok(existsSync(join(other.root, ".mcp.json")));
  assert.equal(await runMigrate(["a", "b"], home, io([]).value), 2);
});

test("runMigrate: yes, then no to the tracked files; --yes --tracked changes them; a second run has nothing to do", async () => {
  const { home, root } = place();
  const asked = io([true, false], () => true);
  assert.equal(await runMigrate([root], home, asked.value), 0);
  assert.ok(existsSync(join(root, ".mcp.json")));
  assert.ok(asked.lines.includes(T.migrate.trackedLeft));
  assert.ok(asked.lines.includes(T.setup.autoUpdateOn), "the announcement of the automatic update (PRIV-150, F150-05)");
  const forced = io(undefined, () => true);
  assert.equal(await runMigrate([root, "--yes", "--tracked"], home, forced.value), 0);
  assert.ok(!existsSync(join(root, ".mcp.json")));
  assert.ok(forced.lines.includes(T.migrate.commitTracked));
  const again = io(undefined);
  assert.equal(await runMigrate([root], home, again.value), 0);
  assert.deepEqual(again.lines, [T.migrate.nothing]);
});

test("runMigrate --all: the registered projects and the folders with a local entry", async () => {
  const { home, root } = place();
  const local = join(temp, `local${n}`);
  mkdirSync(local);
  const claude = read(join(home, ".claude.json"));
  write(join(home, ".claude.json"), { ...claude, projects: { [local]: { mcpServers: { aigentrica: { command: "npx" } } }, [join(temp, "gone")]: { mcpServers: { aigentrica: {} } } } });
  addProject(root, "Prova", home);
  assert.deepEqual(allRoots(home), [local, root].sort());
  const run = io(undefined);
  assert.equal(await runMigrate(["--all", "--yes"], home, run.value), 0);
  assert.equal(run.claude.calls.length, 1, "the local entry of the second folder");
  assert.ok(!existsSync(join(root, ".mcp.json")));
});

test("projects lang: sets and removes a project's language; registeredLang finds the closest registered folder", async () => {
  const { home, root } = place();
  addProject(root, "Prova", home);
  const quiet = process.stdout.write.bind(process.stdout);
  process.stdout.write = (() => true) as typeof process.stdout.write;
  try {
    assert.equal(await runProjects(["lang", "Prova", "en"], home), 0);
    assert.equal(registeredLang(home, root), "en");
    mkdirSync(join(root, "sub"));
    assert.equal(registeredLang(home, join(root, "sub")), "en");
    assert.equal(registeredLang(home, temp), undefined);
    assert.equal(await runProjects(["lang", "Prova", "fr"], home), 2);
    assert.equal(await runProjects(["lang", "Prova"], home), 2);
    assert.equal(await runProjects(["lang", "Prova", "none"], home), 0);
    assert.equal(registeredLang(home, root), undefined);
    assert.equal(read(registryPath(home)).version, 1, "without languages the registry goes back to the version older packages read");
  } finally {
    process.stdout.write = quiet;
  }
  // An entry whose id is not the key of its root does not count (as in projects.ts).
  write(registryPath(home), { version: 3, packageVersion: "x", projects: [{ id: "0".repeat(32), name: "x", root, addedAt: "2026-12-22T10:00:00.000Z", lang: "en" }] });
  assert.equal(registeredLang(home, root), undefined);
});

test("panel (F150-08): the list of registered projects to migrate, and a migration only with the preview's fingerprint", async () => {
  const { home, root } = place();
  addProject(root, "Prova", home);
  const list = await migrations(home, none);
  assert.equal(list.user, true);
  assert.equal(list.projects.length, 1);
  const [view] = list.projects;
  assert.equal(view!.name, "Prova");
  assert.equal(view!.lang, "en");
  assert.equal(view!.register, false);
  const claude = spy();
  const ctx = { home, claude: () => claude.run };
  assert.equal((await migrateProject(ctx, "nope", view!.fingerprint, false, none)).status, 404);
  assert.equal((await migrateProject(ctx, view!.id, "0".repeat(32), false, none)).status, 409);
  assert.ok(existsSync(join(root, ".mcp.json")), "a stale fingerprint writes nothing");
  const done = await migrateProject(ctx, view!.id, view!.fingerprint, false, none);
  assert.equal(done.status, 200);
  assert.ok(done.result!.applied.every((a) => a.outcome === "done"));
  assert.equal(done.result!.lang, "en");
  assert.deepEqual((await migrations(home, none)).projects, []);
});
