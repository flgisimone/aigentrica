// F179-04: the limits of a small fix, what the check on pull requests asks and what its workflow may do.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkContribution, declaredTasks, linkedIssue, measure, PROTECTED, SMALL_FIX, type ChangedFile, type PullRequest } from "./contribution-lib.ts";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n");

const file = (filename: string, changes = 1, status = "modified", previous?: string): ChangedFile => ({
  filename,
  changes,
  status,
  ...(previous === undefined ? {} : { previous_filename: previous }),
});
const pr = (body: string | null, author = "FIRST_TIME_CONTRIBUTOR", type = "User"): PullRequest => ({ number: 7, body, author_association: author, user: { type } });
const body = (issue: string, tasks: string) => `## What changes and why\n\nText.\n\n## Issue\n\n${issue}\n\n## Tasks and evidence\n\n${tasks}\n\n## Acceptance criteria\n`;
const LARGE = [file("packages/mcp/src/setup.ts", 88)];
const DONE = "- F1-01: the setup, `npm run verify`: 120/120";

test("the limits: lines, files, moved files and protected files; tests do not count", () => {
  const four = ["a", "b", "c", "d"].map((name) => file(`guides/en/${name}.md`, 7));
  assert.equal(measure([...four.slice(1), file("guides/en/a.md", 9)]).small, true); // 30 lines, 4 files
  assert.equal(measure([...four.slice(1), file("guides/en/a.md", 10)]).small, false); // 31 lines
  assert.equal(measure([...four, file("guides/en/e.md", 1)]).small, false); // 5 files
  assert.equal(measure([file("agents/x/en/01-a.md"), file("packages/mcp/src/a.test.ts", 400, "added")]).small, true);
  for (const status of ["added", "removed", "renamed", "copied"]) assert.equal(measure([file("guides/en/a.md", 1, status)]).small, false, status);
  // A source file renamed to a test would hide its removal.
  assert.equal(measure([file("packages/mcp/src/a.test.ts", 0, "renamed", "packages/mcp/src/a.ts")]).small, false);
  assert.equal(measure([file("packages/mcp/src/b.test.ts", 0, "renamed", "packages/mcp/src/a.test.ts")]).small, true);
});

test("protected files are never a small fix, tests included; starter/ and agents/ are", () => {
  const paths = ["AGENTS.md", "CLAUDE.md", ".claude/agents/x.md", ".github/workflows/ci.yml", "scripts/study.ts", "scripts/docs.test.ts", "installer/README.md", "package.json", "package-lock.json", "packages/mcp/package.json"];
  for (const path of paths) assert.deepEqual([measure([file(path)]).small, measure([file(path)]).protectedFiles], [false, 1], path);
  for (const path of ["starter/en/AGENTS.md", "starter/en/.claude/agents/x.md", "agents/x/en/01-a.md", "guides/en/scripts/a.md"]) assert.equal(measure([file(path)]).small, true, path);
});

test("CONTRIBUTING.md states the same limits", () => {
  const text = read("CONTRIBUTING.md");
  const limits = text.slice(text.indexOf("## Small fixes"), text.indexOf("## From a proposal"));
  assert.ok(limits.includes(`at most ${SMALL_FIX.lines} changed lines, added and removed, in at most ${SMALL_FIX.files} files`));
  const touch = limits.split("\n").find((line) => line.includes("does not touch"))!;
  assert.deepEqual([...touch.matchAll(/`([^`]+)`/g)].map((m) => m[1]), PROTECTED);
});

test("a small fix is green whatever its description says", () => {
  for (const text of [null, "", "small fix"]) assert.equal(checkContribution(pr(text), [file("README.md", 2)]).ok, true);
});

test("over the limits: red until the issue and the evidence are there, and it says what is missing", () => {
  const outcome = (text: string | null) => {
    const { ok, message } = checkContribution(pr(text), LARGE);
    return [ok, message.includes("- Issue:"), message.includes("- Evidence:")];
  };
  assert.deepEqual(outcome(null), [false, true, true]);
  assert.deepEqual(outcome(read(".github/pull_request_template.md")), [false, true, true]);
  assert.deepEqual(outcome(body("", DONE)), [false, true, false]);
  assert.deepEqual(outcome(body("#12", "- F1-01: the setup")), [false, false, true]);
  assert.deepEqual(outcome(body("#12", DONE)), [true, false, false]);
  assert.deepEqual(outcome(body("#12", DONE).replaceAll("\n", "\r\n")), [true, false, false]);
});

test("the message gives the reasons and the example it shows is accepted", () => {
  const { message } = checkContribution(pr(null), [...LARGE, file("scripts/new.ts", 3, "added")]);
  assert.match(message, /^This pull request is larger than a small fix: 91 changed lines in 2 files, tests excluded \(limits: 30 lines, 4 files\)\.$/m);
  assert.match(message, /added, removed or renamed, tests excluded: 1\./);
  assert.match(message, /Protected files changed: 1\./);
  const example = /^ {2}(- F1-01: .*)$/m.exec(message)?.[1];
  assert.equal(checkContribution(pr(body("#12", example!)), LARGE).ok, true);
  // Small in size, but it touches a protected file.
  assert.match(checkContribution(pr(null), [file("package.json", 1)]).message, /^This pull request is not a small fix: 1 changed lines/);
});

test("nothing written by the author reaches the message", () => {
  const { message } = checkContribution(pr(body("::error::PWNED", "- PWNED")), [file("scripts/PWNED.ts", 50, "added")]);
  assert.doesNotMatch(message, /PWNED/);
});

test("the issue: a number or an address of this repository, in its section", () => {
  const issue = (text: string) => linkedIssue(body(text, DONE));
  for (const text of ["#12", "Closes #12.", "(#12)", "flgisimone/aigentrica#12", "https://github.com/flgisimone/aigentrica/issues/12", "[the proposal](https://github.com/flgisimone/aigentrica/issues/12)"]) assert.equal(issue(text), 12, text);
  for (const text of ["", "small fix", "#0", "other/repo#12", "evil-flgisimone/aigentrica#12", "https://github.com/other/repo/issues/12", "https://github.com/flgisimone/aigentrica/pull/12", "<!-- #12 -->", "<!-- #12"]) assert.equal(issue(text), null, text);
  assert.equal(linkedIssue("Closes #12"), null);
});

test("the tasks: one entry each, with the lines that continue it", () => {
  const tasks = declaredTasks(body("#12", ["- [x] F1-01: first", "  `npm test`: 3 passed", "- **F1-02**: second", "- note, `npm test`: 3 passed", "* F136-03: third, `a1b2c3d`"].join("\n")));
  assert.deepEqual(tasks.map(({ id, evidence }) => [id, evidence]), [["F1-01", true], ["F1-02", false], ["F136-03", true]]);
  assert.deepEqual(declaredTasks(body("#12", "<!-- - F1-01: x, `npm test`: 3 passed -->")), []);
});

test("bots and who can write are not checked", () => {
  for (const author of ["OWNER", "MEMBER", "COLLABORATOR"]) assert.equal(checkContribution(pr(null, author), LARGE).ok, true, author);
  assert.equal(checkContribution(pr(null, "NONE", "Bot"), LARGE).ok, true);
  for (const author of ["CONTRIBUTOR", "FIRST_TIMER", "FIRST_TIME_CONTRIBUTOR", "NONE"]) assert.equal(checkContribution(pr(null, author), LARGE).ok, false, author);
});

// GitHub is replaced by a module loaded before the script: the test never uses the network.
test("the script: exit code, summary and pages of files", () => {
  const dir = mkdtempSync(join(tmpdir(), "contribution-"));
  try {
    const event = join(dir, "event.json");
    const summary = join(dir, "summary.md");
    const github = join(dir, "github.mjs");
    writeFileSync(github, `globalThis.fetch = async (url) => {
      if (process.env.DOWN) return new Response("", { status: 502 });
      const page = Number(new URL(url).searchParams.get("page"));
      const rows = Array.from({ length: page === 1 ? 100 : 1 }, (_, i) => ({ filename: "guides/en/" + page + i + ".md", status: "modified", changes: 1 }));
      return new Response(JSON.stringify(rows));
    };`);
    const run = (request: PullRequest, env: Record<string, string> = {}) => {
      writeFileSync(event, JSON.stringify({ pull_request: request }));
      writeFileSync(summary, "");
      const { status, stdout, stderr } = spawnSync(process.execPath, ["--import", `file://${github.replaceAll("\\", "/").replace(/^(?!\/)/, "/")}`, "scripts/contribution-check.ts"], {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, GITHUB_EVENT_PATH: event, GITHUB_STEP_SUMMARY: summary, GITHUB_TOKEN: "x", ...env },
      });
      return { status, stdout, stderr, summary: readFileSync(summary, "utf8") };
    };
    const red = run(pr(null));
    assert.equal(red.status, 1, red.stderr);
    assert.match(red.summary, /101 changed lines in 101 files/);
    assert.match(red.stdout, /^::error title=/m);
    assert.equal(run(pr(body("#12", DONE))).status, 0);
    assert.equal(run(pr(null, "OWNER"), { DOWN: "1" }).status, 0);
    const down = run(pr(null), { DOWN: "1" });
    assert.equal(down.status, 1);
    assert.match(down.stderr, /GitHub answered 502/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the workflow: read only, no secret, the target branch's script, no outside text in a command", () => {
  const workflow = read(".github/workflows/contribution.yml");
  const yaml = workflow.replace(/^\s*#.*$/gm, "");
  assert.match(yaml, /^on:\n {2}pull_request:\n {4}types: \[opened, edited, synchronize, reopened, ready_for_review\]$/m);
  assert.doesNotMatch(yaml, /pull_request_target|workflow_run|secrets\.|npm |npx |: write/);
  assert.match(yaml, /^permissions:\n {2}contents: read\n {2}pull-requests: read\n/m);
  assert.match(yaml, /ref: \$\{\{ github\.event\.pull_request\.base\.sha \}\}\n\s+persist-credentials: false/);
  assert.deepEqual([...yaml.matchAll(/\$\{\{ (.*?) \}\}/g)].map((m) => m[1]), ["github.event.pull_request.number", "github.event.pull_request.base.sha", "github.token"]);
  assert.doesNotMatch(yaml.slice(yaml.indexOf("run:")), /\$\{\{/);
  // The same pinned actions as ci.yml.
  const ci = read(".github/workflows/ci.yml");
  for (const [, action] of yaml.matchAll(/uses: (\S+)/g)) assert.ok(ci.includes(action!), `${action}`);
});
