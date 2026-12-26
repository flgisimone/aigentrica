// Saved configuration (F29): the form's choices in ~/.aigentrica/config.json, one per user, valid from the next
// session. The flags of the server command take precedence, key by key. The server writes it only after the form; the
// content has a fixed schema, without paths, projects or dates (PRIV-CFG-01). The eval results and, since F82, the session
// history (history.ts) are other files.
// The path comes only from os.homedir(): no AIgentrica environment variable moves it (SEC-CFG-01).
import { createHash } from "node:crypto";
import { chmodSync, constants, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { writeChoice } from "./history-choice.ts";
import { takeLock } from "./local-files.ts";
import { isLang, lang, T } from "./texts/index.ts";

export interface Config {
  /** Language of the texts (F32): «it», «en» or empty for the system one. */
  lang: string;
  /** The team, like --agents; empty or missing: all agents. */
  agents: string;
  panel: boolean;
  updateCheck: boolean;
  /** F150: the launcher installs a verified newer version by itself; off, only the notice of updateCheck. */
  autoUpdate: boolean;
  /** F150-05: hours after publication before the automatic update installs a version; only upwards from 24. */
  updateWaitHours: number;
  /** The local session history (F82), on by default: the panel says where it is and how to turn it off. */
  history: boolean;
  /** F153: the terminal in the panel's Dev Room, on by default; off, its routes answer 404 and node-pty is never loaded. */
  terminal: boolean;
}
export type ConfigKey = keyof Config;

// Since F29 everything on at the first installation (the user's choice, 2026-11-21): panel, notice, history.
// F150-05: the automatic update on by default too, announced by install and migrate (PRIV-150-05).
export const DEFAULTS: Config = { lang: "", agents: "", panel: true, updateCheck: true, autoUpdate: true, updateWaitHours: 24, history: true, terminal: true };
export const MAX_CONFIG_BYTES = 4096;
export const MAX_AGENTS = 500;
export const KEYS = ["lang", "agents", "panel", "updateCheck", "autoUpdate", "updateWaitHours", "history", "terminal"] as const satisfies readonly ConfigKey[];
export const MIN_WAIT_HOURS = 24;
export const MAX_WAIT_HOURS = 720;

export const configPath = (home = homedir()) => join(home, ".aigentrica", "config.json");
/** The path to show the user, with ~ in place of the home folder. */
export const shownPath = "~/.aigentrica/config.json";

/**
 * The rename (F54): if there is only ~/.agentrica/config.json it copies it to ~/.aigentrica, with the same permissions
 * as writeConfig; the old file stays. The content is not looked at here: readConfig checks it as for any file.
 * ponytail: an error (permissions, disk) is ignored and counts as a missing file; to remove after 1.x.
 */
export function migrateLegacyConfig(home = homedir()): void {
  const path = configPath(home);
  const legacy = join(home, ".agentrica", "config.json");
  if (!canUseConfig(path) || !canUseConfig(legacy) || existsSync(path) || !existsSync(legacy)) return;
  try {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    copyFileSync(legacy, path, constants.COPYFILE_EXCL);
    chmodSync(path, 0o600);
  } catch {
    // vedi sopra
  }
}

/**
 * With the Node permission model (--permission) the server reads and writes the file only if allowed: without
 * permission no reading and no form (SEC-CFG-04). Without --permission, process.permission does not exist.
 */
export function canUseConfig(path: string): boolean {
  const permission = (process as { permission?: { has(scope: string, reference?: string): boolean } }).permission;
  if (!permission) return true;
  const dir = dirname(path);
  return permission.has("fs.read", dir) && permission.has("fs.write", dir);
}

/** Strict reading (SEC-CFG-02): only version 1 and the known keys with the right type. Otherwise undefined. */
export function parseConfig(raw: string): Config | undefined {
  if (Buffer.byteLength(raw) > MAX_CONFIG_BYTES) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return undefined;
  // ponytail: «ratings» (until 2.1.0) is still accepted and dropped, so a file saved before F120 stays valid; to remove at 3.0.
  const { version, ratings: _ratings, ...rest } = data as Record<string, unknown>;
  if (version !== 1 || Object.keys(rest).some((key) => !(KEYS as readonly string[]).includes(key))) return undefined;
  const config = { ...DEFAULTS };
  for (const key of KEYS) {
    const value = rest[key];
    if (value === undefined) continue;
    if (typeof value !== typeof DEFAULTS[key]) return undefined;
    (config as Record<string, unknown>)[key] = value;
  }
  return valid(config) ? config : undefined;
}

const valid = (config: Config) =>
  config.agents.length <= MAX_AGENTS &&
  (config.lang === "" || isLang(config.lang)) &&
  Number.isInteger(config.updateWaitHours) &&
  config.updateWaitHours >= MIN_WAIT_HOURS &&
  config.updateWaitHours <= MAX_WAIT_HOURS;

/** `newer`: valid JSON of a later version of the format, which this package must not rewrite. */
export type ReadResult = { config: Config } | { missing: true } | { invalid: string; newer?: true };

/** The saved file: missing, valid or invalid (with the reason, never the content). */
export const readConfig = (path: string): ReadResult => readConfigFile(path).read;

/** F161-21: what a file contained when it was read, to refuse a save over a file changed since (409). */
export const fingerprintOf = (text: string) => createHash("sha256").update(text).digest("hex");
export const NO_FILE = "missing";
const UNREADABLE = "unreadable";

/** A file of a later version of its format: a whole version above 1. */
export function isNewerFormat(text: string): boolean {
  try {
    const version = (JSON.parse(text) as { version?: unknown } | null)?.version;
    return Number.isInteger(version) && (version as number) > 1;
  } catch {
    return false;
  }
}

/** readConfig with the fingerprint of the same reading. */
export function readConfigFile(path: string): { read: ReadResult; fingerprint: string } {
  try {
    if (statSync(path).size > MAX_CONFIG_BYTES) return { read: { invalid: T.config.tooBig }, fingerprint: UNREADABLE };
    const text = readFileSync(path, "utf8");
    const config = parseConfig(text);
    return { read: config ? { config } : { invalid: T.config.badFormat, ...(isNewerFormat(text) ? { newer: true } : {}) }, fingerprint: fingerprintOf(text) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { read: { missing: true }, fingerprint: NO_FILE };
    return { read: { invalid: (error as NodeJS.ErrnoException).code ?? T.config.unreadable }, fingerprint: UNREADABLE };
  }
}

/**
 * The file's content. F153: «terminal» only when off, so the versions before 2.15.0, which refuse a key they do not know,
 * still read the file of a user who never switched it off (after a rollback, or in a session not yet updated).
 */
export function savedForm(config: Config): Record<string, unknown> {
  const { terminal, ...rest } = config;
  return { version: 1, ...rest, ...(terminal ? {} : { terminal }) };
}

/** Atomic write (SEC-CFG-03): folder 0700, temporary file 0600 in the same folder, then rename. */
export function writeConfig(path: string, config: Config): void {
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = join(dir, `config.${process.pid}.tmp`);
  writeFileSync(temp, `${JSON.stringify(savedForm(config), null, 2)}\n`, { mode: 0o600 });
  chmodSync(temp, 0o600);
  renameSync(temp, path);
}

/** Why a file was not written; `locked`: this process cannot write it. */
export type Refusal = "changed" | "busy" | "invalid" | "newer" | "locked";
export const configLockPath = (path: string) => join(dirname(path), "config.lock");

/**
 * F161-21: the only way to change config.json (the page, the switch of the automatic update, configure): under
 * config.lock it reads the file again and writes what `change` makes of it, so nobody writes back values read before
 * someone else's change (F161-ARC-02). `expected`: the fingerprint the caller started from. An invalid file is written
 * over only with `overInvalid` (configure, SEC-CFG-02), one of a later version never.
 * `recordWithoutPanel`: `history --on`, which is that choice in any case (F165).
 * ponytail: the versions before F161 do not take the lock: a write in the same milliseconds can still be lost.
 */
export function updateConfig(path: string, change: (saved: Config | undefined) => Config, { expected, overInvalid = false, recordWithoutPanel = false }: { expected?: string; overInvalid?: boolean; recordWithoutPanel?: boolean } = {}): { config: Config } | { refused: Refusal; code?: string } {
  if (!canUseConfig(path)) return { refused: "locked" };
  let release: (() => void) | null = null;
  try {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    release = takeLock(configLockPath(path));
    if (!release) return { refused: "busy" };
    const { read, fingerprint } = readConfigFile(path);
    if ("invalid" in read && read.newer) return { refused: "newer" };
    if ("invalid" in read && !overInvalid) return { refused: "invalid" };
    if (expected !== undefined && expected !== fingerprint) return { refused: "changed" };
    const config = change("config" in read ? read.config : undefined);
    // F165 (PRIV-165-01): a save that leaves the panel off and the history on, and changes one of the two, is the user's
    // choice to record without the panel. Written first: if config.json then fails, the panel stays on and nothing changes.
    const before = "config" in read ? read.config : DEFAULTS;
    if (recordWithoutPanel || (!config.panel && config.history && (before.panel || !before.history))) writeChoice(dirname(path), "on");
    writeConfig(path, config);
    return { config };
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    return { refused: "locked", ...(code ? { code } : {}) };
  } finally {
    release?.();
  }
}

/**
 * The choices fixed by the server's options, for the server itself and for the panel, which reads them from the
 * registration in Claude Code (F161-21). Throws on an unknown or contradictory option. --no-auto-update is the
 * launcher's, which takes it away before starting the server.
 */
export function serverFlags(args: string[]): Partial<Config> {
  const flags: Partial<Config> = {};
  const { values } = parseArgs({
    args,
    options: {
      lang: { type: "string" },
      agents: { type: "string" },
      panel: { type: "boolean" },
      "no-panel": { type: "boolean" },
      // ponytail: accepted and ignored since F120 (2.2.0), so a client configuration written before still starts; to remove at 3.0.
      "no-ratings": { type: "boolean" },
      "no-update-check": { type: "boolean" },
      "no-auto-update": { type: "boolean" },
      "no-history": { type: "boolean" },
    },
  });
  if (values.panel && values["no-panel"]) throw new Error(T.server.panelBoth);
  if (values.lang !== undefined) {
    if (!isLang(values.lang)) throw new Error(T.server.langInvalid(values.lang));
    flags.lang = values.lang;
  }
  if (values.agents !== undefined) flags.agents = values.agents;
  if (values.panel) flags.panel = true;
  if (values["no-panel"]) flags.panel = false;
  if (values["no-update-check"]) flags.updateCheck = false;
  if (values["no-auto-update"]) flags.autoUpdate = false;
  if (values["no-history"]) flags.history = false;
  return flags;
}

/** The form fields, without those fixed by a flag; the proposed values are those of `base`. */
export function configForm(base: Config, fixed: ReadonlySet<ConfigKey>) {
  const f = T.config.form;
  const fields = {
    // F87-03: Italian or English only; a saved "" (the system's, before 1.21.0) proposes the language in use.
    lang: { type: "string" as const, title: f.lang, description: f.langHelp, enum: ["it", "en"], enumNames: f.langNames, default: base.lang || lang },
    agents: { type: "string" as const, title: f.agents, description: f.agentsHelp, maxLength: MAX_AGENTS, default: base.agents },
    panel: { type: "boolean" as const, title: f.panel, description: f.panelHelp, default: base.panel },
    updateCheck: { type: "boolean" as const, title: f.updateCheck, description: f.updateCheckHelp, default: base.updateCheck },
    autoUpdate: { type: "boolean" as const, title: f.autoUpdate, description: f.autoUpdateHelp, default: base.autoUpdate },
    updateWaitHours: { type: "integer" as const, title: f.updateWaitHours, description: f.updateWaitHoursHelp, minimum: MIN_WAIT_HOURS, maximum: MAX_WAIT_HOURS, default: base.updateWaitHours },
    history: { type: "boolean" as const, title: f.history, description: f.historyHelp, default: base.history },
    terminal: { type: "boolean" as const, title: f.terminal, description: f.terminalHelp, default: base.terminal },
  };
  return { type: "object" as const, properties: Object.fromEntries(KEYS.filter((key) => !fixed.has(key)).map((key) => [key, fields[key]])) };
}

/** The form answers on top of `base` (SEC-CFG-05): a value of the wrong type makes everything invalid. */
export function parseConfigForm(base: Config, content: Record<string, unknown> | undefined): Config | undefined {
  const config = { ...base };
  for (const key of KEYS) {
    const value = content?.[key];
    if (value === undefined) continue;
    if (typeof value !== typeof DEFAULTS[key]) return undefined;
    (config as Record<string, unknown>)[key] = typeof value === "string" ? value.trim() : value;
  }
  return valid(config) ? config : undefined;
}

export const configMessage = (fixed: ReadonlySet<ConfigKey>) => T.config.message(shownPath, fixed.size > 0);
