// F177-07: the first push of a new project. GitHub is a folder of bare repositories on this computer: git's configuration
// sends github.com there, and GIT_ALLOW_PROTOCOL keeps every git of these tests off the network. The real init runs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { after, test } from "node:test";
import { approveFirstPush, APPROVAL_MS, prepareFirstPush, stopOf, type FirstPush, type FirstPushContext, type Stop } from "./first-push.ts";
import { pushedBranches } from "./new-project.ts";
import { runGit, type Git } from "./plan-git.ts";
import { addProject } from "./projects.ts";
import { servePanel } from "./panel-process.ts";
import { T } from "./texts/index.ts";

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-first-push-")));
after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const ME = "Anna Rossi <anna@example.com>";
const config = join(temp, "gitconfig");
const identity = (name = "Anna Rossi", email = "anna@example.com", more = "") => writeFileSync(config, `[user]\n${name ? `\tname = ${name}\n\temail = ${email}\n` : "\tuseConfigOnly = true\n"}${more}`);
/** In git's configuration a backslash is an escape: Windows paths go with the slash. */
const slashed = (path: string) => path.replaceAll("\\", "/");
identity();
Object.assign(process.env, { GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: "1", GIT_ALLOW_PROTOCOL: "file" });
for (const name of ["GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL", "EMAIL"]) delete process.env[name];

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const NAME = "sito d'autore";
const github = { owner: "anna", repo: "sito", visibility: "private" };

let n = 0;
/** A home, a folder for the projects and a GitHub with an empty anna/sito; `calls`: what went to git's network commands. */
function place(options: { status?: number | "down"; fail?: (args: string[]) => string | "timeout" | undefined } = {}) {
  const base = join(temp, String(++n));
  const home = join(base, "home");
  const parent = join(base, "Progetti");
  const remotes = join(base, "github");
  const remote = join(remotes, "anna", "sito.git");
  for (const dir of [join(home, ".aigentrica"), parent, remote]) mkdirSync(dir, { recursive: true, mode: 0o700 });
  git(remote, "init", "-q", "--bare", "-b", "main");
  const calls: string[][] = [];
  const asked: string[] = [];
  const settings = { ...options };
  const local: Git = (cwd, args, timeout) => {
    calls.push(args);
    const stderr = settings.fail?.(args);
    if (stderr !== undefined) return Promise.resolve({ code: stderr === "timeout" ? null : 128, stdout: "", stderr, timedOut: stderr === "timeout" });
    return runGit(cwd, ["-c", `url.${pathToFileURL(remotes).href}/.insteadOf=https://github.com/`, ...args], timeout);
  };
  const get = ((url: string, init: RequestInit) => {
    asked.push(url);
    assert.equal(new Headers(init.headers).has("authorization"), false, "asked as anyone");
    return settings.status === "down" ? Promise.reject(new Error("no network")) : Promise.resolve(new Response("{}", { status: settings.status ?? 404 }));
  }) as typeof fetch;
  const ctx: FirstPushContext = { home, git: local, get, script: join(import.meta.dirname, "server.ts") };
  const form = (more: object = { github }) => ({ name: NAME, folder: parent, lang: "it", ...more });
  const result = ({ status, result, text }: { status: number; result?: unknown; text?: string }) => {
    assert.equal(status, 200, text ?? JSON.stringify(result));
    return result as FirstPush;
  };
  return {
    ctx, home, remote, calls, asked, settings, form, root: join(parent, NAME),
    prepare: async (more?: object) => result(await prepareFirstPush(ctx, form(more))),
    approve: async (view: FirstPush, send = true) => result(await approveFirstPush(ctx, { approval: view.approval, send })),
    refs: () => git(remote, "for-each-ref", "--format=%(refname)").split("\n").filter(Boolean),
    pushes: () => calls.filter((args) => args.includes("push")),
  };
}
/** Something already on GitHub, from another clone. */
function fill(p: ReturnType<typeof place>, ...refspecs: string[]) {
  const other = join(temp, `other${n}`);
  git(temp, "init", "-q", "-b", "main", other);
  git(other, "commit", "-q", "--allow-empty", "-m", "theirs");
  git(other, "tag", "v1");
  git(other, "push", "-q", p.remote, ...refspecs);
}

test("RQ5: an empty repository gets main, then develop, with the files, author and visibility that were shown", async () => {
  const p = place();
  const view = await p.prepare();
  assert.deepEqual({ stopped: view.stopped, sendable: view.sendable, done: view.done, authors: view.authors, visibility: view.visibility }, { stopped: null, sendable: true, done: [], authors: [ME], visibility: "private" });
  assert.ok(view.files.includes("AGENTS.md") && view.files.includes("plan/README.md"));
  assert.equal(existsSync(p.root), false, "prepare writes nothing");
  assert.deepEqual(p.asked, ["https://api.github.com/repos/anna/sito"]);

  const end = await p.approve(view);
  assert.deepEqual({ done: end.done, stopped: end.stopped, approval: end.approval, sendable: end.sendable }, { done: ["files", "commit", "main", "develop"], stopped: null, approval: null, sendable: false });
  assert.deepEqual(p.refs(), ["refs/heads/develop", "refs/heads/main"]);
  assert.equal(git(p.remote, "rev-parse", "main"), git(p.root, "rev-parse", "HEAD"));
  assert.equal(git(p.remote, "rev-parse", "develop"), git(p.root, "rev-parse", "HEAD"));
  assert.deepEqual(git(p.remote, "ls-tree", "-r", "--name-only", "main").split("\n").sort(), [...view.files].sort());
  assert.equal(git(p.root, "rev-parse", "--abbrev-ref", "develop@{upstream}"), "origin/develop");
  assert.equal(git(p.root, "config", "remote.origin.url"), "https://github.com/anna/sito.git");
  // main first, so it is the default branch; never a plain force, never tags.
  assert.deepEqual(p.pushes().map((args) => args.at(-1)!.replace(/^[0-9a-f]+/, "sha")), ["sha:refs/heads/main", "sha:refs/heads/develop"]);
  for (const args of p.pushes()) assert.ok(!args.some((arg) => /^(--force|-f|--tags|--follow-tags|--mirror|--all)$|^\+/.test(arg)), args.join(" "));
  // SEC-177-14: what is published never says where the project is.
  for (const file of view.files) assert.equal(git(p.remote, "show", `main:${file}`).includes(p.root), false, file);
});

test("RQ5: a repository with anything in it is never written, and nothing is created", async () => {
  for (const refspec of ["main", "main:refs/heads/trunk", "v1"]) {
    const p = place();
    fill(p, refspec);
    const before = p.refs();
    const view = await p.prepare();
    assert.equal(view.stopped, "notEmpty", refspec);
    assert.equal(view.sendable, false);
    // The approval left is for this computer only: asked to send, it stops before creating.
    const end = await p.approve(view);
    assert.equal(end.stopped, "notEmpty", refspec);
    assert.equal(existsSync(p.root), false);
    assert.deepEqual([p.refs(), p.pushes()], [before, []], refspec);
  }
});

test("RQ5: a repository filled between the confirmation and the push stays as it is", async () => {
  const p = place();
  const view = await p.prepare();
  // The reads still find it empty: only the push itself can notice.
  p.settings.fail = (args) => {
    if (args.includes("push") && p.refs().length === 0) fill(p, "main");
    return undefined;
  };
  const end = await p.approve(view);
  assert.equal(end.stopped, "notEmpty");
  assert.deepEqual(end.done, ["files", "commit"]);
  assert.deepEqual(p.refs(), ["refs/heads/main"]);
  assert.equal(git(p.remote, "log", "-1", "--format=%s", "main"), "theirs");
  assert.equal(git(p.root, "remote"), "", "another repository can still be chosen");

  // A branch or a tag of another name, which the lease of main cannot notice: read again just before.
  for (const refspec of ["main:refs/heads/trunk", "v1"]) {
    const q = place();
    const shown = await q.prepare();
    let reads = 0;
    q.settings.fail = (args) => {
      // prepare's read is gone: approve reads, reads after the creation, then right before main.
      if (args.includes("ls-remote") && ++reads === 3) fill(q, refspec);
      return undefined;
    };
    const stopped = await q.approve(shown);
    assert.deepEqual([stopped.stopped, stopped.done, q.pushes(), q.refs().length], ["notEmpty", ["files", "commit"], [], 1], refspec);
  }
});

test("RQ5: someone writes in the repository after main: develop is not sent, and it says main was", async () => {
  const p = place();
  const view = await p.prepare();
  p.settings.fail = (args) => {
    if (args.includes("ls-remote") && p.refs().join() === "refs/heads/main") fill(p, "main:refs/heads/trunk");
    return undefined;
  };
  const end = await p.approve(view);
  assert.deepEqual([end.stopped, end.done, end.approval], ["filled", ["files", "commit", "main"], null]);
  assert.deepEqual(p.refs(), ["refs/heads/main", "refs/heads/trunk"]);
  assert.deepEqual((await p.prepare()).done, ["files", "commit", "main"]);
});

test("RQ5: without permission or network it says what is done, and the same confirmation resumes from there", async () => {
  const cases: [string, Stop][] = [
    ["remote: Permission to anna/sito.git denied to bruno.\nfatal: unable to access 'https://github.com/anna/sito.git/': The requested URL returned error: 403", "auth"],
    ["ERROR: Permission to anna/sito.git denied to bruno.\nfatal: Could not read from remote repository.", "auth"],
    ["fatal: could not read Username for 'https://github.com': terminal prompts disabled", "auth"],
    [" ! [remote rejected] main -> main (refusing to allow an OAuth App to create or update workflow `.github/workflows/check.yml` without `workflow` scope)", "workflow"],
    [" ! [remote rejected] main -> main (push declined due to repository rule violations)", "refused"],
    ["fatal: unable to access 'https://github.com/anna/sito.git/': Could not resolve host: github.com", "network"],
  ];
  for (const [stderr, reason] of cases) assert.equal(stopOf({ code: 1, stdout: "", stderr, timedOut: false }), reason, stderr);

  const p = place({ fail: (args) => (args.at(-1)?.endsWith("refs/heads/develop") ? cases[0]![0] : undefined) });
  const stopped = await p.approve(await p.prepare());
  assert.deepEqual([stopped.stopped, stopped.done, stopped.sendable], ["auth", ["files", "commit", "main"], true]);
  assert.deepEqual(stopped.authors, [ME]);
  assert.deepEqual(p.refs(), ["refs/heads/main"]);
  delete p.settings.fail;
  const end = await p.approve(stopped);
  assert.deepEqual([end.stopped, end.done], [null, ["files", "commit", "main", "develop"]]);
  assert.equal(p.pushes().filter((args) => args.at(-1)!.endsWith("refs/heads/main")).length, 1, "main is not sent twice");
});

test("RQ5: no network before the creation creates nothing; the project can still be made on this computer", async () => {
  const p = place({ fail: () => "fatal: unable to access 'https://github.com/anna/sito.git/': Could not resolve host: github.com" });
  const view = await p.prepare();
  assert.deepEqual([view.stopped, view.sendable, view.visibility], ["network", false, null]);
  assert.deepEqual(p.asked, [], "GitHub's API is not asked about a repository git does not reach");
  const alone = await p.approve(view, false);
  assert.deepEqual(alone.done, ["files", "commit"]);
  assert.deepEqual(p.pushes(), []);
  assert.equal(git(p.root, "remote"), "", "no origin added");
  // With the network back, the repository made that way is sent after a new confirmation.
  delete p.settings.fail;
  const again = await p.prepare();
  assert.deepEqual([again.stopped, again.sendable, again.visibility], [null, true, "private"]);
  assert.deepEqual((await p.approve(again)).done, ["files", "commit", "main", "develop"]);
});

test("RQ5: a push with no answer is read again from GitHub", async () => {
  const p = place();
  const view = await p.prepare();
  p.settings.fail = (args) => {
    if (!args.at(-1)?.endsWith("refs/heads/develop")) return undefined;
    // It arrived, but the answer did not.
    git(p.remote, "update-ref", "refs/heads/develop", git(p.remote, "rev-parse", "main"));
    return "timeout";
  };
  const end = await p.approve(view);
  assert.deepEqual([end.stopped, end.done], [null, ["files", "commit", "main", "develop"]]);
  // The page goes on from what git knows of origin.
  assert.deepEqual(await pushedBranches(p.root), ["main", "develop"]);
  assert.equal(git(p.root, "rev-parse", "--abbrev-ref", "develop@{upstream}"), "origin/develop");
});

test("a double click creates and sends once; an approval lasts ten minutes", async () => {
  const p = place();
  const view = await p.prepare();
  const other = await p.prepare();
  const sent = { approval: view.approval, send: true };
  const [first, twice, elsewhere] = await Promise.all([approveFirstPush(p.ctx, sent), approveFirstPush(p.ctx, sent), approveFirstPush(p.ctx, { approval: other.approval, send: true })]);
  assert.equal(first.status, 200);
  assert.deepEqual(twice, { status: 409, text: T.newProject.expired });
  assert.deepEqual(elsewhere, { status: 409, text: T.newProject.busy }, "another page with the same project");
  assert.equal(p.pushes().length, 2);

  const late = place();
  const old = await late.prepare();
  late.ctx.now = () => Date.now() + APPROVAL_MS + 1;
  assert.deepEqual(await approveFirstPush(late.ctx, { approval: old.approval, send: true }), { status: 409, text: T.newProject.expired });
  assert.equal(existsSync(late.root), false);
});

test("anything different from what was shown stops before leaving this computer", async () => {
  // Another author, before the creation.
  let p = place();
  let view = await p.prepare();
  identity("Bruno Verdi", "bruno@example.com");
  assert.deepEqual(await approveFirstPush(p.ctx, { approval: view.approval, send: true }), { status: 409, text: T.newProject.changed });
  assert.equal(existsSync(p.root), false);

  // An author that git gives only inside the new repository: created, not sent, and asked again with that one.
  const work = join(temp, "work.gitconfig");
  writeFileSync(work, "[user]\n\temail = anna@work.example\n");
  p = place();
  identity("Anna Rossi", "anna@example.com", `[includeIf "gitdir:${slashed(p.root)}/"]\n\tpath = ${slashed(work)}\n`);
  view = await p.prepare();
  assert.deepEqual(view.authors, [ME]);
  const again = await p.approve(view);
  assert.deepEqual([again.done, again.authors, again.sendable, p.pushes()], [["files", "commit"], ["Anna Rossi <anna@work.example>"], true, []]);
  assert.deepEqual((await p.approve(again)).done, ["files", "commit", "main", "develop"]);
  identity();

  // The user's own global ignore leaves a file out of the commit: fewer files than shown, asked again.
  p = place();
  view = await p.prepare();
  const ignore = join(temp, "ignore");
  writeFileSync(ignore, ".nvmrc\n");
  identity("Anna Rossi", "anna@example.com", `[core]\n\texcludesFile = ${slashed(ignore)}\n`);
  const fewer = await p.approve(view);
  identity();
  assert.deepEqual([fewer.done, fewer.files.length, fewer.sendable, p.pushes()], [["files", "commit"], view.files.length - 1, true, []]);

  // The repository turned public.
  p = place();
  view = await p.prepare();
  p.settings.status = 200;
  assert.equal((await approveFirstPush(p.ctx, { approval: view.approval, send: true })).status, 409);
  assert.equal(existsSync(p.root), false);

  // A commit made again: its message is shown, and one changed after the confirmation is not sent.
  p = place();
  await p.approve(await p.prepare(), false);
  view = await p.prepare();
  assert.equal(view.message, null, "init's own");
  git(p.root, "commit", "-q", "--amend", "-m", "Per Bruno", "-m", "riservato");
  git(p.root, "branch", "-f", "main");
  assert.equal((await approveFirstPush(p.ctx, { approval: view.approval, send: true })).status, 409);
  assert.equal((await p.prepare()).message, "Per Bruno\n\nriservato");
  assert.deepEqual(p.pushes(), []);

  // A commit that is not the start files any more: only the commands are left.
  p = place();
  await p.approve(await p.prepare(), false);
  for (const [file, text] of [["AGENTS.md", "mine\n"], ["segreto.txt", "x\n"]] as const) {
    const before = git(p.root, "rev-parse", "HEAD");
    writeFileSync(join(p.root, file), text);
    git(p.root, "add", "-A");
    git(p.root, "commit", "-q", "--amend", "--no-edit");
    git(p.root, "branch", "-f", "main");
    view = await p.prepare();
    assert.deepEqual([view.stopped, view.sendable, view.approval], ["changed", false, null], file);
    git(p.root, "reset", "-q", "--hard", before);
    git(p.root, "branch", "-f", "main");
    assert.equal((await p.prepare()).stopped, null);
  }
  writeFileSync(join(p.root, "nuovo.txt"), "x\n");
  git(p.root, "add", "-A");
  git(p.root, "commit", "-q", "-m", "work");
  assert.equal((await p.prepare()).stopped, "changed", "develop has gone on");
});

test("origin must read from and push to that repository only", async () => {
  const p = place();
  await p.approve(await p.prepare(), false);
  git(p.root, "remote", "add", "origin", "https://github.com/anna/altro.git");
  assert.equal((await p.prepare()).stopped, "otherRemote");
  git(p.root, "remote", "set-url", "origin", "git@github.com:Anna/Sito.git");
  git(p.root, "remote", "set-url", "--push", "origin", "https://example.com/anna/sito.git");
  assert.equal((await p.prepare()).stopped, "otherRemote", "another address for the push");
  git(p.root, "remote", "set-url", "--push", "origin", "https://github.com/anna/sito.git");
  git(p.root, "remote", "set-url", "--add", "--push", "origin", "https://github.com/bruno/sito.git");
  assert.equal((await p.prepare()).stopped, "otherRemote", "a second one");
  // A rewrite in the user's own configuration, found once origin is there.
  const q = place();
  const view = await q.prepare();
  identity("Anna Rossi", "anna@example.com", '[url "https://example.com/"]\n\tpushInsteadOf = https://github.com/\n');
  const end = await q.approve(view);
  identity();
  assert.deepEqual([end.stopped, end.done, q.pushes()], ["otherRemote", ["files", "commit"], []]);
  assert.equal(git(q.root, "remote"), "origin", "left to be looked at");
  assert.deepEqual(p.pushes(), []);
});

test("the visibility is what anyone sees, and an answer missing is not taken for private", async () => {
  for (const [status, visibility] of [[200, "public"], [404, "private"], [403, "unknown"], [500, "unknown"], ["down", "unknown"]] as const) {
    const view = await place({ status }).prepare();
    assert.deepEqual([view.visibility, view.sendable], [visibility, true], String(status));
  }
});

test("without a name for the commit, without git's repository or without GitHub", async () => {
  identity("");
  let p = place();
  const view = await p.prepare();
  assert.deepEqual([view.stopped, view.authors, view.sendable], ["identity", [], false]);
  const alone = await p.approve(view, false);
  identity();
  assert.deepEqual([alone.stopped, alone.done, p.calls], ["noCommit", ["files"], []]);

  p = place();
  git(join(p.root, ".."), "init", "-q");
  assert.equal((await p.prepare()).stopped, "inside");

  p = place();
  const local = await p.prepare({});
  assert.deepEqual([local.stopped, local.sendable, local.authors], [null, false, [ME]]);
  const made = await p.approve(local, false);
  assert.deepEqual([made.done, made.approval, p.calls, p.asked], [["files", "commit"], null, [], []]);

  mkdirSync(p.root + "2");
  writeFileSync(join(p.root + "2", "x"), "");
  const taken = await prepareFirstPush(p.ctx, { ...p.form(), name: `${NAME}2` });
  assert.equal((taken.result as FirstPush).stopped, "taken");
  assert.equal((taken.result as FirstPush).approval, null);

  assert.ok("added" in addProject(p.root + "2", undefined, p.home));
  rmSync(p.root + "2", { recursive: true });
  assert.equal(((await prepareFirstPush(p.ctx, { ...p.form(), name: `${NAME}2` })).result as FirstPush).stopped, "gone");
});

test("a creation that did not reach the registry goes on from there", async () => {
  const p = place();
  const script = join(temp, "unregistered.mjs");
  writeFileSync(script, `import { spawnSync } from "node:child_process";\nimport { rmSync } from "node:fs";\nspawnSync(process.execPath, [${JSON.stringify(p.ctx.script)}, ...process.argv.slice(2)]);\nrmSync(${JSON.stringify(join(p.home, ".aigentrica", "projects.json"))});\n`);
  p.ctx.script = script;
  assert.deepEqual((await p.approve(await p.prepare())).done, ["files", "commit", "main", "develop"]);

  // init refused: someone's folder is not registered.
  const q = place();
  const view = await q.prepare();
  const refusing = join(temp, "refusing.mjs");
  writeFileSync(refusing, `import { mkdirSync, writeFileSync } from "node:fs";\nmkdirSync(process.argv[3]);\nwriteFileSync(process.argv[3] + "/x", "");\nprocess.exit(1);\n`);
  q.ctx.script = refusing;
  const end = await q.approve(view);
  assert.deepEqual([end.stopped, end.done, end.approval, existsSync(join(q.home, ".aigentrica", "projects.json"))], ["taken", [], null, false]);
});

test("the working rules that would be published are shown", async () => {
  const p = place();
  writeFileSync(join(p.home, ".aigentrica", "new-projects.json"), JSON.stringify({ version: 1, rules: "Mai di venerdì." }), { mode: 0o600 });
  const view = await p.prepare();
  assert.equal(view.rules, "Mai di venerdì.");
  await p.approve(view);
  assert.match(git(p.remote, "show", "main:AGENTS.md"), /Mai di venerdì\./);
});

test("a wrong body is refused, and a page not paired with the terminal reaches neither git nor GitHub", async () => {
  const p = place();
  for (const body of [null, {}, { ...p.form(), path: "/x" }]) assert.equal((await prepareFirstPush(p.ctx, body)).status, 400);
  for (const body of [null, {}, { approval: "x", send: true }, { approval: "0".repeat(32) }, { approval: "0".repeat(32), send: true, root: "/x" }]) assert.equal((await approveFirstPush(p.ctx, body)).status, 400);
  assert.equal((await prepareFirstPush(p.ctx, { ...p.form(), name: "../fuori" })).status, 422);

  const served = (await servePanel(p.home, { updateCheck: false, catalog: [], firstPort: 24_600 + (process.pid % 300), terminal: true, terminalOptions: { platform: "darwin", shells: [{ id: "zsh", name: "zsh", path: "/bin/zsh", args: ["-l"] }], showCode: () => {} }, firstPush: { git: p.ctx.git!, get: p.ctx.get! } }))!;
  try {
    const { port, url } = served.info;
    const clone = { repo: "anna/sito", folder: p.home };
    // F177-R6: a repository to download is looked for on GitHub only from a paired page; without `look` nothing leaves the computer.
    for (const [step, body, status] of [["new-project/prepare", p.form(), 403], ["new-project/approve", { approval: "0".repeat(32), send: true }, 403], ["projects/clone", { ...clone, look: true }, 403], ["projects/clone", clone, 200]] as const) {
      const response = await fetch(`http://127.0.0.1:${port}/api/${step}`, { method: "POST", headers: { cookie: `aigentrica_panel_${port}=${url.slice(-64)}`, origin: `http://127.0.0.1:${port}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      const text = await response.text();
      assert.equal(response.status, status, `${step}: ${text}`);
      if (status === 403) assert.equal(text, T.terminal.notPaired, step);
    }
  } finally {
    await served.close();
  }
  assert.deepEqual([p.calls, p.asked], [[], []]);
});

test("no command of the module can force or delete a branch", () => {
  const source = readFileSync(join(import.meta.dirname, "first-push.ts"), "utf8").replace(/^\s*(?:\/\/|\/\*\*|\*).*$/gm, "");
  assert.doesNotMatch(source, /"--force"|"-f"|"--delete"|"--tags"|"--mirror"/);
});
