// Reading the user's project for the panel: phases and backlog from plan/, findings from plan/ and audit/, git status.
// The format is the one `init` creates (init.ts), described in guides/en/reference/plan-format.md. Reading happens only inside plan/ and
// audit/ of the project folder: symbolic links leading out are refused and every file has a size limit.
// A missing or malformed file is skipped, never an error that stops the panel: since F42 the validator reports it (check.ts).
// Since F35 a plan that is missing or has no phases yet (project under way, `init --existing`) is information in `notice`, not a problem.
// Since F32 the format exists in Italian and in English (starter/it/ and starter/en/): headings, statuses and audit keys
// are read in both languages, whatever the server's.
import { execFile } from "node:child_process";
import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { T } from "./texts/index.ts";
import { citedIn, reconcile, type Cited, type Entry } from "./findings.ts";
import { markBlocked, taskState, type OpenPhase, type Issue, type Phase, type PhaseIssue, type PlanPhase, type State, type Task } from "./state.ts";

export * from "./state.ts";

/** One entry of the optional «Reparto» / «Department» column (F80-01): a department acronym or an agent id. */
export const ASSIGNEE = /^(AIBPD|AICA|AIPCA|AISA|AIWDA)(?:-(\d{2}))?$/;
/** The entries of a «Reparto» or «Dipende da» cell, separated by commas; «—» or an empty cell is none. */
export const assignees = (cell: string) => cell.split(",").map((part) => part.trim()).filter((part) => part !== "" && !/^[-—–]$/.test(part));

/** The column of a backlog header, by name in either language; -1 if absent. «Dipende da» since F96-01 (GOV-01). */
export const COLUMNS = {
  priority: /^(priorità|priority)$/i,
  state: /^(stato|status)$/i,
  department: /^(reparto|department)$/i,
  dependsOn: /^(dipende da|depends on)$/i,
} as const;

export interface Finding {
  id: string;
  title: string;
  /** «P0»…«P3», or "" if the text does not say it. */
  priority: string;
  department: string | null;
  /** The phase («F13») or the audit with the file («2026-11-15-mcp/sec-release.json»). */
  source: string;
  /** As the file writes it; `state` is what it means. */
  status: string | null;
  /** Of its issue when it has one on the state repository (F172, R24), else of the file. */
  state: FindingState;
  /** The phases that list it too: with an audit it is one row (F172, contract §3). */
  phases?: string[];
  /** Why it is not matched with GitHub: its id is in more than one place, none a copy, or it cites more than one issue. */
  unmatched?: "repeated" | "cites";
  /** Its issue on the state repository. */
  onGitHub?: { number: number; url: string };
  /** What the file says, when GitHub says something else. */
  fileState?: FindingState;
}

export interface GitState {
  branch: string;
  /** File tracciati con modifiche. */
  changed: number;
  /** New files not yet added to git. */
  untracked: number;
}

/** The code repository of a support folder (F65): `aigentrica.json` at the root names it. */
export interface CodeLink {
  /** The code folder, resolved with realpath. */
  path: string;
  git: GitState | null;
}

export interface Project {
  name: string;
  git: GitState | null;
  /** null without `aigentrica.json`: the plan and the code are in the same folder, as before F65. */
  code: CodeLink | null;
  /** Information when `aigentrica.json` exists but cannot be used: the server goes on as without it. */
  codeNotice: string | null;
  phases: Phase[];
  openPhase: OpenPhase | null;
  findings: Finding[];
  /** Information, not an error (F35): the plan is missing or has no phases yet, with the ways to create it. */
  notice: string | null;
}

const MAX_FILE_BYTES = 1_000_000;
const DEPARTMENT = /\b(AIBPD|AICA|AIPCA|AISA|AIWDA)\b/;
export const PRIORITY = /\bP[0-3]\b/;
/** A phase completed or on hold («sospesa», «on hold», F87-02): not open, the panel does not show it as the current one. */
export const isClosedPhase = (status: string) => /^(completata|completed|sospesa|suspended|on hold)\b/i.test(status.trim());
/** A phase written «in corso» / «in progress» (F87-01). */
export const isInProgress = (status: string) => /^(in corso|in progress)\b/i.test(status.trim());

/**
 * The phase the panel and `status` show (F87-01): the one of `taskId` (the last backlog task of the session, «F87-01»
 * belongs to «F87») if it is not closed, else the first in progress, else the first not closed, in the table order.
 */
export function pickOpenPhase<P extends Pick<Phase, "id" | "status">>(phases: readonly P[], taskId?: string): P | undefined {
  const notClosed = phases.filter((phase) => !isClosedPhase(phase.status));
  return (
    (taskId ? notClosed.find((phase) => phase.id !== "" && taskId.startsWith(`${phase.id}-`)) : undefined) ??
    notClosed.find((phase) => isInProgress(phase.status)) ??
    notClosed[0]
  );
}
/** The first word of a phase status, in lowercase: «completata (0.10.0)» is «completata» (F46-UX-01). */
export const phaseState = (status: string) => /^\p{L}+/u.exec(status.trim().toLowerCase())?.[0] ?? "";
/** The states of a finding, GitHub's own for an issue (F172, R18): the one list, for check, the server and the agents' rules. */
export const FINDING_STATES = ["open", "completed", "not_planned", "duplicate"] as const;
export type FindingState = (typeof FINDING_STATES)[number];
const LEADING_STATE = new RegExp(`^(${FINDING_STATES.join("|")})(?![\\p{L}\\p{N}_-])`, "iu");
// Before F172 a finding was closed when its text (phases) or status (audits) said «risolto» or «chiuso», in any gender
// and number, and not «non risolto» (in English «resolved» or «closed», not «not resolved»): it is `completed` (R21).
const CLOSED_FINDING = [/(?<!\bnon )\b(risolt|chius)[oaie]\b/i, /(?<!\bnot )\b(resolved|closed)\b/i];

/**
 * The state a finding's text means (aigentrica-state docs/f172-contratto.md §1), first match wins; `problem` is what
 * check warns about: «extra» text after a state of the list, or a status that is «unknown» and counts as open.
 */
export function findingState(text: string | null | undefined): { state: FindingState; problem?: "extra" | "unknown" } {
  const written = (text ?? "").trim();
  if (!written) return { state: "open" };
  const leading = LEADING_STATE.exec(written)?.[1];
  if (leading) return { state: leading.toLowerCase() as FindingState, ...(leading.length < written.length ? { problem: "extra" as const } : {}) };
  return CLOSED_FINDING.some((pattern) => pattern.test(written)) ? { state: "completed" } : { state: "open", problem: "unknown" };
}

/** The id a phase finding starts with, in bold (F172, R26): «F164-R1» or the finding's own, «CR-158-01»; never a task's. */
const PHASE_FINDING = /^\*\*(?!F\d{1,4}-\d{1,4}\*\*)([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-[A-Z]*\d+)\*\*\s*(?:\(([^)]*)\))?\s*:?\s*/;

/** One item of «Rilievi aperti»: «**F164-R1** (P3, AISA, not_planned): text»; the state in brackets wins over the words of the text. */
export function phaseFinding(item: string): Pick<Finding, "id" | "title" | "state"> {
  const match = PHASE_FINDING.exec(item);
  const words = CLOSED_FINDING.some((pattern) => pattern.test(item)) ? "completed" : "open";
  if (!match) return { id: "", title: item, state: words };
  const parts = (match[2] ?? "").split(",").map((part) => part.trim());
  const written = FINDING_STATES.find((state) => parts.some((part) => part.toLowerCase() === state));
  // Brackets that say something else too stay in the title: nothing of the text is lost.
  const known = parts.every((part) => part === "" || /^P[0-3]$/.test(part) || ASSIGNEE.test(part) || part.toLowerCase() === written);
  return { id: match[1]!, title: known ? item.slice(match[0].length) : item.slice(item.indexOf("(")), state: written ?? words };
}

/** The items of a phase's «Rilievi aperti», closed ones too, without «none». */
export const findingItems = (text: string) => bullets(section(text, HEADINGS.findings) ?? []).filter((item) => !/^(nessuno|none)\b/i.test(item));

/** The headings of the plan sections, in Italian and in English. */
export const HEADINGS = {
  phases: ["Fasi", "Phases"],
  backlog: ["Backlog"],
  done: ["Fatto", "Done"],
  criteria: ["Criteri di accettazione", "Acceptance criteria"],
  findings: ["Rilievi aperti", "Open findings"],
  retrospective: ["Retrospettiva", "Retrospective"],
  decisions: ["Decisioni", "Decisions"],
  proposals: ["Proposte da confermare", "Proposte da confermare all'apertura", "Proposals to confirm", "Proposals to confirm at opening"],
} as const;

/** «sostituita da «Tema»» / «superseded by «Topic»» in the «Stato» column of the decisions (F72-03): group 1 is the topic. */
export const SUPERSEDED = /^(?:sostituita da|superseded by)\s+(.+)$/i;
const unquote = (text: string) => text.replace(/^[«"`]+|[»"`]+$/g, "").trim();
/** The topic a decision status says it was superseded by, or undefined. */
export const supersededBy = (status: string) => {
  const target = SUPERSEDED.exec(status.trim())?.[1];
  return target === undefined ? undefined : unquote(target);
};

/** Reads a text file under `root`, refusing symbolic links that lead out and files that are too large. */
export function readInside(root: string, path: string): string {
  const real = realpathSync(path);
  // check.ts translates the codes into the server language.
  if (!real.startsWith(root + sep)) throw Object.assign(new Error("outside the project folder"), { code: "OUTSIDE_PROJECT" });
  if (statSync(real).size > MAX_FILE_BYTES) throw Object.assign(new Error("file troppo grande"), { code: "FILE_TOO_LARGE" });
  return readFileSync(real, "utf8");
}

/** The lines of a «## Heading» section (one of the given headings), up to the next section of the same level. */
export function section(markdown: string, heading: string | readonly string[]): string[] | null {
  const lines = markdown.split("\n");
  const wanted = new Set((typeof heading === "string" ? [heading] : heading).map((h) => `## ${h}`));
  const start = lines.findIndex((line) => wanted.has(line.trim()));
  if (start === -1) return null;
  const end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
  return lines.slice(start + 1, end === -1 ? undefined : end);
}

// The outcome of a command: passed or failed, a count «253/253» or «82 test», the Code Reviewer's outcome (F69-02).
// ponytail: words in Italian and English only, like the headings; another language needs its own words here.
const CHECK_OUTCOME = /\b(?:verd[ei]|green|superat[oiae]|passat[oiae]|passano|passa|passed|pass|fallit[oiae]|fallisc(?:e|ono)|failed|fail|ok|APPROVE|REQUEST_CHANGES|COMMENT|\d+\s*\/\s*\d+|\d+ (?:test|tests|passed|passati))\b/i;
// F96-03 (GOV-06): the evidence of a task done, in its «Fatto» entry: a commit between backticks, a file of the audit
// evidence, or a command between backticks with its outcome on the same line (as in the checks).
const COMMIT = /`[0-9a-f]{7,40}`/;
/** A command between backticks and, after an arrow, what it answered: «`gh repo view` → PRIVATE» (#63). */
const COMMAND_RESULT = /`[^`]+`\s*(?:→|->)\s*[^\s→]/;
const EVIDENCE_FILE = /\baudit\/[^/\s`]+\/(?:evidenze|evidence)\//;
/** The line has a command between backticks with its outcome. */
export const hasOutcome = (line: string) => COMMAND_RESULT.test(line) || (/`[^`]+`/.test(line) && CHECK_OUTCOME.test(line));
export const hasEvidence = (entry: string) => COMMIT.test(entry) || EVIDENCE_FILE.test(entry) || entry.split("\n").some(hasOutcome);

/**
 * The «Fatto» entry of a task (F96-03, GOV-07): the line that names it in bold, «**F1-01**», or starts with «- F1-01:»,
 * with the lines that continue it up to the next top-level item; null if «Fatto» does not name it.
 */
export function doneEntry(done: readonly string[], id: string): string | null {
  const start = done.findIndex((line) => line.includes(`**${id}**`) || (/^\s*[-*]\s+(\S+?)\s*:/.exec(line)?.[1] === id));
  if (start === -1) return null;
  let end = start + 1;
  while (end < done.length && done[end]!.trim() !== "" && !/^[-*]\s/.test(done[end]!)) end++;
  return done.slice(start, end).join("\n");
}

/** The cell separator: a «|» without the backslash, which in GFM keeps it in the cell (`it\\|en`). */
export const CELL = /(?<!\\)\|/;

/** The first Markdown table among `lines`: header and data rows, without the separator. */
export function table(lines: readonly string[]): { header: string[]; rows: string[][] } {
  const rows = lines
    .filter((line) => line.trim().startsWith("|"))
    .map((row) => row.trim().replace(/^\||\|$/g, "").split(CELL).map((cell) => cell.replaceAll("\\|", "|").trim()));
  return { header: rows[0] ?? [], rows: rows.slice(2) };
}

/** The table of a «## Heading» section with the line (1-based) of each data row, for messages that point to the row. */
export function tableAt(lines: readonly string[], headings: readonly string[]): { header: string[]; rows: { line: number; cells: string[] }[] } | null {
  const wanted = new Set(headings.map((h) => `## ${h}`));
  const start = lines.findIndex((line) => wanted.has(line.trim()));
  if (start === -1) return null;
  const rows: { line: number; cells: string[] }[] = [];
  for (let i = start + 1; i < lines.length && !lines[i]!.startsWith("## "); i++) {
    if (lines[i]!.trim().startsWith("|")) rows.push({ line: i + 1, cells: lines[i]!.trim().replace(/^\||\|$/g, "").split(CELL).map((cell) => cell.replaceAll("\\|", "|").trim()) });
  }
  return { header: rows[0]?.cells ?? [], rows: rows.slice(2) };
}

/** The data rows of the first Markdown table among `lines`, without header and separator. */
export const tableRows = (lines: readonly string[]) => table(lines).rows;

/** The top-level items of a bulleted list. */
export function bullets(lines: readonly string[]): string[] {
  return lines.filter((line) => line.startsWith("- ")).map((line) => line.slice(2).trim());
}

export const linkTarget = (cell: string) => /\]\(([^)]+)\)/.exec(cell)?.[1] ?? null;
/** The «**Issue**: …» line of a phase file (F74): its value, checked by check.ts. */
export const ISSUE_LINE = /^\*\*Issue\*\*:[ \t]*(.*)$/m;
/** The accepted values: «#12» or the full address of a GitHub issue. */
export const ISSUE_VALUE = /^(?:#(\d+)|https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+))$/;
// An `origin` on GitHub over HTTPS (credentials before «@» are dropped, the address is rebuilt) or SSH.
export const GITHUB_REMOTE = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/;

function readIssue(text: string): PhaseIssue | null {
  const match = ISSUE_VALUE.exec(ISSUE_LINE.exec(text)?.[1]?.trim() ?? "");
  if (!match) return null;
  const [value, number, repo, repoNumber] = match;
  return number ? { label: `#${number}`, url: null } : { label: `${repo}#${repoNumber}`, url: value };
}

const priorityOf = (text: string) => PRIORITY.exec(text)?.[0] ?? "";

function readPhases(root: string, plan: string, notice: (text: string) => void): Phase[] {
  let readme: string;
  try {
    readme = readInside(root, join(plan, "README.md"));
  } catch {
    notice(T.project.noPlan);
    return [];
  }
  const phasesSection = section(readme, HEADINGS.phases);
  const rows = phasesSection ? tableRows(phasesSection) : [];
  if (rows.length === 0) {
    if (phasesSection) notice(T.project.emptyPlan);
    return [];
  }
  return rows.map(([id = "", file = "", summary = "", status = ""]) => {
    const target = linkTarget(file);
    // Only a file name inside plan/: no folders or paths that walk up.
    const safe = target && /^[\w.-]+\.md$/.test(target) && target !== "README.md" ? target : null;
    return { id, file: safe, summary, status };
  });
}

function readOpenPhase(root: string, plan: string, phase: Phase): OpenPhase | null {
  if (!phase.file) return null;
  let text: string;
  try {
    text = readInside(root, join(plan, phase.file));
  } catch {
    return null;
  }
  const title = /^# (.+)$/m.exec(text)?.[1] ?? phase.id;
  const goal = /^\*\*(?:Obiettivo|Goal)\*\*:\s*(.+)$/m.exec(text)?.[1] ?? "";
  const done = section(text, HEADINGS.done) ?? [];
  const backlog = tableAt(text.split("\n"), HEADINGS.backlog) ?? { header: [], rows: [] };
  // Priority by header, else the third column as before F80; «Stato» and «Reparto» only by header.
  const at = (name: keyof typeof COLUMNS) => backlog.header.findIndex((h) => COLUMNS[name].test(h));
  const [priorityAt, stateAt, departmentAt, dependsOnAt] = [at("priority") === -1 ? 2 : at("priority"), at("state"), at("department"), at("dependsOn")];
  // F141-05: a row without an id is not a task (check reports it); before, it was among the ready ones (AISA-08, P3).
  const tasks = backlog.rows.filter(({ cells }) => cells[0]).map(({ line, cells }): Task => {
    const id = cells[0]!;
    const entry = doneEntry(done, id);
    const inDone = entry !== null;
    const written = stateAt === -1 ? null : (cells[stateAt] ?? "").trim();
    const known = written === null ? null : taskState(written);
    const state = known ?? (inDone ? "done" : "todo");
    const named = departmentAt === -1 ? [] : assignees(cells[departmentAt] ?? "").map((a) => ASSIGNEE.exec(a)).filter((m) => m !== null);
    return {
      id,
      task: cells[1] ?? "",
      priority: cells[priorityAt] ?? "",
      done: state === "done",
      state,
      departments: [...new Set(named.map((m) => m[1]!))],
      agents: named.filter((m) => m[2]).map((m) => m[0]),
      dependsOn: dependsOnAt === -1 ? null : assignees(cells[dependsOnAt] ?? ""),
      blockedBy: [],
      evidence: entry !== null && hasEvidence(entry),
      at: { file: `plan/${phase.file}`, line },
      ...(written !== null && known === null ? { unknownState: written } : {}),
    };
  });
  return { id: phase.id, title, goal, issue: readIssue(text), status: phase.status, tasks, criteria: bullets(section(text, HEADINGS.criteria) ?? []) };
}

/** The «Rilievi aperti» (open findings) of the phase files, with those closed since. */
function readPhaseFindings(root: string, plan: string, phases: readonly Phase[]): Entry[] {
  return phases.flatMap((phase) => {
    if (!phase.file) return [];
    let text: string;
    try {
      text = readInside(root, join(plan, phase.file));
    } catch {
      return [];
    }
    return findingItems(text).map((item) => ({
      finding: { ...phaseFinding(item), priority: priorityOf(item), department: DEPARTMENT.exec(item)?.[1] ?? null, source: phase.id, status: null },
      file: `plan/${phase.file}`,
      audit: false,
      cites: citedIn(item),
    }));
  });
}

const asText = (value: unknown) => (typeof value === "string" ? value : "");

/** The audit files as «folder/file.json», sorted: the only ones the panel reads (findings and their detail, F78-01). */
function auditFiles(root: string): string[] {
  const audit = join(root, "audit");
  const list = (dir: string, folders: boolean) => {
    try {
      return readdirSync(dir, { withFileTypes: true })
        .filter((d) => (folders ? d.isDirectory() : !d.isDirectory() && d.name.endsWith(".json")))
        .map((d) => d.name)
        .sort();
    } catch {
      return [];
    }
  };
  // An unreadable folder is skipped, never the whole of audit/.
  return list(audit, true).flatMap((folder) => list(join(audit, folder), false).map((file) => `${folder}/${file}`));
}

/** The findings of one audit file with its department; null if the file cannot be read or has no list. */
function readAuditFile(root: string, source: string): { department: string | null; items: Record<string, unknown>[] } | null {
  let data: unknown;
  try {
    data = JSON.parse(readInside(root, join(root, "audit", source)));
  } catch {
    return null;
  }
  // Italian keys (rilievi, agente, titolo, priorita, stato), English (findings, agent, title, priority, status) or
  // the design department's format (observations, F42).
  const record = data as Record<string, unknown>;
  const list = record?.rilievi ?? record?.findings ?? record?.observations;
  if (!Array.isArray(list)) return null;
  const department = DEPARTMENT.exec(asText(record.agente ?? record.agent))?.[1] ?? null;
  return { department, items: list.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null) };
}

const toFinding = (item: Record<string, unknown>, department: string | null, source: string): Finding => ({
  id: asText(item.id),
  title: asText(item.titolo ?? item.title),
  priority: priorityOf(asText(item.priorita ?? item.priority)),
  department,
  source,
  status: asText(item.stato ?? item.status) || null,
  state: findingState(asText(item.stato ?? item.status)).state,
});

function readAuditFindings(root: string): Entry[] {
  return auditFiles(root).flatMap((source) => {
    const file = readAuditFile(root, source);
    if (!file) return [];
    return file.items.map((item) => ({ finding: toFinding(item, file.department, source), file: `audit/${source}`, audit: true, cites: citedBy(asText(item.issue).trim()) }));
  });
}

/** The issue an audit finding names in its `issue` field: «owner/repo#12», the full address or «#12». */
const citedBy = (issue: string): Cited[] => (/^#\d+$/.test(issue) ? [{ repository: null, number: Number(issue.slice(1)) }] : citedIn(issue));

/** The findings of the plan and of audit/, one row for each id, with what `check` says of them (F172-06, findings.ts). */
export function readFindings(root: string, state: Pick<State, "phases" | "findings">): { findings: Finding[]; problems: Issue[] } {
  const entries = [...readPhaseFindings(root, join(root, "plan"), state.phases), ...readAuditFindings(root)];
  return reconcile(entries, state.findings && "issues" in state.findings ? state.findings : undefined);
}

/** The state of a challenge not decided yet: its finding stays open (F63). */
export const OPEN_CHALLENGE = /^(aperta|open)$/i;
/** A challenge to a finding (F45, `check.ts`): who raised it, with what evidence, and how it was decided. */
export interface Challenge {
  by: string;
  evidence: string;
  status: string;
  decidedBy: string;
  reason: string;
}

/** The whole of an audit finding for the panel's inspector (F78-01): only text fields, in either language. */
export interface FindingDetail extends Finding {
  /** Date, phase, reason, who decided (F172, R19). Only here: the page reads the list every ten seconds. */
  note: string;
  description: string;
  /** One or more pieces of evidence: the format allows a text or a list. */
  evidence: string[];
  rationale: string;
  recommendation: string;
  where: string;
  issue: PhaseIssue | null;
  challenges: Challenge[];
}

// The first text among the keys, in the order given: Italian first, then English.
const first = (item: Record<string, unknown>, ...keys: string[]) => keys.map((k) => asText(item[k]).trim()).find(Boolean) ?? "";
const texts = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).map((v) => (typeof v === "string" ? v : v && typeof v === "object" ? JSON.stringify(v) : "")).filter((v) => v.trim() !== "");
// «owner/repo#12» as the audits write it, or the values of a phase file («#12», the full address).
const AUDIT_ISSUE = /^([\w.-]+\/[\w.-]+)#(\d+)$/;

/**
 * The detail of the finding `id` of the audit file `source` («folder/file.json»), or null. `source` is compared with the
 * list the server builds itself (`auditFiles`): nothing from the request becomes a path. A «#12» issue takes the
 * repository from `origin`, as the phase issue does.
 */
export async function readAuditFinding(root: string, source: string, id: string): Promise<FindingDetail | null> {
  const known = auditFiles(root).find((s) => s === source);
  const file = known && id ? readAuditFile(root, known) : null;
  const item = file?.items.find((i) => asText(i.id) === id);
  if (!file || !item) return null;
  const rawIssue = first(item, "issue");
  const short = AUDIT_ISSUE.exec(rawIssue);
  let issue: PhaseIssue | null = short ? { label: rawIssue, url: `https://github.com/${short[1]}/issues/${short[2]}` } : readIssue(`**Issue**: ${rawIssue}`);
  if (issue && !issue.url) {
    const repo = await readGitHubRepo(root);
    issue = repo ? { ...issue, url: `${repo}/issues/${issue.label.slice(1)}` } : issue;
  }
  const challenges = item.contestazioni ?? item.challenges;
  return {
    ...toFinding(item, file.department, known!),
    note: first(item, "nota", "note"),
    description: first(item, "descrizione", "description"),
    evidence: texts(item.evidenza ?? item.evidenze ?? item.evidence),
    rationale: first(item, "motivazione", "rationale", "impatto", "impact"),
    recommendation: first(item, "raccomandazione", "recommendation"),
    where: first(item, "dove", "where", "file", "luogo", "location"),
    issue,
    challenges: (Array.isArray(challenges) ? challenges : [])
      .filter((c): c is Record<string, unknown> => typeof c === "object" && c !== null)
      .map((c) => ({ by: first(c, "da", "by"), evidence: first(c, "evidenza", "evidence"), status: first(c, "stato", "status"), decidedBy: first(c, "deciso_da", "decided_by"), reason: first(c, "motivo", "reason") })),
  };
}

// windowsHide: the panel has no console (panel-process.ts), so on Windows every git would open a window, every 10 seconds.
const run = promisify(execFile);

/** Branch and number of changed files; null if the folder is not a git repository or git is missing. */
export async function readGit(root: string): Promise<GitState | null> {
  try {
    // No fsmonitor (a command chosen by the repository config) and no lock: the panel only reads.
    const args = ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "--branch"];
    const { stdout } = await run("git", args, { cwd: root, timeout: 2000, windowsHide: true });
    const [head = "", ...rest] = stdout.split("\n").filter(Boolean);
    const branch = head.replace(/^## /, "").replace(/^No commits yet on /, "").split("...")[0] ?? "";
    const untracked = rest.filter((line) => line.startsWith("??")).length;
    return { branch, changed: rest.length - untracked, untracked };
  } catch {
    return null;
  }
}

/** The GitHub address of the `origin` remote («https://github.com/owner/repo»), read without network; null otherwise. */
export async function readGitHubRepo(root: string): Promise<string | null> {
  try {
    const { stdout } = await run("git", ["remote", "get-url", "origin"], { cwd: root, timeout: 2000, windowsHide: true });
    const repo = GITHUB_REMOTE.exec(stdout.trim())?.[1];
    return repo ? `https://github.com/${repo}` : null;
  } catch {
    return null;
  }
}

/** A file of the project folder on GitHub: its address, «owner/repo», and whether git knows it there already. */
export interface FileLink {
  url: string;
  repo: string;
  published: boolean;
}

/**
 * F171 (C3): the address of `path` (relative to `root`, with «/») on the main branch of `origin`, or null without a
 * GitHub `origin`. `published` comes from what git last saw of that branch, or of the current one's when `origin/HEAD`
 * is not known here: no network.
 */
export async function readFileLink(root: string, path: string): Promise<FileLink | null> {
  const repo = await readGitHubRepo(root);
  if (!repo) return null;
  const git = async (...args: string[]) => {
    try {
      return (await run("git", args, { cwd: root, timeout: 2000, windowsHide: true })).stdout.trim();
    } catch {
      return null;
    }
  };
  // The project may be a folder inside the repository.
  const full = `${(await git("rev-parse", "--show-prefix")) ?? ""}${path}`;
  const main = await git("rev-parse", "--verify", "--quiet", "refs/remotes/origin/HEAD");
  const published = (await git("cat-file", "-e", `${main === null ? "@{upstream}" : "refs/remotes/origin/HEAD"}:${full}`)) !== null;
  return { url: `${repo}/blob/HEAD/${full.split("/").map(encodeURIComponent).join("/")}`, repo: repo.replace("https://github.com/", ""), published };
}

/** The file that links a support folder to its code (F65), at the root of the folder where the session opens. */
export const LINK_FILE = "aigentrica.json";
const MAX_LINK_BYTES = 4096;

/**
 * The code folder named by `aigentrica.json` of `root` (F65-03): fixed schema, only `{ "code": "<path>" }`, at most 4 KB;
 * the path is relative to `root` and resolved with realpath. null without the file; an error message if it is unusable.
 */
export function readCodeLink(root: string): { path: string } | { error: string } | null {
  const file = join(root, LINK_FILE);
  let text: string;
  try {
    if (statSync(file).size > MAX_LINK_BYTES) return { error: T.project.linkInvalid };
    text = readInside(root, file);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? null : { error: T.project.linkInvalid };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: T.project.linkInvalid };
  }
  const keys = typeof data === "object" && data !== null && !Array.isArray(data) ? Object.keys(data) : [];
  const code = (data as { code?: unknown } | null)?.code;
  if (keys.length !== 1 || typeof code !== "string" || code.trim() === "" || /\p{Cc}/u.test(code)) return { error: T.project.linkInvalid };
  try {
    const path = realpathSync(resolve(root, code));
    if (!statSync(path).isDirectory() || path === root) return { error: T.project.linkMissing(code) };
    return { path };
  } catch {
    return { error: T.project.linkMissing(code) };
  }
}

/**
 * The project's plan for the panel: phases and open phase from the state model (F141-06: `state` from the panel's
 * cache, plan/ by default), findings from the phase files and audit/, which the model does not carry. `notice` is the
 * plan's (missing or empty) only when the state comes from plan/ alone: the reason for a GitHub fallback is the source's.
 */
export function readPlan(root: string, taskId?: string, state: State = readState(root)): Omit<Project, "git" | "code" | "codeNotice"> {
  const phases = state.phases.map(({ detail: _detail, ...phase }): Phase => phase);
  return {
    name: basename(root),
    phases,
    openPhase: pickOpenPhase(state.phases, taskId)?.detail ?? null,
    // Of every state: whoever counts them takes the open ones, the Findings view has its filter (F172, R7).
    findings: readFindings(root, state).findings,
    notice: state.github ? null : state.notice,
  };
}

/** A row of the «Decisioni» table (F81-02), with the status as written and its kind. */
export interface Decision {
  topic: string;
  decision: string;
  reason: string;
  status: string;
  /** accepted, superseded (with `supersededBy`) or other: an empty status or one the format does not name. */
  state: "accepted" | "superseded" | "other";
  supersededBy: string | null;
}

export interface DecisionLog {
  decisions: Decision[];
  /** The «Proposte da confermare» of the open phase, still to decide with the user; empty without an open phase. */
  proposals: { phase: string; items: string[] } | null;
}

const ACCEPTED = /^(accettat[ao]|accepted)\b/i;

/**
 * The decision log for the panel (F81-02): the «Decisioni» table of plan/README.md, read by header like `check`
 * (Tema | Decisione | Motivo | Stato, the status optional), and the proposals of the open phase. Only files the plan lists.
 */
export function readDecisions(root: string, taskId?: string): DecisionLog {
  const plan = join(root, "plan");
  let readme = "";
  try {
    readme = readInside(root, join(plan, "README.md"));
  } catch {
    return { decisions: [], proposals: null };
  }
  const { header, rows } = table(section(readme, HEADINGS.decisions) ?? []);
  const statusAt = header.findIndex((h) => /^(stato|status)$/i.test(h));
  const decisions = rows.map((cells): Decision => {
    const [topic = "", decision = "", reason = ""] = cells;
    const status = statusAt === -1 ? "" : (cells[statusAt] ?? "");
    const target = supersededBy(status);
    return { topic, decision, reason, status, state: target !== undefined ? "superseded" : ACCEPTED.test(status) ? "accepted" : "other", supersededBy: target ?? null };
  });
  const open = pickOpenPhase(readPhases(root, plan, () => {}), taskId);
  let proposals: DecisionLog["proposals"] = null;
  if (open?.file) {
    try {
      const items = bullets(section(readInside(root, join(plan, open.file)), HEADINGS.proposals) ?? []);
      proposals = { phase: open.id, items };
    } catch {
      // An unreadable phase file leaves the proposals out, never the decisions.
    }
  }
  return { decisions, proposals };
}

/**
 * The state from plan/ (F141-02): every phase listed in the README with its file, and the notice when the plan is
 * missing or empty. Only the files the README links, inside plan/ (`readPhases` keeps only plain file names).
 */
export function readState(root: string): State {
  let notice: string | null = null;
  const plan = join(root, "plan");
  const phases = readPhases(root, plan, (text) => (notice = text)).map((phase) => ({ ...phase, detail: readOpenPhase(root, plan, phase) }));
  const all = phases.flatMap((phase) => phase.detail?.tasks ?? []);
  markBlocked(all, all);
  return { source: "plan", phases, notice };
}

/** The whole plan for the panel's Projects views (F80-02); nothing comes from the request. */
export const readAllPhases = (root: string): PlanPhase[] => readState(root).phases;

/** The state's phases with the GitHub address of the «#12» issues, for the panel (`state`: plan/ by default). */
export async function readFullPlan(root: string, state: State = readState(root)): Promise<PlanPhase[]> {
  const link = readCodeLink(root);
  let repo: string | null | undefined;
  const result = state.phases;
  for (const { detail } of result) {
    if (detail?.issue && !detail.issue.url) {
      // One git call for the whole plan, and only if a phase has a «#12» issue.
      if (repo === undefined) repo = await readGitHubRepo(link && "path" in link ? link.path : root);
      if (repo) detail.issue.url = `${repo}/issues/${detail.issue.label.slice(1)}`;
    }
  }
  return result;
}

export async function readProject(root: string, taskId?: string, state?: State): Promise<Project> {
  const link = readCodeLink(root);
  const code = link && "path" in link ? { path: link.path, git: await readGit(link.path) } : null;
  const plan = readPlan(root, taskId, state);
  // «#12» is an issue of the code repository: the linked one (F65) or this folder's.
  const issue = plan.openPhase?.issue;
  if (issue && !issue.url) {
    const repo = await readGitHubRepo(code?.path ?? root);
    if (repo) issue.url = `${repo}/issues/${issue.label.slice(1)}`;
  }
  return { ...plan, git: await readGit(root), code, codeNotice: link && "error" in link ? link.error : null };
}
