// The project's token usage (F24): it reads the files Claude Code saves in ~/.claude/projects/<project>/ and extracts
// only numbers, model, effort and day of every answer. The conversation texts do not leave this module: of every line
// the fields listed in `Usage` are kept, the rest is discarded at once.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

/** API prices in dollars per million tokens, with the list date. They serve only for the estimates in equivalent dollars. */
export const PRICES = {
  date: "2026-11-03",
  models: {
    opus: { input: 4, output: 20 },
    sonnet: { input: 2, output: 10 },
    haiku: { input: 0.1, output: 0.5 },
  },
  // Multipliers of the input price: cache read and write (the one-hour write costs double).
  cacheRead: 0.1,
  cacheWrite5m: 1.25,
  cacheWrite1h: 2,
} as const;

export type Family = keyof typeof PRICES.models;

/** A model answer, only with the numeric fields needed. */
export interface Usage {
  day: string; // AAAA-MM-GG (UTC)
  session: string;
  agent: string; // subagent type, or MAIN for the main conversation
  model: string;
  effort: string;
  input: number;
  output: number;
  thinking: number;
  cacheRead: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
}

export const MAIN = "sessione";

/** Limit per file: a larger file is skipped (and counted among the excluded), so a reading does not block the panel. */
export const MAX_FILE_BYTES = 64 * 1024 * 1024;

/** Claude Code folder for the project `root`: the path with every non-alphanumeric character replaced by «-». */
export function claudeProjectDir(root: string, env: NodeJS.ProcessEnv = process.env): string {
  const base = env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");
  return join(base, "projects", root.replace(/[^a-zA-Z0-9]/g, "-"));
}

/** «claude-opus-5-5» → opus; an unknown model has no price. */
export function family(model: string): Family | undefined {
  return (Object.keys(PRICES.models) as Family[]).find((f) => model.includes(f));
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
const label = (v: unknown, fallback: string) => (typeof v === "string" && /^[\w.:-]{1,64}$/.test(v) ? v : fallback);

/**
 * A line of a .jsonl file → the answer with its key (requestId), or null if it is not a model answer with `usage`.
 * Claude Code writes one line per content block with the same usage: the key serves to count it once.
 */
export function parseLine(line: string, session: string, agent: string): [string, Usage] | null {
  let o: unknown;
  try {
    o = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof o !== "object" || o === null) return null;
  const r = o as Record<string, unknown>;
  const message = r.message as Record<string, unknown> | undefined;
  const u = message?.usage as Record<string, unknown> | undefined;
  if (r.type !== "assistant" || !u || typeof u !== "object") return null;
  // «<synthetic>» are the messages Claude Code writes by itself (errors, interruptions): no tokens spent.
  if (message?.model === "<synthetic>") return null;
  const model = label(message?.model, "sconosciuto");
  const key = label(r.requestId, "") || label(message?.id, "") || label(r.uuid, "");
  if (!key) return null;
  const write = (u.cache_creation ?? {}) as Record<string, unknown>;
  const written = num(u.cache_creation_input_tokens);
  const w1h = num(write.ephemeral_1h_input_tokens);
  const w5m = write.ephemeral_5m_input_tokens === undefined ? written - w1h : num(write.ephemeral_5m_input_tokens);
  const ts = typeof r.timestamp === "string" && /^\d{4}-\d{2}-\d{2}/.test(r.timestamp) ? r.timestamp.slice(0, 10) : "sconosciuto";
  return [
    key,
    {
      day: ts,
      session,
      agent,
      model,
      effort: label(r.effort, "predefinito"),
      input: num(u.input_tokens),
      output: num(u.output_tokens),
      thinking: num((u.output_tokens_details as Record<string, unknown> | undefined)?.thinking_tokens),
      cacheRead: num(u.cache_read_input_tokens),
      cacheWrite5m: Math.max(0, w5m),
      cacheWrite1h: w1h,
    },
  ];
}

/** Regular file not too large; a symbolic link is not followed (it could lead out of the folder). */
export async function readable(path: string): Promise<boolean> {
  const s = await lstat(path).catch(() => undefined);
  return s !== undefined && s.isFile() && s.size <= MAX_FILE_BYTES;
}

async function readFileUsage(path: string, session: string, agent: string, into: Map<string, Usage>): Promise<boolean> {
  if (!(await readable(path))) return false;
  const lines = createInterface({ input: createReadStream(path, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of lines) {
    // Only the answer lines: the others (user texts, tool results) are not even parsed.
    if (!line.includes('"assistant"')) continue;
    const parsed = parseLine(line, session, agent);
    if (parsed) into.set(parsed[0], parsed[1]);
  }
  return true;
}

export interface UsageRead {
  dir: string;
  records: Usage[];
  skipped: number; // file saltati: link simbolici, troppo grandi, illeggibili
}

/** A session file: the main conversation (agent = MAIN) or a subagent, with the type read from the .meta.json. */
export interface SessionFile {
  path: string;
  session: string;
  agent: string;
}

/**
 * The project sessions and their subagents (`<session>/subagents/agent-*.jsonl`). Symbolic links enter the list too:
 * the reader discards them with readable() and counts them among the excluded.
 */
export async function sessionFiles(dir: string): Promise<SessionFile[]> {
  const files: SessionFile[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory() && entry.name.endsWith(".jsonl")) {
      files.push({ path: join(dir, entry.name), session: entry.name.slice(0, -".jsonl".length), agent: MAIN });
    } else if (entry.isDirectory()) {
      const sub = join(dir, entry.name, "subagents");
      for (const file of await readdir(sub, { withFileTypes: true }).catch(() => [])) {
        if (file.isDirectory() || !/^agent-[\w-]+\.jsonl$/.test(file.name)) continue;
        const metaPath = join(sub, file.name.replace(/\.jsonl$/, ".meta.json"));
        const meta = (await readable(metaPath)) ? await readFile(metaPath, "utf8").then(JSON.parse).catch(() => ({})) : {};
        files.push({ path: join(sub, file.name), session: entry.name, agent: label((meta as Record<string, unknown>).agentType, "subagent") });
      }
    }
  }
  return files;
}

/** Reads all the project sessions and their subagents. */
export async function readUsage(dir: string): Promise<UsageRead> {
  const byKey = new Map<string, Usage>();
  let skipped = 0;
  for (const file of await sessionFiles(dir)) {
    if (!(await readFileUsage(file.path, file.session, file.agent, byKey))) skipped++;
  }
  return { dir, records: [...byKey.values()], skipped };
}

/** A Claude Code subagent as the panel sees it (F34-06): only type, short description, status and time. */
export interface SubagentRun {
  time: string;
  type: string;
  description: string;
  finished: boolean;
  /** false if the .meta.json is missing or does not have the expected format (F34-R3): type and status are unknown. */
  recognized: boolean;
}

const MAX_RUNS = 50;
const MAX_DESCRIPTION = 120;

/** The time of the first line of a subagent's transcript, that is of its start; undefined if missing or unreadable. */
async function startedAt(path: string): Promise<number | undefined> {
  if (!(await readable(path))) return undefined;
  const input = createReadStream(path, { encoding: "utf8" });
  const lines = createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      const time = Date.parse(String((JSON.parse(line) as { timestamp?: unknown }).timestamp));
      return Number.isNaN(time) ? undefined : time;
    }
  } catch {
    // Invalid line: the file time is used.
  } finally {
    // Closing readline leaves the stream, and its descriptor, open: the panel polling exhausted them (EMFILE).
    lines.close();
    input.destroy();
  }
  return undefined;
}

/**
 * The subagents started since `since` (ms) in the project sessions, oldest first. It starts from the transcripts
 * `<session>/subagents/agent-<id>.jsonl`, whose path is in Claude Code's documentation (subagents page, verified on
 * 2026-11-22); type, description and status come from `agent-<id>.meta.json`, which the documentation names without
 * describing its content (F34-R3). If that file is missing or changes format, the subagent still appears, with
 * `recognized: false`, instead of vanishing silently. Only the folders changed since `since` are read, and of the files
 * only the `SubagentRun` fields. The start time comes from the first line of the transcript (F34-R4).
 */
export async function subagentRuns(dir: string, since: number): Promise<SubagentRun[]> {
  const runs: SubagentRun[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory()) continue;
    const sub = join(dir, entry.name, "subagents");
    const changed = await lstat(sub).catch(() => undefined);
    if (!changed?.isDirectory() || changed.mtimeMs < since) continue;
    for (const file of await readdir(sub).catch(() => [])) {
      if (!/^agent-[\w-]+\.jsonl$/.test(file)) continue;
      const transcript = join(sub, file);
      const s = await lstat(transcript).catch(() => undefined);
      if (!s?.isFile()) continue;
      const born = (await startedAt(transcript)) ?? (s.birthtimeMs || s.mtimeMs);
      if (born < since) continue;
      const metaPath = transcript.replace(/\.jsonl$/, ".meta.json");
      const m = await lstat(metaPath).catch(() => undefined);
      const meta = (m?.isFile() && m.size <= 64 * 1024 ? await readFile(metaPath, "utf8").then(JSON.parse).catch(() => ({})) : {}) as Record<string, unknown>;
      const recognized = typeof meta.agentType === "string" && label(meta.agentType, "") !== "";
      const description = recognized && typeof meta.description === "string" ? meta.description.replace(/\p{Cc}/gu, " ").trim() : "";
      runs.push({
        time: new Date(born).toISOString(),
        type: recognized ? (meta.agentType as string) : "subagent",
        description: description.length > MAX_DESCRIPTION ? `${description.slice(0, MAX_DESCRIPTION - 1)}…` : description,
        finished: recognized && meta.finished === true,
        recognized,
      });
    }
  }
  return runs.sort((a, b) => a.time.localeCompare(b.time)).slice(-MAX_RUNS);
}

/** Sums of a group of answers. Every number is measured, except `modelSavingUsd`, which is an estimate. */
export interface Totals {
  requests: number;
  input: number;
  output: number;
  thinking: number;
  cacheRead: number;
  cacheWrite: number;
  /** Input tokens paid in full, read from cache and written to cache: the input total. */
  totalInput: number;
  /** Share of the input read from cache, from 0 to 1. */
  cacheShare: number;
  /** Cost in dollars equivalent to API prices; 0 for models without a price. */
  costUsd: number;
  /** Measured: tokens read from cache × (full price − read price). */
  cacheSavingUsd: number;
  /** Estimate: the same tokens at the Opus price minus the cost with the model used. */
  modelSavingUsd: number;
}

function cost(u: Usage, f: Family): number {
  const p = PRICES.models[f];
  return (
    (u.input * p.input +
      u.output * p.output +
      u.cacheRead * p.input * PRICES.cacheRead +
      u.cacheWrite5m * p.input * PRICES.cacheWrite5m +
      u.cacheWrite1h * p.input * PRICES.cacheWrite1h) /
    1e6
  );
}

export function totals(records: readonly Usage[]): Totals {
  const t = { requests: 0, input: 0, output: 0, thinking: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0, cacheSavingUsd: 0, modelSavingUsd: 0 };
  for (const u of records) {
    t.requests++;
    t.input += u.input;
    t.output += u.output;
    t.thinking += u.thinking;
    t.cacheRead += u.cacheRead;
    t.cacheWrite += u.cacheWrite5m + u.cacheWrite1h;
    const f = family(u.model);
    if (!f) continue;
    const c = cost(u, f);
    t.costUsd += c;
    t.cacheSavingUsd += (u.cacheRead * PRICES.models[f].input * (1 - PRICES.cacheRead)) / 1e6;
    if (f !== "opus") t.modelSavingUsd += cost(u, "opus") - c;
  }
  const totalInput = t.input + t.cacheRead + t.cacheWrite;
  return { ...t, totalInput, cacheShare: totalInput === 0 ? 0 : t.cacheRead / totalInput };
}

export type GroupBy = "agent" | "model" | "session" | "day";

/** Totals per agent, model, session or day, from the most expensive group (for the day, in date order). */
export function groupTotals(records: readonly Usage[], by: GroupBy): { key: string; totals: Totals }[] {
  const groups = new Map<string, Usage[]>();
  for (const u of records) {
    const key = by === "agent" ? u.agent : by === "model" ? u.model : by === "session" ? u.session : u.day;
    groups.set(key, [...(groups.get(key) ?? []), u]);
  }
  const rows = [...groups].map(([key, list]) => ({ key, totals: totals(list) }));
  return by === "day" ? rows.sort((a, b) => a.key.localeCompare(b.key)) : rows.sort((a, b) => b.totals.costUsd - a.totals.costUsd);
}

export interface UsageReport {
  prices: typeof PRICES;
  skipped: number;
  total: Totals;
  byAgent: { key: string; totals: Totals }[];
  byModel: { key: string; totals: Totals }[];
  bySession: { key: string; totals: Totals }[];
  byDay: { key: string; totals: Totals }[];
}

/** The panel report for the project `root`. */
export async function usageReport(root: string, dir = claudeProjectDir(root)): Promise<UsageReport> {
  const { records, skipped } = await readUsage(dir);
  return {
    prices: PRICES,
    skipped,
    total: totals(records),
    byAgent: groupTotals(records, "agent"),
    byModel: groupTotals(records, "model"),
    bySession: groupTotals(records, "session"),
    byDay: groupTotals(records, "day"),
  };
}

/** A row of the totals that can be sent to AIgentrica (F27): only these fields, with values from closed lists. */
export interface ShareRow {
  /** SHA-256 of session, day, agent, model and effort: the site replaces the row with the same key. */
  key: string;
  day: string;
  /** AIgentrica id (e.g. AISA-02), «sessione» for the main conversation, «altro» for the other subagents (values the site expects). */
  agent: string;
  model: Family | "altro";
  effort: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export const SHARE_DAYS = 30;
export const MAX_SHARE_ROWS = 300;
export const SHARE_EFFORTS = ["low", "medium", "high", "xhigh", "max", "predefinito", "altro"] as const;
const OTHER = "altro";

/**
 * The rows to send: the last SHARE_DAYS days up to `today` (YYYY-MM-DD), one per session, day, agent, model and
 * effort, from the most recent, at most MAX_SHARE_ROWS (`omitted` says how many stay out). `agentIds` maps a subagent
 * name to the AIgentrica id: the user's subagent names become «altro» and are not sent.
 */
export function shareRows(records: readonly Usage[], agentIds: ReadonlyMap<string, string>, today: string): { rows: ShareRow[]; omitted: number } {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - (SHARE_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
  const groups = new Map<string, ShareRow>();
  for (const u of records) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(u.day) || u.day < from || u.day > today) continue;
    const agent = u.agent === MAIN ? MAIN : (agentIds.get(u.agent) ?? OTHER);
    const model = family(u.model) ?? OTHER;
    const effort = (SHARE_EFFORTS as readonly string[]).includes(u.effort) ? u.effort : OTHER;
    const id = [u.session, u.day, agent, model, effort].join("\n");
    let row = groups.get(id);
    if (!row) {
      const key = createHash("sha256").update(id).digest("hex");
      groups.set(id, (row = { key, day: u.day, agent, model, effort, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }));
    }
    row.input += u.input;
    row.output += u.output;
    row.cacheRead += u.cacheRead;
    row.cacheWrite += u.cacheWrite5m + u.cacheWrite1h;
  }
  const rows = [...groups.values()]
    .filter((r) => r.input + r.output + r.cacheRead + r.cacheWrite > 0)
    .sort((a, b) => b.day.localeCompare(a.day) || a.agent.localeCompare(b.agent) || a.model.localeCompare(b.model) || a.key.localeCompare(b.key));
  return { rows: rows.slice(0, MAX_SHARE_ROWS), omitted: Math.max(0, rows.length - MAX_SHARE_ROWS) };
}
