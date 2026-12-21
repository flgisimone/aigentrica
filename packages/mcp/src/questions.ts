// Questions and approvals through files (F140-05): ~/.aigentrica/questions/<projectKey>/<session>-<qid>.question.json,
// written by the MCP server that asks, and the .answer.json next to it, written by a panel after the user's choice. The
// server checks for the answer once a second, with the timeout and cancellation of its caller, and removes both files at
// the end; the single panel lists the questions of live sessions and cleans the rest when it starts (F138-P6). Only
// `ask_user` and `design` pass through here: approvals of writes never do (F138-S1). Contract: aigentrica-state
// docs/f140-pannello-per-progetto.md §2.4 and §2.5.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { KEY, SESSION } from "./history.ts";
import { pidAlive, safeDir, writePrivate } from "./local-files.ts";
import type { Answer, Question, QuestionInput } from "./panel.ts";
import { dataDir, questionsDir } from "./projects.ts";
import { VERSION } from "./prompt.ts";
import { liveSessions } from "./sessions.ts";

/** The versions of question files this package reads (F138-S8); panel.json lists them in `contracts`. */
export const QUESTION_VERSIONS = [1] as const;
export const POLL_MS = 1_000;
const MAX_NOTE = 2000;
const MAX_FILE_BYTES = 20_000;
const QID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** `design` asks the notice, the reviews and the authorisation to send data to Stitch (F140-A-01). A new kind is a security decision. */
export type QuestionKind = "ask_user" | "design";

const QuestionFileSchema = z.strictObject({
  version: z.literal(1),
  packageVersion: z.string().max(50),
  kind: z.enum(["ask_user", "design"]),
  qid: z.string().regex(QID),
  session: z.string().regex(SESSION),
  project: z.string().regex(KEY),
  askedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  header: z.string().max(40),
  question: z.string().min(1).max(2000),
  options: z.array(z.strictObject({ label: z.string().min(1).max(80), description: z.string().max(500) })).min(2).max(4),
  multiple: z.boolean(),
});
export type QuestionFile = z.infer<typeof QuestionFileSchema>;

const AnswerFileSchema = z.strictObject({
  version: z.literal(1),
  packageVersion: z.string().max(50),
  qid: z.string().regex(QID),
  choices: z.array(z.string().max(80)).max(4),
  note: z.string().max(MAX_NOTE),
  answeredAt: z.iso.datetime(),
});

const questionName = (session: string, qid: string) => `${session}-${qid}.question.json`;
const answerName = (session: string, qid: string) => `${session}-${qid}.answer.json`;

/** Checks an answer from the page against the question: existing labels, a single one if the choice is single. */
export function parseAnswer(question: QuestionInput, body: unknown): Answer | null {
  if (typeof body !== "object" || body === null) return null;
  const { choices, note = "" } = body as { choices?: unknown; note?: unknown };
  if (!Array.isArray(choices) || typeof note !== "string" || note.length > MAX_NOTE) return null;
  const labels = new Set(question.options.map((o) => o.label));
  const picked = [...new Set(choices)];
  if (!picked.every((c): c is string => typeof c === "string" && labels.has(c))) return null;
  if (picked.length === 0 && note.trim() === "") return null;
  if (!question.multiple && picked.length > 1) return null;
  return { choices: picked, note: note.trim() };
}

/** The JSON of a regular file of this user, not too big; undefined if it is missing, null if it is anything else. */
function readOwn(path: string): unknown {
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    return undefined;
  }
  if (!stat.isFile() || (process.platform !== "win32" && stat.uid !== process.getuid?.()) || stat.size > MAX_FILE_BYTES) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** questions/ and the project's folder, created 0700 and checked; null if one is not safe. */
function projectDir(home: string, project: string): string | null {
  const root = questionsDir(home);
  const dir = join(root, project);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return safeDir(dataDir(home)) && safeDir(root) && safeDir(dir) ? dir : null;
}

/**
 * Writes the question's file and waits for its answer, checking once a second until `signal` aborts (the caller's
 * timeout or cancellation): then it rejects with the signal's reason. An answer file that is not of this question is
 * deleted without effect (§2.4). Both files are removed at the end. Throws at once if the folder is not usable.
 */
export async function askThroughFile(
  where: { home?: string; project: string; session: string; kind: QuestionKind; expiresAt: Date },
  question: Question,
  signal: AbortSignal,
  poll = POLL_MS,
): Promise<Answer> {
  const home = where.home ?? homedir();
  const dir = projectDir(home, where.project);
  if (!dir) throw new Error("questions folder not safe");
  const { id, askedAt, header, question: text, options, multiple } = question;
  const file: QuestionFile = { version: 1, packageVersion: VERSION, kind: where.kind, qid: id, session: where.session, project: where.project, askedAt, expiresAt: where.expiresAt.toISOString(), header, question: text, options: options.map(({ label, description }) => ({ label, description })), multiple };
  // F140-CR-02: a question outside the contract (design's import can offer more than 4 screens) is not written: the
  // panel would refuse it and this loop would write it again every second. It stays in the session's own page.
  if (!QuestionFileSchema.safeParse(file).success) throw new Error("question outside the file contract");
  const qName = questionName(where.session, id);
  const aPath = join(dir, answerName(where.session, id));
  const write = () => writePrivate(dir, qName, `${JSON.stringify(file)}\n`);
  try {
    write();
    for (;;) {
      await sleep(poll, undefined, { signal });
      const raw = readOwn(aPath);
      if (raw === undefined) {
        // A panel that started while this session's file was late may have cleaned the question: it is written again.
        if (!existsSync(join(dir, qName))) write();
        continue;
      }
      const parsed = AnswerFileSchema.safeParse(raw);
      const answer = parsed.success && parsed.data.qid === id ? parseAnswer(question, parsed.data) : null;
      if (answer) return answer;
      rmSync(aPath, { force: true });
    }
  } catch (error) {
    // timers/promises wraps the reason in an AbortError: the caller gets the signal's own, as with Panel.ask.
    throw signal.aborted ? signal.reason : error;
  } finally {
    rmSync(join(dir, qName), { force: true });
    rmSync(aPath, { force: true });
  }
}

/**
 * The questions waiting for an answer: valid, of a live session and not expired. With `clean` (the panel's start) the
 * questions of ended sessions, expired or invalid ones of version 1 and the answers without a question are deleted.
 */
export function pendingQuestions(home = homedir(), now = Date.now(), clean = false): QuestionFile[] {
  const root = questionsDir(home);
  let projects: string[];
  try {
    if (!safeDir(dataDir(home)) || !safeDir(root)) return [];
    projects = readdirSync(root).filter((name) => KEY.test(name));
  } catch {
    return [];
  }
  const live = new Set(liveSessions(home, now).map((s) => `${s.project}-${s.session}`));
  const pending: QuestionFile[] = [];
  for (const project of projects) {
    const dir = join(root, project);
    let names: string[];
    try {
      if (!safeDir(dir)) continue;
      names = readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names.filter((n) => n.endsWith(".question.json"))) {
      const raw = readOwn(join(dir, name));
      if ((raw as { version?: unknown } | null)?.version !== 1) continue;
      const parsed = QuestionFileSchema.safeParse(raw);
      const q = parsed.success ? parsed.data : null;
      const ok = q !== null && q.project === project && name === questionName(q.session, q.qid) && live.has(`${project}-${q.session}`) && Date.parse(q.expiresAt) > now;
      if (ok) pending.push(q);
      else if (clean) rmSync(join(dir, name), { force: true });
    }
    if (clean) {
      for (const name of names.filter((n) => n.endsWith(".answer.json"))) {
        if (!existsSync(join(dir, name.replace(/\.answer\.json$/, ".question.json")))) rmSync(join(dir, name), { force: true });
      }
    }
  }
  return pending.sort((a, b) => a.askedAt.localeCompare(b.askedAt));
}

/**
 * A panel writes the user's answer next to its question. The ids are only checked by their form and compared with the
 * question file, never used beyond its name; the answer is checked against that file's options (§2.4).
 */
export function writeAnswer(home: string, target: { project?: unknown; session?: unknown; qid?: unknown }, body: unknown, now = new Date()): "ok" | "missing" | "bad" {
  const { project, session, qid } = target;
  if (typeof project !== "string" || !KEY.test(project) || typeof session !== "string" || !SESSION.test(session) || typeof qid !== "string" || !QID.test(qid)) return "missing";
  const dir = join(questionsDir(home), project);
  try {
    if (!safeDir(dataDir(home)) || !safeDir(questionsDir(home)) || !safeDir(dir)) return "missing";
  } catch {
    return "missing";
  }
  const parsed = QuestionFileSchema.safeParse(readOwn(join(dir, questionName(session, qid))));
  if (!parsed.success || parsed.data.qid !== qid || parsed.data.session !== session || parsed.data.project !== project || Date.parse(parsed.data.expiresAt) <= now.getTime()) return "missing";
  const answer = parseAnswer(parsed.data, body);
  if (!answer) return "bad";
  writePrivate(dir, answerName(session, qid), `${JSON.stringify({ version: 1, packageVersion: VERSION, qid, ...answer, answeredAt: now.toISOString() })}\n`);
  return "ok";
}

/**
 * The files of ended sessions: session files, their questions, answers without a question (F138-P6) and, from F140-09,
 * the addresses that versions before 2.8 wrote in ~/.aigentrica/panels/<hash>-<pid>.json, with the folder once empty. A
 * live session keeps its own files and deletes them when it ends. Called when the panel starts, by `history --clear` and
 * by `projects remove --history`.
 */
export function clearEnded(home = homedir(), now = Date.now()): void {
  liveSessions(home, now, true);
  pendingQuestions(home, now, true);
  const panels = join(dataDir(home), "panels");
  try {
    if (!safeDir(dataDir(home)) || !safeDir(panels)) return;
    for (const name of readdirSync(panels)) {
      const pid = /-(\d{1,10})\.json$/.exec(name)?.[1];
      if (!pid || !pidAlive(Number(pid))) rmSync(join(panels, name), { force: true });
    }
    rmdirSync(panels);
  } catch {
    // ponytail: a folder still in use by a session of an older version stays; the next start tries again.
  }
}
