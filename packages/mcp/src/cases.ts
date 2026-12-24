// Public export «@aigentrica/mcp/eval» (F61): the test cases of examples/ as data, for eval (F60) and for the site, which
// validates the measurements users send and shows the maintainers' references next to them. Like learn.ts it imports
// neither the SDK nor zod, and examples/ is at a fixed place: three levels above this file both from a clone and in the
// package, where prepack copies it. The case card in Markdown is the only source of tasks and defects; the measured
// references are in examples/cases/references.json.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** The five cases in the package, one per department (F60, user's decision of 2026-11-29). */
export const EVAL_CASES = ["aibpd-turnio", "aica-order-portal", "aipca-language-school", "aisa-warehouse-manager", "aiwda-turnio-dashboard"] as const;
export type CaseName = (typeof EVAL_CASES)[number];
export const isCaseName = (value: string): value is CaseName => (EVAL_CASES as readonly string[]).includes(value);
/** The orchestration case (F62-01): criteria on a Claude Code session, not defects; its results are not sent. */
export const ORCHESTRATION_CASE = "orchestration-newsletter";

export const EXAMPLES_DIR = join(import.meta.dirname, "..", "..", "..", "examples");

export interface Defect {
  id: string;
  text: string;
  /** The «Where» cell as the card writes it. */
  where: string;
  /** Files and folders of the project named in backticks (globs too). */
  files: string[];
  /** Everything else in the cell: symbols, routes, «headings», plain references (R3, point 2). */
  anchors: string[];
}
export interface CaseAgent {
  id: string;
  task: string;
  defects: Defect[];
}
export interface EvalCase {
  name: CaseName;
  project: string;
  text: string;
  agents: CaseAgent[];
  /** F62-02: the single task of the department, given to its director; the expected defects are all the tables'. */
  department?: { id: string; task: string };
  /** F144-05: project folders with the materials of later cases, left out of the copy so the counts stay comparable. */
  leftOut: string[];
}

/** The cells of a Markdown table row; «\|» stays inside the cell. */
export const cellsOf = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.replaceAll("\\|", "|").trim());

function listFiles(dir: string, base = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path, base) : [path.slice(base.length + 1).replaceAll("\\", "/")];
  });
}

/** Splits the «Where» cell into project files (a path or name the project has, or a glob) and anchors. */
export function places(where: string, files: readonly string[]): { files: string[]; anchors: string[] } {
  const names = new Set(
    files.flatMap((rel) => {
      const parts = rel.split("/");
      return [...parts.map((_, i) => parts.slice(i).join("/")), ...parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join("/"))];
    }),
  );
  const found: string[] = [];
  const anchors: string[] = [];
  // A part with `…` or «…» gives only those (in «`build` job» the anchor is build); a plain part is an anchor as it is
  // (R3, point 2), if it is longer than one letter.
  for (const part of where.split(/[,;]/)) {
    const ticks = [...part.matchAll(/`([^`]+)`/g)].map((m) => (/\s/.test(m[1]!) ? m[1]! : m[1]!.replace(/\/$/, "")));
    const quoted = [...part.matchAll(/«([^»]+)»/g)].map((m) => m[1]!);
    for (const token of ticks) (token.includes("*") || names.has(token) ? found : anchors).push(token);
    anchors.push(...quoted);
    const plain = part.trim().replace(/^(?:and|or)\b\s*/, "");
    if (ticks.length + quoted.length === 0 && plain.length >= 2 && /\w/.test(plain)) anchors.push(plain);
  }
  return { files: found, anchors };
}

/** The `## …` sections of the card, with their lines. */
export function sections(text: string): { heading: string; lines: string[] }[] {
  const out: { heading: string; lines: string[] }[] = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("## ")) out.push({ heading: line.slice(3).trim(), lines: [] });
    else out.at(-1)?.lines.push(line);
  }
  return out;
}

/** The first table of the lines: header and data rows. */
function firstTable(lines: readonly string[]): { header: string[]; rows: string[][] } {
  const rows = lines.filter((line) => line.trim().startsWith("|")).map(cellsOf);
  return { header: rows[0] ?? [], rows: rows.slice(2) };
}

export const AGENT_HEADING = /^([A-Z]+-\d{2}) · /;

/** Reads a case card: project, tasks and, for each agent, the table of expected defects. */
export function parseCase(name: CaseName, text: string, projectFiles: readonly string[]): EvalCase {
  const project = /\]\(\.\.\/projects\/([\w-]+)\/\)/.exec(text)?.[1];
  if (!project) throw new Error(`${name}: no project link`);
  const all = sections(text);
  const tasks = new Map(firstTable(all.find((s) => s.heading.startsWith("Tasks"))?.lines ?? []).rows.map(([id = "", task = ""]) => [id, task]));
  const agents = all.flatMap(({ heading, lines }) => {
    const id = AGENT_HEADING.exec(heading)?.[1];
    if (!id) return [];
    const { header, rows } = firstTable(lines);
    const [at, defect, where] = ["#", "Defect", "Where"].map((h) => header.indexOf(h));
    if (at === -1 || defect === -1 || where === -1) throw new Error(`${name}: ${id} without a «# | Defect | Where» table`);
    const task = tasks.get(id);
    if (!task) throw new Error(`${name}: ${id} without a task`);
    return [{ id, task, defects: rows.map((cells) => ({ id: cells[at!]!, text: cells[defect!]!, where: cells[where!]!, ...places(cells[where!]!, projectFiles) })) }];
  });
  const leftOut = [...(/^- \*\*Left out of the copy\*\*:(.*)$/m.exec(text)?.[1] ?? "").matchAll(/`([^`]+)\/`/g)].map((m) => m[1]!);
  const [department] = firstTable(all.find((s) => s.heading.startsWith("Department task"))?.lines ?? []).rows;
  return { name, project, text, agents, leftOut, ...(department?.[0] && department[1] ? { department: { id: department[0], task: department[1] } } : {}) };
}

/** A case of the package, read from examples/. */
export function loadCase(name: CaseName, root = EXAMPLES_DIR): EvalCase {
  const text = readFileSync(join(root, "cases", `${name}.md`), "utf8");
  const project = /\]\(\.\.\/projects\/([\w-]+)\/\)/.exec(text)?.[1] ?? "";
  return parseCase(name, text, listFiles(join(root, "projects", project)));
}

/** «<case> <agent>»: the key of the defects and of the thresholds, for the package and the site. */
export const caseKey = (name: string, agent: string) => `${name} ${agent}`;

/** The defect ids of every agent of the five cases, from the cards alone (no project files): what the site validates against. */
export function caseDefects(root = EXAMPLES_DIR): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const name of EVAL_CASES) {
    const c = parseCase(name, readFileSync(join(root, "cases", `${name}.md`), "utf8"), []);
    for (const a of c.agents) out.set(caseKey(name, a.id), a.defects.map((d) => d.id));
  }
  return out;
}

/** F133: the eval arm, with the AIgentrica text or with the case task alone, on the same model. */
export const ARMS = ["with", "without"] as const;
export type Arm = (typeof ARMS)[number];

export interface ReferenceRun {
  /** F133: absent in the runs measured before F133, which are all «with». */
  arm?: Arm;
  /** F133: date and version of this run when they differ from the reference's (a «without» run measured later). */
  date?: string;
  version?: string;
  model: string;
  effort: string | null;
  found: number;
  false: number;
  extra: number;
}
/** The runs measured by the maintainers (F37, F49–F51, F144) for a case and an agent. */
export interface Reference {
  date: string;
  version: string;
  defects: number;
  /** F144: the configuration the threshold compares with; the date tells its runs from others of the same family (Opus 5.5 and 5.6). Without it, every Opus run. */
  reference?: { model: string; effort: string; date: string };
  runs: ReferenceRun[];
}
export type References = Partial<Record<CaseName, Record<string, Reference>>>;

/** examples/cases/references.json; its shape is checked by the tests of eval.ts, not at every reading. */
export const loadReferences = (root = EXAMPLES_DIR): References => JSON.parse(readFileSync(join(root, "cases", "references.json"), "utf8")) as References;

export interface Threshold {
  holds: boolean;
  /** The reference's best run found that many defects, the worst had that many false findings. Saved results have these names since the reference was always Opus. */
  opusFound: number;
  opusFalse: number;
  /** The configuration of the reference (F144); effort absent when its runs do not agree on one. */
  model: string;
  effort?: string;
  version: string;
  date: string;
}

/** The arm of a reference run: «with» when it does not say. */
const armOf = (run: Pick<ReferenceRun, "arm">): Arm => run.arm ?? "with";

/** The F24 threshold: at least the reference's defects minus one, no false finding more, on its «with» runs. Without one, undefined. */
export function threshold(reference: Reference | undefined, found: number, falseFindings: number): Threshold | undefined {
  if (!reference) return undefined;
  const chosen = reference.reference;
  const runs = reference.runs.filter(
    (r) => armOf(r) === "with" && r.model === (chosen?.model ?? "opus") && (!chosen || (r.effort === chosen.effort && (r.date ?? reference.date) === chosen.date)),
  );
  const [first] = runs;
  if (!first) return undefined;
  const opusFound = Math.max(...runs.map((r) => r.found));
  const opusFalse = Math.max(...runs.map((r) => r.false));
  return {
    holds: found >= opusFound - 1 && falseFindings <= opusFalse,
    opusFound,
    opusFalse,
    model: first.model,
    ...(first.effort && runs.every((r) => r.effort === first.effort) && { effort: first.effort }),
    version: first.version ?? reference.version,
    date: first.date ?? reference.date,
  };
}
