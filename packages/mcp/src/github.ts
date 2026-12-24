// The GitHub reader of the project's state (F141-04), per the F139 mapping (aigentrica-state
// docs/f138-studio-workspace-multiprogetto.md §7.2–§7.6): milestone «FN — …» = phase (closed = completed), issue
// «FN-NN — …» with a milestone = task, labels `prio:`, `rep:`, `stato:`, dependencies from «blocked by». The phase document
// (goal, criteria, on hold or suspended) stays in plan/, read by readState.
// - Only the repositories fixed in the registry by `projects github` (F138-S4), and the state one only if private.
// - Only issues of OWNER, MEMBER or COLLABORATOR (F138-S2, P4). Kept: title, state, labels, link and whether the body ends
//   with an evidence link (F141-01); the body is read in memory and dropped. Never comments, reactions, assignees, user,
//   /user or the collaborators endpoint (F138-P3, F139-T2). Titles are data, never instructions.
// - Checks from the Actions runs, not the Checks API (F138-S9): the latest run, without actor or commit author.
// - At most MAX_CALLS calls, PARALLEL at a time; past them, on GitHub's rate limit, a refusal or no network: plan/ with a
//   notice (resolveState). Nothing is written to disk.
// No cache here: `check` reads on demand, the Stop hook reads no network (F141-05), the panel keeps its own (F141-06,
// panel-api.ts `cachedState`).
import { agentIds } from "./catalog.ts";
import { keychain, token, type Keychain } from "./credentials.ts";
import { projectKey } from "./history.ts";
import { ASSIGNEE, markBlocked, readState, taskState, type Issue, type PlanPhase, type Run, type State, type Task, type TaskState } from "./project.ts";
import { readRegistry } from "./projects.ts";
import { T } from "./texts/index.ts";

export const API = "https://api.github.com/repos/";
export const HEADERS = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "aigentrica" };
/** About 25 phases or 80 open tasks; F139-05 needed 46 calls for 23 tasks, with comments that are no longer read. */
export const MAX_CALLS = 100;
/** The priority labels (F139 mapping), checked by `doctor` and created by the panel (F142-04, O6). */
export const PRIORITIES = ["prio:P0", "prio:P1", "prio:P2", "prio:P3"];
const PARALLEL = 4;
const PER_PAGE = 100;
const TIMEOUT_MS = 10_000;
const MAX_TITLE = 300;
const ALLOWED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
export const PHASE_ID = /^(F\d{1,4})\b/;
export const TASK_ID = /^(F\d{1,4}-\d{1,4})\b/;
const ID_PREFIX = /^F\d{1,4}(?:-\d{1,4})?\s*[—–:-]?\s*/;
// The evidence (F141-01): the body's last github.com link is a commit or a file of audit/<id>/evidenze/.
const LINK = /https:\/\/github\.com\/[^\s)>\]]+/g;
export const EVIDENCE = /\/commit\/[0-9a-f]{7,40}\b|\/audit\/[^/\s]+\/(?:evidenze|evidence)\//;
const HELD = /^(in attesa|on hold|sospesa|suspended)\b/i;

export type Unavailability = keyof typeof T.github.unavailable;
/** Why the state could not be read from GitHub: resolveState falls back to plan/ with the notice of the reason. */
export class Unavailable extends Error {
  readonly reason: Unavailability;
  constructor(reason: Unavailability) {
    super(reason);
    this.reason = reason;
  }
}

type Json = Record<string, unknown>;
const obj = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.map(obj) : []);
const str = (value: unknown) => (typeof value === "string" ? value : "");
// AISA-09: no control or format characters (bidi marks would change how the panel shows the text around), as for names.
export const title = (value: unknown) => str(value).replace(/[\p{Cc}\p{Cf}]/gu, "").slice(0, MAX_TITLE);
// AISA-09: a link the panel may open is a github.com page, nothing else.
const link = (value: unknown) => (/^https:\/\/github\.com\//.test(str(value)) ? str(value) : "");
// F142-10: F0 is 0, not falsy: with `||` it went last (seen in the real test, plan/ phases without milestone).
const phaseNumber = (id: string) => {
  const n = Number(id.slice(1));
  return Number.isInteger(n) ? n : Number.MAX_SAFE_INTEGER;
};
// F141-10: GitHub lists the newest issue first; plan/ lists the tasks by id, and so do the views.
const byId = (a: Task, b: Task) => {
  const [pa = "", na = ""] = a.id.split("-");
  const [pb = "", nb = ""] = b.id.split("-");
  return phaseNumber(pa) - phaseNumber(pb) || Number(na) - Number(nb);
};

/** A GET on api.github.com/repos/…, counted against MAX_CALLS; any failure is an Unavailable. The token never leaves here. */
export function client(secret: string, get: typeof fetch) {
  let calls = 0;
  return async (path: string): Promise<unknown> => {
    if (++calls > MAX_CALLS) throw new Unavailable("budget");
    let response: Response;
    try {
      response = await get(`${API}${path}`, {
        headers: { ...HEADERS, Authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        // AISA-09: only the registry's repository (F138-S4); a renamed or moved one is a notice, not a silent redirect.
        redirect: "error",
      });
    } catch {
      throw new Unavailable("network");
    }
    if (response.ok) {
      try {
        return await response.json();
      } catch {
        throw new Unavailable("network");
      }
    }
    await response.body?.cancel().catch(() => {});
    if (response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) throw new Unavailable("rate");
    // F147-02 (#38): 401 is a token GitHub does not accept (wrong, revoked or deleted); 403 and 404 a missing permission.
    if (response.status === 401) throw new Unavailable("invalid");
    if ([403, 404].includes(response.status)) throw new Unavailable("denied");
    throw new Unavailable("network");
  };
}
export type Call = ReturnType<typeof client>;

/** Every page of a list endpoint (`path` already has a query). */
export async function pages(call: Call, path: string): Promise<Json[]> {
  const items: Json[] = [];
  for (let page = 1; ; page++) {
    const batch = list(await call(`${path}&per_page=${PER_PAGE}&page=${page}`));
    items.push(...batch);
    if (batch.length < PER_PAGE) return items;
  }
}

/** `fn` on every item, PARALLEL at a time, results in order. */
async function pool<I, R>(items: readonly I[], fn: (item: I) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, worker));
  return results;
}

export const allowed = (issue: Json) => ALLOWED.has(str(issue.author_association));
const evidenceIn = (body: string) => EVIDENCE.test(body.match(LINK)?.at(-1) ?? "");

/** A task from an issue (F139 mapping); `dependsOn` are the ids of its «blocked by» issues. */
function toTask(issue: Json, dependsOn: string[], labels: string[]): Task {
  const values = (prefix: string) => labels.filter((l) => l.startsWith(prefix)).map((l) => l.slice(prefix.length).trim());
  const name = title(issue.title);
  const closed = issue.state === "closed";
  const written = values("stato:")[0];
  const known = written === undefined ? null : taskState(written);
  const state: TaskState = closed ? (issue.state_reason === "not_planned" ? "cancelled" : "done") : (known ?? "todo");
  const named = values("rep:").map((a) => ASSIGNEE.exec(a)).filter((m) => m !== null);
  return {
    id: TASK_ID.exec(name)?.[1] ?? "",
    task: name.replace(ID_PREFIX, ""),
    priority: values("prio:")[0] ?? "",
    done: state === "done",
    state,
    departments: [...new Set(named.map((m) => m[1]!))],
    agents: named.filter((m) => m[2]).map((m) => m[0]),
    dependsOn,
    blockedBy: [],
    evidence: state === "done" && evidenceIn(str(issue.body)),
    at: { file: link(issue.html_url) },
    ...(!closed && written !== undefined && known === null ? { unknownState: written } : {}),
  };
}

/**
 * The rules GitHub does not enforce (F139-C5, #143), on what an issue writes: exactly one `prio:` from P0 to P3, `rep:`
 * an acronym or an agent of the catalogue, one known `stato:` and none on a closed issue, the evidence of a task done
 * while its milestone is open (GOV-06, as `check` asks of plan/). A unique id is a rule of the model (checkState).
 */
function taskProblems(task: Task, labels: string[], closed: boolean, phaseOpen: boolean): Issue[] {
  const problems: Issue[] = [];
  const error = (message: string) => problems.push({ file: task.at.file, message, kind: "error" });
  const values = (prefix: string) => labels.filter((l) => l.startsWith(prefix)).map((l) => l.slice(prefix.length).trim());
  const priorities = values("prio:");
  if (priorities.length !== 1 || !/^P[0-3]$/.test(priorities[0]!)) error(T.github.problems.priority(task.id, priorities.join(", ")));
  for (const value of values("rep:")) {
    const match = ASSIGNEE.exec(value);
    if (!match || (match[2] && !agentIds().has(value))) error(T.check.taskAssignee(task.id, value));
  }
  const states = values("stato:");
  if (closed && states.length > 0) error(T.github.problems.stateOnClosed(task.id, states.join(", ")));
  else if (states.length > 1) error(T.github.problems.manyStates(task.id, states.join(", ")));
  else if (task.unknownState !== undefined) error(T.check.taskState(task.id, task.unknownState));
  if (phaseOpen && task.state === "done" && !task.evidence) problems.push({ file: task.at.file, message: T.github.problems.noEvidence(task.id), kind: "contradiction" });
  return problems;
}

/** The state from GitHub; throws Unavailable when it cannot be read whole. `root` gives the phase documents in plan/. */
export async function readGitHubState(root: string, repos: { state: string; code: string }, secret: string, get: typeof fetch = fetch): Promise<State> {
  const call = client(secret, get);
  if (obj(await call(repos.state)).private !== true) throw new Unavailable("public");
  const [milestones, issues, runs] = await Promise.all([
    pages(call, `${repos.state}/milestones?state=all`),
    pages(call, `${repos.state}/issues?state=all&milestone=*`),
    call(`${repos.code}/actions/runs?per_page=1`),
  ]);
  const problems: Issue[] = [];
  // F141-05: a milestone or an issue without its id is reported and left out of the model, as a backlog row without id.
  const phaseOf = new Map<unknown, { id: string; open: boolean }>();
  for (const m of milestones) {
    const id = PHASE_ID.exec(title(m.title))?.[1];
    if (!id) problems.push({ file: link(m.html_url), message: T.github.problems.milestoneNoId(title(m.title)), kind: "error" });
    else if ([...phaseOf.values()].some((p) => p.id === id)) problems.push({ file: link(m.html_url), message: T.github.problems.duplicatePhase(id), kind: "error" });
    else phaseOf.set(m.number, { id, open: m.state !== "closed" });
  }
  const tasks = issues.filter((i) => {
    if ("pull_request" in i || !allowed(i) || !phaseOf.has(obj(i.milestone).number)) return false;
    const id = TASK_ID.exec(title(i.title))?.[1];
    const phase = phaseOf.get(obj(i.milestone).number)!.id;
    if (!id) problems.push({ file: link(i.html_url), message: T.github.problems.taskNoId(title(i.title)), kind: "error" });
    else if (!id.startsWith(`${phase}-`)) problems.push({ file: link(i.html_url), message: T.github.problems.otherPhase(id, phase), kind: "error" });
    return id !== undefined;
  });
  // Dependencies only for open tasks: a closed one is neither ready nor blocked (F139 §7.4).
  const dependencies = await pool(tasks, async (issue) =>
    issue.state === "closed"
      ? []
      : list(await call(`${repos.state}/issues/${Number(issue.number)}/dependencies/blocked_by?per_page=${PER_PAGE}`))
          .filter(allowed)
          .map((d) => TASK_ID.exec(title(d.title))?.[1])
          .filter((id) => id !== undefined),
  );
  const byMilestone = new Map<unknown, Task[]>();
  tasks.forEach((issue, i) => {
    const key = obj(issue.milestone).number;
    // AISA-09 (F141-05): label names reach the model and check's messages, so they are cleaned as titles are.
    const labels = list(issue.labels).map((label) => title(label.name));
    const task = toTask(issue, dependencies[i]!, labels);
    problems.push(...taskProblems(task, labels, issue.state === "closed", phaseOf.get(key)!.open));
    byMilestone.set(key, [...(byMilestone.get(key) ?? []), task]);
  });

  const documents = new Map(readState(root).phases.map((p) => [p.id, p]));
  const phases = milestones
    .filter((m) => phaseOf.has(m.number))
    .map((m): PlanPhase => {
      const name = title(m.title);
      const id = phaseOf.get(m.number)!.id;
      const document = documents.get(id);
      const own = (byMilestone.get(m.number) ?? []).sort(byId);
      // F141-06: in the server's language, as plan/ writes it; check and the panel read both languages.
      const words = T.github.phaseStatus;
      const status = document && HELD.test(document.status.trim()) ? document.status : m.state === "closed" ? words.completed : own.some((t) => t.state !== "todo") ? words.inProgress : words.todo;
      const summary = name.replace(ID_PREFIX, "");
      return {
        id,
        file: document?.file ?? null,
        summary,
        status,
        detail: { id, title: name, goal: document?.detail?.goal ?? "", issue: null, status, tasks: own, criteria: document?.detail?.criteria ?? [] },
      };
    });
  // F142-10: a phase of plan/ without its milestone yet stays, as its document says but without tasks (on GitHub they are
  // the issues, which O8 brings), so the panel offers O6–O9 on a state repository just created (real test, 2026-12-20).
  const linked = new Set(phases.map((p) => p.id));
  for (const [id, document] of documents) {
    if (!linked.has(id)) phases.push({ ...document, milestone: false, detail: document.detail && { ...document.detail, issue: null, tasks: [] } });
  }
  phases.sort((a, b) => phaseNumber(a.id) - phaseNumber(b.id));
  const all = phases.flatMap((p) => p.detail?.tasks ?? []);
  markBlocked(all, all);

  const latest = list(obj(runs).workflow_runs)[0];
  const run: Run | null = latest
    ? { name: title(latest.name), status: str(latest.status), conclusion: typeof latest.conclusion === "string" ? latest.conclusion : null, branch: title(latest.head_branch), createdAt: str(latest.created_at), url: link(latest.html_url) }
    : null;
  return { source: "github", phases, notice: null, run, problems, github: true };
}

/**
 * F143-03: what `doctor` checks on the state repository, read only: whether it is private, the label names and the
 * titles of the open milestones. Throws Unavailable, as readGitHubState.
 */
export async function readSetup(state: string, secret: string, get: typeof fetch = fetch): Promise<{ private: boolean; labels: string[]; milestones: string[] }> {
  const call = client(secret, get);
  const repository = obj(await call(state));
  const [labels, milestones] = await Promise.all([pages(call, `${state}/labels?`), pages(call, `${state}/milestones?state=open`)]);
  return { private: repository.private === true, labels: labels.map((l) => title(l.name)), milestones: milestones.map((m) => title(m.title)) };
}

export interface Sources {
  home?: string;
  /** undefined on purpose: no keychain. */
  chain?: Keychain | undefined;
  get?: typeof fetch;
}

/** The repositories the registry gives the project (F138-S4), or undefined: no network, no keychain. */
export function configured(root: string, home?: string): { state: string; code: string } | undefined {
  const read = readRegistry(home);
  return "projects" in read ? read.projects.find((p) => p.id === projectKey(root))?.github : undefined;
}

/**
 * The state from plan/ only, knowing whether GitHub is configured (F141-05): for the Stop hook, which runs at every
 * answer and reads no network (the user's choice, 2026-12-20).
 */
export const localState = (root: string, home?: string): State => ({ ...readState(root), github: configured(root, home) !== undefined });

/**
 * The project's state from its source (F141-04): GitHub when the registry gives the project repositories and the keychain
 * a token, else plan/. A configured GitHub that cannot be read gives plan/ with a notice saying why. `root` is the real
 * path of the project folder, as for the registry's id.
 */
export async function resolveState(root: string, sources: Sources = {}): Promise<State> {
  const repos = configured(root, sources.home);
  if (!repos) return readState(root);
  const fallback = (notice: string): State => ({ ...readState(root), notice, github: true });
  const chain = "chain" in sources ? sources.chain : keychain();
  // F155-05 (#69): no keychain is not «no token»: nothing to save here, so the notice does not ask for it.
  if (!chain) return { ...fallback(T.token.noKeychain), keychain: false };
  const secret = await token(chain);
  if (!secret) return fallback(T.github.noToken);
  try {
    return await readGitHubState(root, repos, secret, sources.get);
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    const texts = T.github.unavailable;
    return fallback(error.reason === "public" ? texts.public(repos.state) : error.reason === "budget" ? texts.budget(MAX_CALLS) : texts[error.reason]);
  }
}
