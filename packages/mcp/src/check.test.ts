import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { checkProject, checkState, checkText, formatIssue, missingHandoff, stopDecision, type Issue } from "./check.ts";
import { authorise, beginReview, decideReview, recordNotice, saveBrief, savePlanned, storeRevision } from "./design.ts";
import { hasEvidence, readAllPhases, readState, type Task } from "./project.ts";
import { uncheckedRealpath } from "../test-support.ts";

const dirs: string[] = [];
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** A project in a new folder with the given files (path → text). */
function project(files: Record<string, string>): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-check-")));
  dirs.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const README = (rows: string) => `# Piano\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n${rows}\n`;
const CHECKS = "## Verifiche\n\n- `npm run verify`: 10/10.\n";
const PHASE = (backlog: string, done = "", checks = CHECKS) =>
  `# F1 — Uno\n\n**Obiettivo**: fare.\n\n## Backlog\n\n| # | Attività | Priorità |\n|---|---|---|\n${backlog}\n\n## Fatto\n\n${done}\n\n${checks}`;
const json = (value: unknown) => JSON.stringify(value, null, 2);
const where = (issues: Issue[]) => issues.map(formatIssue);

test("a valid plan and audit pass, in Italian, in English and in the design format", () => {
  const root = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | completata |\n| F2 | — | Senza file | da fare |"),
    "plan/01-uno.md": PHASE("| F1-01 | A | P0 |\n| F1-02 | B `it\\|en` | P2 (per F6) |", "- **F1-01** fatto."),
    "audit/2026-01-01/sec.json": json({ agente: "AICA-02", rilievi: [{ id: "S-1", titolo: "Uno", priorita: "P1", stato: "Risolto in F1", evidenza: "file.ts:3" }] }),
    "audit/2026-01-01/en.json": json({ agent: "AICA-03", findings: [{ id: "E-1", title: "One", priority: "P2", status: null }] }),
    "audit/2026-01-01/design.json": json({ agent: "AIWDA-02", observations: [{ id: "D-1", title: "Uno", priority: "P3", status: "Nuova", evidence: { url: "/" } }] }),
  });
  assert.deepEqual(checkProject(root), []);
  assert.match(checkText([]), /nessun problema/);
});

test("without plan/ or audit/ there is nothing to report", () => {
  assert.deepEqual(checkProject(project({})), []);
});

// chmod does not remove read access on Windows or for root: there the permission model test covers the case.
const noChmod = process.platform === "win32" || process.getuid?.() === 0;

test("a file that exists but cannot be read is an error, not a missing plan", { skip: noChmod }, () => {
  const root = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | da fare |"),
    "plan/01-uno.md": PHASE("| F1-01 | A | P1 |"),
    "audit/2026-01-01/sec.json": json({ agent: "AICA-02", findings: [] }),
  });
  const unreadable = ["plan/01-uno.md", "audit/2026-01-01/sec.json"].map((file) => join(root, file));
  unreadable.forEach((file) => chmodSync(file, 0o000));
  try {
    assert.deepEqual(where(checkProject(root)), ["plan/01-uno.md: non si può leggere: EACCES.", "audit/2026-01-01/sec.json: non si può leggere: EACCES."]);
    chmodSync(join(root, "plan", "README.md"), 0o000);
    assert.deepEqual(where(checkProject(root)).slice(0, 1), ["plan/README.md: non si può leggere: EACCES."]);
  } finally {
    [...unreadable, join(root, "plan", "README.md")].forEach((file) => chmodSync(file, 0o644));
  }
});

test("malformed plan: every error with file, line and cause", () => {
  const root = project({
    "plan/README.md": README(
      ["| F1 | [01-uno.md](01-uno.md) | Uno | in corso |", "| F1 | [02-due.md](02-due.md) | Doppio | |", "|  | x | y | z |", "| F3 | [../fuori.md](../fuori.md) | Fuori | da fare |", "| F4 | [04-manca.md](04-manca.md) | Manca | da fare |"].join("\n"),
    ),
    "plan/01-uno.md": "# F1\n\n## Backlog\n\n| # | Attività | Priorità |\n|---|---|---|\n| F1-01 | A | alta |\n| F1-01 | B | P1 |\n|  | C | P1 |\n",
    "plan/02-due.md": "**Obiettivo**: senza titolo né backlog.\n",
  });
  assert.deepEqual(where(checkProject(root)), [
    "plan/01-uno.md: manca la riga «**Obiettivo**: …».",
    "plan/01-uno.md:7: l'attività F1-01 non ha una priorità P0–P3.",
    "plan/01-uno.md:8: l'id F1-01 compare già alla riga 7.",
    "plan/01-uno.md:9: riga del backlog senza id dell'attività.",
    "plan/README.md:8: l'id F1 compare già alla riga 7.",
    "plan/README.md:8: la fase F1 non ha lo stato.",
    "plan/02-due.md: manca il titolo «# …».",
    "plan/02-due.md: manca la sezione «## Backlog» con la tabella (# | Attività | Priorità).",
    "plan/README.md:9: riga della tabella «Fasi» senza id della fase.",
    "plan/README.md:10: il file della fase F3 (../fuori.md) deve essere un nome di file .md dentro plan/.",
    "plan/README.md:11: non trovo plan/04-manca.md, il file della fase F4.",
  ]);
  assert.deepEqual(where(checkProject(project({ "plan/README.md": "# Piano\n" }))), ["plan/README.md: manca la tabella «## Fasi» (Fase | File | Contenuto | Stato)."]);
});

test("issue (F74): «#12» or a GitHub issue address; any other value is an error with its line", () => {
  const phase = (issue: string) => PHASE("| F1-01 | A | P1 |").replace("**Obiettivo**: fare.\n", `**Obiettivo**: fare.\n**Issue**: ${issue}\n`);
  const readme = README("| F1 | [01-uno.md](01-uno.md) | Uno | da fare |");
  for (const issue of ["#12", "https://github.com/owner/repo.name/issues/7 "]) {
    assert.deepEqual(checkProject(project({ "plan/README.md": readme, "plan/01-uno.md": phase(issue) })), [], issue);
  }
  for (const issue of ["12", "", "https://gitlab.com/o/r/issues/1", "https://github.com/o/r/pull/1", "#12 e #13"]) {
    assert.deepEqual(where(checkProject(project({ "plan/README.md": readme, "plan/01-uno.md": phase(issue) }))), [
      "plan/01-uno.md:4: la riga «**Issue**: …» vuole «#12» o l'indirizzo completo di un'issue di GitHub (https://github.com/proprietario/repository/issues/12).",
    ], issue);
  }
});

test("backlog without a Priority column (old phases): the priority is not checked", () => {
  const root = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | completata |"),
    "plan/01-uno.md": "# F1\n\n**Obiettivo**: x.\n\n## Backlog\n\n| ID | Attività | Repository |\n|---|---|---|\n| F1-01 | A | sito |\n\n## Verifica\n\n`npm test` verde.\n",
  });
  assert.deepEqual(checkProject(root), []);
});

test("state and department columns (F80-01): allowed values, agents of the catalogue, «Stato» against «Fatto»", () => {
  const backlog = [
    "| # | Attività | Priorità | Stato | Reparto |",
    "|---|---|---|---|---|",
    "| F1-01 | A | P1 | fatta | AISA, AIWDA-03 |",
    "| F1-02 | B | P2 | In corso | — |",
    "| F1-07 | G | P2 | annullato | AICA |",
    "| F1-03 | C | P2 | done | |",
    "| F1-04 | D | P2 | quasi | AISA-99, Software |",
    "| F1-05 | E | P3 | da fare | |",
  ].join("\n");
  const root = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | in corso |"),
    "plan/01-uno.md": `# F1 — Uno\n\n**Obiettivo**: fare.\n\n## Backlog\n\n${backlog}\n\n## Fatto\n\n- **F1-01** fatta in \`a1b2c3d\`.\n- **F1-05** fatta.\n`,
  });
  const issues = checkProject(root);
  assert.deepEqual(
    issues.map((i) => [i.kind, i.line, i.message]),
    [
      ["contradiction", 12, "l'attività F1-03 ha lo stato «done», ma non è in «Fatto»."],
      ["error", 13, "attività F1-04: «quasi» non è uno stato (da fare, in corso, bloccata, in revisione, fatta, annullata)."],
      ["error", 13, "attività F1-04: «AISA-99» non è una sigla di reparto né un id di agente del catalogo (AISA, AISA-02)."],
      ["error", 13, "attività F1-04: «Software» non è una sigla di reparto né un id di agente del catalogo (AISA, AISA-02)."],
      ["contradiction", 14, "l'attività F1-05 è in «Fatto», ma il suo stato è «da fare»."],
    ],
  );
  // A completed phase whose «Fatto» is prose, without ids, is not compared with the column (F26 of this repository's plan).
  const prose = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | completata |"),
    "plan/01-uno.md": `# F1 — Uno\n\n**Obiettivo**: fare.\n\n## Backlog\n\n| ID | Attività | Priorità | Stato |\n|---|---|---|---|\n| F1-01 | A | P1 | fatto |\n\n## Fatto\n\n- **Sito**: pagine nuove.\n\n${CHECKS}`,
  });
  assert.deepEqual(checkProject(prose), []);
});

test("«Dipende da» (F96-01): ids of any phase; unknown id, self-dependency and cycle are errors with their line", () => {
  const phase = (id: string, header: string, rows: string[]) =>
    `# ${id} — Fase\n\n**Obiettivo**: fare.\n\n## Backlog\n\n| # | Attività | Priorità | ${header} |\n|---|---|---|---|\n${rows.join("\n")}\n`;
  const root = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | in corso |\n| F2 | [02-due.md](02-due.md) | Due | da fare |"),
    "plan/01-uno.md": phase("F1", "Dipende da", [
      "| F1-01 | A | P1 | — |",
      "| F1-02 | B | P1 | F1-01, F2-01 |",
      "| F1-03 | C | P2 | F1-03 |",
      "| F1-04 | D | P2 | F9-01, F1 |",
      "| F1-05 | E | P2 | F1-06 |",
      "| F1-06 | F | P2 | F1-07 |",
      "| F1-07 | G | P2 | F1-05 |",
    ]),
    // English header in the second phase; its tasks are ids other phases may depend on.
    "plan/02-due.md": phase("F2", "Depends on", ["| F2-01 | H | P1 | |", "| F2-02 | I | P1 | F2-02 |"]),
  });
  assert.deepEqual(where(checkProject(root)), [
    "plan/01-uno.md:11: l'attività F1-03 dipende da sé stessa.",
    "plan/01-uno.md:12: l'attività F1-04 dipende da «F9-01», che non è un'attività del piano.",
    "plan/01-uno.md:12: l'attività F1-04 dipende da «F1», che non è un'attività del piano.",
    "plan/02-due.md:10: l'attività F2-02 dipende da sé stessa.",
    "plan/01-uno.md:15: ciclo di dipendenze: F1-05 → F1-06 → F1-07 → F1-05.",
  ]);
  // Without the column a backlog is checked as before, and the ids of every phase still count; a dependency shared by
  // two paths (a diamond) is not a cycle.
  const plain = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | in corso |\n| F2 | [02-due.md](02-due.md) | Due | da fare |"),
    "plan/01-uno.md": PHASE("| F1-01 | A | P1 |"),
    "plan/02-due.md": phase("F2", "Dipende da", ["| F2-01 | B | P1 | F1-01 |", "| F2-02 | C | P1 | F1-01 |", "| F2-03 | D | P1 | F2-01, F2-02 |"]),
  });
  assert.deepEqual(checkProject(plain), []);
});

test("ready and blocked (F96-02): a task begun before its dependencies is a contradiction, a cancelled dependency a warning", () => {
  const backlog = [
    "| # | Attività | Priorità | Stato | Dipende da |",
    "|---|---|---|---|---|",
    "| F1-01 | A | P1 | fatta | — |",
    "| F1-02 | B | P1 | annullata | |",
    "| F1-03 | C | P1 | da fare | |",
    "| F1-04 | D | P1 | in corso | F1-01, F1-03 |",
    "| F1-05 | E | P1 | da fare | F1-02, F1-03 |",
    "| F1-06 | F | P1 | annullata | F1-03 |",
    "| F1-07 | G | P1 | in revisione | F1-01 |",
    "| F1-08 | H | P1 | fatta | F2-01, F1-02 |",
  ].join("\n");
  const root = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | in corso |\n| F2 | [02-due.md](02-due.md) | Due | da fare |"),
    "plan/01-uno.md": `# F1 — Uno\n\n**Obiettivo**: fare.\n\n## Backlog\n\n${backlog}\n\n## Fatto\n\n- F1-01: \`a1b2c3d\`.\n- F1-08: \`b2c3d4e\`.\n`,
    // Without the «Stato» column the state comes from «Fatto», as the panel reads it: F2-01 is not done.
    "plan/02-due.md": PHASE("| F2-01 | I | P1 |"),
  });
  assert.deepEqual(
    checkProject(root).map((i) => [i.kind, i.line, i.message]),
    [
      ["contradiction", 12, "l'attività F1-04 è avviata, ma dipende da attività non fatte: F1-03."],
      ["warning", 13, "l'attività F1-05 dipende da attività annullate: F1-02. Resta bloccata finché la dipendenza non cambia."],
      ["contradiction", 16, "l'attività F1-08 è avviata, ma dipende da attività non fatte: F2-01, F1-02."],
    ],
  );
});

test("evidence (F96-03): «Fatto» entries in both forms; a task done in an open phase needs evidence, a completed phase is unchanged", () => {
  const backlog = [
    "| # | Task | Priority | Status |",
    "|---|---|---|---|",
    "| F1-01 | A | P1 | done |",
    "| F1-02 | B | P1 | done |",
    "| F1-03 | C | P1 | done |",
    "| F1-04 | D | P1 | done |",
    "| F1-05 | E | P1 | done |",
    "| F1-06 | F | P1 | to do |",
  ].join("\n");
  const done = [
    "- **F1-01** commit `0123abc`.",
    "- F1-02: `npm run verify`: 12/12.",
    "- F1-03: screenshot in audit/2026-12-08-ui/evidence/home.png.",
    "- F1-04: done, see",
    "  the commit `fedcba9876` on the next line.",
    "- F1-05: written, nothing else.",
    "- F1-06: `npm test` 3/3, but the status says to do.",
  ].join("\n");
  const file = (entries: string) => `# F1 — One\n\n**Goal**: do.\n\n## Backlog\n\n${backlog}\n\n## Done\n\n${entries}\n\n${CHECKS}`;
  const open = project({ "plan/README.md": README("| F1 | [01-one.md](01-one.md) | One | in progress |"), "plan/01-one.md": file(done) });
  assert.deepEqual(
    checkProject(open).map((i) => [i.kind, i.line, i.message]),
    [
      ["contradiction", 13, "l'attività F1-05 è fatta, ma la sua voce in «Fatto» non ha un'evidenza: un commit (`a1b2c3d`), un comando fra backtick con il suo esito o un file in audit/<id>/evidenze/."],
      ["contradiction", 14, "l'attività F1-06 è in «Fatto», ma il suo stato è «to do»."],
    ],
  );
  // A completed phase with the entries as «- F1-01:» keeps its outcome: not compared, no evidence asked.
  const closed = project({
    "plan/README.md": README("| F1 | [01-one.md](01-one.md) | One | completed |"),
    "plan/01-one.md": file(done.replace("**F1-01**", "F1-01:")),
  });
  assert.deepEqual(checkProject(closed), []);
});

test("evidence (#63): the Italian outcome words in every form and a command's answer after an arrow; a command alone is not enough", () => {
  for (const outcome of ["passa", "passano", "superata", "superate", "passata", "fallita", "fallisce", "falliscono"]) {
    assert.ok(hasEvidence(`- F1-01: \`npm test\` ${outcome}.`), outcome);
  }
  assert.ok(hasEvidence("- F1-01: `gh repo view` → PRIVATE."));
  assert.ok(hasEvidence("- F1-01: `gh repo view` -> PRIVATE."));
  for (const entry of ["- F1-01: `npm test`.", "- F1-01: `npm test` →", "- F1-01: scritto → pronto.", "- F1-01: il compasso di `src/x.ts`."]) {
    assert.ok(!hasEvidence(entry), entry);
  }
});

test("check output (F96-05): the tasks ready and waiting for dependencies, the same the panel shows", () => {
  const root = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | in corso |"),
    "plan/01-uno.md": "# F1 — Uno\n\n**Obiettivo**: fare.\n\n## Backlog\n\n| # | Attività | Priorità | Stato | Dipende da |\n|---|---|---|---|---|\n| F1-01 | A | P1 | da fare | |\n| F1-02 | B | P1 | da fare | F1-01 |\n| F1-03 | C | P1 | da fare | F1-01, F1-02 |\n",
  });
  assert.equal(
    checkText(checkProject(root), readState(root)),
    "plan/ e audit/: nessun problema di formato.\nPronte (1): F1-01.\n2 attività in attesa di dipendenze:\n- F1-02: in attesa di F1-01\n- F1-03: in attesa di F1-01, F1-02",
  );
  // Without the «Dipende da» column the output is as before.
  assert.equal(checkText([]), "plan/ e audit/: nessun problema di formato.");
});

test("malformed audit: broken JSON with the line when Node gives it, missing fields with the id, duplicate ids", () => {
  const root = project({
    "audit/a/rotto.json": '{\n  "agente": "AICA-02"\n  "rilievi": []\n}',
    "audit/a/vuoto.json": "",
    "audit/a/campi.json": json({ agente: "AICA-02", rilievi: [{ id: "S-1", priorita: "alta" }, { titolo: "Senza id", priorita: "P1" }] }),
    "audit/a/lista.json": json({ agente: "AICA-02", elenco: [] }),
    "audit/a/doppio.json": json({ agente: "AICA-02", rilievi: [{ id: "S-9", titolo: "Uno", priorita: "P1" }, { id: "S-9", titolo: "Uno", priorita: "P1" }] }),
  });
  assert.deepEqual(where(checkProject(root)), [
    "audit/a/campi.json:5: il rilievo S-1: campo titolo/title mancante o non valido.",
    "audit/a/campi.json:5: il rilievo S-1: campo priorita/priority mancante o non valido.",
    "audit/a/campi.json: il rilievo #2: campo id mancante o non valido.",
    "audit/a/doppio.json:10: il rilievo S-9 compare due volte nel file.",
    "audit/a/lista.json: campo rilievi/findings/observations mancante o non valido.",
    "audit/a/rotto.json:3: non è un JSON leggibile.",
    "audit/a/vuoto.json: non è un JSON leggibile.",
  ]);
});

test("contradictions: both places are reported, without choosing", () => {
  const root = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | completata (0.1.0) |"),
    "plan/01-uno.md": PHASE("| F1-01 | A | P0 |\n| F1-02 | B | P0 — la più grande |\n| F1-03 | C | P1 |", "- **F1-01** fatto."),
    "audit/a/uno.json": json({ agente: "AICA-02", rilievi: [{ id: "S-1", titolo: "Uno", priorita: "P1", stato: "Nuova", evidenza: "x" }, { id: "S-2", titolo: "Due", priorita: "P2", stato: "Chiuso", evidenza: "" }] }),
    "audit/b/due.json": json({ agente: "AICA-03", rilievi: [{ id: "S-1", titolo: "Uno", priorita: "P0", stato: "Risolto", evidenza: ["y"] }, { id: "S-3", titolo: "Tre", priorita: "P2", stato: "non risolto" }] }),
  });
  const issues = checkProject(root);
  assert.ok(issues.every((i) => i.kind === "contradiction"));
  assert.deepEqual(where(issues), [
    "plan/01-uno.md:10: la fase F1 è completata (plan/README.md:7), ma l'attività P0 F1-02 non è in «Fatto».",
    "audit/a/uno.json:12: il rilievo S-2 è chiuso ma non ha l'evidenza (evidenza/evidence).",
    "audit/b/due.json:5: il rilievo S-1 c'è anche in audit/a/uno.json:5, con valori diversi in priorita/priority, stato/status.",
  ]);
  assert.match(checkText(issues), /^3 contraddizioni \(entrambe le posizioni/);
});

// F63: a challenge lives in the challenged finding; a closed finding with an open challenge shows both positions.
test("checks (F69-02): a completed phase without checks, with an empty section or without a command and its outcome", () => {
  const phase = (checks: string, status = "completata") =>
    checkProject(project({ "plan/README.md": README(`| F1 | [01-uno.md](01-uno.md) | Uno | ${status} |`), "plan/01-uno.md": PHASE("| F1-01 | A | P1 |", "", checks) }));
  // Accepted: the headings in both languages and the older forms, with a date; outcomes as words, counts or the review.
  for (const checks of [
    CHECKS,
    "## Checks\n\n- `npm run verify` passed.\n",
    "## Esito (2026-12-02)\n\n| F1-01 | `verify:e2e` 59 passati |\n",
    "## Outcome\n\nCode Reviewer on `git diff`: APPROVE.\n",
    "## Verifiche\n\n- `npm run verify:e2e`: 1 fallito per timeout.\n",
  ]) assert.deepEqual(phase(checks), [], checks);
  // Reported as contradictions, at the section when there is one.
  const messages = (checks: string) => phase(checks).map((i) => `${i.kind} ${formatIssue(i)}`);
  assert.deepEqual(messages(""), ["contradiction plan/01-uno.md: la fase F1 è completata (plan/README.md:7), ma non ha la sezione «Verifiche» con i comandi eseguiti e il loro esito."]);
  for (const checks of ["## Verifiche\n\n", "## Verifiche\n\ntutto ok.\n", "## Verifiche\n\n- `npm run verify`\n", "## Verifiche\n\n- `npm run verify`\n- tutto superato.\n"]) {
    assert.deepEqual(messages(checks), [`contradiction plan/01-uno.md:15: la fase F1 è completata (plan/README.md:7), ma «Verifiche» non riporta un comando fra backtick con il suo esito (es. \`npm run verify\`: 120/120).`], checks);
  }
  // A phase not completed is not checked.
  assert.deepEqual(phase("", "in corso"), []);
});

test("retrospective (F72-02): empty on a completed phase is a contradiction; missing, filled or on an open phase is fine", () => {
  const phase = (retro: string, status = "completata") =>
    checkProject(project({ "plan/README.md": README(`| F1 | [01-uno.md](01-uno.md) | Uno | ${status} |`), "plan/01-uno.md": PHASE("| F1-01 | A | P1 |", "", `${CHECKS}\n${retro}`) }));
  for (const retro of ["", "## Retrospettiva\n\n- Nessun cambiamento.\n", "## Retrospective\n\n<!-- template -->\n- New row in «Decisions»: Tests.\n"]) {
    assert.deepEqual(phase(retro), [], retro);
  }
  const empty = "la fase F1 è completata (plan/README.md:7), ma «Retrospettiva» è vuota: scrivi cosa cambiare nel modo di lavorare («nessun cambiamento», una riga di «Decisioni» o un'attività di una fase futura).";
  for (const retro of ["## Retrospettiva\n\n", "## Retrospective\n\n<!-- At the end of the phase:\nwhat to change. -->\n\n## Next\n\ntext\n"]) {
    assert.deepEqual(phase(retro).map((i) => `${i.kind} ${formatIssue(i)}`), [`contradiction plan/01-uno.md:19: ${empty}`], retro);
  }
  assert.deepEqual(phase("## Retrospettiva\n\n", "in corso"), []);
});

test("decisions (F72-03): «sostituita da» must name a topic of the table; without the Status column nothing is checked", () => {
  const plan = (decisions: string) =>
    checkProject(project({ "plan/README.md": `# Piano\n\n## Decisioni\n\n${decisions}\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n| F1 | — | Uno | da fare |\n` }));
  const table = "| Tema | Decisione | Motivo | Stato |\n|---|---|---|---|\n| Rilascio | Locale | Scelta | sostituita da «Pubblicazione» |\n| Pubblicazione | Vercel | Scelta | accettata |";
  assert.deepEqual(plan(table), []);
  assert.deepEqual(plan("| Topic | Decision | Reason | Status |\n|---|---|---|---|\n| Release | Local | Choice | superseded by Publishing |\n| Publishing | Vercel | Choice | |"), []);
  assert.deepEqual(plan("| Tema | Decisione | Motivo |\n|---|---|---|\n| Rilascio | sostituita da «Niente» | Scelta |"), []);
  assert.deepEqual(where(plan(table.replace("| Pubblicazione | Vercel", "| Deploy | Vercel"))), [
    "plan/README.md:7: la decisione «Rilascio» è «sostituita da «Pubblicazione»», ma nella tabella non c'è un tema con quel nome.",
  ]);
});

test("challenges: valid in both languages, open on a closed finding is a contradiction, decided without who is an error", () => {
  const root = project({
    "audit/a/it.json": json({
      agente: "AISA-07",
      rilievi: [
        { id: "Q-1", titolo: "Uno", priorita: "P1", stato: "Risolto", evidenza: "a.ts:3", contestazioni: [{ da: "AISA-09", evidenza: "b.ts:8 copre il caso", stato: "aperta" }] },
        { id: "Q-2", titolo: "Due", priorita: "P2", stato: "Chiuso", evidenza: "a.ts:4", contestazioni: [{ da: "AISA-09", evidenza: "c.ts:1", stato: "respinta", deciso_da: "AISA-01", motivo: "c.ts non è usato" }] },
        { id: "Q-3", titolo: "Tre", priorita: "P2", stato: "Nuovo", evidenza: "a.ts:5", contestazioni: [{ da: "AISA-09", evidenza: "d.ts:2", stato: "aperta" }] },
      ],
    }),
    "audit/a/en.json": json({
      agent: "AICA-02",
      findings: [
        { id: "E-1", title: "One", priority: "P1", status: "closed", evidence: "x.ts:1", challenges: [{ by: "AICA-03", evidence: "y.ts:2", status: "accepted", decided_by: "user" }] },
        { id: "E-2", title: "Two", priority: "P2", status: "open", evidence: "x.ts:2", challenges: [{ by: "AICA-03", evidence: " ", status: "maybe" }] },
        { id: "E-3", title: "Three", priority: "P2", status: "open", evidence: "x.ts:3", challenges: [{ by: "AICA-03", evidence: "y.ts:3", status: "rejected" }] },
      ],
    }),
  });
  assert.deepEqual(where(checkProject(root)), [
    "audit/a/en.json:20: il rilievo E-2: campo contestazioni/challenges 1 evidenza/evidence mancante o non valido.",
    "audit/a/en.json:20: il rilievo E-2: campo contestazioni/challenges 1 stato/status mancante o non valido.",
    "audit/a/en.json:34: il rilievo E-3: campo contestazioni/challenges 1 deciso_da/decided_by mancante o non valido.",
    "audit/a/it.json:5: il rilievo Q-1 è chiuso ma ha una contestazione aperta di AISA-09. Rilievo: «a.ts:3». Contestazione: «b.ts:8 copre il caso». La decide il direttore del reparto che l'ha emesso, con la conferma dell'utente.",
  ]);
});

test("handover: the missing parts, in Italian or in English", () => {
  assert.deepEqual(missingHandoff("Esito: fatto. Rilievi: nessuno. Domande aperte: nessuna."), []);
  assert.deepEqual(missingHandoff("Outcome: done. Findings: none. Open questions: none."), []);
  assert.deepEqual(missingHandoff("Ho scritto il codice e i rilievi sono due."), ["outcome", "questions"]);
});

test("phases in progress (F87-02): one is fine, two or more give one warning, «sospesa» and «on hold» are not in progress", () => {
  const issues = (rows: string) => checkProject(project({ "plan/README.md": README(rows) }));
  assert.deepEqual(issues("| F1 | — | Uno | in corso |\n| F2 | — | Due | sospesa |\n| F3 | — | Tre | on hold |"), []);
  const warned = issues("| F1 | — | Uno | completata |\n| F2 | — | Due | in progress |\n| F3 | — | Tre | in corso (da F2) |");
  assert.deepEqual(warned.map((i) => [i.kind, i.line]), [["warning", 9]]);
  assert.match(checkText(warned), /^plan\/ e audit\/: nessun problema di formato\.\n1 avviso/);
  assert.equal(stopDecision(warned, false), null, "the Stop hook ignores warnings");
});

test("the check command: 0 without problems, 1 with problems, 2 with wrong arguments", async (t) => {
  const server = join(import.meta.dirname, "server.ts");
  const run = (...args: string[]) => spawnSync(process.execPath, [server, "check", ...args, "--lang", "it"], { encoding: "utf8" });
  const good = run(project({ "plan/README.md": README("| F1 | — | Uno | da fare |") }));
  const bad = run(project({ "plan/README.md": "# Piano\n" }));
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /nessun problema/);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /^1 errore di formato:\n- plan\/README\.md: manca la tabella/);
  // F87-02: more phases in progress are a warning, which does not make the command fail.
  const two = run(project({ "plan/README.md": README("| F1 | — | Uno | in corso |\n| F2 | — | Due | sospesa |\n| F3 | — | Tre | in corso |") }));
  assert.equal(two.status, 0, two.stdout);
  assert.match(two.stdout, /^plan\/ e audit\/: nessun problema di formato\.\n1 avviso \(non è un errore\):\n- plan\/README\.md:9: fasi in corso: F1, F3\. .*altrimenti F1; .*«sospesa»\.$/m);
  assert.equal(run("a", "b").status, 2);
  assert.equal(run(join(tmpdir(), "aigentrica-non-esiste")).status, 2);
  // Node permission model without read access to the project: it is not «folder not found» (F48-02).
  await t.test("a folder the permission model does not let read", { skip: uncheckedRealpath() }, () => {
    const denied = spawnSync(process.execPath, ["--permission", `--allow-fs-read=${join(import.meta.dirname, "..", "..", "..")}`, server, "check", project({}), "--lang", "it"], { encoding: "utf8" });
    assert.equal(denied.status, 2);
    assert.match(denied.stderr, /non si può leggere: accesso negato dal permission model di Node/);
  });
});

test("the Stop hook (F96-04): one reminder also for a task begun before its dependencies and a task done without evidence", () => {
  const backlog = [
    "| # | Attività | Priorità | Stato | Dipende da |",
    "|---|---|---|---|---|",
    "| F1-01 | A | P1 | da fare | |",
    "| F1-02 | B | P1 | in corso | F1-01 |",
    "| F1-03 | C | P1 | fatta | |",
    "| F1-04 | D | P1 | annullata | |",
    "| F1-05 | E | P1 | da fare | F1-04 |",
  ].join("\n");
  const root = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | in corso |"),
    "plan/01-uno.md": `# F1 — Uno\n\n**Obiettivo**: fare.\n\n## Backlog\n\n${backlog}\n\n## Fatto\n\n- F1-03: scritta.\n`,
  });
  const reason: string = JSON.parse(stopDecision(checkProject(root), false)!).reason;
  // Two contradictions in the reason; the warning on the cancelled dependency of F1-05 is not there.
  assert.deepEqual(reason.split("\n").slice(1), [
    "- plan/01-uno.md:11: l'attività F1-03 è fatta, ma la sua voce in «Fatto» non ha un'evidenza: un commit (`a1b2c3d`), un comando fra backtick con il suo esito o un file in audit/<id>/evidenze/.",
    "- plan/01-uno.md:10: l'attività F1-02 è avviata, ma dipende da attività non fatte: F1-01.",
  ]);
  assert.equal(stopDecision(checkProject(root), true), null);
});

test("the Stop hook (F73-02): blocks once on contradictions, never on format errors or failures, always exit 0", () => {
  const server = join(import.meta.dirname, "server.ts");
  const contradiction = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | completata |"),
    "plan/01-uno.md": PHASE("| F1-01 | A | P0 |"),
  });
  const formatOnly = project({ "plan/README.md": "# Piano\n" });
  const hook = (input: unknown, ...args: string[]) => {
    const env = { ...process.env };
    delete env.CLAUDE_PROJECT_DIR;
    return spawnSync(process.execPath, [server, "check", "--hook", ...args, "--lang", "it"], { encoding: "utf8", input: typeof input === "string" ? input : JSON.stringify(input), env });
  };
  // The folder comes from the input's cwd, as Claude Code sends it.
  const blocked = hook({ hook_event_name: "Stop", cwd: contradiction, stop_hook_active: false });
  assert.equal(blocked.status, 0, blocked.stderr);
  const decision = JSON.parse(blocked.stdout);
  assert.equal(decision.decision, "block");
  assert.equal(decision.reason, "check: 1 contraddizione aperta in plan/ o audit/. Risolvile prima di chiudere la risposta; se in questo turno non si può, di' all'utente quali restano e perché.\n- plan/01-uno.md:9: la fase F1 è completata (plan/README.md:7), ma l'attività P0 F1-01 non è in «Fatto».");
  // Once: Claude Code is already going on because of the hook.
  for (const result of [
    hook({ cwd: contradiction, stop_hook_active: true }),
    hook({ cwd: formatOnly }),
    hook("non è JSON", contradiction),
    hook({ cwd: join(tmpdir(), "aigentrica-non-esiste") }),
  ]) {
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "");
  }
  // The folder given wins over the input's.
  assert.equal(JSON.parse(hook({ cwd: formatOnly }, contradiction).stdout).decision, "block");
  // Many contradictions: the first ten and how many more.
  const many: Issue[] = Array.from({ length: 12 }, (_, i) => ({ file: "plan/01-uno.md", line: i + 1, message: "x", kind: "contradiction" }));
  const reason: string = JSON.parse(stopDecision(many, false)!).reason;
  assert.equal(reason.split("\n").length, 12);
  assert.match(reason, /e altre 2: aigentrica-mcp check/);
  assert.equal(stopDecision([{ file: "plan/README.md", message: "x", kind: "error" }], false), null);
});

test("F121-09: design/ against the plan, only warnings; a folder without design.json is not reported", () => {
  const root = project({ "design/assets/logo.txt": "not a design project" });
  saveBrief(root, "shop", "Shop", "# Brief\n");
  recordNotice(root, "shop", true);
  const row = (id: string) => ({ id, route: `/${id}`, phase: "F1", device: "mobile" as const, description: "" });
  savePlanned(root, "shop", [row("home"), row("pay"), row("cart")]);
  storeRevision(root, "shop", { screen: "home", html: "<p>x</p>", source: "stitch" });
  storeRevision(root, "shop", { screen: "pay", html: "<p>anna@posta.it</p>", source: "stitch" });
  beginReview(root, "shop", "home");
  decideReview(root, "shop", "home", 1, "approved", "");
  authorise(root, "shop", { home: 1 });
  // promo was in the plan once: stored, then the plan changed.
  savePlanned(root, "shop", [row("home"), row("promo"), row("pay"), row("cart")]);
  storeRevision(root, "shop", { screen: "promo", html: "<p>x</p>", source: "stitch" });
  savePlanned(root, "shop", [row("home"), row("pay"), row("cart")]);
  const issues = checkProject(root).filter((i) => i.file.startsWith("design/"));
  assert.ok(issues.every((i) => i.kind === "warning" && i.file === "design/shop/design.json"));
  const text = issues.map((i) => i.message);
  assert.equal(text.length, 4, text.join("\n"));
  assert.ok(text.some((m) => m.startsWith("promo ") && !m.includes("authoris") && !m.includes("autorizz")));
  assert.ok(text.some((m) => m.includes("cart (/cart)")));
  assert.ok(text.some((m) => m.startsWith("pay ")));
  assert.ok(text.some((m) => m.startsWith("promo ") && (m.includes("authoris") || m.includes("autorizz"))));
});

test("checkState: the dependency rules on a model without files, as a source other than plan/ gives it (F141-02)", () => {
  const task = (id: string, state: Task["state"], dependsOn: string[], extra: Partial<Task> = {}): Task => ({
    id, task: id, priority: "P1", done: state === "done", state, departments: [], agents: [], dependsOn, blockedBy: [], evidence: false,
    at: { file: `https://github.com/o/r/issues/${id.slice(-1)}` }, ...extra,
  });
  const tasks = [task("F1-01", "inProgress", ["F1-02"]), task("F1-02", "todo", []), task("F1-03", "done", ["F1-09"]), task("F1-04", "todo", ["F1-02"], { unknownState: "boh" })];
  const issues = checkState({ source: "plan", notice: null, phases: [{ id: "F1", file: null, summary: "", status: "in corso", detail: { id: "F1", title: "", goal: "", issue: null, status: "in corso", tasks, criteria: [] } }] });
  assert.deepEqual(issues.map((i) => [i.file, i.line, i.kind]), [
    ["https://github.com/o/r/issues/3", undefined, "error"],
    ["https://github.com/o/r/issues/1", undefined, "contradiction"],
  ]);
  assert.match(formatIssue(issues[1]!), /^https:\/\/github\.com\/o\/r\/issues\/1: .*F1-01/);
});

test("F141-05: an id in two files or issues is an error of the model; in one file it stays the line check of plan/", () => {
  const task = (id: string, file: string, line?: number): Task => ({
    id, task: id, priority: "P1", done: false, state: "todo", departments: [], agents: [], dependsOn: null, blockedBy: [], evidence: false, at: line === undefined ? { file } : { file, line },
  });
  const phase = (tasks: Task[]) => ({ id: "F1", file: null, summary: "", status: "in corso", detail: { id: "F1", title: "", goal: "", issue: null, status: "in corso", tasks, criteria: [] } });
  const issues = checkState({ source: "github", notice: null, phases: [phase([task("F1-01", "https://github.com/o/r/issues/1"), task("F1-01", "https://github.com/o/r/issues/2"), task("F1-02", "plan/01-uno.md", 9), task("F1-02", "plan/01-uno.md", 10)])] });
  assert.deepEqual(where(issues), ["https://github.com/o/r/issues/2: l'id F1-01 è già usato in https://github.com/o/r/issues/1."]);
  // On plan/ the same id in two phase files is reported once, the same file is already checkPhaseFile's.
  const root = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | in corso |\n| F2 | [02-due.md](02-due.md) | Due | da fare |"),
    "plan/01-uno.md": PHASE("| F1-01 | A | P1 |\n| F1-01 | B | P1 |"),
    "plan/02-due.md": PHASE("| F1-01 | C | P1 |"),
  });
  assert.deepEqual(where(checkProject(root)), ["plan/01-uno.md:10: l'id F1-01 compare già alla riga 9.", "plan/02-due.md:9: l'id F1-01 è già usato in plan/01-uno.md."]);
});

test("F141-05: with GitHub configured a phase file needs no backlog, the source's problems come first, the notice only says why plan/", () => {
  const root = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | in corso |"),
    "plan/01-uno.md": "# F1 — Uno\n\n**Obiettivo**: fare.\n",
  });
  const local = readState(root);
  assert.deepEqual(where(checkProject(root, local)), ["plan/01-uno.md: manca la sezione «## Backlog» con la tabella (# | Attività | Priorità)."]);
  const problem: Issue = { file: "https://github.com/o/r/issues/1", message: "x", kind: "error" };
  assert.deepEqual(checkProject(root, { ...local, github: true, problems: [problem] }), [problem]);
  // Without network: plan/ with the reason, and no error for the backlog that is on GitHub.
  const fallback = { ...local, github: true, notice: "GitHub non è raggiungibile: stato letto da plan/." };
  assert.equal(checkText(checkProject(root, fallback), fallback), "GitHub non è raggiungibile: stato letto da plan/.\nplan/ e audit/: nessun problema di formato.");
  // plan/'s own notice (no plan) is the panel's, not check's.
  const empty = project({});
  assert.equal(checkText(checkProject(empty), readState(empty)), "plan/ e audit/: nessun problema di formato.");
});

test("F141-05: a backlog row without an id is a format error and not a task, so it is not among the ready ones (AISA-08, P3)", () => {
  const root = project({
    "plan/README.md": README("| F1 | [01-uno.md](01-uno.md) | Uno | in corso |"),
    "plan/01-uno.md": "# F1 — Uno\n\n**Obiettivo**: fare.\n\n## Backlog\n\n| # | Attività | Priorità | Stato | Dipende da |\n|---|---|---|---|---|\n| F1-01 | A | P1 | da fare | |\n|  | Senza id | P1 | da fare | |\n",
  });
  const issues = checkProject(root);
  assert.deepEqual(where(issues), ["plan/01-uno.md:10: riga del backlog senza id dell'attività."]);
  assert.match(checkText(issues, readState(root)), /\nPronte \(1\): F1-01\.$/);
  assert.deepEqual(readAllPhases(root)[0]!.detail!.tasks.map((t) => t.id), ["F1-01"]);
});
