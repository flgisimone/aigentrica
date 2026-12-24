// Saved configuration (F29): the form's choices in ~/.aigentrica/config.json, one per user, valid from the next
// session. The flags of the server command take precedence, key by key. The server writes it only after the form; the
// content has a fixed schema, without paths, projects or dates (PRIV-CFG-01). The eval results and, since F82, the session
// history (history.ts) are other files.
// The path comes only from os.homedir(): no AIgentrica environment variable moves it (SEC-CFG-01).
import { chmodSync, constants, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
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

export type ReadResult = { config: Config } | { missing: true } | { invalid: string };

/** The saved file: missing, valid or invalid (with the reason, never the content). */
export function readConfig(path: string): ReadResult {
  try {
    if (statSync(path).size > MAX_CONFIG_BYTES) return { invalid: T.config.tooBig };
    const config = parseConfig(readFileSync(path, "utf8"));
    return config ? { config } : { invalid: T.config.badFormat };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { missing: true };
    return { invalid: (error as NodeJS.ErrnoException).code ?? T.config.unreadable };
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
