import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { loadCatalog, subagentsDir } from "./catalog.ts";
import { setLang } from "./texts/index.ts";
import { agentList, agentSizes, agentText, cardText, directorOf, findAgent, introLine, libraryIndex, libraryRead, modelAdvice, promptName, selectSquad, VERSION } from "./prompt.ts";

const catalog = loadCatalog();

test("findAgent: id senza distinguere maiuscole, sconosciuto → undefined", () => {
  assert.equal(findAgent(catalog, "aisa-02")?.agent.star, "ALTAIR");
  assert.equal(findAgent(catalog, "aisa-99"), undefined);
  assert.equal(findAgent(catalog, ""), undefined);
});

test("agentText: frame, common rules and role file in order, texts from the catalogue", () => {
  for (const department of catalog) {
    for (const agent of department.agents) {
      const text = agentText({ department, agent });
      assert.ok(text.startsWith(`# ${agent.id} · ${agent.star} — ${agent.role}\n`), agent.id);
      const order = [
        "## Regole comuni del reparto",
        department.rules.intro,
        ...department.rules.sections.map((s) => `### ${s.heading}\n\n${s.body}`),
        `## Ruolo: ${agent.role}`,
        agent.intro,
        ...agent.sections.map((s) => `### ${s.heading}\n\n${s.body}`),
      ];
      let from = 0;
      for (const piece of order) {
        const at = text.indexOf(piece, from);
        assert.ok(at >= from, `${agent.id}: manca o fuori ordine «${piece.slice(0, 40)}»`);
        from = at + piece.length;
      }
      assert.ok(!text.includes("## Compito"), agent.id);
      const empty = text.indexOf("Se il progetto è vuoto o manca ciò che il tuo ruolo deve esaminare");
      assert.ok(empty > 0 && empty < text.indexOf("## Regole comuni del reparto"), agent.id);
      assert.match(text, /non inventare rilievi né scegliere lo stack da solo/);
      const language = text.indexOf("rispondi nella lingua in cui ti scrive l'utente");
      assert.ok(language > 0 && language < text.indexOf("## Regole comuni del reparto"), agent.id);
    }
  }
});

test("agentText: the agent introduces itself with code name, role and department, before the rules (F20-12)", () => {
  for (const department of catalog) {
    for (const agent of department.agents) {
      const text = agentText({ department, agent });
      const line = `«${agent.id} · ${agent.star} — ${agent.role}, reparto ${department.code} (${department.name})»`;
      const at = text.indexOf(`Presentati all'inizio con questa riga: ${line}`);
      assert.ok(at > 0 && at < text.indexOf("## Regole comuni del reparto"), agent.id);
      assert.match(text, /Ripetila quando passi a un altro agente o lasci il ruolo, e firma con il tuo nome in codice i rilievi e il riepilogo finale\./);
    }
  }
  assert.equal(introLine(findAgent(catalog, "AISA-02")!), "AISA-02 · ALTAIR — Senior Software Architect, reparto AISA (AI Software)");
});

test("agentText: no rating offer (F120: rate_agent removed)", () => {
  assert.ok(!agentText(findAgent(catalog, "AIWDA-08")!, undefined, { report: true }).includes("rate_agent"));
});

test("promptName: lowercase id and short department name, one per agent", () => {
  assert.equal(promptName(findAgent(catalog, "AISA-02")!), "aisa-02-software");
  assert.equal(promptName(findAgent(catalog, "AIBPD-01")!), "aibpd-01-business");
  assert.equal(promptName(findAgent(catalog, "AICA-03")!), "aica-03-cybersecurity");
  assert.equal(promptName(findAgent(catalog, "AIPCA-02")!), "aipca-02-privacy");
  assert.equal(promptName(findAgent(catalog, "AIWDA-04")!), "aiwda-04-design");
  const names = catalog.flatMap((department) => department.agents.map((agent) => promptName({ department, agent })));
  assert.equal(new Set(names).size, 56);
  for (const name of names) assert.match(name, /^[a-z]+-\d{2}-[a-z]+$/);
});

test("agentText: the task goes at the end, empty it is omitted", () => {
  const found = findAgent(catalog, "AISA-02")!;
  assert.ok(agentText(found, "  Rivedi i confini dei moduli.  ").endsWith("## Compito\n\nRivedi i confini dei moduli.\n"));
  assert.ok(!agentText(found, "   ").includes("## Compito"));
});

test("package and root README (it, en): every @aigentrica/mcp@x.y.z command has VERSION", () => {
  // The site compares its commands with the published README: 0.15.0 came out with those of 0.13.0 (F43).
  for (const file of ["README.md", "README.it.md", "../../README.md", "../../README.it.md"]) {
    const text = readFileSync(join(import.meta.dirname, "..", file), "utf8");
    const versions = [...text.matchAll(/@aigentrica\/mcp@(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
    assert.ok(versions.length > 0, file);
    assert.deepEqual([...new Set(versions)], [VERSION], file);
  }
});

test("VERSION and MCP registry name equal in package.json and server.json", () => {
  const read = (file: string) => JSON.parse(readFileSync(join(import.meta.dirname, "..", file), "utf8"));
  const pkg = read("package.json") as { name: string; version: string; mcpName: string };
  const server = read("server.json") as { name: string; version: string; packages: { identifier: string; version: string }[] };
  assert.equal(VERSION, pkg.version);
  assert.equal(server.name, pkg.mcpName);
  assert.equal(server.version, pkg.version);
  assert.deepEqual(
    server.packages.map((p) => [p.identifier, p.version]),
    [[pkg.name, pkg.version]],
  );
});

const ids = (squad: ReturnType<typeof selectSquad>) => squad.flatMap((d) => d.agents.map((a) => a.id));

test("selectSquad: without a list the whole catalogue", () => {
  assert.equal(ids(selectSquad(catalog)).length, 56);
});

test("selectSquad: agents and departments, case-insensitive, catalogue order, no duplicates", () => {
  const squad = selectSquad(catalog, " aiwda-08 , AISA,aisa-02,");
  assert.deepEqual(squad.map((d) => d.code), ["AISA", "AIWDA"]);
  assert.equal(squad[0]!.agents.length, 12);
  assert.deepEqual(squad[1]!.agents.map((a) => a.id), ["AIWDA-08"]);
  assert.equal(ids(squad).length, 13);
  assert.deepEqual(ids(selectSquad(catalog, "aica-03,aibpd-01")), ["AIBPD-01", "AICA-03"]);
});
test("selectSquad: the team's departments do not bring the director, who may be outside the team", () => {
  for (const squad of [selectSquad(catalog), selectSquad(catalog, "aica-03")]) {
    for (const department of squad) assert.ok(!("director" in department), department.code);
  }
});

test("selectSquad: unknown names or an empty list are errors that name them", () => {
  assert.throws(() => selectSquad(catalog, "aisa-02,aisa-99,xyz"), /sconosciuto in --agents: "aisa-99", "xyz"$/);
  assert.throws(() => selectSquad(catalog, "\u001b[31m"), /"\\u001b\[31m"/);
  assert.throws(() => selectSquad(catalog, ""), /--agents è vuoto/);
  assert.throws(() => selectSquad(catalog, " , "), /--agents è vuoto/);
});

// F33: the two changelogs are twins (since F59 CHANGELOG.md is English and CHANGELOG.it.md Italian), with the same versions and dates and the same types in the same order.
const KINDS = { "CHANGELOG.it.md": ["Nuovo", "Cambiato", "Corretto", "Incompatibile"], "CHANGELOG.md": ["Added", "Changed", "Fixed", "Breaking"] };
const changelogShape = (file: keyof typeof KINDS) => {
  const text = readFileSync(join(import.meta.dirname, "..", file), "utf8");
  return [...text.matchAll(/^(##|###) (.+)$|^- /gm)].map((m) => (m[1] === "###" ? KINDS[file].indexOf(m[2]!) : m[1] ? m[2]! : "-"));
};

test("CHANGELOG.md and CHANGELOG.it.md: the first entry is VERSION, every entry «## x.y.z — YYYY-MM-DD» with the allowed types, from 0.1.0", () => {
  for (const file of ["CHANGELOG.md", "CHANGELOG.it.md"] as const) {
    const shape = changelogShape(file);
    const versions = shape.filter((x): x is string => typeof x === "string" && x !== "-");
    for (const line of versions) assert.match(line, /^\d+\.\d+\.\d+ — \d{4}-\d{2}-\d{2}$/, `${file}: ${line}`);
    assert.equal(versions[0]!.split(" ")[0], VERSION, file);
    assert.equal(versions.at(-1)!.split(" ")[0], "0.1.0", file);
    assert.ok(!shape.includes(-1), `${file}: tipo sconosciuto`);
  }
  assert.deepEqual(changelogShape("CHANGELOG.it.md"), changelogShape("CHANGELOG.md"));
});

// F24-08: an agent's text enters the context at every use. Since F25 the threshold was 10 KB (the user's decision of
// 2026-11-19): the library index adds about 0.8 KB and about 60 bytes per card. Since 2026-12-09 it is 11 KB (#147, the
// user's decision): AIWDA-01 had reached 10 231 bytes, mostly the common rules and the directors' text, not its role file.
// Since F144 it is 11.5 KB (the user's decision of 2026-12-24): the directors have the recommended model line too.
// Whoever exceeds it changes it with a decision.
test("agentText: no agent exceeds 11.5 KB, with the report request and the library", () => {
  const big = selectSquad(catalog).flatMap((department) =>
    department.agents.map((agent) => ({ id: agent.id, bytes: Buffer.byteLength(agentText({ department, agent }, undefined, { report: true })) })),
  );
  assert.equal(big.length, 56);
  assert.deepEqual(big.filter((a) => a.bytes > 11_776), []);
});

// F24-06: the recommended model comes from the catalogue, only for measured roles; the subagents of .claude/agents/
// (also copied by init) have the same model as the catalogue for their role file.
test("modelAdvice: recommended model and effort only for measured roles, in the agent text", () => {
  const qa = findAgent(catalog, "aisa-08")!;
  assert.deepEqual([qa.agent.model, qa.agent.effort], ["haiku", "medium"]);
  assert.match(agentText(qa), /Modello consigliato: Haiku, effort medium, misurato sui casi di prova di AIgentrica\. Se il progetto ha i subagent di AIgentrica \(init --subagents\)/);
  assert.match(agentList(catalog, "AISA"), /AISA-01 · SIRIUS: .* Modello consigliato: Fable, effort high, /);
  const { effort: _, ...unmeasured } = { ...qa.agent, model: "inherit" as const };
  assert.equal(modelAdvice(unmeasured), undefined);
  assert.doesNotMatch(agentText({ ...qa, agent: unmeasured }), /Modello consigliato/);
  // F144 (2026-12-24-f144.md): the user's choice on the 598 runs, with the signature and AIWDA's JSON required.
  assert.deepEqual(catalog.flatMap((d) => d.agents.map((a) => `${a.id}:${a.model} ${a.effort}`)), [
    "AIBPD-01:opus medium", "AIBPD-02:sonnet medium", "AIBPD-03:haiku medium", "AIBPD-04:haiku medium",
    "AIBPD-05:haiku medium", "AIBPD-06:haiku medium", "AIBPD-07:haiku medium", "AIBPD-08:haiku medium",
    "AIBPD-09:sonnet medium", "AIBPD-10:haiku medium", "AIBPD-11:sonnet medium", "AIBPD-12:sonnet medium",
    "AICA-01:sonnet medium", "AICA-02:haiku medium", "AICA-03:haiku medium", "AICA-04:haiku medium",
    "AICA-05:haiku medium", "AICA-06:haiku medium", "AICA-07:haiku medium", "AICA-08:sonnet medium",
    "AICA-09:haiku medium", "AICA-10:haiku medium", "AICA-11:sonnet medium", "AICA-12:haiku medium",
    "AIPCA-01:sonnet medium", "AIPCA-02:sonnet medium", "AIPCA-03:haiku medium", "AIPCA-04:sonnet medium",
    "AIPCA-05:sonnet medium", "AIPCA-06:haiku medium", "AIPCA-07:sonnet medium", "AIPCA-08:haiku medium",
    "AIPCA-09:sonnet medium", "AIPCA-10:sonnet medium",
    "AISA-01:fable high", "AISA-02:sonnet medium", "AISA-03:sonnet medium", "AISA-04:sonnet medium",
    "AISA-05:opus low", "AISA-06:sonnet medium", "AISA-07:sonnet medium", "AISA-08:haiku medium",
    "AISA-09:sonnet medium", "AISA-10:sonnet medium", "AISA-11:sonnet medium", "AISA-12:haiku medium",
    "AIWDA-01:fable high", "AIWDA-02:fable high", "AIWDA-03:sonnet medium", "AIWDA-04:sonnet medium",
    "AIWDA-05:fable high", "AIWDA-06:sonnet medium", "AIWDA-07:sonnet medium", "AIWDA-08:sonnet medium",
    "AIWDA-09:sonnet medium", "AIWDA-10:sonnet medium",
  ]);
});

test("report: with the panel the text asks for the report tool, at the end", () => {
  const qa = findAgent(catalog, "aisa-08")!;
  assert.doesNotMatch(agentText(qa), /tool report/);
  const text = agentText(qa, "Prova", { report: true });
  assert.match(text, /## Resoconto\n\n.*tool report \(id AISA-08\)[^\n]*\n$/);
});

test("hierarchy (F34-04): the director coordinates, the specialist reports to the director or, outside the team, to the user", () => {
  assert.match(agentText(findAgent(catalog, "aisa-01")!), /Sei il direttore del reparto: .*department AISA/);
  assert.match(agentText(findAgent(catalog, "aiwda-08")!), /Riporti a AIWDA-01 · [A-Z]+, il direttore del reparto: .*agent \(id AIWDA-01\)/);
  const alone = findAgent(selectSquad(loadCatalog(), "aiwda-08"), "aiwda-08")!;
  assert.match(agentText(alone), /Il direttore del reparto non è nella squadra/);
  assert.equal(directorOf(alone.department), undefined);
});

test("subagents: model: and effort: equal to the catalogue's for the role file", () => {
  const root = join(import.meta.dirname, "..", "..", "..");
  // This repository's subagents and those init copies, per language (F59).
  for (const dir of [join(root, ".claude", "agents"), subagentsDir("it"), subagentsDir("en")]) {
    const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".md"));
    assert.equal(files.length, 56, dir);
    for (const file of files) {
      const text = readFileSync(join(dir, file), "utf8");
      const source = /`agents\/([^`]+)\/(?:it|en)\/(\d\d-[^`]+\.md)`/.exec(text)?.slice(1).join("/it/");
      const agent = catalog.flatMap((d) => d.agents).find((a) => a.source === `agents/${source}`);
      assert.ok(agent, `${dir}/${file}: role file not found`);
      assert.equal(/^model: (\w+)$/m.exec(text)?.[1], agent.model, file);
      assert.equal(/^effort: (\w+)$/m.exec(text)?.[1], agent.effort, file);
    }
  }
});

test("libraryIndex (F125): only the role's cards, then «N other cards», expiry marked, before the task", () => {
  const found = findAgent(catalog, "AISA-08")!;
  const [heading, intro, list] = libraryIndex(found, "2026-11-19");
  assert.equal(heading, "## Biblioteca del reparto");
  assert.match(intro!, /tool library \(id AISA-08/);
  const others = found.department.library.filter((c) => !c.roles.includes("AISA-08")).length;
  assert.ok(others > 0);
  const card = found.department.library.find((c) => c.id === "typescript-7")!; // a study session changes title, version and date
  assert.deepEqual(list!.split("\n"), [
    `- typescript-7: ${card.title} (${card.version}, ${card.verified})`,
    `- ${others} altre schede: le elenca il tool library (id AISA-08) senza cards.`,
  ]);
  const later = libraryIndex(found, "2030-01-01")[2]!;
  assert.ok(later.includes(`, ${card.verified}, da ricontrollare)\n`));
  const text = agentText(found, "Rivedi i test.", { date: "2026-11-19" });
  assert.ok(text.indexOf("## Biblioteca del reparto") > text.indexOf("## Ruolo:"));
  assert.ok(text.indexOf("## Biblioteca del reparto") < text.indexOf("## Compito"));
  const empty = { ...found, department: { ...found.department, library: [] } };
  assert.deepEqual(libraryIndex(empty, "2026-11-19"), []);
});

test("libraryIndex and libraryRead (F125): a linked card of another department, with its owner in brackets", () => {
  const found = findAgent(catalog, "AISA-08")!;
  const aica = catalog.find((d) => d.code === "AICA")!.library[0]!;
  const linked = { ...found, department: { ...found.department, linked: [{ ...aica, roles: [...aica.roles, "AISA-08"] }] } };
  const list = libraryIndex(linked, "2026-11-19")[2]!;
  assert.match(list, new RegExp(`^- ${aica.id} \\(AICA\\): `, "m"));
  assert.ok(list.indexOf("typescript-7") < list.indexOf(aica.id), "the department's cards first");
  const read = libraryRead(linked, [aica.id], "2026-11-19");
  assert.ok("text" in read && read.text.startsWith(`# ${aica.title}`));
  // Without cards: every card the agent can read, the role's marked.
  const all = libraryRead(linked, undefined, "2026-11-19");
  assert.ok("text" in all);
  assert.match(all.text, /^- typescript-7 \*: /m);
  assert.match(all.text, /^- mcp-2026-07-28: /m);
  assert.match(all.text, new RegExp(`^- ${aica.id} \\(AICA\\) \\*: `, "m"));
  assert.equal(all.text.split("\n").filter((l) => l.startsWith("- ")).length, found.department.library.length + 1);
  // Without linked cards, a card of another department is unknown.
  const unknown = libraryRead(found, [aica.id], "2026-11-19");
  assert.ok("error" in unknown && unknown.error.includes(aica.id));
});

test("cardText: source with level and dates, no URL, notice if expired", () => {
  for (const department of catalog) {
    for (const card of department.library) {
      const text = cardText(card, card.verified);
      assert.ok(text.startsWith(`# ${card.title}\n\nFonte: ${card.source.name} (livello ${card.source.level}), versione ${card.version}.`), card.path);
      assert.ok(!/https?:|www\./.test(text), card.path);
      assert.ok(!text.includes("Scaduta"), card.path);
    }
  }
  const card = catalog[0]!.library[0]!;
  assert.match(cardText(card, "2099-01-01"), /Scaduta: verificala sulla fonte/);
});

// F40-07: the --sizes components come from agentParts; their sum is the whole text, for every agent and language.
test("agentSizes: the sum of the components is the text length, in Italian and in English", () => {
  const variants = [
    [undefined, {}],
    ["Compito «è»", { report: true }],
    [undefined, { report: true }],
    ["Compito", { report: true, known: true }],
  ] as const;
  try {
    for (const lang of ["it", "en"] as const) {
      setLang(lang);
      for (const department of selectSquad(loadCatalog(lang))) {
        for (const agent of department.agents) {
          for (const [task, options] of variants) {
            const sizes = agentSizes({ department, agent }, task, { ...options, date: "2026-11-25" });
            const text = agentText({ department, agent }, task, { ...options, date: "2026-11-25" });
            assert.equal(Object.values(sizes).reduce((a, b) => a + b, 0), Buffer.byteLength(text), `${lang} ${agent.id}`);
            assert.equal(sizes.task > 0, task !== undefined, `${lang} ${agent.id}`);
            assert.ok(sizes.rules > 0 && sizes.role > 0 && sizes.frame > 0, `${lang} ${agent.id}`);
          }
        }
      }
    }
  } finally {
    setLang("it");
  }
});

// F41-01, 04 and 06: with the rules already sent, a reference in their place and in place of the index; the rest does not change.
test("known: regole e indice come riferimento, cornice, ruolo, compito e chiusura identici, nelle due lingue", () => {
  try {
    for (const lang of ["it", "en"] as const) {
      setLang(lang);
      for (const department of selectSquad(loadCatalog(lang))) {
        for (const agent of department.agents) {
          const found = { department, agent };
          const options = { report: true, date: "2026-11-25" };
          const full = agentText(found, "Compito", options);
          const known = agentText(found, "Compito", { ...options, known: true });
          const [fullSizes, knownSizes] = [agentSizes(found, "Compito", options), agentSizes(found, "Compito", { ...options, known: true })];
          for (const c of ["frame", "role", "task", "closing"] as const) assert.equal(knownSizes[c], fullSizes[c], `${lang} ${agent.id} ${c}`);
          assert.ok(knownSizes.rules < fullSizes.rules / 5, `${lang} ${agent.id}`);
          assert.ok(knownSizes.library <= fullSizes.library, `${lang} ${agent.id}`);
          // The full rules are gone; the role file, with its limits and security rules, is still there.
          for (const section of department.rules.sections) assert.ok(!known.includes(section.body), `${lang} ${agent.id} ${section.heading}`);
          for (const section of agent.sections) assert.ok(known.includes(`### ${section.heading}\n\n${section.body}`), `${lang} ${agent.id} ${section.heading}`);
          assert.ok(known.includes(`${agent.id}`) && /full_rules true/.test(known), `${lang} ${agent.id}`);
          assert.ok(known.includes(department.code), `${lang} ${agent.id}`);
          // The role's cards stay named.
          for (const card of department.library.filter((c) => c.roles.includes(agent.id))) assert.ok(known.includes(card.id), `${lang} ${agent.id} ${card.id}`);
          assert.equal(agentText(found, "Compito", { ...options, known: false }), full);
        }
      }
    }
  } finally {
    setLang("it");
  }
});

// F40 finding (P2), the user's decision of 2026-11-25: beyond 12 KB with the whole catalogue the selection with
// metadata and search is reopened (the plan's «Consolidated roadmap» decision). Whoever exceeds it opens that phase.
test("list_agents: the whole catalogue within 12 KB, in both languages", () => {
  try {
    for (const lang of ["it", "en"] as const) {
      setLang(lang);
      assert.ok(Buffer.byteLength(agentList(selectSquad(loadCatalog(lang)))) <= 12_288, lang);
    }
  } finally {
    setLang("it");
  }
});

// F75, the user's decision of 2026-12-04: up to 3 KB of index the index costs less than searching the library. Beyond
// it, the plan's «Biblioteca centrale (F75)» decision reopens search, local in the library tool. Since F125 the index
// is per role (the role's cards and the linked ones): the limit holds for every role.
test("libraryIndex: each role's index within 3 KB, in both languages", () => {
  try {
    for (const lang of ["it", "en"] as const) {
      setLang(lang);
      for (const department of loadCatalog(lang)) {
        // Every role; a late date marks every card as expired.
        const bytes = Math.max(...department.agents.map((agent) => Buffer.byteLength(libraryIndex({ department, agent }, "2100-01-01").join("\n\n"))));
        assert.ok(bytes <= 3_072, `${department.code} (${lang}): largest role index of ${bytes} B over 3 KB; see the «Biblioteca centrale (F75)» decision in plan/README.md`);
      }
    }
  } finally {
    setLang("it");
  }
});
