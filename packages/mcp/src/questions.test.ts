// Questions and approvals through files (F140-05): the round trip between the server that asks and a panel that answers,
// answers that do not count, timeout and cancellation, what the panel lists and cleans. On a temporary home: no test
// touches the real ~/.aigentrica.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { newSessionId, projectKey } from "./history.ts";
import { questionsDir } from "./projects.ts";
import { askThroughFile, clearEnded, pendingQuestions, writeAnswer, type QuestionKind } from "./questions.ts";
import { ALIVE_MS, sessionsDir, startSession } from "./sessions.ts";

const temp = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-questions-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;
const posix = process.platform !== "win32";
const POLL = 10;

/** A home with a live session of a project; `stop` ends the session. */
function place() {
  const home = join(temp, `home${++n}`);
  const root = join(temp, `project${n}`);
  for (const dir of [home, root]) mkdirSync(dir);
  const session = newSessionId();
  const stop = startSession(root, session, home)!;
  return { home, project: projectKey(root), session, stop };
}

const question = () => ({
  id: randomUUID(),
  askedAt: new Date().toISOString(),
  header: "Strada",
  question: "Quale strada?",
  options: [
    { label: "A", description: "La prima." },
    { label: "B", description: "La seconda." },
  ],
  multiple: false,
});

const ask = (p: ReturnType<typeof place>, q: ReturnType<typeof question>, signal: AbortSignal, kind: QuestionKind = "ask_user", expiresAt = new Date(Date.now() + 60_000)) =>
  askThroughFile({ home: p.home, project: p.project, session: p.session, kind, expiresAt }, q, signal, POLL);

const until = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(check(), "condition not reached");
};
const files = (p: ReturnType<typeof place>) => readdirSync(join(questionsDir(p.home), p.project)).filter((f) => !f.startsWith("."));

test("round trip: the question is listed for the panel, its answer resolves the wait and both files go", async () => {
  const p = place();
  const q = question();
  const waiting = ask(p, q, new AbortController().signal, "design");
  await until(() => pendingQuestions(p.home).length === 1);
  const [listed] = pendingQuestions(p.home);
  assert.deepEqual([listed!.qid, listed!.kind, listed!.session, listed!.project, listed!.options.length], [q.id, "design", p.session, p.project, 2]);
  const dir = join(questionsDir(p.home), p.project);
  if (posix) {
    assert.equal(statSync(questionsDir(p.home)).mode & 0o777, 0o700);
    assert.equal(statSync(dir).mode & 0o777, 0o700);
    assert.equal(statSync(join(dir, `${p.session}-${q.id}.question.json`)).mode & 0o777, 0o600);
  }
  assert.equal(writeAnswer(p.home, { project: p.project, session: p.session, qid: q.id }, { choices: ["B"], note: " ok " }), "ok");
  assert.deepEqual(await waiting, { choices: ["B"], note: "ok" });
  assert.deepEqual(files(p), []);
  p.stop();
});

test("an answer file that is not of the question is deleted without effect; the right one counts", async () => {
  const p = place();
  const q = question();
  const waiting = ask(p, q, new AbortController().signal);
  await until(() => files(p).length === 1);
  const answerPath = join(questionsDir(p.home), p.project, `${p.session}-${q.id}.answer.json`);
  const base = { version: 1, packageVersion: "0", qid: q.id, note: "", answeredAt: new Date().toISOString() };
  for (const bad of [{ ...base, choices: ["C"] }, { ...base, choices: ["A", "B"] }, { ...base, qid: randomUUID(), choices: ["A"] }, { ...base, choices: ["A"], extra: 1 }, "not json"]) {
    writeFileSync(answerPath, typeof bad === "string" ? bad : JSON.stringify(bad));
    await until(() => !existsSync(answerPath));
  }
  assert.equal(pendingQuestions(p.home).length, 1, "still waiting");
  writeFileSync(answerPath, JSON.stringify({ ...base, choices: ["A"] }));
  assert.deepEqual(await waiting, { choices: ["A"], note: "" });
  p.stop();
});

test("timeout or cancellation rejects with the signal's reason and removes question and answer", async () => {
  const p = place();
  const q = question();
  const controller = new AbortController();
  const waiting = ask(p, q, controller.signal);
  await until(() => files(p).length === 1);
  controller.abort(new Error("cancelled"));
  await assert.rejects(waiting, /cancelled/);
  assert.deepEqual(files(p), []);

  const timed = ask(p, question(), AbortSignal.timeout(50));
  await assert.rejects(timed, { name: "TimeoutError" });
  assert.deepEqual(files(p), []);
  await assert.rejects(ask(p, question(), AbortSignal.abort(new Error("before"))), /before/);
  p.stop();
});

test("a question cleaned by a panel is written again while the server waits (F138-R10)", async () => {
  const p = place();
  const q = question();
  const controller = new AbortController();
  const waiting = ask(p, q, controller.signal);
  const path = join(questionsDir(p.home), p.project, `${p.session}-${q.id}.question.json`);
  await until(() => existsSync(path));
  rmSync(path);
  await until(() => existsSync(path));
  controller.abort();
  await assert.rejects(waiting);
  p.stop();
});

test("pendingQuestions lists only live, unexpired, well-named questions; clean removes the rest and orphan answers", async () => {
  const p = place();
  const live = question();
  const controller = new AbortController();
  const waiting = ask(p, live, controller.signal);
  const expired = ask(p, question(), controller.signal, "ask_user", new Date(Date.now() - 1));
  const dir = join(questionsDir(p.home), p.project);
  await until(() => files(p).length === 2);
  const dead = newSessionId();
  const deadFile = { version: 1, packageVersion: "0", kind: "ask_user", qid: randomUUID(), session: dead, project: p.project, askedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60_000).toISOString(), header: "", question: "?", options: [{ label: "A", description: "" }, { label: "B", description: "" }], multiple: false };
  writeFileSync(join(dir, `${dead}-${deadFile.qid}.question.json`), JSON.stringify(deadFile));
  writeFileSync(join(dir, `${p.session}-${randomUUID()}.question.json`), JSON.stringify({ ...deadFile, session: p.session }));
  writeFileSync(join(dir, `${p.session}-${randomUUID()}.answer.json`), "{}");
  writeFileSync(join(dir, `${p.session}-${randomUUID()}.question.json`), JSON.stringify({ ...deadFile, version: 2 }));
  assert.deepEqual(pendingQuestions(p.home).map((q) => q.qid), [live.id]);
  assert.equal(files(p).length, 6, "listing deletes nothing");
  assert.deepEqual(pendingQuestions(p.home, Date.now(), true).map((q) => q.qid), [live.id]);
  assert.equal(files(p).length, 2, "the live question and the file of an unknown version stay");
  controller.abort();
  await Promise.allSettled([waiting, expired]);
  p.stop();
  assert.deepEqual(pendingQuestions(p.home), [], "no live session, nothing listed");
});

test("writeAnswer refuses ids of the wrong form, unknown questions, labels not offered and expired questions", async () => {
  const p = place();
  const q = question();
  const controller = new AbortController();
  const waiting = ask(p, q, controller.signal);
  await until(() => files(p).length === 1);
  const target = { project: p.project, session: p.session, qid: q.id };
  for (const wrong of [{ ...target, project: "../x" }, { ...target, session: "../../x" }, { ...target, qid: "x" }, { ...target, qid: randomUUID() }, { ...target, project: 1 }]) {
    assert.equal(writeAnswer(p.home, wrong, { choices: ["A"] }), "missing");
  }
  assert.equal(writeAnswer(p.home, target, { choices: ["C"] }), "bad");
  assert.equal(writeAnswer(p.home, target, { choices: ["A", "B"] }), "bad");
  assert.equal(writeAnswer(p.home, target, { choices: ["A"] }, new Date(Date.now() + 120_000)), "missing", "expired");
  assert.deepEqual(files(p), [`${p.session}-${q.id}.question.json`]);
  controller.abort();
  await assert.rejects(waiting);
  p.stop();
});

test("a question outside the contract (more than 4 options) is refused at once and writes nothing (F140-CR-02)", async () => {
  const p = place();
  const q = { ...question(), options: ["A", "B", "C", "D", "E"].map((label) => ({ label, description: "" })) };
  await assert.rejects(ask(p, q, new AbortController().signal), /outside the file contract/);
  assert.deepEqual(files(p), []);
  p.stop();
});

test("clearEnded: files of ended sessions and the panels/ addresses of dead processes go, with the folder once empty (F140-09)", () => {
  const p = place();
  const panels = join(p.home, ".aigentrica", "panels");
  mkdirSync(panels, { mode: 0o700 });
  const dead = join(panels, "aaaa-2147483646.json");
  const live = join(panels, `bbbb-${process.pid}.json`);
  for (const file of [dead, live]) writeFileSync(file, "{}");
  const sessionFile = join(sessionsDir(p.home), `${p.project}-${p.session}.json`);
  clearEnded(p.home);
  assert.ok(existsSync(sessionFile), "a live session keeps its file");
  assert.equal(existsSync(dead), false);
  assert.ok(existsSync(live), "a live process of an older version keeps its address");
  rmSync(live);
  clearEnded(p.home, Date.now() + ALIVE_MS + 1_000);
  assert.equal(existsSync(sessionFile), false, "an ended session's file goes");
  assert.equal(existsSync(panels), false, "the empty panels/ folder goes");
  p.stop();
});
