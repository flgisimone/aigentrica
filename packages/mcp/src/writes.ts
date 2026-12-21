// The approved writes on GitHub (F142-04): the closed list O1–O10 of aigentrica-state plan/142-scritture-approvate.md
// («Operazioni (F142-01)»), prepared and executed by the panel only.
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
import { daysLeft, expiryOf, keychain, saveToken, token, TOKEN, verifyRegistry, WRITE_READ_MS, type Keychain, type Tool } from "./credentials.ts";
import { allowed, API, client, configured, EVIDENCE, HEADERS, MAX_CALLS, pages, PHASE_ID, PRIORITIES, TASK_ID, title, Unavailable } from "./github.ts";
import { readAuditFinding, readGitHubRepo, readState } from "./project.ts";
import { linkGitHub, readRegistry, tokenExpiry, tokenLink, TOKEN_DAYS, WRITE_TOKEN_DAYS } from "./projects.ts";
import { TASK_STATES, taskState, type Task, type TaskState } from "./state.ts";
import { lang, T } from "./texts/index.ts";

/** How long an approval prepared and not approved stays valid. */
export const APPROVAL_MS = 10 * 60_000;
const MAX_PENDING = 20;
/** The rows of one backlog brought to GitHub with one approval (O8). */
const MAX_ROWS = 100;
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

/** The closed list (F142-01): one shape per operation, no other field (T9). */
export const Operation = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("O1"), task: TASK }),
  z.strictObject({ op: z.literal("O2"), task: TASK, state: z.enum(OPEN_STATES) }),
  z.strictObject({ op: z.literal("O3"), task: TASK, evidence: z.string().max(500).regex(/^https:\/\/github\.com\/[^\s)>\]]+$/) }),
  z.strictObject({ op: z.literal("O4"), task: TASK }),
  z.strictObject({ op: z.literal("O5"), task: TASK }),
  z.strictObject({ op: z.literal("O6") }),
  z.strictObject({ op: z.literal("O7"), phase: PHASE }),
  z.strictObject({ op: z.literal("O8"), phase: PHASE }),
  z.strictObject({ op: z.literal("O9"), phase: PHASE }),
  z.strictObject({ op: z.literal("O10"), source: z.string().max(300), finding: z.string().min(1).max(100) }),
]);
export type Operation = z.infer<typeof Operation>;

/**
 * One call on the state repository, relative to repos/<owner>/<repo>/. `ref` names the issue a POST creates (O8);
 * `{F1-02}` in a path and `"{F1-02}"` as issue_id are issues created earlier in the same approval. `append` adds a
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
  private: boolean;
  labels: string[];
  /** The prio:, rep: and stato: labels still grey (#40): O6 gives them their colour. */
  grey: string[];
  milestones: { number: number; id: string; open: boolean }[];
  issues: { number: number; dbId: number; title: string; open: boolean; labels: string[]; milestone: number | null }[];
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
}

export interface WriteContext {
  home: string;
  /** undefined on purpose: no keychain. */
  chain?: Keychain | undefined;
  get?: typeof fetch;
  now?: () => number;
  /** The registry's project with its folder, or null (panel-api.ts resolveProject). */
  resolve: (id: string) => { id: string; root: string; missing: boolean } | null;
}

/** The approvals waiting in this process, by their random id. */
const pending = new Map<string, Pending>();

type Refusal = { status: number; text: string };
const refuse = (status: number, text: string): Refusal => ({ status, text });
const isRefusal = (value: unknown): value is Refusal => typeof value === "object" && value !== null && "text" in value && "status" in value;

type Json = Record<string, unknown>;
const obj = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.map(obj) : []);

/** The state repository as the panel writes on it: private, labels, milestones and issues of allowed authors. */
async function snapshot(state: string, secret: string, get: typeof fetch): Promise<Snapshot> {
  const call = client(secret, get);
  const repository = obj(await call(state));
  const [labels, milestones, issues] = await Promise.all([pages(call, `${state}/labels?`), pages(call, `${state}/milestones?state=all`), pages(call, `${state}/issues?state=all`)]);
  return {
    private: repository.private === true,
    labels: labels.map((l) => title(l.name)),
    grey: labels.filter((l) => l.color === GREY && /^(prio|rep|stato):/.test(title(l.name))).map((l) => title(l.name)),
    milestones: milestones.flatMap((m) => {
      const id = PHASE_ID.exec(title(m.title))?.[1];
      return id ? [{ number: Number(m.number), id, open: m.state !== "closed" }] : [];
    }),
    issues: issues
      .filter((i) => !("pull_request" in i) && allowed(i))
      .map((i) => ({
        number: Number(i.number),
        dbId: Number(i.id),
        title: title(i.title),
        open: i.state !== "closed",
        labels: list(i.labels).map((l) => title(l.name)),
        milestone: typeof obj(i.milestone).number === "number" ? (obj(i.milestone).number as number) : null,
      })),
  };
}

/** The issue whose title starts with `id` and the separator, as the reader and the title of O1 and O10 write it. */
const issueOf = (s: Snapshot, id: string) => s.issues.find((i) => i.title === id || new RegExp(`^${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[—–:-]\\s`).test(i.title));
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

/** O1 for one backlog row: the refusal, or the label list and the title. */
function issueForRow(s: Snapshot, task: Task): Refusal | { title: string; labels: string[]; milestone: number } {
  const w = T.writes.refused;
  const phase = task.id.split("-")[0]!;
  const milestone = milestoneOf(s, phase);
  if (!milestone) return refuse(422, w.noMilestone(phase));
  // F142-10: the plan writes a priority with its reason («P1 — base del catalogo», as check accepts it). F147-01 (#46):
  // the label takes the priority the cell starts with, bold or not, before the end or a separator, so the reason may
  // name another («P1 — sopra le P2», «**P1**, sopra le P2»); a cell like «P1 o P2» is still refused.
  const priority = /^\s*([*_]{0,2})(P[0-3])\1\s*(?:$|[—–:(,;]|-\s)/.exec(task.priority)?.[2];
  if (!priority) return refuse(422, w.priority(task.id, task.priority));
  const reps = departmentsOf(task);
  const bad = reps.find((r) => r.includes("-") && !agentIds().has(r));
  if (bad) return refuse(422, w.department(task.id, bad));
  if (task.state === "done" || task.state === "cancelled") return refuse(422, w.closedRow(task.id));
  const name = `${task.id} — ${task.task}`;
  if (!clean(name)) return refuse(422, w.title(task.id));
  const labels = [`prio:${priority}`, ...reps.map((r) => `rep:${r}`), ...(task.state === "todo" ? [] : [stateLabel(s, task.state)])];
  return { title: name, labels, milestone: milestone.number };
}

const rowOf = (root: string, id: string) => readState(root).phases.flatMap((p) => p.detail?.tasks ?? []).find((t) => t.id === id);

/** The calls and lines of one operation, with the rows left out of it. */
interface Built {
  calls: WriteCall[];
  lines: string[];
  skipped: string[];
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
const after = (labels: Built, built: Built): Built => ({ calls: [...labels.calls, ...built.calls], lines: [...labels.lines, ...built.lines], skipped: built.skipped });

function openIssue(s: Snapshot, id: string): Refusal | Snapshot["issues"][number] {
  const found = issueOf(s, id);
  if (!found) return refuse(422, T.writes.refused.notOnGitHub(id));
  return found.open ? found : refuse(422, T.writes.refused.closed(id));
}

/** O1: the issue of a backlog row. */
function newIssue(root: string, s: Snapshot, { task: id }: Of<"O1">): Refusal | Built {
  const r = T.writes.refused;
  const task = rowOf(root, id);
  if (!task) return refuse(422, r.notInPlan(id));
  if (issueOf(s, id)) return refuse(422, r.onGitHub(id));
  const made = issueForRow(s, task);
  if (isRefusal(made)) return made;
  return after(newLabels(s, made.labels), one([{ method: "POST", path: "issues", body: made }], T.writes.line.open(made.title, id.split("-")[0]!, made.labels.join(", "))));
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

/** O7: the milestone of a phase of the plan. */
function newMilestone(root: string, s: Snapshot, { phase: id }: Of<"O7">): Refusal | Built {
  const r = T.writes.refused;
  const phase = readState(root).phases.find((p) => p.id === id);
  if (!phase) return refuse(422, r.phaseNotInPlan(id));
  if (milestoneOf(s, id)) return refuse(422, r.milestoneExists(id));
  const name = `${id} — ${phase.summary}`;
  if (!clean(name)) return refuse(422, r.title(id));
  return one([{ method: "POST", path: "milestones", body: { title: name } }], T.writes.line.newMilestone(name));
}

const closedInPlan = (task: Task) => task.state === "done" || task.state === "cancelled";

/** O8, first half: the issues of the rows not on GitHub yet; `fresh` are their ids. */
function backlogIssues(s: Snapshot, phase: string, rows: readonly Task[]): Refusal | (Built & { fresh: Set<string> }) {
  const w = T.writes;
  const calls: WriteCall[] = [];
  const lines: string[] = [];
  const skipped: string[] = [];
  const fresh = new Set<string>();
  for (const task of rows) {
    if (fresh.has(task.id) || issueOf(s, task.id)) {
      skipped.push(w.line.present(task.id));
      continue;
    }
    if (!task.id.startsWith(`${phase}-`)) return refuse(422, w.refused.otherPhase(task.id, phase));
    // F142-10 (the user's choice of 2026-12-20): a row done or cancelled in plan/ is not brought, and shown; O1 alone
    // still refuses it. Before, the first such row refused the whole backlog of a phase in progress.
    if (closedInPlan(task)) {
      skipped.push(w.line.closed(task.id));
      continue;
    }
    const made = issueForRow(s, task);
    if (isRefusal(made)) return made;
    fresh.add(task.id);
    calls.push({ method: "POST", path: "issues", body: made, ref: task.id });
    lines.push(w.line.open(made.title, phase, made.labels.join(", ")));
  }
  return { calls, lines, skipped, fresh };
}

/**
 * O8, second half: the dependencies of the new issues, on issues already there or of the same approval. `plan` is every
 * row of the plan, so a dependency on a closed row of another phase is shown as closed, not as missing (F147-01, #45).
 */
function backlogDependencies(s: Snapshot, rows: readonly Task[], plan: readonly Task[], fresh: ReadonlySet<string>): Built {
  const { line } = T.writes;
  const built: Built = { calls: [], lines: [], skipped: [] };
  for (const task of rows.filter((t) => fresh.has(t.id))) {
    for (const dep of task.dependsOn ?? []) {
      const existing = issueOf(s, dep);
      // A dependency on a row closed in plan/ blocks nothing: dropped and shown.
      if (!existing && plan.some((t) => t.id === dep && closedInPlan(t))) built.skipped.push(line.depClosed(task.id, dep));
      else if (!existing && !fresh.has(dep)) built.skipped.push(line.depMissing(task.id, dep));
      else {
        built.calls.push({ method: "POST", path: `issues/{${task.id}}/dependencies/blocked_by`, body: { issue_id: existing ? existing.dbId : `{${dep}}` } });
        built.lines.push(line.dependency(task.id, dep));
      }
    }
  }
  return built;
}

/** O8: the whole backlog of a phase with one approval: the issues first, then their dependencies. */
function wholeBacklog(root: string, s: Snapshot, { phase }: Of<"O8">): Refusal | Built {
  const r = T.writes.refused;
  const phases = readState(root).phases;
  const rows = phases.find((p) => p.id === phase)?.detail?.tasks ?? [];
  if (rows.length === 0) return refuse(422, r.noBacklog(phase));
  if (rows.length > MAX_ROWS) return refuse(422, r.tooMany(phase, MAX_ROWS));
  const issues = backlogIssues(s, phase, rows);
  if (isRefusal(issues)) return issues;
  if (issues.calls.length === 0) return refuse(422, r.allPresent(phase));
  const dependencies = backlogDependencies(s, rows, phases.flatMap((p) => p.detail?.tasks ?? []), issues.fresh);
  const labels = newLabels(s, issues.calls.flatMap((c) => (c.body?.labels as string[] | undefined) ?? []));
  return after(labels, { calls: [...issues.calls, ...dependencies.calls], lines: [...issues.lines, ...dependencies.lines], skipped: [...issues.skipped, ...dependencies.skipped] });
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

/** O10: the issue of an audit finding, with the link to its file. */
async function findingIssue(root: string, s: Snapshot, { source, finding: id }: Of<"O10">): Promise<Refusal | Built> {
  const r = T.writes.refused;
  const finding = await readAuditFinding(root, source, id);
  if (!finding) return refuse(422, r.noFinding(id));
  if (issueOf(s, id)) return refuse(422, r.onGitHub(id));
  if (!/^P[0-3]$/.test(finding.priority)) return refuse(422, r.priority(id, finding.priority));
  const repo = await readGitHubRepo(root);
  if (!repo) return refuse(422, r.noOrigin);
  const name = `${id} — ${finding.title}`;
  if (!clean(name) || CONTROL.test(source)) return refuse(422, r.title(id));
  const link = `${repo}/blob/HEAD/audit/${source.split("/").map(encodeURIComponent).join("/")}`;
  const labels = [`prio:${finding.priority}`, ...(finding.department ? [`rep:${finding.department}`] : [])];
  return after(newLabels(s, labels), one([{ method: "POST", path: "issues", body: { title: name, labels, body: link } }], T.writes.line.finding(name, labels.join(", "), link)));
}

/** The calls and lines of one operation, or why it is refused (F142-01, «Validazioni prima dell'approvazione»). */
async function build(root: string, s: Snapshot, op: Operation): Promise<Refusal | Built> {
  switch (op.op) {
    case "O1": return newIssue(root, s, op);
    case "O2": return changeState(s, op);
    case "O3": return closeAsDone(s, op);
    case "O4": return closeAsCancelled(s, op);
    case "O5": return setMilestone(s, op);
    case "O6": return missingLabels(s);
    case "O7": return newMilestone(root, s, op);
    case "O8": return wholeBacklog(root, s, op);
    case "O9": return closeMilestone(s, op);
    case "O10": return findingIssue(root, s, op);
  }
}

const fingerprintOf = (p: Omit<Pending, "fingerprint" | "expiresAt">) =>
  createHash("sha256").update(JSON.stringify([p.project, p.state, p.operation, p.calls, p.lines])).digest("hex");

/** The page's reply to prepare: what the approval shows, word for word. */
interface Prepared {
  approval: string;
  fingerprint: string;
  /** owner/repo of the state repository, from the registry. */
  repository: string;
  lines: string[];
  skipped: string[];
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
  if (!parsed.success) return { status: 400, text: w.badOperation };
  const repos = configured(project.root, ctx.home);
  if (!repos) return { status: 409, text: w.notConfigured };
  const chain = "chain" in ctx ? ctx.chain : keychain();
  const ready = await writeReady(chain, ctx.now?.() ?? Date.now());
  if (ready) return ready;
  const secret = await token(chain);
  if (!secret) return { status: 422, text: T.github.noToken };
  let s: Snapshot;
  try {
    s = await snapshot(repos.state, secret, ctx.get ?? fetch);
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    return { status: 503, text: error.reason === "public" ? T.github.unavailable.public(repos.state) : error.reason === "budget" ? T.github.unavailable.budget(MAX_CALLS) : T.github.unavailable[error.reason] };
  }
  if (!s.private) return { status: 422, text: T.github.unavailable.public(repos.state) };
  const built = await build(project.root, s, parsed.data);
  if (isRefusal(built)) return built;
  const now = ctx.now?.() ?? Date.now();
  for (const [id, p] of pending) if (p.expiresAt <= now) pending.delete(id);
  while (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value!);
  const base = { project: project.id, root: project.root, state: repos.state, operation: parsed.data, calls: built.calls, lines: built.lines };
  const fingerprint = fingerprintOf(base);
  const approval = randomBytes(16).toString("hex");
  pending.set(approval, { ...base, fingerprint, expiresAt: now + APPROVAL_MS });
  return { status: 200, result: { approval, fingerprint, repository: repos.state, lines: built.lines, skipped: built.skipped, notice: chain?.asks ? w.keychainAsks : w.keychainSilent } };
}

/** github.write present and not expired, read from its expiry only (no dialog): null if ready, else the refusal. */
async function writeReady(chain: Keychain | undefined, now: number): Promise<Refusal | null> {
  if (!chain) return refuse(422, T.token.noKeychain);
  if (!(await chain.has("github.write"))) return refuse(422, T.writes.noWriteToken);
  const until = await expiryOf(chain, "github.write");
  if (!until || daysLeft(until, now) < 0) return refuse(422, T.writes.writeExpired(until ?? "?"));
  return null;
}

/** One line per call executed, and the first failure with the permissions GitHub says it needs. */
interface Executed {
  done: number;
  total: number;
  lines: string[];
  /** status 0: no answer; `public`: the repository is no longer private, nothing written. */
  failed?: { status: number; permissions: string | null; public?: true };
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
  if (!project || project.missing || project.root !== found.root || configured(project.root, ctx.home)?.state !== found.state) return { status: 409, text: w.registryChanged };
  const chain = "chain" in ctx ? ctx.chain : keychain();
  const ready = await writeReady(chain, now);
  if (ready) return ready;
  // W8: the one read of the secret for this approval; on macOS the dialog, refused or left unanswered: nothing written.
  const read = await chain!.read("github.write", WRITE_READ_MS);
  const secret = read && TOKEN.test(read) ? read : undefined;
  if (!secret) return { status: 422, text: w.keychainRefused };
  return { status: 200, result: await execute(found, secret, ctx.get ?? fetch) };
}

const PERMISSIONS = "x-accepted-github-permissions";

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
  const fail = async (response: Response | undefined) => {
    await response?.body?.cancel().catch(() => {});
    result.failed = { status: response?.status ?? 0, permissions: response?.headers.get(PERMISSIONS) ?? null };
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
    if (call.append !== undefined) {
      // The body as it is now, with the evidence link as its last line (the reader's rule, F141-01); never replaced blind.
      const current = await send("GET", ref(call.path));
      if (!current?.ok) return fail(current);
      const text = obj(await current.json().catch(() => null)).body;
      body = { ...body, body: typeof text === "string" && text.trim() !== "" ? `${text.trimEnd()}\n\n${call.append}` : call.append };
    }
    const response = await send(call.method, ref(call.path), body);
    if (!response?.ok && !(call.method === "DELETE" && response?.status === 404)) return fail(response);
    if (call.ref) {
      const made = obj(await response!.json().catch(() => null));
      created.set(call.ref, { number: Number(made.number), dbId: Number(made.id) });
    } else await response!.body?.cancel().catch(() => {});
    result.done++;
  }
  return result;
}

const TOOLS: readonly Tool[] = ["github", "github.write"];

/** F142-08: what the page shows before «Save token»: presence and expiry only (W5: no secret read, no dialog). */
interface TokenStatus {
  keychain: boolean;
  /** Whether reading github.write asks the user (macOS); false: the page warns, as noSecondGesture (R5). */
  asks: boolean;
  tools: Record<Tool, { present: boolean; expires: string | null }>;
  /** The project's repositories as the registry has them (F142-09 L3: the page shows what was read back). */
  repos: { state: string; code: string } | null;
  /** The prefilled links of F143-02, if the project has its repositories in the registry. */
  links: Record<Tool, string> | null;
  /** The proposed expiry of a token created today from each link (P-03). */
  expiry: Record<Tool, string>;
}

const registered = (home: string, id: unknown) => {
  const read = readRegistry(home);
  return typeof id === "string" && "projects" in read ? read.projects.find((p) => p.id === id) : undefined;
};

export async function tokenStatus(ctx: WriteContext, projectId: unknown): Promise<TokenStatus> {
  const chain = "chain" in ctx ? ctx.chain : keychain();
  const now = ctx.now?.() ?? Date.now();
  const tools = {} as TokenStatus["tools"];
  for (const tool of TOOLS) {
    const present = (await chain?.has(tool)) ?? false;
    tools[tool] = { present, expires: (present && (await expiryOf(chain, tool))) || null };
  }
  const p = registered(ctx.home, projectId);
  return {
    keychain: chain !== undefined,
    asks: chain?.asks ?? false,
    tools,
    repos: p?.github ?? null,
    links: p?.github ? { github: tokenLink(p.name, p.github.state, now), "github.write": tokenLink(p.name, p.github.state, now, true) } : null,
    expiry: { github: tokenExpiry(now, TOKEN_DAYS), "github.write": tokenExpiry(now, WRITE_TOKEN_DAYS) },
  };
}

/** Why a token was not saved; the page has a text for each (R2: the server never echoes the token). */
type TokenRefusal = "badRequest" | "noKeychain" | "replace" | "badExpiry" | "invalid" | "failed" | "notStored" | "unknownProject" | "badRepo" | "otherOwner";

/**
 * F142-08 «Save token»: R1 the same checks as `token set` (saveToken), R3 a token already there replaced only with
 * `replace: true` (the page asks first), then the permissions on the registry's repositories and the project's GitHub
 * checks of doctor. The answer carries tool, expiry and those outcomes, never the token.
 */
export async function tokenSave(
  ctx: WriteContext,
  body: { project?: unknown; tool?: unknown; token?: unknown; expires?: unknown; replace?: unknown },
): Promise<{ status: number; result: Record<string, unknown> }> {
  const no = (status: number, reason: TokenRefusal, extra: Record<string, unknown> = {}) => ({ status, result: { ok: false, reason, ...extra } });
  const tool = TOOLS.find((t) => t === body.tool);
  if (!tool || typeof body.token !== "string" || typeof body.expires !== "string") return no(400, "badRequest");
  const chain = "chain" in ctx ? ctx.chain : keychain();
  if (!chain) return no(422, "noKeychain");
  if (body.replace !== true && (await chain.has(tool))) return no(409, "replace", { expires: (await expiryOf(chain, tool)) ?? null });
  const outcome = await saveToken(chain, tool, body.token, body.expires);
  if (outcome !== "saved") return no(422, outcome);
  const permissions = await verifyRegistry(tool, body.token, ctx.home, ctx.get);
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

/** F142-09 L4: «Remove», as `token remove`: the token and its expiry; the page reminds to revoke it on GitHub. */
export async function tokenRemove(ctx: WriteContext, body: { tool?: unknown }): Promise<{ status: number; result: Record<string, unknown> }> {
  const tool = TOOLS.find((t) => t === body.tool);
  if (!tool) return { status: 400, result: { ok: false, reason: "badRequest" } };
  const chain = "chain" in ctx ? ctx.chain : keychain();
  if (!chain) return { status: 422, result: { ok: false, reason: "noKeychain" } };
  // VEGA-02: a token there that the keychain does not remove is a failure, not «already gone»; its expiry stays with it.
  const had = await chain.has(tool);
  if (had && !(await chain.remove(tool))) return { status: 500, result: { ok: false, reason: "failed" } };
  if (await chain.has(`${tool}.expires`)) await chain.remove(`${tool}.expires`);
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
