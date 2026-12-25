// The panel's «Common settings» (F161-21): GET /api/settings and the two saves, of config.json and new-projects.json.
// Only the panel's process imports this module: no MCP tool writes the common values or the rules, which become
// instructions for the agents (R-161-27; settings-api.test.ts checks it). Answers never carry the registered command,
// only the name and value of the entries it fixes. Contract: aigentrica-state docs/f161-impostazioni.md §2-§4.
import { accessSync, constants, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { loadCatalog } from "./catalog.ts";
import { COMMON_FILE, commonProblems, readCommon, type Common, type CommonErrors, type CommonRead } from "./common-settings.ts";
import { canUseConfig, configPath, DEFAULTS, MAX_AGENTS, MAX_WAIT_HOURS, MIN_WAIT_HOURS, readConfigFile, serverFlags, updateConfig, type Config, type Refusal } from "./config.ts";
import { safeDir, takeLock, writePrivate } from "./local-files.ts";
import { parentFolder } from "./new-project.ts";
import { dataDir } from "./projects.ts";
import { selectSquad } from "./prompt.ts";
import { clientServers } from "./setup.ts";
import { lang, T } from "./texts/index.ts";

type State = "ok" | "missing" | "invalid" | "newer" | "locked";
interface FileView<V> {
  state: State;
  /** What the file says, the defaults without it; null when it cannot be used. */
  values: V | null;
  /** Sent back with a save, which is refused if the file has changed since. */
  fingerprint: string;
}
export interface SettingsView {
  /** `fixed`: the entries set by the options of the command registered in Claude Code for the user. */
  config: FileView<Config> & { fixed: Partial<Config> };
  newProjects: FileView<Common>;
  /** The panel still works with entries read at its start: «Restart» applies the saved ones. */
  restart: boolean;
}
type Reply = { status: number; result?: unknown; text?: string };
const bad = (): Reply => ({ status: 400, text: T.panel.badRequest });

/** A folder that does not exist yet can be created; one that cannot be written makes its files «locked». */
function writable(dir: string): boolean {
  try {
    accessSync(dir, constants.W_OK);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}

/** new-projects.json is kept only in a folder closed to others (safeDir), or in one still to be created. */
function closed(dir: string): boolean {
  try {
    return safeDir(dir);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}

/** Where the server's own options start in a registered command: after the script or the package. */
const SCRIPT = /(?:^|[\\/])(?:server\.[jt]s|start\.mjs)$|^@aigentrica\/mcp(?:@.*)?$/;

/**
 * The entries fixed by the command registered in Claude Code for the user, read as the server reads them. Not seen: a
 * registration inside one project, other clients, CLAUDE_CONFIG_DIR (the page says so). A command the server would
 * refuse fixes nothing.
 */
export function fixedEntries(home: string): Partial<Config> {
  const args = (clientServers(home, home).user.aigentrica as { args?: unknown } | undefined)?.args;
  if (!Array.isArray(args) || !args.every((arg) => typeof arg === "string")) return {};
  try {
    const flags = serverFlags(args.slice(args.findIndex((arg) => SCRIPT.test(arg)) + 1));
    // Without the check there is nothing to install (launcher/main.ts).
    return flags.updateCheck === false ? { ...flags, autoUpdate: false } : flags;
  } catch {
    return {};
  }
}

function configView(home: string): SettingsView["config"] {
  const path = configPath(home);
  const fixed = fixedEntries(home);
  if (!canUseConfig(path)) return { state: "locked", values: null, fingerprint: "locked", fixed };
  const { read, fingerprint } = readConfigFile(path);
  if ("invalid" in read) return { state: read.newer ? "newer" : "invalid", values: null, fingerprint, fixed };
  const state = !writable(dirname(path)) ? "locked" : "config" in read ? "ok" : "missing";
  return { state, values: "config" in read ? read.config : DEFAULTS, fingerprint, fixed };
}

const commonState = (read: CommonRead): State => ("values" in read ? "ok" : "missing" in read ? "missing" : "newer" in read ? "newer" : "unsafe" in read ? "locked" : "invalid");

function commonView(home: string): FileView<Common> {
  const { read, fingerprint } = readCommon(home);
  const state = commonState(read);
  const values = "values" in read ? read.values : state === "missing" ? {} : null;
  return { state: values && !(writable(dataDir(home)) && closed(dataDir(home))) ? "locked" : state, values, fingerprint };
}

export const settingsView = (home: string, restart: boolean): SettingsView => ({ config: configView(home), newProjects: commonView(home), restart });

/** 409: nothing written, with why and the file as it is now, from which the page offers «Reload» or «Save anyway». */
const refused = (reason: Refusal, current: unknown): Reply => ({ status: 409, result: { reason, current } });

const ConfigChanges = z.strictObject({
  fingerprint: z.string().max(100),
  changes: z.strictObject({
    lang: z.enum(["it", "en"]).optional(),
    agents: z.string().max(MAX_AGENTS).optional(),
    panel: z.boolean().optional(),
    updateCheck: z.boolean().optional(),
    autoUpdate: z.boolean().optional(),
    updateWaitHours: z.number().optional(),
    history: z.boolean().optional(),
    // SEC-161-17: from the page the terminal is only turned off; back on, only with configure.
    terminal: z.literal(false).optional(),
  }),
});

/** Why the team cannot be saved, naming what is not recognised; undefined if it can. */
function squadProblem(agents: string): string | undefined {
  if (agents === "") return undefined;
  const names = agents.split(",").map((name) => name.trim()).filter((name) => name !== "");
  if (names.length === 0) return T.settings.squadEmpty;
  const full = loadCatalog(lang);
  const unknown = names.filter((name) => {
    try {
      return selectSquad(full, name).length === 0;
    } catch {
      return true;
    }
  });
  return unknown.length > 0 ? T.settings.squadUnknown(unknown.join(", ")) : undefined;
}

/** POST /api/settings/config: only the entries the user changed, over the file as it is. */
export function saveConfig(home: string, sent: unknown): Reply {
  const parsed = ConfigChanges.safeParse(sent);
  if (!parsed.success) return bad();
  const changes = Object.fromEntries(Object.entries(parsed.data.changes).filter(([, value]) => value !== undefined)) as Partial<Config>;
  const fixed = fixedEntries(home);
  if (Object.keys(changes).some((key) => key in fixed)) return bad();
  if (changes.agents !== undefined) changes.agents = changes.agents.trim();
  const errors: Partial<Record<keyof Config, string>> = {};
  const squad = changes.agents === undefined ? undefined : squadProblem(changes.agents);
  if (squad) errors.agents = squad;
  const hours = changes.updateWaitHours;
  if (hours !== undefined && !(Number.isInteger(hours) && hours >= MIN_WAIT_HOURS && hours <= MAX_WAIT_HOURS)) errors.updateWaitHours = T.settings.wait(MIN_WAIT_HOURS, MAX_WAIT_HOURS);
  if (Object.keys(errors).length > 0) return { status: 422, result: { errors } };
  const written = updateConfig(configPath(home), (saved) => ({ ...DEFAULTS, ...saved, ...changes }), { expected: parsed.data.fingerprint });
  return "refused" in written ? refused(written.refused, configView(home)) : { status: 200, result: configView(home) };
}

const CommonValues = z.strictObject({
  fingerprint: z.string().max(100),
  values: z.strictObject({
    parent: z.string().optional(),
    lang: z.enum(["it", "en"]).optional(),
    owner: z.string().optional(),
    stateRepo: z.boolean().optional(),
    subagents: z.boolean().optional(),
    reminder: z.boolean().optional(),
    stopCheck: z.boolean().optional(),
    rules: z.string().optional(),
  }),
});
type Sent = z.infer<typeof CommonValues>["values"];
/** Today's behaviour: a value equal to it leaves the key out of the file. */
const TODAY = { stateRepo: false, subagents: false, reminder: true, stopCheck: true } as const;

/** What the file would hold: no empty text nor value equal to today's, the rules with \n and no space at the end. */
function cleaned(sent: Sent): Common {
  const text = { parent: sent.parent?.trim(), owner: sent.owner?.trim(), rules: sent.rules?.replace(/\r\n?/g, "\n").trimEnd() };
  const kept = Object.entries({ ...sent, ...text }).filter(([key, value]) => value !== undefined && value !== "" && value !== (TODAY as Record<string, unknown>)[key]);
  return Object.fromEntries(kept) as Common;
}

/** The checks, with the folder looked for on the disk only if it changed (UX-161-08); gives its real path. */
function checked(home: string, values: Common, saved: Common, platform: NodeJS.Platform): { values: Common } | { errors: CommonErrors } {
  if (values.parent === undefined || values.parent === saved.parent) {
    const errors = commonProblems(values);
    return Object.keys(errors).length > 0 ? { errors } : { values };
  }
  const folder = parentFolder(home, values.parent, platform);
  const found = "real" in folder ? { ...values, parent: folder.real } : values;
  const errors = { ...commonProblems(found), ...("problem" in folder ? { parent: folder.problem } : {}) };
  return Object.keys(errors).length > 0 ? { errors } : { values: found };
}

/** POST /api/settings/new-projects: every value, under new-projects.lock and only over the file the page had read. */
export function saveCommon(home: string, sent: unknown, now = new Date(), platform: NodeJS.Platform = process.platform): Reply {
  const parsed = CommonValues.safeParse(sent);
  if (!parsed.success) return bad();
  const dir = dataDir(home);
  let release: (() => void) | null = null;
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!safeDir(dir)) return refused("locked", commonView(home));
    release = takeLock(join(dir, "new-projects.lock"));
    if (!release) return refused("busy", commonView(home));
    const { read, fingerprint } = readCommon(home);
    if (!("values" in read) && !("missing" in read)) return refused("newer" in read ? "newer" : "unsafe" in read ? "locked" : "invalid", commonView(home));
    if (fingerprint !== parsed.data.fingerprint) return refused("changed", commonView(home));
    const saved = "values" in read ? read.values : {};
    const result = checked(home, cleaned(parsed.data.values), saved, platform);
    if ("errors" in result) return { status: 422, result };
    const { rules } = result.values;
    // UX-161-06: the date is the rules', not the file's, and only the server writes it.
    const changedAt = rules === undefined ? undefined : rules === saved.rules ? saved.rulesChangedAt : now.toISOString();
    writePrivate(dir, COMMON_FILE, `${JSON.stringify({ version: 1, ...result.values, ...(changedAt ? { rulesChangedAt: changedAt } : {}) }, null, 2)}\n`);
    return { status: 200, result: commonView(home) };
  } catch {
    return refused("locked", commonView(home));
  } finally {
    release?.();
  }
}
