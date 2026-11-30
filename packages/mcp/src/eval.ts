// Agent evaluation (F60): measures an agent of the catalogue on a test case of examples/ (one per department), in the
// user's environment, with the F24 method. The server prepares a fresh copy of the project and counts without a model
// what can be counted: which findings fall on the file and the anchor of an expected defect. The cause is judged by a
// blind evaluator that the client runs with its own model (F40: the server calls no model, uses no keys, sends
// nothing). Three stateless steps (start, submit, judge): the same report with the same verdicts always gives the same
// counts. The case card in Markdown is the only source of tasks and defects; the measured references are in
// examples/cases/references.json. Results in ~/.aigentrica/eval/, one JSON per run, which the panel reads.
// Used by the `eval` MCP tool and the `aigentrica-mcp eval` command.
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import {
  AGENT_HEADING,
  caseDefects,
  caseKey,
  EVAL_CASES,
  EVAL_CLIENTS,
  EVAL_EFFORTS,
  EVAL_MODELS,
  EXAMPLES_DIR,
  isCaseName,
  loadCase,
  loadReferences,
  MAX_EVAL_RESULTS,
  sections,
  threshold,
  type CaseAgent,
  type CaseName,
  type Defect,
  type EvalCase,
  type EvalShareRow,
  type Reference,
} from "./cases.ts";
import { loadCatalog } from "./catalog.ts";
import { FIELD_NAMES, FindingSchema, normalize, type AuditFinding } from "./check.ts";
import { agentText, findAgent, selectSquad, VERSION, type Found } from "./prompt.ts";
import { lang, T } from "./texts/index.ts";

export { EVAL_CASES, EXAMPLES_DIR, isCaseName, loadCase, places, threshold, type CaseName, type EvalCase } from "./cases.ts";

/** The results of the runs, one JSON each; the path comes only from os.homedir(), like the configuration. */
export const evalDir = (home = homedir()) => join(home, ".aigentrica", "eval");

/** A report, verdicts or arguments the step cannot use: the message says why, the command exits with 1. */
export class EvalError extends Error {}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const globRe = (glob: string) => new RegExp(glob.split("*").map(escape).join("[^/\\s]*"));

/** The agent of the case, or an error that lists the case's agents. */
function caseAgent(c: EvalCase, id: string): CaseAgent {
  const agent = c.agents.find((a) => a.id === id.toUpperCase());
  if (!agent) throw new EvalError(T.eval.agentNotInCase(id, c.name, c.agents.map((a) => a.id).join(", ")));
  return agent;
}

export interface Started {
  dir: string;
  text: string;
}

/** start: a fresh copy of the project in a temporary folder (its name says nothing about the model) and the agent text. */
export function startRun(c: EvalCase, found: Found, root = EXAMPLES_DIR, tmp = tmpdir()): Started {
  const agent = caseAgent(c, found.agent.id);
  const dir = mkdtempSync(join(tmp, "aigentrica-eval-"));
  cpSync(join(root, "projects", c.project), dir, { recursive: true });
  return { dir, text: agentText(found, `${agent.task}\n\n${T.eval.reportFormat}`) };
}

/** The JSON of a report or of the verdicts: the whole text, a ```json block or what lies between the first { and the last }. */
function extractJson(raw: string): unknown {
  const attempts = [raw, /```(?:json)?\s*\n([\s\S]*?)```/.exec(raw)?.[1], raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)];
  for (const text of attempts) {
    if (!text?.trim()) continue;
    try {
      return JSON.parse(text);
    } catch {
      // the next form
    }
  }
  throw new EvalError(T.eval.noJson);
}

const ReportSchema = z.object({ findings: z.array(FindingSchema) });

/** The findings of a report (the F42 schema with `file` and `where`); a malformed report is an error, like check. */
export function parseReport(raw: string): AuditFinding[] {
  const data = (normalize(extractJson(raw)) ?? {}) as { findings?: unknown[] };
  const parsed = ReportSchema.safeParse(data);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(({ path: [top, index, field] }) => {
      if (top !== "findings" || typeof index !== "number") return T.check.badField("", FIELD_NAMES[String(top)] ?? String(top ?? ""));
      const raw = data.findings?.[index] as { id?: unknown } | undefined;
      return T.check.badField(typeof raw?.id === "string" && raw.id ? raw.id : `#${index + 1}`, FIELD_NAMES[String(field)] ?? String(field ?? ""));
    });
    throw new EvalError(T.eval.badReport([...new Set(problems)]));
  }
  const ids = parsed.data.findings.map((f) => f.id);
  const twice = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (twice.length > 0) throw new EvalError(T.eval.badReport([...new Set(twice)].map((id) => T.check.duplicateFinding(id))));
  return parsed.data.findings;
}

/** A word cited in the text, without matching inside another word (R3 is not R30). */
function cites(text: string, anchor: string): boolean {
  const re = `${/^\w/.test(anchor) ? "(?<!\\w)" : ""}${escape(anchor)}${/\w$/.test(anchor) ? "(?!\\w)" : ""}`;
  return new RegExp(re, "i").test(text);
}

const haystack = (f: AuditFinding) => [f.file, f.where, f.title, typeof f.evidence === "string" ? f.evidence : JSON.stringify(f.evidence ?? "")].join("\n");

/** A finding is a candidate for a defect if it is on one of its files and cites one of its anchors (one is enough if the defect has only one kind). */
export function isCandidate(defect: Defect, finding: AuditFinding): boolean {
  if (defect.files.length === 0 && defect.anchors.length === 0) return false;
  const text = haystack(finding);
  const onFile = defect.files.length === 0 || defect.files.some((file) => (file.includes("*") ? globRe(basename(file)).test(text) : text.includes(basename(file))));
  return onFile && (defect.anchors.length === 0 || defect.anchors.some((anchor) => cites(text, anchor)));
}

export interface Matching {
  /** Defect id → ids of the candidate findings. */
  candidates: Record<string, string[]>;
  /** Findings with no candidate: possible false findings or valid extras. */
  unmatched: string[];
}

export function matchFindings(agent: CaseAgent, findings: readonly AuditFinding[]): Matching {
  const candidates = Object.fromEntries(agent.defects.map((d) => [d.id, findings.filter((f) => isCandidate(d, f)).map((f) => f.id)]));
  const matched = new Set(Object.values(candidates).flat());
  return { candidates, unmatched: findings.filter((f) => !matched.has(f.id)).map((f) => f.id) };
}

// The model names, removed from what the evaluator reads (F50: reports on a smaller model often say so).
const MODEL_NAMES = /\b(?:claude[ -]?)?(?:opus|sonnet|haiku|fable)(?:[ -]?\d+(?:[.-]\d+)?)?\b/gi;

/** The findings as the evaluator reads them: no agent field, no model names. */
export const anonymous = (findings: readonly AuditFinding[]) =>
  JSON.stringify({ findings: findings.map(({ id, title, priority, file, where, evidence }) => ({ id, title, priority, file, where, evidence })) }, null, 2).replace(MODEL_NAMES, "[model]");

/** The card without the tasks and the other agents' tables: what the evaluator needs for this agent. */
export function cardFor(c: EvalCase, agentId: string): string {
  const [head = ""] = c.text.split("\n## ");
  const kept = sections(c.text).filter(({ heading }) => !heading.startsWith("Tasks") && (AGENT_HEADING.exec(heading)?.[1] ?? agentId) === agentId);
  return [head.trim(), ...kept.map(({ heading, lines }) => `## ${heading}\n${lines.join("\n").trimEnd()}`)].join("\n\n");
}

/** submit: matching and the evaluator's task, with the anonymous report, the card and the candidates. */
export function submitRun(c: EvalCase, agentId: string, report: string, root = EXAMPLES_DIR): { matching: Matching; task: string } {
  const agent = caseAgent(c, agentId);
  const findings = parseReport(report);
  const matching = matchFindings(agent, findings);
  const lines = agent.defects.map((d) => `- ${d.id}: ${matching.candidates[d.id]!.join(", ") || "—"}`);
  return { matching, task: T.eval.judgeTask(cardFor(c, agent.id), anonymous(findings), [...lines, `- ${T.eval.noCandidate}: ${matching.unmatched.join(", ") || "—"}`].join("\n"), join(root, "projects", c.project)) };
}

const OUTCOMES = ["defect", "false", "extra", "acceptable"] as const;
const VerdictsSchema = z.object({
  verdicts: z.array(
    z.object({
      finding: z.string().trim().min(1),
      outcome: z.enum(OUTCOMES),
      defects: z.array(z.string()).optional(),
      reason: z.string().optional(),
    }),
  ),
});

export interface Counts {
  found: string[];
  missed: string[];
  false: number;
  extra: number;
  acceptable: number;
  findings: number;
}

/** The counts from the verdicts: every finding has one verdict, a «defect» names defects of this agent. */
export function countVerdicts(agent: CaseAgent, findings: readonly AuditFinding[], raw: string): Counts {
  const parsed = VerdictsSchema.safeParse(extractJson(raw));
  if (!parsed.success) throw new EvalError(T.eval.badVerdicts([...new Set(parsed.error.issues.map((i) => i.path.join(".") || i.message))]));
  const ids = new Set(agent.defects.map((d) => d.id));
  const problems: string[] = [];
  const byFinding = new Map<string, (typeof parsed.data.verdicts)[number]>();
  for (const v of parsed.data.verdicts) {
    if (!findings.some((f) => f.id === v.finding)) problems.push(T.eval.unknownFinding(v.finding));
    else if (byFinding.has(v.finding)) problems.push(T.eval.twiceJudged(v.finding));
    byFinding.set(v.finding, v);
    const named = v.defects ?? [];
    if (v.outcome === "defect" && named.length === 0) problems.push(T.eval.defectWithoutId(v.finding));
    if (v.outcome !== "defect" && named.length > 0) problems.push(T.eval.idWithoutDefect(v.finding));
    for (const d of named) if (!ids.has(d)) problems.push(T.eval.unknownDefect(v.finding, d, agent.id));
  }
  for (const f of findings) if (!byFinding.has(f.id)) problems.push(T.eval.notJudged(f.id));
  if (problems.length > 0) throw new EvalError(T.eval.badVerdicts(problems));
  const verdicts = [...byFinding.values()];
  const hit = new Set(verdicts.flatMap((v) => v.defects ?? []));
  const count = (outcome: (typeof OUTCOMES)[number]) => verdicts.filter((v) => v.outcome === outcome).length;
  return {
    found: agent.defects.filter((d) => hit.has(d.id)).map((d) => d.id),
    missed: agent.defects.filter((d) => !hit.has(d.id)).map((d) => d.id),
    false: count("false"),
    extra: count("extra"),
    acceptable: count("acceptable"),
    findings: findings.length,
  };
}

/** The runs measured by the maintainers (F37, F49–F51) for a case and an agent. */
export const loadReference = (c: CaseName, agentId: string, root = EXAMPLES_DIR): Reference | undefined => loadReferences(root)[c]?.[agentId];

/** Client, model and effort as the user declares them: they cannot be verified outside Claude Code (F60, risks). */
export interface Declared {
  client?: string | undefined;
  model?: string | undefined;
  effort?: string | undefined;
  tokens?: number | undefined;
}

const ResultSchema = z.object({
  date: z.string(),
  version: z.string(),
  case: z.string(),
  agent: z.string(),
  client: z.string().nullable(),
  model: z.string().nullable(),
  effort: z.string().nullable(),
  tokens: z.number().nullable(),
  found: z.array(z.string()),
  missed: z.array(z.string()),
  false: z.number(),
  extra: z.number(),
  acceptable: z.number(),
  findings: z.number(),
  holds: z.boolean().nullable(),
  reference: z.object({ opusFound: z.number(), opusFalse: z.number(), version: z.string(), date: z.string() }).nullable(),
});
export type EvalResult = z.infer<typeof ResultSchema>;

const declared = (value: string | undefined) => (value?.trim() ? value.trim().slice(0, 80) : null);

/** judge: counts, threshold and the result saved in ~/.aigentrica/eval/. */
export function judgeRun(c: EvalCase, agentId: string, report: string, verdicts: string, who: Declared, home = homedir(), now = new Date()): { result: EvalResult; path: string } {
  const agent = caseAgent(c, agentId);
  const counts = countVerdicts(agent, parseReport(report), verdicts);
  const reference = loadReference(c.name, agent.id);
  const bar = threshold(reference, counts.found.length, counts.false);
  const result: EvalResult = {
    date: now.toISOString(),
    version: VERSION,
    case: c.name,
    agent: agent.id,
    client: declared(who.client),
    model: declared(who.model),
    effort: declared(who.effort),
    tokens: who.tokens !== undefined && Number.isInteger(who.tokens) && who.tokens >= 0 ? who.tokens : null,
    ...counts,
    holds: bar?.holds ?? null,
    reference: bar && reference ? { opusFound: bar.opusFound, opusFalse: bar.opusFalse, version: reference.version, date: reference.date } : null,
  };
  const dir = evalDir(home);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, `${now.toISOString().replace(/[:.]/g, "-")}-${c.name}-${agent.id.toLowerCase()}.json`);
  writeFileSync(path, `${JSON.stringify(result, null, 2)}\n`, { mode: 0o600 });
  return { result, path };
}

/** The saved results with their file name, the latest first; a file that cannot be read or is not a result is skipped. */
export function readResultFiles(home = homedir()): { name: string; result: EvalResult }[] {
  let names: string[];
  try {
    names = readdirSync(evalDir(home)).filter((n) => n.endsWith(".json"));
  } catch {
    return [];
  }
  return names
    .flatMap((name) => {
      try {
        const parsed = ResultSchema.safeParse(JSON.parse(readFileSync(join(evalDir(home), name), "utf8")));
        return parsed.success ? [{ name, result: parsed.data }] : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.result.date.localeCompare(a.result.date));
}

export const readResults = (home = homedir()): EvalResult[] => readResultFiles(home).map((f) => f.result);

/** A declared value on a closed list (F61, PRIV-F61-01): the first entry the lowercase text contains, otherwise «altro». */
function closed<const L extends readonly string[]>(list: L, value: string | null): L[number] {
  const text = (value ?? "").toLowerCase().replace(/[\s_]+/g, "-");
  return list.find((entry) => entry !== "altro" && text.includes(entry)) ?? "altro";
}

/** Effort as in F27: one of the list as it is, empty or «default» → predefinito, the rest → altro. */
function closedEffort(value: string | null): (typeof EVAL_EFFORTS)[number] {
  const text = (value ?? "").trim().toLowerCase();
  if (text === "" || text === "default") return "predefinito";
  return (EVAL_EFFORTS as readonly string[]).includes(text) ? (text as (typeof EVAL_EFFORTS)[number]) : "altro";
}

const SHARE_MONTHS = 12;

/**
 * The measurements to send (F61): the results of the last 12 months up to `today` (YYYY-MM-DD) of a case and an
 * agent the package still has, the most recent first, at most MAX_EVAL_RESULTS (`omitted` says how many stay out).
 * Only the EvalShareRow fields: declared client, model and effort on the closed lists, no tokens, no time, no paths.
 * The key is the SHA-256 of the file name alone, never of the folder (PRIV-F61-03).
 */
export function shareResults(files: readonly { name: string; result: EvalResult }[], today: string, root = EXAMPLES_DIR): { rows: EvalShareRow[]; omitted: number } {
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCMonth(from.getUTCMonth() - SHARE_MONTHS);
  const since = from.toISOString().slice(0, 10);
  const defects = caseDefects(root);
  const rows = files.flatMap(({ name, result: r }): EvalShareRow[] => {
    const day = r.date.slice(0, 10);
    const ids = defects.get(caseKey(r.case, r.agent));
    // ponytail: a result of a case card that changed since the run (other defects) stays out, the site would reject it.
    const same = ids !== undefined && ids.length === r.found.length + r.missed.length && [...r.found, ...r.missed].every((id) => ids.includes(id));
    if (!isCaseName(r.case) || !same || day < since || day > today) return [];
    return [
      {
        key: createHash("sha256").update(basename(name)).digest("hex"),
        day,
        case: r.case,
        agent: r.agent,
        model: closed(EVAL_MODELS, r.model),
        effort: closedEffort(r.effort),
        client: closed(EVAL_CLIENTS, r.client),
        version: r.version,
        defects: ids.length,
        found: r.found,
        false: r.false,
        extra: r.extra,
        acceptable: r.acceptable,
      },
    ];
  });
  return { rows: rows.slice(0, MAX_EVAL_RESULTS), omitted: Math.max(0, rows.length - MAX_EVAL_RESULTS) };
}

const usage = () => (process.stderr.write(`${T.eval.usage}\n`), 2);

/**
 * `aigentrica-mcp eval start CASE AGENT | submit CASE AGENT REPORT | judge CASE AGENT REPORT VERDICTS [--client --model
 * --effort --tokens]`: the same steps as the tool, with files for report and verdicts. 0 success, 1 unusable report,
 * verdicts or agent, 2 wrong usage.
 */
export function runEval(args: string[]): number {
  let positionals: string[];
  let values: { client?: string | undefined; model?: string | undefined; effort?: string | undefined; tokens?: string | undefined };
  try {
    const options = { lang: { type: "string" }, client: { type: "string" }, model: { type: "string" }, effort: { type: "string" }, tokens: { type: "string" } } as const;
    ({ positionals, values } = parseArgs({ args, options, allowPositionals: true }));
  } catch {
    return usage();
  }
  const [step, name = "", agentId = "", ...files] = positionals;
  const arity = { start: 0, submit: 1, judge: 2 }[step ?? ""];
  if (arity === undefined || files.length !== arity || !agentId) return usage();
  if (!isCaseName(name)) return (process.stderr.write(`${T.eval.unknownCase(name, EVAL_CASES.join(", "))}\n`), 1);
  const tokens = values.tokens === undefined ? undefined : Number(values.tokens);
  if (tokens !== undefined && !(Number.isInteger(tokens) && tokens >= 0)) return usage();
  try {
    const c = loadCase(name);
    const read = (file: string) => {
      try {
        return readFileSync(file, "utf8");
      } catch (e) {
        throw new EvalError(`${file}: ${(e as NodeJS.ErrnoException).code ?? String(e)}`);
      }
    };
    if (step === "start") {
      const found = findAgent(selectSquad(loadCatalog(lang)), agentId);
      if (!found) throw new EvalError(T.cli.agentNotFound);
      const { dir, text } = startRun(c, found);
      process.stdout.write(`${T.eval.started(dir, c.name, found.agent.id)}\n\n${text}`);
    } else if (step === "submit") {
      process.stdout.write(`${T.eval.submitted}\n\n${submitRun(c, agentId, read(files[0]!)).task}\n`);
    } else {
      const { result, path } = judgeRun(c, agentId, read(files[0]!), read(files[1]!), { ...values, tokens });
      process.stdout.write(`${T.eval.result(result, path)}\n`);
    }
    return 0;
  } catch (e) {
    if (!(e instanceof EvalError)) throw e;
    process.stderr.write(`${e.message}\n`);
    return 1;
  }
}
