// F150-08: the words of «Migration» in System, pure so they are tested like operation.ts. The shapes are those of
// mcp/src/migrate.ts (Item, ApplyResult), sent by GET and POST /api/migrate.
import type { Texts } from "../texts/en.ts";

type Lang = "it" | "en";
export type MigrationItem =
  | { kind: "project"; file: ".mcp.json"; tracked: boolean; version?: string; lang?: Lang; removesFile: boolean }
  | { kind: "local"; version?: string; lang?: Lang }
  | { kind: "hook"; file: string; tracked: boolean; command: string };
export interface MigrationProject {
  id: string;
  name: string;
  items: MigrationItem[];
  lang?: Lang;
  register: boolean;
  fingerprint: string;
}
export interface Migrations {
  user: boolean;
  projects: MigrationProject[];
}
export interface Applied {
  item: MigrationItem;
  outcome: "done" | "skipped" | "failed";
}
export interface MigrationResult {
  applied: Applied[];
  lang?: Lang;
  langFailed?: boolean;
  noClaude?: boolean;
}

/** One line per item, as the terminal's preview. */
export function itemText(item: MigrationItem, texts: Texts): string {
  const m = texts.migrate;
  if (item.kind === "project") return item.removesFile ? m.projectFile(item.version) : m.projectEntry(item.version);
  if (item.kind === "local") return m.local(item.version);
  return m.hook(item.file, item.command);
}

export const isTracked = (item: MigrationItem) => item.kind !== "local" && item.tracked;

/** The outcome in a few sentences, for the toast: what was done, what was left, what failed. */
export function resultText(result: MigrationResult, texts: Texts): string {
  const m = texts.migrate;
  const count = (outcome: Applied["outcome"]) => result.applied.filter((a) => a.outcome === outcome).length;
  const parts = [m.done(count("done"))];
  if (count("skipped") > 0) parts.push(m.skipped(count("skipped")));
  if (count("failed") > 0) parts.push(m.failed(count("failed")));
  if (result.lang) parts.push(m.langMoved(result.lang));
  if (result.langFailed) parts.push(m.langFailed);
  if (result.noClaude) parts.push(m.noClaude);
  return parts.join(" ");
}
