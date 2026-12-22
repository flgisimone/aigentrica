// `aigentrica-mcp migrate [folder] [--all] [--yes] [--tracked]` (F150-08): removes what versions before F150 left in a
// project, so the project uses the user-scope launcher (`install`) and updates by itself. Three kinds of item:
// - the «aigentrica» entry of the project's .mcp.json (project scope, `init` and `add --project` before 2.13.0);
// - the «aigentrica» entry of the folder in ~/.claude.json (local scope, `add --local`);
// - a Stop hook with npx and a version in .claude/settings.json or settings.local.json (`init` before 2.13.0), which
//   becomes STOP_COMMAND.
// It shows the preview and writes only after a confirmation; a file tracked by git changes only with a second, separate
// ok (the user's choice, 2026-12-22), because the change goes to the repository. The local entry is removed by Claude
// Code (`claude mcp remove`, without a shell): ~/.claude.json is the client's file. The project files are changed here,
// as `init` writes them; a link or anything that is not a regular file is not touched.
// The language given with --lang to the entry (F87-03) moves to the registry of projects first, so it is not lost.
// The user-scope entry is not touched: `doctor` reports a pinned one and `install` replaces it with the launcher.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, sep } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { runAsync, type Run } from "./client-config.ts";
import { configPath, DEFAULTS, readConfig } from "./config.ts";
import { realRoot } from "./history.ts";
import { isStopCheck, STOP_COMMAND } from "./init.ts";
import { addProject, readRegistry, setProjectLang, type Project } from "./projects.ts";
import { clientServers } from "./setup.ts";
import { isLang, T, type Lang } from "./texts/index.ts";

const NAME = "aigentrica";
export const SETTINGS_FILES = [".claude/settings.json", ".claude/settings.local.json"] as const;
type SettingsFile = (typeof SETTINGS_FILES)[number];

export type Item =
  | { kind: "project"; file: ".mcp.json"; tracked: boolean; version?: string | undefined; lang?: Lang | undefined; removesFile: boolean }
  | { kind: "local"; version?: string | undefined; lang?: Lang | undefined }
  | { kind: "hook"; file: SettingsFile; tracked: boolean; command: string };

/** What migrate would do in one folder: the items, the language to keep and whether the folder must be registered for it. */
export interface Plan {
  root: string;
  items: Item[];
  /** The --lang of an entry, when the registry has no language for the folder yet. */
  lang?: Lang;
  /** The folder is not in the registry: it is added, only to keep its language. */
  register: boolean;
  /** Hash of everything above: the panel sends it back, so what is written is what the page showed. */
  fingerprint: string;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The version pinned in an entry's args (npx -y @aigentrica/mcp@x.y.z), if any. */
export const pinnedVersion = (entry: unknown) => /@aigentrica\/mcp@(\d+\.\d+\.\d+)\b/.exec(JSON.stringify(entry ?? null))?.[1];

/** The language given to an entry with --lang (F87-03), if it is one AIgentrica has. */
export function entryLang(entry: unknown): Lang | undefined {
  const args = isObject(entry) && Array.isArray(entry.args) ? entry.args.map(String) : [];
  const at = args.findIndex((arg) => arg === "--lang" || arg.startsWith("--lang="));
  const value = at === -1 ? undefined : args[at]!.includes("=") ? args[at]!.slice("--lang=".length) : args[at + 1];
  return isLang(value) ? value : undefined;
}

const MAX_FILE_BYTES = 1_000_000;

/**
 * A regular file of the project, read; undefined if missing, a link, too large, unreadable, or in a folder that leads out
 * of the project (a .claude that is a link elsewhere): what is read here may be written back (F138-S3, readInside).
 */
function readRegular(path: string): string | undefined {
  try {
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return undefined;
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

/** The project file `file` of `root`, if its folder is really inside `root`. */
function projectPath(root: string, file: string): string | undefined {
  const path = join(root, file);
  try {
    const dir = realRoot(dirname(path));
    return dir === root || dir.startsWith(root + sep) ? path : undefined;
  } catch {
    return undefined;
  }
}

const readProjectFile = (root: string, file: string) => {
  const path = projectPath(root, file);
  return path ? readRegular(path) : undefined;
};

function parseObject(text: string | undefined): Record<string, unknown> | undefined {
  if (text === undefined) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** A .git in the folder or in one above it. */
function inRepository(dir: string): boolean {
  return existsSync(join(dir, ".git")) || (dirname(dir) !== dir && inRepository(dirname(dir)));
}

/** Whether git tracks the file; anything unclear (no git, not a repository, error) counts as tracked, so it asks. */
export function gitTracked(root: string, file: string): boolean {
  const run = spawnSync("git", ["-C", root, "ls-files", "--error-unmatch", "--", file], { encoding: "utf8", timeout: 10_000, windowsHide: true });
  if (run.error) return true;
  if (run.status === 0) return true;
  // 1 with «did not match»: a repository without that file. 128: not a repository, but also one git refuses to read (a
  // folder of another owner), where the file may be tracked (CR-150-05).
  return run.status === 128 ? inRepository(root) : run.status !== 1;
}

/** The Stop hooks with an old command in a settings object, as [group index, hook index]. */
function oldHooks(settings: Record<string, unknown>): Array<[number, number, string]> {
  const groups = isObject(settings.hooks) && Array.isArray(settings.hooks.Stop) ? settings.hooks.Stop : [];
  const out: Array<[number, number, string]> = [];
  groups.forEach((group, g) => {
    if (!isObject(group) || !Array.isArray(group.hooks)) return;
    group.hooks.forEach((hook, h) => {
      if (isStopCheck(hook) && (hook as { command: unknown }).command !== STOP_COMMAND) out.push([g, h, String((hook as { command: unknown }).command)]);
    });
  });
  return out;
}

export interface FindDeps {
  home: string;
  tracked?: (root: string, file: string) => boolean;
}

/** The per-project items of a folder (its real path); nothing is written. */
export function findItems(root: string, { home, tracked = gitTracked }: FindDeps): Item[] {
  const items: Item[] = [];
  const mcpJson = parseObject(readProjectFile(root, ".mcp.json"));
  const servers = mcpJson && isObject(mcpJson.mcpServers) ? mcpJson.mcpServers : undefined;
  if (servers && Object.hasOwn(servers, NAME)) {
    const entry = servers[NAME];
    const removesFile = Object.keys(mcpJson!).length === 1 && Object.keys(servers).length === 1;
    items.push({ kind: "project", file: ".mcp.json", tracked: tracked(root, ".mcp.json"), version: pinnedVersion(entry), lang: entryLang(entry), removesFile });
  }
  const local = clientServers(home, root).local[NAME];
  if (local !== undefined) items.push({ kind: "local", version: pinnedVersion(local), lang: entryLang(local) });
  for (const file of SETTINGS_FILES) {
    const settings = parseObject(readProjectFile(root, file));
    const found = settings ? oldHooks(settings) : [];
    if (found.length > 0) items.push({ kind: "hook", file, tracked: tracked(root, file), command: found[0]![2] });
  }
  return items;
}

const registered = (home: string, root: string): Project | undefined => {
  const read = readRegistry(home);
  return "projects" in read ? read.projects.find((p) => p.root === root) : undefined;
};

/** The --lang of the entries: the local one wins, as in Claude Code. */
export function itemsLang(items: readonly Item[]): Lang | undefined {
  for (const kind of ["local", "project"] as const) {
    const found = items.find((i) => i.kind === kind);
    if (found && found.kind !== "hook" && found.lang) return found.lang;
  }
  return undefined;
}

/** The plan for a folder: items, the language to keep (local wins, as in Claude Code) and its fingerprint. */
export function planFor(root: string, deps: FindDeps): Plan {
  const items = findItems(root, deps);
  const project = registered(deps.home, root);
  const given = itemsLang(items);
  const lang = given && !project?.lang ? given : undefined;
  const register = lang !== undefined && project === undefined;
  const fingerprint = createHash("sha256").update(JSON.stringify({ root, items, lang, register })).digest("hex").slice(0, 32);
  return { root, items, ...(lang ? { lang } : {}), register, fingerprint };
}

/** The user-scope entry Claude Code falls back to once the project's are gone; without one, migrate does not start. */
export const userEntry = (home: string, root: string): unknown => clientServers(home, root).user[NAME];

export type Outcome = "done" | "skipped" | "failed";
export interface Applied {
  item: Item;
  outcome: Outcome;
}
export interface ApplyResult {
  applied: Applied[];
  /** The language moved to the registry, or why not. */
  lang?: Lang;
  langFailed?: boolean;
  /** Claude Code's command is missing: the local entry stays. */
  noClaude?: boolean;
}

/** Writes JSON as `init` does: two spaces and a final newline. */
const writeJson = (path: string, value: unknown) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

/** Removes the entry from .mcp.json, or the file when it held only that. */
function dropProjectEntry(root: string, item: Extract<Item, { kind: "project" }>): boolean {
  const path = projectPath(root, ".mcp.json");
  const data = path ? parseObject(readRegular(path)) : undefined;
  if (!data || !isObject(data.mcpServers) || !Object.hasOwn(data.mcpServers, NAME)) return false;
  if (item.removesFile && Object.keys(data).length === 1 && Object.keys(data.mcpServers).length === 1) {
    rmSync(path!);
    return true;
  }
  const { [NAME]: _, ...rest } = data.mcpServers;
  writeJson(path!, { ...data, mcpServers: rest });
  return true;
}

/** Puts STOP_COMMAND in place of every old Stop hook of the file, leaving the rest as it is. */
function fixHooks(root: string, file: SettingsFile): boolean {
  const path = projectPath(root, file);
  const settings = path ? parseObject(readRegular(path)) : undefined;
  if (!settings) return false;
  const found = oldHooks(settings);
  if (found.length === 0) return false;
  const groups = (settings.hooks as { Stop: Array<{ hooks: Array<Record<string, unknown>> }> }).Stop;
  for (const [g, h] of found) groups[g]!.hooks[h] = { ...groups[g]!.hooks[h], command: STOP_COMMAND };
  writeJson(path!, settings);
  return true;
}

export interface ApplyDeps {
  home: string;
  /** Claude Code's command, started in the folder (local scope). */
  run: Run;
  /** The second ok: files tracked by git are changed too. */
  tracked: boolean;
}

/** Carries out a plan: language first, then the local entry, then the files. */
export async function applyPlan(plan: Plan, { home, run, tracked }: ApplyDeps): Promise<ApplyResult> {
  const result: ApplyResult = { applied: [] };
  if (plan.lang) {
    try {
      if (plan.register) {
        const added = addProject(plan.root, undefined, home);
        if ("problem" in added) throw new Error(added.problem);
      }
      if (setProjectLang(home, plan.root, plan.lang) === undefined) throw new Error("not registered");
      result.lang = plan.lang;
    } catch {
      result.langFailed = true;
    }
  }
  for (const item of plan.items) {
    if (item.kind === "local") {
      const removed = await run("claude", ["mcp", "remove", NAME, "--scope", "local"]);
      if (removed.missing) result.noClaude = true;
      result.applied.push({ item, outcome: removed.status === 0 ? "done" : "failed" });
      continue;
    }
    if (item.tracked && !tracked) {
      result.applied.push({ item, outcome: "skipped" });
      continue;
    }
    let changed = false;
    try {
      changed = item.kind === "project" ? dropProjectEntry(plan.root, item) : fixHooks(plan.root, item.file);
    } catch {
      changed = false;
    }
    result.applied.push({ item, outcome: changed ? "done" : "failed" });
  }
  return result;
}

/** The folders of `--all`: the registered projects present on disk and the folders with a local entry in ~/.claude.json. */
export function allRoots(home: string, read = (path: string) => readFileSync(path, "utf8")): string[] {
  const roots = new Set<string>();
  const registry = readRegistry(home);
  for (const p of "projects" in registry ? registry.projects : []) roots.add(p.root);
  let projects: Record<string, unknown> = {};
  try {
    const data: unknown = JSON.parse(read(join(home, ".claude.json")));
    if (isObject(data) && isObject(data.projects)) projects = data.projects;
  } catch {
    // No client file: only the registry.
  }
  for (const [folder, config] of Object.entries(projects)) {
    if (isObject(config) && isObject(config.mcpServers) && Object.hasOwn(config.mcpServers, NAME)) roots.add(folder);
  }
  const real = new Set<string>();
  for (const root of roots) {
    try {
      if (statSync(root).isDirectory()) real.add(realRoot(root));
    } catch {
      // A folder that is gone has nothing to migrate.
    }
  }
  return [...real].sort();
}

/** One line per item, for the terminal. */
export function itemText(item: Item): string {
  const m = T.migrate;
  const tracked = item.kind !== "local" && item.tracked ? m.tracked : "";
  if (item.kind === "project") return `${item.removesFile ? m.projectFile(item.version) : m.projectEntry(item.version)}${tracked}`;
  if (item.kind === "local") return m.local(item.version);
  return `${m.hook(item.file, item.command)}${tracked}`;
}

function planText(plan: Plan, home: string): string {
  const m = T.migrate;
  const lines = [m.folder(plan.root.startsWith(home) ? `~${plan.root.slice(home.length)}` : plan.root)];
  for (const item of plan.items) lines.push(`  - ${itemText(item)}`);
  if (plan.lang) lines.push(`  - ${plan.register ? m.langRegister(plan.lang) : m.lang(plan.lang)}`);
  return lines.join("\n");
}

function resultText(result: ApplyResult): string[] {
  const m = T.migrate;
  const lines = result.applied.map(({ item, outcome }) => `  ${outcome === "done" ? "✓" : outcome === "skipped" ? "·" : "✗"} ${itemText(item)}${outcome === "skipped" ? m.skippedTracked : ""}`);
  if (result.lang) lines.push(`  ✓ ${m.langMoved(result.lang)}`);
  if (result.langFailed) lines.push(`  ✗ ${m.langFailed}`);
  if (result.noClaude) lines.push(`  ${m.noClaude}`);
  return lines;
}

export interface MigrateIo {
  out(text: string): void;
  /** A yes/no question; undefined when there is no terminal to ask in. */
  ask?: ((question: string) => Promise<boolean>) | undefined;
  run(root: string): Run;
  tracked?: (root: string, file: string) => boolean;
  autoUpdate(): boolean;
}

async function askTerminal(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^(s|si|sì|y|yes)$/i.test((await rl.question(`${question} `)).trim());
  } finally {
    rl.close();
  }
}

const REAL_IO: MigrateIo = {
  out: (text) => process.stdout.write(`${text}\n`),
  ask: process.stdin.isTTY ? askTerminal : undefined,
  run: (root) => runAsync(process.platform, root),
  autoUpdate: () => {
    const read = readConfig(configPath());
    return "config" in read ? read.config.autoUpdate && read.config.updateCheck : DEFAULTS.autoUpdate;
  },
};

interface MigrateArgs {
  roots: string[];
  yes: boolean;
  tracked: boolean;
}

/** The folders and the oks given on the command line; undefined for wrong usage. */
function migrateArgs(args: string[], home: string): MigrateArgs | undefined {
  try {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { lang: { type: "string" }, all: { type: "boolean" }, yes: { type: "boolean" }, tracked: { type: "boolean" } } });
    if (positionals.length > 1 || (values.all && positionals.length > 0)) return undefined;
    return { roots: values.all ? allRoots(home) : [realRoot(positionals[0] ?? ".")], yes: values.yes ?? false, tracked: values.tracked ?? false };
  } catch {
    return undefined;
  }
}

/**
 * The two oks: the first for everything, the second for the files tracked by git. «stop» when nothing is to be written,
 * with the code to exit with (already said why).
 */
async function confirmations(io: MigrateIo, given: MigrateArgs, trackedFiles: number): Promise<{ tracked: boolean } | { stop: number }> {
  const m = T.migrate;
  if (given.yes) return { tracked: given.tracked };
  if (!io.ask) return (io.out(m.needYes), { stop: 1 });
  if (!(await io.ask(m.confirm))) return (io.out(m.cancelled), { stop: 0 });
  if (trackedFiles === 0 || given.tracked) return { tracked: given.tracked };
  return { tracked: await io.ask(m.confirmTracked(trackedFiles)) };
}

/** `migrate [folder] [--all] [--yes] [--tracked]`: 0 done or nothing to do, 1 refused or failed, 2 wrong usage. */
export async function runMigrate(args: string[], home = homedir(), io: MigrateIo = REAL_IO): Promise<number> {
  const m = T.migrate;
  const given = migrateArgs(args, home);
  if (!given) return (io.out(m.usage), 2);
  const deps = { home, ...(io.tracked ? { tracked: io.tracked } : {}) };
  const plans = given.roots.map((root) => planFor(root, deps)).filter((plan) => plan.items.length > 0);
  if (plans.length === 0) return (io.out(m.nothing), 0);
  io.out(m.preview);
  for (const plan of plans) io.out(planText(plan, home));
  if (!userEntry(home, plans[0]!.root)) return (io.out(m.noUser), 1);
  const trackedFiles = plans.reduce((sum, p) => sum + p.items.filter((i) => i.kind !== "local" && i.tracked).length, 0);
  const ok = await confirmations(io, given, trackedFiles);
  if ("stop" in ok) return ok.stop;
  let failed = false;
  for (const plan of plans) {
    const result = await applyPlan(plan, { home, run: io.run(plan.root), tracked: ok.tracked });
    io.out(m.folder(plan.root));
    for (const line of resultText(result)) io.out(line);
    failed ||= result.langFailed === true || result.applied.some((a) => a.outcome === "failed");
  }
  if (trackedFiles > 0) io.out(ok.tracked ? m.commitTracked : m.trackedLeft);
  io.out(io.autoUpdate() ? T.setup.autoUpdateOn : T.setup.autoUpdateOff);
  io.out(m.restart);
  return failed ? 1 : 0;
}
