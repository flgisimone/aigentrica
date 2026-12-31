// The settings of one project (F166-07 and, for «Agents as subagents», F172-13, at the end) and the panel's «Common settings» (F161-21): GET /api/settings and the two saves, of config.json and new-projects.json.
// Only the panel's process imports this module: no MCP tool writes the common values or the rules, which become
// instructions for the agents (R-161-27; settings-api.test.ts checks it). Answers never carry the registered command,
// only the name and value of the entries it fixes. Contract: aigentrica-state docs/f161-impostazioni.md §2-§4.
import { accessSync, constants, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { loadCatalog } from "./catalog.ts";
import { COMMON_FILE, commonProblems, readCommon, type Common, type CommonErrors, type CommonRead } from "./common-settings.ts";
import { canUseConfig, configPath, DEFAULTS, MAX_AGENTS, MAX_WAIT_HOURS, MIN_WAIT_HOURS, readConfigFile, updateConfig, type Config, type Refusal } from "./config.ts";
import { historyActive } from "./history.ts";
import { safeDir, takeLock, writePrivate } from "./local-files.ts";
import { parentFolder } from "./new-project.ts";
import { resolveProject } from "./panel-api.ts";
import { commonSubagents, effective, ownSettings, SettingsError, settingsProblem, type Source } from "./project-settings.ts";
import { dataDir, readRegistry, registryProblem, setProjectSettings } from "./projects.ts";
import { squadProblem } from "./prompt.ts";
import { addSubagents, subagentState, type SubagentState } from "./subagents.ts";
import { fixedEntries, fixedIn } from "./setup.ts";
import { choices } from "./switches.ts";
import { chooseLang, lang, T, type Lang } from "./texts/index.ts";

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
  config: FileView<Config> & {
    fixed: Partial<Config>;
    /** F165-07: on in the file, but the panel is off and the user never chose the history without it: nothing is recorded (PRIV-165-04). */
    historyUnchosen: boolean;
  };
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

function configView(home: string): SettingsView["config"] {
  const path = configPath(home);
  const fixed = fixedEntries(home);
  if (!canUseConfig(path)) return { state: "locked", values: null, fingerprint: "locked", fixed, historyUnchosen: false };
  const { read, fingerprint } = readConfigFile(path);
  if ("invalid" in read) return { state: read.newer ? "newer" : "invalid", values: null, fingerprint, fixed, historyUnchosen: false };
  const state = !writable(dirname(path)) ? "locked" : "config" in read ? "ok" : "missing";
  const values = "config" in read ? read.config : DEFAULTS;
  const next = { ...values, ...fixed };
  return { state, values, fingerprint, fixed, historyUnchosen: next.history && !next.panel && !historyActive(next, home) };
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
    subagents: z.boolean().optional(),
  }),
});

/** POST /api/settings/config: only the entries the user changed, over the file as it is. */
export function saveConfig(home: string, sent: unknown): Reply {
  const parsed = ConfigChanges.safeParse(sent);
  if (!parsed.success) return bad();
  const changes = Object.fromEntries(Object.entries(parsed.data.changes).filter(([, value]) => value !== undefined)) as Partial<Config>;
  const fixed = fixedEntries(home);
  if (Object.keys(changes).some((key) => key in fixed)) return bad();
  if (changes.agents !== undefined) changes.agents = changes.agents.trim();
  const errors: Partial<Record<keyof Config, string>> = {};
  const squad = changes.agents ? squadProblem(loadCatalog(lang), changes.agents) : undefined;
  if (squad) errors.agents = squad;
  const hours = changes.updateWaitHours;
  if (hours !== undefined && !(Number.isInteger(hours) && hours >= MIN_WAIT_HOURS && hours <= MAX_WAIT_HOURS)) errors.updateWaitHours = T.settings.wait(MIN_WAIT_HOURS, MAX_WAIT_HOURS);
  if (Object.keys(errors).length > 0) return { status: 422, result: { errors } };
  const written = updateConfig(configPath(home), (saved) => ({ ...DEFAULTS, ...saved, ...changes }), { expected: parsed.data.fingerprint, recordWithoutPanel: changes.history === true });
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
const TODAY: Record<string, unknown> = { stateRepo: false, reminder: true, stopCheck: true };

/**
 * What the file would hold: no empty text nor value equal to today's, the rules with \n and no space at the end. F172-13:
 * without a choice the subagents follow «Agents as subagents», so what is left out depends on it; a choice already in the
 * file stays there.
 */
function cleaned(home: string, sent: Sent, saved: Common): Common {
  const chosen = sent.subagents === saved.subagents || sent.subagents !== commonSubagents(home);
  const text = { parent: sent.parent?.trim(), owner: sent.owner?.trim(), rules: sent.rules?.replace(/\r\n?/g, "\n").trimEnd() };
  const kept = Object.entries({ ...sent, ...text }).filter(([key, value]) => value !== undefined && value !== "" && (key === "subagents" ? chosen : value !== TODAY[key]));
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
    const result = checked(home, cleaned(home, parsed.data.values, saved), saved, platform);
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

interface EntryView<V> {
  /** The project's own value; null when it follows the common one. */
  own: V | null;
  /** What the next session in its folder uses, and where it comes from (R4). */
  value: V;
  from: Source;
  /** The name of the project that decides, when it is another one, which contains this folder. */
  above: string | null;
  /** What it would use without its own value: «Common value (…)». */
  common: V;
}
export interface ProjectSettingsView {
  lang: EntryView<Lang>;
  /** "" is every agent. */
  agents: EntryView<string>;
  panel: EntryView<boolean>;
  /** F172-13: «Agents as subagents»; `files` only when it is on. */
  subagents: EntryView<boolean> & { files: SubagentState | null };
  /** F177-10: the conversation in the Dev Room; null until the user answers there, and then it is off. */
  conversation: boolean | null;
  /** Whether its sessions are recorded, and whether those that follow the common values are. */
  history: { here: boolean; common: boolean };
  /** Why project-settings.json cannot be used: no project has a squad or panel of its own, and nothing is saved over it. */
  problem: string | null;
}

/** GET /api/projects/settings: a registered project's language, squad, panel and «Agents as subagents», each with where it comes from. */
export function projectSettingsView(home: string, id: unknown): Reply {
  const project = typeof id === "string" ? resolveProject(home, id) : null;
  if (!project) return { status: 404, text: T.panel.unknownProject };
  if (project.missing) return { status: 409, text: T.panel.folderMissing };
  const read = readRegistry(home);
  const projects = "projects" in read ? read.projects : [];
  const catalog = loadCatalog(lang);
  const goodSquad = (agents: string) => agents === "" || squadProblem(catalog, agents) === undefined;
  const fixed = fixedIn(home, project.root);
  const now = effective(home, fixed, project.root, goodSquad);
  // From the folder above, so what the project itself says does not count.
  const without = effective(home, fixed, dirname(project.root), goodSquad);
  const own = { lang: projects.find((p) => p.id === project.id)?.lang, ...ownSettings(home, project.id) };
  const entry = <K extends "lang" | "agents" | "panel" | "subagents">(key: K) => {
    const at = now[key];
    const above = at.from === "project" && at.project !== project.id ? (projects.find((p) => p.id === at.project)?.name ?? null) : null;
    return { own: own[key] ?? null, value: at.value, from: at.from, above, common: without[key].value };
  };
  const { value, common, ...rest } = entry("lang");
  const language = { ...rest, value: chooseLang(undefined, value), common: chooseLang(undefined, common) };
  const history = { here: choices(home, fixed, project.root).history === "on", common: choices(home).history === "on" };
  const view = { lang: language, agents: entry("agents"), panel: entry("panel"), subagents: { ...entry("subagents"), files: now.subagents.value ? subagentState(home, project.root) : null }, conversation: own.conversation ?? null, history, problem: settingsProblem(home) ?? null };
  return { status: 200, result: view as ProjectSettingsView };
}

const OwnChanges = z.strictObject({
  project: z.string().max(100),
  agents: z.string().max(MAX_AGENTS).nullable().optional(),
  panel: z.boolean().nullable().optional(),
  subagents: z.boolean().nullable().optional(),
  conversation: z.boolean().optional(),
});

/** POST /api/projects/settings: the project's own squad, panel, «Agents as subagents», null to follow the common value again (R3), or its conversation. */
export function saveProjectSettings(home: string, sent: unknown): Reply {
  const parsed = OwnChanges.safeParse(sent);
  if (!parsed.success) return bad();
  const { project: id, agents, panel, subagents, conversation } = parsed.data;
  if (!resolveProject(home, id)) return { status: 404, text: T.panel.unknownProject };
  const squad = agents ? squadProblem(loadCatalog(lang), agents) : undefined;
  if (squad) return { status: 422, result: { errors: { agents: squad } } };
  try {
    setProjectSettings(home, id, { ...(agents === undefined ? {} : { agents: agents && agents.trim() }), ...(panel === undefined ? {} : { panel }), ...(subagents === undefined ? {} : { subagents }), ...(conversation === undefined ? {} : { conversation }) });
  } catch (error) {
    const problem = error instanceof SettingsError ? error.message : registryProblem(error);
    if (problem === undefined) throw error;
    return { status: 409, text: problem };
  }
  return projectSettingsView(home, id);
}

const SubagentsAdd = z.strictObject({ project: z.string().max(100) });
export interface SubagentsAdded {
  added: number;
  /** The files that were missing when the copy started. */
  total: number;
  /** Why some were not copied; null if they all were. */
  problem: string | null;
  settings: ProjectSettingsView;
}

/** POST /api/projects/subagents (F172-13): copies the files the project lacks, worked out now; only its id is read. */
export function addProjectSubagents(home: string, sent: unknown): Reply {
  const parsed = SubagentsAdd.safeParse(sent);
  if (!parsed.success) return bad();
  const project = resolveProject(home, parsed.data.project);
  if (!project) return { status: 404, text: T.panel.unknownProject };
  if (project.missing) return { status: 409, text: T.panel.folderMissing };
  const done = addSubagents(home, project.root);
  const view = projectSettingsView(home, project.id);
  return view.status === 200 ? { status: 200, result: { ...done, settings: view.result } as SubagentsAdded } : view;
}
