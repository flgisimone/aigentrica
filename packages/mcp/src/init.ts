// `aigentrica-mcp init [folder] [--name "Name"] [--[no-]subagents] [--existing | --for <code>] [--[no-]reminder] [--no-confirm] [--[no-]stop-check] [--no-common]` (F18, in place of agentic-starter):
// creates a project with AIgentrica's governance. It copies starter/ (AGENTS, CONVENTIONS, plan/, audit/, docs/, CI), the
// package's agents/ and, only with --subagents (F34-05), the subagents of .claude/agents/ with the project name and the
// server's agent tool as first step and, outside a git repository, makes the first commit on main and leaves develop
// checked out. Since F150-07 it writes no .mcp.json and no version of AIgentrica in the project: the server is registered
// once for the user (`install`), and the Stop hook calls the global `aigentrica-mcp`. It is the only command that writes: the
// server stays read-only. Without --existing, if even one file already exists it writes nothing.
// Since F32 in the chosen language (--lang, configuration or system): starter and subagents come from starter/<lang>/
// (the subagents from starter/<lang>/.claude/agents/, F59); agents/ is copied whole, with both language folders.
// Since F35 `--existing` brings the rules into a project already under way: it writes only the missing files, skips the
// others and lists them, makes no commit; the plan starts without phases (no F0 «technical base») and without CI, .nvmrc
// and .env.example, which are the technical base of a new project.
// Since F65 `--for <code>` creates a support folder next to the code: the files of --existing, aigentrica.json with the
// relative path of the code, a CLAUDE.md that imports the code's rules and access to the code in .claude/settings.json.
// Nothing is written in the code folder.
// Since F69 `.claude/settings.json` also has `permissions.ask` rules for the irreversible actions (CONFIRM_RULES): Claude
// Code asks the user before running them, whatever the model remembers. With --existing they are merged into a settings
// file already there, adding only the missing ones; --no-confirm leaves them out. Since F142-04 also `permissions.deny`
// (DENY_RULES, F142-03 W10), merged and left out the same way.
// Since F73 a `Stop` hook runs `check --hook` at the end of every answer: with contradictions in plan/ or audit/ the
// answer does not close, once. Merged the same way into a settings file already there; --no-stop-check leaves it out.
// Since F161-22 a new project starts from the user's common values and rules (common-settings.ts): an option wins over the
// saved value, which wins over the default; the rules are copied at the end of AGENTS.md. A file that cannot be used stops
// init before it writes; --no-common ignores it, --existing and --for never read it.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { readCommon, shownCommonPath, type Common } from "./common-settings.ts";
import { AGENTS_DIR, loadCatalog, subagentIds, subagentsDir } from "./catalog.ts";
import { LINK_FILE } from "./project.ts";
import { commonSubagents } from "./project-settings.ts";
import { addProject, setProjectLang } from "./projects.ts";
import { registeredScopes } from "./setup.ts";
import { connectCommand, localState, type TokensaveState } from "./tokensave.ts";
import { isLang, lang as serverLang, setLang, T, TEXTS, type Lang } from "./texts/index.ts";

// starter/ and agents/ live at the repository root and, copied by prepack, at the package root.
const STARTER_DIR = join(dirname(AGENTS_DIR), "starter");
/** AIgentrica's subagents name the project only in this sentence, per language (init.test.ts checks it). */
export const subagentProject = (lang: Lang, name = "AIgentrica") => TEXTS[lang].init.subagentProject(name);
// npm does not publish .gitignore files: in starter/ it is called gitignore (and does not apply to AIgentrica's repository).
const RENAMED: Record<string, string> = { gitignore: ".gitignore" };

function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== ".DS_Store")
    // Paths with «/» on Windows too: they are the keys of the project files.
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .sort();
}

// The server tools a subagent copied with --subagents may call: the name «aigentrica» is the one install registers.
// report since F172-13: a subagent hands in its own report.
const SERVER_TOOLS = ["mcp__aigentrica__agent", "mcp__aigentrica__library", "mcp__aigentrica__report"];

/**
 * A subagent copied with --subagents (F34-05): the server tools among its `tools` and, before the text, the first step
 * that loads its agent with agent. So it goes through the server and the panel shows it among the agents in use.
 */
function serverSubagent(text: string, id: string, lang: Lang): string {
  const end = text.indexOf("\n---\n", 4) + "\n---\n".length;
  const head = text.slice(0, end).replace(/^tools: (.+)$/m, (_, tools: string) => `tools: ${[tools, ...SERVER_TOOLS].join(", ")}`);
  return `${head}\n${TEXTS[lang].init.subagentFirst(id)}\n${text.slice(end)}`;
}

/** A subagent as init writes it: its agent, its name in Claude Code and its path under .claude/agents/. */
export interface SubagentFile {
  id: string;
  name: string;
  file: string;
  text: string;
}

/** Every subagent of AIgentrica for the project `name`, in the order of their paths. */
export function subagentFiles(lang: Lang, name: string): SubagentFile[] {
  const dir = subagentsDir(lang);
  const ids = subagentIds(loadCatalog(), dir);
  return filesIn(dir).map((file) => {
    const text = readFileSync(join(dir, file), "utf8").split(subagentProject(lang)).join(subagentProject(lang, name));
    const subagent = /^name: ([\w-]+)$/m.exec(text)?.[1] ?? "";
    const id = ids.get(subagent);
    if (!id) throw new Error(`subagent without an agent: ${file}`);
    return { id, name: subagent, file, text: serverSubagent(text, id, lang) };
  });
}

/**
 * The command of the UserPromptSubmit hook (F39-01): Claude Code adds what it prints to the context, at every request.
 * node is there because it starts the server; the same command works in sh, PowerShell and cmd: the text is in single
 * quotes inside double ones, and non-ASCII characters become \uXXXX, which no shell touches.
 */
export function reminderCommand(text: string): string {
  if (/['"$`%!\\]/.test(text)) throw new Error(`reminder with shell characters: ${text}`);
  const ascii = text.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return `node -e "console.log('${ascii}')"`;
}

/**
 * The actions the user confirms (F69-01), as Claude Code `permissions.ask` rules: pushes, merges, releases and deploys,
 * which the common rules already put after the user's yes. An `ask` rule wins over an `allow` rule for the same command.
 */
export const CONFIRM_RULES = ["Bash(git push:*)", "Bash(git merge:*)", "Bash(gh pr merge:*)", "Bash(npm publish:*)", "Bash(vercel:*)"];

/**
 * F142-03 W10, F142-04: what the session must not reach, as `permissions.deny` rules: the panel's files (its address and
 * token, the answers, the registry) and the keychain tool's reads and changes. A threshold, not a boundary: Claude Code
 * matches the text of a command and the file tools, not a script that opens the files itself (aigentrica-state
 * plan/142-scritture-approvate.md, «Documentazione di Claude Code»). The boundary is macOS's dialog on github.write.
 */
export const DENY_RULES = [
  "Read(~/.aigentrica/**)",
  "Edit(~/.aigentrica/**)",
  "Bash(security find-generic-password:*)",
  "Bash(security dump-keychain:*)",
  "Bash(security delete-generic-password:*)",
  "Bash(security add-generic-password:*)",
  "Bash(security -i:*)",
  // F142-06 BETELGEUSE-01: the same on Linux, where secret-tool asks nothing (W11).
  "Bash(secret-tool lookup:*)",
  // F166-05 (K12): it prints the secrets too.
  "Bash(secret-tool search:*)",
  "Bash(secret-tool clear:*)",
  "Bash(secret-tool store:*)",
];

/**
 * The command of the Stop hook (F73-03): `check --hook` of the global `aigentrica-mcp` (F150-07), which hands it to the
 * launcher's version in use. No version and no path: the project's settings are the same on every computer, and the same
 * text in sh, PowerShell and cmd. Before F150 it was `npx -y --prefer-offline @aigentrica/mcp@<version> check --hook`.
 */
export const STOP_COMMAND = "aigentrica-mcp check --hook";
// ponytail: 30 s, then Claude Code drops the hook and the answer closes.
const STOP_HOOK = { type: "command", command: STOP_COMMAND, timeout: 30 };
// Ours in either form: a project created before F150 has the one with npx and a version (doctor suggests the new one).
export const isStopCheck = (hook: unknown) => isObject(hook) && /(?:@aigentrica\/mcp@\S+|^aigentrica-mcp) check --hook\b/.test(String(hook.command));

/** Our reminder hook command, in either language (`reminder`, `doctor`). */
export const isReminder = (command: unknown) => Object.values(TEXTS).some((texts) => reminderCommand(texts.init.reminder) === command);

interface ProjectOptions {
  name: string;
  /** Only with --for: the folder of the code, for tokensave's graph_root. A new project's files never say where it is (SEC-177-14). */
  code?: string | undefined;
  date: string;
  lang?: Lang;
  /** Off unless asked for (F34-05). */
  subagents?: boolean | undefined;
  /** The three parts of .claude/settings.json, on unless refused. */
  reminder?: boolean;
  confirm?: boolean;
  stopCheck?: boolean;
  /** The user's common rules (F161-22), already checked by readCommon. */
  rules?: string | undefined;
}

/** The project's .claude/settings.json: its hooks and permissions, undefined with none of them. */
function claudeSettings(lang: Lang, { reminder = true, confirm = true, stopCheck = true }: ProjectOptions): string | undefined {
  if (!reminder && !confirm && !stopCheck) return undefined;
  const hooks = {
    ...(reminder ? { UserPromptSubmit: [{ hooks: [{ type: "command", command: reminderCommand(TEXTS[lang].init.reminder) }] }] } : {}),
    ...(stopCheck ? { Stop: [{ hooks: [STOP_HOOK] }] } : {}),
  };
  const settings = {
    ...(reminder || stopCheck ? { hooks } : {}),
    ...(confirm ? { permissions: { ask: CONFIRM_RULES, deny: DENY_RULES } } : {}),
  };
  return `${JSON.stringify(settings, null, 2)}\n`;
}

/** The section of AGENTS.md with the common rules, between two marks the rules cannot contain (SEC-161-19). */
const commonSection = (rules: string, date: string, lang: Lang) =>
  `<!-- aigentrica:common-rules ${date} -->\n${TEXTS[lang].init.commonRules}\n\n${rules}\n<!-- /aigentrica:common-rules -->\n`;

/** The files of the new project, by relative path, with the placeholders already replaced. */
export function projectFiles(options: ProjectOptions): Map<string, string> {
  const { name, code, date, lang = "it", subagents = false, rules } = options;
  const values: Record<string, string> = { "{{PROJECT_NAME}}": name, "{{GRAPH_ROOT}}": code === undefined ? TEXTS[lang].init.graphRoot : `\`graph_root: "${code}"\``, "{{DATE}}": date };
  const fill = (text: string) => Object.entries(values).reduce((out, [key, value]) => out.split(key).join(value), text);
  const files = new Map<string, string>();
  const starter = join(STARTER_DIR, lang);
  const inStarter = filesIn(starter).filter((file) => !file.startsWith(".claude/"));
  for (const file of inStarter) files.set(RENAMED[file] ?? file, fill(readFileSync(join(starter, file), "utf8")));
  // After fill: a placeholder in the user's text stays as they wrote it.
  if (rules !== undefined) files.set("AGENTS.md", `${files.get("AGENTS.md")!}\n${commonSection(rules, date, lang)}`);
  for (const file of filesIn(AGENTS_DIR)) files.set(`agents/${file}`, readFileSync(join(AGENTS_DIR, file), "utf8"));
  for (const { file, text } of subagents ? subagentFiles(lang, name) : []) files.set(`.claude/agents/${file}`, text);
  const settings = claudeSettings(lang, options);
  if (settings) files.set(".claude/settings.json", settings);
  return files;
}

// The technical base files of a new project: a project under way already has them, or its maintainers choose them.
const NEW_ONLY = [/^\.github\//, /^\.nvmrc$/, /^\.env\.example$/, /^plan\/00-base\.md$/];

/** The files of `init --existing`: no technical base and a plan without phases, with the hint to create them. */
export function existingFiles(files: Map<string, string>, lang: Lang): Map<string, string> {
  const out = new Map([...files].filter(([file]) => !NEW_ONLY.some((pattern) => pattern.test(file))));
  const plan = out.get("plan/README.md")!
    .split("`aigentrica-mcp init`").join("`aigentrica-mcp init --existing`")
    .replace(/^\| F0 \|.*\n/m, "")
    .replace(/^(Ordine|Order): F0 .*$/m, TEXTS[lang].init.noPhases);
  out.set("plan/README.md", plan);
  return out;
}

/**
 * The files of `init --for` (F65-01), from those of --existing: `code` is the code folder relative to the support folder,
 * with «/», and `codeDir` the same folder on disk, to choose which of its rules CLAUDE.md imports.
 */
function supportFiles(files: Map<string, string>, code: string, codeDir: string, lang: Lang): { files: Map<string, string>; imported: string | null } {
  const out = new Map(files);
  out.set(LINK_FILE, `${JSON.stringify({ code }, null, 2)}\n`);
  const rules = ["AGENTS.md", "CLAUDE.md"].find((file) => existsSync(join(codeDir, file)));
  const imported = rules ? `${code}/${rules}` : null;
  if (imported) out.set("CLAUDE.md", `${out.get("CLAUDE.md") ?? "@AGENTS.md\n"}@${imported}\n`);
  const settings = JSON.parse(out.get(".claude/settings.json") ?? "{}") as { permissions?: Record<string, unknown> };
  out.set(".claude/settings.json", `${JSON.stringify({ ...settings, permissions: { ...settings.permissions, additionalDirectories: [code] } }, null, 2)}\n`);
  out.set("plan/README.md", out.get("plan/README.md")!.replace(/^(# .+\n)/, `$1\n${TEXTS[lang].init.forPlan(code)}\n`));
  return { files: out, imported };
}

function git(dir: string, args: string[]): string {
  return execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

// A new repository only if the folder is not already inside one: a project created in a monorepo stays in the monorepo.
function initGit(dir: string): string {
  try {
    if (git(dir, ["rev-parse", "--is-inside-work-tree"]) === "true") return T.init.inRepo;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return T.init.noGit;
  }
  git(dir, ["init", "-q", "-b", "main"]);
  git(dir, ["add", "-A"]);
  try {
    git(dir, ["commit", "-q", "-m", T.init.commit]);
  } catch {
    return T.init.commitFailed;
  }
  git(dir, ["checkout", "-q", "-b", "develop"]);
  return T.init.committed;
}

// The skipped files per folder: agents/ and .claude/agents/ count dozens of files, the list stays a few lines long.
function summarize(files: string[]): string {
  const groups = new Map<string, number>();
  for (const file of files) {
    const key = /^(agents|\.claude\/agents)\//.exec(file)?.[0] ?? file;
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  return [...groups].map(([key, count]) => (key.endsWith("/") ? `${key} (${count})` : key)).join(", ");
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Changes an existing `.claude/settings.json` with `edit`, which returns false if there is nothing to do. A file that is
 * not a JSON object, or whose parts are not in Claude Code's shape (edit throws), is not touched: `bad` is thrown. The
 * rewritten file keeps its indentation (the first of the first indented line, 2 spaces if there is none), line endings
 * and final newline.
 */
function editSettings(file: string, bad: string, edit: (settings: Record<string, unknown>) => boolean): boolean {
  let settings: unknown;
  let text: string;
  try {
    text = readFileSync(file, "utf8");
    settings = JSON.parse(text);
    if (!isObject(settings)) throw new Error();
    if (!edit(settings)) return false;
  } catch {
    throw new Error(bad);
  }
  const indent = /^([ \t]+)\S/m.exec(text)?.[1] ?? 2;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const json = JSON.stringify(settings, null, indent).replace(/\n/g, eol);
  writeFileSync(file, /\r?\n$/.test(text) ? `${json}${eol}` : json);
  return true;
}

/**
 * Adds the reminder to `.claude/settings.json` of an existing project (F44-08, `reminder` command): it creates the file
 * if missing, otherwise adds the hook to `hooks.UserPromptSubmit` leaving the rest as it is. If the reminder is already
 * there, in either language, it does not repeat it.
 */
function addReminder(dir: string, lang: Lang): "added" | "present" {
  const file = join(dir, ".claude", "settings.json");
  const hook = { type: "command", command: reminderCommand(TEXTS[lang].init.reminder) };
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [hook] }] } }, null, 2)}\n`, { flag: "wx" });
    return "added";
  }
  const added = editSettings(file, T.init.reminderBadSettings, (settings) => {
    const hooks = settings.hooks ?? {};
    if (!isObject(hooks)) throw new Error();
    const groups = hooks.UserPromptSubmit ?? [];
    if (!Array.isArray(groups)) throw new Error();
    if (groups.some((group) => isObject(group) && Array.isArray(group.hooks) && group.hooks.some((h) => isObject(h) && isReminder(h.command)))) return false;
    settings.hooks = { ...hooks, UserPromptSubmit: [...groups, { hooks: [hook] }] };
    return true;
  });
  return added ? "added" : "present";
}

/**
 * Merges CONFIRM_RULES into `permissions.ask` and DENY_RULES into `permissions.deny` of an existing
 * `.claude/settings.json` (F69-01, F142-04, init --existing): only the missing rules, at the end, leaving the rest as it
 * is. Returns how many it added.
 */
function addConfirmRules(file: string): number {
  let count = 0;
  editSettings(file, T.init.confirmBadSettings, (settings) => {
    const permissions = settings.permissions ?? {};
    if (!isObject(permissions)) throw new Error();
    const ask = permissions.ask ?? [];
    const deny = permissions.deny ?? [];
    if (!Array.isArray(ask) || !Array.isArray(deny)) throw new Error();
    const missingAsk = CONFIRM_RULES.filter((rule) => !ask.includes(rule));
    const missingDeny = DENY_RULES.filter((rule) => !deny.includes(rule));
    count = missingAsk.length + missingDeny.length;
    if (count === 0) return false;
    settings.permissions = { ...permissions, ask: [...ask, ...missingAsk], deny: [...deny, ...missingDeny] };
    return true;
  });
  return count;
}

/**
 * Adds the Stop hook (F73-03, init --existing and --for) to `hooks.Stop` of an existing `.claude/settings.json`, leaving
 * the rest as it is; not if it is already there, at any version. Returns whether it added it.
 */
function addStopCheck(file: string): boolean {
  return editSettings(file, T.init.stopCheckBadSettings, (settings) => {
    const hooks = settings.hooks ?? {};
    if (!isObject(hooks)) throw new Error();
    const groups = hooks.Stop ?? [];
    if (!Array.isArray(groups)) throw new Error();
    if (groups.some((group) => isObject(group) && Array.isArray(group.hooks) && group.hooks.some(isStopCheck))) return false;
    settings.hooks = { ...hooks, Stop: [...groups, { hooks: [STOP_HOOK] }] };
    return true;
  });
}

/** `aigentrica-mcp reminder [folder]`: the reminder in an existing project; returns the exit code. */
export function runReminder(args: string[]): number {
  try {
    const { values, positionals } = parseArgs({ args, options: { lang: { type: "string" } }, allowPositionals: true });
    if (positionals.length > 1) throw new Error(T.init.reminderUsage);
    if (values.lang !== undefined && !isLang(values.lang)) throw new Error(T.server.langInvalid(values.lang));
    const dir = resolve(positionals[0] ?? ".");
    const done = addReminder(dir, serverLang);
    process.stdout.write(`${done === "added" ? T.init.reminderAdded(join(dir, ".claude", "settings.json")) : T.init.reminderPresent}\n`);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`aigentrica reminder: ${message.replace(/\p{Cc}/gu, " ")}\n`);
    return 1;
  }
}

/**
 * The code folder of --for, relative to the support folder like the value of aigentrica.json (`init plan --for ../code`),
 * resolved with realpath (`real`) and written back with «/» (`code`): it must exist, and neither folder may contain the other.
 */
function codeLink(code: string, dir: string): { real: string; code: string } {
  let real: string;
  try {
    real = realpathSync(resolve(dir, code));
    if (!statSync(real).isDirectory()) throw new Error();
  } catch {
    throw new Error(T.init.forMissing(code));
  }
  // The support folder may not exist yet: compare with its nearest existing ancestor resolved, plus the rest.
  let base = dir;
  while (!existsSync(base)) base = dirname(base);
  const support = join(realpathSync(base), relative(base, dir));
  const inside = (a: string, b: string) => a === b || a.startsWith(b + sep);
  if (inside(support, real) || inside(real, support)) throw new Error(T.init.forNested);
  return { real, code: relative(support, real).split(sep).join("/") };
}

// Both languages: the project's is not chosen yet.
const LANG_QUESTION = "Lingua del progetto / Project language (it, en): ";

/**
 * The project's language (F87-03): --lang, else asked in a terminal; without one (Claude Code's Bash) an error that asks
 * for --lang, never the system's implicitly. The server texts switch to it, for the rest of init.
 */
async function projectLang(flag: string | undefined): Promise<Lang> {
  let value = flag;
  if (value === undefined) {
    if (!process.stdin.isTTY) throw new Error(T.init.langRequired);
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      value = (await rl.question(LANG_QUESTION)).trim().toLowerCase();
    } finally {
      rl.close();
    }
  }
  if (!isLang(value)) throw new Error(T.server.langInvalid(value));
  setLang(value);
  return value;
}

const SETTINGS_FILE = ".claude/settings.json";
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

interface InitArgs {
  dir: string;
  name: string;
  /** With --for, the code folder: real path, and relative to the support folder. */
  link: ReturnType<typeof codeLink> | null;
  existing: boolean;
  /** The --lang given, or the saved one; undefined if there is neither. */
  lang: string | undefined;
  /** The parts of the project that can be asked for or refused. */
  parts: Required<Pick<ProjectOptions, "subagents" | "reminder" | "confirm" | "stopCheck">>;
  /** What comes from the common settings: the values no option replaced, and the rules. */
  common: Common;
  /** The subagents are there because «Agents as subagents» is on (F172-13). */
  followed: boolean;
}

/** The common settings of a new project; a file that cannot be used throws, before anything is written. */
function commonSettings(home = homedir()): Common {
  const { read } = readCommon(home);
  if ("values" in read) return read.values;
  if ("missing" in read) return {};
  const why = "newer" in read ? T.doctor.commonNewer(shownCommonPath) : "unsafe" in read ? T.doctor.dataOpen : read.invalid.join(" ");
  throw new Error(T.init.commonBad(shownCommonPath, why));
}

/** What an option can say of the common values: undefined if it was not given. */
type Given = { [key in "lang" | "subagents" | "reminder" | "stopCheck"]?: string | boolean | undefined };
/** The values and rules a new project takes from `saved`: those no option replaces. */
function notGiven(saved: Common, given: Given): Common {
  const { lang, subagents, reminder, stopCheck, rules } = saved;
  const used = Object.entries({ lang, subagents, reminder, stopCheck, rules }).filter(([key, value]) => value !== undefined && given[key as keyof Given] === undefined);
  return Object.fromEntries(used);
}

/** The checked arguments; a wrong one throws with the message for the user. */
function initArgs(args: string[], home = homedir()): InitArgs {
  const { values, positionals } = parseArgs({ args, options: { name: { type: "string" }, lang: { type: "string" }, subagents: { type: "boolean" }, existing: { type: "boolean" }, for: { type: "string" }, "no-subagents": { type: "boolean" }, reminder: { type: "boolean" }, "no-reminder": { type: "boolean" }, "no-confirm": { type: "boolean" }, "stop-check": { type: "boolean" }, "no-stop-check": { type: "boolean" }, "no-common": { type: "boolean" } }, allowPositionals: true });
  if (positionals.length > 1) throw new Error(T.init.usage);
  if (values.lang !== undefined && !isLang(values.lang)) throw new Error(T.server.langInvalid(values.lang));
  if (values.for !== undefined && values.existing) throw new Error(T.init.forExisting);
  const dir = resolve(positionals[0] ?? ".");
  const link = values.for === undefined ? null : codeLink(values.for, dir);
  const name = (values.name ?? basename(link?.real ?? dir)).trim();
  if (!name || /\p{Cc}/u.test(name)) throw new Error(T.init.badName);
  const asked = (option: "subagents" | "reminder" | "stop-check"): boolean | undefined => {
    const refused = values[`no-${option}` as const];
    if (values[option] && refused) throw new Error(T.init.both(option));
    return values[option] ?? (refused ? false : undefined);
  };
  const given = { lang: values.lang, subagents: asked("subagents"), reminder: asked("reminder"), stopCheck: asked("stop-check") };
  const existing = values.existing ?? false;
  const alone = existing || link !== null || values["no-common"] === true;
  const common = notGiven(alone ? {} : commonSettings(home), given);
  // F172-13: with no choice, «Agents as subagents» on in the common settings needs the files.
  const followed = !alone && given.subagents === undefined && common.subagents === undefined && commonSubagents(home);
  const parts = {
    subagents: given.subagents ?? common.subagents ?? followed,
    reminder: given.reminder ?? common.reminder ?? true,
    confirm: !values["no-confirm"],
    stopCheck: given.stopCheck ?? common.stopCheck ?? true,
  };
  return { dir, name, link, existing, lang: given.lang ?? common.lang, parts, common, followed };
}

/** The files `init` writes with these arguments, before --existing and --for change them. */
const startFiles = ({ name, link, common, parts }: InitArgs, lang: Lang, date = new Date().toISOString().slice(0, 10)) => projectFiles({ name, code: link?.real, date, lang, rules: common.rules, ...parts });

/** F177-07: what `init <dir> --lang <lang>` would write, for the panel to show first: no file is written and the texts keep their language. */
export function newProjectFiles(dir: string, lang: Lang, home: string, date?: string): { files: Map<string, string>; rules: string | undefined } {
  const options = initArgs([dir], home);
  return { files: startFiles(options, lang, date), rules: options.common.rules };
}

/** Writes the files that are not already there; it never overwrites one. */
function writeFiles(dir: string, files: [string, string][]): void {
  for (const [file, text] of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text, { flag: "wx" });
  }
}

/** Adds to a settings file already there what it lacks, one line each; one Claude Code could not read stays as it is. */
function mergeSettings(file: string, { confirm, stopCheck }: InitArgs["parts"]): string[] {
  const lines: string[] = [];
  const step = (merge: () => string) => {
    try {
      lines.push(merge());
    } catch (error) {
      lines.push(reason(error));
    }
  };
  if (confirm)
    step(() => {
      const added = addConfirmRules(file);
      return added > 0 ? T.init.confirmAdded(added) : T.init.confirmPresent;
    });
  // The same for the Stop hook (F73-03).
  if (stopCheck) step(() => (addStopCheck(file) ? T.init.stopCheckAdded : T.init.stopCheckPresent));
  return lines;
}

/** --existing: the missing files written, the settings file merged, and what the user reads about the others. */
function initExisting({ dir, name, parts }: InitArgs, files: Map<string, string>, taken: string[]): string[] {
  const written = [...files].filter(([file]) => !taken.includes(file));
  writeFiles(dir, written);
  const merged = taken.includes(SETTINGS_FILE) ? [T.init.reminderSkipped, ...mergeSettings(join(dir, SETTINGS_FILE), parts)] : [];
  return [
    T.init.added(name, dir, written.length),
    ...(taken.length > 0 ? [T.init.skipped(summarize(taken))] : []),
    // A user's CLAUDE.md does not import the AGENTS.md just written: say so, without touching it.
    ...(taken.includes("CLAUDE.md") && !taken.includes("AGENTS.md") ? [T.init.importAgents] : []),
    ...merged,
    T.init.noCommit,
    "",
    T.init.next,
    ...registration(),
    T.init.step1(dir),
    T.init.stepExisting,
  ];
}

/**
 * F150-09: the project goes into the registry of projects with its name and language, which until F150-07 was --lang in
 * its .mcp.json: the server started in that folder takes it from there (project-lang.ts) and the panel shows the project.
 * A folder the registry refuses (the home, a system folder) or a registry that cannot be written: one line, not an error.
 */
export function registerProject(dir: string, name: string, lang: Lang, home = homedir()): string {
  try {
    const added = addProject(dir, name, home);
    if ("problem" in added) return T.init.notRegistered;
    setProjectLang(home, "added" in added ? added.added.id : added.exists.id, lang);
    return T.init.registered(lang);
  } catch {
    return T.init.notRegistered;
  }
}

/** F150-07: the step to register AIgentrica for the user, if Claude Code does not have it yet. */
function registration(home = homedir()): string[] {
  return registeredScopes(home, home).includes("user") ? [] : [T.init.needsInstall];
}

/** F159: the line on tokensave after the steps, with the folder of the code; none if it is connected but does not answer. */
export function tokensaveNext(codeDir: string, state: TokensaveState = localState(homedir(), codeDir)): string[] {
  if (state.kind === "connected") return [`  ${T.init.tokensaveIndex(codeDir)}`];
  // Not connected, no session creates the index: the line of doctor, with the command that connects it.
  if (state.kind === "unconnected") return [`  ${T.doctor.tokensaveUnconnected(state.version, connectCommand)}`];
  return state.kind === "silent" ? [] : [`  ${T.init.tokensaveAbsent}`];
}

/** Runs the command; returns the exit code. */
export async function runInit(args: string[]): Promise<number> {
  try {
    const options = initArgs(args);
    const { dir, name, link, existing, common, followed } = options;
    await projectLang(options.lang);

    const all = startFiles(options, serverLang);
    const support = link ? supportFiles(existingFiles(all, serverLang), link.code, link.real, serverLang) : null;
    const files = support?.files ?? (existing ? existingFiles(all, serverLang) : all);
    const taken = [...files.keys()].filter((file) => existsSync(join(dir, file)));
    if (taken.length > 0 && !existing) throw new Error(T.init.taken(taken.slice(0, 5).join(", "), Math.max(0, taken.length - 5)));

    let lines: string[];
    if (existing) lines = initExisting(options, files, taken);
    else {
      writeFiles(dir, [...files]);
      lines = support && link
        ? [T.init.forCreated(name, dir, files.size, link.real), support.imported ? T.init.forImport(support.imported) : T.init.forNoImport, initGit(dir), "", T.init.next, ...registration(), T.init.forStep1(dir), T.init.stepExisting]
        : [T.init.created(name, dir, files.size), initGit(dir), "", T.init.next, ...registration(), T.init.step1(dir), T.init.step2];
    }
    // The support folder is the project (its plan/); the code folder is not registered.
    lines.splice(1, 0, registerProject(dir, name, serverLang), ...(Object.keys(common).length > 0 ? [T.init.commonUsed(shownCommonPath, common)] : []), ...(followed ? [T.init.subagentsFollowed] : []));
    lines.push(...tokensaveNext(link?.real ?? dir));
    process.stdout.write([...lines, ""].join("\n"));
    return 0;
  } catch (error) {
    process.stderr.write(`aigentrica init: ${reason(error).replace(/\p{Cc}/gu, " ")}\n`);
    return 1;
  }
}
