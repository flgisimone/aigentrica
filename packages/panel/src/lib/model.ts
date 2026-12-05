// Pure logic of the panel page (F66): no React and no browser, so `node --test` checks it like the server. The types are
// the server's own (type-only imports), so the page reads exactly the format panel.ts writes.
import type { EvalResult } from "../../../mcp/src/eval.ts";
import type { Activity, Question } from "../../../mcp/src/panel.ts";
import type { Finding, Phase, Project } from "../../../mcp/src/project.ts";
import type { SendResult } from "../../../mcp/src/ratings.ts";
import type { ShareResult } from "../../../mcp/src/share.ts";
import type { SubagentRun, Totals, UsageReport } from "../../../mcp/src/usage.ts";

export type { Activity, EvalResult, Finding, Phase, Question, SendResult, ShareResult, SubagentRun, Totals, UsageReport };

/** GET /api/state, as panel.ts writes it. */
export interface PanelState {
  project: Project & { problems: string[]; contradictions: string[] };
  questions: Question[];
  /** The calls to `agent`, the most recent first. */
  activity: Activity[];
  subagents: SubagentRun[];
  /** null with --no-ratings. */
  rating: { notice: string; maxComment: number; rated: string[] } | null;
  update: string | null;
  noAgent: boolean;
  version: string;
}

export const DEPARTMENTS = ["AIBPD", "AICA", "AIPCA", "AISA", "AIWDA"] as const;
export const PRIORITIES = ["P0", "P1", "P2", "P3"] as const;
/** The server keeps the last 100 calls (MAX_ACTIVITY in panel.ts). */
export const MAX_CALLS = 100;

/** The department acronym from the agent id («AISA-02» → «AISA»). */
export const dept = (agent: { id: string }) => agent.id.split("-")[0]!;

/** Stable key of a call: an agent can be called several times. */
export const callKey = (a: Activity) => `${a.id} ${a.time}`;

/** A call in session order (oldest first), with its position. */
export interface Call extends Activity {
  n: number;
  status: AgentStatus;
}

/**
 * F66-UX-01: one explicit status per call. «working»: the last call, without a report; «waiting»: the last call while a
 * question is open; «coordinating»: a director whose department is still working; «reported» and «silent» (no report).
 */
export type AgentStatus = "working" | "waiting" | "coordinating" | "reported" | "silent";

export function chain(activity: readonly Activity[], questions: readonly Question[] = []): Call[] {
  const ordered = [...activity].reverse();
  const last = ordered[ordered.length - 1];
  return ordered.map((a, i) => {
    const isLast = i === ordered.length - 1;
    let status: AgentStatus;
    if (isLast && questions.length > 0) status = "waiting";
    else if (a.report) status = "reported";
    else if (isLast) status = "working";
    else if (a.director && last && dept(last) === dept(a)) status = "coordinating";
    else status = "silent";
    return { ...a, n: i + 1, status };
  });
}

/** One agent with all its calls, the last one first in `calls`. */
export interface AgentRow {
  id: string;
  last: Call;
  calls: Call[];
}

/** One group per department, in the order it entered; inside, one row per agent in the order of its first call. */
export function byDepartment(calls: readonly Call[]): { dept: string; name: string; agents: AgentRow[] }[] {
  const groups = new Map<string, { dept: string; name: string; agents: Map<string, Call[]> }>();
  for (const c of calls) {
    const group = groups.get(dept(c)) ?? { dept: dept(c), name: c.department, agents: new Map() };
    groups.set(dept(c), group);
    group.agents.set(c.id, [...(group.agents.get(c.id) ?? []), c]);
  }
  return [...groups.values()].map((g) => ({
    dept: g.dept,
    name: g.name,
    agents: [...g.agents.entries()].map(([id, list]) => ({ id, last: list[list.length - 1]!, calls: [...list].reverse() })),
  }));
}

/** All the calls of one agent, the most recent first. */
export const callsOf = (calls: readonly Call[], id: string) => calls.filter((c) => c.id === id).reverse();

/** Map (F52-03): lanes in order of entry, and for each step whether its department comes back. */
export function lanes(calls: readonly Call[]): { lanes: string[]; back: boolean[] } {
  const order = [...new Set(calls.map(dept))];
  const back = calls.map((c, i) => i > 0 && dept(calls[i - 1]!) !== dept(c) && calls.slice(0, i).some((b) => dept(b) === dept(c)));
  return { lanes: order, back };
}

/**
 * F66-UX-03: the agents to rate are the used ones not yet rated, with a report or no longer the active one; one entry per
 * agent, its last call. Nothing with ratings off.
 */
export function toRate(state: Pick<PanelState, "activity" | "rating" | "questions">): Call[] {
  if (!state.rating) return [];
  const calls = chain(state.activity, state.questions);
  const latest = new Map<string, Call>();
  for (const c of calls) latest.set(c.id, c);
  const active = calls[calls.length - 1];
  return [...latest.values()].filter((c) => !state.rating!.rated.includes(c.id) && (c.report || c !== active));
}

export const isRated = (state: Pick<PanelState, "rating">, id: string) => Boolean(state.rating?.rated.includes(id));

/** Notices (F46-02): new version, plan/ without agents, plan to create, code folder, format errors, contradictions. */
export type AlertKind = "update" | "agent" | "notice" | "code" | "error" | "contradiction";
export interface Alert {
  kind: AlertKind;
  text?: string;
  items?: string[];
}

export function alerts({ project, update, noAgent }: Pick<PanelState, "project" | "update" | "noAgent">): Alert[] {
  const list: (Alert | false | null)[] = [
    update ? { kind: "update", text: update } : null,
    noAgent && { kind: "agent" },
    project.notice ? { kind: "notice", text: project.notice } : null,
    project.codeNotice ? { kind: "code", text: project.codeNotice } : null,
    project.problems.length > 0 && { kind: "error", items: project.problems },
    project.contradictions.length > 0 && { kind: "contradiction", items: project.contradictions },
  ];
  return list.filter((a): a is Alert => Boolean(a));
}

/** F66-IA-08: what asks for attention: open questions, agents to rate, notices. */
export function attention(state: PanelState): { questions: number; ratings: number; alerts: number; total: number } {
  const questions = state.questions.length;
  const ratings = toRate(state).length;
  const count = alerts(state).length;
  return { questions, ratings, alerts: count, total: questions + ratings + count };
}

/** A phase status counts by its first word: «completata (0.10.0)» is completed (F46-UX-01). */
export const isCompleted = (p: Pick<Phase, "status">) => /^(completata|completed)\b/i.test(p.status);

/** The backlog priority: the code, then the reason («P1 — base of the catalog»). */
export function splitPriority(text: string): [string, string] {
  const match = /^(P[0-3])\s*[—–-]?\s*(.*)$/.exec(text);
  return match ? [match[1]!, match[2]!] : [text, ""];
}

/** Open findings by priority, P0 first, those without a priority last. */
export function countByPriority(findings: readonly Finding[]): Record<string, number> {
  const counts: Record<string, number> = { P0: 0, P1: 0, P2: 0, P3: 0, "": 0 };
  for (const f of findings) counts[f.priority in counts ? f.priority : ""]!++;
  return counts;
}

/** F66-IA-06: a source is a phase («F13») or an audit file («2026-11-15-mcp/sec-release.json»). */
export const isPhaseSource = (source: string) => /^F\d+$/.test(source);

export interface FindingFilter {
  dept: string;
  prio: string;
  source: string;
}

export function filterFindings(findings: readonly Finding[], f: FindingFilter): Finding[] {
  return findings.filter((x) => (!f.dept || x.department === f.dept) && (!f.prio || x.priority === f.prio) && (!f.source || x.source === f.source));
}

/** Groups by priority (P0…P3, then none); inside, phase findings first, then audits. */
export function groupFindings(findings: readonly Finding[]): { priority: string; items: Finding[] }[] {
  return [...PRIORITIES, ""]
    .map((priority) => ({
      priority,
      items: findings.filter((f) => f.priority === priority).sort((a, b) => Number(isPhaseSource(b.source)) - Number(isPhaseSource(a.source))),
    }))
    .filter((g) => g.items.length > 0);
}

/** Text of Markdown files: `code` stays apart, links and bold become plain text. */
export function inlineParts(text: string): { code: boolean; text: string }[] {
  const plain = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1");
  return plain
    .split("`")
    .map((part, i) => ({ code: i % 2 === 1, text: part }))
    .filter((p) => p.text !== "");
}

/** Tokens spent: input (with cache) plus output. */
export const spent = (t: Pick<Totals, "totalInput" | "output">) => t.totalInput + t.output;

/** The day as the usage report writes it (YYYY-MM-DD, local time). */
export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Tokens of today and of the last 7 days (today included), from the per-day rows. */
export function recentTokens(byDay: UsageReport["byDay"], now = new Date()): { today: number; week: number } {
  const today = dayKey(now);
  const from = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
  let week = 0;
  let day = 0;
  for (const row of byDay) {
    if (row.key >= from && row.key <= today) week += spent(row.totals);
    if (row.key === today) day = spent(row.totals);
  }
  return { today: day, week };
}

/** A full session id (UUID) shortened to its first 8 characters. */
export const shortSession = (key: string) => (/^[0-9a-f-]{36}$/.test(key) ? key.slice(0, 8) : key);

/** «(Recommended)» or «(Consigliata)» at the end of an option label: shown as a badge, not in the label. */
const RECOMMENDED = /\s*\((Recommended|Consigliata)\)\s*$/i;
export function optionLabel(label: string): { text: string; recommended: boolean } {
  return { text: label.replace(RECOMMENDED, ""), recommended: RECOMMENDED.test(label) };
}

/** The orchestration case counts criteria C1–C7, not defects (F62-01). */
export const isOrchestration = (r: Pick<EvalResult, "case">) => r.case === "orchestration-newsletter";

/** The last call of each agent used in the session, the most recent first (F76-05: «Agents of the session»). */
export function latestByAgent(calls: readonly Call[]): Call[] {
  const latest = new Map<string, Call>();
  for (const c of calls) latest.set(c.id, c);
  return [...latest.values()].sort((a, b) => b.n - a.n);
}

/**
 * F76-05: the numbers of Operations, all from the state. Agents are counted once, by their last call: «working» includes
 * the directors who coordinate; «failed» or «blocked» do not exist (decision «Execution controls (F76)»).
 */
export function sessionMetrics(state: Pick<PanelState, "activity" | "questions" | "project">) {
  const agents = latestByAgent(chain(state.activity, state.questions));
  const count = (...statuses: AgentStatus[]) => agents.filter((a) => statuses.includes(a.status)).length;
  const prio = countByPriority(state.project.findings);
  return {
    used: agents.length,
    working: count("working", "coordinating"),
    waiting: count("waiting"),
    silent: count("silent"),
    questions: state.questions.length,
    critical: prio.P0! + prio.P1!,
  };
}

/** One row of the activity stream (F76-06): a call, the report of a call, or an open question. */
export type EventKind = "call" | "report" | "question";
export interface PanelEvent {
  kind: EventKind;
  time: string;
  key: string;
  /** The call (for a question: the agent that was active when it was asked, if any). */
  call?: Call | undefined;
  question?: Question;
}

/**
 * The session's events, the most recent first. A report without `reportedAt` (servers before F76) takes the time of its
 * call. A question is shown with the agent whose call came last before it: the server does not record who asked.
 */
export function events(state: Pick<PanelState, "activity" | "questions">): PanelEvent[] {
  const calls = chain(state.activity, state.questions);
  const list: PanelEvent[] = [];
  for (const c of calls) {
    list.push({ kind: "call", time: c.time, key: `call ${callKey(c)}`, call: c });
    if (c.report) list.push({ kind: "report", time: c.reportedAt ?? c.time, key: `report ${callKey(c)}`, call: c });
  }
  for (const q of state.questions) {
    const before = calls.filter((c) => c.time <= q.askedAt).pop();
    list.push({ kind: "question", time: q.askedAt, key: `question ${q.id}`, question: q, call: before });
  }
  // Same time: report after its call, question after both; then the reverse for «most recent first».
  const rank: Record<EventKind, number> = { call: 0, report: 1, question: 2 };
  return list.sort((a, b) => (a.time === b.time ? rank[b.kind] - rank[a.kind] : a.time < b.time ? 1 : -1));
}
