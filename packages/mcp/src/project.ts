// Reading the user's project for the panel: phases and backlog from plan/, findings from plan/ and audit/, git status.
// The format is the one `init` creates (init.ts), described in the package README. Reading happens only inside plan/ and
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

export interface Phase {
  id: string;
  file: string | null;
  summary: string;
  status: string;
}

export interface Task {
  id: string;
  task: string;
  priority: string;
  done: boolean;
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

export interface Finding {
  id: string;
  title: string;
  /** «P0»…«P3», or "" if the text does not say it. */
  priority: string;
  department: string | null;
  /** The phase («F13») or the audit with the file («2026-11-15-mcp/sec-release.json»). */
  source: string;
  status: string | null;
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
const CLOSED = new Set(["completata", "sospesa", "completed", "suspended"]);
/** The first word of a phase status, in lowercase: «completata (0.10.0)» is «completata» (F46-UX-01). */
export const phaseState = (status: string) => /^\p{L}+/u.exec(status.trim().toLowerCase())?.[0] ?? "";
// A finding is closed when the text (phases) or the status (audits) says «risolto» or «chiuso», in any gender and
// number, and not «non risolto» (in English «resolved» or «closed», not «not resolved»): the entry stays in the plan as
// history but the panel does not show it among the open ones.
const CLOSED_FINDING = [/(?<!\bnon )\b(risolt|chius)[oaie]\b/i, /(?<!\bnot )\b(resolved|closed)\b/i];

/** true if the text says the finding is resolved or closed (package README, «Format»). */
export const isClosedFinding = (text: string) => CLOSED_FINDING.some((pattern) => pattern.test(text));

/** The headings of the plan sections, in Italian and in English. */
export const HEADINGS = {
  phases: ["Fasi", "Phases"],
  backlog: ["Backlog"],
  done: ["Fatto", "Done"],
  criteria: ["Criteri di accettazione", "Acceptance criteria"],
  findings: ["Rilievi aperti", "Open findings"],
  retrospective: ["Retrospettiva", "Retrospective"],
  decisions: ["Decisioni", "Decisions"],
} as const;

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

/** The cell separator: a «|» without the backslash, which in GFM keeps it in the cell (`it\\|en`). */
export const CELL = /(?<!\\)\|/;

/** The data rows of the first Markdown table among `lines`, without header and separator. */
export function tableRows(lines: readonly string[]): string[][] {
  const rows = lines.filter((line) => line.trim().startsWith("|"));
  return rows.slice(2).map((row) => row.trim().replace(/^\||\|$/g, "").split(CELL).map((cell) => cell.replaceAll("\\|", "|").trim()));
}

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
const GITHUB_REMOTE = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/;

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
  const done = (section(text, HEADINGS.done) ?? []).join("\n");
  const tasks = tableRows(section(text, HEADINGS.backlog) ?? []).map(([id = "", task = "", priority = ""]) => ({
    id,
    task,
    priority,
    done: id !== "" && done.includes(`**${id}**`),
  }));
  return { id: phase.id, title, goal, issue: readIssue(text), status: phase.status, tasks, criteria: bullets(section(text, HEADINGS.criteria) ?? []) };
}

/** The «Rilievi aperti» (open findings) of the phase files, which are the curated list of findings still to close. */
function readPhaseFindings(root: string, plan: string, phases: readonly Phase[]): Finding[] {
  return phases.flatMap((phase) => {
    if (!phase.file) return [];
    let text: string;
    try {
      text = readInside(root, join(plan, phase.file));
    } catch {
      return [];
    }
    return bullets(section(text, HEADINGS.findings) ?? [])
      .filter((item) => !/^(nessuno|none)\b/i.test(item) && !isClosedFinding(item))
      .map((item) => ({
        id: "",
        title: item,
        priority: priorityOf(item),
        department: DEPARTMENT.exec(item)?.[1] ?? null,
        source: phase.id,
        status: null,
      }));
  });
}

const asText = (value: unknown) => (typeof value === "string" ? value : "");

function readAuditFindings(root: string): Finding[] {
  const audit = join(root, "audit");
  let folders: string[];
  try {
    folders = readdirSync(audit, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  } catch {
    return [];
  }
  return folders.flatMap((folder) => {
    const files = readdirSync(join(audit, folder)).filter((name) => name.endsWith(".json")).sort();
    return files.flatMap((file) => {
      const source = `${folder}/${file}`;
      let data: unknown;
      try {
        data = JSON.parse(readInside(root, join(audit, folder, file)));
      } catch {
        return [];
      }
      // Italian keys (rilievi, agente, titolo, priorita, stato), English (findings, agent, title, priority, status) or
      // the design department's format (observations, F42).
      const record = data as Record<string, unknown>;
      const list = record.rilievi ?? record.findings ?? record.observations;
      if (!Array.isArray(list)) return [];
      const department = DEPARTMENT.exec(asText(record.agente ?? record.agent))?.[1] ?? null;
      const items = list
        .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
        .filter((item) => !isClosedFinding(asText(item.stato ?? item.status)));
      return items.map((item) => ({
        id: asText(item.id),
        title: asText(item.titolo ?? item.title),
        priority: priorityOf(asText(item.priorita ?? item.priority)),
        department,
        source,
        status: asText(item.stato ?? item.status) || null,
      }));
    });
  });
}

const run = promisify(execFile);

/** Branch and number of changed files; null if the folder is not a git repository or git is missing. */
export async function readGit(root: string): Promise<GitState | null> {
  try {
    // No fsmonitor (a command chosen by the repository config) and no lock: the panel only reads.
    const args = ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "--branch"];
    const { stdout } = await run("git", args, { cwd: root, timeout: 2000 });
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
    const { stdout } = await run("git", ["remote", "get-url", "origin"], { cwd: root, timeout: 2000 });
    const repo = GITHUB_REMOTE.exec(stdout.trim())?.[1];
    return repo ? `https://github.com/${repo}` : null;
  } catch {
    return null;
  }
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

/** Reads plan/ and audit/ of `root` (the project folder, already resolved with realpath). */
export function readPlan(root: string): Omit<Project, "git" | "code" | "codeNotice"> {
  let notice: string | null = null;
  const plan = join(root, "plan");
  const phases = readPhases(root, plan, (text) => (notice = text));
  const open = phases.find((phase) => !CLOSED.has(phaseState(phase.status)));
  return {
    name: basename(root),
    phases,
    openPhase: open ? readOpenPhase(root, plan, open) : null,
    findings: [...readPhaseFindings(root, plan, phases), ...readAuditFindings(root)],
    notice,
  };
}

export async function readProject(root: string): Promise<Project> {
  const link = readCodeLink(root);
  const code = link && "path" in link ? { path: link.path, git: await readGit(link.path) } : null;
  const plan = readPlan(root);
  // «#12» is an issue of the code repository: the linked one (F65) or this folder's.
  const issue = plan.openPhase?.issue;
  if (issue && !issue.url) {
    const repo = await readGitHubRepo(code?.path ?? root);
    if (repo) issue.url = `${repo}/issues/${issue.label.slice(1)}`;
  }
  return { ...plan, git: await readGit(root), code, codeNotice: link && "error" in link ? link.error : null };
}
