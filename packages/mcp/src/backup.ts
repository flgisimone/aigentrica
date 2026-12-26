// `backup` (F83): copies AIgentrica's local data, ~/.aigentrica/ (configuration, registry of projects, eval results, session history), into a
// dated folder readable only by the user, and `backup --restore <folder>` puts it back. Choices of the user (2026-12-06):
// a plain folder, no compressed archive (Node has no tar and no dependency is added), restore as a command.
// Only known files move, in both directions: config.json, projects.json (F140-09), new-projects.json (F161-21), history-choice.json (F165, with the configuration), eval/<name>.json, history/<key>/<session>.jsonl, regular files
// (links are not followed) within the size caps; a name is matched against a pattern, never used as a free path, so
// nothing is written outside the destination. Restore refuses when ~/.aigentrica already holds data, unless --force,
// which overwrites files with the same name and leaves the others. No network, no models.
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { COMMON_FILE, MAX_COMMON_BYTES, parseCommon } from "./common-settings.ts";
import { configLockPath, configPath, MAX_CONFIG_BYTES, parseConfig } from "./config.ts";
import { CHOICE_FILE, MAX_CHOICE_BYTES, parseChoice } from "./history-choice.ts";
import { KEY, MAX_SESSION_BYTES, SESSION } from "./history.ts";
import { takeLock } from "./local-files.ts";
import { MAX_REGISTRY_BYTES, validRegistry } from "./projects.ts";
import { VERSION } from "./prompt.ts";
import { T } from "./texts/index.ts";

/** The file that marks a backup folder: restore accepts only a folder that has it. */
export const MARKER = "aigentrica-backup.json";
const EVAL_NAME = /^[A-Za-z0-9._-]{1,200}\.json$/;
// ponytail: an eval result is a few KB; the cap only keeps out a file that is not one.
const MAX_EVAL_BYTES = 1_000_000;

export interface Item {
  kind: "config" | "choice" | "registry" | "common" | "eval" | "history";
  /** Path segments below the data folder, each matched against its pattern. */
  parts: string[];
  bytes: number;
}

const dataDir = (home: string) => join(home, ".aigentrica");

/** A regular file within `max` bytes, or undefined (missing, a link, a folder, too big). */
function fileSize(path: string, max: number): number | undefined {
  try {
    const stat = lstatSync(path);
    return stat.isFile() && stat.size <= max ? stat.size : undefined;
  } catch {
    return undefined;
  }
}

/** Real folders only, with a name the pattern accepts. */
function names(dir: string, pattern: RegExp, folders: boolean): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => pattern.test(folders ? e.name : e.name.replace(/\.jsonl$/, "")) && (folders ? e.isDirectory() : true))
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

/** The AIgentrica files in a data folder (~/.aigentrica or a backup), by the same rules in both directions. */
export function listItems(base: string): Item[] {
  const items: Item[] = [];
  const add = (kind: Item["kind"], parts: string[], max: number) => {
    const bytes = fileSize(join(base, ...parts), max);
    if (bytes !== undefined) items.push({ kind, parts, bytes });
  };
  add("config", ["config.json"], MAX_CONFIG_BYTES);
  add("choice", [CHOICE_FILE], MAX_CHOICE_BYTES);
  add("registry", ["projects.json"], MAX_REGISTRY_BYTES);
  add("common", [COMMON_FILE], MAX_COMMON_BYTES);
  for (const name of names(join(base, "eval"), EVAL_NAME, false)) add("eval", ["eval", name], MAX_EVAL_BYTES);
  for (const key of names(join(base, "history"), KEY, true)) {
    for (const name of names(join(base, "history", key), SESSION, false)) {
      if (name.endsWith(".jsonl")) add("history", ["history", key, name], MAX_SESSION_BYTES);
    }
  }
  return items;
}

/** Copies the items from `from` to `to`: folders 0700, files 0600. */
function copyItems(items: readonly Item[], from: string, to: string): void {
  for (const item of items) {
    const target = join(to, ...item.parts);
    mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
    copyFileSync(join(from, ...item.parts), target);
    chmodSync(target, 0o600);
  }
}

/** The totals for the messages: files per kind, history projects, size. */
function totals(items: readonly Item[]) {
  const history = items.filter((i) => i.kind === "history");
  return {
    config: items.some((i) => i.kind === "config"),
    registry: items.some((i) => i.kind === "registry"),
    common: items.some((i) => i.kind === "common"),
    evals: items.filter((i) => i.kind === "eval").length,
    sessions: history.length,
    projects: new Set(history.map((i) => i.parts[1])).size,
    size: `${Math.max(1, Math.round(items.reduce((sum, i) => sum + i.bytes, 0) / 1024))} KB`,
  };
}

/** The backup folder's name, from the local time: aigentrica-backup-20261206-143000. */
export const backupName = (now: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `aigentrica-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
};

/** The real path of `path`, or of its nearest existing ancestor plus the rest. */
function realish(path: string): string {
  let base = resolve(path);
  const rest: string[] = [];
  while (!existsSync(base) && dirname(base) !== base) {
    rest.unshift(base.slice(dirname(base).length).replace(/^[\\/]/, ""));
    base = dirname(base);
  }
  return join(realpathSync(base), ...rest);
}

const inside = (a: string, b: string) => a === b || a.startsWith(b + sep);

/** Creates the backup in `parent`; returns the exit code. */
export function makeBackup(parent: string, home: string, now = new Date()): number {
  const b = T.backup;
  const items = listItems(dataDir(home));
  if (items.length === 0) {
    process.stdout.write(`${b.nothing}\n`);
    return 0;
  }
  const real = realish(parent);
  if (inside(real, realish(dataDir(home)))) {
    process.stderr.write(`${b.insideData}\n`);
    return 1;
  }
  const dest = join(real, backupName(now));
  try {
    mkdirSync(real, { recursive: true, mode: 0o700 });
    mkdirSync(dest, { mode: 0o700 });
    copyItems(items, dataDir(home), dest);
    writeFileSync(join(dest, MARKER), `${JSON.stringify({ version: 1, package: VERSION, created: now.toISOString() }, null, 2)}\n`, { mode: 0o600 });
  } catch (error) {
    process.stderr.write(`${b.failed((error as NodeJS.ErrnoException).code ?? String(error))}\n`);
    return 1;
  }
  const t = totals(items);
  process.stdout.write(`${b.done(dest, t.config, t.registry, t.common, t.evals, t.sessions, t.projects, t.size)}\n`);
  return 0;
}

/** Restores `folder` into ~/.aigentrica; returns the exit code. */
export function restoreBackup(folder: string, home: string, force: boolean): number {
  const b = T.backup;
  let source: string;
  try {
    source = realpathSync(folder);
    const marker: unknown = JSON.parse(readFileSync(join(source, MARKER), "utf8"));
    if (typeof marker !== "object" || marker === null || (marker as { version?: unknown }).version !== 1) throw new Error();
  } catch {
    process.stderr.write(`${b.notBackup(folder, MARKER)}\n`);
    return 1;
  }
  // F165: the notice already given is not data of the user's: alone it does not stop a restore.
  const present = listItems(dataDir(home)).filter((item) => item.kind !== "choice");
  if (present.length > 0 && !force) {
    const t = totals(present);
    process.stderr.write(`${b.dataPresent(t.config, t.registry, t.common, t.evals, t.sessions)}\n`);
    return 1;
  }
  const items = listItems(source).filter((item) => {
    if (item.kind === "config") return parseConfig(readFileSync(join(source, "config.json"), "utf8")) !== undefined;
    if (item.kind === "choice") return parseChoice(readFileSync(join(source, CHOICE_FILE), "utf8")) !== undefined;
    // SEC-161-18: the same checks as a save, so a copy changed by hand does not bring rules the page would refuse.
    if (item.kind === "common") return "values" in parseCommon(readFileSync(join(source, COMMON_FILE), "utf8"));
    if (item.kind !== "registry") return true;
    try {
      return validRegistry(JSON.parse(readFileSync(join(source, "projects.json"), "utf8")));
    } catch {
      return false;
    }
  });
  const skippedConfig = existsSync(join(source, "config.json")) && !items.some((i) => i.kind === "config");
  const skippedRegistry = existsSync(join(source, "projects.json")) && !items.some((i) => i.kind === "registry");
  const skippedCommon = existsSync(join(source, COMMON_FILE)) && !items.some((i) => i.kind === "common");
  const releases: (() => void)[] = [];
  try {
    mkdirSync(dataDir(home), { recursive: true, mode: 0o700 });
    chmodSync(dataDir(home), 0o700);
    // F161-21: not in the middle of a save from the panel or from configure.
    for (const lock of [configLockPath(configPath(home)), join(dataDir(home), "new-projects.lock")]) {
      const release = takeLock(lock);
      if (!release) {
        process.stderr.write(`${T.settings.busy}\n`);
        return 1;
      }
      releases.push(release);
    }
    copyItems(items, source, dataDir(home));
  } catch (error) {
    process.stderr.write(`${b.failed((error as NodeJS.ErrnoException).code ?? String(error))}\n`);
    return 1;
  } finally {
    for (const release of releases) release();
  }
  const t = totals(items);
  process.stdout.write(`${b.restored(t.config, t.registry, t.common, t.evals, t.sessions, t.projects)}${skippedConfig ? `\n${b.badConfig}` : ""}${skippedRegistry ? `\n${b.badRegistry}` : ""}${skippedCommon ? `\n${b.badCommon}` : ""}\n`);
  return 0;
}

/** `backup [folder]` and `backup --restore <folder> [--force]`: 0 done, 1 refused or failed, 2 wrong usage. */
export function runBackup(args: string[], home = homedir(), now = new Date()): number {
  let values: { restore?: string; force?: boolean };
  let positionals: string[];
  try {
    ({ values, positionals } = parseArgs({ args, options: { lang: { type: "string" }, restore: { type: "string" }, force: { type: "boolean" } }, allowPositionals: true }));
    if (positionals.length > 1 || (values.restore !== undefined && positionals.length > 0) || (values.force && values.restore === undefined)) throw new Error();
  } catch {
    process.stderr.write(`${T.backup.usage}\n`);
    return 2;
  }
  if (values.restore !== undefined) return restoreBackup(values.restore, home, values.force ?? false);
  return makeBackup(positionals[0] ?? home, home, now);
}
