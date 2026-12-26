// The «New project» being prepared in this window (F161-06, F161-07): the form's values, which commands were copied and
// what brought the user to its Dev Room. Only the values outlive a reload (sessionStorage), never a command (SEC-161-12).
import { useSyncExternalStore } from "react";
import { parseForm, type CommandKey, type NewProjectForm } from "@/lib/new-project";

const KEY = "aigentrica.panel.new-project";
interface Preparation {
  form: NewProjectForm | null;
  /** The commands copied: a sign, not a check that they were run (R-161-12). */
  copied: readonly CommandKey[];
}
let kept: Preparation | null = null;
const read = (): Preparation => {
  if (kept) return kept;
  let form: NewProjectForm | null = null;
  try {
    form = parseForm(sessionStorage.getItem(KEY));
  } catch {
    // Without storage (private mode) the preparation lasts until the page is reloaded.
  }
  return (kept = { form, copied: [] });
};
const listeners = new Set<() => void>();
const update = (next: Preparation) => {
  kept = next;
  for (const l of listeners) l();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const preparation = (): NewProjectForm | null => read().form;
export const usePreparation = (): Preparation => useSyncExternalStore(subscribe, read);
export const markCopied = (key: CommandKey): void => update({ ...read(), copied: [...new Set([...read().copied, key])] });

/** «start» after «Continue», which also opens the terminal; «resume» from its line. Null after a reload: nothing moves by itself. */
let arrival: "start" | "resume" | null = null;
export const resuming = (): void => void (arrival = "resume");
export function takeArrival(): typeof arrival {
  const how = arrival;
  arrival = null;
  return how;
}

/** Starts a preparation, in place of the one open; null ends it. */
export function prepare(form: NewProjectForm | null): void {
  arrival = form && "start";
  try {
    if (form) sessionStorage.setItem(KEY, JSON.stringify(form));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Kept in memory only.
  }
  update({ form, copied: [] });
}
