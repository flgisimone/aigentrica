// Public export «@aigentrica/mcp/learn» (F53): the «Learn» lessons read from this package's learn/, for the site.
// Format in learn/README.md. Like catalog.ts it imports neither the SDK nor zod, and learn/ is at a fixed place: three
// levels above this file both from a clone and in the package, where prepack copies it.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LANGS, type Lang } from "../../catalog/src/index.ts";
import { parseRole, type Section } from "../../catalog/src/markdown.ts";

export { LANGS, type Lang, type Section };

export const LEARN_DIR = join(import.meta.dirname, "..", "..", "..", "learn");

/** The sections of every lesson, in this order, per language. */
export const LESSON_SECTIONS: Record<Lang, readonly string[]> = {
  it: ["In breve", "L'idea", "In AIgentrica", "Prova", "Termini"],
  en: ["In short", "The idea", "In AIgentrica", "Try it", "Terms"],
};

/** The glossary file per language: lessons cite it in «glossario.md#id» links. */
export const GLOSSARY_FILE: Record<Lang, string> = { it: "glossario.md", en: "glossary.md" };

/** The note in learn/phases.md for a phase that brings no new concepts. */
export const NO_NEW_CONCEPT = "no new concept";

const META: Record<Lang, { slug: string; description: string }> = {
  it: { slug: "Slug", description: "Descrizione" },
  en: { slug: "Slug", description: "Description" },
};
const LESSON_FILE = /^(\d{2})-([a-z0-9-]+)\.md$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Words per minute for the reading time.
const WORDS_PER_MINUTE = 200;

export interface Lesson {
  /** The file name without number, equal in both languages: e.g. «language-model». */
  id: string;
  number: number;
  /** Address segment in the lesson's language. */
  slug: string;
  title: string;
  description: string;
  /** The five sections of LESSON_SECTIONS, in order; the bodies in Markdown. */
  sections: Section[];
  /** The linked phases, from learn/phases.md. */
  phases: string[];
  words: number;
  minutes: number;
  /** File path relative to the repository root. */
  path: string;
}

export interface Term {
  /** Equal in both languages: it is the anchor of «glossario.md#id» links. */
  id: string;
  term: string;
  definition: string;
}

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

/** learn/phases.md: phase → ids of the linked lessons, or empty with the «no new concept» note. */
export function loadPhaseIndex(dir = LEARN_DIR): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const line of read(join(dir, "phases.md")).split("\n")) {
    const row = /^\| (F\d+) \| (.+?) \|$/.exec(line);
    if (!row) continue;
    const [, phase, value] = row as unknown as [string, string, string];
    if (index.has(phase)) throw new Error(`learn/phases.md: ${phase} twice`);
    index.set(phase, value === NO_NEW_CONCEPT ? [] : value.split(",").map((id) => id.trim()));
  }
  return index;
}

/** The lessons in the `lang` language, in number order. It stops on a malformed file. */
export function loadLessons(lang: Lang = "it", dir = LEARN_DIR): Lesson[] {
  const phases = loadPhaseIndex(dir);
  const files = readdirSync(join(dir, lang)).filter((name) => LESSON_FILE.test(name)).sort();
  return files.map((file, position) => {
    const [, number, id] = LESSON_FILE.exec(file)!;
    const path = `learn/${lang}/${file}`;
    if (Number(number) !== position + 1) throw new Error(`${path}: number ${number}, expected ${position + 1}`);
    const { title, intro, sections } = parseRole(read(join(dir, lang, file)));
    const meta = parseMeta(intro, lang, path);
    const headings = sections.map((s) => s.heading);
    if (headings.join("|") !== LESSON_SECTIONS[lang].join("|"))
      throw new Error(`${path}: sections «${headings.join(", ")}», expected «${LESSON_SECTIONS[lang].join(", ")}»`);
    const words = sections.reduce((sum, s) => sum + s.body.split(/\s+/).filter(Boolean).length, 0);
    return {
      id: id!,
      number: Number(number),
      ...meta,
      title,
      sections,
      phases: [...phases].filter(([, ids]) => ids.includes(id!)).map(([phase]) => phase),
      words,
      minutes: Math.max(1, Math.round(words / WORDS_PER_MINUTE)),
      path,
    };
  });
}

function parseMeta(intro: string, lang: Lang, path: string): { slug: string; description: string } {
  const labels = META[lang];
  const fields = new Map(
    intro.split(" · ").map((part) => {
      const at = part.indexOf(": ");
      return [part.slice(0, at), part.slice(at + 2).trim()] as const;
    }),
  );
  const slug = fields.get(labels.slug) ?? "";
  const description = fields.get(labels.description) ?? "";
  if (!SLUG.test(slug)) throw new Error(`${path}: «${labels.slug}: …» missing or invalid`);
  if (!description) throw new Error(`${path}: «${labels.description}: …» missing`);
  return { slug, description };
}

/** The glossary in the `lang` language: «## Term», the «Id: …» line, then the definition. */
export function loadGlossary(lang: Lang = "it", dir = LEARN_DIR): Term[] {
  const path = `learn/${lang}/${GLOSSARY_FILE[lang]}`;
  return parseRole(read(join(dir, lang, GLOSSARY_FILE[lang]))).sections.map(({ heading, body }) => {
    const [first = "", ...rest] = body.split("\n");
    const id = /^Id: ([a-z0-9-]+)$/.exec(first)?.[1];
    const definition = rest.join("\n").trim();
    if (!id || !definition) throw new Error(`${path}: «${heading}» without «Id: …» or without a definition`);
    return { id, term: heading, definition };
  });
}

/** The Markdown links `[text](target)` of a text, in order. */
export function links(markdown: string): { text: string; target: string }[] {
  return [...markdown.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)].map((m) => ({ text: m[1]!, target: m[2]! }));
}

/** The kind of a link target in a lesson or in the glossary. */
export type LinkKind =
  | { kind: "term"; id: string }
  | { kind: "lesson"; id: string }
  | { kind: "repo"; path: string }
  | { kind: "site"; path: string }
  | { kind: "web"; url: string };

/** Classifies a link in learn/<lang>/: glossary, another lesson, repository file, site page or web. */
export function linkKind(target: string, lang: Lang): LinkKind {
  if (target.startsWith("https://")) return { kind: "web", url: target };
  if (target.startsWith("/")) return { kind: "site", path: target };
  if (target.startsWith(`${GLOSSARY_FILE[lang]}#`)) return { kind: "term", id: target.slice(GLOSSARY_FILE[lang].length + 1) };
  const lesson = LESSON_FILE.exec(target);
  if (lesson) return { kind: "lesson", id: lesson[2]! };
  if (target.startsWith("../../")) return { kind: "repo", path: target.slice("../../".length) };
  throw new Error(`link not recognised: ${target}`);
}
