// AIgentrica's catalogue: departments and agents read from the files in agents/.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DEPARTMENTS, type DepartmentCode, type DepartmentInfo, type Effort, type Lang, type Model } from "./departments.ts";
import { parseCard, parseSources, type Card, type Source } from "./library.ts";
import { parseRole, type Section } from "./markdown.ts";

export { DEPARTMENTS, LANGS, type DepartmentCode, type DepartmentInfo, type Effort, type Lang, type Model } from "./departments.ts";
export { isExpired, type Card, type Source, type SourceLevel } from "./library.ts";
export type { Section } from "./markdown.ts";

export interface Agent {
  /** E.g. «AISA-02». */
  id: string;
  /** E.g. «ALTAIR». */
  star: string;
  /** Number of the role file: 1 is the director. */
  number: number;
  /** File name without number and extension, e.g. «senior-software-architect». */
  slug: string;
  department: DepartmentCode;
  /** Role title, from the file's «# …». */
  role: string;
  intro: string;
  sections: Section[];
  /** Path of the file relative to the repository root. */
  source: string;
  /** Recommended model (F24); «inherit» if the role has not been measured. */
  model: Model;
  /** Effort measured with the model (F144); absent only with «inherit». */
  effort?: Effort;
}

export interface Department extends Omit<DepartmentInfo, "stars" | "models" | "summary"> {
  /** What the department does, in one line, in the catalogue's language. */
  summary: string;
  /** Lowercase acronym, for the page address: e.g. «aisa». */
  slug: string;
  /** README introduction. */
  mission: string;
  /** The README's «## Workflow» («## Flusso di lavoro» in Italian), in Markdown. */
  workflow: string;
  /** The README's «## Collaboration with the other agencies» («## Collaborazione con le altre agenzie»), in Markdown. */
  collaboration: string;
  /** 00-common-rules.md: introduction and sections. */
  rules: { intro: string; sections: Section[] };
  agents: Agent[];
  director: Agent;
  /** Library cards (F25), in number order; empty if the department has no library/. */
  library: Card[];
  /** Cards of other departments whose roles name agents of this one (F125), in department and number order. */
  linked: Card[];
}

// README sections the catalogue reads, per language.
const README_SECTIONS: Record<Lang, { workflow: string; collaboration: string }> = {
  it: { workflow: "Flusso di lavoro", collaboration: "Collaborazione con le altre agenzie" },
  en: { workflow: "Workflow", collaboration: "Collaboration with the other agencies" },
};

const ROLE_FILE = /^(\d{2})-([a-z0-9-]+)\.md$/;

/**
 * Finds the agents/ folder walking up from `from`.
 * Used inside the repository (website, tests, development). The MCP server does not use it: it passes loadCatalog a
 * fixed folder, because the current folder is the user's project (packages/mcp/src/mcp-server.ts).
 */
export function findAgentsDir(from: string = process.cwd()): string {
  // turbopackIgnore: the website reads the catalogue only at build time (pre-generated pages), so Next must not trace
  // the whole repository into the server bundle. A remote MCP in Next will have to include agents/ explicitly.
  let dir = resolve(/*turbopackIgnore: true*/ from);
  for (;;) {
    const candidate = join(dir, "agents");
    if (existsSync(join(candidate, DEPARTMENTS[0]!.folder))) return candidate;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`agents/ folder not found walking up from ${from}`);
    dir = parent;
  }
}

/**
 * Departments and agents in the language `lang`. In English it also reads Italian and stops if a file has no twin or
 * if the two twins do not have the same structure (twinProblems).
 */
export function loadCatalog(agentsDir: string = findAgentsDir(), lang: Lang = "it"): Department[] {
  const catalog = DEPARTMENTS.map((info) => loadDepartment(agentsDir, info, lang));
  const roleErrors = catalogRoleProblems(agentsDir, catalog);
  if (roleErrors.length > 0) throw new Error(`library roles: ${roleErrors.join("; ")}`);
  for (const d of catalog) {
    d.linked = catalog.filter((o) => o !== d).flatMap((o) => o.library.filter((c) => c.roles.some((r) => r.startsWith(`${d.code}-`))));
  }
  if (lang === "en") {
    const problems = twinProblems(DEPARTMENTS.map((info) => loadDepartment(agentsDir, info, "it")), catalog);
    if (problems.length > 0) throw new Error(`English files differ from the Italian ones: ${problems.join("; ")}`);
  }
  return catalog;
}

/**
 * The library checks that need the whole catalogue (F125): the roles of cards and sources name existing agents, of any
 * department, and card and source ids are unique across departments, so a linked card is found by its id alone and a
 * source has one owner.
 */
function catalogRoleProblems(agentsDir: string, catalog: readonly Department[]): string[] {
  const agents = new Set(catalog.flatMap((d) => d.agents.map((a) => a.id)));
  const unknown = (roles: readonly string[]) => roles.filter((r) => !agents.has(r)).join(", ");
  const problems: string[] = [];
  const cards = new Map<string, string>();
  const sources = new Map<string, string>();
  for (const d of catalog) {
    const info = DEPARTMENTS.find((i) => i.code === d.code)!;
    for (const source of loadSources(agentsDir, info)) {
      const missing = unknown(source.roles);
      if (missing) problems.push(`agents/${info.folder}/${SOURCES}: source ${source.id}: roles that do not exist: ${missing}`);
      const owner = sources.get(source.id);
      if (owner) problems.push(`agents/${info.folder}/${SOURCES}: source id «${source.id}» already used by ${owner}`);
      else sources.set(source.id, `agents/${info.folder}/${SOURCES}`);
    }
    for (const card of d.library) {
      const missing = unknown(card.roles);
      if (missing) problems.push(`${card.path}: roles that do not exist: ${missing}`);
      const other = cards.get(card.id);
      if (other) problems.push(`${card.path}: card id «${card.id}» already used by ${other}`);
      else cards.set(card.id, card.path);
    }
  }
  return problems;
}

/** The structural differences between the Italian and English catalogues; empty if every file has the right twin. */
export function twinProblems(it: readonly Department[], en: readonly Department[]): string[] {
  const problems: string[] = [];
  const differ = (where: string, what: string, a: unknown, b: unknown) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) problems.push(`${where}: different ${what} (${JSON.stringify(a)} / ${JSON.stringify(b)})`);
  };
  it.forEach((dIt, index) => {
    const dEn = en[index]!;
    differ(dIt.code, "number of common rules sections", dIt.rules.sections.length, dEn.rules.sections.length);
    dIt.agents.forEach((aIt, i) => {
      const aEn = dEn.agents[i]!;
      differ(aEn.source, "file name", aIt.slug, aEn.slug);
      differ(aEn.source, "number of sections", aIt.sections.length, aEn.sections.length);
    });
    // Not the version: it is a text, sometimes with words («Decreto legislativo …») that get translated.
    const shape = (cards: readonly Card[]) => cards.map((c) => [c.id, c.source.id, c.verified, c.review, c.roles]);
    differ(dIt.code, "library cards (id, source, dates, roles)", shape(dIt.library), shape(dEn.library));
  });
  return problems;
}

function loadDepartment(agentsDir: string, info: DepartmentInfo, lang: Lang): Department {
  // F59: each language in its own folder, agents/<agency>/it/ and agents/<agency>/en/, with the same file names.
  const base = `${info.folder}/${lang}`;
  const folder = join(agentsDir, base);
  if (!existsSync(folder)) throw new Error(`${info.code}: folder agents/${base}/ missing`);
  const files = readdirSync(folder)
    .map((file) => ROLE_FILE.exec(file))
    .filter((match): match is RegExpExecArray => match !== null && match[1] !== "00")
    .sort((a, b) => a[1]!.localeCompare(b[1]!));

  if (files.length !== info.stars.length) {
    throw new Error(`${info.code}: ${files.length} role files in agents/${base}/ but ${info.stars.length} code names`);
  }

  const agents = files.map((match, index): Agent => {
    const number = Number(match[1]);
    if (number !== index + 1) throw new Error(`${info.code}: file numbering not continuous at ${match[0]}`);
    const { title, intro, sections } = parseRole(readFileSync(join(folder, match[0]), "utf8"));
    const measured = info.models?.[number];
    return {
      id: `${info.code}-${match[1]}`,
      star: info.stars[index]!,
      number,
      slug: match[2]!,
      department: info.code,
      role: title,
      intro,
      sections,
      source: `agents/${base}/${match[0]}`,
      model: measured?.[0] ?? "inherit",
      ...(measured && { effort: measured[1] }),
    };
  });

  const read = (file: string): string => {
    const path = join(folder, file);
    if (!existsSync(path)) throw new Error(`${info.code}: agents/${base}/${file} missing`);
    return readFileSync(path, "utf8");
  };
  const readme = parseRole(read("README.md"));
  const readmeSection = (heading: string): string => {
    const body = readme.sections.find((s) => s.heading === heading)?.body;
    if (!body) throw new Error(`${info.code}: README.md without «## ${heading}»`);
    return body;
  };
  const { intro, sections } = parseRole(read("00-common-rules.md"));

  const library = loadLibrary(agentsDir, base, info, lang);

  const { stars: _stars, models: _models, summary, ...rest } = info;
  return {
    ...rest,
    summary: summary[lang],
    slug: info.code.toLowerCase(),
    mission: readme.intro,
    workflow: readmeSection(README_SECTIONS[lang].workflow),
    collaboration: readmeSection(README_SECTIONS[lang].collaboration),
    rules: { intro, sections },
    agents,
    director: agents[0]!,
    library,
    linked: [], // filled by loadCatalog, which sees the other departments
  };
}

const LIBRARY = "library";
const SOURCES = "sources.json";

/** A department's approved sources, from sources.json; empty if the file is missing. They hold URLs: never to the model. */
export function loadSources(agentsDir: string, info: DepartmentInfo): Source[] {
  const path = join(agentsDir, info.folder, SOURCES);
  if (!existsSync(path)) return [];
  return parseSources(readFileSync(path, "utf8"), `agents/${info.folder}/${SOURCES}`);
}

function loadLibrary(agentsDir: string, base: string, info: DepartmentInfo, lang: Lang): Card[] {
  const dir = join(agentsDir, base, LIBRARY);
  if (!existsSync(dir)) return [];
  // One sources.json per department, at the department root: sources do not change with the language. A card may cite
  // the source of another department, its only owner (F125-04): source ids are unique across the catalogue.
  const sources = DEPARTMENTS.flatMap((d) => loadSources(agentsDir, d));
  const files = readdirSync(dir).filter((file) => file.endsWith(".md")).sort();
  const cards = files.map((file) => parseCard(readFileSync(join(dir, file), "utf8"), file, `agents/${base}/${LIBRARY}/${file}`, sources, info.code, lang));
  cards.forEach((card, index) => {
    if (card.number !== index + 1) throw new Error(`${info.code}: card numbering not continuous at ${card.path}`);
  });
  const ids = new Set(cards.map((c) => c.id));
  if (ids.size !== cards.length) throw new Error(`${info.code}: two cards with the same name`);
  return cards;
}
