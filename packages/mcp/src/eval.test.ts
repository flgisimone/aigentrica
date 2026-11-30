import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadCatalog } from "./catalog.ts";
import {
  anonymous,
  cardFor,
  countVerdicts,
  EVAL_CASES,
  EvalError,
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

test("the five cases: one per department, every agent with task, defects, places and an Opus reference of the same size", () => {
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
      assert.ok(reference.runs.some((r) => r.model === "opus"), `${name} ${agent.id}: Opus reference`);
    }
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
  const counts = countVerdicts(backend, findings, VERDICTS);
  assert.deepEqual(counts, { found: ["B1", "B5"], missed: ["B2", "B3", "B4", "B6"], false: 1, extra: 0, acceptable: 0, findings: 3 });
  assert.deepEqual(countVerdicts(backend, findings, VERDICTS), counts);
  const bad = (verdicts: unknown[]) => () => countVerdicts(backend, findings, JSON.stringify({ verdicts }));
  assert.throws(bad([{ finding: "F1", outcome: "defect", defects: ["B1"] }]), EvalError); // F2, F3 not judged
  assert.throws(bad([{ finding: "F1", outcome: "defect" }, { finding: "F2", outcome: "extra" }, { finding: "F3", outcome: "false" }]), EvalError);
  assert.throws(bad([{ finding: "F1", outcome: "defect", defects: ["F1"] }, { finding: "F2", outcome: "extra" }, { finding: "F3", outcome: "false" }]), EvalError);
  assert.throws(bad([{ finding: "F9", outcome: "extra" }, { finding: "F1", outcome: "extra" }, { finding: "F2", outcome: "extra" }, { finding: "F3", outcome: "false" }]), EvalError);
  assert.throws(() => countVerdicts(backend, findings, '{"verdicts":[{"finding":"F1","outcome":"found"}]}'), EvalError);
});

test("threshold: Opus's best minus one, no false finding more than Opus's worst", () => {
  const reference = { date: "d", version: "v", defects: 6, runs: [{ model: "opus", effort: "medium", found: 6, false: 0, extra: 3 }, { model: "opus", effort: "medium", found: 5, false: 1, extra: 3 }] };
  const counts = (found: number, f: number) => ({ found: Array.from({ length: found }, (_, i) => `B${i}`), missed: [], false: f, extra: 0, acceptable: 0, findings: found });
  assert.equal(threshold(reference, counts(5, 1))?.holds, true);
  assert.equal(threshold(reference, counts(4, 0))?.holds, false);
  assert.equal(threshold(reference, counts(6, 2))?.holds, false);
  assert.equal(threshold(undefined, counts(6, 0)), undefined);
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
  assert.deepEqual(result.reference, { opusFound: 6, opusFalse: 0, version: "0.19.0", date: "2026-11-27" });
  assert.equal(result.effort, null);
  writeFileSync(join(home, ".aigentrica", "eval", "broken.json"), "{");
  assert.deepEqual(readResults(home), [result]);
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), result);
  assert.deepEqual(readResults(tmp()), []);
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
