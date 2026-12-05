// Pure logic of the panel page (F66-14): agent status, groups, map, ratings to give, findings, usage, address.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  alerts,
  attention,
  callsOf,
  chain,
  countByPriority,
  events,
  filterFindings,
  groupFindings,
  inlineParts,
  isCompleted,
  directory,
  filterDirectory,
  graph,
  latestByAgent,
  optionLabel,
  recentTokens,
  sessionMetrics,
  shortSession,
  splitPriority,
  toRate,
  type Activity,
  type CatalogEntry,
  type Finding,
  type PanelState,
  type Question,
} from "./model.ts";
import { groupOf, href, parseHash, parseInspect, pick, withInspect, AGENT_TABS, GROUPS, VIEWS } from "./route.ts";

const call = (id: string, minute: number, extra: Partial<Activity> = {}): Activity => ({
  time: `2026-12-01T10:${String(minute).padStart(2, "0")}:00.000Z`,
  id,
  codeName: id,
  role: "role",
  department: id.split("-")[0]!,
  director: id.endsWith("-01"),
  task: "task",
  ...extra,
});
// The server keeps the most recent first.
const activity = [call("AISA-05", 4), call("AIWDA-03", 3, { report: "done" }), call("AISA-02", 2, { report: "done" }), call("AISA-01", 1)];
const question: Question = { id: "q", askedAt: "", header: "", question: "?", options: [], multiple: false };

const state = (extra: Partial<PanelState> = {}): PanelState => ({
  project: { name: "p", git: null, code: null, codeNotice: null, phases: [], openPhase: null, findings: [], notice: null, problems: [], contradictions: [] },
  questions: [],
  activity,
  subagents: [],
  rating: { notice: "", maxComment: 1000, rated: [] },
  update: null,
  noAgent: false,
  version: "1.9.0",
  ...extra,
});

test("chain: session order and one explicit status per call (F66-UX-01)", () => {
  const calls = chain(activity);
  assert.deepEqual(
    calls.map((c) => [c.id, c.n, c.status]),
    [
      ["AISA-01", 1, "coordinating"],
      ["AISA-02", 2, "reported"],
      ["AIWDA-03", 3, "reported"],
      ["AISA-05", 4, "working"],
    ],
  );
  assert.equal(chain(activity, [question]).at(-1)!.status, "waiting");
  // The director whose department is no longer the active one did not send a report.
  assert.equal(chain([call("AIWDA-03", 2), call("AISA-01", 1)])[0]!.status, "silent");
  assert.deepEqual(chain([]), []);
});

test("callsOf: the calls of one agent, the most recent first", () => {
  const calls = chain([call("AISA-02", 4), call("AIWDA-03", 3), call("AISA-02", 2), call("AISA-01", 1)]);
  assert.deepEqual(callsOf(calls, "AISA-02").map((c) => c.n), [4, 2]);
});

const entry = (id: string, codeName: string, role = "role"): CatalogEntry => ({
  id,
  codeName: `${id} · ${codeName}`,
  role,
  department: id.split("-")[0]!,
  director: id.endsWith("-01"),
  model: "inherit",
  team: true,
});
const catalog = [entry("AISA-01", "SIRIUS", "CTO"), entry("AISA-02", "ALTAIR", "Architect"), entry("AISA-05", "VEGA"), entry("AIWDA-01", "DENEB"), entry("AIWDA-03", "ANTARES", "UX Designer")];

test("directory: every catalogue agent with the status of its last call, filters and sorts (F77-02)", () => {
  const rows = directory(catalog, chain([call("AISA-02", 5), ...activity]));
  assert.deepEqual(
    rows.map((r) => [r.agent.id, r.count, r.status]),
    [
      ["AISA-01", 1, "coordinating"],
      ["AISA-02", 2, "working"],
      ["AISA-05", 1, "silent"],
      ["AIWDA-01", 0, "never"],
      ["AIWDA-03", 1, "reported"],
    ],
  );
  const ids = (f: Partial<{ q: string; dept: string; status: string; sort: string }>) =>
    filterDirectory(rows, { q: "", dept: "", status: "", sort: "catalog", ...f }).map((r) => r.agent.id);
  assert.deepEqual(ids({ dept: "AIWDA" }), ["AIWDA-01", "AIWDA-03"]);
  assert.deepEqual(ids({ status: "used" }), ["AISA-01", "AISA-02", "AISA-05", "AIWDA-03"]);
  assert.deepEqual(ids({ status: "active" }), ["AISA-01", "AISA-02"], "the director who coordinates too");
  assert.deepEqual(ids({ status: "never" }), ["AIWDA-01"]);
  assert.deepEqual(ids({ q: "altair" }), ["AISA-02"], "the code name");
  assert.deepEqual(ids({ q: "ux " }), ["AIWDA-03"], "the role");
  assert.deepEqual(ids({ q: "aisa-0" }), ["AISA-01", "AISA-02", "AISA-05"], "the id");
  assert.deepEqual(ids({ sort: "name" }), ["AISA-02", "AIWDA-03", "AIWDA-01", "AISA-01", "AISA-05"]);
  assert.deepEqual(ids({ sort: "recent" }), ["AISA-02", "AISA-05", "AIWDA-03", "AISA-01", "AIWDA-01"], "never-called last");
  assert.deepEqual(ids({ dept: "AIBPD" }), []);
});

test("graph: departments in order of entry, one node per agent, edges only between consecutive calls (F77-05)", () => {
  // AISA-01 → AISA-02 → AIWDA-03 → AISA-02 → AISA-02 → AISA-05
  const calls = chain([call("AISA-05", 6), call("AISA-02", 5), call("AISA-02", 4, { report: "done" }), call("AIWDA-03", 3, { report: "done" }), call("AISA-02", 2), call("AISA-01", 1)]);
  const g = graph(calls);
  assert.deepEqual(g.columns, ["AISA", "AIWDA"]);
  assert.deepEqual(g.nodes.map((n) => [n.id, n.col, n.row, n.count]), [
    ["AISA-01", 0, 0, 1],
    ["AISA-02", 0, 1, 3],
    ["AIWDA-03", 1, 0, 1],
    ["AISA-05", 0, 2, 1],
  ]);
  assert.deepEqual(g.edges, [
    { from: "AISA-01", to: "AISA-02", count: 1 },
    { from: "AISA-02", to: "AIWDA-03", count: 1 },
    { from: "AIWDA-03", to: "AISA-02", count: 1 },
    { from: "AISA-02", to: "AISA-05", count: 1 },
  ]);
  // The same agent twice in a row is not a handoff.
  assert.deepEqual(g.handoffs.map((h) => `${h.from.n}>${h.to.n}`), ["1>2", "2>3", "3>4", "5>6"]);
  // Repeated pairs make one edge with its count.
  const back = graph(chain([call("AIWDA-03", 4), call("AISA-02", 3), call("AIWDA-03", 2), call("AISA-02", 1)]));
  assert.deepEqual(back.edges, [
    { from: "AISA-02", to: "AIWDA-03", count: 2 },
    { from: "AIWDA-03", to: "AISA-02", count: 1 },
  ]);
  // «Hide the finished»: the reported agent goes with its edges, the rest is packed.
  const hidden = graph(calls, true);
  assert.deepEqual(hidden.columns, ["AISA"]);
  assert.deepEqual(hidden.nodes.map((n) => [n.id, n.row]), [["AISA-01", 0], ["AISA-02", 1], ["AISA-05", 2]]);
  assert.deepEqual(hidden.handoffs.map((h) => `${h.from.n}>${h.to.n}`), ["1>2", "5>6"]);
  assert.deepEqual(graph([]), { columns: [], nodes: [], edges: [], handoffs: [] });
});

test("toRate: not rated, with a report or no longer active; nothing with ratings off (F66-UX-03)", () => {
  assert.deepEqual(toRate(state()).map((c) => c.id), ["AISA-01", "AISA-02", "AIWDA-03"]);
  assert.deepEqual(toRate(state({ rating: { notice: "", maxComment: 1000, rated: ["AISA-02"] } })).map((c) => c.id), ["AISA-01", "AIWDA-03"]);
  assert.deepEqual(toRate(state({ rating: null })), []);
  const reported = [call("AISA-05", 4, { report: "done" })];
  assert.deepEqual(toRate(state({ activity: reported })).map((c) => c.id), ["AISA-05"]);
});

test("alerts and attention count questions, ratings to give and notices (F66-IA-08)", () => {
  const s = state({ questions: [question], update: "9.9.9", project: { ...state().project, problems: ["a:1"], contradictions: [] } });
  assert.deepEqual(alerts(s).map((a) => a.kind), ["update", "error"]);
  assert.deepEqual(attention(s), { questions: 1, ratings: 3, alerts: 2, total: 6 });
  assert.equal(attention(state({ rating: null, activity: [] })).total, 0);
});

test("phases, priorities and findings: completed status, reason, filters, groups (F66-IA-06)", () => {
  assert.equal(isCompleted({ status: "completata (0.10.0)" }), true);
  assert.equal(isCompleted({ status: "in progress" }), false);
  assert.deepEqual(splitPriority("P1 — base"), ["P1", "base"]);
  assert.deepEqual(splitPriority("high"), ["high", ""]);
  const f = (id: string, priority: string, source: string, department: string | null = "AISA"): Finding => ({ id, title: id, priority, department, source, status: null });
  const findings = [f("a", "P2", "2026-11-20-x/design.json", "AIWDA"), f("b", "P2", "F1"), f("c", "", "F1"), f("d", "P0", "F2")];
  assert.deepEqual(countByPriority(findings), { P0: 1, P1: 0, P2: 2, P3: 0, "": 1 });
  assert.deepEqual(filterFindings(findings, { dept: "AISA", prio: "", source: "F1" }).map((x) => x.id), ["b", "c"]);
  assert.deepEqual(groupFindings(findings).map((g) => [g.priority, g.items.map((x) => x.id)]), [["P0", ["d"]], ["P2", ["b", "a"]], ["", ["c"]]]);
});

test("inlineParts, optionLabel, shortSession", () => {
  assert.deepEqual(inlineParts("**Run** `npm test` in [docs](x)"), [
    { code: false, text: "Run " },
    { code: true, text: "npm test" },
    { code: false, text: " in docs" },
  ]);
  assert.deepEqual(optionLabel("In F1 (Recommended)"), { text: "In F1", recommended: true });
  assert.deepEqual(optionLabel("In F2"), { text: "In F2", recommended: false });
  assert.equal(shortSession("00000003-0000-4000-8000-000000000000"), "00000003");
  assert.equal(shortSession("main"), "main");
});

test("recentTokens: today and the last 7 days, today included", () => {
  const totals = (n: number) => ({ totalInput: n, output: 0 }) as never;
  const byDay = [
    { key: "2026-11-24", totals: totals(1) },
    { key: "2026-11-25", totals: totals(10) },
    { key: "2026-12-01", totals: totals(100) },
  ];
  assert.deepEqual(recentTokens(byDay, new Date(2026, 11, 1, 12)), { today: 100, week: 110 });
});

test("route: view, sub-view and filters in the hash (F66-IA-09)", () => {
  const r = parseHash("#/findings?prio=P1&dept=AISA");
  assert.equal(r.view, "findings");
  assert.equal(r.params.get("prio"), "P1");
  assert.deepEqual([parseHash("#/agents/map").view, parseHash("#/agents/map").sub], ["agents", "map"]);
  assert.equal(parseHash("").view, "overview");
  assert.equal(parseHash("#session").view, "overview");
  assert.equal(href("findings", "", { prio: "P1", dept: "" }), "#/findings?prio=P1");
  assert.equal(href("overview"), "#/");
  assert.equal(pick("map", AGENT_TABS), "map");
  assert.equal(pick("nope", AGENT_TABS), "directory");
  assert.equal(pick("departments", AGENT_TABS), "directory", "the F66 tab leads to the catalog (F77, D1)");
});

test("route since F76: new views, the addresses of 1.12, groups and the inspector in the address (F76-IA-01, F76-IA-03)", () => {
  assert.equal(parseHash("#/activity?kind=report").view, "activity");
  assert.equal(parseHash("#/system").view, "system");
  for (const old of ["", "#/", "#/agents/map", "#/plan", "#/findings", "#/quality", "#/usage"]) assert.notEqual(parseHash(old).view, undefined);
  assert.equal(parseHash("#/agents/map").sub, "map", "1.12 addresses keep their sub-view");
  assert.deepEqual(GROUPS.flatMap((g) => g.views).sort(), [...VIEWS].sort(), "every view in exactly one group");
  assert.equal(groupOf("overview"), "session");
  assert.equal(groupOf("findings"), "project");
  assert.deepEqual(parseInspect("agent:AISA-02"), { kind: "agent", id: "AISA-02" });
  assert.deepEqual(parseInspect("call:AISA-02@2026-12-01T10:02:00.000Z"), { kind: "call", id: "AISA-02@2026-12-01T10:02:00.000Z" });
  assert.equal(parseInspect("nope:x"), null);
  assert.equal(parseInspect(null), null);
  const r = parseHash("#/findings?prio=P1");
  const open = withInspect(r, { kind: "finding", id: "F66-IA-01" });
  assert.equal(open, "#/findings?prio=P1&inspect=finding%3AF66-IA-01");
  assert.deepEqual(parseInspect(parseHash(open).params.get("inspect")), { kind: "finding", id: "F66-IA-01" });
  assert.equal(withInspect(parseHash(open), null), "#/findings?prio=P1", "closing keeps view and filters");
});

test("latestByAgent and sessionMetrics: one count per agent, from the state (F76-05)", () => {
  const twice = [call("AISA-02", 5), ...activity];
  assert.deepEqual(
    latestByAgent(chain(twice)).map((c) => [c.id, c.n]),
    [["AISA-02", 5], ["AISA-05", 4], ["AIWDA-03", 3], ["AISA-01", 1]],
  );
  const findings = (["P0", "P1", "P2", ""] as const).map((priority, i) => ({ id: `R-${i}`, title: "t", priority, department: null, source: "F1", status: null }));
  const m = sessionMetrics(state({ questions: [question], project: { ...state().project, findings } }));
  assert.deepEqual(m, { used: 4, working: 1, waiting: 1, silent: 0, questions: 1, critical: 2 }, "the director coordinating counts as working");
  assert.deepEqual(sessionMetrics(state()), { used: 4, working: 2, waiting: 0, silent: 0, questions: 0, critical: 0 });
});

test("events: calls, reports by reportedAt (or the call time), questions with the agent before them, latest first (F76-06)", () => {
  const list = events({
    activity: [call("AISA-05", 4), call("AISA-02", 2, { report: "done", reportedAt: "2026-12-01T10:03:00.000Z" }), call("AISA-01", 1, { report: "old server" })],
    questions: [{ ...question, askedAt: "2026-12-01T10:04:30.000Z" }],
  });
  assert.deepEqual(
    list.map((e) => [e.kind, e.call?.id ?? null, e.time.slice(11, 19)]),
    [
      ["question", "AISA-05", "10:04:30"],
      ["call", "AISA-05", "10:04:00"],
      ["report", "AISA-02", "10:03:00"],
      ["call", "AISA-02", "10:02:00"],
      ["report", "AISA-01", "10:01:00"],
      ["call", "AISA-01", "10:01:00"],
    ],
  );
  assert.equal(new Set(list.map((e) => e.key)).size, list.length, "stable unique keys");
  const early = events({ activity: [call("AISA-01", 5)], questions: [{ ...question, askedAt: "2026-12-01T09:00:00.000Z" }] });
  assert.equal(early.find((e) => e.kind === "question")!.call, undefined, "a question before any call has no agent");
});
