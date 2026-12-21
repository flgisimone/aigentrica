// Local session history (F82): format, permissions, pruning, reading and deletion, on a temporary home with made-up data
// (PRIV-HIST-11). No test touches the real ~/.aigentrica.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { clearPreview, historyDir, lastTaskId, MAX_PROJECT_BYTES, MAX_SESSIONS, openHistory, projectKey, pruneHistory, runHistory, toSession, type HistoryEvent } from "./history.ts";

// F140-09: the native call, as realRoot: on Windows the temporary folder can have an 8.3 name.
const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-history-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;
/** A new home and project folder for each test. */
function place() {
  const home = join(temp, `home${++n}`);
  const root = join(temp, `project${n}`);
  mkdirSync(home);
  mkdirSync(root);
  return { home, root, dir: join(historyDir(home), projectKey(root)) };
}
const agent = { id: "AISA-02", codeName: "AISA-02 · ALTAIR", role: "Architect", department: "AISA · Software", director: false };
const line = (e: object) => `${JSON.stringify({ v: 1, time: "2026-12-01T10:00:00.000Z", ...e })}\n`;

/** Captures stdout while `run` runs. */
async function output(run: () => Promise<number>): Promise<{ code: number; text: string }> {
  const write = process.stdout.write.bind(process.stdout);
  let text = "";
  process.stdout.write = ((chunk: string) => ((text += chunk), true)) as typeof process.stdout.write;
  try {
    const code = await run();
    return { code, text };
  } finally {
    process.stdout.write = write;
  }
}

test("append: one JSON Lines file per session in ~/.aigentrica/history/<key>/, folder 0700, file 0600, no path (PRIV-HIST-02, 03)", async () => {
  const { home, root, dir } = place();
  const history = openHistory(root, home);
  assert.equal(existsSync(dir), false, "no file before the first event");
  history.append({ type: "call", agent, task: "Disegna i confini" });
  history.append({ type: "report", id: "AISA-02", report: "Confini rivisti." });
  history.append({ type: "question", qid: "8f6a2c1e-1111-4222-8333-444455556666", header: "Strada", question: "Quale?", options: [{ label: "A", description: "" }], multiple: false });
  history.append({ type: "answer", qid: "8f6a2c1e-1111-4222-8333-444455556666", choices: ["A"], note: "va bene" });
  await history.flush();
  const [name] = readdirSync(dir);
  assert.match(name!, /^\d{8}T\d{6}Z-[0-9a-f]{8}\.jsonl$/);
  // Windows has no POSIX permission bits, as in config.test.ts.
  if (process.platform !== "win32") {
    assert.equal(statSync(dir).mode & 0o777, 0o700);
    assert.equal(statSync(join(dir, name!)).mode & 0o777, 0o600);
  }
  const raw = readFileSync(join(dir, name!), "utf8");
  assert.equal(raw.trim().split("\n").length, 4);
  assert.ok(!raw.includes(root) && !raw.includes(home), "no path in the content");
  assert.deepEqual(Object.keys(JSON.parse(raw.split("\n")[0]!)), ["v", "type", "agent", "task", "time"]);
  assert.equal(readdirSync(root).length, 0, "nothing in the project folder");
});

test("toSession: calls with their reports, questions with their answers; broken lines and extra keys skipped", async () => {
  const { home, root, dir } = place();
  mkdirSync(dir, { recursive: true });
  const qid = "8f6a2c1e-1111-4222-8333-444455556666";
  writeFileSync(
    join(dir, "20261201T100000Z-aaaaaaaa.jsonl"),
    line({ type: "call", agent, task: "Primo" }) +
      "{rotta\n" +
      line({ type: "call", agent, task: "Secondo", env: { HOME: "/x" } }) +
      line({ type: "call", agent: { ...agent, id: "AISA-08" }, task: "Test" }) +
      line({ type: "report", id: "AISA-02", report: "Fatto." }) +
      line({ type: "question", qid, header: "", question: "Avanti?", options: [{ label: "Sì", description: "" }], multiple: false }) +
      line({ type: "answer", qid, choices: ["Sì"], note: "" }),
  );
  const history = openHistory(root, home);
  const [summary] = history.sessions();
  assert.deepEqual(summary, { id: "20261201T100000Z-aaaaaaaa", startedAt: "2026-12-01T10:00:00.000Z", endedAt: "2026-12-01T10:00:00.000Z", calls: 2, questions: 1 });
  const session = history.session(summary!.id)!;
  assert.deepEqual(session.activity.map((a) => [a.id, a.task, a.report ?? null]), [["AISA-08", "Test", null], ["AISA-02", "Primo", "Fatto."]]);
  assert.deepEqual(session.questions[0]!.answer, { choices: ["Sì"], note: "" });
  assert.deepEqual(toSession("x", [] as HistoryEvent[]), { id: "x", activity: [], questions: [] });
});

test("session(id): only listed sessions of this project, never the current one, never a path (PRIV-HIST-09)", async () => {
  const { home, root, dir } = place();
  const other = join(historyDir(home), projectKey(join(temp, "altro")));
  mkdirSync(other, { recursive: true });
  writeFileSync(join(other, "20261201T100000Z-bbbbbbbb.jsonl"), line({ type: "call", agent, task: "Altro progetto" }));
  const history = openHistory(root, home);
  history.append({ type: "call", agent, task: "Adesso" });
  await history.flush();
  assert.deepEqual(history.sessions(), [], "the current session and other projects are not listed");
  assert.equal(history.session("20261201T100000Z-bbbbbbbb"), null);
  assert.equal(history.session(`../${projectKey(join(temp, "altro"))}/20261201T100000Z-bbbbbbbb`), null);
  assert.equal(history.session(readdirSync(dir)[0]!.slice(0, -6)), null);
});

test("pruneHistory: 90 days, 50 sessions, emptied folders removed, other files untouched (PRIV-HIST-04)", async () => {
  const { home, dir } = place();
  mkdirSync(dir, { recursive: true });
  const now = Date.parse("2026-12-05T12:00:00Z");
  const old = join(dir, "20260801T100000Z-00000000.jsonl");
  writeFileSync(old, line({ type: "call", agent, task: "Vecchio" }));
  utimesSync(old, new Date(now - 91 * 86_400_000), new Date(now - 91 * 86_400_000));
  for (let i = 1; i <= MAX_SESSIONS + 2; i++) {
    const file = join(dir, `202612${String(Math.min(i, 28)).padStart(2, "0")}T10${String(i).padStart(4, "0")}Z-${String(i).padStart(8, "0")}.jsonl`);
    writeFileSync(file, line({ type: "call", agent, task: `S${i}` }));
    utimesSync(file, new Date(now - 1000), new Date(now - 1000));
  }
  writeFileSync(join(dir, "note.txt"), "non mio");
  const gone = join(historyDir(home), projectKey("/progetto/cancellato"));
  mkdirSync(gone);
  const stale = join(gone, "20260701T100000Z-11111111.jsonl");
  writeFileSync(stale, line({ type: "call", agent, task: "Orfano" }));
  utimesSync(stale, new Date(now - 100 * 86_400_000), new Date(now - 100 * 86_400_000));
  const outside = join(temp, `outside${n}`);
  mkdirSync(outside);
  writeFileSync(join(outside, "20260101T100000Z-22222222.jsonl"), "");
  utimesSync(join(outside, "20260101T100000Z-22222222.jsonl"), new Date(0), new Date(0));
  // "junction": on Windows a link to a folder without administrator rights; ignored elsewhere.
  symlinkSync(outside, join(historyDir(home), projectKey("/link")), "junction");
  pruneHistory(home, now);
  assert.ok(existsSync(join(outside, "20260101T100000Z-22222222.jsonl")), "a linked folder is not followed");
  const left = readdirSync(dir).filter((f) => f.endsWith(".jsonl"));
  assert.equal(left.length, MAX_SESSIONS);
  assert.ok(!left.includes("20260801T100000Z-00000000.jsonl"), "older than 90 days");
  assert.ok(existsSync(join(dir, "note.txt")));
  assert.equal(existsSync(gone), false, "orphan project folder emptied and removed");
});

test("pruneHistory: over the size cap the oldest sessions go first (PRIV-HIST-04)", async () => {
  const { home, dir } = place();
  mkdirSync(dir, { recursive: true });
  const big = "x".repeat(Math.ceil(MAX_PROJECT_BYTES / 2.5));
  for (const id of ["20261201T100000Z-00000001", "20261202T100000Z-00000002", "20261203T100000Z-00000003"]) writeFileSync(join(dir, `${id}.jsonl`), big);
  pruneHistory(home);
  assert.deepEqual(readdirSync(dir).sort(), ["20261202T100000Z-00000002.jsonl", "20261203T100000Z-00000003.jsonl"]);
});

test("history: status, --clear only previews, --clear --yes deletes this project, --all every project (PRIV-HIST-05)", async () => {
  const { home, root, dir } = place();
  const other = join(historyDir(home), projectKey(join(temp, "altro")));
  for (const d of [dir, other]) {
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, "20261201T100000Z-cccccccc.jsonl"), line({ type: "call", agent, task: "x" }));
  }
  const status = await output(() => runHistory([], home, root));
  assert.equal(status.code, 0);
  assert.match(status.text, /1 .*, 2 /);
  assert.match(status.text, /~\/\.aigentrica\/history\//);
  const preview = await output(() => runHistory(["--clear"], home, root));
  assert.match(preview.text, /--clear --yes/);
  assert.ok(existsSync(dir), "the preview deletes nothing");
  // F140-09: the files of ended sessions go too, here an address left in panels/ by a version before 2.8.0.
  const panels = join(home, ".aigentrica", "panels");
  mkdirSync(panels, { recursive: true, mode: 0o700 });
  chmodSync(join(home, ".aigentrica"), 0o700);
  writeFileSync(join(panels, "aaaa-2147483646.json"), "{}");
  await output(() => runHistory(["--clear", "--yes"], home, root));
  assert.equal(existsSync(dir), false);
  if (process.platform !== "win32") assert.equal(existsSync(panels), false, "the files of ended sessions go");
  assert.ok(existsSync(other), "other projects stay");
  assert.equal(clearPreview(home).sessions, 1);
  await output(() => runHistory(["--clear", "--all", "--yes"], home, root));
  assert.equal(clearPreview(home).projects, 0);
  assert.equal((await output(() => runHistory(["--all"], home, root))).code, 2, "--all only with --clear");
});

test("history: off in the configuration, the status says so", async () => {
  const { home, root } = place();
  mkdirSync(join(home, ".aigentrica"));
  writeFileSync(join(home, ".aigentrica", "config.json"), JSON.stringify({ version: 1, history: false }));
  assert.doesNotMatch((await output(() => runHistory([], home, root))).text, /90/);
});

test("a write that fails does not throw and does not stop the session (PRIV-HIST-08)", async () => {
  const { root } = place();
  // A file where the home folder should be: mkdir fails.
  const blocked = join(temp, `blocked${++n}`);
  writeFileSync(blocked, "un file al posto della cartella");
  const history = openHistory(root, blocked);
  history.append({ type: "call", agent, task: "x" });
  await history.flush();
  assert.deepEqual(history.sessions(), []);
});

test("lastTaskId (F87-01): the last task_id of the most recent session that has one, for status", async () => {
  const { home, root } = place();
  assert.equal(lastTaskId(root, home), undefined, "no history");
  const older = openHistory(root, home, new Date("2026-12-01T10:00:00Z"));
  older.append({ type: "call", agent, task: "Prima", taskId: "F1-01" });
  older.append({ type: "call", agent, task: "Poi", taskId: "F2-03" });
  await older.flush();
  const newer = openHistory(root, home, new Date("2026-12-02T10:00:00Z"));
  newer.append({ type: "call", agent, task: "Senza task" });
  await newer.flush();
  assert.equal(lastTaskId(root, home), "F2-03", "a newer session without task_id leaves the older one");
});
