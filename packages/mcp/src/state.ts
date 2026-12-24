// The model of the project's state (F141-02): phases, tasks, state, priority, department, dependencies and evidence,
// whatever the source. plan/ in Markdown (project.ts, `readState`) and, since F141-04, GitHub (github.ts, `resolveState`).
// `check`, the Stop hook and the panel read this model, never the source. Pure: no files and no network here.

export interface Phase {
  id: string;
  file: string | null;
  summary: string;
  status: string;
  /** F147-03 (#42, #43): false on a phase of plan/ whose milestone is not on the state repository yet; absent elsewhere. */
  milestone?: false;
}

/** The states of a backlog task (F80-01), from the optional «Stato» / «Status» column; the keys are the panel's. */
// The masculine Italian forms are accepted too («fatto»: F26 of AIgentrica's own plan wrote it before F80).
export const TASK_STATES = {
  todo: ["da fare", "to do"],
  inProgress: ["in corso", "in progress"],
  blocked: ["bloccata", "bloccato", "blocked"],
  inReview: ["in revisione", "in review"],
  done: ["fatta", "fatto", "done"],
  cancelled: ["annullata", "annullato", "cancelled"],
} as const;
export type TaskState = keyof typeof TASK_STATES;
const STATE_KEYS = Object.keys(TASK_STATES) as TaskState[];

/** The state written in a «Stato» cell, in either language; null if it is not one of TASK_STATES. */
export const taskState = (cell: string): TaskState | null =>
  STATE_KEYS.find((key) => (TASK_STATES[key] as readonly string[]).includes(cell.trim().toLowerCase())) ?? null;

/**
 * GOV-03 (F96-02): the dependencies of a task that are not done, so it is not ready; a cancelled or unknown one counts
 * as not resolved. A task «to do» is ready when this is empty, blocked by dependency otherwise; computed, never written.
 */
export const blockingDependencies = (dependsOn: readonly string[], stateOf: (id: string) => TaskState | undefined) =>
  dependsOn.filter((id) => stateOf(id) !== "done");

export interface Task {
  id: string;
  task: string;
  priority: string;
  /** true when the state is «done»: from the «Stato» column if the backlog has one, otherwise from «Fatto». */
  done: boolean;
  /** Since F80: without the column, «done» or «todo» from «Fatto». */
  state: TaskState;
  /** Department acronyms of the «Reparto» column, with those of the agents named there; empty without the column. */
  departments: string[];
  /** Agent ids named in the «Reparto» column («AISA-02»). */
  agents: string[];
  /** Since F96-05: the ids of the «Dipende da» column; null when the backlog has no such column. */
  dependsOn: string[] | null;
  /** The dependencies not done (GOV-03), from the whole plan; a task «to do» is ready when it is empty. */
  blockedBy: string[];
  /** Its «Fatto» entry has evidence in the form check accepts (GOV-08): declared, not verified. */
  evidence: boolean;
  /** F141-02: where the task is written, so `check` reports it on either source: file and line in plan/, the issue link on GitHub. */
  at: { file: string; line?: number };
  /** F141-02: the state as written when it is not one of TASK_STATES (`state` then falls back to «Fatto»); absent otherwise. */
  unknownState?: string;
}

/** GOV-03 (F96-05): «ready» or «blocked» for a task «to do» in a backlog with the «Dipende da» column, else null. */
export const readiness = (task: Pick<Task, "state" | "dependsOn" | "blockedBy">) =>
  task.state !== "todo" || task.dependsOn === null ? null : task.blockedBy.length === 0 ? "ready" : "blocked";

/** Fills `blockedBy` of `tasks` from the states of `all`, the tasks of the whole plan (the first row of an id counts). */
export function markBlocked(tasks: readonly Task[], all: readonly Task[]) {
  const states = new Map<string, TaskState>();
  for (const task of all) if (!states.has(task.id)) states.set(task.id, task.state);
  for (const task of tasks) task.blockedBy = blockingDependencies(task.dependsOn ?? [], (id) => states.get(id));
}

/** The GitHub issue of a phase (F74): optional, the panel shows it as a link and never calls GitHub. */
export interface PhaseIssue {
  /** «#12», or «owner/repo#12» when the file gives the full address. */
  label: string;
  /** null when the repository has no GitHub `origin`: the panel shows the label as text. */
  url: string | null;
}

export interface OpenPhase {
  id: string;
  title: string;
  goal: string;
  issue: PhaseIssue | null;
  status: string;
  tasks: Task[];
  criteria: string[];
}

/** A phase of the README with the content of its file (F80-02); `detail` is null without a readable file. */
export interface PlanPhase extends Phase {
  detail: OpenPhase | null;
}

/** The latest GitHub Actions run of the code repository (F141-04, F138-S9): never its actor or commit author. */
export interface Run {
  name: string;
  status: string;
  conclusion: string | null;
  branch: string;
  createdAt: string;
  url: string;
}

/** A report of `check` (F42), with its place: moved here in F141-05, so a source reports its own format problems. */
export interface Issue {
  /** Path relative to the project folder, with «/»; on GitHub the link of the issue or milestone. */
  file: string;
  /** Line (from 1), if the place is found. */
  line?: number | undefined;
  message: string;
  /** A warning (F87-02) is information: it does not make `check` fail and the Stop hook ignores it. */
  kind: "error" | "contradiction" | "warning";
}

/** The state of a project as read from one source (F141-02). `notice` is information, not an error (F35). */
export interface State {
  source: "plan" | "github";
  phases: PlanPhase[];
  notice: string | null;
  /** Since F141-04, GitHub only: the latest Actions run, null when the code repository has none. */
  run?: Run | null;
  /** F141-05: the format problems of the source that the model cannot show (GitHub labels and titles, #143). */
  problems?: Issue[];
  /** F141-05: the registry gives the project GitHub repositories, read or not: its phase files then need no backlog. */
  github?: boolean;
  /** F155-05 (#69): false when GitHub is configured but this computer has no keychain (Windows, Linux without secret-tool). */
  keychain?: false;
}
