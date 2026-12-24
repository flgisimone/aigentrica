import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  roles: ["AICA-03"],
};
const ROLES = "AICA";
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

test("the libraries of the five departments: valid cards, level 1 or 2 sources, existing roles with one of the owner", () => {
  const dir = findAgentsDir(import.meta.dirname); // not from the current folder (#73)
  const catalog = loadCatalog(dir);
  const all = DEPARTMENTS.flatMap((d) => loadSources(dir, d)); // a card may cite another department's source (F125-04)
  for (const department of catalog) {
    const info = DEPARTMENTS.find((d) => d.code === department.code)!;
    const sources = loadSources(dir, info);
    assert.ok(sources.length > 0, `${department.code}: sources.json`);
    assert.ok(department.library.length >= 3, `${department.code}: at least three cards`);
    const ids = new Set(catalog.flatMap((d) => d.agents.map((a) => a.id)));
    for (const card of department.library) {
      assert.equal(card.department, department.code, card.path);
      assert.ok(card.roles.every((r) => ids.has(r)), card.path);
      assert.ok(card.roles.some((r) => r.startsWith(`${department.code}-`)), card.path);
      assert.ok(all.some((s) => s.id === card.source.id && (s.level === 1 || s.level === 2)), card.path);
    }
  }
});

// Hosts where third parties publish, and URL shorteners (F123-04, AICA-09): never a source domain. A github.io page
// only as its exact host, never github.io itself; github.com links are limited to the source's repository (study-lib).
const FORBIDDEN = ["github.io", "githubusercontent.com", "gitlab.io", "medium.com", "substack.com", "dev.to", "hashnode.dev", "blogspot.com", "wordpress.com", "notion.site", "netlify.app", "vercel.app", "pages.dev", "youtube.com", "x.com", "twitter.com", "linkedin.com", "facebook.com", "reddit.com", "npmjs.com", "pypi.org", "bit.ly", "t.co", "tinyurl.com", "goo.gl", "ow.ly", "buff.ly", "lnkd.in", "is.gd"];

test("sources (F125-04): every agent of the 56 has a source of its own or linked, no forbidden domain", () => {
  const dir = findAgentsDir(import.meta.dirname);
  const sources = DEPARTMENTS.flatMap((d) => loadSources(dir, d));
  const followed = new Set(sources.flatMap((s) => s.roles));
  const agents = loadCatalog(dir).flatMap((d) => d.agents.map((a) => a.id));
  assert.equal(agents.length, 56);
  assert.deepEqual(agents.filter((a) => !followed.has(a)), [], "agents without a source");
  for (const source of sources) {
    for (const domain of source.domains) {
      assert.ok(!FORBIDDEN.includes(domain), `${source.id}: forbidden domain ${domain}`);
      if (domain.endsWith(".github.io")) assert.equal(domain.split(".").length, 3, `${source.id}: ${domain}`);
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
  assert.throws(parse(CARD.replace("AICA-04, AICA-05", "AISA-02, AIWDA-03")), /no role of AICA, the department that owns the card/);
  assert.throws(parse(CARD.replace("AICA-05", "AICA-5")), /role «AICA-5» not in the ACRONYM-NN form/);
  assert.throws(parse(CARD.replace("AICA-05", "AICA-04")), /repeated roles/);
  assert.throws(parse(CARD.replace("2027-05-19", "2026-11-01")), /must come after/);
  assert.throws(parse(CARD.replace("2027-05-19", "2027-02-30")), /YYYY-MM-DD/);
  assert.throws(parse(CARD.replace(" · Ruoli: AICA-04, AICA-05", "")), /metadata line/);
  assert.throws(parse(CARD.replace("## Come si applica", "## Use")), /sections/);
  assert.throws(parse(CARD.replace("Sintesi.", "See https://owasp.org")), /URL or link/);
});

test("parseCard (F125): roles of other departments are allowed next to one of the owner", () => {
  const card = parseCard(CARD.replace("AICA-05", "AISA-09"), "01-x.md", "p", [SOURCE], ROLES);
  assert.equal(card.department, "AICA");
  assert.deepEqual(card.roles, ["AICA-04", "AISA-09"]);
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
  assert.deepEqual(sourceProblems([{ id: "iso-27001", name: "ISO/IEC 27001", level: "cited", domains: ["iso.org"], update: "page", access: "paid", checked: "2026-11-19", roles: ["AICA-10"] }]), []);
  const github = { ...SOURCE, id: "node", url: "https://nodejs.org/", domains: ["nodejs.org", "api.github.com"], update: "github", feed: "https://api.github.com/repos/nodejs/node/releases" };
  assert.deepEqual(sourceProblems([github]), []);
  assert.deepEqual(sourceProblems([{ ...SOURCE, roles: ["AICA-03", "AISA-09"] }]), [], "roles of several departments (F125)");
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
    [[{ ...SOURCE, update: "api" }], /invalid update/],
    [[{ ...SOURCE, roles: undefined }], /non-empty list/],
    [[{ ...SOURCE, roles: [] }], /non-empty list/],
    [[{ ...SOURCE, roles: "AICA-03" }], /non-empty list/],
    [[{ ...SOURCE, roles: ["aica-03"] }], /ACRONYM-NN/],
    [[{ ...SOURCE, roles: ["AICA-03", "AICA-03"] }], /repeated roles/],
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

// F125: the checks that need the whole catalogue, on a copy of agents/.
function withCopy(change: (agents: string) => void, check: (agents: string) => void) {
  const copy = mkdtempSync(join(tmpdir(), "aigentrica-"));
  try {
    cpSync(findAgentsDir(import.meta.dirname), join(copy, "agents"), { recursive: true });
    change(join(copy, "agents"));
    check(join(copy, "agents"));
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}
const edit = (path: string, from: string, to: string) => {
  const text = readFileSync(path, "utf8");
  assert.ok(text.includes(from), `${path}: «${from}»`);
  writeFileSync(path, text.replace(from, to));
};
const AICA_CARD = (agents: string, lang = "it") => join(agents, "ai_cybersecurity_agency", lang, "library", "01-owasp-top-10-2025.md");

test("loadCatalog (F125): a card naming another department's agent is linked to that department", () => {
  const empty = loadCatalog(findAgentsDir(import.meta.dirname));
  assert.ok(empty.every((d) => Array.isArray(d.linked)));
  withCopy(
    (agents) => {
      edit(AICA_CARD(agents), "AICA-12", "AICA-12, AISA-09");
      edit(AICA_CARD(agents, "en"), "AICA-12", "AICA-12, AISA-09");
    },
    (agents) => {
      for (const lang of ["it", "en"] as const) {
        const catalog = loadCatalog(agents, lang);
        const aisa = catalog.find((d) => d.code === "AISA")!;
        assert.deepEqual(aisa.linked.map((c) => [c.id, c.department]), [["owasp-top-10-2025", "AICA"]], lang);
        assert.ok(!catalog.find((d) => d.code === "AICA")!.linked.some((c) => c.department === "AICA"), "never linked to its owner");
      }
    },
  );
});

test("loadCatalog (F125): roles that do not exist and card ids repeated across departments make loading fail", () => {
  withCopy(
    (agents) => edit(AICA_CARD(agents), "AICA-12", "AICA-12, AISA-99"),
    (agents) => assert.throws(() => loadCatalog(agents), /01-owasp-top-10-2025\.md: roles that do not exist: AISA-99/),
  );
  withCopy(
    (agents) => {
      const path = join(agents, "ai_cybersecurity_agency", "sources.json");
      const sources = JSON.parse(readFileSync(path, "utf8")) as Source[];
      sources.find((s) => s.id === "owasp-top10")!.roles = ["AICA-03", "AIWDA-11"];
      writeFileSync(path, JSON.stringify(sources));
    },
    (agents) => assert.throws(() => loadCatalog(agents), /sources\.json: source owasp-top10: roles that do not exist: AIWDA-11/),
  );
  withCopy(
    (agents) => {
      const library = join(agents, "ai_software_agency", "it", "library");
      const next = String(readdirSync(library).length + 1).padStart(2, "0"); // the next free number, whatever the cards of the day
      writeFileSync(join(library, `${next}-owasp-top-10-2025.md`), readFileSync(join(library, "01-mcp-2026-07-28.md"), "utf8"));
    },
    (agents) => assert.throws(() => loadCatalog(agents), /\d{2}-owasp-top-10-2025\.md: card id «owasp-top-10-2025» already used by agents\/ai_cybersecurity_agency/),
  );
  withCopy(
    (agents) => edit(join(agents, "ai_software_agency", "sources.json"), '"id": "semver",', '"id": "nist-csf",'),
    (agents) => assert.throws(() => loadCatalog(agents), /source id «nist-csf» already used by agents\/ai_cybersecurity_agency/),
  );
});
