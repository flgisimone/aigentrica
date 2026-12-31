// F177-10: what the Dev Room's conversation shows, without a browser: which session, its rows and the sizes of the areas.
// The rows live only in the page's memory (PRIV-177-05). The server is packages/mcp/src/conversation.ts.
import type { DevSession, Messages, Row } from "../../../mcp/src/conversation.ts";

/** The session the user chose, and whether it was open then. */
export interface Choice {
  id: string;
  open: boolean;
}

/**
 * The session to show: the user's choice; else the one already shown, so two open sessions do not take turns; else the
 * open one or the latest of the project's own. Never by itself one of a folder above, which may be about another project
 * (PRIV-177-08). A session of the project that has closed leaves the place to an open one: /clear starts a new one.
 */
export function sessionToShow(sessions: readonly DevSession[], choice: Choice | null, current: string | null): DevSession | null {
  const own = sessions.filter((s) => s.above === null);
  const other = (s: DevSession) => own.some((o) => o.open && o.id !== s.id);
  const chosen = sessions.find((s) => s.id === choice?.id);
  if (chosen && !(choice!.open && !chosen.open && chosen.above === null && other(chosen))) return chosen;
  const shown = own.find((s) => s.id === current);
  return shown && (shown.open || !other(shown)) ? shown : (own[0] ?? null);
}

/** The rows read of one session. */
export interface Log {
  rows: Row[];
  start: number;
  end: number;
  earlier: boolean;
  unknown: boolean;
}

/** Over this many rows, those at the top go while the reader is at the bottom: they come back with «earlier». */
const MAX_ROWS = 1_000;
const KEPT_ROWS = 600;

/** The log with what the server gave after its end. */
export function withNext(log: Log | null, next: Messages, atBottom: boolean): Log {
  const { rows, start, end, earlier, unknown, reset } = next;
  if (!log || reset) return { rows, start, end, earlier, unknown };
  if (end === log.end) return log;
  const all = [...log.rows, ...rows];
  if (!atBottom || all.length <= MAX_ROWS) return { ...log, rows: all, end, unknown: log.unknown && rows.length === 0 };
  // Never between two rows of one line, which «earlier» reads whole.
  const from = all[all.length - KEPT_ROWS]!.at;
  return { ...log, rows: all.filter((r) => r.at >= from), start: from, end, earlier: true };
}

/** The log with what the server gave before its start; an answer for another place, asked twice or late, adds nothing. */
export const withEarlier = (log: Log, page: Messages): Log =>
  page.end !== log.start ? log : { ...log, rows: [...page.rows, ...log.rows], start: page.start, earlier: page.earlier };

type ToolRow = Extract<Row, { kind: "tool" }>;
export type Outcome = Extract<Row, { kind: "result" | "skipped" }>;
export type Item = { key: string } & ({ kind: "row"; row: Exclude<Row, ToolRow | { kind: "result" }> } | { kind: "tool"; row: ToolRow; outcome: Outcome | null });

/** The rows as they are shown: each tool with its outcome, which the file has further on. */
export function itemsOf(rows: readonly Row[]): Item[] {
  const outcomes = new Map<string, Outcome>();
  for (const r of rows) if (r.kind === "result" || (r.kind === "skipped" && r.id)) outcomes.set(r.id, r);
  const items: Item[] = [];
  let line = -1;
  let n = 0;
  for (const row of rows) {
    n = row.at === line ? n + 1 : 0;
    line = row.at;
    const key = `${line}-${n}`;
    if (row.kind === "tool") items.push({ key, kind: "tool", row, outcome: outcomes.get(row.id) ?? null });
    else if (row.kind !== "result" && !(row.kind === "skipped" && row.id)) items.push({ key, kind: "row", row });
  }
  return items;
}

export type Verb = "read" | "edited" | "created" | "ran";
/** What a tool did, in a word of the page; null for the others, shown by their name. */
export function verbOf(name: string, outcome: Outcome | null): Verb | null {
  if (name === "Read") return "read";
  if (name === "Bash" || name === "PowerShell") return "ran";
  if (name === "Write") return outcome?.kind === "result" && !outcome.created ? "edited" : "created";
  return ["Edit", "MultiEdit", "NotebookEdit"].includes(name) ? "edited" : null;
}
/** «mcp__github__search» as «github · search». */
export const toolName = (name: string): string => name.replace(/^mcp__/, "").replaceAll("__", " · ");

// The areas from 1024 px (f177-design.md §3): the terminals under the conversation, the questions beside both.
const TERM = { def: 320, min: 160 };
const COLUMN = { def: 380, narrow: 340, min: 320 };
/** `height`: with the box under it full (F177-15), some lines still show. `narrow`: between 1024 and 1279 px of window, with the files open. */
export const CONVERSATION = { height: 300, width: 420, narrow: 360 };
const FILES = { def: 248, min: 200 };

export interface Range {
  def: number;
  min: number;
  max: number;
}
const range = (def: number, min: number, room: number): Range => ({ def: Math.max(min, Math.min(def, room)), min, max: Math.max(min, room) });
/** The terminals' height; `room` is the height of both. */
export const termRange = (room: number): Range => range(TERM.def, TERM.min, room - CONVERSATION.height);
/** The questions' width; `room` is the width of the whole Dev Room, a little less than the window's; `files`, the column's. */
export const columnRange = (room: number, files = 0, conversation = CONVERSATION.width): Range =>
  range(room < 1200 ? COLUMN.narrow : COLUMN.def, COLUMN.min, room - conversation - files);
// ponytail: under 1280 px with the sidebar open too, the conversation goes under its narrowest; close one of the two.
/** The files' width: it leaves the conversation and the narrowest questions. */
export const filesRange = (room: number, conversation = CONVERSATION.width): Range => range(FILES.def, FILES.min, room - conversation - COLUMN.min);
/** A saved size in the room there is now: a smaller window narrows it, a larger one gives it back. */
export const sizeIn = (saved: number | null, { def, min, max }: Range): number => Math.round(Math.min(max, Math.max(min, saved ?? def)));
