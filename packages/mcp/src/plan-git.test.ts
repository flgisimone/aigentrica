// F155-05 (#69): plan/'s freshness and «Update plan/» on real repositories in a temporary folder: a bare remote, the
// folder the panel pulls in, and another clone that pushes.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { failure, planFreshness, pullPlan, runGit, type Git } from "./plan-git.ts";

const temp = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-plan-git-")));
after(() => rmSync(temp, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "init.defaultBranch=main", ...args], { cwd, stdio: "pipe" }).toString().trim();
const commit = (cwd: string, file: string, text: string) => {
  writeFileSync(join(cwd, file), text);
  git(cwd, "add", ".");
  git(cwd, "commit", "-q", "-m", file);
};

/** A remote with one commit in plan/, the folder the panel pulls in and another clone. */
function repos(name: string) {
  const base = join(temp, name);
  const remote = join(base, "remote.git");
  mkdirSync(remote, { recursive: true });
  git(remote, "init", "-q", "--bare");
  const other = join(base, "other");
  git(base, "clone", "-q", remote, other);
  mkdirSync(join(other, "plan"));
  commit(other, "plan/README.md", "# Plan\n");
  git(other, "push", "-q", "origin", "HEAD:main");
  const root = join(base, "state");
  git(base, "clone", "-q", remote, root);
  const ctx = { resolve: (id: string) => (id === "p" ? { root, missing: false } : null) };
  return { remote, other, root, ctx };
}

test("F155-05: freshness from local git only: plan/'s last commit, the branch, the commits behind since the last fetch", async () => {
  const { other, root } = repos("fresh");
  const first = await planFreshness(root);
  assert.equal(first.branch, "main");
  assert.equal(first.behind, 0);
  assert.ok(first.lastCommit && !Number.isNaN(Date.parse(first.lastCommit)));
  commit(other, "plan/one.md", "1");
  git(other, "push", "-q", "origin", "HEAD:main");
  assert.equal((await planFreshness(root)).behind, 0, "no fetch, no network: still 0");
  git(root, "fetch", "-q");
  assert.equal((await planFreshness(root)).behind, 1);
  const none = join(temp, "not-a-repo");
  mkdirSync(none);
  assert.deepEqual(await planFreshness(none), { lastCommit: null, branch: null, behind: null });
});

test("F155-05: «Update plan/» fast-forwards and says how many commits; already up to date is 0", async () => {
  const { other, root, ctx } = repos("pull");
  assert.deepEqual(await pullPlan(ctx, "p"), { status: 200, result: { ok: true, branch: "main", commits: 0 } });
  commit(other, "plan/one.md", "1");
  commit(other, "plan/two.md", "2");
  git(other, "push", "-q", "origin", "HEAD:main");
  assert.deepEqual(await pullPlan(ctx, "p"), { status: 200, result: { ok: true, branch: "main", commits: 2 } });
  assert.equal(git(root, "log", "-1", "--format=%s"), "plan/two.md");
});

test("F155-05: local changes, diverging branches and no upstream stop the pull and change nothing", async () => {
  const { other, root, ctx } = repos("refuse");
  commit(other, "plan/one.md", "1");
  git(other, "push", "-q", "origin", "HEAD:main");
  writeFileSync(join(root, "plan/README.md"), "# Changed here\n");
  const head = git(root, "rev-parse", "HEAD");
  assert.deepEqual(await pullPlan(ctx, "p"), { status: 409, result: { ok: false, reason: "dirty", branch: "main" } });
  assert.equal(git(root, "rev-parse", "HEAD"), head);
  git(root, "checkout", "-q", "--", "plan/README.md");
  commit(root, "plan/local.md", "here");
  const local = git(root, "rev-parse", "HEAD");
  assert.deepEqual(await pullPlan(ctx, "p"), { status: 409, result: { ok: false, reason: "notFastForward", branch: "main" } });
  assert.equal(git(root, "rev-parse", "HEAD"), local);
  git(root, "checkout", "-q", "-b", "alone");
  assert.deepEqual(await pullPlan(ctx, "p"), { status: 409, result: { ok: false, reason: "noUpstream", branch: "alone" } });
});

test("F155-05: only a registered id is read; a folder without git, a missing one, a second pull at once", async () => {
  const none = join(temp, "plain");
  mkdirSync(none);
  const ctx = { resolve: (id: string) => ({ p: { root: none, missing: false }, gone: { root: none, missing: true } })[id] ?? null };
  for (const id of [undefined, 5, "other", "../p"]) assert.equal((await pullPlan(ctx, id)).status, 404, String(id));
  assert.deepEqual((await pullPlan(ctx, "gone")).result, { ok: false, reason: "folderMissing" });
  assert.deepEqual((await pullPlan(ctx, "p")).result, { ok: false, reason: "notRepo" });
  // SEC-155-06: a pull that waits keeps the folder busy until it ends.
  let release = () => {};
  const calls: string[][] = [];
  const slow: Git = (_cwd, args) => {
    calls.push(args);
    if (args[0] !== "pull") return Promise.resolve({ code: 0, stdout: args[0] === "status" ? "" : "x", stderr: "", timedOut: false });
    return new Promise((resolve) => (release = () => resolve({ code: 0, stdout: "", stderr: "", timedOut: false })));
  };
  const first = pullPlan({ ...ctx, git: slow }, "p");
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(await pullPlan({ ...ctx, git: slow }, "p"), { status: 409, result: { ok: false, reason: "busy" } });
  release();
  assert.equal((await first).status, 200);
  assert.deepEqual(calls.find((a) => a[0] === "pull"), ["pull", "--ff-only", "--no-rebase", "--no-recurse-submodules"], "fixed arguments");
});

test("SEC-155-02, SEC-155-05: a pull past the time is a timeout; stderr is only classified, never sent back", async () => {
  const root = join(temp, "fake");
  mkdirSync(root);
  const ctx = { resolve: () => ({ root, missing: false }) };
  const secret = "fatal: Authentication failed for 'https://user:github_pat_SECRET@github.com/o/r.git/'";
  const fake =
    (pull: { code: number | null; stderr: string; timedOut: boolean }): Git =>
    async (_cwd, args) =>
      args[0] === "pull" ? { stdout: "", ...pull } : { code: 0, stdout: args[0] === "status" ? "" : "main", stderr: "", timedOut: false };
  assert.deepEqual(await pullPlan({ ...ctx, git: fake({ code: null, stderr: "", timedOut: true }) }, "p"), { status: 504, result: { ok: false, reason: "timeout", branch: "main" } });
  const refused = await pullPlan({ ...ctx, git: fake({ code: 128, stderr: secret, timedOut: false }) }, "p");
  assert.deepEqual(refused, { status: 502, result: { ok: false, reason: "auth", branch: "main" } });
  assert.ok(!JSON.stringify(refused).includes("SECRET"));
});

test("SEC-155-08: past the time the answer goes even if a process outside the group still holds stderr", { skip: process.platform === "win32" }, async () => {
  const root = join(temp, "escaped");
  mkdirSync(root);
  // An alias that leaves a process in a session of its own, with git's stderr, for 5 s.
  const alias = 'alias.h=!perl -MPOSIX -e "fork and exit; POSIX::setsid(); sleep 5"; sleep 5';
  const start = Date.now();
  const exit = await runGit(root, ["-c", alias, "h"], 300);
  assert.equal(exit.timedOut, true);
  assert.ok(Date.now() - start < 2_000, `${Date.now() - start} ms`);
});

test("F155-05: git's messages by cause", () => {
  const cases: [string, string][] = [
    ["error: Your local changes to the following files would be overwritten by merge:", "dirty"],
    ["fatal: Not possible to fast-forward, aborting.", "notFastForward"],
    ["There is no tracking information for the current branch.", "noUpstream"],
    ["fatal: could not read Username for 'https://github.com': terminal prompts disabled", "auth"],
    ["git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.", "auth"],
    ["fatal: unable to access 'https://github.com/o/r.git/': Could not resolve host: github.com", "network"],
    ["ssh: connect to host github.com port 22: Connection refused\nfatal: Could not read from remote repository.", "network"],
    ["something else", "failed"],
  ];
  for (const [stderr, reason] of cases) assert.equal(failure(stderr), reason, stderr);
});
