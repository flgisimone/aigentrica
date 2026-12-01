import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DEPARTMENTS, findAgentsDir, loadCatalog, twinProblems } from "./index.ts";
import { parseRole } from "./markdown.ts";

// From this file, not from the current folder: a run from packages/mcp would find the copy left by prepack (#73).
const repoAgents = findAgentsDir(import.meta.dirname);
const catalog = loadCatalog(repoAgents);
const agents = catalog.flatMap((d) => d.agents);

test("five departments and 56 agents", () => {
  assert.deepEqual(catalog.map((d) => d.code), ["AIBPD", "AICA", "AIPCA", "AISA", "AIWDA"]);
  assert.deepEqual(catalog.map((d) => d.agents.length), [12, 12, 10, 12, 10]);
  assert.equal(agents.length, 56);
});

test("unique code names, ids in the ACRONYM-NN form", () => {
  assert.equal(new Set(agents.map((a) => a.star)).size, agents.length);
  assert.equal(new Set(agents.map((a) => a.id)).size, agents.length);
  for (const a of agents) assert.match(a.id, /^(AIBPD|AICA|AIPCA|AISA|AIWDA)-\d{2}$/);
});

test("every agent has a role and at least one section", () => {
  for (const a of agents) {
    assert.ok(a.role.length > 0, a.source);
    assert.ok(a.sections.length > 0, a.source);
  }
});

test("the director is file 01", () => {
  for (const d of catalog) assert.equal(d.director.number, 1, d.code);
  assert.equal(catalog.find((d) => d.code === "AISA")?.agents[1]?.star, "ALTAIR");
  assert.equal(catalog.find((d) => d.code === "AIBPD")?.director.star, "ALDERAMIN");
});

test("every department has mission, workflow, collaboration and common rules from its files", () => {
  for (const d of catalog) {
    assert.equal(d.slug, d.code.toLowerCase());
    assert.ok(d.mission.length > 0 && !d.mission.startsWith("#"), d.code);
    assert.match(d.workflow, /^1\. /, d.code);
    assert.match(d.collaboration, /^- /, d.code);
    assert.ok(d.rules.sections.length > 0, d.code);
  }
});

test("a README without workflow makes loading fail", () => {
  const copy = mkdtempSync(join(tmpdir(), "aigentrica-"));
  try {
    cpSync(repoAgents, join(copy, "agents"), { recursive: true });
    const readme = join(copy, "agents", DEPARTMENTS[4]!.folder, "it", "README.md");
    writeFileSync(readme, readFileSync(readme, "utf8").replace("## Flusso di lavoro", "## Workflow"));
    assert.throws(() => loadCatalog(join(copy, "agents")), /AIWDA: README.md without «## Flusso di lavoro»/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

test("a role file without a code name makes loading fail", () => {
  const copy = mkdtempSync(join(tmpdir(), "aigentrica-"));
  try {
    cpSync(repoAgents, join(copy, "agents"), { recursive: true });
    const folder = join(copy, "agents", DEPARTMENTS[3]!.folder, "it");
    writeFileSync(join(folder, "13-new-role.md"), "# New role\n\n## Mission\nTest.\n");
    assert.throws(() => loadCatalog(join(copy, "agents")), /13 role files in agents\/ai_software_agency\/it\/ but 12 code names/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

test("parseRole splits title, introduction and sections", () => {
  const role = parseRole("# Title\n\nAct as a test.\n\n## Mission\nOne.\n\n## Limits\n- two\n");
  assert.equal(role.title, "Title");
  assert.equal(role.intro, "Act as a test.");
  assert.deepEqual(role.sections, [
    { heading: "Mission", body: "One." },
    { heading: "Limits", body: "- two" },
  ]);
  assert.throws(() => parseRole("no title"), /without a «# …» title/);
});

test("the English catalogue has the same departments, agents, code names and cards as the Italian one", () => {
  const en = loadCatalog(repoAgents, "en");
  assert.deepEqual(en.map((d) => d.agents.map((a) => [a.id, a.star, a.slug])), catalog.map((d) => d.agents.map((a) => [a.id, a.star, a.slug])));
  assert.deepEqual(twinProblems(catalog, en), []);
  for (const d of en) {
    assert.equal(d.summary, DEPARTMENTS.find((i) => i.code === d.code)!.summary.en);
    assert.match(d.workflow, /^1\. /, d.code);
    assert.match(d.collaboration, /^- /, d.code);
    for (const a of d.agents) assert.match(a.source, new RegExp(`^agents/${DEPARTMENTS.find((i) => i.code === d.code)!.folder}/en/`));
  }
});

test("the English catalogue stops if a twin is missing or the sections do not match", () => {
  const copy = mkdtempSync(join(tmpdir(), "aigentrica-"));
  try {
    cpSync(repoAgents, join(copy, "agents"), { recursive: true });
    const en = join(copy, "agents", DEPARTMENTS[3]!.folder, "en");
    const role = join(en, "02-senior-software-architect.md");
    writeFileSync(role, `${readFileSync(role, "utf8")}\n## Extra\nOne more.\n`);
    assert.throws(() => loadCatalog(join(copy, "agents"), "en"), /en\/02-senior-software-architect\.md: different number of sections/);
    rmSync(role);
    assert.throws(() => loadCatalog(join(copy, "agents"), "en"), /AISA: 11 role files in agents\/ai_software_agency\/en\//);
    rmSync(en, { recursive: true });
    assert.throws(() => loadCatalog(join(copy, "agents"), "en"), /AISA: folder agents\/ai_software_agency\/en\/ missing/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

test("parseRole: a «## » inside a code block stays in the section body (F53)", () => {
  const { sections } = parseRole("# T\n\n## Test\n```markdown\n## Backlog\n```\n\n## Terms\n- x");
  assert.deepEqual(sections.map((s) => s.heading), ["Test", "Terms"]);
  assert.equal(sections[0]!.body, "```markdown\n## Backlog\n```");
});
