// A department's library (F25): cards in agents/<agency>/<lang>/library/NN-name.md and approved sources in
// agents/<agency>/sources.json. Cards go to the model and follow SEC-ARCH-01 (content.ts) like the role files;
// sources.json holds the URLs and never goes to the model: they serve the source checks and the news detector.
// Format and study cycle: LIBRARY.md.
import { contentProblems } from "./content.ts";
import type { DepartmentCode, Lang } from "./departments.ts";
import { parseRole } from "./markdown.ts";

/** 1 primary sources, 2 official documentation, 3 signal only, «cited» paid: title and version only. */
export type SourceLevel = 1 | 2 | 3 | "cited";

export interface Source {
  /** E.g. «owasp-top10»: cited by a card's «Source:» line. */
  id: string;
  /** Name of the source, which goes to the model. */
  name: string;
  /** English name (F32), if `name` has Italian parts: used by the English cards. */
  nameEn?: string;
  level: SourceLevel;
  /** Page of the source; optional only for cited sources. */
  url?: string;
  /** Domains allowed for url and feed (subdomains included). */
  domains: string[];
  /** How news is found: RSS or Atom feed, GitHub releases (JSON API), or only the cards' expiry. */
  update: "rss" | "github" | "page";
  /** Address of the feed or API, for «rss» and «github». */
  feed?: string;
  access: "free" | "paid";
  /** Last check of the source (YYYY-MM-DD): the detector reports only later news. */
  checked: string;
  /** Agents that follow the source (F125), of any department; their existence is checked by loadCatalog. */
  roles: string[];
}

export interface Card {
  /** The file name without number, e.g. «owasp-top-10-2025»: it is the id for the library tool. */
  id: string;
  number: number;
  title: string;
  /** The source, without URL. */
  source: { id: string; name: string; level: 1 | 2 };
  version: string;
  /** YYYY-MM-DD. */
  verified: string;
  /** YYYY-MM-DD: after this date the card must be rechecked on the source. */
  review: string;
  /** The department that owns the card. */
  department: DepartmentCode;
  /**
   * Agents concerned, e.g. «AICA-04»: at least one of the owner department; agents of other departments receive the
   * card as «linked» (F125). Their existence is checked by loadCatalog, which sees the whole catalogue.
   */
  roles: string[];
  notion: string;
  application: string;
  /** Path of the file relative to the repository root. */
  path: string;
}

export const CARD_FILE = /^(\d{2})-([a-z0-9-]+)\.md$/;
const ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
const AGENT_ID = /^[A-Z]+-\d{2}$/;
const HOST = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
// Parameter names that carry credentials: a source URL never needs them.
const SECRET_PARAM = /token|key|secret|pass|auth|sig|session|code/i;
// A card's labels per language: metadata in the order source, version, verification, expiry, roles; then the two sections.
const LABELS: Record<Lang, { fields: readonly [string, string, string, string, string]; notion: string; application: string }> = {
  it: { fields: ["Fonte", "Versione", "Verificata il", "Da ricontrollare entro", "Ruoli"], notion: "Nozione", application: "Come si applica" },
  en: { fields: ["Source", "Version", "Verified on", "Recheck by", "Roles"], notion: "Notion", application: "How it applies" },
};

/** An existing YYYY-MM-DD date. */
export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

/** The URL's domain is one of `domains` or a subdomain of one. */
export function inDomains(hostname: string, domains: readonly string[]): boolean {
  return domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

/** The problems of a source URL: https only, within the allowed domains, no credentials, port or secret parameters. */
export function urlProblems(value: unknown, domains: readonly string[]): string[] {
  if (typeof value !== "string") return ["not a string"];
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return ["invalid URL"];
  }
  const problems: string[] = [];
  if (url.protocol !== "https:") problems.push("not https");
  if (url.username || url.password) problems.push("contains credentials");
  if (url.port) problems.push("explicit port");
  if (!inDomains(url.hostname, domains)) problems.push(`domain ${url.hostname} outside the allowed ones`);
  for (const key of url.searchParams.keys()) if (SECRET_PARAM.test(key)) problems.push(`parameter «${key}» not allowed`);
  return problems;
}

/** The problems of a list of agent ids (a source's or a card's roles): ACRONYM-NN form, not empty, no repeats. */
export function roleProblems(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) return ["roles must be a non-empty list"];
  const problems = value.filter((r) => typeof r !== "string" || !AGENT_ID.test(r)).map((r) => `role «${r}» not in the ACRONYM-NN form`);
  if (new Set(value).size !== value.length) problems.push("repeated roles");
  return problems;
}

/** The problems of a sources.json already parsed as JSON; empty if it is valid. */
export function sourceProblems(data: unknown): string[] {
  if (!Array.isArray(data)) return ["sources.json must be a list"];
  const problems: string[] = [];
  const ids = new Set<string>();
  // eslint-disable-next-line complexity -- a list of checks, a field at a time, covered by library.test.ts: splitting it would only scatter the list
  data.forEach((entry: Record<string, unknown> | null, index) => {
    const at = `source ${typeof entry?.id === "string" ? entry.id : index + 1}`;
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return void problems.push(`${at}: not an object`);
    const known = new Set(["id", "name", "nameEn", "level", "url", "domains", "update", "feed", "access", "checked", "roles"]);
    for (const key of Object.keys(entry)) if (!known.has(key)) problems.push(`${at}: unknown field «${key}»`);
    if (typeof entry.id !== "string" || !ID.test(entry.id)) problems.push(`${at}: invalid id`);
    else if (ids.has(entry.id)) problems.push(`${at}: repeated id`);
    else ids.add(entry.id);
    // The name goes to the model: same rules as the cards, on one line and short. nameEn is optional, with the same rules.
    for (const key of ["name", "nameEn"] as const) {
      const value = entry[key];
      if (key === "nameEn" && value === undefined) continue;
      if (typeof value !== "string" || value.trim() === "" || value.length > 120 || value.includes("\n")) {
        problems.push(`${at}: ${key} missing or too long`);
      } else {
        for (const p of contentProblems(value)) problems.push(`${at}: ${key} with ${p.replace(/^line \d+: /, "")}`);
      }
    }
    if (![1, 2, 3, "cited"].includes(entry.level as SourceLevel)) problems.push(`${at}: invalid level`);
    if (entry.access !== "free" && entry.access !== "paid") problems.push(`${at}: invalid access`);
    if (entry.access === "paid" && entry.level !== "cited") problems.push(`${at}: a paid source is only cited`);
    if (!isDate(entry.checked)) problems.push(`${at}: invalid «checked» date`);
    for (const p of roleProblems(entry.roles)) problems.push(`${at}: ${p}`);
    const domains = entry.domains;
    if (!Array.isArray(domains) || domains.length === 0 || !domains.every((d) => typeof d === "string" && HOST.test(d))) {
      problems.push(`${at}: invalid domains`);
      return;
    }
    if (entry.url === undefined) {
      if (entry.level !== "cited") problems.push(`${at}: url missing`);
    } else {
      for (const p of urlProblems(entry.url, domains)) problems.push(`${at}: url ${p}`);
    }
    if (entry.update === "rss" || entry.update === "github") {
      if (entry.feed === undefined) problems.push(`${at}: feed missing for «${entry.update}»`);
      else for (const p of urlProblems(entry.feed, domains)) problems.push(`${at}: feed ${p}`);
      if (entry.update === "github" && typeof entry.feed === "string" && !/^https:\/\/api\.github\.com\/repos\/[\w.-]+\/[\w.-]+\/releases$/.test(entry.feed)) {
        problems.push(`${at}: github feed in the form api.github.com/repos/<owner>/<repo>/releases`);
      }
    } else if (entry.update === "page") {
      if (entry.feed !== undefined) problems.push(`${at}: feed without «rss» or «github»`);
    } else {
      problems.push(`${at}: invalid update`);
    }
  });
  return problems;
}

/** Reads sources.json; an error lists all the problems. */
export function parseSources(text: string, where: string): Source[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${where}: invalid JSON (${error instanceof Error ? error.message : error})`);
  }
  const problems = sourceProblems(data);
  if (problems.length > 0) throw new Error(`${where}: ${problems.join("; ")}`);
  return data as Source[];
}

/**
 * Reads a card: title, metadata line (Source · Version · Verified on · Recheck by · Roles), «## Notion» and
 * «## How it applies», with the labels of `lang`. The source must be level 1 or 2; the roles must include at least one
 * agent of `department`, the owner.
 */
export function parseCard(text: string, file: string, path: string, sources: readonly Source[], department: DepartmentCode, lang: Lang = "it"): Card {
  const { fields: FIELDS, notion: NOTION, application: APPLICATION } = LABELS[lang];
  const [SOURCE, VERSION, VERIFIED, REVIEW, ROLES] = FIELDS;
  const match = CARD_FILE.exec(file);
  if (!match) throw new Error(`${path}: file name in the form NN-name.md`);
  const fail = (message: string): never => {
    throw new Error(`${path}: ${message}`);
  };
  const problems = contentProblems(text);
  if (problems.length > 0) fail(problems.join("; "));
  const { title, intro, sections } = parseRole(text);
  const fields = new Map<string, string>();
  for (const part of intro.split(" · ")) {
    const colon = part.indexOf(": ");
    if (colon === -1) fail(`metadata line: «${part}» without «: »`);
    fields.set(part.slice(0, colon).trim(), part.slice(colon + 2).trim());
  }
  if (fields.size !== FIELDS.length || FIELDS.some((f) => !fields.get(f))) fail(`metadata line with ${FIELDS.join(" · ")}`);
  const source = sources.find((s) => s.id === fields.get(SOURCE));
  if (!source) fail(`source «${fields.get(SOURCE)}» not in sources.json`);
  if (source!.level !== 1 && source!.level !== 2) fail(`source «${source!.id}» of level ${source!.level}: a level 1 or 2 source is needed`);
  const verified = fields.get(VERIFIED)!;
  const review = fields.get(REVIEW)!;
  if (!isDate(verified) || !isDate(review)) fail("dates in the form YYYY-MM-DD");
  if (review <= verified) fail(`«${REVIEW}» must come after «${VERIFIED}»`);
  const cardRoles = fields.get(ROLES)!.split(",").map((r) => r.trim());
  const invalid = roleProblems(cardRoles);
  if (invalid.length > 0) fail(invalid.join("; "));
  if (!cardRoles.some((r) => r.startsWith(`${department}-`))) fail(`no role of ${department}, the department that owns the card`);
  if (sections.length !== 2 || sections[0]!.heading !== NOTION || sections[1]!.heading !== APPLICATION) {
    fail(`sections «## ${NOTION}» and «## ${APPLICATION}», in this order`);
  }
  if (!sections[0]!.body || !sections[1]!.body) fail("empty sections");
  return {
    id: match[2]!,
    number: Number(match[1]),
    title,
    department,
    source: { id: source!.id, name: (lang === "en" && source!.nameEn) || source!.name, level: source!.level as 1 | 2 },
    version: fields.get(VERSION)!,
    verified,
    review,
    roles: cardRoles,
    notion: sections[0]!.body,
    application: sections[1]!.body,
    path,
  };
}

/** The card is past its «recheck by» date (`today` YYYY-MM-DD). */
export function isExpired(card: Pick<Card, "review">, today: string): boolean {
  return card.review < today;
}
