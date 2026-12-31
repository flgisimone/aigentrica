// The approved writes on GitHub (F142-04): the closed list O1–O13 of aigentrica-state plan/142-scritture-approvate.md
// («Operazioni (F142-01)») and, for the findings, docs/f172-contratto.md §6; prepared and executed by the panel only.
// - The arguments are ids only (T9): the text written on GitHub comes from plan/, audit/ and fixed names, written here,
//   never from the request. Only title, state, priority, department, milestone and a link; never comments, assignees,
//   deletions of issues, renames or another repository.
// - prepare validates and returns the exact lines and calls with a fingerprint; the approval lives in this process's
//   memory only (never a file: a session cannot write one, T2), single use, for APPROVAL_MS.
// - approve consumes it first, then: same project and fingerprint, the registry's state repository still the approved
//   one (T6, F138-S4), github.write present and not expired (its expiry, no dialog), the secret read once with
//   WRITE_READ_MS for macOS's dialog, the second gesture (W8, T1, T3), the visibility read again (private only), then the
//   calls in order, stopping at the first failure. A refusal at GitHub reports X-Accepted-GitHub-Permissions.
// The secret stays in approve's memory for that approval and is never returned, logged or put in an error.
// Since F142-08 also the tokens saved from the page (tokenStatus, tokenSave; plan «Salva token dal pannello»): the
// secret only in the POST's body, saved by credentials.ts saveToken as `token set` does, never sent back. Since F142-09
// the rest of the setup (plan «Collegamento GitHub dal pannello»): link and unlink as `projects github` (linkGitHub),
// remove a token as `token remove`, and doctor's GitHub checks, read only.
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { agentIds } from "./catalog.ts";
import { daysLeft, expiryOf, keychain, ownerName, saveToken, slotFor, slotOf, TOKEN, tokenFor, verifyRegistry, WRITE_READ_MS, type Keychain, type Slot, type Tool } from "./credentials.ts";
import { allowed, API, client, configured, EVIDENCE, findingIssue, HEADERS, isOwn, MAX_CALLS, MAX_FINDING_CALLS, openDependencies, pages, PHASE_ID, PRIORITIES, remember, TASK_ID, title, Unavailable, withRecent, withRecentDependencies } from "./github.ts";
import { titleHasId } from "./findings.ts";
import { OPEN_CHALLENGE, readAuditFinding, readFileLink, readFindings, readGitHubRepo, readState, type FileLink, type Finding } from "./project.ts";
import { isRepo, linkGitHub, ownerOf, readRegistry, tokenExpiry, tokenLink, TOKEN_DAYS, WRITE_TOKEN_DAYS } from "./projects.ts";
import { isClosedTask, missingDependencies, TASK_STATES, taskState, type FindingIssue, type PlanPhase, type Task, type TaskState } from "./state.ts";
import { lang, T } from "./texts/index.ts";

/** How long an approval prepared and not approved stays valid. */
export const APPROVAL_MS = 10 * 60_000;
const MAX_PENDING = 20;
/** The issues opened with one approval (O8); the rest with the next one. */
const MAX_ROWS = 100;
/** The goal written in a milestone (F171, C1): the longest of AIgentrica's 173 phases is 625. */
const MAX_GOAL = 1000;
const MAX_GITHUB_TITLE = 256;
const DEPARTMENTS = ["AIBPD", "AICA", "AIPCA", "AISA", "AIWDA"];
/** The states an open issue carries as `stato:`; done and cancelled are the issue closed (O3, O4). */
const OPEN_STATES = ["todo", "inProgress", "blocked", "inReview"] as const;
const COLOURS = { "prio:P0": "b60205", "prio:P1": "d93f0b", "prio:P2": "fbca04", "prio:P3": "0e8a16", rep: "1d76db", stato: "c5def5" } as const;
/** The colour GitHub gives a label it creates by itself when an issue names it (F147-01, #40). */
const GREY = "ededed";
const colourOf = (name: string) => (name in COLOURS ? COLOURS[name as keyof typeof COLOURS] : COLOURS[name.startsWith("rep:") ? "rep" : "stato"]);
const CONTROL = /[\p{Cc}\p{Cf}]/u;
const TASK = z.string().regex(/^F\d{1,4}-\d{1,4}$/);
const PHASE = z.string().regex(/^F\d{1,4}$/);
const LINK = z.string().max(500).regex(/^https:\/\/github\.com\/[^\s)>\]]+$/);
/** A finding's id, and where it is: a phase, a file of audit/ or, for O13, its folder; only compared with what is read. */
const FINDING = z.string().min(1).max(100);
const SOURCE = z.string().min(1).max(300);

/** The closed list (F142-01): one shape per operation, no other field (T9). */
export const Operation = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("O1"), task: TASK }),
  z.strictObject({ op: z.literal("O2"), task: TASK, state: z.enum(OPEN_STATES) }),
  z.strictObject({ op: z.literal("O3"), task: TASK, evidence: LINK }),
  z.strictObject({ op: z.literal("O4"), task: TASK }),
  z.strictObject({ op: z.literal("O5"), task: TASK }),
  z.strictObject({ op: z.literal("O6") }),
  z.strictObject({ op: z.literal("O7"), phase: PHASE }),
  z.strictObject({ op: z.literal("O8"), phase: PHASE }),
  z.strictObject({ op: z.literal("O9"), phase: PHASE }),
  z.strictObject({ op: z.literal("O10"), source: SOURCE, finding: FINDING }),
  z
    .strictObject({ op: z.literal("O11"), source: SOURCE, finding: FINDING, reason: z.enum(["completed", "not_planned", "duplicate"]), evidence: LINK.optional(), original: FINDING.optional() })
    .refine((o) => (o.evidence !== undefined) === (o.reason === "completed") && (o.original !== undefined) === (o.reason === "duplicate")),
  z.strictObject({ op: z.literal("O12"), source: SOURCE, finding: FINDING }),
  z.strictObject({ op: z.literal("O13"), source: SOURCE }),
]);
export type Operation = z.infer<typeof Operation>;

/**
 * One call on the state repository, relative to repos/<owner>/<repo>/. `ref` names the issue or the milestone a POST
 * creates (O8); `{F1-02}` in a path, `"{F1-02}"` as issue_id and `"{F1}"` as milestone are those created earlier in the
 * same approval. `append` adds a
 * link to the issue's body as it is at the moment of the write (O3).
 */
interface WriteCall {
  method: "POST" | "PATCH" | "DELETE";
  path: string;
  body?: Record<string, unknown>;
  ref?: string;
  append?: string;
}

interface Snapshot {
  labels: string[];
  /** The prio:, rep: and stato: labels still grey (#40): O6 gives them their colour. */
  grey: string[];
  milestones: { number: number; id: string; open: boolean }[];
  /** F171 (C5): the ids blocking each open issue with a milestone; read for O8 only. */
  dependencies: Map<number, string[]>;
  issues: { number: number; dbId: number; title: string; open: boolean; labels: string[]; milestone: number | null }[];
  /** F172: those without a milestone, for the findings. */
  findings: FindingIssue[];
}

interface Pending {
  project: string;
  root: string;
  state: string;
  operation: Operation;
  calls: WriteCall[];
  lines: string[];
  fingerprint: string;
  expiresAt: number;
  /** F166-05 (K6): the write token shown in the approval; any other at the moment of the write and the approval lapses. */
  writer: Writer;
}

/**
 * Which write token, without its secret. ponytail: a token replaced meanwhile is told by its expiry, so one with the same
 * date passes; telling them apart needs the secret, and so a second dialog.
 */
interface Writer {
  owner: string;
  slot: Slot;
  own: boolean;
  expires: string;
}

export interface WriteContext {
  home: string;
  /** undefined on purpose: no keychain. */
  chain?: Keychain | undefined;
  get?: typeof fetch;
  now?: () => number;
  /** The wait before a read after an answer that never came (SETTLE_MS); replaced by the tests. */
  sleep?: (ms: number) => Promise<unknown>;
  /** The registry's project with its folder, or null (panel-api.ts resolveProject). */
  resolve: (id: string) => { id: string; root: string; missing: boolean } | null;
}

/**
 * F171-07: a write whose answer never came may be on GitHub, whose lists show it seconds late: before the next approval
 * on that repository its reads wait. ponytail: GitHub gives no bound; 10 seconds, over the 7.1 measured.
 */
const SETTLE_MS = 10_000;
const unanswered = new Map<string, number>();
async function settled(ctx: WriteContext, root: string, state: string): Promise<void> {
  const left = SETTLE_MS - (Date.now() - (unanswered.get(`${root}\n${state}`) ?? 0));
  if (left > 0) await (ctx.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))))(left);
}

/** What GitHub confirmed of a write, kept for the reads of the next minute (github.ts, `remember`). */
async function confirmed(p: Pending, method: string, path: string, body: Record<string, unknown> | undefined, response: Response): Promise<Json> {
  const made = obj(await response.json().catch(() => null));
  // F172 (contract §6): the issue of a finding just closed or reopened, which the lists show late as well.
  if (method === "PATCH" && body?.state !== undefined && !made.milestone && Number.isInteger(made.number)) remember(p.root, p.state, { kind: "issues", item: made });
  if (method !== "POST") return made;
  const [, blocked] = /^issues\/(\d+)\/dependencies\/blocked_by$/.exec(path) ?? [];
  if (blocked) remember(p.root, p.state, { kind: "dependency", issue: Number(blocked), blocker: Number(body?.issue_id) });
  else if ((path === "issues" || path === "milestones") && Number.isInteger(made.number) && typeof made.title === "string") remember(p.root, p.state, { kind: path, item: made });
  return made;
}

/** The approvals waiting in this process, by their random id. */
const pending = new Map<string, Pending>();

type Refusal = { status: number; text: string };
const refuse = (status: number, text: string): Refusal => ({ status, text });
const isRefusal = (value: unknown): value is Refusal => typeof value === "object" && value !== null && "text" in value && "status" in value;

type Json = Record<string, unknown>;
const obj = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.map(obj) : []);

/** The state repository as the panel writes on it: labels, milestones and issues of allowed authors; a public one is refused before reading them (F170, SEC-170-03). */
async function snapshot(root: string, state: string, secret: string, get: typeof fetch, withDependencies: boolean): Promise<Snapshot> {
  const call = client(secret, get);
  if (obj(await call(state)).private !== true) throw new Unavailable("public");
  const [labels, listed, listedIssues] = await Promise.all([pages(call, `${state}/labels?`), pages(call, `${state}/milestones?state=all`), pages(call, `${state}/issues?state=all`)]);
  const milestones = withRecent(root, state, "milestones", listed);
  const issues = withRecent(root, state, "issues", listedIssues).filter((i) => !("pull_request" in i) && allowed(i));
  return {
    dependencies: withDependencies ? withRecentDependencies(root, state, await openDependencies(call, state), issues) : new Map(),
    labels: labels.map((l) => title(l.name)),
    grey: labels.filter((l) => l.color === GREY && /^(prio|rep|stato):/.test(title(l.name))).map((l) => title(l.name)),
    milestones: milestones.flatMap((m) => {
      const id = PHASE_ID.exec(title(m.title))?.[1];
      return id ? [{ number: Number(m.number), id, open: m.state !== "closed" }] : [];
    }),
    issues: issues.map((i) => ({
      number: Number(i.number),
      dbId: Number(i.id),
      title: title(i.title),
      open: i.state !== "closed",
      labels: list(i.labels).map((l) => title(l.name)),
      milestone: typeof obj(i.milestone).number === "number" ? (obj(i.milestone).number as number) : null,
    })),
    findings: issues.filter((i) => !i.milestone).map(findingIssue),
  };
}

/** The issue whose title starts with `id` and the separator, as the reader and the title of O1 and O10 write it. */
const issueOf = (s: Snapshot, id: string) => s.issues.find((i) => titleHasId(i.title, id));
const milestoneOf = (s: Snapshot, phase: string) => s.milestones.find((m) => m.id === phase);
const stateLabels = (labels: readonly string[]) => labels.filter((l) => l.startsWith("stato:"));
/** The repository's own label for a state, in either language, or the server's word for it. */
const stateLabel = (s: Snapshot, state: TaskState) =>
  s.labels.find((l) => l.startsWith("stato:") && taskState(l.slice(6)) === state) ?? `stato:${TASK_STATES[state][lang === "it" ? 0 : 1]}`;
const clean = (text: string) => !CONTROL.test(text) && text.length <= MAX_GITHUB_TITLE;
const del = (number: number, label: string): WriteCall => ({ method: "DELETE", path: `issues/${number}/labels/${encodeURIComponent(label)}` });

/** The `rep:` values of a backlog row: its agents and the departments none of them belongs to. */
function departmentsOf(task: Task): string[] {
  const covered = new Set(task.agents.map((a) => a.split("-")[0]));
  return [...task.agents, ...task.departments.filter((d) => !covered.has(d))];
}

/** The number of a milestone, or the reference to the one created in the same approval. */
type Milestone = number | `{${string}}`;

/** O1 for one backlog row: the refusal, or the issue with the link to its phase (F171, C2). */
function issueForRow(s: Snapshot, task: Task, milestone: Milestone, body: string | undefined): Refusal | { title: string; labels: string[]; milestone: Milestone; body?: string } {
  const w = T.writes.refused;
  // F142-10: the plan writes a priority with its reason («P1 — base del catalogo», as check accepts it). F147-01 (#46):
  // the label takes the priority the cell starts with, bold or not, before the end or a separator, so the reason may
  // name another («P1 — sopra le P2», «**P1**, sopra le P2»); a cell like «P1 o P2» is still refused.
  const priority = /^\s*([*_]{0,2})(P[0-3])\1\s*(?:$|[—–:(,;]|-\s)/.exec(task.priority)?.[2];
  if (!priority) return refuse(422, w.priority(task.id, task.priority));
  const reps = departmentsOf(task);
  const bad = reps.find((r) => r.includes("-") && !agentIds().has(r));
  if (bad) return refuse(422, w.department(task.id, bad));
  if (isClosedTask(task)) return refuse(422, w.closedRow(task.id));
  const name = `${task.id} — ${task.task}`;
  if (!clean(name)) return refuse(422, w.title(task.id));
  const labels = [`prio:${priority}`, ...reps.map((r) => `rep:${r}`), ...(task.state === "todo" ? [] : [stateLabel(s, task.state)])];
  return { title: name, labels, milestone, ...(body ? { body } : {}) };
}

/** The calls and lines of one operation, with the rows left out of it. */
interface Built {
  calls: WriteCall[];
  lines: string[];
  skipped: string[];
  /** F171: what else the approval shows, all of it already in the calls or information on them. */
  texts?: Texts;
}
interface Texts {
  /** The milestone as it will be, and the description every issue opened gets. */
  milestone?: { title: string; description: string };
  issue?: string;
  /** `left`: the open rows over MAX_ROWS, for the next approval. */
  counts?: { tasks: number; dependencies: number; labels: number; left: number };
  /** O13: the same for the findings. */
  findings?: { findings: number; labels: number; left: number };
  /** On the link to the phase file (C3), and the rows left for the next approval. */
  warnings: string[];
}
type Of<O extends Operation["op"]> = Extract<Operation, { op: O }>;

const one = (calls: WriteCall[], line: string): Built => ({ calls, lines: [line], skipped: [] });

/**
 * F147-01 (#40, the user's choice of 2026-12-21): the labels an issue names that are not on the repository, created
 * with their fixed colour before the issue; otherwise GitHub creates them grey.
 */
function newLabels(s: Snapshot, names: readonly string[]): Built {
  const missing = [...new Set(names)].filter((name) => !s.labels.includes(name));
  if (missing.length === 0) return { calls: [], lines: [], skipped: [] };
  return one(
    missing.map((name) => ({ method: "POST", path: "labels", body: { name, color: colourOf(name) } })),
    T.writes.line.labels(missing.join(", ")),
  );
}

/** The issue's calls and lines after those of the labels it needs. */
const after = (labels: Built, built: Built): Built => ({ ...built, calls: [...labels.calls, ...built.calls], lines: [...labels.lines, ...built.lines] });

/**
 * F171 (SEC-171-03): the goal as GitHub gets it, and as the approval shows it: no control or format characters, no HTML
 * tag or comment that would hide text there, no remote image. Mentions stay (MERAK-01, accepted in F142).
 */
const goalText = (goal: string) => {
  const text = goal.replace(new RegExp(CONTROL, "gu"), "").replace(/<(?=[a-z!/?])/gi, "‹").replaceAll("![", "[").trim();
  return text.length > MAX_GOAL ? `${text.slice(0, MAX_GOAL - 1).trimEnd()}…` : text;
};

type Repos = { state: string; code: string };

/** F171 (C1–C3): the texts that say where a phase is written, for its milestone and its issues, with the notices on the link. */
async function phaseTexts(root: string, phase: PlanPhase, repos: Repos): Promise<{ description: string; issue: string | undefined; warnings: string[] }> {
  const w = T.writes.link;
  const file = phase.file && `plan/${phase.file}`;
  const link = file ? await readFileLink(root, file) : null;
  return {
    description: [goalText(phase.detail?.goal ?? ""), link?.url].filter(Boolean).join("\n\n"),
    issue: link ? w.issue(phase.id, link.url) : undefined,
    warnings: !file ? [] : !link ? [w.none] : linkWarnings(link, file, repos),
  };
}

/** What the approval says of a link: SEC-171-04, `origin` is git's configuration, not the registry's; and a file not pushed. */
function linkWarnings(link: FileLink, file: string, repos: Repos): string[] {
  const w = T.writes.link;
  const linked = [repos.state, repos.code].some((r) => r.toLowerCase() === link.repo.toLowerCase());
  return [...(linked ? [] : [w.elsewhere(link.repo)]), ...(link.published ? [] : [w.unpublished(file)])];
}

function openIssue(s: Snapshot, id: string): Refusal | Snapshot["issues"][number] {
  const found = issueOf(s, id);
  if (!found) return refuse(422, T.writes.refused.notOnGitHub(id));
  return found.open ? found : refuse(422, T.writes.refused.closed(id));
}

/** O1: the issue of a backlog row. */
async function newIssue(root: string, s: Snapshot, { task: id }: Of<"O1">, repos: Repos): Promise<Refusal | Built> {
  const r = T.writes.refused;
  const phase = readState(root).phases.find((p) => p.detail?.tasks.some((t) => t.id === id));
  const task = phase?.detail?.tasks.find((t) => t.id === id);
  if (!phase || !task) return refuse(422, r.notInPlan(id));
  if (issueOf(s, id)) return refuse(422, r.onGitHub(id));
  const own = id.split("-")[0]!;
  const milestone = milestoneOf(s, own);
  if (!milestone) return refuse(422, r.noMilestone(own));
  const { issue, warnings } = await phaseTexts(root, phase, repos);
  const made = issueForRow(s, task, milestone.number, issue);
  if (isRefusal(made)) return made;
  const built = one([{ method: "POST", path: "issues", body: made }], T.writes.line.open(made.title, own, made.labels.join(", ")));
  return { ...after(newLabels(s, made.labels), built), texts: { ...(issue ? { issue } : {}), warnings } };
}

/** O2: the state label of an open issue, in place of the ones it has. */
function changeState(s: Snapshot, { task, state }: Of<"O2">): Refusal | Built {
  const found = openIssue(s, task);
  if (isRefusal(found)) return found;
  const current = stateLabels(found.labels);
  const label = stateLabel(s, state);
  if (current.length === 1 && taskState(current[0]!.slice(6)) === state) return refuse(422, T.writes.refused.sameState(task, label));
  return one([...current.map((l) => del(found.number, l)), { method: "POST", path: `issues/${found.number}/labels`, body: { labels: [label] } }], T.writes.line.state(found.title, current.join(", "), label));
}

/** O3: an issue closed as completed, with the link to its evidence. */
function closeAsDone(s: Snapshot, { task, evidence }: Of<"O3">): Refusal | Built {
  if (!EVIDENCE.test(evidence)) return refuse(422, T.writes.refused.evidence);
  const found = openIssue(s, task);
  if (isRefusal(found)) return found;
  const current = stateLabels(found.labels);
  return one(
    [{ method: "PATCH", path: `issues/${found.number}`, body: { state: "closed", state_reason: "completed" }, append: evidence }, ...current.map((l) => del(found.number, l))],
    T.writes.line.done(found.title, evidence, current.join(", ")),
  );
}

/** O4: an issue closed as not planned. */
function closeAsCancelled(s: Snapshot, { task }: Of<"O4">): Refusal | Built {
  const found = openIssue(s, task);
  if (isRefusal(found)) return found;
  const current = stateLabels(found.labels);
  return one([{ method: "PATCH", path: `issues/${found.number}`, body: { state: "closed", state_reason: "not_planned" } }, ...current.map((l) => del(found.number, l))], T.writes.line.cancelled(found.title, current.join(", ")));
}

/** O5: the phase's milestone on an issue without one. */
function setMilestone(s: Snapshot, { task }: Of<"O5">): Refusal | Built {
  const r = T.writes.refused;
  const found = issueOf(s, task);
  if (!found) return refuse(422, r.notOnGitHub(task));
  if (found.milestone !== null) return refuse(422, r.hasMilestone(task));
  const phase = task.split("-")[0]!;
  const milestone = milestoneOf(s, phase);
  if (!milestone) return refuse(422, r.noMilestone(phase));
  return one([{ method: "PATCH", path: `issues/${found.number}`, body: { milestone: milestone.number } }], T.writes.line.milestone(found.title, phase));
}

/**
 * O6: the labels `doctor` reports missing (F143-03): each priority; the departments and the states if none is there.
 * F147-01 (#40): and the prio:, rep: and stato: labels GitHub created grey, given their fixed colour.
 */
function missingLabels(s: Snapshot): Refusal | Built {
  const missing = [
    ...PRIORITIES.filter((l) => !s.labels.includes(l)),
    ...(s.labels.some((l) => l.startsWith("rep:")) ? [] : DEPARTMENTS.map((d) => `rep:${d}`)),
    ...(s.labels.some((l) => l.startsWith("stato:")) ? [] : OPEN_STATES.map((state) => stateLabel(s, state))),
  ];
  if (missing.length === 0 && s.grey.length === 0) return refuse(422, T.writes.refused.noLabels);
  const created = newLabels(s, missing);
  if (s.grey.length === 0) return created;
  return after(created, one(
    s.grey.map((name) => ({ method: "PATCH", path: `labels/${encodeURIComponent(name)}`, body: { color: colourOf(name) } })),
    T.writes.line.recolour(s.grey.join(", ")),
  ));
}

/** The milestone of a phase, with its goal and the link to its file (F171, C1), for O7 and O8. */
function milestoneFor(phase: PlanPhase, description: string): Refusal | (Built & { texts: Texts }) {
  const name = `${phase.id} — ${phase.summary}`;
  if (!clean(name)) return refuse(422, T.writes.refused.title(phase.id));
  const body = { title: name, ...(description ? { description } : {}) };
  return { ...one([{ method: "POST", path: "milestones", body, ref: phase.id }], T.writes.line.newMilestone(name)), texts: { milestone: { title: name, description }, warnings: [] } };
}

/** O7: the milestone of a phase of the plan. */
async function newMilestone(root: string, s: Snapshot, { phase: id }: Of<"O7">, repos: Repos): Promise<Refusal | Built> {
  const r = T.writes.refused;
  const phase = readState(root).phases.find((p) => p.id === id);
  if (!phase) return refuse(422, r.phaseNotInPlan(id));
  if (milestoneOf(s, id)) return refuse(422, r.milestoneExists(id));
  const { description, warnings } = await phaseTexts(root, phase, repos);
  const made = milestoneFor(phase, description);
  return isRefusal(made) ? made : { ...made, texts: { ...made.texts, warnings } };
}

/** O8, first half: the issues of the rows not on GitHub yet; `fresh` are their ids, `left` the rows past MAX_ROWS. */
function backlogIssues(s: Snapshot, phase: string, rows: readonly Task[], milestone: Milestone, body: string | undefined): Refusal | (Built & { fresh: Set<string>; left: number }) {
  const w = T.writes;
  const calls: WriteCall[] = [];
  const lines: string[] = [];
  const skipped: string[] = [];
  const fresh = new Set<string>();
  let left = 0;
  for (const task of rows) {
    const existing = issueOf(s, task.id);
    if (fresh.has(task.id) || existing) {
      // C5: an issue whose milestone was removed goes back in it, or the panel would keep reading the file.
      if (existing?.open && existing.milestone === null) {
        calls.push({ method: "PATCH", path: `issues/${existing.number}`, body: { milestone } });
        lines.push(w.line.milestone(existing.title, phase));
      } else skipped.push(w.line.present(task.id));
      continue;
    }
    if (!task.id.startsWith(`${phase}-`)) return refuse(422, w.refused.otherPhase(task.id, phase));
    // F142-10 (the user's choice of 2026-12-20): a row done or cancelled in plan/ is not brought, and shown; O1 alone
    // still refuses it. Before, the first such row refused the whole backlog of a phase in progress.
    if (isClosedTask(task)) {
      skipped.push(w.line.closed(task.id));
      continue;
    }
    if (fresh.size === MAX_ROWS) {
      left++;
      continue;
    }
    const made = issueForRow(s, task, milestone, body);
    if (isRefusal(made)) return made;
    fresh.add(task.id);
    calls.push({ method: "POST", path: "issues", body: made, ref: task.id });
    lines.push(w.line.open(made.title, phase, made.labels.join(", ")));
  }
  return { calls, lines, skipped, fresh, left };
}

/**
 * O8, second half: the dependencies the file has and the issues lack, on issues already there or of the same approval:
 * those of the new issues and, since F171 (C5), those an interrupted approval did not write. `plan` is every row of the
 * plan, so a dependency on a closed row of another phase is shown as closed, not as missing (F147-01, #45).
 */
function backlogDependencies(s: Snapshot, rows: readonly Task[], plan: readonly Task[], fresh: ReadonlySet<string>): Built {
  const { line } = T.writes;
  const built: Built = { calls: [], lines: [], skipped: [] };
  const onGitHub = (id: string) => fresh.has(id) || issueOf(s, id) !== undefined;
  for (const task of rows) {
    const existing = issueOf(s, task.id);
    const linked = fresh.has(task.id) ? [] : existing?.open ? s.dependencies.get(existing.number) : undefined;
    if (!linked) continue;
    // A dependency on a row closed in plan/ blocks nothing: dropped and shown.
    if (fresh.has(task.id))
      for (const dep of (task.dependsOn ?? []).filter((id) => !onGitHub(id)))
        built.skipped.push(plan.some((t) => t.id === dep && isClosedTask(t)) ? line.depClosed(task.id, dep) : line.depMissing(task.id, dep));
    for (const dep of missingDependencies(task, linked, onGitHub)) {
      built.calls.push({ method: "POST", path: `issues/${existing?.number ?? `{${task.id}}`}/dependencies/blocked_by`, body: { issue_id: issueOf(s, dep)?.dbId ?? `{${dep}}` } });
      built.lines.push(line.dependency(task.id, dep));
    }
  }
  return built;
}

/**
 * O8: a phase with one approval (F171, C4): its milestone if missing, the labels, the issues, then their dependencies.
 * Repeated, it writes only what is missing (C5).
 */
async function wholePhase(root: string, s: Snapshot, { phase: id }: Of<"O8">, repos: Repos): Promise<Refusal | Built> {
  const r = T.writes.refused;
  const phases = readState(root).phases;
  const phase = phases.find((p) => p.id === id);
  const rows = phase?.detail?.tasks ?? [];
  if (!phase || rows.length === 0) return refuse(422, r.noBacklog(id));
  const existing = milestoneOf(s, id);
  if (existing && !existing.open) return refuse(422, r.phaseClosed(id));
  const { description, issue, warnings } = await phaseTexts(root, phase, repos);
  const milestone = existing ? undefined : milestoneFor(phase, description);
  if (isRefusal(milestone)) return milestone;
  const issues = backlogIssues(s, id, rows, existing?.number ?? `{${id}}`, issue);
  if (isRefusal(issues)) return issues;
  const dependencies = backlogDependencies(s, rows, phases.flatMap((p) => p.detail?.tasks ?? []), issues.fresh);
  if (issues.calls.length + dependencies.calls.length === 0) return refuse(422, r.allPresent(id));
  const labels = newLabels(s, issues.calls.flatMap((c) => (c.body?.labels as string[] | undefined) ?? []));
  const parts = [...(milestone ? [milestone] : []), labels, issues, dependencies];
  return {
    calls: parts.flatMap((p) => p.calls),
    lines: parts.flatMap((p) => p.lines),
    skipped: parts.flatMap((p) => p.skipped),
    texts: {
      ...milestone?.texts,
      ...(issue && issues.fresh.size > 0 ? { issue } : {}),
      counts: { tasks: issues.fresh.size, dependencies: dependencies.calls.length, labels: labels.calls.length, left: issues.left },
      warnings: [...(milestone || issues.fresh.size > 0 ? warnings : []), ...(issues.left > 0 ? [T.writes.line.left(MAX_ROWS, issues.left)] : [])],
    },
  };
}

/** O9: a milestone with no open issue, closed. */
function closeMilestone(s: Snapshot, { phase }: Of<"O9">): Refusal | Built {
  const r = T.writes.refused;
  const milestone = milestoneOf(s, phase);
  if (!milestone) return refuse(422, r.noMilestone(phase));
  if (!milestone.open) return refuse(422, r.milestoneClosed(phase));
  const open = s.issues.filter((i) => i.milestone === milestone.number && i.open);
  if (open.length > 0) return refuse(422, r.openIssues(phase, open.map((i) => TASK_ID.exec(i.title)?.[1] ?? `#${i.number}`).join(", ")));
  return one([{ method: "PATCH", path: `milestones/${milestone.number}`, body: { state: "closed" } }], T.writes.line.closeMilestone(phase));
}

/** The findings as the panel shows them (F172), with the issues of this read. */
async function findingRows(root: string, s: Snapshot, repos: Repos): Promise<Refusal | Finding[]> {
  // Past this limit the panel reads the states from the files: a write on what it does not show is refused (contract §4).
  if (s.findings.length > MAX_FINDING_CALLS * 100) return refuse(422, T.github.findings.unavailable.budget(MAX_FINDING_CALLS * 100));
  return readFindings(root, { phases: readState(root).phases, findings: { repository: repos.state, own: await isOwn(root, repos.state), issues: s.findings } }).findings;
}

const isIn = (finding: Finding, source: string) => finding.source === source || finding.phases?.includes(source) === true;

/** One finding and all of them, or why it cannot be written: not there, or not matched with one issue. */
async function findingOf(root: string, s: Snapshot, repos: Repos, { source, finding: id }: { source: string; finding: string }): Promise<Refusal | { finding: Finding; all: Finding[] }> {
  const all = await findingRows(root, s, repos);
  if (isRefusal(all)) return all;
  const finding = all.find((f) => f.id === id && isIn(f, source));
  if (!finding) return refuse(422, T.writes.refused.noFinding(id));
  return finding.unmatched ? refuse(422, T.writes.refused.unmatched[finding.unmatched](id)) : { finding, all };
}

/** The title of a finding's issue: an audit's as written; a phase's is its first sentence, cut at a whole word (contract §6). */
function findingTitle({ id, title: text, source }: Finding): string {
  if (source.includes("/")) return `${id} — ${text}`;
  const plain = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replaceAll("**", "");
  // A full stop ends the sentence only before a capital letter or a mark: «es. uno» goes on.
  const name = `${id} — ${(/^.+?(?=[.!?]\s+[\p{Lu}`«"([])/u.exec(plain)?.[0] ?? plain).replace(/[.:]\s*$/, "")}`;
  return name.length <= MAX_GITHUB_TITLE ? name : `${name.slice(0, MAX_GITHUB_TITLE - 1).replace(/\s+\S*$/, "")}…`;
}

/** The address of the file a finding is written in, with the notices on the link; null without a GitHub `origin`. */
async function findingLink(root: string, source: string, repos: Repos): Promise<{ url: string; warnings: string[] } | null> {
  const phase = source.includes("/") ? undefined : readState(root).phases.find((p) => p.id === source);
  const file = phase ? `plan/${phase.file}` : `audit/${source}`;
  const link = CONTROL.test(file) ? null : await readFileLink(root, file);
  return link && { url: link.url, warnings: linkWarnings(link, file, repos) };
}

/** The issue of one finding, without a link yet, or why it has none. */
function issueForFinding(finding: Finding): Refusal | { title: string; labels: string[] } {
  const r = T.writes.refused;
  if (!/^P[0-3]$/.test(finding.priority)) return refuse(422, r.priority(finding.id, finding.priority));
  const name = findingTitle(finding);
  if (!clean(name)) return refuse(422, r.title(finding.id));
  return { title: name, labels: [`prio:${finding.priority}`, ...(finding.department ? [`rep:${finding.department}`] : [])] };
}

/** O10: the issue of an open finding, with the link to its file. */
async function newFinding(root: string, s: Snapshot, op: Of<"O10">, repos: Repos): Promise<Refusal | Built> {
  const r = T.writes.refused;
  const found = await findingOf(root, s, repos, op);
  if (isRefusal(found)) return found;
  const { finding } = found;
  if (finding.onGitHub || issueOf(s, finding.id)) return refuse(422, r.onGitHub(finding.id));
  if (finding.state !== "open") return refuse(422, r.closedFinding(finding.id));
  const made = issueForFinding(finding);
  if (isRefusal(made)) return made;
  const link = await findingLink(root, finding.source, repos);
  if (!link) return refuse(422, r.noOrigin);
  return { ...after(newLabels(s, made.labels), one([{ method: "POST", path: "issues", body: { ...made, body: link.url } }], T.writes.line.finding(made.title, made.labels.join(", "), link.url))), texts: { warnings: link.warnings } };
}

/** The issue of a finding to close or reopen, with the line naming the other findings that cite it (contract §6). */
async function issueOfFinding(root: string, s: Snapshot, op: Of<"O11" | "O12">, repos: Repos) {
  const found = await findingOf(root, s, repos, op);
  if (isRefusal(found)) return found;
  const issue = s.issues.find((i) => i.number === found.finding.onGitHub?.number);
  if (!issue) return refuse(422, T.writes.refused.notOnGitHub(op.finding));
  const others = found.all.filter((f) => f.onGitHub?.number === issue.number && f !== found.finding).map((f) => f.id);
  return { ...found, issue, shared: others.length > 0 ? [T.writes.line.shared(others.length, others.join(", "))] : [] };
}

/** O11: the issue of a finding closed, with why: `completed` wants the evidence, `duplicate` the original's issue. */
async function closeFinding(root: string, s: Snapshot, op: Of<"O11">, repos: Repos): Promise<Refusal | Built> {
  const { refused: r, line } = T.writes;
  if (op.evidence !== undefined && !EVIDENCE.test(op.evidence)) return refuse(422, r.evidence);
  const found = await issueOfFinding(root, s, op, repos);
  if (isRefusal(found)) return found;
  const { finding, issue, all, shared } = found;
  if (!issue.open) return refuse(422, r.closed(finding.id));
  // Contract §1: a finding with an open challenge stays open.
  const challenged = finding.source.includes("/") && (await readAuditFinding(root, finding.source, finding.id))?.challenges.some((c) => OPEN_CHALLENGE.test(c.status));
  if (challenged) return refuse(422, r.challenged(finding.id));
  const close = (body: Record<string, unknown>, text: string, append?: string): Built => ({
    calls: [{ method: "PATCH", path: `issues/${issue.number}`, body: { state: "closed", state_reason: op.reason, ...body }, ...(append ? { append } : {}) }],
    lines: [text, ...shared],
    skipped: [],
  });
  if (op.reason === "completed") return close({}, line.done(issue.title, op.evidence!, ""), op.evidence);
  if (op.reason === "not_planned") return close({}, line.notPlanned(issue.title));
  const original = all.find((f) => f.id === op.original)?.onGitHub?.number;
  const target = s.issues.find((i) => i.number === original && i.number !== issue.number);
  if (!target) return refuse(422, r.original(op.original!));
  // GitHub wants the id of the original, not its number (REST documentation, read on 2026-12-28).
  return close({ duplicate_issue_id: target.dbId }, line.duplicate(issue.title, target.title));
}

/** O12: the issue of a finding open again. */
async function reopenFinding(root: string, s: Snapshot, op: Of<"O12">, repos: Repos): Promise<Refusal | Built> {
  const found = await issueOfFinding(root, s, op, repos);
  if (isRefusal(found)) return found;
  if (found.issue.open) return refuse(422, T.writes.refused.alreadyOpen(op.finding));
  return { calls: [{ method: "PATCH", path: `issues/${found.issue.number}`, body: { state: "open" } }], lines: [T.writes.line.reopen(found.issue.title), ...found.shared], skipped: [] };
}

/** O13: the open findings of a phase or of an audit's folder that have no issue, P0 first, with those left out and why. */
async function allFindings(root: string, s: Snapshot, { source }: Of<"O13">, repos: Repos): Promise<Refusal | Built> {
  const { refused: r, line } = T.writes;
  const all = await findingRows(root, s, repos);
  if (isRefusal(all)) return all;
  const open = all.filter((f) => (isIn(f, source) || f.source.startsWith(`${source}/`)) && f.state === "open").sort((a, b) => (a.priority || "P9").localeCompare(b.priority || "P9"));
  const built: Built = { calls: [], lines: [], skipped: [] };
  const labels: string[] = [];
  const warnings = new Set<string>();
  const links = new Map<string, Awaited<ReturnType<typeof findingLink>>>();
  let left = 0;
  for (const finding of open) {
    const skip = (why: string) => built.skipped.push(line.leftOut(finding.id || findingTitle(finding).slice(3), why));
    if (!finding.id) skip(r.why.noId);
    else if (finding.onGitHub || issueOf(s, finding.id)) skip(r.why.present);
    else if (finding.unmatched) skip(r.why[finding.unmatched]);
    else if (!/^P[0-3]$/.test(finding.priority)) skip(r.why.noPriority);
    else if (built.lines.length === MAX_ROWS) left++;
    else {
      const made = issueForFinding(finding);
      if (isRefusal(made)) {
        skip(r.why.title);
        continue;
      }
      if (!links.has(finding.source)) links.set(finding.source, await findingLink(root, finding.source, repos));
      const link = links.get(finding.source);
      if (!link) return refuse(422, r.noOrigin);
      for (const warning of link.warnings) warnings.add(warning);
      labels.push(...made.labels);
      built.calls.push({ method: "POST", path: "issues", body: { ...made, body: link.url } });
      built.lines.push(line.finding(made.title, made.labels.join(", "), link.url));
    }
  }
  const findings = built.calls.length;
  if (findings === 0) return refuse(422, [r.noFindings(source), ...built.skipped].join("\n"));
  const fresh = newLabels(s, labels);
  return { ...after(fresh, built), texts: { findings: { findings, labels: fresh.calls.length, left }, warnings: [...warnings, ...(left > 0 ? [line.left(MAX_ROWS, left)] : [])] } };
}

/** The calls and lines of one operation, or why it is refused (F142-01, «Validazioni prima dell'approvazione»). */
async function build(root: string, s: Snapshot, op: Operation, repos: Repos): Promise<Refusal | Built> {
  switch (op.op) {
    case "O1": return newIssue(root, s, op, repos);
    case "O2": return changeState(s, op);
    case "O3": return closeAsDone(s, op);
    case "O4": return closeAsCancelled(s, op);
    case "O5": return setMilestone(s, op);
    case "O6": return missingLabels(s);
    case "O7": return newMilestone(root, s, op, repos);
    case "O8": return wholePhase(root, s, op, repos);
    case "O9": return closeMilestone(s, op);
    case "O10": return newFinding(root, s, op, repos);
    case "O11": return closeFinding(root, s, op, repos);
    case "O12": return reopenFinding(root, s, op, repos);
    case "O13": return allFindings(root, s, op, repos);
  }
}

const fingerprintOf = (p: Omit<Pending, "fingerprint" | "expiresAt">) =>
  createHash("sha256").update(JSON.stringify([p.project, p.state, p.operation, p.calls, p.lines, p.writer.slot, p.writer.expires])).digest("hex");

/** The page's reply to prepare: what the approval shows, word for word. */
interface Prepared {
  approval: string;
  fingerprint: string;
  /** owner/repo of the state repository, from the registry. */
  repository: string;
  /** K6: the repository's owner, and whether the token is theirs or the common one. */
  owner: string;
  ownToken: boolean;
  lines: string[];
  skipped: string[];
  /** F171: the milestone and the description of the issues word for word, how many of each, the notices. */
  texts?: Texts;
  /** W9: what the user will see next and what to answer. */
  notice: string;
}

/** Validates an operation and keeps its approval: the reply, or why it is refused before any approval. */
export async function prepare(ctx: WriteContext, projectId: unknown, raw: unknown): Promise<{ status: number; result?: Prepared; text?: string }> {
  const w = T.writes;
  const project = typeof projectId === "string" ? ctx.resolve(projectId) : null;
  if (!project) return { status: 404, text: T.panel.unknownProject };
  if (project.missing) return { status: 409, text: T.panel.folderMissing };
  const parsed = Operation.safeParse(raw);
  // A link the user typed that is not one of GitHub's: the reason is about the link, not about the operation (F172, A8).
  if (!parsed.success) return { status: 400, text: parsed.error.issues.every((i) => i.path[0] === "evidence" && i.code === "invalid_format") ? w.refused.evidence : w.badOperation };
  const repos = configured(project.root, ctx.home);
  if (!repos) return { status: 409, text: w.notConfigured };
  const chain = "chain" in ctx ? ctx.chain : keychain();
  const writer = await writeReady(chain, repos, ctx.now?.() ?? Date.now());
  if (isRefusal(writer)) return writer;
  const read = await tokenFor(chain!, writer.owner);
  if (typeof read === "string") return { status: 422, text: read === "none" ? T.github.noToken(writer.owner) : T.github.ownUnusable(writer.owner) };
  await settled(ctx, project.root, repos.state);
  let s: Snapshot;
  try {
    s = await snapshot(project.root, repos.state, read.secret, ctx.get ?? fetch, parsed.data.op === "O8");
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    if (error.reason === "public") return { status: 422, text: T.github.unavailable.public(repos.state) };
    return { status: 503, text: error.reason === "budget" ? T.github.unavailable.budget(MAX_CALLS) : T.github.unavailable[error.reason] };
  }
  const built = await build(project.root, s, parsed.data, repos);
  if (isRefusal(built)) return built;
  const now = ctx.now?.() ?? Date.now();
  for (const [id, p] of pending) if (p.expiresAt <= now) pending.delete(id);
  while (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value!);
  const base = { project: project.id, root: project.root, state: repos.state, operation: parsed.data, calls: built.calls, lines: built.lines, writer };
  const fingerprint = fingerprintOf(base);
  const approval = randomBytes(16).toString("hex");
  pending.set(approval, { ...base, fingerprint, expiresAt: now + APPROVAL_MS });
  return { status: 200, result: { approval, fingerprint, repository: repos.state, owner: writer.owner, ownToken: writer.own, lines: built.lines, skipped: built.skipped, ...(built.texts ? { texts: built.texts } : {}), notice: chain?.asks ? w.keychainAsks : w.keychainSilent } };
}

/** The write token of the repositories' owner (slotFor), present and not expired, without its secret (no dialog); else the refusal. */
async function writeReady(chain: Keychain | undefined, repos: { state: string; code: string }, now: number): Promise<Refusal | Writer> {
  if (!chain) return refuse(422, T.token.noKeychain);
  const owner = ownerOf(repos);
  if (!owner) return refuse(409, T.github.twoOwners(repos.state, repos.code));
  const { slot, own } = await slotFor(chain, "github.write", owner);
  if (!(await chain.has(slot))) return refuse(422, T.writes.noWriteToken(owner));
  const expires = await expiryOf(chain, slot);
  if (!expires || daysLeft(expires, now) < 0) return refuse(422, T.writes.writeExpired(expires ?? "?", own ? owner : undefined));
  return { owner, slot, own, expires };
}

/** One line per call executed, and the first failure with the permissions GitHub says it needs. */
interface Executed {
  done: number;
  total: number;
  lines: string[];
  /**
   * status 0: no answer, or one that cannot be used; `public`: the repository is no longer private, nothing written;
   * `retryAfter`: the seconds GitHub asks to wait (F171, C10). Nothing is tried again by itself.
   */
  failed?: { status: number; permissions: string | null; public?: true; retryAfter?: number };
}

/** Executes an approval prepared in this process: once, and only as it was shown. */
export async function approve(ctx: WriteContext, projectId: unknown, approvalId: unknown, fingerprint: unknown): Promise<{ status: number; result?: Executed; text?: string }> {
  const w = T.writes;
  const found = typeof approvalId === "string" ? pending.get(approvalId) : undefined;
  // Single use: consumed before any check, so a refusal or a failure needs a new approval (W8).
  if (found) pending.delete(approvalId as string);
  const now = ctx.now?.() ?? Date.now();
  if (!found || found.expiresAt <= now || found.project !== projectId || found.fingerprint !== fingerprint)
    return { status: 409, text: w.badApproval };
  const project = ctx.resolve(found.project);
  // T6: the registry is read again; a repository changed after the approval is not written.
  const repos = project && !project.missing && project.root === found.root ? configured(project.root, ctx.home) : undefined;
  if (repos?.state !== found.state) return { status: 409, text: w.registryChanged };
  const chain = "chain" in ctx ? ctx.chain : keychain();
  const writer = await writeReady(chain, repos, now);
  if (isRefusal(writer)) return writer;
  if (writer.slot !== found.writer.slot || writer.expires !== found.writer.expires) return { status: 409, text: w.tokenChanged };
  // W8: the one read of the secret for this approval; on macOS the dialog, refused or left unanswered: nothing written.
  const read = await chain!.read(writer.slot, WRITE_READ_MS);
  const secret = read && TOKEN.test(read) ? read : undefined;
  if (!secret) return { status: 422, text: w.keychainRefused };
  return { status: 200, result: await execute(found, secret, ctx.get ?? fetch) };
}

const PERMISSIONS = "x-accepted-github-permissions";

/** F171 (C10): the seconds GitHub asks to wait, from its headers on a limit; undefined when it does not say. */
function retryAfter(response: Response | undefined): number | undefined {
  if (!response || ![403, 429].includes(response.status)) return undefined;
  const wait = Number(response.headers.get("retry-after") || NaN);
  const reset = response.headers.get("x-ratelimit-remaining") === "0" ? Number(response.headers.get("x-ratelimit-reset") || NaN) - Date.now() / 1000 : NaN;
  const seconds = Math.ceil(Number.isFinite(wait) ? wait : reset);
  return seconds > 0 ? seconds : undefined;
}

async function execute(p: Pending, secret: string, get: typeof fetch): Promise<Executed> {
  const headers = { ...HEADERS, Authorization: `Bearer ${secret}` };
  const send = async (method: string, path: string, body?: unknown) => {
    try {
      return await get(`${API}${p.state}/${path}`.replace(/\/$/, ""), {
        method,
        headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(10_000),
        redirect: "error",
      });
    } catch {
      return undefined;
    }
  };
  const result: Executed = { done: 0, total: p.calls.length, lines: p.lines };
  const fail = async (response: Response | undefined, sent = false) => {
    if (sent && (response?.status ?? 500) >= 500) unanswered.set(`${p.root}\n${p.state}`, Date.now());
    await response?.body?.cancel().catch(() => {});
    const wait = retryAfter(response);
    result.failed = { status: response?.status ?? 0, permissions: response?.headers.get(PERMISSIONS) ?? null, ...(wait ? { retryAfter: wait } : {}) };
    return result;
  };
  // The visibility, read again with the write token right before writing (F142-01, common rules).
  const repository = await send("GET", "");
  if (!repository?.ok) return fail(repository);
  if (obj(await repository.json().catch(() => null)).private !== true) return { ...result, failed: { status: repository.status, permissions: null, public: true } };
  const created = new Map<string, { number: number; dbId: number }>();
  const ref = (text: string) => text.replace(/\{(F\d{1,4}-\d{1,4})\}/g, (_, id: string) => String(created.get(id)?.number ?? "0"));
  for (const call of p.calls) {
    let body = call.body;
    if (body && typeof body.issue_id === "string") body = { ...body, issue_id: created.get(body.issue_id.slice(1, -1))?.dbId ?? 0 };
    if (body && typeof body.milestone === "string") body = { ...body, milestone: created.get(body.milestone.slice(1, -1))?.number ?? 0 };
    if (call.append !== undefined) {
      // The body as it is now, with the evidence link as its last line (the reader's rule, F141-01); never replaced blind.
      const current = await send("GET", ref(call.path));
      if (!current?.ok) return fail(current);
      const text = obj(await current.json().catch(() => null)).body;
      body = { ...body, body: typeof text === "string" && text.trim() !== "" ? `${text.trimEnd()}\n\n${call.append}` : call.append };
    }
    const response = await send(call.method, ref(call.path), body);
    if (!response?.ok && !(call.method === "DELETE" && response?.status === 404)) return fail(response, true);
    const made = await confirmed(p, call.method, ref(call.path), body, response!);
    if (call.ref) {
      // SEC-171-07: without its number what comes next would be written on nothing; stopped, as an answer never come.
      if (!Number.isInteger(made.number) || !Number.isInteger(made.id)) return fail(undefined, true);
      created.set(call.ref, { number: Number(made.number), dbId: Number(made.id) });
    }
    result.done++;
  }
  return result;
}

const TOOLS: readonly Tool[] = ["github", "github.write"];

/** A registered project with its repositories: a token serves all those of its owner. */
interface Linked {
  id: string;
  name: string;
  state: string;
  code: string;
}
/** `own`: the token of the projects' owner, not the common one (F166-05). */
type Tokens = Record<Tool, { present: boolean; expires: string | null; expired: boolean; own: boolean }>;

/** F142-08: what the page shows before «Save token»: presence and expiry only (W5: no secret read, no dialog). */
interface TokenStatus {
  keychain: boolean;
  /** Whether reading github.write asks the user (macOS); false: the page warns, as noSecondGesture (R5). */
  asks: boolean;
  /** The tokens this project uses. */
  tools: Tokens;
  /** F166-07: the common tokens, and those the projects of each owner of the registry use. For the page only (PRIV-166-02). */
  common: Tokens;
  owners: { owner: string; projects: Linked[]; tools: Tokens }[];
  /** The GitHub owner of the project's repositories; null without them, or with two. */
  owner: string | null;
  /** The project's repositories as the registry has them (F142-09 L3: the page shows what was read back). */
  repos: { state: string; code: string } | null;
  /** «owner/name» of the origin of the project's folder, to fill the link's form; null without a GitHub one. */
  origin: string | null;
  /** The prefilled links of F143-02, if the project has its repositories in the registry. */
  links: Record<Tool, string> | null;
  /** The proposed expiry of a token created today from each link (P-03). */
  expiry: Record<Tool, string>;
}

const registered = (home: string, id: unknown) => {
  const read = readRegistry(home);
  return typeof id === "string" && "projects" in read ? read.projects.find((p) => p.id === id) : undefined;
};

/** The registered projects by the owner of their repositories, in name order. */
function byOwner(home: string): Map<string, Linked[]> {
  const read = readRegistry(home);
  const owners = new Map<string, Linked[]>();
  for (const { id, name, github } of "projects" in read ? read.projects : []) {
    const owner = github && ownerOf(github);
    if (owner) owners.set(owner, [...(owners.get(owner) ?? []), { id, name, ...github }]);
  }
  return new Map([...owners].sort(([a], [b]) => a.localeCompare(b)));
}

export async function tokenStatus(ctx: WriteContext, projectId: unknown): Promise<TokenStatus> {
  const chain = "chain" in ctx ? ctx.chain : keychain();
  const now = ctx.now?.() ?? Date.now();
  const p = registered(ctx.home, projectId);
  const owner = (p?.github && ownerOf(p.github)) ?? null;
  const each = async (look: (tool: Tool) => Promise<Tokens[Tool]>): Promise<Tokens> => {
    const [read, write] = await Promise.all([look("github"), look("github.write")]);
    return { github: read, "github.write": write };
  };
  const at = async (slot: Slot, own: boolean) => {
    const present = own || ((await chain?.has(slot)) ?? false);
    const expires = (present && (await expiryOf(chain, slot))) || null;
    return { present, expires, expired: expires !== null && daysLeft(expires, now) < 0, own };
  };
  const common = await each((tool) => at(tool, false));
  const owners = await Promise.all(
    [...byOwner(ctx.home)].map(async ([name, projects]) => {
      const tools = await each(async (tool) => {
        const { slot, own } = chain ? await slotFor(chain, tool, name) : { slot: tool, own: false };
        return own ? at(slot, own) : common[tool];
      });
      return { owner: name, projects, tools };
    }),
  );
  const tools = owners.find((o) => o.owner === owner)?.tools ?? common;
  const origin = p ? ((await readGitHubRepo(p.root))?.replace("https://github.com/", "") ?? null) : null;
  return {
    keychain: chain !== undefined,
    asks: chain?.asks ?? false,
    tools,
    common,
    owners,
    owner,
    repos: p?.github ?? null,
    origin,
    links: p?.github ? { github: tokenLink(p.name, p.github.state, now), "github.write": tokenLink(p.name, p.github.state, now, true) } : null,
    expiry: { github: tokenExpiry(now, TOKEN_DAYS), "github.write": tokenExpiry(now, WRITE_TOKEN_DAYS) },
  };
}

/** Why a token was not saved; the page has a text for each (R2: the server never echoes the token). */
type TokenRefusal = "badRequest" | "noKeychain" | "replace" | "badExpiry" | "invalid" | "failed" | "notStored" | "unknownProject" | "badRepo" | "otherOwner" | "ownerChanged";

/**
 * F142-08 «Save token»: always the token of the project's owner (F166-05), the common one only for a project without
 * repositories; `owner`, the one the page showed, must still be it, or a token would go to another owner's repositories
 * (VEGA-166-01). R1 the same checks as `token set` (saveToken), R3 a token already there replaced only with
 * `replace: true` (the page asks first), then the permissions on the registry's repositories and the project's GitHub
 * checks of doctor. The answer carries tool, expiry and those outcomes, never the token.
 */
export async function tokenSave(
  ctx: WriteContext,
  body: { project?: unknown; owner?: unknown; tool?: unknown; token?: unknown; expires?: unknown; replace?: unknown },
): Promise<{ status: number; result: Record<string, unknown> }> {
  const no = (status: number, reason: TokenRefusal, extra: Record<string, unknown> = {}) => ({ status, result: { ok: false, reason, ...extra } });
  const tool = TOOLS.find((t) => t === body.tool);
  if (!tool || typeof body.token !== "string" || typeof body.expires !== "string") return no(400, "badRequest");
  const chain = "chain" in ctx ? ctx.chain : keychain();
  if (!chain) return no(422, "noKeychain");
  const github = registered(ctx.home, body.project)?.github;
  const owner = github && ownerOf(github);
  if (github && !owner) return no(422, "otherOwner");
  if ((owner ?? null) !== (body.owner ?? null)) return no(409, "ownerChanged");
  const slot = slotOf(tool, owner);
  if (body.replace !== true && (await chain.has(slot))) return no(409, "replace", { expires: (await expiryOf(chain, slot)) ?? null });
  const outcome = await saveToken(chain, slot, body.token, body.expires);
  if (outcome !== "saved") return no(422, outcome);
  const permissions = await verifyRegistry(chain, tool, owner, body.token, ctx.home, ctx.get);
  const p = typeof body.project === "string" ? ctx.resolve(body.project) : null;
  // The token is saved by now: a check that throws leaves the checks out, so the page never says «nothing was saved» (VEGA-01).
  const checks = p && !p.missing ? await doctorChecks(ctx, chain, p.root).catch(() => []) : [];
  return { status: 200, result: { ok: true, tool, expires: body.expires, asks: chain.asks, permissions, checks } };
}

// A dynamic import: doctor.ts imports the panel's process, which imports this file.
const doctorChecks = async (ctx: WriteContext, chain: Keychain | undefined, root: string) =>
  (await import("./doctor.ts")).githubChecks(root, ctx.home, { chain, ...(ctx.get ? { get: ctx.get } : {}) });

/** F142-09 L1, L3: «Link» and «Unlink», as `projects github` and `--remove`; the answer is the registry read back. */
export async function githubLink(ctx: WriteContext, body: { project?: unknown; state?: unknown; code?: unknown; remove?: unknown }): Promise<{ status: number; result: Record<string, unknown> }> {
  const no = (status: number, reason: TokenRefusal) => ({ status, result: { ok: false, reason } });
  const remove = body.remove === true;
  if (typeof body.project !== "string" || (!remove && (typeof body.state !== "string" || typeof body.code !== "string"))) return no(400, "badRequest");
  if (!registered(ctx.home, body.project)) return no(404, "unknownProject");
  const found = linkGitHub(ctx.home, body.project, remove ? undefined : { state: body.state as string, code: body.code as string });
  if (found === "badRepo" || found === "otherOwner") return no(422, found);
  if (!found || found === "ambiguous") return no(404, "unknownProject"); // ponytail: an id is never ambiguous
  return { status: 200, result: { ok: true, repos: registered(ctx.home, body.project)?.github ?? null } };
}

/** The open issues of AIgentrica in the repository left behind, as the panel showed them; null if they cannot be counted (C10). */
async function leftIn(state: string, secret: string, get: typeof fetch | undefined): Promise<number | null> {
  const call = client(secret, get ?? fetch);
  try {
    // A public one was never read: neither are its issues now (C8).
    if (obj(await call(state)).private !== true) return null;
    const issues = await pages(call, `${state}/issues?state=open`);
    return issues.filter((i) => !("pull_request" in i) && allowed(i) && (TASK_ID.test(title(i.title)) || list(i.labels).some((l) => title(l.name).startsWith("prio:")))).length;
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    return null;
  }
}

/**
 * F170 (C3, C10): before «Link», whether the new destination is private and how many issues stay in the one before;
 * `left` only when the destination changes. Read only, each repository with the read token of its own owner; without a
 * token or an answer it says so, and the page lets the user go on.
 */
export async function githubLinkCheck(ctx: WriteContext, body: { project?: unknown; state?: unknown; code?: unknown }): Promise<{ status: number; result: Record<string, unknown> }> {
  const no = (status: number, reason: TokenRefusal) => ({ status, result: { ok: false, reason } });
  const { state, code } = body;
  if (typeof body.project !== "string" || typeof state !== "string" || typeof code !== "string") return no(400, "badRequest");
  const p = registered(ctx.home, body.project);
  if (!p) return no(404, "unknownProject");
  if (!isRepo(state) || !isRepo(code)) return no(422, "badRepo");
  const owner = ownerOf({ state, code });
  if (!owner) return no(422, "otherOwner");
  const chain = "chain" in ctx ? ctx.chain : keychain();
  const secretOf = async (name: string | undefined) => {
    const found = chain && name ? await tokenFor(chain, name) : "none";
    return typeof found === "string" ? undefined : found.secret;
  };
  const secret = await secretOf(owner);
  const visibility = async () => {
    if (!secret) return "unknown";
    try {
      return obj(await client(secret, ctx.get ?? fetch)(state)).private === true ? "private" : "public";
    } catch (error) {
      if (!(error instanceof Unavailable)) throw error;
      return "unknown";
    }
  };
  const before = p.github && p.github.state.toLowerCase() !== state.toLowerCase() ? p.github : undefined;
  const beforeSecret = before && (await secretOf(ownerOf(before)));
  const [seen, left] = await Promise.all([visibility(), before && beforeSecret ? leftIn(before.state, beforeSecret, ctx.get) : null]);
  return { status: 200, result: { ok: true, visibility: seen, ...(before ? { before: before.state, left } : {}) } };
}

/**
 * F142-09 L4: «Remove», as `token remove`: the token and its expiry; the page reminds to revoke it on GitHub. With
 * `owner` that owner's, also when no project has it any more (K7); without, the common one.
 */
export async function tokenRemove(ctx: WriteContext, body: { tool?: unknown; owner?: unknown }): Promise<{ status: number; result: Record<string, unknown> }> {
  const tool = TOOLS.find((t) => t === body.tool);
  const owner = typeof body.owner === "string" ? ownerName(body.owner) : undefined;
  if (!tool || (body.owner !== undefined && !owner)) return { status: 400, result: { ok: false, reason: "badRequest" } };
  const slot = slotOf(tool, owner);
  const chain = "chain" in ctx ? ctx.chain : keychain();
  if (!chain) return { status: 422, result: { ok: false, reason: "noKeychain" } };
  // VEGA-02: a token there that the keychain does not remove is a failure, not «already gone»; its expiry stays with it.
  const had = await chain.has(slot);
  if (had && !(await chain.remove(slot))) return { status: 500, result: { ok: false, reason: "failed" } };
  if (await chain.has(`${slot}.expires`)) await chain.remove(`${slot}.expires`);
  return had ? { status: 200, result: { ok: true, tool } } : { status: 404, result: { ok: false, reason: "notStored" } };
}

/** F142-09 L5: «Check», doctor's GitHub items with their fixes; read only. */
export async function githubCheck(ctx: WriteContext, projectId: unknown): Promise<{ status: number; result: Record<string, unknown> }> {
  const p = typeof projectId === "string" ? ctx.resolve(projectId) : null;
  if (!p || p.missing) return { status: 404, result: { ok: false, reason: "unknownProject" } };
  const chain = "chain" in ctx ? ctx.chain : keychain();
  try {
    return { status: 200, result: { ok: true, checks: await doctorChecks(ctx, chain, p.root) } };
  } catch {
    return { status: 502, result: { ok: false, reason: "failed" } };
  }
}
