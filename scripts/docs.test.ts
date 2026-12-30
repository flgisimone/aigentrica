// F157-10: the public documentation (READMEs, guides, CONTRIBUTING) stays whole. Links, anchors and images lead to
// something that exists, every guide has its twin in the other language, the README on npm is the one of the repository
// and npm shows all of it, and the agents' tables say what the catalogue says. The version in the READMEs' commands is
// checked in packages/mcp/src/prompt.test.ts. ponytail: links to other sites are not opened, so a dead one is not found.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { LANGS, loadCatalog } from "../packages/catalog/src/index.ts";
import { VERSION } from "../packages/mcp/src/prompt.ts";

const ROOT = join(import.meta.dirname, "..");
/** npm publishes about 64 KB of a README and drops the rest (measured on 2.28.1: 65,825 bytes of 138,707). */
const MAX_README_BYTES = 60_000;
/** The READMEs are read on npm too, so they link the repository by its full address. */
const REPO = /^https:\/\/(?:github\.com\/flgisimone\/aigentrica\/(?:blob|tree)|raw\.githubusercontent\.com\/flgisimone\/aigentrica)\/main\//;

const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
/** The Markdown files of a folder, relative to it with «/». */
const inside = (folder: string) =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" }).map((name) => name.replaceAll("\\", "/")).filter((name) => name.endsWith(".md")).sort();
const guides = (lang: string) => inside(`guides/${lang}`);
const pages = (folder: string) => inside(folder).map((name) => `${folder}/${name}`);

/** The text without fenced blocks: a comment in a shell example is not a heading. */
const withoutBlocks = (markdown: string) => markdown.replace(/^( *)```[\s\S]*?^\1```/gm, "");
const headings = (markdown: string) => [...withoutBlocks(markdown).matchAll(/^(#+) (.+)$/gm)].map((m) => ({ level: m[1]!.length, text: m[2]! }));
/** GitHub's anchor of a heading. ponytail: two headings with the same text are not told apart (GitHub adds -1). */
const anchor = (heading: string) => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}\-_ ]/gu, "").replaceAll(" ", "-");

/** The links of `file` (a path from the root) that lead nowhere inside the repository. */
export function brokenLinks(file: string, markdown: string): string[] {
  return [...withoutBlocks(markdown).replace(/`[^`\n]*`/g, "").matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]!).filter((target) => {
    if (/^https?:/.test(target) && !REPO.test(target)) return false;
    const [path = "", hash] = target.split("#");
    const to = REPO.test(path) ? path.replace(REPO, "") : path ? join(dirname(file), path) : file;
    if (!existsSync(join(ROOT, to))) return true;
    return hash !== undefined && !headings(read(to)).some((h) => anchor(h.text) === hash);
  });
}

test("brokenLinks: a missing file, image or anchor is found; code and other sites are not links to check", () => {
  const text = [
    "[a](README.md) [b](README.md#license) [c](https://github.com/flgisimone/aigentrica/blob/main/LICENSE) [d](https://example.org/x#y) `[e](no.md)`",
    "```md\n[f](no.md)\n```",
    "[g](no.md) [h](README.md#no) ![i](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/no.png) [j](#no)",
  ].join("\n");
  assert.deepEqual(brokenLinks("README.md", text), ["no.md", "README.md#no", "https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/no.png", "#no"]);
});

test("READMEs, guides and CONTRIBUTING: every link, anchor and image leads to something that exists", () => {
  const files = ["README.md", "README.it.md", "CONTRIBUTING.md", "DECISIONS.md", "SECURITY.md", "examples/README.md", ...LANGS.flatMap((lang) => pages(`guides/${lang}`))];
  assert.deepEqual(files.flatMap((file) => brokenLinks(file, read(file)).map((target) => `${file}: ${target}`)), []);
});

test("lessons: every link to a guide leads to its page and heading", () => {
  // The other links of the lessons (terms, lessons, repository files) are checked in packages/mcp/src/learn.test.ts.
  const broken = LANGS.flatMap((lang) => pages(`learn/${lang}`)).flatMap((file) => brokenLinks(file, read(file)).filter((target) => target.includes("guides/")).map((target) => `${file}: ${target}`));
  assert.deepEqual(broken, []);
});

test("guides: the README of each language links every guide, and each guide has a twin with the same headings, code blocks and images", () => {
  assert.deepEqual(guides("it"), guides("en"));
  const shape = (markdown: string) => ({
    headings: headings(markdown).map((h) => h.level),
    blocks: markdown.match(/^ *```\w/gm)?.length ?? 0,
    rows: markdown.match(/^\|/gm)?.length ?? 0,
    images: [...markdown.matchAll(/!\[[^\]]+\]\(([^)]+)\)/g)].map((m) => m[1]!.replace(/-(?:it|en)\.png$/, "")),
  });
  for (const name of guides("en")) assert.deepEqual(shape(read(`guides/it/${name}`)), shape(read(`guides/en/${name}`)), name);
  assert.deepEqual(shape(read("README.it.md")), shape(read("README.md")), "README");
  for (const [readme, lang] of [["README.md", "en"], ["README.it.md", "it"]] as const)
    assert.deepEqual(guides(lang).filter((name) => !read(readme).includes(`/blob/main/guides/${lang}/${name})`)), [], readme);
});

test("guides: the four on a feature link the website's page on it, in their language", () => {
  const website = {
    "agent-orchestrator": { en: "orchestrator", it: "orchestratore" },
    "local-panel": { en: "panel", it: "pannello" },
    "dev-room": { en: "dev-room", it: "dev-room" },
    "design-studio": { en: "design-studio", it: "design-studio" },
  };
  const missing = Object.entries(website).flatMap(([guide, page]) =>
    LANGS.filter((lang) => !read(`guides/${lang}/${guide}.md`).includes(`](https://aigentrica.it/${lang}/${page[lang]})`)).map((lang) => `${lang}/${guide}`));
  assert.deepEqual(missing, []);
});

test("images: every one has an alternative text and none in guides/images is left unused", () => {
  const texts = ["README.md", "README.it.md", ...LANGS.flatMap((lang) => pages(`guides/${lang}`))].map((file) => ({ file, text: read(file) }));
  assert.deepEqual(texts.filter(({ text }) => /!\[\s*\]\(/.test(text)).map(({ file }) => file), []);
  assert.deepEqual(readdirSync(join(ROOT, "guides", "images")).filter((image) => !texts.some(({ text }) => text.includes(`images/${image}`))), []);
});

test("npm package: the README is the repository's one, npm shows all of it, and the guides are in the package", () => {
  for (const name of ["README.md", "README.it.md"]) {
    assert.ok(read(name) === read(`packages/mcp/${name}`), `${name} and packages/mcp/${name} differ: copy the one that is right over the other`);
    assert.ok(Buffer.byteLength(read(name)) < MAX_README_BYTES, `${name}: over ${MAX_README_BYTES} bytes`);
  }
  const manifest = JSON.parse(read("packages/mcp/package.json")) as { files: string[]; scripts: { prepack: string } };
  assert.ok(manifest.files.includes("guides"));
  assert.match(manifest.scripts.prepack, /cp -R \.\.\/\.\.\/guides guides/);
});

test("guides: every @aigentrica/mcp@x.y.z command has VERSION", () => {
  const found = LANGS.flatMap((lang) => pages(`guides/${lang}`)).flatMap((page) => [...read(page).matchAll(/@aigentrica\/mcp@(\d+\.\d+\.\d+)/g)].map((m) => ({ page, version: m[1] })));
  assert.ok(found.length > 0);
  assert.deepEqual(found.filter(({ version }) => version !== VERSION), []);
});

test("agents' tables of the guides: every agent of the catalogue once, with its code name, model and effort", () => {
  for (const lang of LANGS) {
    const agents = loadCatalog(join(ROOT, "agents"), lang).flatMap((department) => department.agents);
    const rows = (page: string, row: RegExp) => [...read(`guides/${lang}/${page}`).matchAll(row)].map((m) => m.slice(1).join(" ")).sort();
    assert.deepEqual(rows("departments-and-specialists.md", /^\| `([A-Z]+-\d\d) · ([A-Z]+)` \|/gm), agents.map((a) => `${a.id} ${a.star}`).sort(), lang);
    assert.deepEqual(
      rows("reference/models-and-measurements.md", /^\| ([A-Z]+-\d\d) · ([A-Z]+), [^|]+ \| (\w+) \| (\w+) \|/gm).map((row) => row.toLowerCase()),
      agents.map((a) => `${a.id} ${a.star} ${a.model} ${a.effort}`.toLowerCase()).sort(),
      lang,
    );
  }
});
