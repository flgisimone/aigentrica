// Pure logic of the panel page (F66): no React and no browser, so `node --test` checks it like the server. The types are
// the server's own (type-only imports), so the page reads exactly the format panel.ts writes.
import type { EvalResult } from "../../../mcp/src/eval.ts";
import type { PastQuestion, PastSession, SessionSummary } from "../../../mcp/src/history.ts";
import type { PastQuestion as HistoryQuestion, TaskCall } from "../../../mcp/src/history.ts";
import type { Activity, Answer, AnsweredQuestion, CatalogEntry, Question } from "../../../mcp/src/panel.ts";
import type { Challenge, Decision, DecisionLog, Finding, FindingDetail, FindingState, Phase, PlanPhase, Project, Run, Task, TaskState } from "../../../mcp/src/project.ts";
import type { Freshness, PullResult } from "../../../mcp/src/plan-git.ts";
import type { DesignTarget } from "../../../mcp/src/questions.ts";
import type { SubagentRun, Totals, UsageReport } from "../../../mcp/src/usage.ts";

export type { PastQuestion, PastSession, SessionSummary };
export type { Activity, Answer, AnsweredQuestion, CatalogEntry, Decision, DecisionLog, Challenge, EvalResult, Finding, FindingDetail, FindingState, Phase, PlanPhase, Question, SubagentRun, Task, TaskCall, TaskState, Totals, UsageReport };
export type { HistoryQuestion };
export type { DesignTarget, Freshness, PullResult };

/** The chosen project as the views read it (projectState, F140-06). */
export interface PanelState {
  /** `root` (F128-02): the project's folder, the only folder of the resume links (SEC-127-05). */
  project: Project & { root: string; problems: string[]; contradictions: string[] };
  questions: PanelQuestion[];
  /** F81-01: answered questions; empty since F140-06 (Decisions reads the project's from /api/decisions). */
  answered: AnsweredQuestion[];
  /** The calls to `agent` of every live session, the most recent first, each with its session (F140-06). */
  activity: (Activity & { session?: string })[];
  subagents: SubagentRun[];
  update: string | null;
  noAgent: boolean;
  version: string;
  /** F82: whether the local session history is on, where and for how long (PRIV-HIST-06). */
  history: HistoryState;
  /** F80-02: the last change in plan/ (ms); the Projects views read /api/plan again when it moves. */
  planAt: number;
  /** F141-06: plan/ or GitHub, with the notice of a fallback and the latest Actions run. */
  source: StateSource | null;
  /** F131-06: the last change in design/ (ms); the studio reads /api/design again when it moves. */
  designAt: number;
}

/** A live session of the chosen project (F140-06), newest first, with its calls from the history. */
export interface LiveSession {
  session: string;
  startedAt: string;
  packageVersion: string;
  activity: Activity[];
}

/**
 * F141-06: where the project's state comes from. `repo` and `code` are the registry's repositories, if any; `notice`
 * says why GitHub was not read and plan/ is used; `run` is the latest Actions run of the code repository.
 */
export interface StateSource {
  kind: "plan" | "github";
  repo: string | null;
  code: string | null;
  notice: string | null;
  /** F172: why the findings' issues were not read, so their states are the files'. */
  findingsNotice: string | null;
  run: Run | null;
  readAt: number;
  /** F155-05 (#69): GitHub configured, but this computer has no keychain; `fresh` says how old plan/ is (local git only). */
  noKeychain: boolean;
  fresh: Freshness | null;
}

/** A project of the selector (§1.2), in alphabetical order. */
export interface ProjectEntry {
  id: string;
  name: string;
  missing: boolean;
  questions: number;
  sessions: number;
  /** F150-09: the project's language in the registry (F150-08), null to follow the server's. */
  lang: "it" | "en" | null;
}

/**
 * A question, with its project and session (questions/ files, F140-05); `kind` «design» for the notice,
 * the reviews and the authorisation of the design tool, which the Dev Room's strip does not answer with one click (F153-09);
 * `design` says what the request is about (F169-02): a session older than 2.25.0 does not send it.
 */
export type PanelQuestion = Question & { project: string; session: string; kind?: "ask_user" | "design"; design?: DesignTarget };

/**
 * /api/state of the single panel (F140-06): the selector's projects, the live sessions in folders not registered (§2.6) and
 * the chosen project, whose `project` is null when its folder is missing. The questions are those of the chosen project
 * alone (F168): in the Workspace, of the folders not registered; in «New project», of the folder being prepared.
 */
export interface PanelGlobal {
  version: string;
  /** When the panel's process started. */
  startedAt: string;
  update: string | null;
  /** F147-05: the installed version, when newer than the panel's process: «Restart with vX.Y.Z». */
  restart: string | null;
  history: HistoryState;
  registry: string;
  /** F140-07: the package versions of live sessions whose files this panel cannot read. */
  otherSessions: string[];
  projects: ProjectEntry[];
  /** `root` is null for a project taken out of the registry while its session is on: it cannot be added from here. */
  unregistered: { project: string; name: string; root: string | null; session: string; questions: number; sessions: number }[];
  questions: PanelQuestion[];
  unknown: boolean;
  current: {
    id: string;
    name: string;
    missing: boolean;
    /** Missing because macOS refused the permission for protected folders (S151-08). */
    denied: boolean;
    sessions: LiveSession[];
    subagents: SubagentRun[];
    project: PanelState["project"] | null;
    source: StateSource | null;
    planAt: number;
    designAt: number;
    noAgent: boolean;
  } | null;
}

/** When a session started, from its id («20261227T100000Z-1a2b3c4d»): known also for a folder whose sessions are not read. */
export const sessionStart = (id: string): string => id.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z-.*$/, "$1-$2-$3T$4:$5:$6Z");

/**
 * F168 (R31): who asks, as in Activity: the agent its session called last before the question, since the server does not
 * record it. "" with no call, with the history off or for a folder not registered.
 */
export function asker(question: Pick<PanelQuestion, "session" | "askedAt">, sessions: readonly LiveSession[]): string {
  const calls = sessions.find((s) => s.session === question.session)?.activity.filter((a) => a.time <= question.askedAt) ?? [];
  const last = calls.reduce<Activity | null>((a, b) => (a && a.time > b.time ? a : b), null);
  return last?.codeName ?? "";
}

/** F168 (R63): the questions waiting outside `own`, the project shown or being prepared; "" in the Workspace, so all of them. */
export const waitingElsewhere = (panel: Pick<PanelGlobal, "projects" | "unregistered"> | null, own: string): number =>
  [...(panel?.projects ?? []), ...(panel?.unregistered ?? []).map((u) => ({ id: u.project, questions: u.questions }))].filter((p) => p.id !== own).reduce((n, p) => n + p.questions, 0);

/** The chosen project as the views read it: the calls of all its live sessions together (each with its session). */
export function projectState(g: PanelGlobal): PanelState | null {
  const c = g.current;
  if (!c?.project) return null;
  const activity = c.sessions.flatMap((s) => s.activity.map((a) => ({ ...a, session: s.session }))).sort((a, b) => (a.time < b.time ? 1 : -1));
  return {
    project: c.project,
    questions: g.questions.filter((q) => q.project === c.id),
    answered: [],
    activity,
    subagents: c.subagents,
    update: g.update,
    noAgent: c.noAgent,
    version: g.version,
    history: g.history,
    planAt: c.planAt,
    source: c.source,
    designAt: c.designAt,
  };
}

export interface HistoryState {
  on: boolean;
  path: string;
  days: number;
  sessions: number;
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

export function chain(activity: readonly (Activity & { ended?: boolean })[], questions: readonly Question[] = []): Call[] {
  const ordered = [...activity].reverse();
  const last = ordered[ordered.length - 1];
  return ordered.map((a, i) => {
    const isLast = i === ordered.length - 1;
    let status: AgentStatus;
    if (isLast && questions.length > 0) status = "waiting";
    else if (a.report) status = "reported";
    // F122-08: a call of a session that has ended is not working nor coordinating any more.
    else if (a.ended) status = "silent";
    else if (isLast) status = "working";
    else if (a.director && last && dept(last) === dept(a)) status = "coordinating";
    else status = "silent";
    return { ...a, n: i + 1, status };
  });
}

/** All the calls of one agent, the most recent first. */
export const callsOf = (calls: readonly Call[], id: string) => calls.filter((c) => c.id === id).reverse();

/** An agent of the directory (F77-02): its catalogue entry and, if used in the session, its calls; «never» if not. */
export type DirectoryStatus = AgentStatus | "never";
export interface DirectoryRow {
  agent: CatalogEntry;
  last: Call | undefined;
  count: number;
  status: DirectoryStatus;
}

/** Every catalogue agent, in catalogue order, with the status of its last call: the status comes only from the calls. */
export function directory(catalog: readonly CatalogEntry[], calls: readonly Call[]): DirectoryRow[] {
  const mine = new Map<string, Call[]>();
  for (const c of calls) mine.set(c.id, [...(mine.get(c.id) ?? []), c]);
  return catalog.map((agent) => {
    const list = mine.get(agent.id) ?? [];
    const last = list[list.length - 1];
    return { agent, last, count: list.length, status: last?.status ?? "never" };
  });
}

/** The directory's filters (D2): «active» is working or coordinating, «used» any agent with a call. */
export const DIRECTORY_STATUSES = ["", "used", "active", "waiting", "reported", "silent", "never"] as const;
export const DIRECTORY_SORTS = ["catalog", "name", "recent"] as const;
export interface DirectoryFilter {
  q: string;
  dept: string;
  status: string;
  sort: string;
}

/** The star of a code name: «AISA-02 · ALTAIR» → «ALTAIR». */
export const star = (codeName: string) => codeName.split(" · ").pop()!;

function hasStatus(row: DirectoryRow, status: string): boolean {
  if (status === "used") return row.count > 0;
  if (status === "active") return row.status === "working" || row.status === "coordinating";
  return !status || row.status === status;
}

export function filterDirectory(rows: readonly DirectoryRow[], f: DirectoryFilter): DirectoryRow[] {
  const q = f.q.trim().toLowerCase();
  const shown = rows.filter(
    (r) => (!f.dept || dept(r.agent) === f.dept) && hasStatus(r, f.status) && (!q || `${r.agent.codeName} ${r.agent.role}`.toLowerCase().includes(q)),
  );
  // The sorts are stable: equal keys keep the catalogue order, so never-called agents stay in it at the end of «recent».
  if (f.sort === "name") return shown.sort((a, b) => star(a.agent.codeName).localeCompare(star(b.agent.codeName)));
  if (f.sort === "recent") return shown.sort((a, b) => (b.last?.n ?? 0) - (a.last?.n ?? 0));
  return shown;
}

/**
 * The orchestration graph (F77-05, D5; since F86 a timeline): one row per department of the catalogue, always all five,
 * and one node per turn of an agent (its consecutive calls, «×N»), in order, one column each: an agent called again
 * after another one comes back further right, so every arrow goes forward, from a turn to the next. An arrow is a
 * handoff between consecutive calls, never a dependency. `hideReported` drops the turns of the agents whose last call has
 * a report and joins what remains.
 */
export interface GraphNode {
  id: string;
  col: number;
  row: number;
  last: Call;
  count: number;
}
export interface GraphEdge {
  from: string;
  to: string;
}
export interface Handoff {
  from: Call;
  to: Call;
}

export function graph(calls: readonly Call[], hideReported = false): { columns: number; nodes: GraphNode[]; edges: GraphEdge[]; handoffs: Handoff[] } {
  const latest = new Map<string, Call>();
  for (const c of calls) latest.set(c.id, c);
  const shown = (id: string) => !hideReported || latest.get(id)!.status !== "reported";
  const handoffs = calls
    .slice(1)
    .map((to, i) => ({ from: calls[i]!, to }))
    .filter((h) => h.from.id !== h.to.id && shown(h.from.id) && shown(h.to.id));
  const turns: { last: Call; count: number }[] = [];
  for (const c of calls.filter((c) => shown(c.id))) {
    const turn = turns[turns.length - 1];
    if (turn && turn.last.id === c.id) turns[turns.length - 1] = { last: c, count: turn.count + 1 };
    else turns.push({ last: c, count: 1 });
  }
  const nodes = turns.map(({ last, count }, col) => ({
    id: `${col} ${last.id}`,
    col,
    row: DEPARTMENTS.indexOf(dept(last) as (typeof DEPARTMENTS)[number]),
    last,
    count,
  }));
  const edges = nodes.slice(1).map((to, i) => ({ from: nodes[i]!.id, to: to.id }));
  return { columns: nodes.length, nodes, edges, handoffs };
}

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

/** A phase status counts by its first word: «completata (0.10.0)» is completed (F46-UX-01). */
export const isCompleted = (p: Pick<Phase, "status">) => /^(completata|completed)\b/i.test(p.status);

/** The backlog priority: the code, then the reason («P1 — base of the catalog»). */
export function splitPriority(text: string): [string, string] {
  const match = /^(P[0-3])\s*[—–-]?\s*(.*)$/.exec(text);
  return match ? [match[1]!, match[2]!] : [text, ""];
}

/** F172: the findings of every state reach the page; what asks for attention counts only the open ones. */
export const openFindings = (findings: readonly Finding[]): Finding[] => findings.filter((f) => f.state === "open");

/** Open findings by priority, P0 first, those without a priority last. */
export function countByPriority(findings: readonly Finding[]): Record<string, number> {
  const counts: Record<string, number> = { P0: 0, P1: 0, P2: 0, P3: 0, "": 0 };
  for (const f of openFindings(findings)) counts[f.priority in counts ? f.priority : ""]!++;
  return counts;
}

/** F66-IA-06: a source is a phase («F13») or an audit file («2026-11-15-mcp/sec-release.json»). */
export const isPhaseSource = (source: string) => /^F\d+$/.test(source);

/** F172 (R7): the choices of the status filter, GitHub's states and all of them; the first is where the view opens. */
export const FINDING_FILTERS = ["open", "completed", "not_planned", "duplicate", "all"] as const satisfies readonly (FindingState | "all")[];

export interface FindingFilter {
  q: string;
  dept: string;
  prio: string;
  status: (typeof FINDING_FILTERS)[number];
  /** A phase or the folder of an audit (`sourceOf`), "" for all. */
  source: string;
}

/** What the source filter takes (F172): the phase, or the folder of an audit, not each of its files. */
export const sourceOf = (source: string): string => source.split("/")[0]!;
/** Every source a finding is found under: its own, and the phases that list an audit's finding too (F172, one row). */
export const sourcesOf = (f: Finding): string[] => [...new Set([sourceOf(f.source), ...(f.phases ?? [])])];

/**
 * The inspector key of a finding (F78, D2): «source~id», or for a phase finding without an id, «F13~2» with its
 * position among the phase's findings. `all` is the state's list, which `f` belongs to.
 */
export function findingKey(f: Finding, all: readonly Finding[]): string {
  if (f.id) return `${f.source}~${f.id}`;
  return `${f.source}~${all.filter((x) => x.source === f.source && !x.id).indexOf(f) + 1}`;
}

/** The finding of a key; a bare id (links of 1.12–1.14) still finds the first finding with that id. */
export const findFinding = (all: readonly Finding[], key: string) => all.find((f) => findingKey(f, all) === key) ?? all.find((f) => f.id !== "" && f.id === key);

const matches = (x: Finding, f: Partial<FindingFilter>) => {
  const q = f.q?.trim().toLowerCase();
  return (
    (!f.dept || x.department === f.dept) &&
    (!f.prio || x.priority === f.prio) &&
    (!f.status || f.status === "all" || x.state === f.status) &&
    (!f.source || sourcesOf(x).includes(f.source)) &&
    (!q || `${x.id} ${x.title} ${x.source}`.toLowerCase().includes(q))
  );
};

export function filterFindings(findings: readonly Finding[], f: Partial<FindingFilter>): Finding[] {
  return findings.filter((x) => matches(x, f));
}

/**
 * How many findings each option of one filter would show with the other filters as they are (D1); «""» is «All».
 * `key` is the filter whose options are counted.
 */
export function optionCounts(findings: readonly Finding[], f: FindingFilter, key: "dept" | "prio" | "status", options: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const o of ["", ...options]) counts[o] = findings.filter((x) => matches(x, { ...f, [key]: o })).length;
  return counts;
}

/**
 * The sources of the filter with their counts (F172): only those that would show something with the other filters as they
 * are, and the chosen one. Phases first, then audits, the most recent on top.
 */
export function sourceCounts(findings: readonly Finding[], f: FindingFilter): Record<string, number> {
  const shown = filterFindings(findings, { ...f, source: "" });
  const counts = new Map<string, number>(f.source ? [[f.source, 0]] : []);
  for (const source of shown.flatMap(sourcesOf)) counts.set(source, (counts.get(source) ?? 0) + 1);
  const newest = (a: string, b: string) => Number(isPhaseSource(b)) - Number(isPhaseSource(a)) || b.localeCompare(a, "en", { numeric: true });
  return { "": shown.length, ...Object.fromEntries([...counts].sort(([a], [b]) => newest(a, b))) };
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

/**
 * Oldest first. With the same time (#88) the order is that of the calls, each followed by what belongs to it in the order
 * of `rank`: so a report stays before the call that came next. `call.n` is the call's place in the session, from 1.
 */
const inOrder = <K extends string>(rank: Record<K, number>) => (a: { kind: K; time: string; call?: Call | undefined }, b: typeof a) =>
  a.time === b.time ? (a.call?.n ?? 0) - (b.call?.n ?? 0) || rank[a.kind] - rank[b.kind] : a.time < b.time ? -1 : 1;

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
export function events(state: { activity: PanelState["activity"]; questions: readonly Question[] }): PanelEvent[] {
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
  // Report after its call, question after both; then the reverse for «most recent first».
  return list.sort(inOrder<EventKind>({ call: 0, report: 1, question: 2 })).reverse();
}

/** Input (with cache), output and their sum over a period. */
export interface Period {
  input: number;
  output: number;
  total: number;
}

/** The change from `before` to `now` as a fraction (+0.12 is +12%); null when the earlier period has nothing. */
export const change = (now: number, before: number) => (before > 0 ? (now - before) / before : null);

/**
 * F78-05 (D5): the last 7 days (today included) against the 7 before, and the 14 days one by one for the chart, the
 * days without usage as zero. Only measured tokens: no money.
 */
export function weeks(byDay: UsageReport["byDay"], now = new Date()): { current: Period; previous: Period; days: { key: string; total: number; current: boolean }[] } {
  const rows = new Map(byDay.map((r) => [r.key, r.totals]));
  const empty = (): Period => ({ input: 0, output: 0, total: 0 });
  const current = empty();
  const previous = empty();
  const days = Array.from({ length: 14 }, (_, i) => {
    const key = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13 + i));
    const totals = rows.get(key);
    const period = i >= 7 ? current : previous;
    if (totals) {
      period.input += totals.totalInput;
      period.output += totals.output;
      period.total += spent(totals);
    }
    return { key, total: totals ? spent(totals) : 0, current: i >= 7 };
  });
  return { current, previous, days };
}

/** The inspector key of a measurement (F78-06): date, case and agent identify a saved result. */
export const evalKey = (r: Pick<EvalResult, "date" | "case" | "agent">) => `${r.date}~${r.case}~${r.agent}`;

/** Defects found over the expected ones (criteria C1–C7 for the orchestration case), as a fraction; null with none expected. */
export const evalShare = (r: Pick<EvalResult, "found" | "missed">) => {
  const expected = r.found.length + r.missed.length;
  return expected > 0 ? r.found.length / expected : null;
};

/** The measurements of one case and agent, oldest first, with the last and the one before it (F78-06, D6). */
export interface EvalSeries {
  key: string;
  runs: EvalResult[];
  last: EvalResult;
  previous: EvalResult | undefined;
}

/** F133: the arm of a measurement; those of servers before F133 have none and are «with». */
export const isWithout = (r: Partial<Pick<EvalResult, "arm">>) => r.arm === "without";

/** The series of the saved measurements, the most recently measured first; the «without» runs are a series of their own. */
export function evalSeries(results: readonly EvalResult[]): EvalSeries[] {
  const groups = new Map<string, EvalResult[]>();
  for (const r of [...results].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = `${r.case}~${r.agent}${isWithout(r) ? "~without" : ""}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()]
    .map(([key, runs]) => ({ key, runs, last: runs[runs.length - 1]!, previous: runs[runs.length - 2] }))
    .sort((a, b) => b.last.date.localeCompare(a.last.date));
}

/** F133: the runs of one arm in a comparison, as min–max ranges; tokens only from the runs that declare them. */
export interface ArmRange {
  runs: number;
  found: [number, number];
  false: [number, number];
  tokens: [number, number] | null;
  medianTokens: number | null;
}

export type Outcome = "won" | "tied" | "lost" | "insufficient" | "incomplete";

/** F133: one case, agent, model and effort measured with and without AIgentrica; F148 (#49): same version and language. */
export interface Comparison {
  key: string;
  subject: Pick<EvalResult, "case" | "agent" | "model" | "effort" | "version" | "lang">;
  with: ArmRange | null;
  without: ArmRange | null;
  outcome: Outcome;
  /** «with» median tokens over «without» median tokens, minus one; null without tokens in both arms. */
  extraTokens: number | null;
  /** The most recent run of the comparison, for the inspector. */
  last: EvalResult;
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};
const span = (values: number[]): [number, number] => [Math.min(...values), Math.max(...values)];

function armRange(runs: readonly EvalResult[]): ArmRange | null {
  if (runs.length === 0) return null;
  const tokens = runs.flatMap((r) => (r.tokens === null ? [] : [r.tokens]));
  return {
    runs: runs.length,
    found: span(runs.map((r) => r.found.length)),
    false: span(runs.map((r) => r.false)),
    tokens: tokens.length ? span(tokens) : null,
    medianTokens: tokens.length ? median(tokens) : null,
  };
}

/** The runs per arm an outcome needs (examples/README.md). */
export const MIN_RUNS = 2;

/** A run beats another if it finds more defects or, with as many, has fewer false findings. */
const beats = (a: EvalResult, b: EvalResult) => a.found.length > b.found.length || (a.found.length === b.found.length && a.false < b.false);

/**
 * F133 (decision of 2026-12-18): won if every run with AIgentrica beats every run without, lost if the contrary, tied
 * otherwise; incomplete with one arm only. With few runs many cases are tied: the rule is cautious on purpose.
 * F148 (#50): insufficient with fewer than MIN_RUNS runs in an arm, as examples/README.md asks.
 */
function outcomeOf(withRuns: readonly EvalResult[], withoutRuns: readonly EvalResult[]): Outcome {
  if (withRuns.length === 0 || withoutRuns.length === 0) return "incomplete";
  if (withRuns.length < MIN_RUNS || withoutRuns.length < MIN_RUNS) return "insufficient";
  const all = (p: (a: EvalResult, b: EvalResult) => boolean) => withRuns.every((w) => withoutRuns.every((o) => p(w, o)));
  return all(beats) ? "won" : all((w, o) => beats(o, w)) ? "lost" : "tied";
}

/**
 * F133-R6: the measurements grouped by case, agent, model and effort (F148, #49: and package version and language, a
 * result without language in a group of its own), only where there is a run without AIgentrica
 * (the others are in «Measurements»); the orchestration case has no «without» arm. Outcomes counted, never averaged;
 * the extra tokens as the range across the comparisons that have tokens in both arms.
 */
export function armComparisons(results: readonly EvalResult[]) {
  const groups = new Map<string, EvalResult[]>();
  for (const r of results) {
    if (isOrchestration(r)) continue;
    const key = [r.case, r.agent, r.model ?? "", r.effort ?? "", r.version, r.lang ?? ""].join("~");
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const rows: Comparison[] = [...groups.entries()]
    .filter(([, runs]) => runs.some(isWithout))
    .map(([key, runs]) => {
      const withRuns = runs.filter((r) => !isWithout(r));
      const withoutRuns = runs.filter(isWithout);
      const a = armRange(withRuns);
      const b = armRange(withoutRuns);
      const last = runs.reduce((x, y) => (y.date > x.date ? y : x));
      const extraTokens = a?.medianTokens != null && b?.medianTokens ? a.medianTokens / b.medianTokens - 1 : null;
      return { key, subject: { case: last.case, agent: last.agent, model: last.model, effort: last.effort, version: last.version, lang: last.lang ?? null }, with: a, without: b, outcome: outcomeOf(withRuns, withoutRuns), extraTokens, last };
    })
    .sort((x, y) => y.last.date.localeCompare(x.last.date));
  const count = (o: Outcome) => rows.filter((r) => r.outcome === o).length;
  const extras = rows.flatMap((r) => (r.extraTokens === null ? [] : [r.extraTokens]));
  return { rows, won: count("won"), tied: count("tied"), lost: count("lost"), extraTokens: extras.length ? span(extras) : null, tokenCases: extras.length };
}

// Projects (F80): roadmap, backlog and Kanban from /api/plan, read-only.

/** The states of a backlog task in Kanban order (TASK_STATES of project.ts). */
export const TASK_STATES = ["todo", "inProgress", "blocked", "inReview", "done", "cancelled"] as const satisfies readonly TaskState[];

/**
 * GOV-03 (F96-05): «ready» or «blocked» for a task «to do» in a backlog with the «Dipende da» column, else null; the
 * same rule as `readiness` of project.ts, which the page cannot import (only types come from the server).
 */
export const readiness = (task: Pick<Task, "state" | "dependsOn" | "blockedBy">) =>
  task.state !== "todo" || task.dependsOn === null ? null : task.blockedBy.length === 0 ? "ready" : "blocked";

/** A backlog task with the phase it belongs to. */
export interface PlanTask extends Task {
  phase: string;
  /** For React lists: an id written twice in a plan (check reports it) left a stale row behind when a filter changed (F167-03). */
  key: string;
  /** F171: only in the file, in a phase with other tasks on GitHub: it gets the «Only in the file» badge. */
  marked: boolean;
}

/** F171: some tasks of the phase are issues and some only rows, so each row says it; a phase all in the file says it once. */
export const isMixed = (tasks: readonly Pick<Task, "onlyInFile">[]) => tasks.some((x) => x.onlyInFile) && !tasks.every((x) => x.onlyInFile);
export const isAllInFile = (tasks: readonly Pick<Task, "onlyInFile">[]) => tasks.length > 0 && tasks.every((x) => x.onlyInFile);

/** Every task of every phase, in plan order. */
export const planTasks = (plan: readonly PlanPhase[]): PlanTask[] =>
  plan.flatMap((p) => {
    const tasks = p.detail?.tasks ?? [];
    const mixed = isMixed(tasks);
    return tasks.map((task, i) => ({ ...task, phase: p.id, key: `${p.id}~${task.id}~${i}`, marked: mixed && task.onlyInFile === true }));
  });

/** Done tasks over the tasks that count: cancelled ones are left out of both. */
export function progress(tasks: readonly Pick<Task, "state">[]): { done: number; total: number } {
  const counted = tasks.filter((x) => x.state !== "cancelled");
  return { done: counted.filter((x) => x.state === "done").length, total: counted.length };
}

export interface TaskFilter {
  q: string;
  phase: string;
  state: string;
  dept: string;
  prio: string;
}

/** «Open» among the states of the Backlog (R5): neither done nor cancelled. */
export const OPEN_TASKS = "open";
const isOpenTask = (x: Pick<Task, "state">) => x.state !== "done" && x.state !== "cancelled";

const taskMatches = (x: PlanTask, f: Partial<TaskFilter>) => {
  const q = f.q?.trim().toLowerCase();
  return (
    (!f.phase || x.phase === f.phase) &&
    (!f.state || (f.state === OPEN_TASKS ? isOpenTask(x) : x.state === f.state)) &&
    (!f.dept || x.departments.includes(f.dept)) &&
    (!f.prio || splitPriority(x.priority)[0] === f.prio) &&
    (!q || `${x.id} ${x.task} ${x.agents.join(" ")}`.toLowerCase().includes(q))
  );
};

export const filterTasks = (tasks: readonly PlanTask[], f: Partial<TaskFilter>): PlanTask[] => tasks.filter((x) => taskMatches(x, f));

/** How many tasks each option of one filter would show with the others as they are; "" is «All» (Backlog, Kanban). */
export const taskCounts = (tasks: readonly PlanTask[], f: Partial<TaskFilter>, key: keyof TaskFilter, options: readonly string[]): Record<string, number> =>
  Object.fromEntries(["", ...options].map((o) => [o, filterTasks(tasks, { ...f, [key]: o }).length]));

/** Kanban columns: every state, in order, with its tasks (empty columns stay, so the board keeps its shape). */
export const byState = (tasks: readonly PlanTask[]) => TASK_STATES.map((state) => ({ state, items: tasks.filter((x) => x.state === state) }));

export const KANBAN_GROUPS = ["", "phase", "dept"] as const;

/**
 * Swimlanes of the Kanban (F80-06): by phase in plan order, or by department in catalogue order with the tasks without
 * one last («»); a task with two departments is in both lanes.
 */
export function lanes(tasks: readonly PlanTask[], by: (typeof KANBAN_GROUPS)[number]): { key: string; items: PlanTask[] }[] {
  if (by === "") return [{ key: "", items: [...tasks] }];
  if (by === "phase") return [...new Set(tasks.map((x) => x.phase))].map((key) => ({ key, items: tasks.filter((x) => x.phase === key) }));
  return [...DEPARTMENTS, ""]
    .map((key) => ({ key, items: tasks.filter((x) => (key === "" ? x.departments.length === 0 : x.departments.includes(key))) }))
    .filter((lane) => lane.items.length > 0);
}

/** The open findings a task cites by id in its text («… SEC-PW-03 …»). */
export const citedFindings = (task: Pick<Task, "task">, findings: readonly Finding[]): Finding[] =>
  openFindings(findings).filter((f) => f.id !== "" && new RegExp(`(^|[^\\w-])${f.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\w-])`).test(task.task));

export const PHASE_GROUPS = ["open", "next", "completed"] as const;

/** Roadmap sections (F80-04): the phase in progress and those written «in corso», the completed ones, the rest. */
export function phaseGroup(p: Pick<Phase, "id" | "status">, openId: string | undefined): (typeof PHASE_GROUPS)[number] {
  if (isCompleted(p)) return "completed";
  return p.id === openId || isInProgress(p) ? "open" : "next";
}

/** A phase written «in corso» / «in progress», as the server reads it (F87-01). */
export const isInProgress = (p: Pick<Phase, "status">) => /^(in corso|in progress)\b/i.test(p.status.trim());

/** The numbers of the phase navigation: a phase, or the dots in place of the phases from `from` to `to`. */
export type PhaseStep = { id: string } | { from: string; to: string };

/**
 * Plan's navigation (F167-04, R8, R9): the first `head` phases, the last `tail` and the one shown, in plan order, with
 * the dots where at least two are missing; a single missing phase is shown, since the dots would take its place. Up to
 * ten phases are all there.
 */
export function phaseSteps(ids: readonly string[], shown: string | undefined, head = 6, tail = 3): PhaseStep[] {
  const kept = ids.map((id, i) => ids.length <= 10 || i < head || i >= ids.length - tail || id === shown);
  const steps: PhaseStep[] = [];
  for (let i = 0; i < ids.length; i++) {
    const end = kept.indexOf(true, i);
    if (end - i < 2) steps.push({ id: ids[i]! });
    else {
      steps.push({ from: ids[i]!, to: ids[end - 1]! });
      i = end - 1;
    }
  }
  return steps;
}

/**
 * The phases of the selector (R10): without a text the one in progress, then the most recent first. «80» and «F80» put
 * F80 first, then the phases with the text in the id or in the content.
 */
export function searchPhases<P extends Pick<Phase, "id" | "summary">>(phases: readonly P[], q: string, openId: string | undefined): P[] {
  const text = fold(q.trim());
  const first = text ? (p: P) => fold(p.id) === text || fold(p.id) === `f${text}` : (p: P) => p.id === openId;
  const rest = [...phases].reverse().filter((p) => found(`${p.id} ${p.summary}`, q));
  return [...rest.filter(first), ...rest.filter((p) => !first(p))];
}

// Cowork (F81): the session as a conversation and the decision log, read-only.

/** A question with its answer when there is one: the current session's (open or answered) or a past session's. */
export type ConvQuestion = Question & { answer?: Answer; answeredAt?: string };

/** One message: the task of a call, its report, a question of ask_user, the user's answer. */
export type MessageKind = "task" | "report" | "question" | "answer";
export interface Message {
  kind: MessageKind;
  time: string;
  key: string;
  /** task and report: their call; question and answer: the call that came last before the question, if any. */
  call?: Call | undefined;
  question?: ConvQuestion;
}

/** A conversation from the calls and the questions; `dept` or `agent` keep the messages of a channel or of one agent. */
export interface ConversationFilter {
  dept?: string;
  agent?: string;
}

/**
 * The messages oldest first, as a conversation reads (F81-03): new ones arrive at the bottom, so nothing moves under the
 * reader. A question and its answer belong to the agent of the last call before the question, as in `events`: the server
 * does not record who asked.
 */
export function conversation(src: { activity: readonly Activity[]; questions: readonly ConvQuestion[] }, f: ConversationFilter = {}): Message[] {
  const calls = chain(src.activity);
  const list: Message[] = [];
  for (const c of calls) {
    list.push({ kind: "task", time: c.time, key: `task ${callKey(c)}`, call: c });
    if (c.report) list.push({ kind: "report", time: c.reportedAt ?? c.time, key: `report ${callKey(c)}`, call: c });
  }
  for (const q of src.questions) {
    const before = calls.filter((c) => c.time <= q.askedAt).pop();
    list.push({ kind: "question", time: q.askedAt, key: `question ${q.id}`, question: q, call: before });
    if (q.answer) list.push({ kind: "answer", time: q.answeredAt ?? q.askedAt, key: `answer ${q.id}`, question: q, call: before });
  }
  return list
    .filter((m) => (!f.dept || (m.call && dept(m.call) === f.dept)) && (!f.agent || m.call?.id === f.agent))
    .sort(inOrder<MessageKind>({ task: 0, report: 1, question: 2, answer: 3 }));
}

/** Text for search (F86-03): lower case, accents dropped, so «perche» finds «perché». */
export const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Does the folded haystack contain the query? An empty query matches everything. */
export const found = (haystack: string, q: string) => !q.trim() || fold(haystack).includes(fold(q.trim()));

/**
 * The text split around the matches of the query, for <mark> (F86-03, A11Y-03): accents and case are ignored, the
 * pieces keep the original text.
 */
export function matchParts(text: string, q: string): { text: string; hit: boolean }[] {
  const needle = fold(q.trim());
  if (!needle) return [{ text, hit: false }];
  // Each folded character remembers the original character it comes from.
  let folded = "";
  const from: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const f = fold(text[i]!);
    folded += f;
    for (let k = 0; k < f.length; k++) from.push(i);
  }
  const parts: { text: string; hit: boolean }[] = [];
  let at = 0;
  for (let i = folded.indexOf(needle); i !== -1; i = folded.indexOf(needle, i + needle.length)) {
    const start = from[i]!;
    const end = from[i + needle.length - 1]! + 1;
    if (start > at) parts.push({ text: text.slice(at, start), hit: false });
    parts.push({ text: text.slice(start, end), hit: true });
    at = end;
  }
  if (at < text.length) parts.push({ text: text.slice(at), hit: false });
  return parts;
}

/** The body of a message: the task, the report, the question or the answer with its note. */
export function messageText(m: Message): string {
  const q = m.question;
  if (m.kind === "task") return m.call!.task;
  if (m.kind === "report") return m.call!.report ?? "";
  if (m.kind === "question") return q!.question;
  return [q!.answer!.choices.join("; "), q!.answer!.note].filter(Boolean).join(" — ");
}

/** The messages matching the search (F86-03, UX-06): body, code name, role, id and department of the agent. */
export const searchMessages = (messages: readonly Message[], q: string) =>
  messages.filter((m) => found(`${messageText(m)} ${m.call ? `${m.call.codeName} ${m.call.role} ${m.call.id} ${dept(m.call)}` : ""}`, q));

/** The current session as a conversation source: open and answered questions together. */
export const sessionSource = (state: Pick<PanelState, "activity" | "questions" | "answered">) => ({ activity: state.activity, questions: [...state.answered, ...state.questions] });

/** The department channels (F81-04): one per department used in the session, in catalogue order. */
export const usedDepartments = (activity: readonly Activity[]) => DEPARTMENTS.filter((d) => activity.some((a) => dept(a) === d));

/** New messages since the channel was last seen (an ISO time, "" for never). */
export const unreadCount = (messages: readonly Message[], seenAt: string) => messages.filter((m) => m.time > seenAt).length;

/** A row of the decision log (F81-06): from the README, a proposal of the open phase, or an answer given in session. */
export type DecisionState = "proposed" | "accepted" | "superseded" | "other" | "answered";
export const DECISION_STATES = ["proposed", "accepted", "superseded", "answered", "other"] as const satisfies readonly DecisionState[];
export interface DecisionRow {
  key: string;
  topic: string;
  decision: string;
  reason: string;
  status: string;
  state: DecisionState;
  /** The key of the row that replaces this one, when the table names an existing topic. */
  replacedBy: string | null;
  /** The phase of a proposal, the time of an answer. */
  phase?: string;
  time?: string;
}

/** Proposals first (they wait for the user), then the README in its order, then the session answers, the latest first. */
export function decisionRows(log: DecisionLog, answered: readonly AnsweredQuestion[]): DecisionRow[] {
  // Keys by position (a topic can repeat and has spaces); a replacement leads to the first row with that topic.
  const keyOf = new Map<string, string>();
  log.decisions.forEach((d, i) => keyOf.has(d.topic) || keyOf.set(d.topic, `d${i}`));
  const proposals: DecisionRow[] = (log.proposals?.items ?? []).map((item, i) => ({
    key: `p${i}`,
    topic: item,
    decision: "",
    reason: "",
    status: "",
    state: "proposed",
    replacedBy: null,
    phase: log.proposals!.phase,
  }));
  const plan: DecisionRow[] = log.decisions.map((d, i) => ({
    key: `d${i}`,
    topic: d.topic,
    decision: d.decision,
    reason: d.reason,
    status: d.status,
    state: d.state,
    replacedBy: (d.supersededBy && keyOf.get(d.supersededBy)) ?? null,
  }));
  const session: DecisionRow[] = answered.map((q) => ({
    key: `a${q.id}`,
    topic: q.header,
    decision: [q.answer.choices.join("; "), q.answer.note].filter(Boolean).join(" — "),
    reason: q.question,
    status: "",
    state: "answered",
    replacedBy: null,
    time: q.answeredAt,
  }));
  return [...proposals, ...plan, ...session];
}

export function filterDecisions(rows: readonly DecisionRow[], f: { q?: string; state?: string }): DecisionRow[] {
  const q = f.q?.trim().toLowerCase();
  return rows.filter((r) => (!f.state || r.state === f.state) && (!q || `${r.topic} ${r.decision} ${r.reason} ${r.status}`.toLowerCase().includes(q)));
}

/** A summary or a title as plain text, on one line: the files write them with links and code. */
export const plain = (text: string) => text.replace(/[`*]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
