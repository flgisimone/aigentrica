// Pure logic of «New project» (F161-06, F161-07): the values of the form, the request to POST /api/new-project and the
// steps with their commands, which the page only shows. What is kept in this window: preparation.ts. Contract and design: aigentrica-state docs/f161-architettura.md §2 and §5, docs/f161-design.md §2.
import type { Common } from "../../../mcp/src/common-settings.ts";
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
  /** Also a repository for the plan and the findings. */
  stateRepo: boolean;
  /** null: it follows the code repository's name. */
  state: string | null;
}
/** The fields the server can refuse, in the order of the form. */
export const FIELDS = ["name", "folder", "owner", "repo", "state"] as const;
export type NewProjectField = (typeof FIELDS)[number];

const START: NewProjectForm = { name: "", folder: "", lang: "en", github: false, owner: "", repo: null, visibility: "private", stateRepo: false, state: null };

/** The form at its opening: the common settings where there are any. GitHub stays off and the code private (R-161-08). */
export function startForm(common: Common | null, lang: NewProjectForm["lang"]): NewProjectForm {
  return { ...START, lang: common?.lang ?? lang, folder: common?.parent ?? "", owner: common?.owner ?? "", stateRepo: common?.stateRepo ?? false };
}

/** The project's name with only the characters GitHub takes: accents dropped, anything else a hyphen. */
export const repoName = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
export const codeRepo = (form: NewProjectForm): string => form.repo ?? repoName(form.name);
export const stateRepoName = (form: NewProjectForm): string => {
  const code = codeRepo(form);
  return form.state ?? (code && `${code}-state`);
};

/** Where the project would be, as written: the real path is the server's. Empty until both fields are filled. */
export function previewPath({ folder, name }: Pick<NewProjectForm, "folder" | "name">): string {
  const path = folder.trim().replace(/^(["'])(.*)\1$/s, "$2").trim();
  if (!path || !name.trim()) return "";
  const separator = /^[A-Za-z]:|\\/.test(path) && !path.startsWith("/") ? "\\" : "/";
  return `${path.replace(/[\\/]+$/, "")}${separator}${name}`;
}

export function requestOf(form: NewProjectForm): Record<string, unknown> {
  const { name, folder, lang, github, owner, visibility, stateRepo } = form;
  return { name, folder, lang, ...(github ? { github: { owner, repo: codeRepo(form), visibility, ...(stateRepo ? { state: stateRepoName(form) } : {}) } } : {}) };
}

/** The values kept, or null if they are not a whole form (another version of the page wrote them). */
export function parseForm(text: string | null): NewProjectForm | null {
  let value: Partial<Record<keyof NewProjectForm, unknown>> | null;
  try {
    value = JSON.parse(text ?? "null") as typeof value;
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { name, folder, lang, github, owner, repo, visibility, stateRepo, state } = value;
  const isText = (v: unknown): v is string => typeof v === "string";
  if (!isText(name) || !isText(folder) || !isText(owner) || !(repo === null || isText(repo)) || !(state === null || isText(state))) return null;
  if ((lang !== "it" && lang !== "en") || (visibility !== "private" && visibility !== "public") || typeof github !== "boolean" || typeof stateRepo !== "boolean") return null;
  return { name, folder, lang, github, owner, repo, visibility, stateRepo, state };
}

/** The commands of the steps, in their order: the project, its code on GitHub, its plan and findings on GitHub. */
export type CommandKey = keyof NewProject["commands"];
export const STEPS: readonly (readonly CommandKey[])[] = [["create"], ["repo", "main", "develop"], ["state", "link"]];
export const stepsOf = ({ github, stateRepo }: NewProjectForm): readonly (readonly CommandKey[])[] => STEPS.slice(0, !github ? 1 : stateRepo ? 3 : 2);

/**
 * A command in its arguments, so it wraps between them and not inside an option; joined with a space they are the command
 * again. Quotes as the server writes them (commandLine): '…' with '\'' or '', "…" for cmd.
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
