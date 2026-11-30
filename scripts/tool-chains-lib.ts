// Chains of calls to AIgentrica's tools in Claude Code's session files (F45-01). Of every line only the tool name, the
// caller and the result bytes are kept: texts, inputs and session ids do not leave this module.

/** A call to an AIgentrica tool: name without the server prefix, caller, bytes of the returned text. */
export interface Call {
  tool: string;
  caller: string;
  bytes: number;
  error: boolean;
}

/** The calls to AIgentrica between a user message and the next, in order. */
export type Chain = Call[];

/**
 * «mcp__aigentrica-dev__agent» → «agent»; undefined if the server is not AIgentrica. Without `server` it counts the
 * servers with «aigentrica» or the old «agentrica» (sessions before F54) in the name, as in the starter and README
 * configurations; with `server` (--server option, F48-04) only the one with that exact name, for those who registered it otherwise.
 */
export function aigentricaTool(name: unknown, server?: string): string | undefined {
  if (typeof name !== "string") return undefined;
  const [prefix, named, ...rest] = name.split("__");
  const tool = rest.join("__");
  const ours = server === undefined ? /gentrica/i.test(named ?? "") : named === server;
  return prefix === "mcp" && named !== undefined && ours && /^[\w-]{1,64}$/.test(tool) ? tool : undefined;
}

type Block = Record<string, unknown>;

const blocks = (content: unknown): Block[] => (Array.isArray(content) ? content.filter((b): b is Block => typeof b === "object" && b !== null) : []);

/** UTF-8 bytes of a result's text: a string, or the text blocks (images do not count). */
function resultBytes(content: unknown): number {
  if (typeof content === "string") return Buffer.byteLength(content);
  return blocks(content).reduce((n, b) => n + (b.type === "text" && typeof b.text === "string" ? Buffer.byteLength(b.text) : 0), 0);
}

/** A message written by the user: not a tool result, not a text added by Claude Code (isMeta, summaries). */
function isUserTurn(r: Record<string, unknown>, content: unknown): boolean {
  if (r.type !== "user" || r.isMeta === true || r.isCompactSummary === true) return false;
  return typeof content === "string" || blocks(content).some((b) => b.type !== "tool_result");
}

/** The chains of a session file (main conversation or subagent), from its lines in order. */
export function fileChains(lines: Iterable<string>, server?: string): Chain[] {
  const mark = server === undefined ? "gentrica" : `mcp__${server}__`;
  const chains: Chain[] = [];
  let current: Chain = [];
  const pending = new Map<string, Call>();
  const close = () => {
    if (current.length > 0) chains.push(current);
    current = [];
  };
  for (const line of lines) {
    // Lines that are not the user's and do not name AIgentrica are not needed: they are not even parsed.
    if (!line.includes('"user"') && !line.includes(mark)) continue;
    let r: Record<string, unknown>;
    try {
      const o: unknown = JSON.parse(line);
      if (typeof o !== "object" || o === null) continue;
      r = o as Record<string, unknown>;
    } catch {
      continue;
    }
    const content = (r.message as Record<string, unknown> | undefined)?.content;
    if (isUserTurn(r, content)) {
      close();
      continue;
    }
    for (const b of blocks(content)) {
      if (r.type === "assistant" && b.type === "tool_use") {
        const tool = aigentricaTool(b.name, server);
        if (tool === undefined || typeof b.id !== "string") continue;
        const callerType = (b.caller as Record<string, unknown> | undefined)?.type;
        const call: Call = { tool, caller: typeof callerType === "string" && /^[\w-]{1,32}$/.test(callerType) ? callerType : "unknown", bytes: 0, error: false };
        current.push(call);
        pending.set(b.id, call);
      } else if (r.type === "user" && b.type === "tool_result" && typeof b.tool_use_id === "string") {
        const call = pending.get(b.tool_use_id);
        if (!call) continue;
        call.bytes = resultBytes(b.content);
        call.error = b.is_error === true;
        pending.delete(b.tool_use_id);
      }
    }
  }
  close();
  return chains;
}

/** The chains of a session: of the main conversation and of its subagents, each with its own. */
export interface SessionChains {
  chains: Chain[];
  subagentChains: number; // how many of these chains come from subagents
}

/** F45 threshold for reopening Code Mode (the user's decision of 2026-11-25). */
export const THRESHOLD = { chainLength: 4, sessionsShare: 0.2, intermediateShare: 0.3 } as const;

/**
 * Tools that return instructions: the model must read them to work as that agent, so they are not intermediate data
 * that Code Mode could filter (the user's decision of 2026-11-25). `agente` is the old name of `agent`.
 */
export const INSTRUCTION_TOOLS: ReadonlySet<string> = new Set(["agent", "agente", "library"]);

/** A result is intermediate if another call to AIgentrica follows it in the same chain and it is not an instruction text. */
/**
 * Calls a program could make by itself, without the model and without the user: no instruction texts and no `ask_user`,
 * which waits for the user's answer (the user's decision of 2026-11-25). Only these count in the length of a chain for
 * the threshold.
 */
export const programmableCalls = (chain: Chain): number => chain.filter((c) => !INSTRUCTION_TOOLS.has(c.tool) && c.tool !== "ask_user").length;

const isIntermediate = (chain: Chain, i: number): boolean => i < chain.length - 1 && !INSTRUCTION_TOOLS.has(chain[i]!.tool);

/** Intermediate bytes of a chain: what Code Mode could remove from the context, at most. */
export const intermediateBytes = (chain: Chain): number => chain.reduce((n, c, i) => n + (isIntermediate(chain, i) ? c.bytes : 0), 0);

const chainBytes = (chain: Chain): number => chain.reduce((n, c) => n + c.bytes, 0);

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export interface ChainStats {
  projects: number;
  sessions: number; // sessions with at least one call to AIgentrica
  chains: number;
  calls: number;
  bytes: number;
  intermediate: number;
  /** Catene per lunghezza: 1, 2, 3, 4–5, 6 e oltre. */
  lengths: Record<string, number>;
  longSessions: number; // sessions with at least one chain of THRESHOLD.chainLength programmable calls
  medianIntermediateShare: number;
  byTool: { tool: string; calls: number; bytes: number; intermediate: number; errors: number }[];
  byCaller: { caller: string; calls: number }[];
  subagentChains: number;
  skipped: number;
}

const BUCKETS = ["1", "2", "3", "4–5", "6+"] as const;
const bucket = (n: number): string => (n <= 3 ? String(n) : n <= 5 ? "4–5" : "6+");

export function chainStats(sessions: readonly SessionChains[], projects: number, skipped: number): ChainStats {
  const lengths: Record<string, number> = Object.fromEntries(BUCKETS.map((b) => [b, 0]));
  const tools = new Map<string, { calls: number; bytes: number; intermediate: number; errors: number }>();
  const callers = new Map<string, number>();
  const shares: number[] = [];
  let chains = 0, calls = 0, bytes = 0, intermediate = 0, longSessions = 0, subagentChains = 0, active = 0;
  for (const s of sessions) {
    if (s.chains.length === 0) continue;
    active++;
    subagentChains += s.subagentChains;
    let sBytes = 0, sIntermediate = 0;
    for (const chain of s.chains) {
      chains++;
      lengths[bucket(chain.length)]!++;
      sBytes += chainBytes(chain);
      sIntermediate += intermediateBytes(chain);
      chain.forEach((c, i) => {
        calls++;
        const t = tools.get(c.tool) ?? { calls: 0, bytes: 0, intermediate: 0, errors: 0 };
        t.calls++;
        t.bytes += c.bytes;
        if (isIntermediate(chain, i)) t.intermediate += c.bytes;
        if (c.error) t.errors++;
        tools.set(c.tool, t);
        callers.set(c.caller, (callers.get(c.caller) ?? 0) + 1);
      });
    }
    if (s.chains.some((c) => programmableCalls(c) >= THRESHOLD.chainLength)) longSessions++;
    bytes += sBytes;
    intermediate += sIntermediate;
    shares.push(sBytes === 0 ? 0 : sIntermediate / sBytes);
  }
  return {
    projects,
    sessions: active,
    chains,
    calls,
    bytes,
    intermediate,
    lengths,
    longSessions,
    medianIntermediateShare: median(shares),
    byTool: [...tools].map(([tool, t]) => ({ tool, ...t })).sort((a, b) => b.bytes - a.bytes || a.tool.localeCompare(b.tool)),
    byCaller: [...callers].map(([caller, n]) => ({ caller, calls: n })).sort((a, b) => b.calls - a.calls || a.caller.localeCompare(b.caller)),
    subagentChains,
    skipped,
  };
}

const pct = (n: number) => `${(n * 100).toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
const kb = (n: number) => `${(n / 1024).toLocaleString("en-US", { maximumFractionDigits: 1 })} KB`;
const int = (n: number) => n.toLocaleString("en-US");

/** The Markdown report: only counts and bytes, no text, path or session id. */
export function chainsReport(s: ChainStats, date: string): string {
  const longShare = s.sessions === 0 ? 0 : s.longSessions / s.sessions;
  const overChains = longShare > THRESHOLD.sessionsShare;
  const overBytes = s.medianIntermediateShare > THRESHOLD.intermediateShare;
  const verdict =
    s.sessions === 0
      ? "No calls to AIgentrica in the projects read: no data."
      : overChains || overBytes
        ? `**Threshold passed** (${[overChains && "long chains", overBytes && "intermediate bytes"].filter(Boolean).join(" and ")}): Code Mode can be reopened.`
        : "**Threshold not passed**: Code Mode stays postponed.";
  return [
    `# Chains of calls to AIgentrica's tools — ${date}`,
    "",
    `Source: Claude Code session files of ${int(s.projects)} projects (${int(s.skipped)} files skipped). Bytes measured on the result text; tokens estimated as bytes / 4. No session text, path or id.`,
    "",
    `Intermediate: a result followed by another call to AIgentrica before the user's next message, excluding the instruction texts (${[...INSTRUCTION_TOOLS].map((t) => `\`${t}\``).join(", ")}) the model must read. It is the upper bound of what Code Mode would remove from the context.`,
    "",
    "## Outcome",
    "",
    verdict,
    "",
    "| Measure | Value | Threshold |",
    "|---|---|---|",
    `| Sessions with at least one chain of ${THRESHOLD.chainLength}+ programmable calls (without instructions or \`ask_user\`) | ${int(s.longSessions)} out of ${int(s.sessions)} (${pct(longShare)}) | over ${pct(THRESHOLD.sessionsShare)} |`,
    `| Share of intermediate bytes per session (median) | ${pct(s.medianIntermediateShare)} | over ${pct(THRESHOLD.intermediateShare)} |`,
    "",
    "## Totals",
    "",
    `- Sessions with calls to AIgentrica: ${int(s.sessions)}; chains: ${int(s.chains)} (${int(s.subagentChains)} in subagents); calls: ${int(s.calls)}.`,
    `- Result bytes: ${kb(s.bytes)} (~${int(Math.round(s.bytes / 4))} tokens); intermediate: ${kb(s.intermediate)} (${pct(s.bytes === 0 ? 0 : s.intermediate / s.bytes)}).`,
    "",
    "## Chain length",
    "",
    "All the calls to AIgentrica in the chain, instructions and `ask_user` included.",
    "",
    "| Calls | Chains |",
    "|---|---|",
    ...BUCKETS.map((b) => `| ${b} | ${int(s.lengths[b] ?? 0)} |`),
    "",
    "## Per tool",
    "",
    "| Tool | Calls | Bytes | Average | Intermediate | Errors |",
    "|---|---|---|---|---|---|",
    ...s.byTool.map((t) => `| \`${t.tool}\` | ${int(t.calls)} | ${kb(t.bytes)} | ${kb(t.calls === 0 ? 0 : t.bytes / t.calls)} | ${kb(t.intermediate)} | ${int(t.errors)} |`),
    "",
    "## Caller",
    "",
    "Claude Code's `caller` field: `direct` is the model's call; another value is a programmatic call of the client.",
    "",
    "| Caller | Calls |",
    "|---|---|",
    ...s.byCaller.map((c) => `| \`${c.caller}\` | ${int(c.calls)} |`),
    "",
  ].join("\n");
}
