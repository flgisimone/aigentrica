// F165 (PRIV-165-01, PRIV-165-06): whether the user chose the history with the panel off, in a file of its own,
// ~/.aigentrica/history-choice.json. Not in config.json: a version before 2.21.0 refuses a whole file with a key it does
// not know, and the panel and the automatic update would come back on. Contract: aigentrica-state docs/f165-architettura.md §2.
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { writePrivate } from "./local-files.ts";

export const CHOICE_FILE = "history-choice.json";
export const MAX_CHOICE_BYTES = 1024;
/** «told»: the notice was given, nothing chosen, nothing recorded; «on»: the user knows and chose it. */
export type Choice = "told" | "on";

/** Strict reading, as for config.json: anything else counts as no choice, so nothing is recorded. */
export function parseChoice(raw: string): Choice | undefined {
  try {
    const data = JSON.parse(raw) as Record<string, unknown> | null;
    const value = data?.withoutPanel;
    return data?.version === 1 && Object.keys(data).length === 2 && (value === "told" || value === "on") ? value : undefined;
  } catch {
    return undefined;
  }
}

/** The choice saved in `dir` (~/.aigentrica); undefined without one or with a file that cannot be used. */
export function readChoice(dir: string): Choice | undefined {
  const path = join(dir, CHOICE_FILE);
  try {
    return statSync(path).size > MAX_CHOICE_BYTES ? undefined : parseChoice(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

/** Call it under config.lock (updateConfig, claimHistoryNotice): «told» never replaces an «on» written meanwhile. */
export const writeChoice = (dir: string, withoutPanel: Choice) => writePrivate(dir, CHOICE_FILE, `${JSON.stringify({ version: 1, withoutPanel }, null, 2)}\n`);
