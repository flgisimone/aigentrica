// Common settings (F161-21): ~/.aigentrica/new-projects.json, the values and the working rules every new project starts
// from. Here the file's schema, its checks and its reading, for the panel, init, doctor and backup --restore: one
// validation for all of them (SEC-161-18), because the rules become instructions for the agents of every new project.
// Writing is only in settings-api.ts, imported by the panel's process alone (R-161-27). Contract: aigentrica-state
// docs/f161-impostazioni.md §1 and audit/2026-12-25-f161/report-sicurezza-impostazioni.md.
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { fingerprintOf, isNewerFormat, NO_FILE } from "./config.ts";
import { safeDir } from "./local-files.ts";
import { dataDir, isRepo } from "./projects.ts";
import { T } from "./texts/index.ts";

export const COMMON_FILE = "new-projects.json";
export const shownCommonPath = `~/.aigentrica/${COMMON_FILE}`;
export const commonPath = (home: string) => join(dataDir(home), COMMON_FILE);
export const MAX_COMMON_BYTES = 16_000;
export const MAX_RULES_BYTES = 6000;
export const MAX_PARENT_BYTES = 1024;

/** A missing key means today's behaviour. */
const CommonSchema = z.strictObject({
  /** The folder new projects go in: its real path when saved; it can be gone, so every use checks it again. */
  parent: z.string().min(1).optional(),
  lang: z.enum(["it", "en"]).optional(),
  owner: z.string().optional(),
  stateRepo: z.boolean().optional(),
  subagents: z.boolean().optional(),
  reminder: z.boolean().optional(),
  stopCheck: z.boolean().optional(),
  rules: z.string().min(1).optional(),
  /** When the rules' text last changed from the page (UX-161-06); a change by hand does not move it. */
  rulesChangedAt: z.iso.datetime().optional(),
});
export type Common = z.infer<typeof CommonSchema>;

/** One reason the rules are refused: never the line's text (SEC-161-18), which could be the token. */
export interface RuleProblem {
  /** From 1; null for the whole text. */
  line: number | null;
  text: string;
}
export interface CommonErrors {
  parent?: string;
  owner?: string;
  rules?: RuleProblem[];
}

const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}\p{Default_Ignorable_Code_Point}]/u;
/** The known forms of the services' tokens (SEC-161-16); a password or an unknown form passes. */
const TOKENS: readonly [service: string, form: RegExp][] = [
  ["GitHub", /github_pat_\w{22,}|gh[pousr]_[0-9A-Za-z]{36}/],
  ["GitLab", /glpat-[\w-]{20}/],
  ["Anthropic", /sk-ant-[\w-]{20,}/],
  ["OpenAI", /sk-(?:proj|svcacct|admin)-[\w-]{20,}|sk-[0-9A-Za-z]{20}T3BlbkFJ[0-9A-Za-z]{20}/],
  ["AWS", /\b(?:AKIA|ASIA)[A-Z2-7]{16}\b/],
  ["Slack", /xox[abprs]-[\w-]{10,}/],
  ["Stripe", /\b[sr]k_(?:live|test)_[0-9A-Za-z]{10,}/],
  ["npm", /\bnpm_[0-9A-Za-z]{36}/],
  ["Google", /\bAIza[\w-]{35}/],
];
const PRIVATE_KEY = /-----BEGIN[ A-Z0-9]*PRIVATE KEY/;

/** Where a block can start: after the marks of a list or a quote. */
const FENCE_LIKE = /^[\s>*+\-\d.)]*(?:`{3}|~{3})/;
const HTML_TO_THE_END = /^[\s>*+\-\d.)]*<(?:pre|script|style|textarea|[!?])/i;
/** HTML at the start of a block, or a tag that can hold a backtick or goes on in the next line. */
const HTML = /^[\s>*+\-\d.)]*<[a-z/]|<[a-z/!?][^>]*(?:["'`]|$)/i;
/** Inline code on one line; not with a «|», which in a table separates the cells even there. */
const SPAN = /(?<![`\\])`[^`|]+`(?!`)/g;
const blank = (code: string) => " ".repeat(code.length);

/** The line that closes the block opened at `start`; -1 if that line opens none or the block is never closed. */
function fenceEnd(lines: readonly string[], start: number): number {
  const [, ticks, tildes] = /^(?:(`{3,})[^`]*|(~{3,}).*)$/.exec(lines[start]!) ?? [];
  const mark = ticks ?? tildes;
  if (!mark) return -1;
  const close = new RegExp(`^ {0,3}${mark[0]!}{${mark.length},}[ \t]*$`);
  return lines.findIndex((line, i) => i > start && close.test(line));
}

/**
 * The lines with Markdown code blanked. In doubt it is not code, so the check stays strict (SEC-161-14): a block counts
 * only from the first column, closed, and with no other fence before it that was not understood; inline code only if every
 * backtick of its line pairs up; neither after HTML, up to a blank line (to the end for the tags that go past it).
 * Tried against two Markdown parsers: aigentrica-state audit/2026-12-25-f161/evidence/f161-24-confronto-markdown.mjs.
 */
function withoutCode(text: string): string[] {
  const lines = text.split("\n");
  let fences = true;
  let doubt: "none" | "span" | "html" | "all" = "none";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    // Only spaces and tabs, as in Markdown: a line with a no-break space does not end a paragraph.
    if (/^[ \t]*$/.test(line)) {
      if (doubt !== "all") doubt = "none";
      continue;
    }
    if (FENCE_LIKE.test(line)) {
      const end = fences && (doubt === "none" || doubt === "span") ? fenceEnd(lines, i) : -1;
      if (end > 0) {
        lines.fill("", i, end + 1);
        i = end;
        doubt = "none";
        continue;
      }
      fences = false;
    }
    if (HTML_TO_THE_END.test(line)) doubt = "all";
    else if (doubt !== "all" && HTML.test(line)) doubt = "html";
    if (doubt !== "none") continue;
    const rest = line.replace(SPAN, blank);
    if (rest.includes("`")) doubt = "span";
    else lines[i] = rest;
  }
  return lines;
}
/** What Claude Code would read as the import of a file; not an e-mail address. */
const IMPORT = /(?<![\w.%+-])@[^\s@]/;

/** SEC-161-14, 15, 16 and 19 and the length: every reason the rules cannot be saved nor used. */
export function rulesProblems(rules: string): RuleProblem[] {
  const t = T.settings;
  const out: RuleProblem[] = [];
  const over = Buffer.byteLength(rules) - MAX_RULES_BYTES;
  if (over > 0) out.push({ line: null, text: t.rulesLong(over) });
  const prose = withoutCode(rules);
  for (const [index, content] of rules.split("\n").entries()) {
    const line = index + 1;
    const service = TOKENS.find(([, form]) => form.test(content))?.[0];
    if (service) out.push({ line, text: t.token(line, service) });
    if (PRIVATE_KEY.test(content)) out.push({ line, text: t.privateKey(line) });
    const hidden = HIDDEN.exec(content.replaceAll("\t", "").replace(/\p{RGI_Emoji}/gv, ""))?.[0];
    if (hidden !== undefined) out.push({ line, text: t.invisible(line, `U+${hidden.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`) });
    if (content.includes("<!--")) out.push({ line, text: t.comment(line) });
    if (IMPORT.test(prose[index]!)) out.push({ line, text: t.importsFile(line) });
  }
  return out;
}

/** Everything wrong in the values, without looking at the disk: a restored folder can be another computer's. */
export function commonProblems({ parent, owner, rules }: Common): CommonErrors {
  const errors: CommonErrors = {};
  if (parent !== undefined && Buffer.byteLength(parent) > MAX_PARENT_BYTES) errors.parent = T.settings.parentLong;
  else if (parent !== undefined && /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(parent)) errors.parent = T.newProject.folderInvisible;
  if (owner !== undefined && !isRepo(`${owner}/a`)) errors.owner = T.newProject.owner;
  const problems = rules === undefined ? [] : rulesProblems(rules);
  if (problems.length > 0) errors.rules = problems;
  return errors;
}

/** `invalid`: what to fix, for doctor and init, without the content. `unsafe`: the folder is open to others or not the user's. */
export type CommonRead = { values: Common } | { missing: true } | { newer: true } | { unsafe: true } | { invalid: string[] };

const FileSchema = CommonSchema.extend({ version: z.literal(1) }).refine((file) => file.rulesChangedAt === undefined || file.rules !== undefined);

export function parseCommon(text: string): Exclude<CommonRead, { missing: true } | { unsafe: true }> {
  if (Buffer.byteLength(text) > MAX_COMMON_BYTES) return { invalid: [T.settings.tooBig] };
  if (isNewerFormat(text)) return { newer: true };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { invalid: [T.config.badFormat] };
  }
  const parsed = FileSchema.safeParse(data);
  if (!parsed.success) return { invalid: [T.config.badFormat] };
  const { version: _, ...values } = parsed.data;
  const { parent, owner, rules = [] } = commonProblems(values);
  const invalid = [...(parent ? [`parent: ${parent}`] : []), ...(owner ? [`owner: ${owner}`] : []), ...rules.map((r) => r.text)];
  return invalid.length > 0 ? { invalid } : { values };
}

/** The file with the checks of the registry (readRegistry): a regular file of this user, in a folder closed to others. */
export function readCommon(home: string): { read: CommonRead; fingerprint: string } {
  const path = commonPath(home);
  try {
    const stat = lstatSync(path);
    if (!safeDir(dataDir(home))) return { read: { unsafe: true }, fingerprint: "unsafe" };
    if (!stat.isFile() || (process.platform !== "win32" && stat.uid !== process.getuid?.())) return { read: { invalid: [T.config.unreadable] }, fingerprint: "unreadable" };
    if (stat.size > MAX_COMMON_BYTES) return { read: { invalid: [T.settings.tooBig] }, fingerprint: "unreadable" };
    const text = readFileSync(path, "utf8");
    return { read: parseCommon(text), fingerprint: fingerprintOf(text) };
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    return code === "ENOENT" ? { read: { missing: true }, fingerprint: NO_FILE } : { read: { invalid: [code ?? T.config.unreadable] }, fingerprint: "unreadable" };
  }
}
