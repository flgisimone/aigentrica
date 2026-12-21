// Deterministic validation (F42) of plan/ and audit/: it checks the shape of the files the agents write, not their
// content, and rewrites nothing. The format is the one in the package README («Format of plan/ and audit/»), the same
// the panel reads (project.ts). Two kinds of report: format errors and contradictions between two places in the
// files, for which both positions are reported without choosing which one holds. No model calls.
// Used by the `check` command (CI of this repository), the `check` MCP tool and the panel.
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { agentIds } from "./catalog.ts";
import { cellsOf } from "./cases.ts";
import { localState, resolveState } from "./github.ts";
import { approvedRevisions, listDesigns } from "./design.ts";
import { ASSIGNEE, assignees, blockingDependencies, CHECK_OUTCOME, COLUMNS, doneEntry, hasEvidence, HEADINGS, isClosedFinding, isInProgress, ISSUE_LINE, ISSUE_VALUE, linkTarget, phaseState, PRIORITY, readiness, readInside, readState, section, supersededBy, tableAt, taskState, type Issue, type PlanPhase, type State, type TaskState } from "./project.ts";
import { T } from "./texts/index.ts";

export type { Issue };

/** «plan/01-one.md:12: …», the compilers' form: editors make it clickable. */
export const formatIssue = (issue: Issue) => `${issue.file}${issue.line ? `:${issue.line}` : ""}: ${issue.message}`;

const COMPLETED = new Set(["completata", "completed"]);
const SAFE_FILE = /^[\w.-]+\.md$/;
// F69-02: where a completed phase records its checks. «Verifica» (F49) and «Esito»/«Outcome» (since F57) are older
// forms of the same section; the heading may carry a date, «## Esito (2026-12-02)».
const CHECKS_HEADING = /^## (?:Verifiche|Verifica|Checks|Esito|Outcome)\b/;

// A file that does not exist is information (missing plan, phase without a file); one that exists but cannot be read is
// an error. With the Node permission model (`--permission` without `--allow-fs-read` for the folder) a missing file
// also gives ERR_ACCESS_DENIED: whether it exists is unknown, so it is reported as unreadable (F48-02).
const isAbsent = (e: unknown) => ["ENOENT", "ENOTDIR"].includes((e as NodeJS.ErrnoException | undefined)?.code ?? "");
function why(e: unknown): string {
  const code = (e as NodeJS.ErrnoException | undefined)?.code;
  if (code === "ERR_ACCESS_DENIED") return T.check.accessDenied;
  if (code === "OUTSIDE_PROJECT") return T.check.outsideProject;
  if (code === "FILE_TOO_LARGE") return T.check.tooLarge;
  return code ?? (e instanceof Error ? e.message : String(e));
}

export { cellsOf };


/** A task with its dependencies (F96-01), checked against the whole plan; from the model since F141-02. */
interface Dependent {
  id: string;
  file: string;
  line?: number | undefined;
  dependsOn: string[];
  /** The model's state; null when the written state is not one (`unknownState`). */
  state: TaskState | null;
}

/** A phase as its row in plan/README.md says it. */
interface PhaseRow {
  id: string;
  status: string;
  line: number;
}

function checkPhaseFile(root: string, file: string, phase: PhaseRow, issues: Issue[], github: boolean) {
  const path = `plan/${file}`;
  let text: string;
  try {
    text = readInside(root, join(root, "plan", file));
  } catch (e) {
    if (isAbsent(e)) issues.push({ file: "plan/README.md", line: phase.line, message: T.check.missingPhaseFile(file, phase.id), kind: "error" });
    else issues.push({ file: path, message: T.check.unreadable(why(e)), kind: "error" });
    return;
  }
  const lines = text.split("\n");
  const error = (message: string, line?: number) => issues.push({ file: path, line, message, kind: "error" });
  if (COMPLETED.has(phaseState(phase.status))) {
    checkChecks(lines, path, phase, issues);
    checkRetrospective(text, lines, path, phase, issues);
  }
  if (!/^# .+/m.test(text)) error(T.check.noTitle);
  if (!/^\*\*(?:Obiettivo|Goal)\*\*:\s*\S/m.test(text)) error(T.check.noGoal);
  const issue = ISSUE_LINE.exec(text);
  if (issue && !ISSUE_VALUE.test(issue[1]!.trim())) error(T.check.badIssue, text.slice(0, issue.index).split("\n").length);
  const backlog = tableAt(lines, HEADINGS.backlog);
  if (backlog) checkBacklog(backlog, section(text, HEADINGS.done) ?? [], path, phase, issues);
  // F141-05: with GitHub configured the backlog is on GitHub (F139 §7.2); a backlog still in the file is checked as before.
  else if (!github) error(T.check.noBacklog);
}

/** The rows of a phase's backlog, against its «Fatto» too. */
function checkBacklog(backlog: NonNullable<ReturnType<typeof tableAt>>, done: readonly string[], path: string, phase: PhaseRow, issues: Issue[]) {
  const column = (name: RegExp) => backlog.header.findIndex((h) => name.test(h));
  // The priority is found by header: some closed phases have «Repository» or «Ruoli» in its place (F28, F29), and
  // there is no priority to check there.
  const priorityColumn = column(COLUMNS.priority);
  // F80-01: optional columns, found by header; a backlog without them is checked as before.
  const stateColumn = column(COLUMNS.state);
  const departmentColumn = column(COLUMNS.department);
  // «Stato» is compared with «Fatto» only when «Fatto» names tasks by id: a «Fatto» written as prose (F26 of
  // AIgentrica's plan) says nothing about each task, and the column alone counts. F96-03: a phase not completed with
  // the column is always compared, and each task done needs evidence in its entry (GOV-06); a completed phase keeps
  // the outcome it had, with ids in bold only.
  const completed = COMPLETED.has(phaseState(phase.status));
  const evidenceRule = stateColumn !== -1 && !completed;
  const entryOf = (id: string) => (completed ? (done.some((line) => line.includes(`**${id}**`)) ? "" : null) : doneEntry(done, id));
  const compareDone = evidenceRule || backlog.rows.some(({ cells }) => cells[0] && entryOf(cells[0]) !== null);
  const seen = new Map<string, number>();
  for (const { line, cells } of backlog.rows) {
    const report = (message: string, kind: Issue["kind"] = "error") => issues.push({ file: path, line, message, kind });
    const id = cells[0] ?? "";
    const priority = priorityColumn === -1 ? "" : (cells[priorityColumn] ?? "");
    if (!id) {
      report(T.check.taskNoId);
      continue;
    }
    const first = seen.get(id);
    if (first) report(T.check.duplicate(id, first));
    seen.set(id, line);
    if (priorityColumn !== -1 && !PRIORITY.test(priority)) report(T.check.taskPriority(id));
    const entry = entryOf(id);
    const wrong = stateColumn === -1 ? null : stateProblem(id, (cells[stateColumn] ?? "").trim(), entry, compareDone, evidenceRule);
    if (wrong) report(wrong.message, wrong.kind);
    if (departmentColumn !== -1) for (const value of unknownAssignees(cells[departmentColumn] ?? "")) report(T.check.taskAssignee(id, value));
    // Contradiction: the phase says it is completed and a P0 task has no outcome in «Done».
    if (completed && /\bP0\b/.test(priority) && entry === null) report(T.check.openP0(id, phase.id, phase.line), "contradiction");
  }
}

/** What is wrong with the «Stato» of a task, whose entry in «Fatto» is `entry` (null if there is none). */
function stateProblem(id: string, value: string, entry: string | null, compareDone: boolean, evidenceRule: boolean): Pick<Issue, "message" | "kind"> | null {
  const state = taskState(value);
  if (!state) return { message: T.check.taskState(id, value), kind: "error" };
  const inDone = entry !== null;
  // Contradiction (F80): «Stato» says done and the task is not in «Done», or the other way round.
  if (compareDone && (state === "done") !== inDone) return { message: T.check.stateDone(id, value, inDone), kind: "contradiction" };
  if (evidenceRule && state === "done" && !hasEvidence(entry ?? "")) return { message: T.check.noEvidence(id), kind: "contradiction" };
  return null;
}

/** The values of «Reparto» that are neither a department nor an agent of the catalogue. */
const unknownAssignees = (cell: string) =>
  assignees(cell).filter((value) => {
    const match = ASSIGNEE.exec(value);
    return !match || (match[2] && !agentIds().has(value));
  });

/** The states of a task that has begun: its dependencies must be done first (GOV-04). */
const STARTED = new Set<TaskState>(["inProgress", "inReview", "done"]);

/**
 * «Dipende da» (F96-01, GOV-02): every id must be a task of a backlog of the plan, not the task itself, and the
 * dependencies must not form a cycle. Each cycle is reported once, on the row of the task that closes it. F96-02: a
 * task begun before its dependencies are done is a contradiction; a cancelled dependency of a task to do is a warning.
 */
function checkDependencies(tasks: readonly Dependent[], issues: Issue[]) {
  const byId = new Map<string, Dependent>();
  for (const task of tasks) if (!byId.has(task.id)) byId.set(task.id, task);
  const edges = new Map<string, string[]>();
  for (const task of tasks) {
    for (const dep of task.dependsOn) {
      const error = (message: string) => issues.push({ file: task.file, line: task.line, message, kind: "error" });
      if (dep === task.id) error(T.check.dependsOnSelf(task.id));
      else if (!byId.has(dep)) error(T.check.dependsOnUnknown(task.id, dep));
      else edges.set(task.id, [...(edges.get(task.id) ?? []), dep]);
    }
  }
  // Depth-first search: a dependency still on the path closes a cycle.
  const finished = new Set<string>();
  const path: string[] = [];
  const visit = (id: string) => {
    path.push(id);
    for (const dep of edges.get(id) ?? []) {
      const start = path.indexOf(dep);
      if (start !== -1) {
        const task = byId.get(id)!;
        issues.push({ file: task.file, line: task.line, message: T.check.dependsOnCycle([...path.slice(start), dep].join(" → ")), kind: "error" });
      } else if (!finished.has(dep)) visit(dep);
    }
    path.pop();
    finished.add(id);
  };
  for (const id of edges.keys()) if (!finished.has(id)) visit(id);
  // GOV-03 and GOV-04 (F96-02), on the known ids only: the unknown ones are already errors.
  const stateOf = (id: string) => byId.get(id)?.state ?? undefined;
  for (const task of tasks) {
    const known = (edges.get(task.id) ?? []).filter((dep, i, all) => all.indexOf(dep) === i);
    const open = blockingDependencies(known, stateOf);
    if (open.length === 0 || task.state === null || task.state === "cancelled") continue;
    if (STARTED.has(task.state)) issues.push({ file: task.file, line: task.line, message: T.check.startedBeforeDependencies(task.id, open.join(", ")), kind: "contradiction" });
    else {
      const cancelled = open.filter((dep) => stateOf(dep) === "cancelled");
      if (cancelled.length > 0) issues.push({ file: task.file, line: task.line, message: T.check.cancelledDependency(task.id, cancelled.join(", ")), kind: "warning" });
    }
  }
}

/**
 * Contradiction (F69-02): the phase says it is completed and its checks are missing, empty or without a command between
 * backticks next to its outcome on the same line. Whether the command really ran is not knowable from the file.
 */
function checkChecks(lines: readonly string[], path: string, phase: { id: string; line: number }, issues: Issue[]) {
  const starts = lines.flatMap((line, i) => (CHECKS_HEADING.test(line.trim()) ? [i] : []));
  const body = starts.flatMap((start) => {
    const end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
    return lines.slice(start + 1, end === -1 ? undefined : end);
  });
  if (body.some((line) => /`[^`]+`/.test(line) && CHECK_OUTCOME.test(line))) return;
  const message = starts.length === 0 ? T.check.noChecks(phase.id, phase.line) : T.check.checksNoOutcome(phase.id, phase.line);
  issues.push({ file: path, line: starts[0] === undefined ? undefined : starts[0] + 1, message, kind: "contradiction" });
}

/**
 * Contradiction (F72-02): the phase says it is completed and its retrospective is there but empty, only the template
 * comment. A phase without the section is not reported: the phases closed before F72 do not have it.
 */
function checkRetrospective(text: string, lines: readonly string[], path: string, phase: { id: string; line: number }, issues: Issue[]) {
  const body = section(text, HEADINGS.retrospective);
  if (!body || body.join("\n").replace(/<!--[\s\S]*?-->/g, "").trim()) return;
  const wanted = new Set(HEADINGS.retrospective.map((h) => `## ${h}`));
  const line = lines.findIndex((l) => wanted.has(l.trim())) + 1;
  issues.push({ file: path, line, message: T.check.emptyRetrospective(phase.id, phase.line), kind: "contradiction" });
}

// F72-03: the optional «Stato»/«Status» column of the decisions; «sostituita da «Tema»» must name a topic of the table.

function checkDecisions(lines: readonly string[], issues: Issue[]) {
  const table = tableAt(lines, HEADINGS.decisions);
  const status = table?.header.findIndex((h) => /^(stato|status)$/i.test(h)) ?? -1;
  if (!table || status === -1) return;
  const topics = new Set(table.rows.map(({ cells }) => cells[0] ?? ""));
  for (const { line, cells } of table.rows) {
    const target = supersededBy(cells[status] ?? "");
    if (target !== undefined && !topics.has(target)) {
      issues.push({ file: "plan/README.md", line, message: T.check.supersededUnknown(cells[0] ?? "", target), kind: "error" });
    }
  }
}

function checkPlan(root: string, issues: Issue[], github: boolean) {
  let readme: string;
  try {
    readme = readInside(root, join(root, "plan", "README.md"));
  } catch (e) {
    // A missing plan is information for the panel (F35), not a format error.
    if (!isAbsent(e)) issues.push({ file: "plan/README.md", message: T.check.unreadable(why(e)), kind: "error" });
    return;
  }
  const lines = readme.split("\n");
  checkDecisions(lines, issues);
  const rows = tableAt(lines, HEADINGS.phases)?.rows;
  if (!rows) return issues.push({ file: "plan/README.md", message: T.check.noPhases, kind: "error" });
  const seen = new Map<string, number>();
  // F87-02: more phases in progress are allowed, with a warning that names the one the panel shows.
  const inProgress = rows.filter(({ cells }) => cells[0] && isInProgress(cells[3] ?? ""));
  if (inProgress.length > 1) {
    const ids = inProgress.map(({ cells }) => cells[0]!);
    issues.push({ file: "plan/README.md", line: inProgress[1]!.line, message: T.check.manyInProgress(ids.join(", "), ids[0]!), kind: "warning" });
  }
  for (const { line, cells } of rows) {
    const [id = "", fileCell = "", , status = ""] = cells;
    const error = (message: string) => issues.push({ file: "plan/README.md", line, message, kind: "error" });
    if (!id) {
      error(T.check.phaseNoId);
      continue;
    }
    const first = seen.get(id);
    if (first) error(T.check.duplicate(id, first));
    seen.set(id, line);
    if (!status) error(T.check.phaseNoStatus(id));
    const target = linkTarget(fileCell);
    if (!target) continue;
    if (!SAFE_FILE.test(target) || target === "README.md") {
      error(T.check.badLink(target, id));
      continue;
    }
    checkPhaseFile(root, target, { id, status, line }, issues, github);
  }
}

/**
 * The rules on the model (F141-02), the same whatever the source: the dependencies and, since F141-05 (#143), a task id
 * used in two places. A phase or a task without an id is left out, as the format checks report it. Every id counts,
 * also in a backlog without the column.
 */
export function checkState(state: State): Issue[] {
  const issues: Issue[] = [];
  const all = state.phases
    .filter((phase) => phase.id)
    .flatMap((phase) => phase.detail?.tasks ?? [])
    .filter((task) => task.id);
  // The same id twice in one phase file is reported by checkPhaseFile with its line; here the id in another file or issue.
  const first = new Map<string, string>();
  for (const task of all) {
    const at = first.get(task.id);
    if (at === undefined) first.set(task.id, task.at.file);
    else if (at !== task.at.file) issues.push({ file: task.at.file, line: task.at.line, message: T.check.duplicateIn(task.id, at), kind: "error" });
  }
  const tasks = all.map((task): Dependent => ({ id: task.id, file: task.at.file, line: task.at.line, dependsOn: task.dependsOn ?? [], state: task.unknownState === undefined ? task.state : null }));
  checkDependencies(tasks, issues);
  return issues;
}

// The schema of a findings file, on keys already brought to one language (normalize): Italian (rilievi, agente,
// titolo, priorita, stato, evidenza), English (findings, agent, title, priority, status, evidence) and the design
// department's format (observations). An extra field is not an error: every role has its own. `file` and `where`
// (dove) are optional: the eval reports (F60) give them to match a finding with a defect of the case.
const nonEmpty = z.string().trim().min(1);
// F63: an agent challenges another agent's finding with contrary evidence; the director of the department that issued
// the finding proposes the outcome, the user confirms. A decided challenge says who decided it.
const OPEN_CHALLENGE = /^(aperta|open)$/i;
const DECIDED_CHALLENGE = /^(accolta|accepted|respinta|rejected)$/i;
const ChallengeSchema = z
  .object({
    by: nonEmpty,
    evidence: z.unknown().refine((value) => !isEmpty(value)),
    status: z.string().refine((status) => OPEN_CHALLENGE.test(status) || DECIDED_CHALLENGE.test(status)),
    decided_by: z.string().nullish(),
    reason: z.string().nullish(),
  })
  .refine((c) => !DECIDED_CHALLENGE.test(c.status) || !isEmpty(c.decided_by), { path: ["decided_by"] });
export const FindingSchema = z.object({
  id: nonEmpty,
  title: nonEmpty,
  priority: z.string().regex(PRIORITY),
  status: z.string().nullish(),
  evidence: z.unknown(),
  file: z.string().nullish(),
  where: z.string().nullish(),
  challenges: z.array(ChallengeSchema).nullish(),
});
const AuditSchema = z.object({ agent: nonEmpty, findings: z.array(FindingSchema) });
export type AuditFinding = z.infer<typeof FindingSchema>;

/** The field name in both formats, for the messages: «titolo/title». */
export const FIELD_NAMES: Record<string, string> = {
  agent: "agente/agent",
  findings: "rilievi/findings/observations",
  id: "id",
  title: "titolo/title",
  priority: "priorita/priority",
  status: "stato/status",
  challenges: "contestazioni/challenges",
  by: "da/by",
  evidence: "evidenza/evidence",
  decided_by: "deciso_da/decided_by",
  reason: "motivo/reason",
};

export function normalize(data: unknown): unknown {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return data;
  const record = data as Record<string, unknown>;
  const list = record.rilievi ?? record.findings ?? record.observations;
  return {
    agent: record.agente ?? record.agent,
    findings: Array.isArray(list)
      ? list.map((item) => {
          if (typeof item !== "object" || item === null) return item;
          const r = item as Record<string, unknown>;
          const challenges = r.contestazioni ?? r.challenges;
          return {
            id: r.id,
            title: r.titolo ?? r.title,
            priority: r.priorita ?? r.priority,
            status: r.stato ?? r.status,
            evidence: r.evidenza ?? r.evidenze ?? r.evidence,
            file: r.file,
            where: r.dove ?? r.where,
            challenges: Array.isArray(challenges)
              ? challenges.map((item) => {
                  if (typeof item !== "object" || item === null) return item;
                  const c = item as Record<string, unknown>;
                  return { by: c.da ?? c.by, evidence: c.evidenza ?? c.evidence, status: c.stato ?? c.status, decided_by: c.deciso_da ?? c.decided_by, reason: c.motivo ?? c.reason };
                })
              : challenges,
          };
        })
      : list,
  };
}

const isEmpty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.every(isEmpty)) ||
  (typeof value === "object" && !Array.isArray(value) && Object.values(value).every(isEmpty));

/** Evidence in one short line, for the messages that put two positions side by side. */
// ponytail: cut at 120 characters; the file and line of the finding lead to the full text.
const brief = (value: unknown): string => {
  const text = (typeof value === "string" ? value : (JSON.stringify(value) ?? "")).replace(/\s+/g, " ").trim() || "—";
  return text.length > 120 ? `${text.slice(0, 119)}…` : text;
};

/** The line of the `nth` (from 0) occurrence of the finding id, to bring the editor to the place. */
const lineOf = (text: string, id: string, nth = 0) => {
  const lines = text.split("\n").flatMap((line, i) => (line.includes(`"${id}"`) ? [i + 1] : []));
  return lines[nth];
};

/** Where a finding id appears first, for the contradictions between files. */
type FirstSeen = Map<string, { file: string; line?: number | undefined; finding: AuditFinding }>;

function checkAudit(root: string, issues: Issue[]) {
  const audit = join(root, "audit");
  let folders: string[];
  try {
    folders = readdirSync(audit, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  } catch (e) {
    if (!isAbsent(e)) issues.push({ file: "audit", message: T.check.unreadable(why(e)), kind: "error" });
    return;
  }
  const byId: FirstSeen = new Map();
  for (const folder of folders) {
    let names: string[];
    try {
      names = readdirSync(join(audit, folder)).filter((n) => n.endsWith(".json")).sort();
    } catch (e) {
      issues.push({ file: `audit/${folder}`, message: T.check.unreadable(why(e)), kind: "error" });
      continue;
    }
    for (const name of names) checkAuditFile(root, `audit/${folder}/${name}`, byId, issues);
  }
}

function checkAuditFile(root: string, file: string, byId: FirstSeen, issues: Issue[]) {
  const error = (message: string, line?: number) => issues.push({ file, line, message, kind: "error" });
  let text: string;
  let data: unknown;
  try {
    text = readInside(root, join(root, file));
  } catch (e) {
    return error(T.check.unreadable(why(e)));
  }
  try {
    data = normalize(JSON.parse(text));
  } catch (e) {
    // ponytail: the line only when JSON.parse's message gives it («line 3 column 2»); Node 26's «Unexpected token»
    // and «Unexpected end» do not. Computing it ourselves needs a parser: only if a project needs it.
    const line = /\(line (\d+) column \d+\)/.exec(e instanceof Error ? e.message : "")?.[1];
    return error(T.check.badJson, line === undefined ? undefined : Number(line));
  }
  const parsed = AuditSchema.safeParse(data);
  if (!parsed.success) {
    const list = (data as { findings?: unknown[] } | undefined)?.findings;
    for (const { path } of parsed.error.issues) {
      const { id, field, line } = badField(path, list, text);
      error(T.check.badField(id, field), line);
    }
    return;
  }
  const seen = new Map<string, number>();
  for (const finding of parsed.data.findings) {
    const count = seen.get(finding.id) ?? 0;
    const line = lineOf(text, finding.id, count);
    if (count > 0) error(T.check.duplicateFinding(finding.id), line);
    seen.set(finding.id, count + 1);
    checkFinding(finding, { file, line }, byId, issues);
  }
}

/** The finding, field and line of a problem of the schema at `path`: the id is empty for a field of the whole file. */
function badField([top, index, field, nth, sub]: readonly PropertyKey[], findings: unknown[] | undefined, text: string): { id: string; field: string; line?: number | undefined } {
  const name = (key: unknown) => FIELD_NAMES[String(key)] ?? String(key ?? "");
  if (top !== "findings" || typeof index !== "number") return { id: "", field: name(top) };
  const raw = findings?.[index] as { id?: unknown } | undefined;
  return {
    id: typeof raw?.id === "string" && raw.id ? raw.id : `#${index + 1}`,
    // A challenge field: «contestazioni/challenges 1 deciso_da/decided_by».
    field: typeof nth === "number" ? `${name(field)} ${nth + 1} ${name(sub)}` : name(field),
    line: typeof raw?.id === "string" ? lineOf(text, raw.id) : undefined,
  };
}

/** The contradictions of a finding: closed without evidence or while challenged, and different from the first with its id. */
function checkFinding(finding: AuditFinding, at: { file: string; line: number | undefined }, byId: FirstSeen, issues: Issue[]) {
  const contradiction = (message: string) => issues.push({ ...at, message, kind: "contradiction" });
  if (finding.status && isClosedFinding(finding.status)) {
    if (isEmpty(finding.evidence)) contradiction(T.check.closedNoEvidence(finding.id));
    const open = (finding.challenges ?? []).filter((challenge) => OPEN_CHALLENGE.test(challenge.status));
    for (const challenge of open) contradiction(T.check.closedChallenged(finding.id, challenge.by, brief(finding.evidence), brief(challenge.evidence)));
  }
  const first = byId.get(finding.id);
  if (!first) {
    byId.set(finding.id, { ...at, finding });
    return;
  }
  if (first.file === at.file) return;
  const differs = (["title", "priority", "status"] as const).filter((key) => (first.finding[key] ?? "") !== (finding[key] ?? ""));
  if (differs.length === 0) return;
  const where = `${first.file}${first.line ? `:${first.line}` : ""}`;
  contradiction(T.check.sameIdDiffers(finding.id, where, differs.map((k) => FIELD_NAMES[k]!).join(", ")));
}

/**
 * F121-09: the Design Studio's screens against the plan, only warnings (work in progress, not errors). A folder of
 * design/ without a valid design.json is not reported: it may be the project's own, and the panel shows the broken ones.
 */
function checkDesign(root: string, issues: Issue[]) {
  for (const view of listDesigns(root)) {
    if (!("design" in view)) continue;
    const { design } = view;
    const warn = (message: string) => issues.push({ file: `design/${view.id}/design.json`, message, kind: "warning" });
    const screens = Object.entries(design.screens);
    if (design.planned) {
      const planned = new Set(design.planned.map((p) => p.id));
      for (const [key, screen] of screens) if (!planned.has(key) && !screen.extra) warn(T.check.designOffPlan(key));
      for (const p of design.planned) if (!design.screens[p.id]?.revisions.length) warn(T.check.designNoRevision(p.id, p.route));
    }
    // The planned screens never stored are already reported above.
    if (design.implementation) for (const key of approvedRevisions(design).missing) if (design.screens[key]) warn(T.check.designNotApproved(key));
  }
}

/**
 * Checks plan/, audit/ and design/ of `root` (the project folder, already resolved with realpath), with the state from
 * `state`: plan/ by default, from resolveState for `check` (F141-05). The problems of its source come first.
 */
export function checkProject(root: string, state: State = readState(root)): Issue[] {
  const issues: Issue[] = [];
  checkPlan(root, issues, state.github === true);
  issues.push(...(state.problems ?? []), ...checkState(state));
  checkAudit(root, issues);
  checkDesign(root, issues);
  return issues;
}

/** true if there are errors or contradictions: warnings alone do not count (F87-02). */
export const hasProblems = (issues: readonly Issue[]) => issues.some((i) => i.kind !== "warning");

/** The result text for the command and the tool: «no problems» or the reports, errors first, warnings last. */
/**
 * The tasks ready and waiting for dependencies (F96-05, GOV-05), from the same model as the panel (`readAllPhases`), so
 * the two lists coincide; nothing when no backlog has the «Dipende da» column.
 */
function readinessLines(phases: readonly PlanPhase[]): string[] {
  const tasks = phases.flatMap((phase) => phase.detail?.tasks ?? []);
  const ready = tasks.filter((task) => readiness(task) === "ready").map((task) => task.id);
  const waiting = tasks.filter((task) => readiness(task) === "blocked");
  return [
    ...(ready.length ? [T.check.ready(ready.length, ready.join(", "))] : []),
    ...(waiting.length ? [T.check.waiting(waiting.length), ...waiting.map((task) => `- ${T.check.waitingFor(task.id, task.blockedBy.join(", "))}`)] : []),
  ];
}

export function checkText(issues: readonly Issue[], state: Pick<State, "phases" | "notice" | "github"> = { phases: [], notice: null }): string {
  // F141-05: only why a configured GitHub was not read; plan/'s own notices (no plan) are the panel's (F35).
  const notice = state.github ? state.notice : null;
  const errors = issues.filter((i) => i.kind === "error");
  const contradictions = issues.filter((i) => i.kind === "contradiction");
  const warnings = issues.filter((i) => i.kind === "warning");
  const block = (title: string, list: readonly Issue[]) => (list.length ? [title, ...list.map((i) => `- ${formatIssue(i)}`)] : []);
  return [
    // F141-05: why the state is read from plan/ although GitHub is configured; information, as in the panel (F35).
    ...(notice ? [notice] : []),
    ...(hasProblems(issues) ? [] : [T.check.ok]),
    ...block(T.check.errors(errors.length), errors),
    ...block(T.check.contradictions(contradictions.length), contradictions),
    ...block(T.check.warnings(warnings.length), warnings),
    ...readinessLines(state.phases),
  ].join("\n");
}

// The three parts of the handover (F41-05), in Italian or in English, whatever the server language.
const HANDOFF_PARTS = [
  ["outcome", /\b(esito|outcome)\b/i],
  ["findings", /\b(rilievi|findings)\b/i],
  ["questions", /\b(domande|questions)\b/i],
] as const;

/** The handover parts missing from a report: the report tool says so, but saves the text anyway. */
export function missingHandoff(summary: string): ("outcome" | "findings" | "questions")[] {
  return HANDOFF_PARTS.filter(([, pattern]) => !pattern.test(summary)).map(([part]) => part);
}

// ponytail: at most 10 contradictions in the hook's reason, so a project with many does not flood the context; the
// count says how many there are and `check` run by hand lists them all.
const HOOK_MAX = 10;

/**
 * The Stop hook (F73-02): with contradictions in plan/ or audit/ it asks Claude Code not to close the answer, with the
 * reason the model reads. Only once (`stopHookActive`: Claude Code is already going on because of a Stop hook), since a
 * contradiction may not be solvable in that turn. Format errors do not block: `check` by hand and CI report them.
 * Since F96-04 the contradictions of dependencies and evidence (GOV-04, GOV-06) too; warnings never.
 */
export function stopDecision(issues: readonly Issue[], stopHookActive: boolean): string | null {
  const contradictions = issues.filter((i) => i.kind === "contradiction");
  if (stopHookActive || contradictions.length === 0) return null;
  const lines = contradictions.slice(0, HOOK_MAX).map((i) => `- ${formatIssue(i)}`);
  const more = contradictions.length > HOOK_MAX ? [T.check.hookMore(contradictions.length - HOOK_MAX)] : [];
  return JSON.stringify({ decision: "block", reason: [T.check.hookReason(contradictions.length), ...lines, ...more].join("\n") });
}

/**
 * `check --hook`: reads Claude Code's Stop input on stdin and prints the decision, if any. The folder is the one given,
 * else the project's (CLAUDE_PROJECT_DIR, then the input's cwd): no shell variable in the command, which stays the same
 * in sh, PowerShell and cmd. Always exit 0: a failure (unreadable input, missing folder) never blocks the answer.
 */
function runHook(dir: string | undefined): number {
  try {
    const input: unknown = process.stdin.isTTY ? {} : JSON.parse(readFileSync(0, "utf8") || "{}");
    const { cwd, stop_hook_active } = (typeof input === "object" && input !== null ? input : {}) as { cwd?: unknown; stop_hook_active?: unknown };
    const root = realpathSync(dir ?? process.env.CLAUDE_PROJECT_DIR ?? (typeof cwd === "string" ? cwd : "."));
    // F141-05: plan/ only, no network at every answer (the user's choice, 2026-12-20); `check` reads GitHub.
    const decision = stopDecision(checkProject(root, localState(root)), stop_hook_active === true);
    if (decision) process.stdout.write(`${decision}\n`);
  } catch {
    // Nothing to print: the answer closes as it would without the hook.
  }
  return 0;
}

/** The `aigentrica-mcp check [folder] [--hook]` command: prints the reports; 1 with errors or contradictions, else 0. */
export async function runCheck(args: string[]): Promise<number> {
  let dir: string;
  try {
    // The server already read --lang at startup; here it is just accepted.
    const { positionals, values } = parseArgs({ args, options: { lang: { type: "string" }, hook: { type: "boolean" } }, allowPositionals: true });
    if (positionals.length > 1) throw new Error("troppe cartelle");
    if (values.hook) return runHook(positionals[0]);
    dir = positionals[0] ?? ".";
  } catch {
    process.stderr.write(`${T.check.usage}\n`);
    return 2;
  }
  let root: string;
  try {
    root = realpathSync(dir);
  } catch (e) {
    process.stderr.write(`${isAbsent(e) ? T.check.noDir(dir) : `${dir}: ${T.check.unreadable(why(e))}`}\n`);
    return 2;
  }
  // F141-05: the state from its source, GitHub when configured, else plan/ with the notice of why.
  const state = await resolveState(root);
  const issues = checkProject(root, state);
  process.stdout.write(`${checkText(issues, state)}\n`);
  return hasProblems(issues) ? 1 : 0;
}

