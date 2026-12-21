// Public export «@aigentrica/mcp/catalog»: the catalogue read from this package's agents/. The site uses it: it lives
// in a private repository (F17) and installs the package at an exact version. It imports neither the SDK nor zod.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadCatalog as loadFrom, type Department, type Lang } from "../../catalog/src/index.ts";

export { DEPARTMENTS, LANGS, type Lang, type Agent, type Department, type DepartmentCode, type DepartmentInfo, type Section } from "../../catalog/src/index.ts";

// agents/ is at a fixed place relative to this file, without walking up the folders: the current folder is the user's
// project and must not be able to supply another agents/. Three levels up there is agents/ both from a clone
// (packages/mcp/src → the repository root) and in the package (dist/mcp/src → the package root, where prepack
// copies agents/). The catalogue is imported by relative path, so tsc compiles it into dist and the package does not
// depend on @aigentrica/catalog.
export const AGENTS_DIR = join(import.meta.dirname, "..", "..", "..", "agents");

/** Departments and agents from the package's agents/, in the language `lang` (F59: agents/<agency>/<lang>/). */
export function loadCatalog(lang: Lang = "it"): Department[] {
  return loadFrom(AGENTS_DIR, lang);
}

// The agent ids of the whole catalogue, read once and only when needed (`check` on «Reparto» and on GitHub `rep:` labels).
let ids: Set<string> | undefined;
export const agentIds = () => (ids ??= new Set(loadCatalog().flatMap((d) => d.agents.map((a) => a.id))));

/** The subagents that init copies, per language (F59): starter/<lang>/.claude/agents/, in the repository and the package. */
export const subagentsDir = (lang: Lang) => join(dirname(AGENTS_DIR), "starter", lang, ".claude", "agents");

/** Name of each AIgentrica subagent → id of its agent, from the role file the subagent names (F27). */
export function subagentIds(departments: readonly Department[], dir: string): Map<string, string> {
  // The path without the language folder (F59): a subagent names the file in its language, the catalogue may be in another.
  const plain = (path: string) => path.replace(/\/(it|en)\//, "/");
  const bySource = new Map(departments.flatMap((d) => d.agents.map((a) => [plain(a.source), a.id] as const)));
  const ids = new Map<string, string>();
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const text = readFileSync(join(entry.parentPath, entry.name), "utf8");
    const name = /^name: ([\w-]+)$/m.exec(text)?.[1];
    const id = bySource.get(plain(/`(agents\/[^`]+\.md)`/.exec(text)?.[1] ?? ""));
    if (name && id) ids.set(name, id);
  }
  return ids;
}
