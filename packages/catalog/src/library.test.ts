import assert from "node:assert/strict";
import { test } from "node:test";
import { DEPARTMENTS, findAgentsDir, loadCatalog, loadSources } from "./index.ts";
import { isDate, isExpired, parseCard, sourceProblems, urlProblems, type Source } from "./library.ts";

const SOURCE: Source = {
  id: "owasp-top10",
  name: "OWASP Top 10",
  level: 1,
  url: "https://owasp.org/Top10/",
  domains: ["owasp.org"],
  update: "page",
  access: "free",
  checked: "2026-11-19",
};
const ROLES = new Set(["AICA-04", "AICA-05"]);
const CARD = [
  "# OWASP Top 10:2025",
  "",
  "Fonte: owasp-top10 · Versione: 2025 · Verificata il: 2026-11-19 · Da ricontrollare entro: 2027-05-19 · Ruoli: AICA-04, AICA-05",
  "",
  "## Nozione",
  "Sintesi.",
  "",
  "## Come si applica",
  "Uso.",
  "",
].join("\n");

test("the libraries of the five departments: valid cards, level 1 or 2 sources, the department's roles", () => {
  const dir = findAgentsDir(import.meta.dirname); // not from the current folder (#73)
  const catalog = loadCatalog(dir);
  for (const department of catalog) {
    const info = DEPARTMENTS.find((d) => d.code === department.code)!;
    const sources = loadSources(dir, info);
    assert.ok(sources.length > 0, `${department.code}: sources.json`);
    assert.ok(department.library.length >= 3, `${department.code}: at least three cards`);
    const ids = new Set(department.agents.map((a) => a.id));
    for (const card of department.library) {
      assert.ok(card.roles.every((r) => ids.has(r)), card.path);
      assert.ok(sources.some((s) => s.id === card.source.id && (s.level === 1 || s.level === 2)), card.path);
    }
  }
});

test("parseCard: metadata, sections and source without URL", () => {
  const card = parseCard(CARD, "01-owasp-top-10-2025.md", "agents/x/it/library/01-owasp-top-10-2025.md", [SOURCE], ROLES);
  assert.equal(card.id, "owasp-top-10-2025");
  assert.equal(card.title, "OWASP Top 10:2025");
  assert.deepEqual(card.source, { id: "owasp-top10", name: "OWASP Top 10", level: 1 });
  assert.deepEqual(card.roles, ["AICA-04", "AICA-05"]);
  assert.equal(card.notion, "Sintesi.");
  assert.equal(card.application, "Uso.");
  assert.ok(!JSON.stringify(card).includes("https"));
});

test("parseCard: errors name the problem", () => {
  const parse = (text: string, sources: Source[] = [SOURCE], file = "01-test.md") => () => parseCard(text, file, "p", sources, ROLES);
  assert.throws(parse(CARD, [SOURCE], "test.md"), /NN-name\.md/);
  assert.throws(parse(CARD.replace("owasp-top10 ·", "other ·")), /source «other» not in sources\.json/);
  assert.throws(parse(CARD, [{ ...SOURCE, level: 3 }]), /level 3: a level 1 or 2 source is needed/);
  assert.throws(parse(CARD.replace("AICA-05", "AISA-02")), /roles not of the department: AISA-02/);
  assert.throws(parse(CARD.replace("2027-05-19", "2026-11-01")), /must come after/);
  assert.throws(parse(CARD.replace("2027-05-19", "2027-02-30")), /YYYY-MM-DD/);
  assert.throws(parse(CARD.replace(" · Ruoli: AICA-04, AICA-05", "")), /metadata line/);
  assert.throws(parse(CARD.replace("## Come si applica", "## Use")), /sections/);
  assert.throws(parse(CARD.replace("Sintesi.", "See https://owasp.org")), /URL or link/);
});

test("urlProblems: https only within the allowed domains, no credentials or secret parameters", () => {
  assert.deepEqual(urlProblems("https://owasp.org/Top10/", ["owasp.org"]), []);
  assert.deepEqual(urlProblems("https://cheatsheetseries.owasp.org/x", ["owasp.org"]), []);
  assert.deepEqual(urlProblems("https://example.org/feed?page=2", ["example.org"]), []);
  const cases: [string, RegExp][] = [
    ["http://owasp.org/", /https/],
    ["https://owasp.org.evil.test/", /outside/],
    ["https://evilowasp.org/", /outside/],
    ["https://user:pw@owasp.org/", /credentials/],
    ["https://owasp.org:8443/", /port/],
    ["https://owasp.org/feed?api_key=x", /parameter/],
    ["https://owasp.org/feed?access_token=x", /parameter/],
    ["not a url", /invalid/],
  ];
  for (const [url, expected] of cases) assert.ok(urlProblems(url, ["owasp.org"]).some((p) => expected.test(p)), url);
});

test("sourceProblems: fields, levels, access, feeds and unique ids", () => {
  assert.deepEqual(sourceProblems([SOURCE]), []);
  assert.deepEqual(sourceProblems([{ id: "iso-27001", name: "ISO/IEC 27001", level: "cited", domains: ["iso.org"], update: "page", access: "paid", checked: "2026-11-19" }]), []);
  const github = { ...SOURCE, id: "node", url: "https://nodejs.org/", domains: ["nodejs.org", "api.github.com"], update: "github", feed: "https://api.github.com/repos/nodejs/node/releases" };
  assert.deepEqual(sourceProblems([github]), []);
  const cases: [unknown, RegExp][] = [
    [{}, /list/],
    [[SOURCE, SOURCE], /repeated id/],
    [[{ ...SOURCE, level: 4 }], /level/],
    [[{ ...SOURCE, access: "paid" }], /only cited/],
    [[{ ...SOURCE, url: undefined }], /url missing/],
    [[{ ...SOURCE, name: "See www.x.test" }], /name with URL/],
    [[{ ...SOURCE, nameEn: "See www.x.test" }], /nameEn with URL/],
    [[{ ...SOURCE, nameEn: "" }], /nameEn missing/],
    [[{ ...SOURCE, extra: 1 }], /unknown field/],
    [[{ ...SOURCE, update: "rss" }], /feed missing/],
    [[{ ...SOURCE, update: "rss", feed: "https://other.test/rss" }], /feed domain/],
    [[{ ...github, feed: "https://api.github.com/repos/nodejs/node/tags" }], /github feed/],
    [[{ ...SOURCE, feed: "https://owasp.org/rss" }], /feed without/],
    [[{ ...SOURCE, domains: ["https://owasp.org"] }], /domains/],
    [[{ ...SOURCE, checked: "yesterday" }], /checked/],
  ];
  for (const [data, expected] of cases) {
    const problems = sourceProblems(data);
    assert.ok(problems.some((p) => expected.test(p)), `${JSON.stringify(data).slice(0, 80)} → ${problems.join("; ")}`);
  }
});

test("isDate and isExpired", () => {
  assert.ok(isDate("2028-02-29"));
  assert.ok(!isDate("2027-02-29"));
  assert.ok(!isExpired({ review: "2027-05-19" }, "2027-05-19"));
  assert.ok(isExpired({ review: "2027-05-19" }, "2027-05-20"));
});

test("parseCard in English: English labels, the Italian ones are not valid", () => {
  const en = CARD.replace("Fonte:", "Source:").replace("Versione:", "Version:").replace("Verificata il:", "Verified on:")
    .replace("Da ricontrollare entro:", "Recheck by:").replace("Ruoli:", "Roles:").replace("## Nozione", "## Notion").replace("## Come si applica", "## How it applies");
  const card = parseCard(en, "01-owasp-top-10-2025.md", "p", [SOURCE], ROLES, "en");
  assert.equal(card.review, "2027-05-19");
  assert.equal(card.notion, "Sintesi.");
  assert.throws(() => parseCard(CARD, "01-x.md", "p", [SOURCE], ROLES, "en"), /Source · Version/);
});

test("nameEn (F32): English cards use the source's English name, Italian cards the name", () => {
  const source = { ...SOURCE, name: "OWASP, progetto", nameEn: "OWASP, project" };
  const en = CARD.replace("Fonte:", "Source:").replace("Versione:", "Version:").replace("Verificata il:", "Verified on:")
    .replace("Da ricontrollare entro:", "Recheck by:").replace("Ruoli:", "Roles:").replace("## Nozione", "## Notion").replace("## Come si applica", "## How it applies");
  assert.equal(parseCard(en, "01-x.md", "p", [source], ROLES, "en").source.name, "OWASP, project");
  assert.equal(parseCard(CARD, "01-x.md", "p", [source], ROLES).source.name, "OWASP, progetto");
  assert.equal(parseCard(en, "01-x.md", "p", [SOURCE], ROLES, "en").source.name, "OWASP Top 10", "without nameEn, name applies");
});
