// F128-02: the resume message and links, composed from the plan and the served root.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Project, Task } from "../../../mcp/src/project.ts";
import { composeResume, DESKTOP_MAX, newSessionLink, TERMINAL_MAX, type ResumeTexts } from "./resume.ts";

const texts: ResumeTexts = {
  next: (phase, title, file, id, task) => `Resume ${phase} «${title}»${file ? ` (plan/${file})` : ""}, from task ${id}: ${task}.`,
  done: (phase, title, file) => `Resume ${phase} «${title}»${file ? ` (plan/${file})` : ""}: all done.`,
};

const task = (id: string, state: Task["state"], text = `Task ${id}`): Task =>
  ({ id, task: text, priority: "P1", done: state === "done", state, departments: [], agents: [], dependsOn: null, blockedBy: [], evidence: false, at: { file: "plan/128-resume.md" } });

const project = (tasks: Task[], file: string | null = "128-resume.md"): Pick<Project, "openPhase" | "phases"> => ({
  openPhase: { id: "F128", title: "F128 — Resume link", goal: "", issue: null, status: "in progress", tasks, criteria: [] },
  phases: [{ id: "F128", file, summary: "", status: "in progress" }],
});

const root = "/Users/me/My Project";

test("no phase in progress: nothing to resume", () => {
  assert.equal(composeResume({ openPhase: null, phases: [] }, root, texts), null);
});

test("the first task neither done nor cancelled, the title without the id, no double full stop", () => {
  const r = composeResume(project([task("F128-01", "done"), task("F128-02", "cancelled"), task("F128-03", "blocked", "Do it.")]), root, texts);
  assert.equal(r?.message, "Resume F128 «Resume link» (plan/128-resume.md), from task F128-03: Do it.");
  assert.equal(r?.folder, root);
});

test("the title keeps an id that is not followed by a separator", () => {
  const p = project([]);
  for (const title of ["F12 — Other", "F128"]) {
    assert.equal(composeResume({ ...p, openPhase: { ...p.openPhase!, title } }, root, texts)?.message.includes(`«${title}»`), true, title);
  }
});

test("all tasks done and no plan file", () => {
  const r = composeResume(project([task("F128-01", "done")], null), root, texts);
  assert.equal(r?.message, "Resume F128 «Resume link»: all done.");
});

test("links carry the served root and the message, percent-encoded", () => {
  const r = composeResume(project([task("F128-01", "todo", "a & b = «c»?")]), root, texts);
  const terminal = new URL(r?.terminal ?? "");
  assert.equal(terminal.protocol, "claude-cli:");
  assert.equal(terminal.searchParams.get("cwd"), root);
  assert.equal(terminal.searchParams.get("q"), r?.message);
  assert.ok(!r?.terminal?.includes(" ") && !r?.terminal?.includes("+"));
  const desktop = new URL(r?.desktop ?? "");
  assert.equal(desktop.href.startsWith("claude://code/new?"), true);
  assert.equal(desktop.searchParams.get("folder"), root);
  assert.equal(desktop.searchParams.get("q"), r?.message);
});

test("a message over a link's limit leaves that link out", () => {
  const long = (n: number) => composeResume(project([task("F128-01", "todo", "x".repeat(n))]), root, texts);
  const over = long(TERMINAL_MAX);
  assert.equal(over?.terminal, null);
  assert.notEqual(over?.desktop, null);
  assert.equal(long(DESKTOP_MAX)?.desktop, null);
});

test("F151-07: the new session opens Claude Code in the served folder with no message, Windows and macOS paths", () => {
  assert.equal(newSessionLink("D:\\progetti\\sito vetrina"), "claude-cli://open?cwd=D%3A%5Cprogetti%5Csito%20vetrina");
  assert.equal(newSessionLink("/Users/anna/sito & co"), "claude-cli://open?cwd=%2FUsers%2Fanna%2Fsito%20%26%20co");
  assert.doesNotMatch(newSessionLink("/a"), /[?&]q=/);
});
