// Pure logic of «Common settings» (F161-23): the three sections of the page over the two files, what the user has changed
// and not saved, what a save sends, what stays after a save or a change made elsewhere. Contract of the routes and texts:
// aigentrica-state docs/f161-impostazioni.md §3-§4 and docs/f161-impostazioni-design.md.
import type { CatalogEntry } from "../../../mcp/src/panel.ts";
import type { SettingsView } from "../../../mcp/src/settings-api.ts";

/** Without autoUpdate (F177, RQ6): its one control is the switch of the Update section, which saves at once. */
export const CONFIG_KEYS = ["lang", "agents", "subagents", "updateCheck", "updateWaitHours", "panel", "history", "terminal"] as const;
export const PROJECT_KEYS = ["parent", "lang", "owner", "stateRepo", "subagents", "reminder", "stopCheck"] as const;
export type ConfigKey = (typeof CONFIG_KEYS)[number];
export type ProjectKey = (typeof PROJECT_KEYS)[number];
export type Key = ConfigKey | ProjectKey | "rules";

/** «Working rules» and «New projects» are two sections of the same file, each with its own save. */
export const SECTION_KEYS = { config: CONFIG_KEYS, projects: PROJECT_KEYS, rules: ["rules"] } as const satisfies Record<string, readonly Key[]>;
export type SectionId = keyof typeof SECTION_KEYS;
export const SECTIONS = Object.keys(SECTION_KEYS) as SectionId[];

/** As the controls hold it: text (the hours too, while they are typed) or on/off; null, «Only some» agents with none written. */
export type Value = string | boolean | null;
export type Values = Partial<Record<Key, Value>>;

/** One of the two files as the page shows it: a missing entry has the value it stands for. */
export interface FileState {
  state: SettingsView["config"]["state"];
  values: Values | null;
  fingerprint: string;
  /** The entries set by the options of the registered command, with their value. */
  fixed: Values;
  /** When the rules last changed. */
  changedAt: string | null;
  /** F165-07: the history is on in the file but not recorded, because the panel is off and the user never chose it. */
  historyUnchosen: boolean;
  /** The registered command has --no-auto-update: the switch of the Update section would change nothing. */
  noAutoUpdate: boolean;
  /** F172-14: the file says nothing about the subagents of new projects, which follow «Agents as subagents». */
  subagentsFollow: boolean;
}
/** `file`: what the user started from, so a save over a file changed since is refused. `edits`: only the entries changed. */
export interface Section {
  file: FileState;
  edits: Values;
}

const asText = (values: object): Values => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, typeof value === "number" ? String(value) : value])) as Values;

/** An empty language (files before 1.21.0) is shown as the one in use, and written only if the user changes it. */
export const configFile = ({ state, values, fingerprint, fixed, historyUnchosen }: SettingsView["config"], inUse: string): FileState => ({
  state,
  values: values && asText({ ...values, lang: values.lang || inUse }),
  fingerprint,
  fixed: asText(fixed),
  noAutoUpdate: fixed.autoUpdate === false,
  changedAt: null,
  historyUnchosen,
  subagentsFollow: false,
});

const TODAY: Values = { parent: "", lang: "", owner: "", stateRepo: false, reminder: true, stopCheck: true, rules: "" };
/** `subagentsOn`: «Agents as subagents» as config.json says, not yet as the user would like it. */
export function commonFile({ state, values, fingerprint }: SettingsView["newProjects"], subagentsOn: boolean): FileState {
  const { rulesChangedAt = null, ...rest } = values ?? {};
  return { state, values: values && { ...TODAY, subagents: subagentsOn, ...asText(rest) }, fingerprint, fixed: {}, noAutoUpdate: false, changedAt: rulesChangedAt, historyUnchosen: false, subagentsFollow: rest.subagents === undefined };
}

/** The entry before the user's change: the file's, but the history never chosen is off as long as the panel is (PRIV-165-04). */
function before(section: Section, key: Key): Value | undefined {
  if (key === "history" && section.file.historyUnchosen && shown(section, "panel") === false) return false;
  return section.file.values?.[key];
}

/** What a control shows: the option of the command, else what the user wrote, else the file. */
export function shown(section: Section, key: Key): Value {
  const { file, edits } = section;
  return file.fixed[key] ?? (edits[key] !== undefined ? edits[key] : (before(section, key) ?? null));
}

/** Without the check for new versions there is no automatic update: its hours are only read. */
export const idle = (section: Section, key: Key): boolean => key === "updateWaitHours" && shown(section, "updateCheck") === false;

/** The entries to save. */
export const changes = (section: Section): Values =>
  Object.fromEntries(Object.entries(section.edits).filter(([key]) => !(key in section.file.fixed) && !idle(section, key as Key))) as Values;
export const dirty = (section: Section): boolean => Object.keys(changes(section)).length > 0;

const without = (edits: Values, drop: (key: Key, value: Value) => boolean): Values =>
  Object.fromEntries(Object.entries(edits).filter(([key, value]) => !drop(key as Key, value))) as Values;

/** An entry put back as it is in the file is not a change. */
export const edit = ({ file, edits }: Section, key: Key, value: Value): Section => rebase({ file, edits: { ...edits, [key]: value } }, file);

/** «Save anyway»: the file as it is now, with only the entries the user changed on top. */
export const rebase = ({ edits }: Section, file: FileState): Section => ({ file, edits: without(edits, (key, value) => value === before({ file, edits }, key)) });

/**
 * The file read again: with changes not saved the section moves to it only if its own entries are the same, otherwise the
 * save must still be refused and show what changed.
 */
export function adopt(id: SectionId, section: Section | undefined, file: FileState): Section {
  if (!section || !dirty(section)) return { file, edits: {} };
  const before = section.file.values;
  const follow = section.file.subagentsFollow && file.subagentsFollow;
  const same = !before || !file.values || SECTION_KEYS[id].every((key) => before[key] === file.values![key] || (key === "subagents" && follow));
  return same ? rebase(section, file) : section;
}

/** After a save: what was sent is no longer a change, even if the server cleaned it; what was typed meanwhile is. */
export const saved = ({ edits }: Section, sent: Values, file: FileState): Section => rebase({ file, edits: without(edits, (key, value) => sent[key] === value) }, file);

/** The entries changed both here and in the file. */
export const conflicts = (section: Section, now: FileState): Key[] => (Object.keys(changes(section)) as Key[]).filter((key) => now.values?.[key] !== section.file.values?.[key]);

/** The rules as the server saves them: the limit is on this text. */
export const cleanRules = (text: string): string => text.replace(/\r\n?/g, "\n").trimEnd();
export const MAX_RULES_BYTES = 6000;
export const rulesBytes = (text: string): number => new TextEncoder().encode(cleanRules(text)).length;

/** The body of the save. For new-projects.json every value, those of the other section as they are in the file. */
export function requestOf(id: SectionId, section: Section): { path: string; body: { fingerprint: string } & Record<string, unknown> } {
  const { fingerprint, values } = section.file;
  const sent = changes(section);
  if (id === "config") return { path: "/api/settings/config", body: { fingerprint, changes: typeof sent.updateWaitHours === "string" ? { ...sent, updateWaitHours: Number(sent.updateWaitHours) } : sent } };
  // Not a choice of the user, so it is not sent as one.
  const follows = section.file.subagentsFollow && sent.subagents === undefined;
  return { path: "/api/settings/new-projects", body: { fingerprint, values: without({ ...values, ...sent }, (key, value) => value === "" || value === null || (key === "subagents" && follows)) } };
}

export type LocalError = "squadEmpty" | "wait" | "rulesLong";
/** What the page says without asking: a number the route could not read, no agent chosen, a text the panel would cut off. */
export function localErrors(section: Section): Partial<Record<Key, LocalError>> {
  const { agents, updateWaitHours, rules } = changes(section);
  return {
    ...(agents === null || (typeof agents === "string" && agents !== "" && agents.trim() === "") ? { agents: "squadEmpty" as const } : {}),
    ...(typeof updateWaitHours === "string" && !/^\s*\d{1,9}\s*$/.test(updateWaitHours) ? { updateWaitHours: "wait" as const } : {}),
    ...(typeof rules === "string" && rulesBytes(rules) > MAX_RULES_BYTES ? { rules: "rulesLong" as const } : {}),
  };
}

/** The option of the command that sets an entry: the panel sends only its name and value. */
export function optionOf(key: ConfigKey, value: Value): string {
  if (key === "lang" || key === "agents") return `--${key}`;
  if (key === "panel") return value ? "--panel" : "--no-panel";
  return { updateCheck: "--no-update-check", history: "--no-history", updateWaitHours: "", terminal: "", subagents: "" }[key];
}

/** F172-14: the specialists of a squad («aisa,aiwda-02», empty for every agent) that work with Fable, by id. */
export function fableIn(catalog: readonly CatalogEntry[], squad: string): string[] {
  const names = squad.toUpperCase().split(",").map((name) => name.trim()).filter(Boolean);
  return catalog.filter(({ id, director, model }) => model === "fable" && !director && (names.length === 0 || names.includes(id) || names.includes(id.split("-")[0]!))).map(({ id }) => id);
}

/** Where a line (from 1) starts and ends in the text, for the selection of «Go to line»; the last one if there are fewer. */
export function lineRange(text: string, line: number): [start: number, end: number] {
  const lines = text.split("\n");
  const index = Math.min(line, lines.length) - 1;
  const start = lines.slice(0, index).reduce((n, l) => n + l.length + 1, 0);
  return [start, start + lines[index]!.length];
}
