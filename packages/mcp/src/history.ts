// Local session history (F82): the panel's events (calls to agent, reports, ask_user questions and answers) stay on this
// computer after the client closes, in ~/.aigentrica/history/<project key>/, one JSON Lines file per session. Accepted
// privacy requirements PRIV-HIST-01..11: nothing is sent and nothing goes back to the model (only the panel reads it);
// folders 0700 and files 0600 outside the project, never in git; the project is a hash of its path, never the path;
// closed schema; 90 days and 50 sessions per project plus a size cap, pruned at every server start, also with the panel or
// the history off (PRIV-165-02); `history --clear` deletes it.
// The path comes only from os.homedir(), as for config.json (SEC-CFG-01).
import { createHash, randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, type Stats } from "node:fs";
import { appendFile, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { canUseConfig, configLockPath, configPath, type Config } from "./config.ts";
import { readChoice, writeChoice } from "./history-choice.ts";
import { takeLock } from "./local-files.ts";
import type { Activity, Answer, Question } from "./panel.ts";
import { T } from "./texts/index.ts";

export const historyDir = (home = homedir()) => join(home, ".aigentrica", "history");
/** The path to show the user, with ~ in place of the home folder. */
export const shownHistoryPath = "~/.aigentrica/history/";
export const MAX_DAYS = 90;
export const MAX_SESSIONS = 50;
// ponytail: a whole session is a few hundred KB (task ≤20,000 characters, report ≤4,000); the caps only stop a runaway
// session or project, they are not tuned. A session over the cap stops writing; a project over it loses its oldest files.
export const MAX_SESSION_BYTES = 5_000_000;
export const MAX_PROJECT_BYTES = 20_000_000;
const DAY_MS = 86_400_000;

/** The folder of a project: the first 32 hex digits of the SHA-256 of its real path (PRIV-HIST-02). */
export const projectKey = (root: string) => createHash("sha256").update(root).digest("hex").slice(0, 32);
/**
 * F140-09: the real path a project's id is computed from, the same for the server, the commands and the registry. The
 * native call gives the case stored on disk (macOS) and the long names in place of 8.3 ones (Windows), so one folder
 * always has one id.
 */
export const realRoot = (path: string): string => realpathSync.native(path);
export const KEY = /^[0-9a-f]{32}$/;
/** A session file: start time and a random part, e.g. 20261205T101500Z-1a2b3c4d.jsonl. */
export const SESSION = /^\d{8}T\d{6}Z-[0-9a-f]{8}$/;

// PRIV-HIST-03: only what the panel shows, with the limits of the tools; any other key makes the line invalid.
const time = z.iso.datetime();
const EventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    v: z.literal(1),
    type: z.literal("call"),
    time,
    agent: z.strictObject({ id: z.string().max(20), codeName: z.string().max(200), role: z.string().max(200), department: z.string().max(200), director: z.boolean() }),
    task: z.string().max(20_000),
    // F80-03: the backlog task of the call, optional so the files of 1.16–1.17 stay valid.
    taskId: z.string().max(20).optional(),
  }),
  z.strictObject({ v: z.literal(1), type: z.literal("report"), time, id: z.string().max(20), report: z.string().max(4000) }),
  z.strictObject({
    v: z.literal(1),
    type: z.literal("question"),
    time,
    qid: z.uuid(),
    header: z.string().max(40),
    question: z.string().max(2000),
    options: z.array(z.strictObject({ label: z.string().max(80), description: z.string().max(500) })).max(4),
    multiple: z.boolean(),
  }),
  z.strictObject({ v: z.literal(1), type: z.literal("answer"), time, qid: z.uuid(), choices: z.array(z.string().max(80)).max(4), note: z.string().max(2000) }),
]);
export type HistoryEvent = z.infer<typeof EventSchema>;
type NewEvent = HistoryEvent extends infer E ? (E extends HistoryEvent ? Omit<E, "v" | "time"> : never) : never;

export interface SessionSummary {
  id: string;
  startedAt: string;
  endedAt: string;
  calls: number;
  questions: number;
}
export interface PastQuestion extends Question {
  answer?: Answer;
  answeredAt?: string;
}
export interface PastSession {
  id: string;
  activity: Activity[];
  questions: PastQuestion[];
}

/** A call made for a backlog task (F80-07), with its session and the questions asked until the next call of that session. */
export interface TaskCall extends Activity {
  session: string;
  questions: PastQuestion[];
}
// ponytail: the most recent 50 calls of a task; a task with more is not a case seen so far.
const MAX_TASK_CALLS = 50;

/** The calls with `taskId` in the sessions given (most recent first), each with the questions of its window. */
export function taskCalls(sessions: readonly PastSession[], taskId: string): TaskCall[] {
  return sessions
    .flatMap((s) =>
      s.activity.flatMap((call, i) => {
        if (call.taskId !== taskId) return [];
        // activity is the most recent first: the call before in the array is the next one in time.
        const until = s.activity[i - 1]?.time;
        const questions = s.questions.filter((q) => q.askedAt >= call.time && (until === undefined || q.askedAt < until));
        return [{ ...call, session: s.id, questions }];
      }),
    )
    .slice(0, MAX_TASK_CALLS);
}

export interface History {
  /** Appends an event to this session's file, in order; a failed write is ignored (PRIV-HIST-08). */
  append(event: NewEvent): void;
  /** The earlier sessions of this project, the most recent first. */
  sessions(): SessionSummary[];
  /** One earlier session; null if `id` is not among them (it is compared, never used as a path). */
  session(id: string): PastSession | null;
  /** The calls for a backlog task in every session of the project, this one included (F80-07). */
  task(taskId: string): TaskCall[];
  /** Resolves when the queued writes are done (tests). */
  flush(): Promise<void>;
}

/** A session's id (SESSION), also the name of its history file; since F140-04 made by the server, with the history off too. */
export const newSessionId = (now = new Date()) => `${now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z-${randomUUID().slice(0, 8)}`;

/** With the Node permission model the history is written only if the folder is readable and writable (PRIV-HIST-08). */
export const canUseHistory = (home = homedir()) => canUseConfig(join(historyDir(home), "x"));

/**
 * F165 (PRIV-165-01, PRIV-165-04): is this session recorded? With the page (`panel`), which says so, as before; without
 * it only if the user chose it (history-choice.ts). The one answer for the server, the commands and the panel.
 */
export const historyActive = ({ history, panel }: Pick<Config, "history" | "panel">, home = homedir()): boolean =>
  history && canUseHistory(home) && (panel || readChoice(join(home, ".aigentrica")) === "on");

/**
 * F165 (PRIV-165-01): true once per user, for whoever had the panel off before 2.21.0 and never chose the history. The
 * caller gives the notice only after it is written that it was given; if it cannot be written, there is no notice.
 */
export function claimHistoryNotice(home = homedir()): boolean {
  const dir = join(home, ".aigentrica");
  if (!canUseHistory(home) || readChoice(dir)) return false;
  let release: (() => void) | null = null;
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    release = takeLock(configLockPath(configPath(home)));
    // Read again under the lock: another session, or `history --on`, may have written it meanwhile.
    if (!release || readChoice(dir)) return false;
    writeChoice(dir, "told");
    return true;
  } catch {
    return false;
  } finally {
    release?.();
  }
}

/** The lines of a session file that pass the schema; broken or unknown lines are skipped. */
function readEvents(path: string): HistoryEvent[] {
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    return [];
  }
  const list: HistoryEvent[] = [];
  for (const line of raw.split("\n")) {
    if (!line) continue;
    try {
      const parsed = EventSchema.safeParse(JSON.parse(line));
      if (parsed.success) list.push(parsed.data);
    } catch {
      // A broken line (a write cut short): the others count.
    }
  }
  return list;
}

/** The session files of a folder, regular files only (links are not followed), the most recent first. */
function sessionFiles(dir: string): { id: string; path: string; stat: Stats }[] {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .filter((n) => n.endsWith(".jsonl") && SESSION.test(n.slice(0, -6)))
    .flatMap((n) => {
      const path = join(dir, n);
      try {
        const stat = lstatSync(path);
        return stat.isFile() ? [{ id: n.slice(0, -6), path, stat }] : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => (a.id < b.id ? 1 : -1));
}

function projectDirs(home: string): string[] {
  try {
    // Real folders only: a link in place of a project folder is not followed, by pruning or by --clear.
    return readdirSync(historyDir(home), { withFileTypes: true })
      .filter((e) => e.isDirectory() && KEY.test(e.name))
      .map((e) => join(historyDir(home), e.name));
  } catch {
    return [];
  }
}

/**
 * PRIV-HIST-04: in every project, also those no longer opened, deletes the sessions older than MAX_DAYS (last write),
 * those after the MAX_SESSIONS most recent and the oldest ones over MAX_PROJECT_BYTES; an emptied folder goes too.
 */
export function pruneHistory(home = homedir(), now = Date.now()): void {
  for (const dir of projectDirs(home)) {
    let kept = 0;
    let bytes = 0;
    for (const file of sessionFiles(dir)) {
      const keep = now - file.stat.mtimeMs <= MAX_DAYS * DAY_MS && kept < MAX_SESSIONS && bytes + file.stat.size <= MAX_PROJECT_BYTES;
      if (keep) {
        kept++;
        bytes += file.stat.size;
      } else rmSync(file.path, { force: true });
    }
    try {
      if (readdirSync(dir).length === 0) rmSync(dir, { recursive: true, force: true });
    } catch {
      // The folder is gone or unreadable: nothing to remove.
    }
  }
}

/** A past session in the panel's own format: calls with their reports, questions with their answers. */
export function toSession(id: string, list: HistoryEvent[]): PastSession {
  const activity: Activity[] = [];
  const questions = new Map<string, PastQuestion>();
  for (const e of list) {
    if (e.type === "call") {
      const { id, codeName, role, department, director } = e.agent;
      activity.unshift({ time: e.time, id, codeName, role, department, director, task: e.task, ...(e.taskId ? { taskId: e.taskId } : {}) });
    }
    else if (e.type === "report") {
      // As in the panel: the report goes to the last call of that agent.
      const call = activity.find((a) => a.id === e.id);
      if (call) Object.assign(call, { report: e.report, reportedAt: e.time });
    } else if (e.type === "question") questions.set(e.qid, { id: e.qid, askedAt: e.time, header: e.header, question: e.question, options: e.options, multiple: e.multiple });
    else {
      const q = questions.get(e.qid);
      if (q) Object.assign(q, { answer: { choices: e.choices, note: e.note }, answeredAt: e.time });
    }
  }
  return { id, activity, questions: [...questions.values()] };
}

function summaries(files: readonly { id: string; path: string }[]): SessionSummary[] {
  return files.flatMap(({ id, path }) => {
    const list = readEvents(path);
    if (list.length === 0) return [];
    return [{ id, startedAt: list[0]!.time, endedAt: list.at(-1)!.time, calls: list.filter((e) => e.type === "call").length, questions: list.filter((e) => e.type === "question").length }];
  });
}

/** The saved sessions of the project in `root`, the most recent first, without pruning or writing (F83, `status`). */
export const savedSessions = (root: string, home = homedir()): SessionSummary[] => summaries(sessionFiles(join(historyDir(home), projectKey(root))));

/** The last backlog task given to `agent` in the most recent saved session that has one (F87-01, `status`). */
export function lastTaskId(root: string, home = homedir()): string | undefined {
  for (const { path } of sessionFiles(join(historyDir(home), projectKey(root)))) {
    const call = readEvents(path).findLast((e) => e.type === "call" && e.taskId);
    if (call?.type === "call") return call.taskId;
  }
  return undefined;
}

/**
 * F140-06: every saved session of the project with key `key`, read only, for the single panel: no pruning and no
 * writing. `key` must be a project key (KEY); a session id is compared with the files, never used as a path.
 */
export function projectHistory(key: string, home = homedir()): Pick<History, "sessions" | "session" | "task"> {
  const dir = KEY.test(key) ? join(historyDir(home), key) : "";
  const files = () => (dir ? sessionFiles(dir) : []);
  return {
    sessions: () => summaries(files()),
    session(wanted) {
      const file = files().find((f) => f.id === wanted);
      return file ? toSession(file.id, readEvents(file.path)) : null;
    },
    task: (taskId) => taskCalls(files().map((f) => toSession(f.id, readEvents(f.path))), taskId),
  };
}

/** Opens this session's history for the project in `root`: it writes a new file at the first event. The server prunes. */
export function openHistory(root: string, home = homedir(), now = new Date(), id = newSessionId(now)): History {
  const dir = join(historyDir(home), projectKey(root));
  const path = join(dir, `${id}.jsonl`);
  let queue = Promise.resolve();
  let written = 0;
  const earlier = () => sessionFiles(dir).filter((f) => f.id !== id);

  return {
    append(event) {
      const line = `${JSON.stringify({ v: 1, ...event, time: new Date().toISOString() })}\n`;
      const size = Buffer.byteLength(line);
      if (written + size > MAX_SESSION_BYTES) return;
      written += size;
      queue = queue
        .then(async () => {
          await mkdir(dir, { recursive: true, mode: 0o700 });
          await appendFile(path, line, { mode: 0o600 });
        })
        .catch(() => {});
    },
    sessions: () => summaries(earlier()),
    session(wanted) {
      const file = earlier().find((f) => f.id === wanted);
      return file ? toSession(file.id, readEvents(file.path)) : null;
    },
    task(taskId) {
      return taskCalls(
        sessionFiles(dir).map((f) => toSession(f.id, readEvents(f.path))),
        taskId,
      );
    },
    flush: () => queue,
  };
}

/** What `history --clear` would delete: sessions, bytes and project folders, for one project or all of them. */
export function clearPreview(home: string, key?: string): { sessions: number; bytes: number; projects: number; dirs: string[] } {
  const dirs = key ? projectDirs(home).filter((d) => d.endsWith(key)) : projectDirs(home);
  const files = dirs.flatMap(sessionFiles);
  return { sessions: files.length, bytes: files.reduce((sum, f) => sum + f.stat.size, 0), projects: dirs.length, dirs };
}

/** `history [--clear [--all] [--yes] | --off | --on]` (F82-05, F165-05): the status, what is deleted and with --yes the deletion, or the switch. */
export async function runHistory(args: string[], home = homedir(), cwd = process.cwd()): Promise<number> {
  let values: { clear?: boolean; all?: boolean; yes?: boolean; on?: boolean; off?: boolean };
  try {
    ({ values } = parseArgs({ args, options: { lang: { type: "string" }, clear: { type: "boolean" }, all: { type: "boolean" }, yes: { type: "boolean" }, on: { type: "boolean" }, off: { type: "boolean" } } }));
    if ((values.all || values.yes) && !values.clear) throw new Error("--all and --yes only with --clear");
    if ([values.clear, values.on, values.off].filter(Boolean).length > 1) throw new Error("one at a time");
  } catch {
    process.stderr.write(`${T.history.usage}\n`);
    return 2;
  }
  // Imported here: switches.ts imports this module.
  const { choices, historyLine, switchHistory } = await import("./switches.ts");
  if (values.on || values.off) return switchHistory(values.on === true, home);
  const h = T.history;
  let key: string;
  try {
    key = projectKey(realRoot(cwd));
  } catch {
    process.stderr.write(`${h.usage}\n`);
    return 2;
  }
  const mine = clearPreview(home, key);
  if (!values.clear) {
    process.stdout.write(`${historyLine(choices(home))}\n${h.saved(mine.sessions, clearPreview(home).sessions)}\n`);
    return 0;
  }
  const target = values.all ? clearPreview(home) : mine;
  if (target.sessions === 0 && target.projects === 0) {
    process.stdout.write(`${h.nothing}\n`);
    return 0;
  }
  const size = `${Math.max(1, Math.round(target.bytes / 1024))} KB`;
  if (!values.yes) {
    process.stdout.write(`${h.preview(target.sessions, size, values.all ? target.projects : 0)}\n${h.confirm(values.all ?? false)}\n`);
    return 0;
  }
  for (const dir of target.dirs) rmSync(dir, { recursive: true, force: true });
  // F140-09: also the session and question files of ended sessions. Imported here: questions.ts imports this module.
  (await import("./questions.ts")).clearEnded(home);
  process.stdout.write(`${h.cleared(target.sessions, size)}\n`);
  return 0;
}
