// Defences of the local panel and a full round with a real MCP client: ask_user, answer from the page, result to the client.
// The browser does not open: the server runs with an empty PATH, so open/xdg-open are not found (error ignored).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { after, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { clientWriter, STITCH_URL, type Run } from "./client-config.ts";
import { saveBrief, storeRevision } from "./design.ts";
import { openHistory } from "./history.ts";
import { VERSION } from "./prompt.ts";
import { keepActivity, pageFiles, parseAnswer, parseRate, planTouchedAfter, startPanel, type RateInput } from "./panel.ts";
import { T } from "./texts/index.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-panel-")));
const repo = realpathSync(join(import.meta.dirname, "..", "..", ".."));
after(() => rmSync(root, { recursive: true, force: true }));

interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** HTTP request with free headers (fetch does not let Host change). */
function call(url: string, options: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request(url, { method: options.method ?? "GET", headers: options.headers }, (res) => {
      let body = "";
      res.on("data", (chunk: Buffer) => (body += chunk.toString()));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end(options.body);
  });
}

/** Opens the session with the token and returns the cookie. */
async function login(url: string): Promise<string> {
  const reply = await call(url);
  assert.equal(reply.status, 303);
  const setCookie = reply.headers["set-cookie"]![0]!;
  assert.match(setCookie, /HttpOnly; SameSite=Strict; Path=\//);
  return setCookie.split(";")[0]!;
}

const question = {
  header: "Strada",
  question: "Quale strada?",
  options: [
    { label: "A (Consigliata)", description: "La prima." },
    { label: "B", description: "La seconda." },
  ],
  multiple: false,
};

test("parseAnswer accepts only labels of the question, a single one if the choice is single", () => {
  assert.deepEqual(parseAnswer(question, { choices: ["B"], note: " ok " }), { choices: ["B"], note: "ok" });
  assert.deepEqual(parseAnswer(question, { choices: [], note: "Nessuna delle due" }), { choices: [], note: "Nessuna delle due" });
  assert.equal(parseAnswer(question, { choices: ["C"] }), null);
  assert.equal(parseAnswer(question, { choices: ["A (Consigliata)", "B"] }), null);
  assert.equal(parseAnswer(question, { choices: [] }), null);
  assert.equal(parseAnswer(question, { choices: "B" }), null);
  assert.equal(parseAnswer(question, { choices: ["B"], note: "x".repeat(2001) }), null);
  assert.deepEqual(parseAnswer({ ...question, multiple: true }, { choices: ["B", "B", "A (Consigliata)"] })?.choices, ["B", "A (Consigliata)"]);
});

test("parseRate: agente usato, voto intero 1–5, commento fino a 1000 caratteri, casella booleana", () => {
  const used = new Set(["AISA-02"]);
  assert.deepEqual(parseRate(used, { agentId: "AISA-02", rating: 5, comment: " ok ", publish: true }), { agentId: "AISA-02", rating: 5, comment: "ok", publish: true });
  assert.deepEqual(parseRate(used, { agentId: "AISA-02", rating: 1 }), { agentId: "AISA-02", rating: 1, comment: "", publish: false });
  for (const body of [
    { agentId: "AISA-03", rating: 3 },
    { agentId: "AISA-02", rating: 0 },
    { agentId: "AISA-02", rating: 6 },
    { agentId: "AISA-02", rating: 2.5 },
    { agentId: "AISA-02", rating: "3" },
    { agentId: "AISA-02", rating: 3, comment: "x".repeat(1001) },
    { agentId: "AISA-02", rating: 3, publish: "sì" },
    null,
  ]) {
    assert.equal(parseRate(used, body), null, JSON.stringify(body));
  }
});

test("ratings in the panel: state, defences and sending with the server's ratings", async () => {
  const sent: RateInput[] = [];
  const shared: string[] = [];
  const rated = new Set<string>();
  const shareRow = { key: "a".repeat(64), day: "2026-11-18", agent: "AISA-02", model: "opus" as const, effort: "medium", input: 1, output: 2, cacheRead: 3, cacheWrite: 4 };
  const evalRow = {
    key: "b".repeat(64),
    day: "2026-11-30",
    case: "aisa-warehouse-manager" as const,
    agent: "AISA-04",
    model: "sonnet" as const,
    effort: "predefinito" as const,
    client: "claude-code" as const,
    version: "1.4.0",
    defects: 6,
    found: ["B1"],
    false: 0,
    extra: 1,
    acceptable: 0,
  };
  const panel = await startPanel(root, {
    isRated: (id) => rated.has(id),
    rate: async (input) => {
      sent.push(input);
      rated.add(input.agentId);
      return { ok: true, usageId: "00000000-0000-4000-8000-000000000000" };
    },
    previewShare: async () => ({ code: "0123abcd", payload: { mcpVersion: "0.7.0", rows: [shareRow] }, omitted: 0 }),
    previewEvalShare: () => ({ code: "4567cdef", payload: { mcpVersion: "1.4.0", results: [evalRow] }, omitted: 0 }),
    confirmShare: async (code) => {
      shared.push(code);
      return { ok: true, rows: 1, kind: "totals" };
    },
  });
  const base = new URL(panel.url).origin;
  try {
    const cookie = await login(panel.url);
    const state = async () => JSON.parse((await call(`${base}/api/state`, { headers: { Cookie: cookie } })).body);
    panel.record({ id: "AISA-02", codeName: "AISA-02 · ALTAIR", role: "Senior Software Architect", department: "AISA", director: false, task: "" });
    assert.match((await state()).rating.notice, /note-legali#valutazioni/);
    assert.deepEqual((await state()).rating.rated, []);
    const json = { Cookie: cookie, Origin: base, "Content-Type": "application/json" };
    const rate = (headers: Record<string, string>, body: unknown) => call(`${base}/api/rate`, { method: "POST", headers, body: JSON.stringify(body) });
    const good = { agentId: "AISA-02", rating: 4, comment: "Chiaro", publish: false };
    assert.equal((await rate({ ...json, Origin: "http://evil.example" }, good)).status, 403);
    assert.equal((await rate({ ...json, "Content-Type": "text/plain" }, good)).status, 415);
    assert.equal((await rate(json, { ...good, agentId: "AISA-03" })).status, 400, "agent not used");
    assert.equal(sent.length, 0);
    const ok = await rate(json, good);
    assert.equal(ok.status, 200);
    assert.equal(JSON.parse(ok.body).usageId, "00000000-0000-4000-8000-000000000000");
    assert.deepEqual(sent, [good]);
    assert.deepEqual((await state()).rating.rated, ["AISA-02"]);

    // Token totals (F27): the preview gives rows and code, the confirmation sends only the code.
    const share = (path: string, headers: Record<string, string>, body: unknown) => call(`${base}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
    assert.equal((await share("/api/share/preview", { ...json, Origin: "http://evil.example" }, {})).status, 403);
    const preview = JSON.parse((await share("/api/share/preview", json, {})).body);
    assert.deepEqual(preview.rows, [shareRow]);
    const evalPreview = JSON.parse((await share("/api/share/preview", json, { what: "measurements" })).body);
    assert.deepEqual(evalPreview.rows, [evalRow]);
    assert.equal(evalPreview.code, "4567cdef");
    assert.equal(preview.code, "0123abcd");
    assert.match(preview.notice, /note-legali#consumo/);
    assert.equal((await share("/api/share", json, { code: "<script>" })).status, 400);
    assert.equal(shared.length, 0);
    assert.equal((await share("/api/share", json, { code: "0123abcd" })).status, 200);
    assert.deepEqual(shared, ["0123abcd"]);
  } finally {
    await panel.close();
  }
  const without = await startPanel(root);
  try {
    const cookie = await login(without.url);
    const origin = new URL(without.url).origin;
    const empty = JSON.parse((await call(`${origin}/api/state`, { headers: { Cookie: cookie } })).body);
    assert.equal(empty.rating, null);
    assert.equal(empty.update, null);
    const headers = { Cookie: cookie, Origin: origin, "Content-Type": "application/json" };
    assert.equal((await call(`${origin}/api/rate`, { method: "POST", headers, body: "{}" })).status, 404, "without ratings the route does not exist");
    assert.equal((await call(`${origin}/api/share/preview`, { method: "POST", headers, body: "{}" })).status, 404, "né quella dei totali");
  } finally {
    await without.close();
  }
});

test("new version notice in the state, for the banner (F23)", async () => {
  const panel = await startPanel(root, undefined, () => "È uscita la versione 9.9.9 di AIgentrica.");
  try {
    const cookie = await login(panel.url);
    const state = JSON.parse((await call(`${new URL(panel.url).origin}/api/state`, { headers: { Cookie: cookie } })).body);
    assert.equal(state.update, "È uscita la versione 9.9.9 di AIgentrica.");
    assert.equal(state.version, VERSION, "the server version for the header (F46-04)");
  } finally {
    await panel.close();
  }
});

test("Claude Code configuration (F118-04): scopes only in the state, defences, key never sent back", async () => {
  const key = "SENTINEL-KEY-0123456789";
  const servers = { user: { aigentrica: { command: "npx", args: ["-y", "@aigentrica/mcp@2.0.0"] } } as Record<string, unknown>, project: {}, local: {} };
  const calls: string[][] = [];
  const run: Run = async (command, args) => {
    calls.push([command, ...args]);
    return { status: 0, stdout: key, stderr: key };
  };
  const panel = await startPanel(root, undefined, undefined, undefined, [], undefined, { latest: () => "9.9.9", kind: "npx", servers: () => servers, writer: clientWriter(run) });
  try {
    const origin = new URL(panel.url).origin;
    const cookie = await login(panel.url);
    const json = { Cookie: cookie, Origin: origin, "Content-Type": "application/json" };
    const client = await call(`${origin}/api/client`, { headers: { Cookie: cookie } });
    assert.deepEqual(JSON.parse(client.body), { stitch: null, upgrade: { latest: "9.9.9", kind: "npx", scope: "user", writable: true }, notice: T.design.notice.question });

    const post = (path: string, headers: Record<string, string>, body: unknown) => call(`${origin}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
    assert.equal((await post("/api/client/stitch", { ...json, Origin: "http://evil.example" }, { key })).status, 403);
    assert.equal((await post("/api/client/stitch", { Origin: origin, "Content-Type": "application/json" }, { key })).status, 403);
    assert.equal((await post("/api/client/stitch", { ...json, "Content-Type": "text/plain" }, { key })).status, 415);
    assert.equal((await post("/api/client/stitch", json, { key: `${key}\r\nX: 1` })).status, 400);
    assert.equal(calls.length, 0, "nothing written before the defences pass");

    const added = await post("/api/client/stitch", json, { key });
    assert.equal(added.status, 200);
    assert.deepEqual(JSON.parse(added.body), { ok: true, scope: "user" });
    assert.ok(!added.body.includes(key), "the key is not sent back, nor claude's output");
    assert.deepEqual(JSON.parse(calls[0]![4]!), { type: "http", url: STITCH_URL, headers: { "X-Goog-Api-Key": key } });

    servers.user.stitch = { type: "http", url: STITCH_URL, headers: { "X-Goog-Api-Key": key } };
    const state = await call(`${origin}/api/client`, { headers: { Cookie: cookie } });
    assert.equal(JSON.parse(state.body).stitch, "user");
    assert.ok(!state.body.includes(key), "the state gives the scope, never the headers");
    assert.equal((await post("/api/client/stitch", json, { key })).status, 409);

    const upgraded = await post("/api/client/upgrade", json, { version: "6.6.6" });
    assert.deepEqual(JSON.parse(upgraded.body), { ok: true, scope: "user" });
    assert.ok(calls.at(-1)![4]!.includes("@aigentrica/mcp@9.9.9"), "the version is the registry's, not the request's");
  } finally {
    await panel.close();
  }
  const without = await startPanel(root);
  try {
    const cookie = await login(without.url);
    assert.equal((await call(`${new URL(without.url).origin}/api/client`, { headers: { Cookie: cookie } })).status, 404);
  } finally {
    await without.close();
  }
});

test("Claude Code subagents in the state, apart from the server's agents (F34-06)", async () => {
  const run = { time: "2026-11-22T10:00:00.000Z", type: "design-ux-writer", description: "Testi del modulo", finished: false, recognized: true };
  const panel = await startPanel(root, undefined, undefined, async () => [run]);
  try {
    const cookie = await login(panel.url);
    const state = JSON.parse((await call(`${new URL(panel.url).origin}/api/state`, { headers: { Cookie: cookie } })).body);
    assert.deepEqual(state.subagents, [run]);
    assert.deepEqual(state.activity, []);
  } finally {
    await panel.close();
  }
});

test("plan/ without agents notice (F39-02): plan/ changed after start and no agent; it disappears with the first agent", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-noagent-")));
  mkdirSync(join(dir, "plan"));
  writeFileSync(join(dir, "plan", "README.md"), "# Piano\n");
  utimesSync(join(dir, "plan", "README.md"), new Date(0), new Date(0));
  assert.equal(planTouchedAfter(join(dir, "manca"), 0), false, "without plan/");
  const panel = await startPanel(dir);
  try {
    const cookie = await login(panel.url);
    const state = async () => JSON.parse((await call(`${new URL(panel.url).origin}/api/state`, { headers: { Cookie: cookie } })).body);
    assert.equal((await state()).noAgent, false, "plan/ unchanged since before the start");
    writeFileSync(join(dir, "plan", "01-fase.md"), "# F1\n");
    utimesSync(join(dir, "plan", "01-fase.md"), new Date(), new Date(Date.now() + 1000));
    assert.equal((await state()).noAgent, true);
    panel.record({ id: "AISA-01", codeName: "AISA-01 · SIRIUS", role: "CTO", department: "AISA · Software", director: true, task: "Fase" });
    assert.equal((await state()).noAgent, false, "with an agent loaded");
  } finally {
    await panel.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("report (report tool): on the agent's last call, only for loaded agents; whole task", async () => {
  const panel = await startPanel(root);
  try {
    const cookie = await login(panel.url);
    const state = async () => JSON.parse((await call(`${new URL(panel.url).origin}/api/state`, { headers: { Cookie: cookie } })).body);
    const task = `Prima riga\n${"x".repeat(500)}`;
    assert.equal(panel.report("AISA-02", "Fatto."), false, "agent not loaded");
    panel.record({ id: "AISA-02", codeName: "AISA-02 · ALTAIR", role: "Architect", department: "AISA · Software", director: false, task });
    panel.record({ id: "AISA-08", codeName: "AISA-08 · DENEB", role: "QA", department: "AISA · Software", director: false, task: "Test" });
    panel.record({ id: "AISA-02", codeName: "AISA-02 · ALTAIR", role: "Architect", department: "AISA · Software", director: false, task: "Di nuovo" });
    assert.equal(panel.report("AISA-02", "Confini rivisti.\nNessun rilievo."), true);
    const { activity } = await state();
    assert.deepEqual(activity.map((a: { id: string; report?: string }) => [a.id, a.report ?? null]), [["AISA-02", "Confini rivisti.\nNessun rilievo."], ["AISA-08", null], ["AISA-02", null]]);
    assert.equal(activity[2].task, task, "compito intero");
    assert.ok(activity[0].reportedAt >= activity[0].time, "ora del resoconto (F76-06)");
    assert.equal(activity[1].reportedAt, undefined);
  } finally {
    await panel.close();
  }
});

test("session history (F82): events written, earlier sessions read with the cookie only, id never a path, state says on/off", async () => {
  const home = mkdtempSync(join(tmpdir(), "aigentrica-panel-home-"));
  const agent = { id: "AISA-02", codeName: "AISA-02 · ALTAIR", role: "Architect", department: "AISA · Software", director: false };
  try {
    // A first session: a call, its report, a question and its answer.
    const first = openHistory(root, home, new Date("2026-12-04T10:00:00Z"));
    const before = await startPanel(root, undefined, undefined, undefined, [], first);
    before.record({ ...agent, task: "Disegna" });
    before.report("AISA-02", "Fatto.");
    const asked = before.ask(question, new AbortController().signal);
    const cookie1 = await login(before.url);
    const origin1 = new URL(before.url).origin;
    const [q] = JSON.parse((await call(`${origin1}/api/state`, { headers: { Cookie: cookie1 } })).body).questions;
    await call(`${origin1}/api/answer`, { method: "POST", headers: { Cookie: cookie1, Origin: origin1, "Content-Type": "application/json" }, body: JSON.stringify({ id: q.id, choices: ["B"], note: "" }) });
    await asked;
    await first.flush();
    await before.close();

    // The next session lists the first one and reads it back.
    const panel = await startPanel(root, undefined, undefined, undefined, [], openHistory(root, home));
    try {
      const origin = new URL(panel.url).origin;
      assert.equal((await call(`${origin}/api/history`)).status, 403, "no cookie");
      const cookie = await login(panel.url);
      const get = (path: string) => call(`${origin}${path}`, { headers: { Cookie: cookie } });
      const state = JSON.parse((await get("/api/state")).body);
      assert.deepEqual(state.history, { on: true, path: "~/.aigentrica/history/", days: 90, sessions: 50 });
      const sessions = JSON.parse((await get("/api/history")).body);
      assert.equal(sessions.length, 1);
      assert.equal(sessions[0].calls, 1);
      const session = JSON.parse((await get(`/api/history/session?id=${sessions[0].id}`)).body);
      assert.deepEqual(session.activity.map((a: { task: string; report?: string }) => [a.task, a.report]), [["Disegna", "Fatto."]]);
      assert.deepEqual(session.questions[0].answer, { choices: ["B"], note: "" });
      assert.ok(session.questions[0].answeredAt >= session.questions[0].askedAt);
      assert.equal((await get(`/api/history/session?id=../${sessions[0].id}`)).status, 404);
      assert.equal((await call(`${origin}/api/history/session?id=${sessions[0].id}`)).status, 403);
    } finally {
      await panel.close();
    }
    const off = await startPanel(root);
    try {
      const cookie = await login(off.url);
      const origin = new URL(off.url).origin;
      assert.equal(JSON.parse((await call(`${origin}/api/state`, { headers: { Cookie: cookie } })).body).history.on, false);
      assert.equal((await call(`${origin}/api/history`, { headers: { Cookie: cookie } })).body, "[]");
    } finally {
      await off.close();
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("plan and task routes (F80-02, F80-07): cookie only, every phase listed, task calls from the history with their questions", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-panel-plan-")));
  const home = mkdtempSync(join(tmpdir(), "aigentrica-panel-home-"));
  after(() => {
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  });
  mkdirSync(join(dir, "plan"));
  writeFileSync(
    join(dir, "plan", "README.md"),
    "# Piano\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n| F1 | [01-uno.md](01-uno.md) | Uno | completata |\n| F2 | [02-due.md](02-due.md) | Due, senza file | in corso |\n",
  );
  writeFileSync(join(dir, "plan", "01-uno.md"), "# F1 — Uno\n\n**Obiettivo**: x.\n\n## Backlog\n\n| # | Attività | Priorità |\n|---|---|---|\n| F1-01 | A | P1 |\n");
  const agent = { id: "AISA-02", codeName: "AISA-02 · ALTAIR", role: "Architect", department: "AISA · Software", director: false };
  const history = openHistory(dir, home);
  const panel = await startPanel(dir, undefined, undefined, undefined, [], history);
  try {
    const origin = new URL(panel.url).origin;
    panel.record({ ...agent, task: "Prima", taskId: "F1-01" });
    const asked = panel.ask(question, new AbortController().signal);
    const cookie = await login(panel.url);
    const get = (path: string) => call(`${origin}${path}`, { headers: { Cookie: cookie } });
    const [q] = JSON.parse((await get("/api/state")).body).questions;
    await call(`${origin}/api/answer`, { method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ id: q.id, choices: ["B"], note: "" }) });
    await asked;
    panel.record({ ...agent, task: "Altro" });
    await history.flush();

    assert.equal((await call(`${origin}/api/plan`)).status, 403, "no cookie");
    assert.equal((await call(`${origin}/api/decisions`)).status, 403, "no cookie");
    assert.deepEqual(JSON.parse((await get("/api/decisions")).body), { decisions: [], proposals: null }, "no table, open phase without file");
    assert.equal((await call(`${origin}/api/task?id=F1-01`)).status, 403, "no cookie");
    const plan = JSON.parse((await get("/api/plan")).body);
    assert.deepEqual(plan.map((p: { id: string; detail: { tasks: { id: string }[] } | null }) => [p.id, p.detail?.tasks.map((x) => x.id) ?? null]), [
      ["F1", ["F1-01"]],
      ["F2", null],
    ]);
    const calls = JSON.parse((await get("/api/task?id=f1-01")).body);
    assert.deepEqual(calls.map((c: { task: string; taskId: string; questions: { answer?: unknown }[] }) => [c.task, c.taskId, c.questions.map((x) => x.answer)]), [["Prima", "F1-01", [{ choices: ["B"], note: "" }]]]);
    assert.deepEqual(JSON.parse((await get("/api/task?id=F9-09")).body), []);
    assert.equal((await get("/api/task?id=../x")).status, 404);
    assert.equal((await get("/api/task")).status, 404);
  } finally {
    await panel.close();
  }
  // Without history: only this session's calls, without questions.
  const off = await startPanel(dir);
  try {
    off.record({ ...agent, task: "Senza storico", taskId: "F1-01" });
    const cookie = await login(off.url);
    const calls = JSON.parse((await call(`${new URL(off.url).origin}/api/task?id=F1-01`, { headers: { Cookie: cookie } })).body);
    assert.deepEqual(calls.map((c: { task: string; questions: unknown[] }) => [c.task, c.questions]), [["Senza storico", []]]);
  } finally {
    await off.close();
  }
});

test("format errors and contradictions reach the page in two lists (F44-06)", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-panel-check-")));
  after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "audit", "a"), { recursive: true });
  writeFileSync(join(dir, "audit", "a", "rotto.json"), "");
  const finding = (priorita: string) => JSON.stringify({ agente: "AICA-02", rilievi: [{ id: "S-1", titolo: "Uno", priorita, stato: "Nuova", evidenza: "x" }] });
  writeFileSync(join(dir, "audit", "a", "uno.json"), finding("P1"));
  writeFileSync(join(dir, "audit", "a", "due.json"), finding("P2"));
  const panel = await startPanel(dir);
  try {
    const cookie = await login(panel.url);
    const { project } = JSON.parse((await call(`${new URL(panel.url).origin}/api/state`, { headers: { Cookie: cookie } })).body);
    assert.deepEqual(project.problems, ["audit/a/rotto.json: non è un JSON leggibile."]);
    assert.equal(project.contradictions.length, 1);
    assert.match(project.contradictions[0], /S-1/);
  } finally {
    await panel.close();
  }
});

test("from a support folder the state carries the git of both repositories (F65-04)", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-panel-support-")));
  after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "aigentrica.json"), JSON.stringify({ code: relative(dir, repo) }));
  const panel = await startPanel(dir);
  try {
    const cookie = await login(panel.url);
    const state = async () => JSON.parse((await call(`${new URL(panel.url).origin}/api/state`, { headers: { Cookie: cookie } })).body).project;
    const linked = await state();
    assert.equal(linked.git, null, "the support folder is not a repository yet");
    assert.equal(linked.code.path, repo);
    assert.ok(linked.code.git.branch.length > 0);
    assert.equal(linked.codeNotice, null);
    writeFileSync(join(dir, "aigentrica.json"), JSON.stringify({ code: "../non-esiste" }));
    const broken = await state();
    assert.equal(broken.code, null);
    assert.match(broken.codeNotice, /la cartella non esiste/);
  } finally {
    await panel.close();
  }
});

test("pageFiles: only known extensions, URL paths from the folder, language in index.html, nothing without the folder (F66-02)", () => {
  const dir = join(root, "page-fixture");
  mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(join(dir, "index.html"), '<!doctype html><html lang="en"><head></head></html>');
  writeFileSync(join(dir, "assets", "app-1.js"), "1");
  writeFileSync(join(dir, "assets", "font-2.woff2"), "2");
  writeFileSync(join(dir, "assets", "style-3.css"), "3");
  writeFileSync(join(dir, "assets", "map-4.js.map"), "4");
  writeFileSync(join(dir, "fonts-license.txt"), "5");
  const routes = pageFiles(dir);
  assert.deepEqual([...routes.keys()].sort(), ["/", "/assets/app-1.js", "/assets/font-2.woff2", "/assets/style-3.css"]);
  assert.equal(routes.get("/assets/font-2.woff2")?.type, "font/woff2");
  assert.match(routes.get("/")!.body.toString(), /<html lang="(it|en)">/);
  assert.equal(pageFiles(join(root, "missing")).size, 0);
});

test("difese: token, cookie, Host, Origin, tipo e dimensione del corpo", async () => {
  const panel = await startPanel(root);
  const base = new URL(panel.url).origin;
  try {
    assert.equal(new URL(panel.url).hostname, "127.0.0.1");
    assert.equal((await call(`${base}/`)).status, 403, "senza cookie");
    assert.equal((await call(`${base}/?t=sbagliato`)).status, 403, "token sbagliato");
    assert.equal((await call(panel.url, { headers: { Host: "evil.example" } })).status, 421, "DNS rebinding");
    assert.equal((await call(panel.url, { headers: { Host: "localhost" } })).status, 421);

    const cookie = await login(panel.url);
    const page = await call(`${base}/`, { headers: { Cookie: cookie } });
    assert.equal(page.status, 200);
    assert.match(String(page.headers["content-security-policy"]), /default-src 'self'.*frame-ancestors 'none'/);
    assert.equal(page.headers["x-content-type-options"], "nosniff");
    assert.match(page.body, /<html lang="it">/);
    // F66-02: the bundle's script, style and font are served with their type; nothing inline in the page.
    const script = /<script type="module" crossorigin src="([^"]+)">/.exec(page.body)?.[1];
    assert.ok(script, "the page loads the bundle");
    const js = await call(`${base}${script}`, { headers: { Cookie: cookie } });
    assert.equal(js.status, 200);
    assert.match(String(js.headers["content-type"]), /^text\/javascript/);
    assert.match(String(js.headers["content-security-policy"]), /default-src 'self'/);
    assert.doesNotMatch(page.body, /<script>|<style|style="/);
    assert.equal((await call(`${base}${script}`, { method: "POST", headers: { Cookie: cookie } })).status, 404);
    assert.equal((await call(`${base}/index.html`, { headers: { Cookie: cookie } })).status, 404, "the page only at /");
    assert.equal((await call(`${base}/../server.ts`, { headers: { Cookie: cookie } })).status, 404);
    assert.equal((await call(`${base}/%2e%2e/package.json`, { headers: { Cookie: cookie } })).status, 404);
    assert.equal((await call(`${base}/api/state`, { headers: { Cookie: "aigentrica_panel_1=x" } })).status, 403);

    const state = JSON.parse((await call(`${base}/api/state`, { headers: { Cookie: cookie } })).body);
    assert.equal(state.project.name, basename(root));
    assert.deepEqual(state.project.problems, []);
    assert.match(state.project.notice, /init --existing/);
    // Usage (F24): same cookie as the other routes; a project without Claude Code files gives zero answers.
    assert.equal((await call(`${base}/api/usage`, { headers: { Cookie: "aigentrica_panel_1=x" } })).status, 403);
    const usage = JSON.parse((await call(`${base}/api/usage`, { headers: { Cookie: cookie } })).body);
    assert.equal(usage.total.requests, 0);
    assert.equal(usage.prices.date, "2026-11-03");
    // Evaluations (F60-07): same cookie; the list of the results saved for this user.
    assert.equal((await call(`${base}/api/eval`, { headers: { Cookie: "aigentrica_panel_1=x" } })).status, 403);
    assert.ok(Array.isArray(JSON.parse((await call(`${base}/api/eval`, { headers: { Cookie: cookie } })).body)));

    const json = { Cookie: cookie, Origin: base, "Content-Type": "application/json" };
    const post = (headers: Record<string, string>, body = "{}") => call(`${base}/api/answer`, { method: "POST", headers, body });
    assert.equal((await post({ ...json, Origin: "http://evil.example" })).status, 403, "altro sito");
    assert.equal((await post({ Cookie: cookie, "Content-Type": "application/json" })).status, 403, "senza Origin");
    assert.equal((await post({ ...json, "Content-Type": "text/plain" })).status, 415, "form from another site");
    assert.equal((await post({ ...json, Cookie: "x=y" })).status, 403);
    assert.equal((await post(json, JSON.stringify({ id: "nessuna" }))).status, 404);
    assert.equal((await post(json, "x".repeat(20_000)).catch(() => ({ status: 400 }))).status, 400, "corpo troppo grande");

    const controller = new AbortController();
    const answered = panel.ask(question, controller.signal);
    const waiting = JSON.parse((await call(`${base}/api/state`, { headers: { Cookie: cookie } })).body).questions;
    assert.equal(waiting.length, 1);
    assert.equal((await post(json, JSON.stringify({ id: waiting[0].id, choices: ["C"] }))).status, 400);
    assert.equal((await post(json, JSON.stringify({ id: waiting[0].id, choices: ["B"], note: "va bene" }))).status, 204);
    assert.deepEqual(await answered, { choices: ["B"], note: "va bene" });
    assert.equal((await post(json, JSON.stringify({ id: waiting[0].id, choices: ["B"] }))).status, 404, "una risposta sola");
    // F81-01: the resolved question stays in the state with its answer, note and time.
    const after = JSON.parse((await call(`${base}/api/state`, { headers: { Cookie: cookie } })).body);
    assert.deepEqual(after.questions, []);
    assert.equal(after.answered.length, 1);
    assert.equal(after.answered[0].id, waiting[0].id);
    assert.deepEqual(after.answered[0].answer, { choices: ["B"], note: "va bene" });
    assert.ok(after.answered[0].answeredAt >= after.answered[0].askedAt);

    const dropped = panel.ask(question, controller.signal);
    controller.abort();
    await assert.rejects(dropped);
    const final = JSON.parse((await call(`${base}/api/state`, { headers: { Cookie: cookie } })).body);
    assert.deepEqual(final.questions, []);
    assert.equal(final.answered.length, 1, "a question withdrawn is not an answer");
  } finally {
    await panel.close();
  }
});

test("with --panel: open_panel, ask_user with the answer from the page, agents in use and rating up to the endpoint", async () => {
  // Fake ratings endpoint: it receives what the server would send to the site.
  const received: Record<string, unknown>[] = [];
  const endpoint = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk.toString()));
    req.on("end", () => {
      received.push(JSON.parse(body));
      res.writeHead(201).end();
    });
  });
  await new Promise<void>((resolve) => endpoint.listen(0, "127.0.0.1", resolve));
  const ratingsUrl = `http://127.0.0.1:${(endpoint.address() as AddressInfo).port}/api/ratings`;
  // F87-04: a fake browser in PATH (root) that writes down each address it is asked to open.
  const openedLog = join(root, "opened.log");
  for (const name of ["open", "xdg-open"]) writeFileSync(join(root, name), `#!/bin/sh\necho "$1" >> "${openedLog}"\n`, { mode: 0o755 });
  const opens = () => (existsSync(openedLog) ? readFileSync(openedLog, "utf8").trim().split("\n").length : 0);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dirname, "server.ts"), "--lang", "it", "--panel", "--agents", "aisa", "--no-update-check"],
      cwd: repo,
      // HOME without saved configuration (F29): only the flags count, the real home folder stays out.
      env: { PATH: root, HOME: root, USERPROFILE: root, AIGENTRICA_RATINGS_URL: ratingsUrl },
      stderr: "pipe",
    }),
  );
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ["agent", "ask_user", "check", "design", "eval", "library", "list_agents", "open_panel", "rate_agent", "report", "share_usage", "submit_project"]);
    // F87-04: the first AIgentrica call opens the panel once; the next ones do not (the browser is spawned detached).
    const waitOpens = async (n: number) => {
      for (let i = 0; i < 50 && opens() < n; i++) await new Promise((resolve) => setTimeout(resolve, 20));
      return opens();
    };
    if (process.platform !== "win32") {
      await client.callTool({ name: "list_agents" });
      await client.callTool({ name: "check" });
      assert.equal(await waitOpens(1), 1);
    }
    const opened = await client.callTool({ name: "open_panel" });
    if (process.platform !== "win32") assert.equal(await waitOpens(2), 2, "open_panel always opens it");
    const url = /(http:\/\/127\.0\.0\.1:\d+\/\?t=[0-9a-f]{64})/.exec((opened.content as { text: string }[])[0]!.text)![1]!;
    const base = new URL(url).origin;
    const cookie = await login(url);
    // F77-01: the whole catalogue for the directory, with the team of --agents; same cookie; no role text.
    assert.equal((await call(`${base}/api/catalog`, { headers: { Cookie: "aigentrica_panel_1=x" } })).status, 403);
    const catalog = JSON.parse((await call(`${base}/api/catalog`, { headers: { Cookie: cookie } })).body);
    assert.equal(catalog.length, 56);
    const { role, model, ...altair } = catalog.find((a: { id: string }) => a.id === "AISA-02");
    assert.deepEqual(altair, { id: "AISA-02", codeName: "AISA-02 · ALTAIR", department: "AISA · Software", director: false, team: true });
    assert.ok(role.length > 0 && ["inherit", "opus", "sonnet", "haiku"].includes(model));
    assert.ok(catalog.every((a: Record<string, unknown>) => Object.keys(a).join() === "id,codeName,role,department,director,model,team"));
    assert.deepEqual([...new Set(catalog.filter((a: { team: boolean }) => a.team).map((a: { id: string }) => a.id.split("-")[0]))], ["AISA"]);
    assert.equal(catalog.filter((a: { director: boolean }) => a.director).length, 5);
    await client.getPrompt({ name: "aisa-02-software", arguments: { task: "Rivedi   i confini\ndel modulo." } });
    // F42: the check tool on this repository's plan; report always saves and warns about the missing parts.
    const texts = (result: Record<string, unknown>) => (result.content as { text: string }[]).map((c) => c.text);
    assert.deepEqual(texts(await client.callTool({ name: "check" })), ["plan/ e audit/: nessun problema di formato."]);
    const partial = texts(await client.callTool({ name: "report", arguments: { id: "aisa-02", summary: "Rilievi: due, in check.ts." } }));
    assert.equal(partial[0], "Resoconto di AISA-02 · ALTAIR salvato nel pannello.");
    assert.match(partial[1]!, /^Nel resoconto non trovo l'esito, le domande aperte: /);
    const full = await client.callTool({ name: "report", arguments: { id: "aisa-02", summary: "Esito: fatto. Rilievi: nessuno. Domande aperte: nessuna." } });
    assert.deepEqual(texts(full), ["Resoconto di AISA-02 · ALTAIR salvato nel pannello."]);

    const result = client.callTool({ name: "ask_user", arguments: question });
    let state: { questions: { id: string }[]; activity: { id: string; task: string; department: string; director: boolean }[]; subagents: unknown[]; project: { problems: string[]; contradictions: string[] } };
    do {
      state = JSON.parse((await call(`${base}/api/state`, { headers: { Cookie: cookie } })).body);
    } while (state.questions.length === 0);
    assert.deepEqual(state.project.problems, [], "this repository's plan reads");
    assert.deepEqual(state.project.contradictions, []);
    assert.deepEqual(state.activity.map((a) => [a.id, a.department, a.director, a.task]), [["AISA-02", "AISA · Software", false, "Rivedi   i confini\ndel modulo."]]);
    assert.deepEqual(state.subagents, [], "no Claude Code files in this HOME");

    const headers = { Cookie: cookie, Origin: base, "Content-Type": "application/json" };
    const body = JSON.stringify({ id: state.questions[0]!.id, choices: ["A (Consigliata)"], note: "procedi" });
    assert.equal((await call(`${base}/api/answer`, { method: "POST", headers, body })).status, 204);
    assert.equal(
      ((await result).content as { text: string }[])[0]!.text,
      "L'utente ha scelto: A (Consigliata).\nNota dell'utente: procedi",
    );

    const vote = JSON.stringify({ agentId: "AISA-02", rating: 5, comment: "Ottimo", publish: true });
    const voted = await call(`${base}/api/rate`, { method: "POST", headers, body: vote });
    assert.equal(voted.status, 200);
    const { usageId } = JSON.parse(voted.body);
    assert.deepEqual(received, [{ usageId, agentId: "AISA-02", rating: 5, comment: "Ottimo", publish: true, mcpVersion: VERSION }]);
    const again = await client.callTool({ name: "rate_agent", arguments: { id: "aisa-02", rating: 1 } });
    assert.equal(again.isError, true, "already rated from the panel");

    // F80-03: task_id is optional, only its format is checked, and it reaches the activity (upper case).
    const wrong = await client.callTool({ name: "agent", arguments: { id: "aisa-02", task_id: "uno" } });
    assert.equal(wrong.isError, true, "task_id in the wrong format");
    assert.equal((await client.callTool({ name: "agent", arguments: { id: "aisa-02", task: "Con attività", task_id: "f99-01" } })).isError, undefined);
    const linked = JSON.parse((await call(`${base}/api/state`, { headers: { Cookie: cookie } })).body).activity[0];
    assert.deepEqual([linked.task, linked.taskId], ["Con attività", "F99-01"]);
  } finally {
    await client.close();
    endpoint.close();
  }
});

test("keepActivity: the last calls plus the last of every agent that dropped out, so it stays rateable (F30-09)", () => {
  const calls = (ids: string[]) => ids.map((id, n) => ({ id, n }));
  // From the most recent: three calls of AISA-02, then older AIWDA-08 and AICA-04, with max 3.
  const list = calls(["AISA-02", "AISA-02", "AISA-02", "AIWDA-08", "AISA-02", "AICA-04", "AIWDA-08"]);
  assert.deepEqual(keepActivity(list, 3).map((a) => a.n), [0, 1, 2, 3, 5]);
  assert.deepEqual(keepActivity(calls(["A", "B"]), 3).map((a) => a.id), ["A", "B"]);
  const many = calls(Array.from({ length: 140 }, () => "AISA-02"));
  assert.equal(keepActivity(many).length, 100);
});

test("finding detail (F78-01): only listed audit files and ids, read-only, no path from the URL", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-finding-")));
  mkdirSync(join(dir, "audit", "2026-12-01-x"), { recursive: true });
  const finding = {
    id: "SEC-01",
    titolo: "Origin non controllata",
    priorita: "P1",
    stato: "aperto",
    evidenza: ["panel.ts:10", "panel.ts:20"],
    motivazione: "Una pagina esterna potrebbe inviare.",
    raccomandazione: "Controllare l'Origin.",
    dove: "packages/mcp/src/panel.ts",
    issue: "owner/repo#7",
    contestazioni: [{ da: "AISA-09", evidenza: "b.ts:8", stato: "respinta", deciso_da: "AISA-01", motivo: "non usato" }],
  };
  writeFileSync(join(dir, "audit", "2026-12-01-x", "sec.json"), JSON.stringify({ agente: "AICA-02", rilievi: [finding] }));
  writeFileSync(join(dir, "segreto.json"), JSON.stringify({ rilievi: [{ ...finding, id: "X-1" }] }));
  const panel = await startPanel(dir);
  try {
    const base = new URL(panel.url).origin;
    const url = (source: string, id: string) => `${base}/api/finding?${new URLSearchParams({ source, id })}`;
    assert.equal((await call(url("2026-12-01-x/sec.json", "SEC-01"))).status, 403, "without the cookie");
    const cookie = await login(panel.url);
    const get = (source: string, id: string) => call(url(source, id), { headers: { Cookie: cookie } });
    const reply = await get("2026-12-01-x/sec.json", "SEC-01");
    assert.equal(reply.status, 200);
    assert.deepEqual(JSON.parse(reply.body), {
      id: "SEC-01",
      title: "Origin non controllata",
      priority: "P1",
      department: "AICA",
      source: "2026-12-01-x/sec.json",
      status: "aperto",
      description: "",
      evidence: ["panel.ts:10", "panel.ts:20"],
      rationale: "Una pagina esterna potrebbe inviare.",
      recommendation: "Controllare l'Origin.",
      where: "packages/mcp/src/panel.ts",
      issue: { label: "owner/repo#7", url: "https://github.com/owner/repo/issues/7" },
      challenges: [{ by: "AISA-09", evidence: "b.ts:8", status: "respinta", decidedBy: "AISA-01", reason: "non usato" }],
    });
    for (const [source, id] of [
      ["2026-12-01-x/sec.json", "SEC-99"],
      ["2026-12-01-x/sec.json", ""],
      ["../segreto.json", "X-1"],
      ["2026-12-01-x/../../segreto.json", "X-1"],
      ["/etc/passwd", "SEC-01"],
      ["", "SEC-01"],
    ] as const) {
      assert.equal((await get(source, id)).status, 404, `${source} ${id}`);
    }
    const post = await call(url("2026-12-01-x/sec.json", "SEC-01"), { method: "POST", headers: { Cookie: cookie, Origin: base, "Content-Type": "application/json" }, body: "{}" });
    assert.equal(post.status, 404, "GET only");
  } finally {
    await panel.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("F108-04: design projects read only, and the preview with its own sandbox and CSP (F108-UX-01)", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-design-panel-")));
  saveBrief(dir, "shop", "Shop", "brief");
  storeRevision(dir, "shop", { screen: "home", html: "<!DOCTYPE html><p>home</p>", source: "model" });
  const panel = await startPanel(dir);
  try {
    const origin = new URL(panel.url).origin;
    const cookie = await login(panel.url);
    const list = JSON.parse((await call(`${origin}/api/design`, { headers: { Cookie: cookie } })).body);
    assert.equal(list[0].id, "shop");
    assert.equal(list[0].design.screens.home.revisions[0].state, "generated");
    const preview = await call(`${origin}/design/preview?project=shop&screen=home&n=1`, { headers: { Cookie: cookie } });
    assert.equal(preview.status, 200);
    assert.equal(preview.body, "<!DOCTYPE html><p>home</p>");
    const csp = String(preview.headers["content-security-policy"]);
    assert.match(csp, /sandbox allow-scripts$/);
    assert.ok(!csp.includes("allow-same-origin"));
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /frame-ancestors 'self'/);
    assert.equal(preview.headers["referrer-policy"], "no-referrer");
    for (const bad of ["project=shop&screen=home&n=2", "project=..&screen=home&n=1", "project=shop&screen=home&n=x"]) {
      assert.equal((await call(`${origin}/design/preview?${bad}`, { headers: { Cookie: cookie } })).status, 404, bad);
    }
    assert.equal((await call(`${origin}/design/preview?project=shop&screen=home&n=1`)).status, 403, "without the cookie");
  } finally {
    await panel.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("F108-04: the design tool with a real client: the server asks in the page, the user's answer is what is recorded", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-design-tool-")));
  const client = new Client({ name: "test", version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dirname, "server.ts"), "--lang", "it", "--panel", "--agents", "aiwda", "--no-update-check", "--no-ratings"],
      // The project folder is a temporary one: design/ is written there, never in this repository.
      cwd: dir,
      env: { PATH: dir, HOME: dir, USERPROFILE: dir },
      stderr: "pipe",
    }),
  );
  try {
    const text = (result: Record<string, unknown>) => (result.content as { text: string }[])[0]!.text;
    const opened = await client.callTool({ name: "open_panel" });
    const url = /(http:\/\/127\.0\.0\.1:\d+\/\?t=[0-9a-f]{64})/.exec(text(opened))![1]!;
    const base = new URL(url).origin;
    const cookie = await login(url);
    const design = (args: Record<string, unknown>) => client.callTool({ name: "design", arguments: { project: "shop", ...args } });
    /** Answers the next question of the page with `choice` and `note`; returns its text. */
    const answer = async (choice: string, note = "") => {
      let questions: { id: string; question: string }[];
      do questions = JSON.parse((await call(`${base}/api/state`, { headers: { Cookie: cookie } })).body).questions;
      while (questions.length === 0);
      const body = JSON.stringify({ id: questions[0]!.id, choices: [choice], note });
      assert.equal((await call(`${base}/api/answer`, { method: "POST", headers: { Cookie: cookie, Origin: base, "Content-Type": "application/json" }, body })).status, 204);
      return questions[0]!.question;
    };
    const file = () => JSON.parse(readFileSync(join(dir, "design/shop/design.json"), "utf8"));

    assert.match(text(await design({ action: "store", screen: "home", html: "<p>x</p>", source: "model" })), /non esiste: comincia con action brief/);
    assert.match(text(await design({ action: "brief", name: "Shop", text: "# Product Brief" })), /design\/shop\/brief\.md/);
    // F108-PRIV-01: Stitch only after the notice, which the server asks itself.
    const refused = await design({ action: "store", screen: "home", html: "<p>x</p>", source: "stitch" });
    assert.equal(refused.isError, true);
    assert.match(text(refused), /serve l'avviso/);
    const notice = design({ action: "notice" });
    assert.match(await answer("Ho capito, uso Stitch"), /revisori umani/);
    assert.match(text(await notice), /Avviso accettato/);
    assert.equal(file().notice.version, 1);
    assert.match(text(await design({ action: "store", screen: "home", name: "Home", device: "mobile", html: "<p>1</p>", source: "stitch", stitch_screen: "s1" })), /Revisione 1 archiviata/);

    const review = design({ action: "review", screen: "home" });
    assert.match(await answer("Approva", "Chiara"), /revisione 1 della schermata «home»/);
    assert.match(text(await review), /^Revisione approvata\.\nNota dell'utente: Chiara$/);
    assert.deepEqual([file().screens.home.revisions[0].state, file().screens.home.revisions[0].reason], ["approved", "Chiara"]);

    // F108-UX-02: a separate question; «Not now» records nothing.
    const notNow = design({ action: "authorise" });
    assert.match(await answer("Non ora"), /home 1/);
    assert.match(text(await notNow), /non autorizzata/);
    assert.equal(file().implementation, undefined);
    const yes = design({ action: "authorise" });
    await answer("Autorizza");
    assert.match(text(await yes), /autorizzata sulle revisioni home 1/);
    assert.deepEqual(file().implementation.revisions, { home: 1 });
  } finally {
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
