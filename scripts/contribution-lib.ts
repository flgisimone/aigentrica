// The limits of a small fix and the check on pull requests from outside (F179-04). Pure computations, no network: the
// workflow contribution.yml uses them through contribution-check.ts, and the maintainer's import measures again with the
// same ones, because a pull request can change its own workflow. The limits are written for people in CONTRIBUTING.md,
// «Small fixes»: contribution-lib.test.ts keeps the two equal.
// Titles, descriptions and file names come from outside: they are measured, never printed. Messages hold only numbers
// and fixed texts. Nothing here may need npm ci: only Node and sources of this repository without dependencies.
import { hasEvidence, section } from "../packages/mcp/src/project.ts";

/** A file of a pull request, as GitHub's API lists it. */
export interface ChangedFile {
  filename: string;
  /** added, removed, modified, renamed, copied, changed or unchanged. */
  status: string;
  /** Lines added plus lines removed. */
  changes: number;
  /** Only for a renamed file. */
  previous_filename?: string;
}

/** The fields the check reads of a pull request, in the event file and in the API. */
export interface PullRequest {
  number: number;
  body: string | null;
  author_association: string;
  /** null when the account no longer exists. */
  user: { type: string } | null;
}

export const REPO = "flgisimone/aigentrica";
export const SMALL_FIX = { lines: 30, files: 4 };
/** What a small fix never touches: a folder ends with «/»; a file is at the root, except the two of ANY_FOLDER. */
export const PROTECTED = ["AGENTS.md", "CLAUDE.md", ".claude/", ".github/", "scripts/", "installer/", "package.json", "package-lock.json"];
/** Protected in every folder: they install dependencies and run scripts. */
const ANY_FOLDER = new Set(["package.json", "package-lock.json"]);

const names = (file: ChangedFile) => [file.filename, ...(file.previous_filename === undefined ? [] : [file.previous_filename])];
// A file renamed to or from a test is not a test: otherwise the rename would hide the source file it takes away.
const isTest = (file: ChangedFile) => names(file).every((name) => name.endsWith(".test.ts"));

/** `name` is one of `paths`: a folder («scripts/»), a file at the root, or a name of ANY_FOLDER anywhere. */
const isProtected = (name: string) =>
  ANY_FOLDER.has(name.slice(name.lastIndexOf("/") + 1)) || PROTECTED.some((path) => (path.endsWith("/") ? name.startsWith(path) : name === path));

export interface Measure {
  /** Changed lines and files, tests excluded. */
  lines: number;
  files: number;
  /** Files added, removed or renamed, tests excluded. */
  moved: number;
  /** Protected files, tests included. */
  protectedFiles: number;
  small: boolean;
}

// ponytail: GitHub counts zero lines for an image or another binary file, so replacing one is a small fix; measure
// bytes if that is ever abused.
export function measure(files: readonly ChangedFile[]): Measure {
  const counted = files.filter((file) => !isTest(file));
  const lines = counted.reduce((sum, file) => sum + file.changes, 0);
  const moved = counted.filter((file) => file.status !== "modified" && file.status !== "changed").length;
  const protectedFiles = files.filter((file) => names(file).some(isProtected)).length;
  const small = lines <= SMALL_FIX.lines && counted.length <= SMALL_FIX.files && moved === 0 && protectedFiles === 0;
  return { lines, files: counted.length, moved, protectedFiles, small };
}

/**
 * The description as GitHub shows it: without HTML comments, one left open hides the rest. The template's examples are
 * in comments, so an untouched template has neither an issue nor evidence.
 */
const visible = (body: string | null) => (body ?? "").replaceAll("\r\n", "\n").replace(/<!--[\s\S]*?(?:-->|$)/g, "");

const ISSUE = new RegExp(String.raw`(?<![\w/#&-])#([1-9]\d{0,8})\b|(?<![\w/.-])${REPO}#([1-9]\d{0,8})\b|https://github\.com/${REPO}/issues/([1-9]\d{0,8})\b`, "i");

/** The issue of this repository named first in the «Issue» section, or null. */
export function linkedIssue(body: string | null): number | null {
  const match = ISSUE.exec((section(visible(body), "Issue") ?? []).join("\n"));
  return match ? Number(match[1] ?? match[2] ?? match[3]) : null;
}

export interface DeclaredTask {
  id: string;
  /** What the author wrote, continuation lines included: text from outside. */
  text: string;
  evidence: boolean;
}

const TASK = /^[-*]\s+(?:\[[ xX]\]\s+)?(?:\*\*)?(F\d{1,4}-\d{1,4})\b/;

/** The tasks listed in «Tasks and evidence»: «- F1-01: …», also in bold or with a checkbox. */
export function declaredTasks(body: string | null): DeclaredTask[] {
  const entries: { id: string; lines: string[] }[] = [];
  let current: string[] | null = null;
  for (const line of section(visible(body), "Tasks and evidence") ?? []) {
    const id = TASK.exec(line)?.[1];
    if (id !== undefined) entries.push({ id, lines: (current = [line]) });
    // Another item of the list closes the task: its evidence is not the task's.
    else if (/^[-*]\s/.test(line)) current = null;
    else current?.push(line);
  }
  return entries.map(({ id, lines }) => {
    const text = lines.join("\n").trim();
    return { id, text, evidence: hasEvidence(text) };
  });
}

/** Who can write to the repository, and bots, are not checked. */
export const isExempt = (pr: Pick<PullRequest, "author_association" | "user">) => pr.user?.type === "Bot" || ["OWNER", "MEMBER", "COLLABORATOR"].includes(pr.author_association);

const PROPOSAL = `https://github.com/${REPO}/issues/new?template=proposal.yml`;
const LIMITS = `limits: ${SMALL_FIX.lines} lines, ${SMALL_FIX.files} files`;

/** The outcome for a pull request: `message` is Markdown and holds nothing written by its author. */
export function checkContribution(pr: PullRequest, files: readonly ChangedFile[]): { ok: boolean; message: string } {
  if (isExempt(pr)) return { ok: true, message: "Not checked: the author has write access or is a bot." };
  const size = measure(files);
  if (size.small) return { ok: true, message: "This is a small fix: no issue and no evidence needed." };
  const issue = linkedIssue(pr.body) !== null;
  const evidence = declaredTasks(pr.body).some((task) => task.evidence);
  if (issue && evidence) return { ok: true, message: "This is more than a small fix, and the issue and the evidence are there." };

  const large = size.lines > SMALL_FIX.lines || size.files > SMALL_FIX.files;
  const lines = [`This pull request is ${large ? "larger than" : "not"} a small fix: ${size.lines} changed lines in ${size.files} files, tests excluded (${LIMITS}).`];
  if (size.moved > 0) lines.push(`Files added, removed or renamed, tests excluded: ${size.moved}. A small fix has none.`);
  if (size.protectedFiles > 0) lines.push(`Protected files changed: ${size.protectedFiles}. A small fix does not touch ${PROTECTED.map((path) => `\`${path}\``).join(", ")}.`);
  lines.push("", "Missing:");
  if (!issue) lines.push(`- Issue: write the number of the accepted proposal or planned issue under «Issue». No issue yet? Send a proposal: ${PROPOSAL}`);
  if (!evidence)
    lines.push(
      "- Evidence: under «Tasks and evidence», list at least one task with the command you ran and its result, like this:",
      "  - F1-01: what you did, `npm run verify`: 120/120",
    );
  lines.push("", "Edit the description and the check runs again. It does not block the merge: the maintainer decides.");
  return { ok: false, message: lines.join("\n") };
}
