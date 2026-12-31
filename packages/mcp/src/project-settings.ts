// F166-04: a project's own squad and panel and, since F172-13, «Agents as subagents» and, since F177-10, its conversation in the Dev Room, in ~/.aigentrica/project-settings.json, and the one place that says which
// value is in effect and where it comes from: the project, the option of the registered command, the common settings,
// the default. A file of its own and not projects.json: a version before F166 refuses a whole registry with a key it does
// not know. Keyed by the registry's id, without paths, names or owners (PRIV-166-01); nothing is read from the project's
// folder (R1). Contract: aigentrica-state docs/f166-contratto.md.
import { lstatSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { canUseConfig, configPath, DEFAULTS, isNewerFormat, KEYS, MAX_AGENTS, readConfig, type Config, type ConfigKey } from "./config.ts";
import { KEY } from "./history.ts";
import { safeDir, writePrivate } from "./local-files.ts";
import { MAX_PROJECTS, registeredAbove } from "./project-lang.ts";
import { VERSION } from "./prompt.ts";
import { T } from "./texts/index.ts";

export const SETTINGS_FILE = "project-settings.json";
export const MAX_SETTINGS_BYTES = 100_000;
export const shownSettingsPath = `~/.aigentrica/${SETTINGS_FILE}`;

/**
 * A missing entry follows the common value; `agents: ""` is every agent, an exception like any other. `conversation`
 * (F177-10) has no common value: the Dev Room shows Claude Code's conversation only where the user said so.
 */
const EntrySchema = z.strictObject({ agents: z.string().max(MAX_AGENTS).optional(), panel: z.boolean().optional(), subagents: z.boolean().optional(), conversation: z.boolean().optional() });
const FileSchema = z.strictObject({
  version: z.literal(1),
  projects: z.record(z.string().regex(KEY), EntrySchema).refine((projects) => Object.keys(projects).length <= MAX_PROJECTS),
});
export type ProjectSettings = z.infer<typeof EntrySchema>;
type ById = Record<string, ProjectSettings>;

/** Why the file, or a save, is refused; the message is for the user. */
export class SettingsError extends Error {}

/** The file's content, for `backup --restore` too; undefined if it is not exactly this format. */
export function parseProjectSettings(text: string): ById | undefined {
  try {
    const parsed = FileSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data.projects : undefined;
  } catch {
    return undefined;
  }
}

/** Every project's settings: none without the file, or without the permission to read it; an unusable file throws SettingsError. */
export function readProjectSettings(home = homedir()): ById {
  const dir = join(home, ".aigentrica");
  const path = join(dir, SETTINGS_FILE);
  let text: string;
  try {
    const stat = lstatSync(path);
    if (!safeDir(dir)) throw new SettingsError(T.projects.registryError.unsafe(shownSettingsPath));
    if (!stat.isFile() || stat.size > MAX_SETTINGS_BYTES || (process.platform !== "win32" && stat.uid !== process.getuid?.())) throw new SettingsError(T.projects.settingsInvalid(shownSettingsPath));
    text = readFileSync(path, "utf8");
  } catch (error) {
    if (error instanceof SettingsError) throw error;
    if (["ENOENT", "ERR_ACCESS_DENIED"].includes((error as NodeJS.ErrnoException).code ?? "")) return {};
    throw new SettingsError(T.projects.settingsInvalid(shownSettingsPath));
  }
  const projects = parseProjectSettings(text);
  if (projects) return projects;
  if (isNewerFormat(text)) throw new SettingsError(T.projects.unknownVersion(shownSettingsPath, String((JSON.parse(text) as { version: unknown }).version), VERSION));
  throw new SettingsError(T.projects.settingsInvalid(shownSettingsPath));
}

/** Why the file cannot be used, for the server's stderr and doctor; undefined if it can, or if it is not there. */
export function settingsProblem(home = homedir()): string | undefined {
  try {
    readProjectSettings(home);
    return undefined;
  } catch (error) {
    if (error instanceof SettingsError) return error.message;
    throw error;
  }
}

/** One project's entries; none if the file cannot be used. */
export function ownSettings(home: string, id: string): ProjectSettings {
  try {
    return readProjectSettings(home)[id] ?? {};
  } catch (error) {
    if (error instanceof SettingsError) return {};
    throw error;
  }
}

/** Call it under projects.lock (projects.ts), over what readProjectSettings gave. */
export function writeProjectSettings(home: string, projects: ById): void {
  writePrivate(join(home, ".aigentrica"), SETTINGS_FILE, `${JSON.stringify({ version: 1, projects }, null, 2)}\n`);
}

/** The common settings, null without a file that can be used: as the server starts. */
function commonConfig(home: string): Config | null {
  const path = configPath(home);
  const read = canUseConfig(path) ? readConfig(path) : undefined;
  return read && "config" in read ? read.config : null;
}

/** F172-13: the common value of «Agents as subagents», which a new project's files follow. */
export const commonSubagents = (home: string) => commonConfig(home)?.subagents ?? DEFAULTS.subagents;

export type Source = "project" | "command" | "common" | "default";
/** `project`: the id of the registered project that decided, the folder's own or the closest one above it. */
type InEffect<V> = { value: V; from: Exclude<Source, "project"> } | { value: V; from: "project"; project: string };
export type Effective = { [K in ConfigKey]: InEffect<Config[K]> };

/**
 * What a session started in `root` uses, entry by entry; without `root`, the common values. `flags`: the options of the
 * server's command. A squad `goodSquad` refuses is passed over. `common`: the saved configuration, if the caller has it.
 * An unusable project-settings.json counts as no exception: who must say so calls settingsProblem.
 */
export function effective(home: string, flags: Partial<Config>, root?: string, goodSquad: (agents: string) => boolean = () => true, common: Config | null = commonConfig(home)): Effective {
  const above = root === undefined ? [] : registeredAbove(home, root);
  let saved: ById = {};
  try {
    if (above.length > 0) saved = readProjectSettings(home);
  } catch (error) {
    if (!(error instanceof SettingsError)) throw error;
  }
  const inEffect = (key: ConfigKey): InEffect<unknown> => {
    for (const { id, lang } of above) {
      const value = key === "lang" ? lang : key === "agents" || key === "panel" || key === "subagents" ? saved[id]?.[key] : undefined;
      if (value !== undefined && (key !== "agents" || goodSquad(value as string))) return { value, from: "project", project: id };
    }
    if (flags[key] !== undefined) return { value: flags[key], from: "command" };
    // An empty language is one never chosen (chooseLang).
    if (common && !(key === "lang" && common.lang === "")) return { value: common[key], from: "common" };
    return { value: DEFAULTS[key], from: "default" };
  };
  // Each value comes from a source typed as Config, key by key.
  return Object.fromEntries(KEYS.map((key) => [key, inEffect(key)])) as Effective;
}
