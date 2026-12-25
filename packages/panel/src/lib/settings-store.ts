// The state of «Common settings» (F161-23), outside the page's components: a change of language mounts them again, and what
// the user has written must stay. One copy per window; the logic is in settings.ts, the server's in settings-api.ts.
import { useSyncExternalStore } from "react";
import type { RuleProblem } from "../../../mcp/src/common-settings.ts";
import type { SettingsView } from "../../../mcp/src/settings-api.ts";
import { getJson, post } from "@/lib/api";
import { serverLang, t } from "@/lib/i18n";
import { adopt, changes, commonFile, configFile, dirty, edit, localErrors, MAX_RULES_BYTES, rebase, requestOf, rulesBytes, saved, SECTIONS, type FileState, type Key, type Section, type SectionId, type Value } from "@/lib/settings";

export type FieldErrors = Partial<Record<Key, string>>;
/** How the last save of a section went. */
export interface Outcome {
  busy: boolean;
  errors: FieldErrors;
  rules: RuleProblem[];
  /** 409: the file as it is now. */
  conflict: FileState | null;
  /** Why nothing was saved, when no field is wrong. */
  problem: string | null;
  saved: { at: string; keys: Key[] } | null;
  /** Grows when errors or a conflict arrive: the focus goes there once, not again while the user fixes them. */
  attempt: number;
}
interface Store {
  sections: Record<SectionId, Section> | null;
  /** The panel works with entries saved after its start: «Restart» applies them. */
  restart: boolean;
  failed: boolean;
  outcome: Record<SectionId, Outcome>;
  /** The user went to another view with changes not saved: the page stays and asks. */
  leaving: boolean;
}

const NONE: Outcome = { busy: false, errors: {}, rules: [], conflict: null, problem: null, saved: null, attempt: 0 };
let store: Store = { sections: null, restart: false, failed: false, outcome: { config: NONE, projects: NONE, rules: NONE }, leaving: false };
const listeners = new Set<() => void>();
const update = (patch: Partial<Store>) => {
  store = { ...store, ...patch };
  for (const listener of listeners) listener();
};
const setOutcome = (id: SectionId, patch: Partial<Outcome>) => update({ outcome: { ...store.outcome, [id]: { ...store.outcome[id], ...patch } } });
const setSection = (id: SectionId, section: Section) => store.sections && update({ sections: { ...store.sections, [id]: section } });

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useSettings = (): Store => useSyncExternalStore(subscribe, () => store);

/** The sections with changes not saved. */
export const unsaved = (): SectionId[] => SECTIONS.filter((id) => store.sections && dirty(store.sections[id]));

let reading = 0;
/** Reads both files; a section with changes keeps them. */
export async function loadSettings(): Promise<void> {
  const n = ++reading;
  const view = await getJson<SettingsView>("/api/settings");
  if (n !== reading) return;
  if (!view) return update({ failed: true });
  const config = configFile(view.config, serverLang);
  const common = commonFile(view.newProjects);
  const { sections } = store;
  update({
    failed: false,
    restart: view.restart,
    sections: { config: adopt("config", sections?.config, config), projects: adopt("projects", sections?.projects, common), rules: adopt("rules", sections?.rules, common) },
  });
}

export function editEntry(id: SectionId, key: Key, value: Value): void {
  const section = store.sections?.[id];
  if (!section) return;
  const next = edit(section, key, value);
  setSection(id, next);
  // The rules' errors stay until the next save, so they are fixed one after the other. An error goes with its entry, also
  // when the entry is no longer to save: the hours, once the check for new versions is off (UX-161-10).
  const left = changes(next);
  setOutcome(id, { saved: null, errors: Object.fromEntries(Object.entries(store.outcome[id].errors).filter(([k]) => k !== key && k in left)) });
}

export function discard(id: SectionId): void {
  const section = store.sections?.[id];
  if (!section) return;
  setSection(id, { file: store.outcome[id].conflict ?? section.file, edits: {} });
  setOutcome(id, NONE);
  void loadSettings();
}
export const discardAll = (): void => {
  for (const id of unsaved()) discard(id);
};

export const FILE: Record<SectionId, string> = { config: "~/.aigentrica/config.json", projects: "~/.aigentrica/new-projects.json", rules: "~/.aigentrica/new-projects.json" };
/** Why a file cannot be used, in one text; null if it can. */
export function fileProblem(id: SectionId, state: string): string | null {
  const s = t.settings;
  if (state === "invalid") return `${s.invalid(FILE[id])}. ${id === "config" ? s.invalidConfig : s.invalidProjects}`;
  if (state === "newer") return s.newer(FILE[id]);
  return state === "locked" ? s.locked(FILE[id]) : null;
}

/** The section's errors that need no answer from the panel; true if there are any. */
function refusedHere(id: SectionId, section: Section): boolean {
  const { rules, ...local } = localErrors(section);
  const errors = Object.fromEntries(Object.entries(local).map(([key, error]) => [key, t.settings[error as "squadEmpty" | "wait"]]));
  if (!rules && Object.keys(errors).length === 0) return false;
  const over = rules ? rulesBytes(changes(section).rules as string) - MAX_RULES_BYTES : 0;
  setOutcome(id, { ...NONE, errors, rules: rules ? [{ line: null, text: t.settings.rulesLong(over) }] : [], attempt: store.outcome[id].attempt + 1 });
  return true;
}

const viewOf = (id: SectionId, value: unknown): FileState => (id === "config" ? configFile(value as SettingsView["config"], serverLang) : commonFile(value as SettingsView["newProjects"]));

/** Saves one section. `anyway`: over the file of the last 409, with only the entries changed here. */
export async function saveSection(id: SectionId, anyway = false): Promise<void> {
  const { conflict, busy, attempt } = store.outcome[id];
  if (!store.sections || busy) return;
  if (anyway && conflict) setSection(id, rebase(store.sections[id], conflict));
  const section = store.sections[id];
  if (refusedHere(id, section)) return;
  const sent = changes(section);
  const { path, body } = requestOf(id, section);
  setOutcome(id, { ...NONE, busy: true, attempt });
  // A reading started before the save would bring back the file as it was.
  reading++;
  const reply = await post(path, body);
  const failed = (patch: Partial<Outcome>) => setOutcome(id, { ...NONE, ...patch, attempt: attempt + 1 });
  if (reply.status === 200) {
    const file = viewOf(id, reply.json);
    const { sections } = store;
    // The other section of new-projects.json moves to the new file too, unless its own entries changed elsewhere.
    const other = id === "projects" ? "rules" : id === "rules" ? "projects" : null;
    update({ sections: { ...sections, ...(other ? { [other]: adopt(other, sections[other], file) } : {}), [id]: saved(sections[id], sent, file) } });
    setOutcome(id, { ...NONE, saved: { at: new Date().toISOString(), keys: Object.keys(sent) as Key[] }, attempt });
    // «restart» may have changed.
    return loadSettings();
  }
  if (reply.status === 422) {
    const { rules = [], ...errors } = (reply.json as { errors: Omit<FieldErrors, "rules"> & { rules?: RuleProblem[] } }).errors;
    return failed({ errors, rules });
  }
  if (reply.status === 409) {
    const { reason, current } = reply.json as { reason: string; current: unknown };
    if (reason === "changed") return failed({ conflict: viewOf(id, current) });
    return failed({ problem: reason === "busy" ? t.settings.busy : (fileProblem(id, reason) ?? t.noResponse) });
  }
  failed({ problem: reply.text || t.noResponse });
  // An entry fixed by the command since: read again, so it is shown as such.
  if (reply.status === 400) await loadSettings();
}

/** Called when the address changes (panel-context): true if the page must stay, because there are changes not saved. */
export function holdLeaving(inSettings: boolean): boolean {
  const hold = !inSettings && unsaved().length > 0;
  if (hold !== store.leaving) update({ leaving: hold });
  return hold;
}
export const stopLeaving = (): void => update({ leaving: false });
