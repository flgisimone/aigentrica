// F177-10: the conversation of Claude Code for the Dev Room (RQ10, RQ11), read from the files Claude Code keeps on this
// computer (~/.claude/projects/<folder>/<session>.jsonl). Only the panel's process imports it, through devroom-api.ts: the
// texts never reach the MCP server, the history, a question or GitHub (PRIV-177-10; conversation.test.ts checks the imports).
// - A closed list of what leaves (PRIV-177-01): a line of an unknown type is dropped, never passed on. Reasoning,
//   attachments and outputs stay out; one output at a time comes only when asked (PRIV-177-02), by its place in the file.
// - Nothing is kept between two reads but the folder a file started in (PRIV-177-05).
// - Secrets of a known form are masked (secrets.ts).
// Contract: aigentrica-state docs/f177-architettura.md §2.
import { constants, realpathSync } from "node:fs";
import { lstat, open, readdir, readFile, type FileHandle } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { pidAlive } from "./local-files.ts";
import { within } from "./project-lang.ts";
import { mask, visible } from "./secrets.ts";
import type { TerminalService } from "./terminal.ts";
import { claudeDir, claudeProjectDir } from "./usage.ts";

export interface DevSession {
  id: string;
  /** The title Claude Code gave it; null without one. */
  title: string | null;
  /** The folder above the project it was started in; null for one of the project's own (PRIV-177-08). */
  above: string | null;
  open: boolean;
  /** Claude is answering; always false for a session that is not open. */
  working: boolean;
  /**
   * Claude Code waits for an answer in the terminal, a permission for example, or says a state unknown here: an Enter there
   * would answer, so the box does not paste (SEC-177-27). Always false for a session that is not open.
   */
  asking: boolean;
  /** The panel's terminal it runs in and has the keys of (F177-15); null for one that is not open or is open elsewhere. */
  terminal: string | null;
  modified: string;
}

/** `at`: where the row's line starts in the file; two rows of one line share it. */
export type Row = { at: number; time: string } & (
  | { kind: "user"; text: string; attachments: number }
  | { kind: "claude"; text: string }
  /** `what`: the path or the command, or the name of a subagent. */
  | { kind: "tool"; id: string; name: string; what: string; description: string }
  | { kind: "result"; id: string; ok: boolean; created: boolean; added: number; removed: number }
  | { kind: "compacted" }
  /** A line too long to read; `id`: the tool whose output it is, "" for a message. */
  | { kind: "skipped"; id: string }
);

export interface Messages {
  rows: Row[];
  /** The places in the file to go on from: `end` for what comes next, `start` for what came before. */
  start: number;
  end: number;
  /** There is something before `start`. */
  earlier: boolean;
  /** The file is shorter than the page knew: these rows take the place of those it has. */
  reset: boolean;
  /** Many lines and not one recognised: Claude Code may have changed its format. */
  unknown: boolean;
}

const MB = 1024 * 1024;
const MAX_SESSIONS = 20;
/** Rows of the first read and of each «earlier» one. */
export const PAGE_ROWS = 200;
/** SEC-177-09: a longer line is skipped, saying so. */
export const MAX_LINE = MB;
/** The end of a long file, read in wider and wider windows until there are enough rows. */
const WINDOWS = [MB, 4 * MB, 16 * MB];
const FORWARD = 4 * MB;
/** A new session writes some lines before its first message. */
const UNKNOWN_LINES = 50;
export const MAX_OUTPUT_BYTES = 20_000;
const MAX_WHAT = 2_000;
const NEWLINE = 10;

const SESSION_FILE = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$/;

type Fields = Record<string, unknown>;
const fields = (v: unknown): Fields => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Fields) : {});
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const list = (v: unknown): Fields[] => (Array.isArray(v) ? v.map(fields) : []);
function parse(line: string): Fields {
  try {
    return fields(JSON.parse(line));
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The files.

/** Runs `use` on a regular file, never through a symbolic link; null if it cannot be read. */
async function withFile<R>(path: string, use: (file: FileHandle, size: number) => Promise<R>): Promise<R | null> {
  let file: FileHandle | undefined;
  try {
    // O_NOFOLLOW does not exist on Windows: there only this check.
    if (!(await lstat(path)).isFile()) return null;
    file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    const stat = await file.stat();
    return stat.isFile() ? await use(file, stat.size) : null;
  } catch {
    // Claude Code deletes its old sessions by itself: gone is an answer.
    return null;
  } finally {
    await file?.close().catch(() => {});
  }
}

async function block(file: FileHandle, start: number, length: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  let got = 0;
  while (got < length) {
    const { bytesRead } = await file.read(buffer, got, length - got, start + got);
    if (bytesRead === 0) break;
    got += bytesRead;
  }
  return buffer.subarray(0, got);
}

/** The complete lines of a block, with where each one starts in it. */
function* linesOf(buffer: Buffer): Generator<[start: number, line: Buffer]> {
  for (let start = 0, end; (end = buffer.indexOf(NEWLINE, start)) >= 0; start = end + 1) yield [start, buffer.subarray(start, end)];
}

/** The folder each file's session started in: it never changes, and it is not text of the conversation. */
const startedIn = new Map<string, string>();
async function firstFolder(path: string): Promise<string | null> {
  const known = startedIn.get(path);
  if (known !== undefined) return known;
  const found = await withFile(path, async (file, size) => {
    for (const length of [64 * 1024, MB]) {
      for (const [, line] of linesOf(await block(file, 0, Math.min(length, size)))) {
        const cwd = line.includes('"cwd"') ? text(parse(line.toString()).cwd) : "";
        if (cwd) return cwd;
      }
      if (size <= length) return null;
    }
    return null;
  });
  if (found) startedIn.set(path, found);
  return found;
}

/** Windows ignores the case, and VS Code writes the drive in lower case. */
const same = (a: string, b: string) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);

/** The project's folder, then those above it up to the user's home, which is left out. */
function foldersFrom(root: string, home: string): string[] {
  const out = [root];
  let stop = home;
  try {
    stop = realpathSync.native(home);
  } catch {
    // as it was given
  }
  if (same(root, stop)) return out;
  for (let dir = dirname(root); !same(dir, stop) && dirname(dir) !== dir; dir = dirname(dir)) out.push(dir);
  return out;
}

/** Claude Code's folder for `dir`, if it is a real one. Two folders can share it (a/b and a-b): firstFolder tells them apart. */
async function claudeFolder(dir: string): Promise<string | null> {
  const path = claudeProjectDir(dir);
  return (await lstat(path).catch(() => null))?.isDirectory() ? path : null;
}

/** SEC-177-02: the file of a session the page names, only if it is one of this project's or of a folder above it. */
export async function sessionFile(root: string, id: string, home = homedir()): Promise<string | null> {
  if (!SESSION_FILE.test(`${id}.jsonl`)) return null;
  for (const dir of foldersFrom(root, home)) {
    const folder = await claudeFolder(dir);
    if (!folder) continue;
    const path = join(folder, `${id}.jsonl`);
    if (same((await firstFolder(path)) ?? "", dir)) return path;
  }
  return null;
}

/** The sessions running now. Beside these files there are others with a key, never opened: only <number>.json, three fields. */
async function running(): Promise<Map<string, { pid: number; working: boolean; asking: boolean }>> {
  const out = new Map<string, { pid: number; working: boolean; asking: boolean }>();
  const dir = join(claudeDir(), "sessions");
  for (const name of await readdir(dir).catch(() => [])) {
    const pid = /^(\d{1,10})\.json$/.exec(name)?.[1];
    if (!pid || !pidAlive(Number(pid))) continue;
    const path = join(dir, name);
    const stat = await lstat(path).catch(() => null);
    if (!stat?.isFile() || stat.size > MB) continue;
    const { sessionId, status } = parse(await readFile(path, "utf8").catch(() => ""));
    if (typeof sessionId === "string") out.set(sessionId, { pid: Number(pid), working: status === "busy", asking: status !== "busy" && status !== "idle" });
  }
  return out;
}

const shown = (value: string, max: number) => {
  const clean = mask(visible(value));
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
};

/** Claude Code writes the title again as the session grows, so the end of the file has it; the user's own one wins. */
const titleOf = (path: string) =>
  withFile(path, async (file, size) => {
    const length = Math.min(size, 128 * 1024);
    let given = "";
    let chosen = "";
    for (const [, line] of linesOf(await block(file, size - length, length))) {
      if (!line.includes('-title"')) continue;
      const row = parse(line.toString());
      if (row.type === "ai-title") given = text(row.aiTitle) || given;
      if (row.type === "custom-title") chosen = text(row.customTitle) || chosen;
    }
    return shown((chosen || given).trim(), 200) || null;
  });

/**
 * The sessions to choose from: the project's own, then those of the folders above it, which keep at least half of the
 * places if there are that many. In each group the open ones come first, then the latest.
 */
export async function listSessions(root: string, home = homedir(), hosting: TerminalService["hosting"] = async () => new Map()): Promise<DevSession[]> {
  const live = await running();
  const hosts = await hosting([...live.values()].map(({ pid }) => pid));
  const found: { id: string; path: string; dir: string; modified: number }[] = [];
  for (const dir of foldersFrom(root, home)) {
    const folder = await claudeFolder(dir);
    for (const name of folder ? await readdir(folder).catch(() => []) : []) {
      const id = SESSION_FILE.exec(name)?.[1];
      const path = join(folder!, name);
      const stat = id ? await lstat(path).catch(() => null) : null;
      if (stat?.isFile()) found.push({ id: id!, path, dir, modified: stat.mtimeMs });
    }
  }
  found.sort((a, b) => Number(live.has(b.id)) - Number(live.has(a.id)) || b.modified - a.modified);
  const own: typeof found = [];
  const above: typeof found = [];
  for (const each of found) {
    const group = each.dir === root ? own : above;
    if (group.length < MAX_SESSIONS && same((await firstFolder(each.path)) ?? "", each.dir)) group.push(each);
  }
  const others = above.slice(0, Math.max(MAX_SESSIONS / 2, MAX_SESSIONS - own.length));
  return Promise.all(
    [...own.slice(0, MAX_SESSIONS - others.length), ...others].map(async ({ id, path, dir, modified }) => ({
      id,
      title: await titleOf(path),
      above: dir === root ? null : dir,
      open: live.has(id),
      working: live.get(id)?.working ?? false,
      asking: live.get(id)?.asking ?? false,
      terminal: hosts.get(live.get(id)?.pid ?? 0) ?? null,
      modified: new Date(modified).toISOString(),
    })),
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// From a line of the file to the rows of the page.

/** What Claude Code and the editors add around the user's words: removed with its content. */
const ADDED = /<(system-reminder|local-command-caveat|local-command-stdout|local-command-stderr|command-message|task-notification|bash-stdout|bash-stderr|ide_selection|ide_opened_file|ide_diagnostics)\b[^>]{0,500}>[\s\S]*?(?:<\/\1>|$)/g;
const INTERRUPTED = /^\[Request interrupted by user/;

/** The user's own words; empty if there are none. A slash command is what the user typed: «/name arguments». */
function userWords(raw: string): string {
  const words = raw
    .replace(ADDED, "")
    .replace(/<command-name>([^<]{0,200})<\/command-name>\s*(?:<command-args>([\s\S]*?)<\/command-args>)?/g, (_, name: string, args = "") => `${name} ${args}`)
    .replace(/<\/?bash-input>/g, "")
    .replace(/<\/?pasted_content\b[^>]{0,500}>/g, "")
    .trim();
  return INTERRUPTED.test(words) ? "" : mask(words);
}

function userRow(content: unknown): { kind: "user"; text: string; attachments: number } | null {
  const blocks = typeof content === "string" ? [{ type: "text", text: content }] : list(content);
  const words = userWords(blocks.map((b) => (b.type === "text" ? text(b.text) : "")).filter(Boolean).join("\n\n"));
  const attachments = blocks.filter((b) => b.type === "image" || b.type === "document").length;
  return words || attachments ? { kind: "user", text: words, attachments } : null;
}

/** A path inside the project from its root, any other whole. */
function shortPath(path: string, root: string): string {
  return isAbsolute(path) && within(path, root) ? relative(root, path).split(sep).join("/") || "." : path;
}

function toolRow(b: Fields, root: string) {
  const input = fields(b.input);
  const path = text(input.file_path) || text(input.notebook_path) || text(input.path);
  const what = text(input.command) || (path && shortPath(path, root)) || (b.name === "Agent" || b.name === "Task" ? text(input.subagent_type) : "");
  return { kind: "tool", id: text(b.id), name: shown(text(b.name), 100), what: shown(what, MAX_WHAT), description: shown(text(input.description), 300) } as const;
}

/** How a tool ended, with the lines a file gained and lost: numbers only, the output stays in the file. */
function resultRow(b: Fields, details: Fields) {
  const created = details.type === "create";
  let added = created ? text(details.content).replace(/\n$/, "").split("\n").length : 0;
  let removed = 0;
  for (const hunk of list(details.structuredPatch))
    for (const line of Array.isArray(hunk.lines) ? hunk.lines : []) {
      if (text(line).startsWith("+")) added++;
      if (text(line).startsWith("-")) removed++;
    }
  return { kind: "result", id: text(b.tool_use_id), ok: b.is_error !== true, created, added, removed } as const;
}

const human = (origin: unknown) => origin === undefined || origin === null || fields(origin).kind === "human";
type Shown<R> = R extends Row ? Omit<R, "at" | "time"> : never;

/** SEC-177-07: who speaks is decided here from the type of the line, never from its text. */
function shownOf(o: Fields, root: string): Shown<Row>[] {
  if (o.isSidechain === true || o.isMeta === true) return [];
  if (o.type === "attachment") {
    // A message written while Claude was working; those of other agents and the notices have another origin, or none.
    const { type, prompt, origin, isMeta } = fields(o.attachment);
    const row = type === "queued_command" && isMeta !== true && fields(origin).kind === "human" ? userRow(prompt) : null;
    return row ? [row] : [];
  }
  const { content } = fields(o.message);
  if (o.type === "assistant")
    return list(content).flatMap((b): Shown<Row>[] => {
      if (b.type === "tool_use") return [toolRow(b, root)];
      return b.type === "text" && text(b.text).trim() ? [{ kind: "claude", text: mask(text(b.text)) }] : [];
    });
  if (o.type !== "user") return [];
  if (o.isCompactSummary === true) return [{ kind: "compacted" }];
  const results = list(content).filter((b) => b.type === "tool_result");
  if (results.length > 0) return results.map((b) => resultRow(b, fields(o.toolUseResult)));
  const row = human(o.origin) ? userRow(content) : null;
  return row ? [row] : [];
}

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;
/** What a line over MAX_LINE is, from its beginning alone: often an output with an image. Null if it is no message. */
function skippedOf(line: Buffer): { kind: "skipped"; id: string } | null {
  const head = line.subarray(0, 4_000).toString();
  if (!/"role":"(?:user|assistant)"/.test(head) || head.includes('"attachment":')) return null;
  return { kind: "skipped", id: /"tool_use_id":"([\w-]{1,200})"/.exec(head)?.[1] ?? "" };
}

/** The rows of the complete lines of a block that starts at `from` in the file. */
function rowsOf(buffer: Buffer, from: number, root: string): { rows: Row[]; lines: number } {
  const rows: Row[] = [];
  let lines = 0;
  for (const [start, line] of linesOf(buffer)) {
    lines++;
    const at = from + start;
    if (line.length > MAX_LINE) {
      const skipped = skippedOf(line);
      if (skipped) rows.push({ ...skipped, at, time: "" });
      continue;
    }
    // Most lines are something else: not even parsed.
    if (!line.includes('"user"') && !line.includes('"assistant"') && !line.includes('"queued_command"')) continue;
    const o = parse(line.toString());
    const time = TIME.test(text(o.timestamp)) ? text(o.timestamp) : "";
    for (const row of shownOf(o, root)) rows.push({ ...row, at, time });
  }
  return { rows, lines };
}

/** The rows written after `after`, up to the last line break: a line still being written waits. */
async function forward(file: FileHandle, size: number, after: number, root: string): Promise<Messages> {
  const at = (end: number, rows: Row[] = []): Messages => ({ rows, start: after, end, earlier: true, reset: false, unknown: false });
  const buffer = await block(file, after, Math.min(size - after, FORWARD));
  const last = buffer.lastIndexOf(NEWLINE);
  if (last >= 0) return at(after + last + 1, rowsOf(buffer.subarray(0, last + 1), after, root).rows);
  if (buffer.length < FORWARD) return at(after);
  // A line longer than the block: its end, or nothing until it is written.
  for (let start = after + FORWARD; start < size; start += FORWARD) {
    const found = (await block(file, start, Math.min(size - start, FORWARD))).indexOf(NEWLINE);
    if (found < 0) continue;
    const skipped = skippedOf(buffer);
    return at(start + found + 1, skipped ? [{ ...skipped, at: after, time: "" }] : []);
  }
  return at(after);
}

/** The last PAGE_ROWS rows before `to`. */
async function backward(file: FileHandle, to: number, reset: boolean, root: string): Promise<Messages> {
  let out: Messages = { rows: [], start: 0, end: to, earlier: false, reset, unknown: false };
  for (const window of WINDOWS) {
    const from = Math.max(0, to - window);
    const buffer = await block(file, from, to - from);
    // The first line of a window is cut, unless the file starts there.
    const first = from === 0 ? 0 : buffer.indexOf(NEWLINE) + 1;
    const { rows, lines } = rowsOf(buffer.subarray(first), from + first, root);
    const cut = rows.length > PAGE_ROWS ? rows[rows.length - PAGE_ROWS]!.at : null;
    const start = cut ?? from + first;
    out = { rows: cut === null ? rows : rows.filter((r) => r.at >= cut), start, end: from + buffer.lastIndexOf(NEWLINE) + 1, earlier: start > 0, reset, unknown: from === 0 && rows.length === 0 && lines >= UNKNOWN_LINES };
    if (cut !== null || from === 0) break;
  }
  return out;
}

/** The end of a session, what came before a place in it or what was written after one; null if the file is gone. */
export const readMessages = (path: string, root: string, { after, before }: { after?: number | undefined; before?: number | undefined } = {}): Promise<Messages | null> =>
  withFile(path, (file, size) => (after !== undefined && after <= size ? forward(file, size, after, root) : backward(file, Math.min(before ?? size, size), after !== undefined, root)));

/** Colours and other commands of a terminal, which say nothing here. */
const ANSI = /\u001b(?:\[[0-9;?]{0,40}[A-Za-z]|\][^\u0007\u001b]{0,2000}(?:\u0007|\u001b\\))/g;

/** PRIV-177-02: the output of one tool, masked and cut, from the line at `at`, which must be its own; null if it is not. */
export const readOutput = (path: string, at: number, id: string): Promise<{ text: string; cut: boolean } | null> =>
  withFile(path, async (file, size) => {
    if (at >= size || (at > 0 && (await block(file, at - 1, 1))[0] !== NEWLINE)) return null;
    const buffer = await block(file, at, Math.min(size - at, MAX_LINE + 1));
    const end = buffer.indexOf(NEWLINE);
    const o = end < 0 ? {} : parse(buffer.subarray(0, end).toString());
    const found = o.type === "user" ? list(fields(o.message).content).find((b) => b.type === "tool_result" && b.tool_use_id === id) : undefined;
    if (!found) return null;
    const { content } = found;
    const raw = typeof content === "string" ? content : list(content).map((b) => (b.type === "text" ? text(b.text) : "")).filter(Boolean).join("\n");
    const bytes = Buffer.from(mask(visible(raw.replace(ANSI, ""))));
    // «stream»: a character cut in two at the end is left out.
    return { text: new TextDecoder().decode(bytes.subarray(0, MAX_OUTPUT_BYTES), { stream: true }), cut: bytes.length > MAX_OUTPUT_BYTES };
  });
