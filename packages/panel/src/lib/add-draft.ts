// The one draft of «Add project» (F177-06, RQ3), so leaving the page or reloading it loses nothing: what was written and
// which steps were confirmed. In sessionStorage, never a token or a command (SEC-177-18); without storage, until the reload.
import { useSyncExternalStore } from "react";
import { parseWritten, type NewProjectForm } from "./new-project.ts";

const KEY = "aigentrica.panel.add-project";

export interface Draft {
  /** «»: not chosen yet. */
  tab: "" | "existing" | "new";
  where: "computer" | "github";
  /** The existing folder's path. */
  path: string;
  /** The repository to download, and the folder it goes in («»: the common settings'). */
  repo: string;
  parent: string;
  /** Only the fields of «New project» the user wrote, all of them once confirmed. */
  form: Partial<NewProjectForm>;
  /** One list for both tabs, so each has its own first step: «source» of the existing folder, «name» of the new project. */
  confirmed: readonly ("source" | "name" | "where" | "github" | "skipped")[];
  /** The project added and not opened yet. */
  added: { id: string; name: string } | null;
}

export const EMPTY: Draft = { tab: "", where: "computer", path: "", repo: "", parent: "", form: {}, confirmed: [], added: null };

/** What was stored, or null for anything else than a whole draft. */
export function parseDraft(text: string | null): Draft | null {
  let value: Record<string, unknown> | null;
  try {
    value = JSON.parse(text ?? "null") as typeof value;
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Object.keys(value).sort().join() !== Object.keys(EMPTY).sort().join()) return null;
  const { tab, where, path, repo, parent, confirmed, added } = value;
  const form = parseWritten(value.form);
  if (!["", "existing", "new"].includes(tab as string) || !["computer", "github"].includes(where as string) || !form) return null;
  if (![path, repo, parent].every((v) => typeof v === "string")) return null;
  if (!Array.isArray(confirmed) || !confirmed.every((c) => ["source", "name", "where", "github", "skipped"].includes(c as string))) return null;
  const project = added as Draft["added"];
  if (project !== null && (typeof project !== "object" || typeof project.id !== "string" || typeof project.name !== "string" || Object.keys(project).length !== 2)) return null;
  return { ...(value as unknown as Draft), form };
}

let kept: Draft | null = null;
export const draft = (): Draft => {
  if (kept) return kept;
  let stored: Draft | null = null;
  try {
    stored = parseDraft(sessionStorage.getItem(KEY));
  } catch {
    // Private mode: kept in memory only.
  }
  return (kept = stored ?? EMPTY);
};

const listeners = new Set<() => void>();
const tell = () => {
  for (const l of listeners) l();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function keep(patch: Partial<Draft>): void {
  kept = { ...draft(), ...patch };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Kept in memory only.
  }
  tell();
}
/** «Start again», and once the project is opened. */
export const drop = (): void => keep(EMPTY);
export const useDraft = (): Draft => useSyncExternalStore(subscribe, draft);

/** The confirmed steps without these: the other tab keeps its own. */
export const unconfirm = (...steps: Draft["confirmed"][number][]): Draft["confirmed"] => draft().confirmed.filter((c) => !steps.includes(c));

/** The tab of the path begun: the draft's, or else the other one. */
export function begunTab({ added, confirmed, tab }: Draft): Draft["tab"] {
  if (added || confirmed.includes(tab === "new" ? "name" : "source")) return tab;
  if (tab === "new") return confirmed.includes("source") ? "existing" : tab;
  return confirmed.includes("name") ? "new" : tab;
}

/** The name of the path begun and not finished; «» when there is none. */
export function begunName(kept: Draft): string {
  const { added, confirmed, where, form, repo, path, tab } = kept;
  // Ready: GitHub finished or skipped, or a new project only on this computer.
  const ready = confirmed.includes("github") || confirmed.includes("skipped") || (tab === "new" && confirmed.includes("where") && !form.github);
  if (added) return ready ? "" : added.name;
  if (begunTab(kept) === "new") return confirmed.includes("name") ? (form.name ?? "") : "";
  if (!confirmed.includes("source")) return "";
  return (where === "github" ? repo : path).replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
}

/** Whether the guide is still on its way, a project ready and not opened included: opening it takes the guide's terminals along (F177-R9). */
export const inGuide = (kept: Draft): boolean => kept.added !== null || begunName(kept) !== "";

/** The id of the folder being prepared, whose questions the page reads before it is registered (F168); never stored. */
let preparing = "";
export function setPreparing(id: string): void {
  if (id === preparing) return;
  preparing = id;
  tell();
}
export const usePreparing = (): string => useSyncExternalStore(subscribe, () => preparing);
