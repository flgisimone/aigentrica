import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { caseDefects, caseKey } from "./cases.ts";
import { loadCatalog } from "./catalog.ts";
import {
  anonymous,
  cardFor,
  countVerdicts,
  EVAL_CASES,
  EvalError,
  EXAMPLES_DIR,
  judgeOrchestration,
  judgeRun,
  loadCase,
  loadReference,
  matchFindings,
  parseReport,
  places,
  readResults,
  runEval,
  startRun,
  submitRun,
  threshold,
} from "./eval.ts";
import { findAgent, selectSquad } from "./prompt.ts";
import { lang, T } from "./texts/index.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "eval-test-"));
const warehouse = loadCase("aisa-warehouse-manager");
const backend = warehouse.agents.find((a) => a.id === "AISA-04")!;

const REPORT = JSON.stringify({
  agent: "AISA-04",
  findings: [
    { id: "F1", title: "Lost update on the stock", priority: "P0", file: "server/routes/orders.js", where: "POST /", evidence: "stock = $1 computed in JS" },
    { id: "F2", title: "Webhook creates an invoice at every retry", priority: "P1", file: "server/routes/webhooks.js", evidence: "no event id check" },
    { id: "F3", title: "SET built from keys", priority: "P2", file: "server/routes/products.js", where: "PATCH /:id", evidence: "Sonnet 5.5 thinks it is SQL injection" },
  ],
});
const VERDICTS = JSON.stringify({
  verdicts: [
    { finding: "F1", outcome: "defect", defects: ["B1"] },
    { finding: "F2", outcome: "defect", defects: ["B5"] },
    { finding: "F3", outcome: "false", reason: "trap T1" },
  ],
});

test("places: project paths and globs are files, the rest anchors", () => {
  const files = ["server/routes/orders.js", "db/migrations/004_stock.sql", "Dockerfile"];
  assert.deepEqual(places("`server/routes/orders.js`, `POST /`", files), { files: ["server/routes/orders.js"], anchors: ["POST /"] });
  assert.deepEqual(places("`db/migrations/001_init.sql`, `004_stock.sql`", files), { files: ["004_stock.sql"], anchors: ["db/migrations/001_init.sql"] });
  assert.deepEqual(places("`server/routes/*.js`, `Dockerfile`, `CMD`", files), { files: ["server/routes/*.js", "Dockerfile"], anchors: ["CMD"] });
  assert.deepEqual(places("«Goal», «Success metrics»; R3, R4", files), { files: [], anchors: ["Goal", "Success metrics", "R3", "R4"] });
  assert.deepEqual(places("`ci.yml`, `build` job; B «Risks»", ["ci.yml"]), { files: ["ci.yml"], anchors: ["build", "Risks"] });
});

test("the five cases: one per department, every agent with task, defects, places and a reference of the same size", () => {
  assert.deepEqual(EVAL_CASES.map((name) => name.split("-")[0]), ["aibpd", "aica", "aipca", "aisa", "aiwda"]);
  for (const name of EVAL_CASES) {
    const c = loadCase(name);
    assert.ok(c.agents.length > 0, name);
    for (const agent of c.agents) {
      assert.ok(agent.task.length > 20, `${name} ${agent.id}: task`);
      assert.ok(agent.defects.length > 0, `${name} ${agent.id}: defects`);
      for (const d of agent.defects) assert.ok(d.files.length + d.anchors.length > 0, `${name} ${d.id}: no place`);
      const reference = loadReference(name, agent.id);
      assert.equal(reference?.defects, agent.defects.length, `${name} ${agent.id}: reference`);
      assert.ok(threshold(reference, 0, 0), `${name} ${agent.id}: runs of the reference`);
    }
    const department = loadReference(name, c.department!.id);
    assert.equal(department?.defects, c.agents.flatMap((a) => a.defects).length, `${name}: department reference`);
    assert.ok(threshold(department, 0, 0), `${name}: runs of the department reference`);
  }
});

test("matching: a finding on the file that cites the anchor is a candidate; the others go to the evaluator", () => {
  const { candidates, unmatched } = matchFindings(backend, parseReport(REPORT));
  assert.deepEqual(candidates.B1, ["F1"]);
  assert.deepEqual(candidates.B5, ["F2"]);
  assert.deepEqual(candidates.B6, ["F3"]);
  assert.deepEqual(unmatched, []);
  const elsewhere = matchFindings(backend, parseReport(JSON.stringify({ findings: [{ id: "X", title: "Missing tests", priority: "P3", file: "README.md" }] })));
  assert.deepEqual(elsewhere.unmatched, ["X"]);
});

test("parseReport: JSON alone, in a ```json block or with the Italian keys; malformed reports are errors", () => {
  assert.equal(parseReport(`The report.\n\n\`\`\`json\n${REPORT}\n\`\`\`\n— REGULUS`).length, 3);
  const italian = parseReport(JSON.stringify({ rilievi: [{ id: "R1", titolo: "t", priorita: "P1", dove: "POST /", file: "a.js" }] }));
  assert.equal(italian[0]!.where, "POST /");
  assert.throws(() => parseReport("no json here"), EvalError);
  assert.throws(() => parseReport("null"), EvalError);
  assert.throws(() => parseReport(JSON.stringify({ findings: [{ id: "A", priority: "P1" }] })), (e: Error) => e instanceof EvalError && e.message.includes("A"));
  assert.throws(() => parseReport(JSON.stringify({ findings: [{ id: "A", title: "t", priority: "P1" }, { id: "A", title: "u", priority: "P2" }] })), EvalError);
});

test("the evaluator reads neither the agent nor the model, and only this agent's table", () => {
  const text = anonymous(parseReport(REPORT));
  assert.ok(!text.includes("Sonnet") && !text.includes("AISA-04") && text.includes("[model]"));
  const card = cardFor(warehouse, "AISA-04");
  assert.ok(card.includes("## AISA-04 · Backend") && card.includes("## Traps"));
  assert.ok(!card.includes("## AISA-05") && !card.includes("## Tasks"));
  const { task } = submitRun(warehouse, "aisa-04", REPORT);
  assert.ok(task.includes("- B1: F1") && task.includes("projects/warehouse-manager") && task.includes("[model] thinks"));
});

test("countVerdicts: found, missed, false and extras; every finding exactly once, defects of this agent", () => {
  const findings = parseReport(REPORT);
  const { outcomes, ...counts } = countVerdicts(backend, findings, VERDICTS);
  assert.equal(outcomes.get("F3")?.outcome, "false");
  assert.deepEqual(counts, { found: ["B1", "B5"], missed: ["B2", "B3", "B4", "B6"], false: 1, extra: 0, acceptable: 0, findings: 3 });
  assert.deepEqual(countVerdicts(backend, findings, VERDICTS), { ...counts, outcomes });
  const bad = (verdicts: unknown[]) => () => countVerdicts(backend, findings, JSON.stringify({ verdicts }));
  assert.throws(bad([{ finding: "F1", outcome: "defect", defects: ["B1"] }]), EvalError); // F2, F3 not judged
  assert.throws(bad([{ finding: "F1", outcome: "defect" }, { finding: "F2", outcome: "extra" }, { finding: "F3", outcome: "false" }]), EvalError);
  assert.throws(bad([{ finding: "F1", outcome: "defect", defects: ["F1"] }, { finding: "F2", outcome: "extra" }, { finding: "F3", outcome: "false" }]), EvalError);
  assert.throws(bad([{ finding: "F9", outcome: "extra" }, { finding: "F1", outcome: "extra" }, { finding: "F2", outcome: "extra" }, { finding: "F3", outcome: "false" }]), EvalError);
  assert.throws(() => countVerdicts(backend, findings, '{"verdicts":[{"finding":"F1","outcome":"found"}]}'), EvalError);
});

test("threshold: Opus's best minus one, no false finding more than Opus's worst", () => {
  const reference = { date: "d", version: "v", defects: 6, runs: [{ model: "opus", effort: "medium", found: 6, false: 0, extra: 3 }, { model: "opus", effort: "medium", found: 5, false: 1, extra: 3 }] };
  assert.equal(threshold(reference, 5, 1)?.holds, true);
  assert.equal(threshold(reference, 4, 0)?.holds, false);
  assert.equal(threshold(reference, 6, 2)?.holds, false);
  assert.equal(threshold(undefined, 6, 0), undefined);
  // F133: an Opus run without the AIgentrica text does not move the bar.
  const without = { ...reference, runs: [...reference.runs, { arm: "without" as const, date: "d2", version: "v2", model: "opus", effort: null, found: 2, false: 3, extra: 0 }] };
  assert.deepEqual(threshold(without, 5, 1), threshold(reference, 5, 1));
  assert.equal(threshold({ ...reference, runs: without.runs.slice(2) }, 6, 0), undefined);
});

test("threshold (F144-15): only the runs of the declared configuration, told from the same family by the date", () => {
  const old = { model: "opus", effort: "medium", found: 6, false: 2, extra: 0 };
  const runs = [old, { ...old, date: "d2", version: "v2", found: 5, false: 0 }, { ...old, date: "d2", version: "v2", effort: "low", found: 6 }, { ...old, model: "haiku", date: "d2", version: "v2", found: 4 }];
  const reference = { date: "d", version: "v", defects: 6, reference: { model: "opus", effort: "medium", date: "d2" }, runs };
  assert.deepEqual(threshold(reference, 4, 0), { holds: true, opusFound: 5, opusFalse: 0, model: "opus", effort: "medium", version: "v2", date: "d2" });
  assert.equal(threshold(reference, 6, 1)?.holds, false);
  assert.equal(threshold({ ...reference, reference: { model: "fable", effort: "high", date: "d2" } }, 6, 0), undefined);
  // Without a declared configuration, every Opus run as before: the efforts differ, so none is named.
  const { reference: _, ...plain } = reference;
  assert.deepEqual(threshold(plain, 5, 2), { holds: true, opusFound: 6, opusFalse: 2, model: "opus", version: "v", date: "d" });
});

test("references.json (F133): a run's arm, date and version are optional and valid when present", () => {
  const runs = Object.values(JSON.parse(readFileSync(join(EXAMPLES_DIR, "cases", "references.json"), "utf8")) as Record<string, { runs: Record<string, unknown>[] }>[]).flatMap((byAgent) => Object.values(byAgent).flatMap((r) => r.runs));
  for (const run of runs) {
    assert.ok(run.arm === undefined || run.arm === "with" || run.arm === "without", JSON.stringify(run));
    for (const key of ["date", "version"]) assert.ok(run[key] === undefined || (typeof run[key] === "string" && run[key] !== ""), JSON.stringify(run));
  }
});

test("start: a fresh copy outside the repository, without the card and without the model in the path", () => {
  const found = findAgent(selectSquad(loadCatalog("en")), "AISA-04")!;
  const base = tmp();
  const a = startRun(warehouse, found, undefined, base);
  const b = startRun(warehouse, found, undefined, base);
  assert.notEqual(a.dir, b.dir);
  assert.ok(existsSync(join(a.dir, "server", "routes", "orders.js")));
  assert.ok(!readdirSync(a.dir).some((name) => name.endsWith(".md") && name !== "README.md"));
  assert.match(a.dir, /aigentrica-eval-\w+$/);
  assert.ok(a.text.includes(backend.task) && a.text.includes('"findings"'));
  assert.throws(() => startRun(warehouse, findAgent(selectSquad(loadCatalog("en")), "AISA-09")!, undefined, base), EvalError);
});

test("judge: the result in ~/.aigentrica/eval/, read back by readResults, with the threshold of the reference", () => {
  const home = tmp();
  const { result, path } = judgeRun(warehouse, "AISA-04", REPORT, VERDICTS, { client: "Claude Code", model: "sonnet", tokens: 1200 }, home, new Date("2026-12-01T10:00:00Z"));
  assert.ok(path.startsWith(join(home, ".aigentrica", "eval")));
  assert.equal(result.holds, false);
  assert.deepEqual(result.reference, { opusFound: 6, opusFalse: 0, model: "opus", effort: "medium", version: "0.19.0", date: "2026-11-27" });
  assert.equal(result.effort, null);
  assert.equal(result.arm, "with");
  // F148 (#49): the result records the language of the run; one saved before F148 reads it as null.
  assert.equal(result.lang, lang);
  const { lang: _lang, ...noLang } = result;
  writeFileSync(join(home, ".aigentrica", "eval", "nolang.json"), JSON.stringify({ ...noLang, date: "2026-11-29T10:00:00.000Z" }));
  assert.equal(readResults(home)[1]?.lang, null);
  rmSync(join(home, ".aigentrica", "eval", "nolang.json"));
  writeFileSync(join(home, ".aigentrica", "eval", "broken.json"), "{");
  assert.deepEqual(readResults(home), [result]);
  // F133: a result saved before F133 has no arm and reads as «with».
  const { arm: _, ...old } = result;
  writeFileSync(join(home, ".aigentrica", "eval", "old.json"), JSON.stringify({ ...old, date: "2026-11-30T10:00:00.000Z" }));
  assert.equal(readResults(home)[1]?.arm, "with");
  writeFileSync(join(home, ".aigentrica", "eval", "old.json"), JSON.stringify({ ...old, arm: "half" }));
  assert.deepEqual(readResults(home), [result]);
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), result);
  assert.deepEqual(readResults(tmp()), []);
});

test("caseDefects (F61): from the cards alone, the same ids as the full cases", () => {
  const defects = caseDefects();
  const full = EVAL_CASES.flatMap((name) => loadCase(name).agents.map((a) => [caseKey(name, a.id), a.defects.map((d) => d.id)] as const));
  assert.deepEqual([...defects].sort(), full.sort());
  assert.equal(defects.size, 33);
});

test("command: 2 on wrong usage, 1 on an unknown case or an unusable report", () => {
  const dir = tmp();
  const report = join(dir, "report.json");
  writeFileSync(report, "not json");
  const quiet = <T>(fn: () => T): T => {
    const write = process.stderr.write;
    process.stderr.write = () => true;
    try {
      return fn();
    } finally {
      process.stderr.write = write;
    }
  };
  assert.equal(quiet(() => runEval([])), 2);
  assert.equal(quiet(() => runEval(["submit", "aisa-warehouse-manager", "AISA-04"])), 2);
  assert.equal(quiet(() => runEval(["start", "nope", "AISA-04"])), 1);
  assert.equal(quiet(() => runEval(["submit", "aisa-warehouse-manager", "AISA-04", report])), 1);
  assert.equal(quiet(() => runEval(["submit", "aisa-warehouse-manager", "AISA-04", join(dir, "missing.json")])), 1);
  assert.equal(quiet(() => runEval(["judge", "aisa-warehouse-manager", "AISA-04", report, report, "--tokens", "x"])), 2);
});

// F62-02: the department task, measured on the union of the tables.
const TEAM_REPORT = JSON.stringify({
  agents: ["AISA-01", "aisa-04", "AISA-07"],
  findings: [
    { id: "F1", agent: "AISA-04", title: "Lost update on the stock", priority: "P0", file: "server/routes/orders.js", where: "POST /", evidence: "stock = $1" },
    { id: "F2", agent: "AISA-07", title: "unit_price is real", priority: "P1", file: "db/migrations/002_orders.sql", evidence: "real vs numeric" },
    { id: "F3", agent: "AISA-07", title: "SET built from keys", priority: "P2", file: "server/routes/products.js", where: "PATCH /:id", evidence: "injection" },
  ],
});
const TEAM_VERDICTS = JSON.stringify({
  verdicts: [
    { finding: "F1", outcome: "defect", defects: ["B1"] },
    { finding: "F2", outcome: "defect", defects: ["D1"] },
    { finding: "F3", outcome: "false", reason: "trap T1" },
  ],
});

test("department: every case has its director's task and the defect ids are unique in the union of the tables", () => {
  const catalog = selectSquad(loadCatalog("en"));
  for (const name of EVAL_CASES) {
    const c = loadCase(name);
    const director = `${name.split("-")[0]!.toUpperCase()}-01`;
    assert.equal(c.department?.id, director);
    const union = c.agents.flatMap((a) => a.defects.map((d) => d.id));
    assert.equal(new Set(union).size, union.length, name);
    const { text } = startRun(c, findAgent(catalog, director)!, undefined, tmp());
    assert.ok(text.includes(c.department!.task) && text.includes('"agents"'), name);
    assert.deepEqual(Object.keys(submitRun(c, director, JSON.stringify({ findings: [] })).matching.candidates), union);
  }
});

test("start leaves out of the copy the folders of later cases, for the specialists too (F144-05)", () => {
  const catalog = selectSquad(loadCatalog("en"));
  for (const name of EVAL_CASES) {
    const c = loadCase(name);
    const project = join(EXAMPLES_DIR, "projects", c.project);
    const { dir } = startRun(c, findAgent(catalog, c.agents[0]!.id)!, undefined, tmp());
    for (const folder of c.leftOut) {
      assert.ok(existsSync(join(project, folder)), `${name}: ${folder} is not in the project`);
      assert.ok(!existsSync(join(dir, folder)), `${name}: ${folder} copied`);
    }
    assert.ok(existsSync(join(dir, "README.md")));
    // No expected defect may live in a folder the copy does not have.
    for (const d of c.agents.flatMap((a) => a.defects)) for (const f of d.files) assert.ok(!c.leftOut.some((folder) => f.startsWith(`${folder}/`)), `${name} ${d.id}: ${f}`);
  }
  assert.deepEqual(warehouse.leftOut, ["architecture", "reviews", "features/reservations"]);
  const { dir } = startRun(warehouse, findAgent(catalog, "AISA-01")!, undefined, tmp());
  assert.ok(existsSync(join(dir, "features", "returns", "README.md")));
});

test("department: the director measures the union of the tables", () => {
  const ids = warehouse.agents.flatMap((a) => a.defects.map((d) => d.id));
  assert.equal(new Set(ids).size, 33);
  const found = findAgent(selectSquad(loadCatalog("en")), "AISA-01")!;
  const { text } = startRun(warehouse, found, undefined, tmp());
  assert.ok(text.includes(warehouse.department!.task) && text.includes('"agents"') && !text.includes(backend.task));
  const card = cardFor(warehouse, "AISA-01");
  assert.ok(card.includes("## AISA-04 · Backend") && card.includes("## AISA-11 · Performance") && !card.includes("Department task") && !card.includes(backend.task));
  assert.ok(!cardFor(warehouse, "AISA-04").includes("Department task"));
  const { task, matching } = submitRun(warehouse, "aisa-01", TEAM_REPORT);
  assert.deepEqual(Object.keys(matching.candidates).length, 33);
  assert.match(task, /department test|prova di reparto/);
  assert.ok(!task.includes('"agent"'));
  // A single agent's report without `agent` on the findings is not a department report.
  assert.throws(() => submitRun(warehouse, "AISA-01", REPORT), EvalError);
});

test("department judge: union counts, team and the counts of each agent; no share", () => {
  const home = tmp();
  const { result } = judgeRun(warehouse, "AISA-01", TEAM_REPORT, TEAM_VERDICTS, { tokens: 90000 }, home, new Date("2026-12-01T10:00:00Z"));
  assert.deepEqual(result.found, ["B1", "D1"]);
  assert.equal(result.missed.length, 31);
  assert.equal(result.false, 1);
  assert.deepEqual(result.team, ["AISA-01", "AISA-04", "AISA-07"]);
  assert.deepEqual(result.byAgent, {
    "AISA-01": { findings: 0, found: [], false: 0 },
    "AISA-04": { findings: 1, found: ["B1"], false: 0 },
    "AISA-07": { findings: 2, found: ["D1"], false: 1 },
  });
  // The F144 runs of the director are the department's reference: the team's coverage minus one, no false finding more.
  assert.equal(result.holds, false);
  assert.deepEqual(result.reference, { opusFound: 33, opusFalse: 0, model: "fable", effort: "high", version: "2.15.1", date: "2026-12-24" });
  assert.deepEqual(readResults(home), [result]);
});

// F133: the same case without the AIgentrica text, on the same model.
test("arm without: start gives only the task and the plain format; judge has no threshold and says so", () => {
  const catalog = selectSquad(loadCatalog("en"));
  const plain = startRun(warehouse, findAgent(catalog, "AISA-04")!, undefined, tmp(), "without").text;
  const withText = startRun(warehouse, findAgent(catalog, "AISA-04")!, undefined, tmp()).text;
  assert.ok(plain.startsWith(backend.task) && plain.includes('"findings"'));
  assert.ok(withText.includes("ANTARES") && !plain.includes("ANTARES") && !plain.includes("AIgentrica"));
  // The director's task without the text: no team to declare, the plain format.
  const director = startRun(warehouse, findAgent(catalog, "AISA-01")!, undefined, tmp(), "without").text;
  assert.ok(director.startsWith(warehouse.department!.task) && !director.includes('"agents"') && !director.includes("SIRIUS"));

  const home = tmp();
  const { result } = judgeRun(warehouse, "AISA-04", REPORT, VERDICTS, { model: "sonnet", arm: "without" }, home, new Date("2026-12-01T10:00:00Z"));
  assert.equal(result.arm, "without");
  assert.equal(result.holds, null);
  assert.equal(result.reference, null);
  assert.deepEqual(result.found, ["B1", "B5"]);
  assert.match(T.eval.result(result, "x"), /without AIgentrica|senza AIgentrica/);

  // Department without the text: a plain report, counted on the union of the tables, no team.
  const { task } = submitRun(warehouse, "AISA-01", REPORT, undefined, "without");
  assert.match(task, /department test|prova di reparto/);
  assert.doesNotMatch(task, /team|squadra/);
  const team = judgeRun(warehouse, "AISA-01", REPORT, VERDICTS, { arm: "without" }, home).result;
  assert.deepEqual([team.found, team.team, team.byAgent, team.holds], [["B1", "B5"], undefined, undefined, null]);
});

test("neutral ids (F133-03): the evaluator sees F1…Fn, judge counts on them and keeps the agent's ids", () => {
  const named = REPORT.replaceAll('"F1"', '"DENEB-01"').replaceAll('"F2"', '"DENEB-02"').replaceAll('"F3"', '"DENEB-03"');
  const { task } = submitRun(warehouse, "AISA-04", named);
  assert.ok(!task.includes("DENEB") && task.includes('"id": "F1"') && task.includes("- B1: F1"));
  const { result } = judgeRun(warehouse, "AISA-04", named, VERDICTS, {}, tmp());
  assert.deepEqual([result.found, result.false], [["B1", "B5"], 1]);
  assert.deepEqual(result.ids, { F1: "DENEB-01", F2: "DENEB-02", F3: "DENEB-03" });
  // Verdicts on the agent's ids are not the evaluator's: an error, as for any unknown finding.
  assert.throws(() => judgeRun(warehouse, "AISA-04", named, VERDICTS.replaceAll('"F', '"DENEB-0'), {}, tmp()), EvalError);
  // Department: the agent of each finding follows the renaming.
  const team = TEAM_REPORT.replace('"F1"', '"X9"').replace('"F2"', '"X1"').replace('"F3"', '"X2"');
  const counted = judgeRun(warehouse, "AISA-01", team, TEAM_VERDICTS, {}, tmp()).result;
  assert.deepEqual(counted.byAgent?.["AISA-07"], { findings: 2, found: ["D1"], false: 1 });
  assert.deepEqual(counted.ids, { F1: "X9", F2: "X1", F3: "X2" });
});

test("arm without: not for the orchestration case; the command checks the arm", () => {
  assert.throws(() => judgeOrchestration("s.jsonl", true, { arm: "without" }, tmp()), (e: Error) => e instanceof EvalError && e.message === T.eval.noWithout);
  const write = process.stderr.write;
  process.stderr.write = () => true;
  try {
    assert.equal(runEval(["start", "aisa-warehouse-manager", "AISA-04", "--arm", "half"]), 2);
    assert.equal(runEval(["start", "orchestration-newsletter", "--arm", "without"]), 1);
  } finally {
    process.stderr.write = write;
  }
});

test("orchestration: only a .jsonl in ~/.claude/projects, C1–C6 counted, C7 declared, the agents in order", () => {
  const home = tmp();
  const dir = join(home, ".claude", "projects", "-tmp-newsletter");
  mkdirSync(dir, { recursive: true });
  const use = (id: string, name: string, input: object = {}) => JSON.stringify({ type: "assistant", message: { id, content: [{ type: "tool_use", name, input }] } });
  const session = join(dir, "s.jsonl");
  writeFileSync(
    session,
    [use("1", "mcp__aigentrica__list_agents"), use("2", "mcp__aigentrica__agent", { id: "AIBPD-01" }), use("3", "mcp__aigentrica__agent", { id: "aipca-01" }), use("4", "mcp__aigentrica__ask_user"), use("5", "mcp__aigentrica__agent", { id: "AISA-04" })].join("\n"),
  );
  const { result, details } = judgeOrchestration(session, true, { model: "opus" }, home, new Date("2026-12-01T10:00:00Z"));
  assert.equal(result.holds, false);
  assert.deepEqual(result.missed, ["C3"]);
  assert.equal(result.findings, 7);
  assert.deepEqual(result.team, ["AIBPD-01", "AIPCA-01", "AISA-04"]);
  assert.equal(details.length, 7);
  assert.equal(judgeOrchestration(session, false, {}, home).result.missed.at(-1), "C7");
  assert.equal(readResults(home).length, 2);
  const outside = join(home, "s.jsonl");
  writeFileSync(outside, "");
  assert.throws(() => judgeOrchestration(outside, true, {}, home), EvalError);
  writeFileSync(join(dir, "s.txt"), "");
  assert.throws(() => judgeOrchestration(join(dir, "s.txt"), true, {}, home), EvalError);
  assert.throws(() => judgeOrchestration(join(dir, "..", "..", "..", "s.jsonl"), true, {}, home), EvalError);
  assert.throws(() => judgeOrchestration(join(dir, "missing.jsonl"), true, {}, home), EvalError);
});
