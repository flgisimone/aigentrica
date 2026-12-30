// F178-03: the text of the `coordinate` prompt. Only ids, counts, the phase file name and the issue links come from the
// plan: titles and descriptions are read by the session from the file. Pure: no files, no network, no processes.
import { isClosedPhase, isInProgress } from "./project.ts";
import { isClosedTask, readiness, type PlanPhase, type State, type Task } from "./state.ts";
import { T } from "./texts/index.ts";

export interface CoordinateOptions {
  /** The argument as written by the user. */
  phase: string | undefined;
  subagents: boolean;
  /** true in a support folder: the code is in a repository of its own. */
  code: boolean;
  /** The ids of the agents in the squad. */
  agents: ReadonlySet<string>;
}

/** What the text of a phase to run is built from. */
export interface CoordinateView {
  phase: string;
  file: string;
  source: State["source"];
  closed: number;
  total: number;
  inProgress: string[];
  ready: string[];
  waiting: { id: string; on: string[] }[];
  inReview: string[];
  blocked: string[];
  noDependsOn: boolean;
  issues: string[];
  /** GitHub only: the open tasks with no issue yet, read from plan/. */
  onlyInFile: string[];
  subagents: boolean;
  code: boolean;
  reviewer: boolean;
}

// Ids are free text in plan/: only the whole string in these forms enters the answer.
const PHASE = /^F\d{1,4}$/;
const TASK = /^F\d{1,4}-\d{1,4}$/;
const ARGUMENT = /^[Ff]\d{1,4}$/;
const REVIEWER = "AISA-12";

const fileName = (phase: PlanPhase) => (phase.file && phase.file.length <= 80 ? `plan/${phase.file}` : "plan/");

/** The phase to run, the whole answer when there is none, or how many phase ids of the README are unusable. */
function pick(state: State, asked: string | undefined): PlanPhase | string | number {
  const t = T.server.coordinate;
  const open = state.phases.filter((phase) => !isClosedPhase(phase.status));
  const good = open.filter((phase) => PHASE.test(phase.id));
  const ids = good.map((phase) => phase.id).join(", ");
  const bad = open.length - good.length;

  if (!state.phases.length) return t.noPhases;
  if (asked) {
    const valid = ARGUMENT.test(asked);
    const found = valid ? state.phases.find((phase) => phase.id.toUpperCase() === asked.toUpperCase()) : undefined;
    if (found && !PHASE.test(found.id)) return 1;
    if (found && !isClosedPhase(found.status)) return found;
    if (!ids) return bad || t.noneOpen;
    return found ? t.closedPhase(found.id, ids) : t.notFound(valid ? asked.toUpperCase() : undefined, ids);
  }
  const running = good.filter((phase) => isInProgress(phase.status));
  // A phase in progress, or the only open ones, with an id that cannot be named.
  if (open.some((phase) => !PHASE.test(phase.id) && (isInProgress(phase.status) || !ids))) return bad;
  if (running.length === 1) return running[0]!;
  return ids ? t.which(running.map((phase) => phase.id), ids) : t.noneOpen;
}

/** `problems`: the errors and contradictions of `check`. */
export function coordinateText(state: State, problems: number, { phase: asked, subagents, code, agents }: CoordinateOptions): string {
  const t = T.server.coordinate;
  if (state.github && state.source === "plan") return t.githubUnread((state.notice ?? "").replace(/\.$/, ""));
  const phase = pick(state, asked);
  // A bad id comes before the errors of check, the other answers on the phase after them.
  if (typeof phase === "number") return t.badIds(phase, "plan/README.md");
  const tasks = typeof phase === "string" ? [] : (phase.detail?.tasks ?? []);
  const bad = tasks.flatMap((task) => [task.id, ...(task.dependsOn ?? [])]).filter((id) => !TASK.test(id)).length;
  if (typeof phase !== "string" && bad) return t.badIds(bad, fileName(phase));
  if (problems) return t.errors(problems);
  if (typeof phase === "string") return phase;
  if (!tasks.length) return t.noBacklog(phase.id);

  const open = tasks.filter((task) => !isClosedTask(task));
  const departmentOf = (id: string) => id.split("-")[0]!;
  const squad = new Set([...agents].map(departmentOf));
  const missing = open.flatMap((task) => {
    const out = task.agents.filter((id) => !agents.has(id));
    const named = new Set(out.map(departmentOf));
    // `departments` holds only catalogue acronyms (ASSIGNEE), never free text.
    out.push(...task.departments.filter((code) => !squad.has(code) && !named.has(code)));
    return out.length ? [`${task.id} (${out.join(", ")})`] : [];
  });
  if (missing.length) return t.missingAgents(missing.join(", "));

  const ids = (keep: (task: Task) => boolean) => open.filter(keep).map((task) => task.id);
  return t.text({
    phase: phase.id,
    file: fileName(phase),
    source: state.source,
    closed: tasks.length - open.length,
    total: tasks.length,
    inProgress: ids((task) => task.state === "inProgress"),
    // Without the «Depends on» column every task to do is ready.
    ready: ids((task) => task.state === "todo" && readiness(task) !== "blocked"),
    waiting: open.filter((task) => readiness(task) === "blocked").map((task) => ({ id: task.id, on: task.blockedBy })),
    inReview: ids((task) => task.state === "inReview"),
    blocked: ids((task) => task.state === "blocked"),
    noDependsOn: open.some((task) => task.dependsOn === null),
    issues: state.source === "github" ? open.filter((task) => /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+$/.test(task.at.file)).map((task) => `${task.id} ${task.at.file}`) : [],
    onlyInFile: ids((task) => task.onlyInFile === true),
    subagents,
    code,
    reviewer: agents.has(REVIEWER),
  });
}
