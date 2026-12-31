// The steps of «Add project» (F177-06) and which one is open: pure, so the page never decides it anywhere else.

export type AddPath = "computer" | "github" | "local" | "published";
export type Step = "folder" | "repo" | "download" | "add" | "name" | "where" | "create" | "github";

const STEPS: Record<AddPath, readonly Step[]> = {
  computer: ["folder", "add", "github"],
  github: ["repo", "download", "add", "github"],
  local: ["name", "where", "create"],
  published: ["name", "where", "create", "github"],
};
export const stepsOf = (path: AddPath): readonly Step[] => STEPS[path];

export interface Known {
  /** Step 1 confirmed: folder checked, repository asked, or name and folder. */
  source: boolean;
  /** «Where the code lives» confirmed. */
  where: boolean;
  /** The download is whole. */
  cloned: boolean;
  /** The project is in the registry. */
  added: boolean;
  /** The commands of «Check and create» are all done. */
  created: boolean;
  /** GitHub finished. */
  github: boolean;
  /** GitHub left for later: closes its step as «finished» does. */
  skipped: boolean;
}

export function openStep(path: AddPath, k: Known): Step | "ready" {
  if (k.added && (k.github || k.skipped)) return "ready";
  if (path === "computer") return k.added ? "github" : k.source ? "add" : "folder";
  if (path === "github") return k.added ? "github" : !k.source ? "repo" : k.cloned ? "add" : "download";
  if (!k.added && !k.source) return "name";
  // Also once registered: a repository created by hand meanwhile is said in this step.
  if (!k.where) return "where";
  if (!k.added || !k.created) return "create";
  return path === "published" ? "github" : "ready";
}

/** `done`: the server's. */
export const isCreated = (path: AddPath, done: readonly string[]): boolean => (path === "published" ? ["create", "repo", "main", "develop"] : ["create"]).every((key) => done.includes(key));
