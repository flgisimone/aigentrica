// Pure logic of the panel page (F66-14): agent status, groups, map, findings, usage, address.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  alerts,
  readiness,
  callsOf,
  chain,
  change,
  countByPriority,
  FINDING_FILTERS,
  openFindings,
  sourceCounts,
  evalKey,
  armComparisons,
  evalSeries,
  evalShare,
  events,
  findFinding,
  findingKey,
  optionCounts,
  weeks,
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
  type Activity,
  type CatalogEntry,
  type EvalResult,
  type Finding,
  type PanelState,
  type PlanPhase,
  type TaskState,
  type PanelQuestion,
} from "./model.ts";
import { byState, citedFindings, filterTasks, isAllInFile, lanes, phaseGroup, phaseSteps, planTasks, progress, searchPhases, taskCounts } from "./model.ts";
import { asker, conversation, decisionRows, filterDecisions, projectState, sessionSource, sessionStart, unreadCount, usedDepartments, waitingElsewhere, type AnsweredQuestion, type PanelGlobal } from "./model.ts";
import { groupOf, href, parseHash, parseInspect, withInspect, agentTab, AGENT_TABS, GROUPS, TOP_VIEWS, VIEWS } from "./route.ts";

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
const question: PanelQuestion = { id: "q", askedAt: "", header: "", question: "?", options: [], multiple: false, project: "p", session: "s" };

const state = (extra: Partial<PanelState> = {}): PanelState => ({
  project: { name: "p", git: null, code: null, codeNotice: null, phases: [], openPhase: null, findings: [], notice: null, root: "/p", problems: [], contradictions: [] },
  questions: [],
  answered: [],
  activity,
  subagents: [],
  update: null,
  noAgent: false,
  version: "1.9.0",
  history: { on: true, path: "~/.aigentrica/history/", days: 90, sessions: 50 },
  planAt: 0,
  source: null,
  designAt: 0,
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

test("graph: one row per department, one node per turn of an agent, arrows only forward (F77-05, F86)", () => {
  // AISA-01 → AISA-02 → AIWDA-03 → AISA-02 → AISA-02 → AISA-05
  const calls = chain([call("AISA-05", 6), call("AISA-02", 5), call("AISA-02", 4, { report: "done" }), call("AIWDA-03", 3, { report: "done" }), call("AISA-02", 2), call("AISA-01", 1)]);
  const g = graph(calls);
  // Rows: AIBPD 0, AICA 1, AIPCA 2, AISA 3, AIWDA 4. AISA-02 comes back after AIWDA-03: a new turn further right, with
  // its two consecutive calls in one node.
  assert.equal(g.columns, 5);
  assert.deepEqual(g.nodes.map((n) => [n.last.id, n.col, n.row, n.count]), [
    ["AISA-01", 0, 3, 1],
    ["AISA-02", 1, 3, 1],
    ["AIWDA-03", 2, 4, 1],
    ["AISA-02", 3, 3, 2],
    ["AISA-05", 4, 3, 1],
  ]);
  assert.deepEqual(g.edges.map((e) => `${e.from}>${e.to}`), ["0 AISA-01>1 AISA-02", "1 AISA-02>2 AIWDA-03", "2 AIWDA-03>3 AISA-02", "3 AISA-02>4 AISA-05"]);
  // The same agent twice in a row is not a handoff.
  assert.deepEqual(g.handoffs.map((h) => `${h.from.n}>${h.to.n}`), ["1>2", "2>3", "3>4", "5>6"]);
  // «Hide the finished»: the turns of the reported agent go, the remaining ones join.
  const hidden = graph(calls, true);
  assert.deepEqual(hidden.nodes.map((n) => [n.last.id, n.col, n.count]), [["AISA-01", 0, 1], ["AISA-02", 1, 3], ["AISA-05", 2, 1]]);
  assert.deepEqual(hidden.handoffs.map((h) => `${h.from.n}>${h.to.n}`), ["1>2", "5>6"]);
  assert.deepEqual(graph([]), { columns: 0, nodes: [], edges: [], handoffs: [] });
});

test("alerts list the notices (F66-IA-08)", () => {
  const s = state({ questions: [question], update: "9.9.9", project: { ...state().project, problems: ["a:1"], contradictions: [] } });
  assert.deepEqual(alerts(s).map((a) => a.kind), ["update", "error"]);
});

test("phases, priorities and findings: completed status, reason, filters, groups (F66-IA-06)", () => {
  assert.equal(isCompleted({ status: "completata (0.10.0)" }), true);
  assert.equal(isCompleted({ status: "in progress" }), false);
  assert.deepEqual(splitPriority("P1 — base"), ["P1", "base"]);
  assert.deepEqual(splitPriority("high"), ["high", ""]);
  const f = (id: string, priority: string, source: string, department: string | null = "AISA"): Finding => ({ id, title: id, priority, department, source, status: null, state: "open" });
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
  assert.equal(AGENT_TABS[0], "map", "the graph is the first tab (F145-16)");
  assert.deepEqual(["", "nope", "map", "directory", "timeline", "subagents"].map(agentTab), ["map", "map", "map", "directory", "timeline", "subagents"]);
  assert.equal(agentTab("departments"), "directory", "the F66 tab leads to the catalog (F77, D1)");
});

test("route since F76: new views, the addresses of 1.12, groups and the inspector in the address (F76-IA-01, F76-IA-03)", () => {
  assert.equal(parseHash("#/activity?kind=report").view, "activity");
  assert.equal(parseHash("#/system").view, "system");
  for (const old of ["", "#/", "#/agents/map", "#/plan", "#/findings", "#/quality", "#/usage"]) assert.notEqual(parseHash(old).view, undefined);
  assert.equal(parseHash("#/agents/map").sub, "map", "1.12 addresses keep their sub-view");
  assert.deepEqual([...GROUPS.flatMap((g) => g.views), ...TOP_VIEWS].sort(), VIEWS.filter((v) => v !== "system" && v !== "workspace" && v !== "prototypes").sort(), "every view but System, the Workspace (F140-06) and the old studio address (F153-09) once, in a group or in the top bar");
  assert.equal(groupOf("system"), null, "System is a button of the top bar (F118-05)");
  assert.deepEqual(TOP_VIEWS.map(groupOf), [null, null], "Usage and Measurements too (F145-17)");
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
  const findings = (["P0", "P1", "P2", ""] as const).map((priority, i) => ({ id: `R-${i}`, title: "t", priority, department: null, source: "F1", status: null, state: "open" as const }));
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

test("findings explorer (F78-03, F172): keys for the inspector, search, status and source filters, counts per option", () => {
  const f = (id: string, source: string, state: Finding["state"], priority = "P2", title = id): Finding => ({ id, title, priority, department: "AISA", source, status: null, state });
  const all = [
    f("", "F1", "open", "P1", "Lento"),
    f("SEC-01", "2026-12-01-x/sec.json", "duplicate"),
    f("", "F1", "completed", "P3", "Altro"),
    f("SEC-01", "2026-12-02-y/sec.json", "open", "P1"),
    f("UX-01", "2026-12-02-y/design.json", "not_planned"),
    f("F12-R1", "F12", "open"),
  ];
  assert.deepEqual(all.slice(0, 4).map((x) => findingKey(x, all)), ["F1~1", "2026-12-01-x/sec.json~SEC-01", "F1~2", "2026-12-02-y/sec.json~SEC-01"]);
  assert.equal(findFinding(all, "F1~2"), all[2], "the position counts the closed ones too, so it does not move");
  assert.equal(findFinding(all, "2026-12-02-y/sec.json~SEC-01"), all[3], "the same id in two audits");
  assert.equal(findFinding(all, "SEC-01"), all[1], "a bare id of 1.14 finds the first");
  assert.equal(findFinding(all, "F9~1"), undefined);
  assert.deepEqual(filterFindings(all, { q: "lent" }).map((x) => x.title), ["Lento"]);
  assert.deepEqual(filterFindings(all, { source: "2026-12-02-y" }).map((x) => x.id), ["SEC-01", "UX-01"], "an audit is its folder, not one of its files");
  assert.deepEqual(filterFindings(all, { source: "F1" }).map((x) => x.title), ["Lento", "Altro"], "F1 is not F12");
  assert.deepEqual(filterFindings(all, { status: "open" }).map((x) => x.id), ["", "SEC-01", "F12-R1"]);
  assert.equal(filterFindings(all, { status: "all" }).length, 6);
  const filter = { q: "", dept: "", prio: "P1", status: "open", source: "" } as const;
  assert.deepEqual(optionCounts(all, { ...filter, prio: "" }, "status", FINDING_FILTERS), { "": 6, open: 3, completed: 1, not_planned: 1, duplicate: 1, all: 6 });
  assert.deepEqual(optionCounts(all, filter, "prio", ["P1", "P2", "P3"]), { "": 3, P1: 2, P2: 1, P3: 0 }, "a filter's own value does not narrow its counts");
  assert.deepEqual(Object.entries(sourceCounts(all, { ...filter, prio: "" })), [["", 3], ["F12", 1], ["F1", 1], ["2026-12-02-y", 1]], "phases first, the most recent on top; only sources with something to show");
  assert.deepEqual(sourceCounts(all, { ...filter, status: "duplicate", source: "F12", prio: "" }), { "": 1, F12: 0, "2026-12-01-x": 1 }, "the chosen one stays, even with nothing");
});

test("one row for a finding of a phase and an audit (F172-06): found under both sources, counted once in all", () => {
  const f: Finding = { id: "SEC-01", title: "t", priority: "P1", department: "AICA", source: "2026-12-01-x/sec.json", status: "open", state: "open", phases: ["F5"] };
  assert.deepEqual(["F5", "2026-12-01-x", "F6"].map((source) => filterFindings([f], { source }).length), [1, 1, 0]);
  assert.deepEqual(sourceCounts([f], { q: "", dept: "", prio: "", status: "open", source: "" }), { "": 1, F5: 1, "2026-12-01-x": 1 });
});

test("counts (F172): only the open findings ask for attention", () => {
  const f = (id: string, state: Finding["state"], priority = "P0"): Finding => ({ id, title: id, priority, department: null, source: "F1", status: null, state });
  const all = [f("F1-R1", "open"), f("F1-R2", "completed"), f("F1-R3", "not_planned", "P1"), f("F1-R4", "duplicate")];
  assert.deepEqual(openFindings(all).map((x) => x.id), ["F1-R1"]);
  assert.equal(countByPriority(all).P0, 1);
  assert.equal(sessionMetrics(state({ project: { ...state().project, findings: all } })).critical, 1);
  assert.deepEqual(citedFindings({ task: "chiude F1-R1 e F1-R2" }, all).map((x) => x.id), ["F1-R1"], "a task lists the open ones it cites");
});

test("weeks (F78-05): last 7 days against the 7 before, input and output apart, the 14 days with zeros", () => {
  const totals = (input: number, output: number) => ({ totalInput: input, output }) as never;
  const byDay = [
    { key: "2026-11-17", totals: totals(1000, 1000) },
    { key: "2026-11-18", totals: totals(100, 10) },
    { key: "2026-11-24", totals: totals(50, 5) },
    { key: "2026-11-25", totals: totals(200, 20) },
    { key: "2026-12-01", totals: totals(300, 30) },
  ];
  const w = weeks(byDay, new Date(2026, 11, 1, 12));
  assert.deepEqual(w.current, { input: 500, output: 50, total: 550 });
  assert.deepEqual(w.previous, { input: 150, output: 15, total: 165 }, "11-17 is outside the 14 days");
  assert.equal(w.days.length, 14);
  assert.deepEqual([w.days[0]!.key, w.days[13]!.key], ["2026-11-18", "2026-12-01"]);
  assert.deepEqual(w.days.filter((d) => d.current).length, 7);
  assert.equal(w.days[1]!.total, 0);
  assert.equal(change(550, 165)!.toFixed(2), "2.33");
  assert.equal(change(10, 0), null, "nothing before: no change");
});

test("eval series (F78-06): by case and agent, oldest first, last against the one before", () => {
  const r = (date: string, kase: string, agent: string, found: number, missed: number) =>
    ({ date, case: kase, agent, found: Array.from({ length: found }, (_, i) => `D${i}`), missed: Array.from({ length: missed }, (_, i) => `M${i}`) }) as unknown as EvalResult;
  const results = [r("2026-12-01T08:00:00Z", "turnio", "AIBPD-01", 3, 2), r("2026-11-30T08:00:00Z", "turnio", "AIBPD-01", 2, 3), r("2026-11-29T08:00:00Z", "warehouse", "AISA-01", 4, 0)];
  const series = evalSeries(results);
  assert.deepEqual(series.map((s) => [s.key, s.runs.length]), [["turnio~AIBPD-01", 2], ["warehouse~AISA-01", 1]]);
  assert.equal(series[0]!.last.date, "2026-12-01T08:00:00Z");
  assert.equal(series[0]!.previous!.date, "2026-11-30T08:00:00Z");
  assert.equal(series[1]!.previous, undefined);
  assert.equal(evalShare(series[0]!.last), 0.6);
  assert.equal(evalShare(r("x", "c", "a", 0, 0)), null);
  assert.equal(evalKey(series[1]!.last), "2026-11-29T08:00:00Z~warehouse~AISA-01");
  assert.deepEqual(parseInspect(`eval:${evalKey(series[1]!.last)}`), { kind: "eval", id: "2026-11-29T08:00:00Z~warehouse~AISA-01" });
});

test("with and without (F133): grouped by case, agent, model and effort; won, tied and lost on separate ranges; extra tokens as a range", () => {
  const r = (date: string, arm: "with" | "without", found: number, falseFindings: number, tokens: number | null, model = "sonnet", agent = "AISA-04") =>
    ({ date, case: "aisa-warehouse-manager", agent, arm, model, effort: null, version: "2.12.4", lang: "it", tokens, false: falseFindings, found: Array.from({ length: found }, (_, i) => `D${i}`), missed: [] }) as unknown as EvalResult;
  const results = [
    // won: every run with beats every run without (5 found against at most 4; 5 = 5 with fewer false)
    r("2026-12-01T08:00:00Z", "with", 5, 0, 110),
    r("2026-12-01T09:00:00Z", "with", 6, 0, 130),
    r("2026-12-01T10:00:00Z", "without", 4, 1, 100),
    r("2026-12-01T11:00:00Z", "without", 3, 0, 100),
    // tied: the ranges overlap
    r("2026-12-02T08:00:00Z", "with", 5, 0, 200, "opus"),
    r("2026-12-02T09:00:00Z", "with", 3, 0, null, "opus"),
    r("2026-12-02T10:00:00Z", "without", 4, 0, 250, "opus"),
    r("2026-12-02T11:00:00Z", "without", 4, 0, null, "opus"),
    // lost: same found, more false
    r("2026-12-03T08:00:00Z", "with", 4, 2, null, "haiku"),
    r("2026-12-03T08:30:00Z", "with", 4, 3, null, "haiku"),
    r("2026-12-03T09:00:00Z", "without", 4, 1, null, "haiku"),
    r("2026-12-03T09:30:00Z", "without", 4, 1, null, "haiku"),
    // only «with»: not a comparison; only «without»: incomplete
    r("2026-12-04T08:00:00Z", "with", 4, 0, null, "sonnet", "AISA-07"),
    r("2026-12-05T08:00:00Z", "without", 4, 0, null, "sonnet", "AISA-10"),
    { ...r("2026-12-06T08:00:00Z", "without", 4, 0, null), case: "orchestration-newsletter" } as EvalResult,
  ];
  const c = armComparisons(results);
  assert.deepEqual(c.rows.map((x) => [x.subject.agent, x.subject.model, x.outcome]), [
    ["AISA-10", "sonnet", "incomplete"],
    ["AISA-04", "haiku", "lost"],
    ["AISA-04", "opus", "tied"],
    ["AISA-04", "sonnet", "won"],
  ]);
  assert.deepEqual([c.won, c.tied, c.lost], [1, 1, 1]);
  const sonnet = c.rows.at(-1)!;
  assert.deepEqual([sonnet.with!.found, sonnet.with!.false, sonnet.with!.runs, sonnet.without!.found, sonnet.without!.tokens], [[5, 6], [0, 0], 2, [3, 4], [100, 100]]);
  assert.equal(sonnet.extraTokens!.toFixed(2), "0.20");
  // Tokens only from the runs that declare them: opus with 200 against 250.
  assert.equal(c.rows[2]!.extraTokens!.toFixed(2), "-0.20");
  assert.deepEqual(c.extraTokens!.map((x) => x.toFixed(2)), ["-0.20", "0.20"]);
  assert.equal(c.tokenCases, 2);
  assert.equal(c.rows[0]!.with, null);
  // The «without» runs are a series of their own; a result before F133 (no arm) is «with».
  const { arm: _, ...old } = r("2026-11-30T08:00:00Z", "with", 4, 0, null) as EvalResult & { arm?: string };
  assert.deepEqual(evalSeries([...results.slice(0, 4), old as EvalResult]).map((s) => [s.key, s.runs.length]), [["aisa-warehouse-manager~AISA-04~without", 2], ["aisa-warehouse-manager~AISA-04", 3]]);
  assert.deepEqual(armComparisons([]), { rows: [], won: 0, tied: 0, lost: 0, extraTokens: null, tokenCases: 0 });
});

test("with and without (F148, #50 #49): fewer than two runs in an arm is insufficient; version and language split the comparison", () => {
  const r = (date: string, arm: "with" | "without", found: number, version = "2.12.4", lang: string | null = "it") =>
    ({ date, case: "aisa-warehouse-manager", agent: "AISA-04", arm, model: "sonnet", effort: null, version, ...(lang ? { lang } : {}), tokens: null, false: 0, found: Array.from({ length: found }, (_, i) => `D${i}`), missed: [] }) as unknown as EvalResult;
  // One run per arm would have been «won» before #50.
  const one = armComparisons([r("2026-12-01T08:00:00Z", "with", 5), r("2026-12-01T09:00:00Z", "without", 3)]);
  assert.deepEqual(one.rows.map((x) => [x.outcome, x.with!.runs, x.without!.runs]), [["insufficient", 1, 1]]);
  assert.deepEqual([one.won, one.tied, one.lost], [0, 0, 0]);
  // Two runs «with» on 2.12.4 and two «without» on 2.12.3: not the same comparison (#49).
  const versions = armComparisons([r("2026-12-02T08:00:00Z", "with", 5), r("2026-12-02T08:30:00Z", "with", 5), r("2026-12-02T09:00:00Z", "without", 3, "2.12.3"), r("2026-12-02T09:30:00Z", "without", 3, "2.12.3")]);
  assert.deepEqual(versions.rows.map((x) => [x.subject.version, x.outcome]), [["2.12.3", "incomplete"]]);
  // The same in two languages, and an old result without language read as unknown.
  const langs = armComparisons([
    r("2026-12-03T08:00:00Z", "with", 5),
    r("2026-12-03T08:30:00Z", "with", 5),
    r("2026-12-03T09:00:00Z", "without", 3),
    r("2026-12-03T09:30:00Z", "without", 3),
    r("2026-12-03T10:00:00Z", "without", 3, "2.12.4", "en"),
    r("2026-12-03T11:00:00Z", "without", 3, "2.12.4", null),
  ]);
  assert.deepEqual(langs.rows.map((x) => [x.subject.lang, x.outcome]), [[null, "incomplete"], ["en", "incomplete"], ["it", "won"]]);
});

test("projects (F80): tasks of every phase, progress without cancelled, filters, Kanban columns and lanes, cited findings", () => {
  const task = (id: string, state: TaskState, departments: string[] = [], agents: string[] = [], text = "x") => ({
    id,
    task: text,
    priority: id.endsWith("1") ? "P1 — why" : "P2",
    done: state === "done",
    state,
    departments,
    agents,
    dependsOn: null,
    blockedBy: [],
    evidence: false,
    at: { file: "plan/x.md" },
  });
  const phase = (id: string, status: string, tasks: ReturnType<typeof task>[] | null): PlanPhase => ({
    id,
    file: tasks ? `${id}.md` : null,
    summary: id,
    status,
    detail: tasks && { id, title: id, goal: "", issue: null, status, tasks, criteria: [] },
  });
  const plan = [
    phase("F1", "completata (1.0.0)", [task("F1-01", "done"), task("F1-02", "cancelled")]),
    phase("F2", "in corso", [task("F2-01", "blocked", ["AISA", "AIWDA"], ["AIWDA-03"], "filtri, vedi SEC-01 e non SEC-010"), task("F2-02", "todo")]),
    phase("F3", "da fare", null),
  ];
  const all = planTasks(plan);
  assert.deepEqual(all.map((x) => `${x.phase}:${x.id}`), ["F1:F1-01", "F1:F1-02", "F2:F2-01", "F2:F2-02"]);
  assert.deepEqual(progress(plan[0]!.detail!.tasks), { done: 1, total: 1 }, "cancelled counts in neither");
  assert.deepEqual(filterTasks(all, { prio: "P1" }).map((x) => x.id), ["F1-01", "F2-01"], "priority by its code, not the reason");
  assert.deepEqual(filterTasks(all, { dept: "AIWDA", state: "blocked" }).map((x) => x.id), ["F2-01"]);
  assert.deepEqual(filterTasks(all, { q: "aiwda-03" }).map((x) => x.id), ["F2-01"], "search finds agents");
  assert.deepEqual(filterTasks(all, { phase: "F1" }).length, 2);
  assert.deepEqual(filterTasks(all, { state: "open" }).map((x) => x.id), ["F2-01", "F2-02"], "open: neither done nor cancelled (F167)");
  assert.deepEqual(taskCounts(all, { dept: "AISA", state: "done" }, "state", ["open", "done"]), { "": 1, open: 1, done: 0 }, "the filter counted is left out, the others stay");
  assert.equal(new Set(planTasks([plan[0]!, { ...plan[1]!, detail: { ...plan[1]!.detail!, tasks: [task("F2-01", "todo"), task("F2-01", "todo")] } }]).map((x) => x.key)).size, 4, "an id written twice has two keys");
  // F171: the badge only where some tasks are issues; a phase all in the file says it once.
  const inFile = (id: string) => ({ ...task(id, "todo"), onlyInFile: true as const });
  const marks = (tasks: ReturnType<typeof task>[]) => planTasks([phase("F4", "in corso", tasks)]).map((x) => x.marked);
  assert.deepEqual(marks([task("F4-01", "done"), inFile("F4-02")]), [false, true]);
  assert.deepEqual(marks([inFile("F4-01"), inFile("F4-02")]), [false, false]);
  assert.deepEqual([isAllInFile([inFile("F4-01")]), isAllInFile([{}, inFile("F4-02")]), isAllInFile([])], [true, false, false]);
  assert.deepEqual(byState(all).map((c) => [c.state, c.items.length]), [["todo", 1], ["inProgress", 0], ["blocked", 1], ["inReview", 0], ["done", 1], ["cancelled", 1]]);
  assert.deepEqual(lanes(all, "phase").map((l) => [l.key, l.items.length]), [["F1", 2], ["F2", 2]]);
  assert.deepEqual(lanes(all, "dept").map((l) => [l.key, l.items.length]), [["AISA", 1], ["AIWDA", 1], ["", 3]], "two departments, two lanes; none last");
  assert.deepEqual(lanes(all, "").map((l) => l.items.length), [4]);
  const finding = (id: string) => ({ id, title: id, priority: "P1", department: null, source: "a/b.json", status: null, state: "open" as const });
  assert.deepEqual(citedFindings(all[2]!, [finding("SEC-01"), finding("SEC-1"), finding("")]).map((f) => f.id), ["SEC-01"], "whole ids only, phase findings never");
  assert.deepEqual(plan.map((p) => phaseGroup(p, "F9")), ["completed", "open", "next"]);
  assert.equal(phaseGroup({ id: "F3", status: "da fare" }, "F3"), "open", "the server's open phase");
});

test("Plan's navigation (F167): first six, dots, last three, the phase shown between two dots; ten or fewer are all there", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `F${i}`);
  const row = (n: number, shown?: string, head?: number, tail?: number) => phaseSteps(ids(n), shown, head, tail).map((s) => ("id" in s ? s.id : `${s.from}…${s.to}`)).join(" ");
  assert.equal(row(0), "");
  assert.equal(row(1, "F0"), "F0");
  assert.equal(row(10, "F4"), "F0 F1 F2 F3 F4 F5 F6 F7 F8 F9");
  assert.equal(row(10, "F4", 2, 2), row(10), "on a phone too: the row wraps");
  assert.equal(row(11, "F10"), "F0 F1 F2 F3 F4 F5 F6…F7 F8 F9 F10");
  assert.equal(row(11, "F6"), "F0 F1 F2 F3 F4 F5 F6 F7 F8 F9 F10", "a single missing phase is shown, not dots");
  assert.equal(row(167, "F166"), "F0 F1 F2 F3 F4 F5 F6…F163 F164 F165 F166");
  assert.equal(row(167, "F80"), "F0 F1 F2 F3 F4 F5 F6…F79 F80 F81…F163 F164 F165 F166");
  assert.equal(row(167, "F6"), "F0 F1 F2 F3 F4 F5 F6 F7…F163 F164 F165 F166");
  assert.equal(row(167, "F80", 2, 2), "F0 F1 F2…F79 F80 F81…F164 F165 F166");
  assert.equal(row(167), "F0 F1 F2 F3 F4 F5 F6…F163 F164 F165 F166", "no phase in progress: none added");
  assert.equal(row(167, "F900"), row(167));
});

test("the phase selector (F167): in progress first, then the latest; the number wins over the text", () => {
  const phases = ["Base", "Città", "Ordini del 2080"].map((summary, i) => ({ id: `F${i}`, summary })).concat({ id: "F80", summary: "Pagamenti" }, { id: "F180", summary: "Resi" });
  const find = (q: string, open?: string) => searchPhases(phases, q, open).map((p) => p.id);
  assert.deepEqual(find("", "F1"), ["F1", "F180", "F80", "F2", "F0"]);
  assert.deepEqual(find(""), ["F180", "F80", "F2", "F1", "F0"]);
  assert.deepEqual(find("80", "F1"), ["F80", "F180", "F2"]);
  assert.deepEqual(find(" f80 "), ["F80"]);
  assert.deepEqual(find("citta"), ["F1"], "accents and case do not count");
  assert.deepEqual(find("900"), []);
});

test("cowork (F81): conversation oldest first, answers after their question, channels by department and agent, unread", () => {
  const answered: AnsweredQuestion = { ...question, id: "a", askedAt: "2026-12-01T10:02:30.000Z", answer: { choices: ["B"], note: "ok" }, answeredAt: "2026-12-01T10:03:30.000Z" };
  const open = { ...question, id: "o", askedAt: "2026-12-01T10:04:30.000Z" };
  const src = sessionSource({
    activity: [call("AIWDA-03", 4), call("AISA-02", 2, { report: "done", reportedAt: "2026-12-01T10:03:00.000Z" }), call("AISA-01", 1)],
    questions: [open],
    answered: [answered],
  });
  const all = conversation(src);
  assert.deepEqual(
    all.map((m) => [m.kind, m.call?.id ?? null, m.time.slice(11, 19)]),
    [
      ["task", "AISA-01", "10:01:00"],
      ["task", "AISA-02", "10:02:00"],
      ["question", "AISA-02", "10:02:30"],
      ["report", "AISA-02", "10:03:00"],
      ["answer", "AISA-02", "10:03:30"],
      ["task", "AIWDA-03", "10:04:00"],
      ["question", "AIWDA-03", "10:04:30"],
    ],
  );
  assert.equal(new Set(all.map((m) => m.key)).size, all.length, "stable unique keys");
  assert.deepEqual(conversation(src, { dept: "AIWDA" }).map((m) => m.kind), ["task", "question"]);
  assert.deepEqual(conversation(src, { agent: "AISA-02" }).map((m) => m.kind), ["task", "question", "report", "answer"]);
  assert.deepEqual(usedDepartments(activity), ["AISA", "AIWDA"], "catalogue order, only those used");
  assert.equal(unreadCount(all, ""), all.length);
  assert.equal(unreadCount(all, "2026-12-01T10:03:30.000Z"), 2);
  // A past session: an unanswered question has no answer message.
  assert.deepEqual(conversation({ activity: [], questions: [{ ...question, askedAt: "2026-12-01T09:00:00.000Z" }] }).map((m) => [m.kind, m.call]), [["question", undefined]]);
});

test("decision log (F81-06): proposals, README rows with the replacement linked, session answers, filters", () => {
  const rows = decisionRows(
    {
      decisions: [
        { topic: "Stack", decision: "Node", reason: "F0", status: "sostituita da «Runtime»", state: "superseded", supersededBy: "Runtime" },
        { topic: "Runtime", decision: "Bun", reason: "F3", status: "accettata", state: "accepted", supersededBy: null },
        { topic: "Old", decision: "x", reason: "", status: "superseded by «Missing»", state: "superseded", supersededBy: "Missing" },
      ],
      proposals: { phase: "F2", items: ["Nomi dei canali"] },
    },
    [{ ...question, id: "a", header: "Canali", question: "Quali?", askedAt: "t0", answer: { choices: ["Due voci"], note: "" }, answeredAt: "t1" }],
  );
  assert.deepEqual(
    rows.map((r) => [r.state, r.topic, r.replacedBy]),
    [
      ["proposed", "Nomi dei canali", null],
      ["superseded", "Stack", "d1"],
      ["accepted", "Runtime", null],
      ["superseded", "Old", null],
      ["answered", "Canali", null],
    ],
  );
  assert.equal(rows[4]!.decision, "Due voci");
  assert.equal(rows[0]!.phase, "F2");
  assert.deepEqual(filterDecisions(rows, { state: "superseded" }).map((r) => r.topic), ["Stack", "Old"]);
  assert.deepEqual(filterDecisions(rows, { q: "bun" }).map((r) => r.topic), ["Runtime"]);
  assert.equal(groupOf("conversation"), "cowork");
  assert.equal(parseHash("#/conversation/AISA").sub, "AISA");
  assert.equal(parseHash("#/decisions?state=accepted").view, "decisions");
});

test("search: case and accents ignored, matches marked on the original text (F86-03)", async () => {
  const { found, matchParts, searchMessages } = await import("./model.ts");
  assert.ok(found("Perché il Grafo", "perche"));
  assert.ok(found("anything", "  "));
  assert.ok(!found("Grafo", "graph"));
  assert.deepEqual(matchParts("Perché sì, perché", "PERCHE"), [
    { text: "Perché", hit: true },
    { text: " sì, ", hit: false },
    { text: "perché", hit: true },
  ]);
  assert.deepEqual(matchParts("testo", ""), [{ text: "testo", hit: false }]);
  const messages = conversation({ activity: [call("AISA-05", 1, { task: "Fix the graph", report: "done" }), call("AIWDA-03", 2, { task: "Review" })], questions: [] });
  assert.deepEqual(searchMessages(messages, "graph").map((m) => m.key.split(" ")[0]), ["task"]);
  assert.equal(searchMessages(messages, "aiwda").length, 1, "by department");
  assert.equal(searchMessages(messages, "AISA-05").length, 2, "by agent id: task and report");
});

test("readiness (F96-05): the same rule as the server, only for a task «to do» in a backlog with the «Dipende da» column", () => {
  assert.equal(readiness({ state: "todo", dependsOn: null, blockedBy: [] }), null);
  assert.equal(readiness({ state: "todo", dependsOn: [], blockedBy: [] }), "ready");
  assert.equal(readiness({ state: "todo", dependsOn: ["F1-01"], blockedBy: ["F1-01"] }), "blocked");
  assert.equal(readiness({ state: "blocked", dependsOn: ["F1-01"], blockedBy: ["F1-01"] }), null);
});

test("projectState (F140-06): the chosen project's live sessions together, its questions only, null without its files", () => {
  const base = state();
  const global: PanelGlobal = {
    version: "2.7.0",
    startedAt: "2026-12-30T08:12:00.000Z",
    update: null,
    restart: null,
    history: base.history,
    registry: "ok",
    otherSessions: [],
    projects: [],
    unregistered: [],
    questions: [question, { ...question, id: "q2", project: "other" }],
    unknown: false,
    current: {
      id: "p",
      name: "p",
      missing: false,
      denied: false,
      sessions: [
        { session: "s2", startedAt: "2026-12-01T10:02:00.000Z", packageVersion: "2.7.0", activity: [call("AISA-05", 4)] },
        { session: "s1", startedAt: "2026-12-01T10:00:00.000Z", packageVersion: "2.7.0", activity: [call("AISA-02", 5), call("AISA-01", 1)] },
      ],
      subagents: [],
      project: base.project,
      planAt: 1,
      source: null,
      designAt: 2,
      noAgent: false,
    },
  };
  const s = projectState(global)!;
  assert.deepEqual(s.activity.map((a) => [a.id, a.session]), [["AISA-02", "s1"], ["AISA-05", "s2"], ["AISA-01", "s1"]], "most recent first, across sessions");
  assert.deepEqual(s.questions.map((q) => q.id), ["q"]);
  assert.equal(projectState({ ...global, current: { ...global.current!, missing: true, project: null } }), null);
  assert.equal(projectState({ ...global, current: null }), null);
});

test("F168 (R31): who asks is the agent its session called last before the question, never one of another session", () => {
  const live = [
    { session: "s1", startedAt: "2026-12-01T10:00:00.000Z", packageVersion: "2.24.0", activity: [call("AISA-05", 9), call("AISA-02", 3), call("AISA-01", 1)] },
    { session: "s2", startedAt: "2026-12-01T10:02:00.000Z", packageVersion: "2.24.0", activity: [call("AIWDA-03", 4)] },
  ];
  const at = (session: string, minute: number) => ({ session, askedAt: `2026-12-01T10:0${minute}:30.000Z` });
  assert.equal(asker(at("s1", 5), live), live[0]!.activity[1]!.codeName);
  assert.equal(asker(at("s2", 5), live), live[1]!.activity[0]!.codeName);
  assert.equal(asker(at("s1", 0), live), "", "asked before any call");
  assert.equal(asker(at("s3", 5), live), "", "a folder not registered: its sessions are not read");
  assert.equal(sessionStart("20261227T100500Z-1a2b3c4d"), "2026-12-27T10:05:00Z");
});

test("F168 (R63): the selector counts the questions of the other projects and of the folders not registered", () => {
  const project = (id: string, questions: number) => ({ id, name: id, missing: false, questions, sessions: 1, lang: null });
  const panel = { projects: [project("a", 2), project("b", 1)], unregistered: [{ project: "c", name: "c", root: "/c", session: "s", questions: 4, sessions: 1 }] };
  assert.equal(waitingElsewhere(panel, "a"), 5);
  assert.equal(waitingElsewhere(panel, "c"), 3, "«New project»: the folder being prepared is not elsewhere");
  assert.equal(waitingElsewhere(panel, ""), 7, "the Workspace: all of them");
  assert.equal(waitingElsewhere(null, "a"), 0);
});

test("#88: with calls in the same millisecond, a report stays before the call of the agent that came next", () => {
  const time = "2026-12-01T10:00:00.000Z";
  const at = (id: string, report?: string) => ({ ...call(id, 1), time, ...(report ? { report, reportedAt: time } : {}) });
  // The most recent first, as the server gives them.
  const activity = [at("AISA-08"), at("AISA-05", "done"), at("AISA-01", "go")];
  const asked = { ...question, askedAt: time };
  const order = ["AISA-01 task", "AISA-01 report", "AISA-05 task", "AISA-05 report", "AISA-08 task", "AISA-08 question"];
  assert.deepEqual(conversation({ activity, questions: [asked] }).map((m) => `${m.call!.id} ${m.kind}`), order);
  assert.deepEqual(events({ activity, questions: [asked] }).map((e) => `${e.call!.id} ${e.kind.replace("call", "task")}`), order.toReversed());
});
