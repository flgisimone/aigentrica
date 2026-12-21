import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, test } from "node:test";
import { checkProject } from "./check.ts";
import { pickOpenPhase, readAllPhases, readCodeLink, readDecisions, readFullPlan, readGit, readGitHubRepo, readiness, readPlan, readProject, type Task } from "./project.ts";
import { noFileLinks } from "../test-support.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-project-")));
const outside = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-outside-")));
after(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

const write = (path: string, text: string) => {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), text);
};

test("the open phase (F87-01): the session's task_id first, then the first in progress, then the first not closed", () => {
  const phases = [
    { id: "F1", status: "completata (1.0.0)" },
    { id: "F2", status: "da fare" },
    { id: "F3", status: "in corso" },
    { id: "F31", status: "in progress" },
    { id: "F4", status: "sospesa" },
    { id: "F5", status: "on hold" },
  ];
  const pick = (taskId?: string, list = phases) => pickOpenPhase(list, taskId)?.id;
  assert.equal(pick(), "F3", "the first in progress, not the first to do");
  assert.equal(pick("F31-02"), "F31");
  assert.equal(pick("F3-UX-01"), "F3", "a finding id of the phase");
  assert.equal(pick("F2-01"), "F2", "a phase to do, once the session works on it");
  assert.equal(pick("F1-01"), "F3", "a completed phase is never the open one");
  assert.equal(pick("F4-01"), "F3", "nor one on hold");
  assert.equal(pick("F9-01"), "F3", "an unknown phase");
  assert.equal(pick(undefined, phases.filter((p) => p.id !== "F3" && p.id !== "F31")), "F2", "without phases in progress, as before");
  assert.equal(pick(undefined, [phases[0]!, phases[5]!]), undefined);
});

test("without plan/ the panel gives information with the two ways, not a problem (F35)", () => {
  const empty = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-empty-")));
  const plan = readPlan(empty);
  const noPlanIssues = checkProject(empty);
  mkdirSync(join(empty, "plan"));
  writeFileSync(join(empty, "plan", "README.md"), "# Piano\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n");
  const noPhases = readPlan(empty);
  const noPhasesIssues = checkProject(empty);
  writeFileSync(join(empty, "plan", "README.md"), "# Piano\n");
  const noTable = readPlan(empty);
  const noTableIssues = checkProject(empty);
  rmSync(empty, { recursive: true });
  assert.deepEqual(plan.phases, []);
  assert.equal(plan.openPhase, null);
  assert.deepEqual(noPlanIssues, []);
  assert.deepEqual(noPhasesIssues, []);
  assert.match(plan.notice!, /init --existing.*Crea il piano del progetto dal codice esistente/);
  assert.match(noPhases.notice!, /non ha ancora fasi/);
  assert.equal(noTable.notice, null, "a README without the «Fasi» table stays a format problem");
  assert.match(noTableIssues[0]!.message, /manca la tabella «## Fasi»/);
});

test("phases, open phase with backlog and criteria, findings from phases and audits", () => {
  write(
    "plan/README.md",
    [
      "# Piano",
      "## Fasi",
      "",
      "| Fase | File | Contenuto | Stato |",
      "|---|---|---|---|",
      // The status counts by its first word: «completata (0.1.0)» is closed (F46-UX-01).
      "| F0 | [00-base.md](00-base.md) | Base | completata (0.1.0) |",
      "| F1 | [01-uno.md](01-uno.md) | Prima | aperta |",
      "| F2 | [../fuori.md](../fuori.md) | Fuori | da aprire |",
      "",
      "## Glossario",
    ].join("\n"),
  );
  write("plan/00-base.md", "# F0 — Base\n\n## Rilievi aperti\n\n- P3: un dettaglio di AISA.\n- P2: la CI. Risolto in F6.\n- P3: i rilievi chiusi senza azione.\n- P3: non risolto, va ripreso.\n- Nessuno altro.\n");
  write(
    "plan/01-uno.md",
    [
      "# F1 — Prima",
      "**Obiettivo**: fare la prima cosa.",
      "## Backlog",
      "| # | Task | Priorità |",
      "|---|---|---|",
      "| F1-01 | Scrivere `a` | P1 |",
      "| F1-02 | Scrivere b | P2 |",
      "## Criteri di accettazione",
      "- Funziona.",
      "## Fatto",
      "- **F1-01** fatto.",
    ].join("\n"),
  );
  write("audit/2026-01-01/sec.json", JSON.stringify({ agente: "AICA-02 · sec", rilievi: [{ id: "S-1", titolo: "Uno", priorita: "P2 (per F6)", stato: "Accettata" }, { id: "S-2", titolo: "Due", priorita: "P1", stato: "Risolta in F10" }, null] }));
  write("audit/2026-01-01/rotto.json", "{");
  symlinkSync(outside, join(root, "audit", "link"), "junction");

  const plan = readPlan(root);
  assert.equal(plan.phases.length, 3);
  assert.equal(plan.phases[2]!.file, null, "a path that walks up is not a phase file");
  assert.deepEqual(plan.openPhase, {
    id: "F1",
    title: "F1 — Prima",
    goal: "fare la prima cosa.",
    issue: null,
    status: "aperta",
    tasks: [
      { id: "F1-01", task: "Scrivere `a`", priority: "P1", done: true, state: "done", departments: [], agents: [], dependsOn: null, blockedBy: [], evidence: false, at: { file: "plan/01-uno.md", line: 6 } },
      { id: "F1-02", task: "Scrivere b", priority: "P2", done: false, state: "todo", departments: [], agents: [], dependsOn: null, blockedBy: [], evidence: false, at: { file: "plan/01-uno.md", line: 7 } },
    ],
    criteria: ["Funziona."],
  });
  assert.deepEqual(plan.findings, [
    { id: "", title: "P3: un dettaglio di AISA.", priority: "P3", department: "AISA", source: "F0", status: null },
    { id: "", title: "P3: non risolto, va ripreso.", priority: "P3", department: null, source: "F0", status: null },
    { id: "S-1", title: "Uno", priority: "P2", department: "AICA", source: "2026-01-01/sec.json", status: "Accettata" },
  ]);
});

test("state and department (F80-01): read from the columns when present, from «Fatto» otherwise; the whole plan (F80-02)", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-full-")));
  const put = (path: string, text: string) => {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  put(
    "plan/README.md",
    "# Plan\n\n## Phases\n\n| Phase | File | Content | Status |\n|---|---|---|---|\n| F0 | [00-old.md](00-old.md) | Old | completed |\n| F1 | [01-new.md](01-new.md) | New | in progress |\n| F2 | [02-none.md](02-none.md) | No file | to do |\n| F3 | [../x.md](../x.md) | Outside | to do |\n",
  );
  put("plan/00-old.md", "# F0 — Old\n\n**Goal**: g0.\n\n## Backlog\n\n| # | Task | Priority |\n|---|---|---|\n| F0-01 | A | P1 |\n| F0-02 | B | P2 |\n| F0-03 | C | P3 |\n\n## Done\n\n- **F0-01** ok.\n- F0-03: ok (F96-03, GOV-07).\n");
  put(
    "plan/01-new.md",
    "# F1 — New\n\n**Goal**: g1.\n**Issue**: #7\n\n## Backlog\n\n| # | Task | Status | Department | Priority |\n|---|---|---|---|---|\n| F1-01 | A | blocked | AISA, AIWDA-03 | P0 |\n| F1-02 | B | Done | — | P2 |\n| F1-03 | C | maybe | Software | P3 |\n\n## Acceptance criteria\n\n- c1\n",
  );
  const phases = await readFullPlan(dir);
  rmSync(dir, { recursive: true });
  assert.deepEqual(
    phases.map((p) => [p.id, p.file, p.detail?.title ?? null]),
    [
      ["F0", "00-old.md", "F0 — Old"],
      ["F1", "01-new.md", "F1 — New"],
      ["F2", "02-none.md", null],
      ["F3", null, null],
    ],
  );
  const [old, fresh] = phases.map((p) => p.detail?.tasks.map(({ id, priority, state, done, departments, agents }) => ({ id, priority, state, done, departments, agents })));
  assert.deepEqual(old, [
    { id: "F0-01", priority: "P1", state: "done", done: true, departments: [], agents: [] },
    { id: "F0-02", priority: "P2", state: "todo", done: false, departments: [], agents: [] },
    { id: "F0-03", priority: "P3", state: "done", done: true, departments: [], agents: [] },
  ]);
  // Priority by header even when it is not the third column; an unknown state falls back to «Done», an unknown name is dropped.
  assert.deepEqual(fresh, [
    { id: "F1-01", priority: "P0", state: "blocked", done: false, departments: ["AISA", "AIWDA"], agents: ["AIWDA-03"] },
    { id: "F1-02", priority: "P2", state: "done", done: true, departments: [], agents: [] },
    { id: "F1-03", priority: "P3", state: "todo", done: false, departments: [], agents: [] },
  ]);
  assert.deepEqual(phases[1]!.detail!.criteria, ["c1"]);
  assert.equal(phases[1]!.detail!.issue!.label, "#7");
});

test("ready and waiting (F96-05): computed on the whole plan, by readPlan and readAllPhases alike; evidence declared", () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-ready-")));
  const put = (path: string, text: string) => {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  put("plan/README.md", "# Plan\n\n## Phases\n\n| Phase | File | Content | Status |\n|---|---|---|---|\n| F1 | [01-a.md](01-a.md) | A | completed |\n| F2 | [02-b.md](02-b.md) | B | in progress |\n");
  put("plan/01-a.md", "# F1 — A\n\n**Goal**: a.\n\n## Backlog\n\n| # | Task | Priority |\n|---|---|---|\n| F1-01 | A | P1 |\n| F1-02 | B | P1 |\n\n## Done\n\n- F1-01: `abc1234`.\n");
  put(
    "plan/02-b.md",
    "# F2 — B\n\n**Goal**: b.\n\n## Backlog\n\n| # | Task | Priority | Status | Depends on |\n|---|---|---|---|---|\n| F2-01 | C | P1 | to do | F1-01 |\n| F2-02 | D | P1 | to do | F1-02, F2-01 |\n| F2-03 | E | P1 | in progress | — |\n| F2-04 | F | P1 | to do | |\n",
  );
  const pick = (tasks: readonly Task[] = []) => tasks.map((task) => [task.id, readiness(task), task.blockedBy, task.evidence]);
  const expected = [
    ["F2-01", "ready", [], false],
    ["F2-02", "blocked", ["F1-02", "F2-01"], false],
    ["F2-03", null, [], false],
    ["F2-04", "ready", [], false],
  ];
  assert.deepEqual(pick(readPlan(dir).openPhase?.tasks), expected);
  const [first, second] = readAllPhases(dir);
  assert.deepEqual(pick(second?.detail?.tasks), expected);
  // Without the column there is no readiness; the evidence is the form of the entry, as check reads it.
  assert.deepEqual(pick(first?.detail?.tasks), [
    ["F1-01", null, [], true],
    ["F1-02", null, [], false],
  ]);
  rmSync(dir, { recursive: true });
});

test("decision log (F81-02): rows by header with their state and replacement, proposals of the open phase", () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-decisions-")));
  after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "plan"));
  assert.deepEqual(readDecisions(dir), { decisions: [], proposals: null }, "without plan/");
  writeFileSync(
    join(dir, "plan", "README.md"),
    "# Piano\n\n## Decisioni\n\n| Tema | Decisione | Motivo | Stato |\n|---|---|---|---|\n| Stack | Node | F0 | sostituita da «Runtime» |\n| Runtime | Bun | F3 | accettata |\n| Test | x \\| y | | |\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n| F1 | [01-uno.md](01-uno.md) | Uno | completata |\n| F2 | [02-due.md](02-due.md) | Due | da fare |\n",
  );
  writeFileSync(join(dir, "plan", "01-uno.md"), "# F1\n\n## Proposte da confermare\n\n- vecchia\n");
  writeFileSync(join(dir, "plan", "02-due.md"), "# F2\n\n## Proposte da confermare all'apertura\n\n- Nomi dei canali\n- Limite\n\n## Backlog\n");
  const log = readDecisions(dir);
  assert.deepEqual(
    log.decisions.map((d) => [d.topic, d.decision, d.state, d.supersededBy]),
    [
      ["Stack", "Node", "superseded", "Runtime"],
      ["Runtime", "Bun", "accepted", null],
      ["Test", "x | y", "other", null],
    ],
  );
  assert.deepEqual(log.proposals, { phase: "F2", items: ["Nomi dei canali", "Limite"] });
  // Without the «Stato» column every row is «other», with an empty status; English headings read the same.
  writeFileSync(join(dir, "plan", "README.md"), "# Plan\n\n## Decisions\n\n| Topic | Decision | Reason |\n|---|---|---|\n| Stack | Node | F0 |\n");
  assert.deepEqual(readDecisions(dir), { decisions: [{ topic: "Stack", decision: "Node", reason: "F0", status: "", state: "other", supersededBy: null }], proposals: null });
});

test("a phase file that is a link outside the project is not read", { skip: noFileLinks() }, () => {
  writeFileSync(join(outside, "segreto.md"), "# Segreto\n## Rilievi aperti\n- P0: segreto\n");
  write("plan/README.md", "## Fasi\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n| F9 | [09-link.md](09-link.md) | Link | aperta |\n");
  symlinkSync(join(outside, "segreto.md"), join(root, "plan", "09-link.md"));
  const plan = readPlan(root);
  assert.equal(plan.openPhase, null);
  assert.ok(!plan.findings.some((f) => f.title.includes("segreto")));
  const [issue] = checkProject(root);
  assert.equal(issue!.file, "plan/09-link.md");
  assert.match(issue!.message, /non si può leggere: è un link fuori dalla cartella del progetto/);
});

// Since F56 AIgentrica's plan is in the site repository, which checks it with `aigentrica-mcp check` in its verify.
test("the starter/ template plan reads without problems, this repository's git too", async () => {
  const repo = realpathSync(join(import.meta.dirname, "..", "..", ".."));
  for (const starter of [join(repo, "starter", "it"), join(repo, "starter", "en")]) {
    assert.deepEqual(checkProject(starter), [], `${starter}: plan/ e audit/ passano il controllo (F42)`);
    assert.ok(readPlan(starter).phases.length >= 1);
  }
  const git = await readGit(repo);
  assert.ok(git && git.branch.length > 0 && git.changed >= 0 && git.untracked >= 0);
  assert.equal(await readGit(outside), null);
});

test("aigentrica.json (F65-03): fixed schema, path relative to the folder and resolved; otherwise as before, with a notice", async () => {
  const support = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-support-")));
  after(() => rmSync(support, { recursive: true, force: true }));
  const link = (text: string) => writeFileSync(join(support, "aigentrica.json"), text);
  assert.equal(readCodeLink(support), null, "no file: a project as before");
  assert.deepEqual(await readProject(support).then((p) => [p.code, p.codeNotice]), [null, null]);
  const code = join(outside, "codice");
  mkdirSync(code);
  link(JSON.stringify({ code: `../${basename(outside)}/codice` }));
  assert.deepEqual(readCodeLink(support), { path: realpathSync(code) });
  const project = await readProject(support);
  assert.equal(project.code?.path, realpathSync(code));
  assert.equal(project.code?.git, null, "the code folder is not a repository");
  for (const text of ["{", "[]", '{"code": 1}', '{"code": ""}', JSON.stringify({ code: "../x", other: 1 }), JSON.stringify({ code: `../${"x".repeat(5000)}` })]) {
    link(text);
    assert.match((readCodeLink(support) as { error: string }).error, /aigentrica\.json non è valido/, text.slice(0, 30));
  }
  for (const path of ["../non-esiste", ".", `../${basename(outside)}/segreto.md`]) {
    link(JSON.stringify({ code: path }));
    assert.match((readCodeLink(support) as { error: string }).error, /la cartella non esiste/, path);
  }
  const broken = await readProject(support);
  assert.equal(broken.code, null);
  assert.match(broken.codeNotice!, /il pannello mostra solo questa cartella/);
});

test("issue (F74): «#12» links to the GitHub origin of the code repository, without network; an address stays as written", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-issue-")));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, stdio: "ignore" });
  const phase = (issue: string) => {
    mkdirSync(join(dir, "plan"), { recursive: true });
    writeFileSync(join(dir, "plan", "README.md"), "## Fasi\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n| F1 | [01-uno.md](01-uno.md) | Uno | aperta |\n");
    writeFileSync(join(dir, "plan", "01-uno.md"), `# F1\n\n**Obiettivo**: x.\n${issue}\n`);
  };
  phase("**Issue**: #12");
  assert.deepEqual((await readProject(dir)).openPhase!.issue, { label: "#12", url: null }, "not a git repository: text without a link");
  git("init", "-q");
  const remotes: [string, string | null][] = [
    ["git@github.com:owner/repo.git", "https://github.com/owner/repo"],
    ["ssh://git@github.com/owner/repo", "https://github.com/owner/repo"],
    ["https://user:token@github.com/owner/my.repo.git", "https://github.com/owner/my.repo"],
    ["https://gitlab.com/owner/repo.git", null],
    ["https://github.com.evil.example/owner/repo", null],
  ];
  git("remote", "add", "origin", remotes[0]![0]);
  for (const [remote, repo] of remotes) {
    git("remote", "set-url", "origin", remote);
    assert.equal(await readGitHubRepo(dir), repo, remote);
  }
  git("remote", "set-url", "origin", remotes[0]![0]);
  assert.deepEqual((await readProject(dir)).openPhase!.issue, { label: "#12", url: "https://github.com/owner/repo/issues/12" });
  phase("**Issue**: https://github.com/other/place/issues/3");
  assert.deepEqual((await readProject(dir)).openPhase!.issue, { label: "other/place#3", url: "https://github.com/other/place/issues/3" });
  phase("**Issue**: 12");
  assert.equal((await readProject(dir)).openPhase!.issue, null, "an invalid value is not shown (check reports it)");
});
