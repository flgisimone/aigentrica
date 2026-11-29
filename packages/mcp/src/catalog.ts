// Export pubblico «@aigentrica/mcp/catalog»: il catalogo letto dagli agents/ di questo pacchetto. Lo usa il sito, che vive
// in un repository privato (F17) e installa il pacchetto a versione esatta. Non importa l'SDK né zod.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadCatalog as loadFrom, type Department, type Lang } from "../../catalog/src/index.ts";

export { DEPARTMENTS, LANGS, type Lang, type Agent, type Department, type DepartmentCode, type DepartmentInfo, type Section } from "../../catalog/src/index.ts";

// agents/ è in un punto fisso rispetto a questo file, senza risalire le cartelle: la cartella corrente è il progetto
// dell'utente e non deve poter fornire un'altra agents/. Tre livelli sopra c'è agents/ sia da un clone
// (packages/mcp/src → la root del repository) sia nel pacchetto (dist/mcp/src → la root del pacchetto, dove prepack
// copia agents/). Il catalogo è importato per percorso relativo, così tsc lo compila dentro dist e il pacchetto non
// dipende da @aigentrica/catalog.
export const AGENTS_DIR = join(import.meta.dirname, "..", "..", "..", "agents");

/** Departments and agents from the package's agents/, in the language `lang` (F59: agents/<agency>/<lang>/). */
export function loadCatalog(lang: Lang = "it"): Department[] {
  return loadFrom(AGENTS_DIR, lang);
}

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
