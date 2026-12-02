// «Learn» (F53): format of lessons and glossary, same sections and same links in Italian and English, links to the
// repository that exist, terms in the glossary, and learn/phases.md leading to existing lessons.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { GLOSSARY_FILE, LANGS, LEARN_DIR, LESSON_SECTIONS, linkKind, links, loadGlossary, loadLessons, loadPhaseIndex, type Lang } from "./learn.ts";

const ROOT = dirname(LEARN_DIR);
const lessons = { it: loadLessons("it"), en: loadLessons("en") };
const glossary = { it: loadGlossary("it"), en: loadGlossary("en") };

/** The links of a text in a form equal in both languages: the glossary file becomes «term:». */
const sameForm = (markdown: string, lang: Lang) =>
  links(markdown).map(({ target }) => {
    const link = linkKind(target, lang);
    return link.kind === "term" ? `term:${link.id}` : target;
  });

test("lessons: eleven per language, same ids and numbers, unique slugs, the five sections", () => {
  for (const lang of LANGS) {
    assert.equal(lessons[lang].length, 11, lang);
    assert.equal(new Set(lessons[lang].map((l) => l.slug)).size, 11, `${lang}: slug ripetuti`);
    for (const lesson of lessons[lang]) assert.deepEqual(lesson.sections.map((s) => s.heading), LESSON_SECTIONS[lang]);
  }
  assert.deepEqual(lessons.en.map((l) => `${l.number}-${l.id}`), lessons.it.map((l) => `${l.number}-${l.id}`));
});

test("lezioni: stessi link in italiano e inglese, sezione per sezione", () => {
  lessons.it.forEach((it, i) => {
    const en = lessons.en[i]!;
    it.sections.forEach((section, s) => {
      assert.deepEqual(sameForm(en.sections[s]!.body, "en"), sameForm(section.body, "it"), `${en.path}, sezione ${s + 1}`);
    });
  });
});

test("lezioni: lunghezza fra 600 e 1200 parole", () => {
  for (const lang of LANGS)
    for (const lesson of lessons[lang]) assert.ok(lesson.words >= 600 && lesson.words <= 1200, `${lesson.path}: ${lesson.words} parole`);
});

test("lessons: «In AIgentrica» has at least one link to the repository, and every link leads to a file that exists", () => {
  for (const lang of LANGS)
    for (const lesson of lessons[lang]) {
      const repo = links(lesson.sections[2]!.body).map((l) => linkKind(l.target, lang)).filter((l) => l.kind === "repo");
      assert.ok(repo.length > 0, `${lesson.path}: no link to the repository in «${LESSON_SECTIONS[lang][2]}»`);
      for (const link of lesson.sections.flatMap((s) => links(s.body)).map((l) => linkKind(l.target, lang))) {
        if (link.kind === "repo") assert.ok(existsSync(join(ROOT, link.path.split("#")[0]!)), `${lesson.path}: ${link.path} non esiste`);
        if (link.kind === "lesson") assert.ok(lessons[lang].some((l) => l.id === link.id), `${lesson.path}: lezione ${link.id} non esiste`);
      }
    }
});

test("lessons: every marked term is in the glossary, and «Terms» lists only terms", () => {
  for (const lang of LANGS) {
    const ids = new Set(glossary[lang].map((t) => t.id));
    for (const lesson of lessons[lang]) {
      for (const link of lesson.sections.flatMap((s) => links(s.body)).map((l) => linkKind(l.target, lang)))
        if (link.kind === "term") assert.ok(ids.has(link.id), `${lesson.path}: «${link.id}» is not in ${GLOSSARY_FILE[lang]}`);
      const terms = links(lesson.sections[4]!.body).map((l) => linkKind(l.target, lang));
      assert.ok(terms.length > 0 && terms.every((l) => l.kind === "term"), `${lesson.path}: «${LESSON_SECTIONS[lang][4]}»`);
    }
  }
});

test("lessons: the last one leads to /installa", () => {
  for (const lang of LANGS) assert.ok(sameForm(lessons[lang].at(-1)!.sections.map((s) => s.body).join("\n"), lang).includes("/installa"));
});

test("glossary: same ids in both languages, unique, and the links of the definitions to terms exist", () => {
  assert.deepEqual(glossary.en.map((t) => t.id), glossary.it.map((t) => t.id));
  assert.equal(new Set(glossary.it.map((t) => t.id)).size, glossary.it.length);
  for (const lang of LANGS) {
    const ids = new Set(glossary[lang].map((t) => t.id));
    for (const term of glossary[lang])
      for (const link of links(term.definition).map((l) => linkKind(l.target, lang)))
        if (link.kind === "term") assert.ok(ids.has(link.id), `${GLOSSARY_FILE[lang]}: ${link.id}`);
  }
});

// That every completed phase of the plan is in learn/phases.md is checked by the site's verify, where the plan is (F56).
test("phases: every phase in learn/phases.md leads to lessons that exist, and every lesson has at least one phase", () => {
  const index = loadPhaseIndex();
  const ids = new Set(lessons.it.map((l) => l.id));
  assert.ok(index.size > 50);
  for (const [phase, lessonIds] of index) for (const id of lessonIds) assert.ok(ids.has(id), `learn/phases.md: ${phase} → ${id} is not a lesson`);
  assert.ok(lessons.it.every((l) => l.phases.length > 0), "every lesson has at least one linked phase");
});

test("exports: ./learn leads to the JavaScript and types of src/learn.ts, learn/ is in the package", () => {
  const pkg = JSON.parse(readFileSync(join(import.meta.dirname, "..", "package.json"), "utf8")) as {
    exports: Record<string, unknown>;
    files: string[];
    scripts: { prepack: string };
  };
  assert.deepEqual(pkg.exports["./learn"], { types: "./dist/mcp/src/learn.d.ts", default: "./dist/mcp/src/learn.js" });
  assert.ok(pkg.files.includes("learn") && pkg.scripts.prepack.includes("cp -R ../../learn learn"));
});
