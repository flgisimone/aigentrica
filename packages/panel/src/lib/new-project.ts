// Pure logic of «New project» (F161-06, F161-07): the values of the form, the request to POST /api/new-project and the
// commands, which the page only shows. What is kept in this window: add-draft.ts. Contract and design: aigentrica-state docs/f161-architettura.md §2 and §5, docs/f161-design.md §2.
import type { Common } from "../../../mcp/src/common-settings.ts";
import type { FirstPush } from "../../../mcp/src/first-push.ts";
import type { NewProject } from "../../../mcp/src/new-project.ts";

export interface NewProjectForm {
  name: string;
  /** The folder the project is created in. */
  folder: string;
  lang: "it" | "en";
  github: boolean;
  owner: string;
  /** null: it follows the project's name, until the user writes it. */
  repo: string | null;
  visibility: "private" | "public";
  /** The repository is already on GitHub, empty: it is not created. */
  exists: boolean;
}
/** The fields the server can refuse, in the order of the form. */
export const FIELDS = ["name", "folder", "owner", "repo"] as const;
export type NewProjectField = (typeof FIELDS)[number];

const START: NewProjectForm = { name: "", folder: "", lang: "en", github: false, owner: "", repo: null, visibility: "private", exists: false };

/** The form at its opening: the common settings where there are any. GitHub stays off and the code private (R-161-08). */
export function startForm(common: Common | null, lang: NewProjectForm["lang"]): NewProjectForm {
  return { ...START, lang: common?.lang ?? lang, folder: common?.parent ?? "", owner: common?.owner ?? "" };
}

/** The project's name with only the characters GitHub takes: accents dropped, anything else a hyphen. */
export const repoName = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
export const codeRepo = (form: NewProjectForm): string => form.repo ?? repoName(form.name);

/** Where the project would be, as written: the real path is the server's. Empty until both fields are filled. */
export function previewPath({ folder, name }: Pick<NewProjectForm, "folder" | "name">): string {
  const path = folder.trim().replace(/^(["'])(.*)\1$/s, "$2").trim();
  if (!path || !name.trim()) return "";
  const separator = /^[A-Za-z]:|\\/.test(path) && !path.startsWith("/") ? "\\" : "/";
  return `${path.replace(/[\\/]+$/, "")}${separator}${name}`;
}

export function requestOf(form: NewProjectForm): Record<string, unknown> {
  const { name, folder, lang, github, owner, visibility, exists } = form;
  return { name, folder, lang, ...(github ? { github: { owner, repo: codeRepo(form), visibility, ...(exists ? { exists } : {}) } } : {}) };
}

/** Some fields of the form, or null if anything is not one (another version of the page wrote it). */
export function parseWritten(value: unknown): Partial<NewProjectForm> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const text = (v: unknown) => typeof v === "string";
  const flag = (v: unknown) => typeof v === "boolean";
  const valid: Record<keyof NewProjectForm, (v: unknown) => boolean> = {
    name: text,
    folder: text,
    lang: (v) => v === "it" || v === "en",
    github: flag,
    owner: text,
    repo: (v) => v === null || text(v),
    visibility: (v) => v === "private" || v === "public",
    exists: flag,
  };
  return Object.entries(value).every(([key, v]) => Object.hasOwn(valid, key) && valid[key as keyof NewProjectForm](v)) ? (value as Partial<NewProjectForm>) : null;
}

export type CommandKey = keyof NewProject["commands"];

/**
 * A command in its arguments, so it wraps between them and not inside an option; joined with a space they are the command
 * again. Quotes as the server writes them (commandLine): '…' with '\'' or '', or "…".
 */
export function commandParts(line: string): string[] {
  const parts = [""];
  let quote = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (!quote && c === " ") {
      parts.push("");
      continue;
    }
    parts[parts.length - 1] += c;
    if (quote) quote = c === quote ? "" : quote;
    else if (c === "\\" && line[i + 1] === "'") parts[parts.length - 1] += line[++i]!;
    else if (c === "'" || c === '"') quote = c;
  }
  return parts;
}

/** The files by their first folder, in alphabetical order; those outside a folder together. */
export function fileGroups(files: readonly string[]): { top: string[]; folders: { name: string; paths: string[] }[] } {
  const byFolder = Map.groupBy([...files].sort(), (path) => (path.includes("/") ? path.slice(0, path.indexOf("/")) : ""));
  const top = byFolder.get("") ?? [];
  byFolder.delete("");
  return { top, folders: [...byFolder].map(([name, paths]) => ({ name, paths })) };
}

/**
 * F177-07: what the step offers. `here`: only on this computer, before anything is created; `skip`: GitHub left for later,
 * once the project is there; `existing`: the folder has something else in it.
 */
export function pushActions(view: Pick<FirstPush, "stopped" | "sendable" | "approval" | "done"> | null, github: boolean): { main: "send" | "create" | "recheck"; here: boolean; skip: boolean; existing: boolean } {
  const made = view?.done.includes("files") ?? false;
  const main = view?.sendable ? "send" : !github && view?.approval ? "create" : "recheck";
  return { main, here: github && !made && !!view?.approval, skip: github && made, existing: view?.stopped === "taken" };
}
