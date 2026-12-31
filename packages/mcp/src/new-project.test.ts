// F161-04: «New project», server side. The composed lines run in the real shells of this computer, and the whole path is
// tried with the real init in a temporary home: no test touches the real ~/.aigentrica nor GitHub.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { projectKey } from "./history.ts";
import { launcherPaths, updateState } from "./launcher/files.ts";
import { cloneProject, commandLine, nameProblem, newProject, shellChoices, type CloneProject, type NewProject } from "./new-project.ts";
import type { Git } from "./plan-git.ts";
import { addProject, NAME } from "./projects.ts";
import { T } from "./texts/index.ts";

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-new-project-")));
after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const windows = process.platform === "win32";
const server = join(import.meta.dirname, "server.ts");
let n = 0;
function place() {
  const home = join(temp, `home${++n}`);
  const parent = join(temp, `Progetti d'autore ${n}`);
  mkdirSync(join(home, ".aigentrica"), { recursive: true, mode: 0o700 });
  mkdirSync(parent);
  return { home, parent };
}
const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const form = (folder: string, name = "sito", more: object = {}) => ({ name, folder, lang: "it", ...more });
const github = { owner: "anna", repo: "sito", visibility: "private" };
async function answer(home: string, sent: unknown): Promise<NewProject> {
  const { status, result } = await newProject(home, sent, server);
  assert.equal(status, 200, JSON.stringify(result));
  return result as NewProject;
}
async function errors(home: string, sent: unknown) {
  const { status, result } = await newProject(home, sent, server);
  assert.equal(status, 422);
  return (result as { errors: Record<string, string> }).errors;
}

/** Values with what a shell reads: spaces, quotes, variables, substitutions, history, globs, accents in both forms. */
const VALUES = ["a b", "d'autore", "x' (id) 'y", "C:\\d'a (1)\\b", "d'a\\", "d'a$HOME", "d'a!!b", "d'a”b", "''", 'say "hi"', "a$HOME b", "$(id)", "a`id`b", "a!!b", "%PATH%", "perché", "perche\u0301", "a;b&c|d>e", "(a)[b]{c}", "a^b", "#x", "~", "*", "-x", "C:\\Utenti\\Anna\\", "l’apostrofo", "1e5", ""];

test("commandLine: every accepted value reaches the program identical, in the shells of this computer", () => {
  const helper = join(temp, "argv.mjs");
  writeFileSync(helper, "process.stdout.write(JSON.stringify(process.argv.slice(2)));\n");
  const shells: ["posix" | "powershell" | "cmd", string, (line: string) => string[]][] = windows
    ? [["powershell", "powershell.exe", (line) => ["-NoProfile", "-Command", line]], ["posix", "C:\\Program Files\\Git\\bin\\bash.exe", (line) => ["-c", line]]]
    : [["posix", "/bin/zsh", (line) => ["-fc", line]], ["posix", "/bin/bash", (line) => ["-c", line]]];
  let tried = 0;
  for (const [id, path, args] of shells) {
    if (path !== "powershell.exe" && !existsSync(path)) continue;
    for (const value of VALUES) {
      const made = commandLine(id, [process.execPath, helper, value, "end"]);
      if (!("line" in made)) {
        assert.equal(id, "powershell", value);
        continue;
      }
      // PowerShell 5.1 drops an empty argument: the commands have none.
      if (windows && value === "") continue;
      const run = spawnSync(path, args(made.line), { encoding: "utf8" });
      assert.equal(run.stdout, JSON.stringify([value, "end"]), `${path}: ${made.line} ${run.stderr}`);
      tried++;
    }
  }
  assert.ok(tried > 0);
});

test("commandLine: how each shell is quoted, and what it refuses", () => {
  const node = "C:\\Program Files\\nodejs\\node.exe";
  assert.deepEqual(commandLine("posix", ["/usr/bin/node", "d'$x", "--lang"]), { line: "/usr/bin/node 'd'\\''$x' --lang" });
  // F161-QA-01: no '\'' where double quotes read nothing, so that PowerShell does not run the «(…)» of a name.
  assert.deepEqual(commandLine("posix", ["git", "-C", "C:\\L\\x' (calc) 'y"]), { line: `git -C "C:\\L\\x' (calc) 'y"` });
  for (const value of ['d\'"', "d'$", "d'`", "d'!", "d'\u201D", "d'\\\\x", "d'\\"]) assert.match((commandLine("posix", ["git", value]) as { line: string }).line, /'\\''/, value);
  assert.deepEqual(commandLine("powershell", [node, "D:\\d'x", "init"]), { line: `& '${node}' 'D:\\d''x' init` });
  assert.deepEqual(commandLine("powershell", ["git", "-C", "D:\\a b"]), { line: "git -C 'D:\\a b'" }, "no & for a bare name");
  assert.deepEqual(commandLine("cmd", [node, "D:\\d'x & y", "init"]), { line: `"${node}" "D:\\d'x & y" init` });
  for (const char of ['"', "%", "!", "$", "`"]) assert.deepEqual(commandLine("cmd", ["git", `D:\\a${char}b`]), { refused: char });
  for (const char of ['"', "\u2018", "\u2019", "\u201A", "\u201B"]) assert.deepEqual(commandLine("powershell", ["git", `D:\\a${char}b`]), { refused: char });
  for (const char of ["$", "`", "%", "!"]) assert.ok("line" in commandLine("powershell", ["git", `D:\\a${char}b`]), char);
  // SEC-161-09: one line in every shell; the invisible character is named by its code.
  for (const [char, code] of [["\n", "U+000A"], ["\r", "U+000D"], ["\u202E", "U+202E"], ["\u2028", "U+2028"], ["\u2029", "U+2029"]] as const)
    for (const shell of ["posix", "powershell", "cmd"] as const) assert.deepEqual(commandLine(shell, ["git", `/a${char}b`]), { refused: code });
  assert.deepEqual(commandLine("cmd", ["git", "a".repeat(8000)]), { tooLong: true });
  assert.ok("line" in commandLine("powershell", ["git", "a".repeat(8000)]));
});

test("nameProblem: the closed list of characters, reserved names and endings of Windows only there (SEC-161-07)", () => {
  const t = T.newProject;
  for (const name of ["sito", "Però d'esempio (2)", "perche\u0301", "名前", "a_b-c.d, e+f", ".nascosto"]) {
    for (const platform of ["darwin", "win32"] as const) assert.equal(nameProblem(name, platform), undefined, name);
    assert.match(name, NAME, "the registry accepts it too");
  }
  for (const char of ["/", "\\", "$", "%", "`", "!", '"', "&", ";", "’", "*", "?", ":", "<", "|", "#", "~", "=", "@", "[", "😀"]) assert.equal(nameProblem(`a${char}b`, "darwin"), t.nameCharacter(char), char);
  for (const char of ["\n", "\u200B", "\u202E", "\u2028"]) assert.equal(nameProblem(`a${char}b`, "darwin"), t.nameInvisible);
  for (const name of ["", "   "]) assert.equal(nameProblem(name, "darwin"), t.nameEmpty);
  for (const name of [".", ".."]) assert.equal(nameProblem(name, "darwin"), t.nameDots);
  assert.equal(nameProblem("a".repeat(80), "darwin"), undefined);
  assert.equal(nameProblem("a".repeat(81), "darwin"), t.nameLong(80));
  for (const name of ["CON", "nul", "com1", "LPT9.txt", "aux .md"]) {
    assert.equal(nameProblem(name, "win32"), t.nameReserved(name));
    assert.equal(nameProblem(name, "darwin"), undefined);
  }
  for (const name of ["console", "com", "com10"]) assert.equal(nameProblem(name, "win32"), undefined, name);
  for (const name of ["sito.", "sito "]) assert.equal(nameProblem(name, "win32"), t.nameEnd);
});

test("UX-161-04: the shells to choose from, without the terminal; one of another system is refused", async () => {
  assert.deepEqual(shellChoices("darwin").map((s) => s.id), ["posix"]);
  assert.deepEqual(shellChoices("linux"), shellChoices("darwin"));
  assert.deepEqual(shellChoices("win32").map((s) => [s.id, s.terminals]), [["powershell", ["powershell", "pwsh"]], ["cmd", ["cmd"]], ["posix", ["gitbash"]]]);
  const { home, parent } = place();
  if (!windows) assert.equal((await newProject(home, form(parent, "sito", { shell: "cmd" }), server)).status, 400);
});

test("the request is a closed schema: no visibility for the state repository, one required for the code (SEC-161-10)", async () => {
  const { home, parent } = place();
  const bad = [null, {}, { ...form(parent), lang: "fr" }, { ...form(parent), command: "x" }, { ...form(parent), name: 5 }, { ...form(parent), shell: "fish" }, form(parent, "sito", { github: { owner: "anna", repo: "sito" } }), form(parent, "sito", { github: { ...github, visibility: "internal" } }), form(parent, "sito", { github: { ...github, state: "sito-state", stateVisibility: "public" } }), form(parent, "sito", { github: { ...github, state: "sito-state" } }), form(parent, "sito", { github: { ...github, exists: "yes" } })];
  for (const sent of bad) assert.deepEqual(await newProject(home, sent, server), { status: 400, text: T.panel.badRequest }, JSON.stringify(sent));
});

test("one text per wrong field, all together", async () => {
  const { home, parent } = place();
  const t = T.newProject;
  const paths = T.panel.addPath;
  assert.deepEqual(await errors(home, form("sito", "a$b", { github: { owner: "an na", repo: "è", visibility: "public" } })), { name: t.nameCharacter("$"), folder: paths.relative, owner: t.owner, repo: t.repo });
  assert.deepEqual(await errors(home, form("//server/x")), { folder: paths.network });
  assert.deepEqual(await errors(home, form(join(parent, "assente"))), { folder: paths.notDir });
  assert.deepEqual(await errors(home, form("")), { folder: paths.empty });
  assert.deepEqual(await errors(home, form(parent, "sito", { github: { ...github, repo: "x.git" } })), { repo: t.repoGit });
  assert.deepEqual(await errors(home, form(parent, "sito", { github: { ...github, owner: "a/b", repo: "c/d" } })), { owner: t.owner, repo: t.repo });
  // ~/.aigentrica, as the parent and as the destination, also through a link.
  assert.deepEqual(await errors(home, form(join(home, ".aigentrica"))), { folder: t.reserved });
  assert.deepEqual(await errors(home, form(home, ".aigentrica")), { folder: t.reserved });
  if (windows) return;
  symlinkSync(join(home, ".aigentrica"), join(parent, "link"));
  assert.deepEqual(await errors(home, form(parent, "link")), { folder: t.reserved });
  mkdirSync(join(parent, "a\u202Eb"));
  assert.deepEqual(await errors(home, form(join(parent, "a\u202Eb"))), { folder: t.folderInvisible });
});

test("state of the destination: free, taken, registered; the home is fine as a parent, and nothing is written", async () => {
  const { home, parent } = place();
  const root = join(parent, "sito");
  const free = await answer(home, form(parent));
  assert.deepEqual({ ...free, commands: Object.keys(free.commands) }, { id: projectKey(root), root, state: "free", repo: "new", shells: shellChoices(process.platform), shell: free.shell, commands: ["create"], refused: null, done: [] });
  assert.equal((await answer(home, form(home))).state, "free");
  assert.equal((await answer(home, form("~"))).root, join(home, "sito"));
  mkdirSync(root);
  assert.equal((await answer(home, form(parent))).state, "free", "an empty folder");
  assert.deepEqual([readdirSync(root), readdirSync(join(home, ".aigentrica"))], [[], []], "nothing written");
  writeFileSync(join(root, "a.txt"), "x");
  const taken = await answer(home, form(parent, "sito", { github }));
  assert.deepEqual([taken.state, taken.repo, taken.commands], ["taken", null, {}]);
  writeFileSync(join(parent, "file"), "x");
  assert.equal((await answer(home, form(parent, "file"))).state, "taken");
  if (!windows) {
    symlinkSync(join(parent, "nowhere"), join(parent, "broken"));
    assert.equal((await answer(home, form(parent, "broken"))).state, "taken");
  }
  addProject(root, "Altro nome", home);
  const registered = await answer(home, form(parent));
  assert.deepEqual([registered.state, registered.repo, registered.commands], ["registered", null, {}], "recognised by path, not by name");
  rmSync(root, { recursive: true });
  const gone = await answer(home, form(parent, "sito", { github }));
  assert.deepEqual([gone.state, gone.repo, gone.commands], ["registered", null, {}], "registered, its folder gone");
  writeFileSync(join(home, ".aigentrica", "projects.json"), "{");
  assert.equal((await newProject(home, form(parent), server)).status, 500);
});

test("SEC-161-01: no GitHub command inside another repository, before and after the creation, nor without main and develop", async () => {
  const { home, parent } = place();
  git(parent, "init", "-q", "-b", "main");
  git(parent, "commit", "-q", "--allow-empty", "-m", "x");
  git(parent, "branch", "develop");
  const before = await answer(home, form(parent, "sito", { github }));
  assert.deepEqual([before.state, before.repo, Object.keys(before.commands)], ["free", "inside", ["create"]]);
  const root = join(parent, "sito");
  mkdirSync(root);
  writeFileSync(join(root, "a.txt"), "x");
  addProject(root, undefined, home);
  const inside = await answer(home, form(parent, "sito", { github }));
  assert.deepEqual([inside.state, inside.repo, inside.commands], ["registered", "inside", {}]);
  git(root, "init", "-q", "-b", "main");
  assert.equal((await answer(home, form(parent, "sito", { github }))).repo, "noBranches");
  git(root, "commit", "-q", "--allow-empty", "-m", "x");
  assert.equal((await answer(home, form(parent, "sito", { github }))).repo, "noBranches", "main alone");
  git(root, "branch", "develop");
  // SEC-161-03: a GIT_DIR of the panel's environment does not choose the repository.
  process.env.GIT_DIR = join(parent, ".git");
  try {
    assert.equal((await answer(home, form(parent, "sito", { github }))).repo, "ready");
  } finally {
    delete process.env.GIT_DIR;
  }
});

test("without git: the project can be created, with no repository", { skip: windows }, async () => {
  const { home, parent } = place();
  const { PATH } = process.env;
  process.env.PATH = parent;
  try {
    assert.equal((await answer(home, form(parent, "sito", { github }))).repo, "noGit");
  } finally {
    process.env.PATH = PATH;
  }
});

test("UX-161-02: the command shown creates the project; then the same form gives the GitHub commands, main first", { skip: windows }, async () => {
  const { home, parent } = place();
  const name = "Però d'esempio (2)";
  const sent = form(parent, name, { github: { ...github, visibility: "public" } });
  const before = await answer(home, sent);
  assert.deepEqual([Object.keys(before.commands), before.done], [["create"], []]);
  const env = { ...process.env, HOME: home, GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.com", GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.com" };
  const run = (line: string) => spawnSync("/bin/bash", ["-c", line], { cwd: home, env, encoding: "utf8" });
  const created = run(before.commands.create!);
  assert.equal(created.status, 0, created.stderr);
  const made = await answer(home, sent);
  const root = join(parent, name);
  const quoted = `"${root}"`;
  assert.deepEqual([made.id, made.root, made.state, made.repo, made.done], [before.id, root, "registered", "ready", ["create"]]);
  assert.deepEqual(made.commands, {
    repo: `gh repo create github.com/anna/sito --public --source ${quoted} --remote origin`,
    main: `git -C ${quoted} push -u origin main`,
    develop: `git -C ${quoted} push -u origin develop`,
  });
  // Already on GitHub and empty: only the remote is added, and the line runs as written.
  const there = await answer(home, form(parent, name, { github: { ...github, exists: true } }));
  assert.equal(there.commands.repo, `git -C ${quoted} remote add origin https://github.com/anna/sito.git`);
  const added = run(there.commands.repo!);
  assert.equal(added.status, 0, added.stderr);
  assert.deepEqual((await answer(home, sent)).done, ["create", "repo"]);
  // As after the two pushes, without the network.
  git(root, "update-ref", "refs/remotes/origin/main", "main");
  assert.deepEqual((await answer(home, sent)).done, ["create", "repo", "main"]);
  git(root, "update-ref", "refs/remotes/origin/develop", "develop");
  const all = await answer(home, form(parent, name, { github: { ...github, owner: "Anna" } }));
  assert.deepEqual([all.repo, all.done, Object.keys(all.commands)], ["ready", ["create", "repo", "main", "develop"], ["repo", "main", "develop"]]);
  assert.deepEqual((await answer(home, form(parent, name))).done, ["create"], "without GitHub in the form");
  const other = await answer(home, form(parent, name, { github: { ...github, repo: "altro" } }));
  assert.deepEqual([other.repo, other.commands, other.done], ["otherRemote", {}, ["create"]]);
  git(root, "remote", "set-url", "origin", "https://gitlab.com/anna/sito.git");
  assert.equal((await answer(home, sent)).repo, "otherRemote", "not on GitHub at all");
});

test("the launcher's start.mjs is used when it has a version, the panel's script otherwise", async () => {
  const { home, parent } = place();
  assert.match((await answer(home, form(parent))).commands.create!, /server\.ts/);
  const dir = join(home, ".aigentrica");
  mkdirSync(join(dir, "launcher"), { mode: 0o700 });
  writeFileSync(join(dir, "launcher", "start.mjs"), "");
  assert.match((await answer(home, form(parent))).commands.create!, /server\.ts/, "a launcher without a version");
  updateState(launcherPaths(home), (state) => (state.installed["2.19.0"] = { integrity: "sha512-x", commit: "a".repeat(40), logIndex: "1", installedAt: "2026-12-25T10:00:00.000Z", requires: 1 }));
  const { commands } = await answer(home, form(parent));
  assert.match(commands.create!, /start\.mjs/);
});

const offline: Git = () => assert.fail("git asked for the network");
async function clone(home: string, sent: object, run: Git = offline): Promise<CloneProject> {
  const { status, result } = await cloneProject(home, sent, run);
  assert.equal(status, 200, JSON.stringify(result));
  return result as CloneProject;
}

test("cloneProject: the address as the user copies it, or owner/name; anything else is refused", async () => {
  const { home, parent } = place();
  const t = T.newProject;
  for (const repo of ["anna/sito", "https://github.com/anna/sito", "https://github.com/anna/sito.git", "https://github.com/anna/sito/", "https://github.com/anna/sito.git/", "git@github.com:anna/sito.git"]) {
    const made = await clone(home, { repo, folder: parent });
    assert.deepEqual([made.repo, made.root, made.id], ["anna/sito", join(parent, "sito"), projectKey(join(parent, "sito"))], repo);
  }
  for (const repo of ["", "sito", "https://gitlab.com/anna/sito", "https://github.com.evil.example/anna/sito", "http://github.com/anna/sito", "https://github.com/anna/sito/tree/main", "anna/si to", " anna/sito", "-anna/sito", "../sito", "anna/..", "anna/$(id)", "anna/sito;id"])
    assert.deepEqual(await cloneProject(home, { repo, folder: parent }, offline), { status: 422, result: { errors: { repo: t.cloneRepo } } }, repo);
  assert.deepEqual(await cloneProject(home, { repo: "anna/sito.git", folder: parent }, offline), { status: 422, result: { errors: { repo: t.repoGit } } });
  assert.deepEqual(await cloneProject(home, { repo: "x", folder: "a" }, offline), { status: 422, result: { errors: { repo: t.cloneRepo, folder: T.panel.addPath.relative } } });
  assert.deepEqual(await cloneProject(home, { repo: "anna/.aigentrica", folder: home }, offline), { status: 422, result: { errors: { folder: t.reserved } } });
  for (const sent of [null, {}, { repo: "anna/sito" }, { repo: "anna/sito", folder: parent, look: "yes" }, { repo: "anna/sito", folder: parent, command: "x" }])
    assert.deepEqual(await cloneProject(home, sent, offline), { status: 400, text: T.panel.badRequest }, JSON.stringify(sent));
});

test("cloneProject: free, cloning, ready, taken, registered; the command only when free, and nothing is written", async () => {
  const { home, parent } = place();
  const root = join(parent, "sito");
  const sent = { repo: "anna/sito", folder: parent };
  const state = async () => {
    const made = await clone(home, sent);
    assert.equal(made.command !== null, made.state === "free");
    return made.state;
  };
  const free = await clone(home, sent);
  assert.deepEqual([free.state, free.contents, free.refused], ["free", null, null]);
  // The parent has spaces and an apostrophe.
  if (!windows) assert.equal(free.command, `git clone https://github.com/anna/sito.git "${root}"`);
  assert.deepEqual([readdirSync(parent), readdirSync(join(home, ".aigentrica"))], [[], []], "nothing written");
  mkdirSync(root);
  assert.equal(await state(), "free", "an empty folder");
  writeFileSync(join(root, "a.txt"), "x");
  assert.equal(await state(), "taken");
  git(root, "init", "-q", "-b", "main");
  assert.equal(await state(), "taken", "a repository without origin");
  git(root, "remote", "add", "origin", "https://github.com/Anna/Sito.git");
  assert.equal(await state(), "cloning", "no commit yet");
  git(root, "commit", "-q", "--allow-empty", "-m", "x");
  assert.equal(await state(), "ready");
  writeFileSync(join(root, ".git", "index.lock"), "");
  assert.equal(await state(), "cloning");
  rmSync(join(root, ".git", "index.lock"));
  assert.equal((await clone(home, { repo: "altri/sito", folder: parent })).state, "taken", "same name, another origin");
  mkdirSync(join(root, "dentro"));
  writeFileSync(join(root, "dentro", "a.txt"), "x");
  assert.equal((await clone(home, { repo: "anna/dentro", folder: root })).state, "taken", "a folder inside another repository");
  addProject(root, undefined, home);
  assert.equal(await state(), "registered");
  git(root, "remote", "set-url", "origin", "https://github.com/anna/altro.git");
  assert.equal(await state(), "taken", "registered with another origin");
  git(root, "remote", "remove", "origin");
  assert.equal(await state(), "taken", "registered without origin");
  rmSync(root, { recursive: true });
  assert.equal(await state(), "free", "registered, its folder gone");
  writeFileSync(join(parent, "file"), "x");
  assert.equal((await clone(home, { repo: "anna/file", folder: parent })).state, "taken");
});

test("cloneProject: with look, GitHub is asked whether the repository is empty; its errors stay here", async () => {
  const { home, parent } = place();
  const exit = { code: 0 as number | null, stdout: "", stderr: "", timedOut: false };
  for (const [made, contents] of [
    [{}, "empty"],
    [{ stdout: "0123\trefs/heads/main\n" }, "full"],
    [{ code: 128, stderr: "secret" }, "unknown"],
    [{ code: null, timedOut: true }, "unknown"],
    [{ code: -1 }, "unknown"],
  ] as const) {
    const asked: unknown[] = [];
    const answered = await clone(home, { repo: "anna/sito", folder: parent, look: true }, async (...args) => (asked.push(args), { ...exit, ...made }));
    assert.equal(answered.contents, contents);
    assert.doesNotMatch(JSON.stringify(answered), /secret/);
    assert.deepEqual(asked, [[home, ["ls-remote", "--", "https://github.com/anna/sito.git"], 15_000]]);
  }
  assert.equal((await clone(home, { repo: "anna/sito", folder: parent, look: false })).contents, null);
});
