import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { claudeProjectDir, family, groupTotals, MAIN, MAX_SHARE_ROWS, parseLine, readUsage, shareRows, subagentRuns, totals, usageReport, type Usage } from "./usage.ts";

const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-usage-")));
const outside = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-usage-out-")));
after(() => {
  rmSync(dir, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

// An answer as Claude Code writes it, with the conversation text that must not leave.
const reply = (requestId: string, model: string, usage: object, extra: object = {}) =>
  JSON.stringify({
    type: "assistant",
    requestId,
    timestamp: "2026-11-18T20:31:45.530Z",
    effort: "medium",
    message: { id: `msg_${requestId}`, model, content: [{ type: "text", text: "SEGRETO della conversazione" }], usage },
    ...extra,
  });

const opusUsage = {
  input_tokens: 10,
  output_tokens: 1000,
  output_tokens_details: { thinking_tokens: 200 },
  cache_read_input_tokens: 100_000,
  cache_creation_input_tokens: 20_000,
  cache_creation: { ephemeral_1h_input_tokens: 20_000, ephemeral_5m_input_tokens: 0 },
};
const haikuUsage = { input_tokens: 1000, output_tokens: 2000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

mkdirSync(join(dir, "s1", "subagents"), { recursive: true });
writeFileSync(
  join(dir, "s1.jsonl"),
  [
    JSON.stringify({ type: "user", message: { content: "testo dell'utente" } }),
    reply("req_a", "claude-opus-5-5", opusUsage),
    // The same answer, another content block: it counts once.
    reply("req_a", "claude-opus-5-5", opusUsage),
    "not a JSON line",
    reply("req_s", "<synthetic>", opusUsage),
  ].join("\n"),
);
writeFileSync(join(dir, "s1", "subagents", "agent-x1.jsonl"), reply("req_b", "claude-haiku-5-5", haikuUsage, { isSidechain: true }));
writeFileSync(join(dir, "s1", "subagents", "agent-x1.meta.json"), JSON.stringify({ agentType: "sw-qa-engineer", description: "testo" }));
// A symbolic link that leads out of the folder is not followed.
writeFileSync(join(outside, "fuori.jsonl"), reply("req_c", "claude-opus-5-5", opusUsage));
symlinkSync(join(outside, "fuori.jsonl"), join(dir, "link.jsonl"));

test("Claude Code folder of the project", () => {
  // The separator is the system's (join): on Windows «\c\projects\…».
  assert.equal(claudeProjectDir("/Users/a/lavoro/aigentrica", { CLAUDE_CONFIG_DIR: "/c" }), join("/c", "projects", "-Users-a-lavoro-aigentrica"));
  assert.equal(claudeProjectDir("C:\\Users\\a b\\x.y", { CLAUDE_CONFIG_DIR: "/c" }), join("/c", "projects", "C--Users-a-b-x-y"));
});

test("famiglia del modello", () => {
  assert.equal(family("claude-opus-5-5"), "opus");
  assert.equal(family("claude-haiku-5-5"), "haiku");
  assert.equal(family("gpt-x"), undefined);
});

test("a row gives only numbers, model, effort and day", () => {
  const parsed = parseLine(reply("req_a", "claude-opus-5-5", opusUsage), "s1", MAIN);
  assert.deepEqual(parsed, [
    "req_a",
    {
      day: "2026-11-18",
      session: "s1",
      agent: MAIN,
      model: "claude-opus-5-5",
      effort: "medium",
      input: 10,
      output: 1000,
      thinking: 200,
      cacheRead: 100_000,
      cacheWrite5m: 0,
      cacheWrite1h: 20_000,
    },
  ]);
  assert.ok(!JSON.stringify(parsed).includes("SEGRETO"));
  assert.equal(parseLine(JSON.stringify({ type: "user" }), "s1", MAIN), null);
  assert.equal(parseLine("{", "s1", MAIN), null);
  // Negative or non-numeric values count as 0.
  assert.equal(parseLine(reply("r", "claude-opus-5-5", { input_tokens: -5, output_tokens: "9" }), "s", MAIN)![1].input, 0);
});

test("reading: rows deduplicated, subagents with their type, symbolic links skipped", async () => {
  const { records, skipped } = await readUsage(dir);
  assert.equal(skipped, 1);
  assert.deepEqual(records.map((r) => [r.agent, r.model]).sort(), [
    ["sessione", "claude-opus-5-5"],
    ["sw-qa-engineer", "claude-haiku-5-5"],
  ]);
  assert.deepEqual(await readUsage(join(dir, "manca")), { dir: join(dir, "manca"), records: [], skipped: 0 });
});

test("sums and savings match the calculation by hand", async () => {
  const { records } = await readUsage(dir);
  const opus = totals(records.filter((r) => r.agent === MAIN));
  // Opus: 10×4 + 1000×20 + 100000×0,4 + 20000×8 = 220040 $/M → 0,22004 $.
  assert.equal(opus.costUsd.toFixed(5), "0.22004");
  // Cache: 100000 × (4 − 0,4) = 360000 $/M → 0,36 $; quota 100000 / 120010.
  assert.equal(opus.cacheSavingUsd.toFixed(5), "0.36000");
  assert.equal(opus.cacheShare.toFixed(4), (100_000 / 120_010).toFixed(4));
  assert.equal(opus.modelSavingUsd, 0);
  const haiku = totals(records.filter((r) => r.agent !== MAIN));
  // Haiku: 1000×0,1 + 2000×0,5 = 1100 $/M; a prezzo Opus 1000×4 + 2000×20 = 44000 $/M; stima 0,0429 $.
  assert.equal(haiku.costUsd.toFixed(4), "0.0011");
  assert.equal(haiku.modelSavingUsd.toFixed(4), "0.0429");
  const all = totals(records);
  assert.equal(all.requests, 2);
  assert.equal(all.totalInput, 10 + 100_000 + 20_000 + 1000);
});

test("gruppi per agente, modello e giorno", async () => {
  const { records } = await readUsage(dir);
  assert.deepEqual(groupTotals(records, "agent").map((g) => g.key), ["sessione", "sw-qa-engineer"]);
  assert.deepEqual(groupTotals(records, "day").map((g) => g.key), ["2026-11-18"]);
  const report = await usageReport("/non/usato", dir);
  assert.equal(report.total.requests, 2);
  assert.equal(report.byModel.length, 2);
  assert.equal(report.prices.date, "2026-11-03");
});

const usage = (over: Partial<Usage>): Usage => ({
  day: "2026-11-18", session: "s1", agent: MAIN, model: "claude-opus-5-5", effort: "medium",
  input: 1, output: 2, thinking: 0, cacheRead: 3, cacheWrite5m: 4, cacheWrite1h: 5, ...over,
});
const ids = new Map([["sw-architect", "AISA-02"]]);

test("shareRows: one row per session, day, agent, model and effort, with the sums and the key", () => {
  const { rows, omitted } = shareRows(
    [usage({}), usage({ input: 10 }), usage({ session: "s2" }), usage({ agent: "sw-architect", model: "claude-haiku-5-5", effort: "low" })],
    ids,
    "2026-11-19",
  );
  assert.equal(omitted, 0);
  assert.equal(rows.length, 3);
  const main = rows.filter((r) => r.agent === MAIN);
  assert.equal(main.length, 2, "due sessioni, due righe");
  const s1 = main.find((r) => r.input === 11)!;
  assert.deepEqual({ ...s1, key: undefined }, { key: undefined, day: "2026-11-18", agent: MAIN, model: "opus", effort: "medium", input: 11, output: 4, cacheRead: 6, cacheWrite: 18 });
  assert.match(s1.key, /^[0-9a-f]{64}$/);
  assert.notEqual(main[0]!.key, main[1]!.key);
  assert.deepEqual(rows.find((r) => r.agent === "AISA-02")!.model, "haiku");
  // The same row has the same key at every reading: the site replaces it instead of adding it.
  assert.equal(shareRows([usage({})], ids, "2026-11-19").rows[0]!.key, shareRows([usage({ input: 99 })], ids, "2026-11-19").rows[0]!.key);
});

test("shareRows: the user's subagent names, unknown models and efforts become «altro»; no session id", () => {
  const { rows } = shareRows([usage({ agent: "my-secret-project", model: "gpt-x", effort: "turbo", session: "abc-123" })], ids, "2026-11-19");
  assert.deepEqual([rows[0]!.agent, rows[0]!.model, rows[0]!.effort], ["altro", "altro", "altro"]);
  assert.ok(!JSON.stringify(rows).includes("secret") && !JSON.stringify(rows).includes("abc-123"));
});

test("shareRows: only the last 30 days, without empty rows, at most 300 from the most recent", () => {
  const { rows } = shareRows(
    [usage({ day: "2026-10-20" }), usage({ day: "2026-10-21" }), usage({ day: "2026-11-20" }), usage({ day: "sconosciuto" }), usage({ day: "2026-11-01", input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 })],
    ids,
    "2026-11-19",
  );
  assert.deepEqual(rows.map((r) => r.day), ["2026-10-21"]);
  const many = Array.from({ length: MAX_SHARE_ROWS + 5 }, (_, i) => usage({ session: `s${i}`, day: i < 5 ? "2026-11-01" : "2026-11-18" }));
  const cut = shareRows(many, ids, "2026-11-19");
  assert.equal(cut.rows.length, MAX_SHARE_ROWS);
  assert.equal(cut.omitted, 5);
  assert.ok(cut.rows.every((r) => r.day === "2026-11-18"), "the oldest stay out");
});

test("subagentRuns (F34-06, R3, R4): from the session transcripts, with type, short description and status if the .meta.json is recognised", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-runs-")));
  try {
    const sub = join(dir, "sessione-1", "subagents");
    mkdirSync(sub, { recursive: true });
    const meta = (name: string, body: object) => writeFileSync(join(sub, `${name}.meta.json`), JSON.stringify(body));
    const transcript = (name: string, timestamp: string) => writeFileSync(join(sub, `${name}.jsonl`), `${JSON.stringify({ type: "user", timestamp })}\n{}\n`);
    const start = new Date(Date.now() - 10_000).toISOString();
    meta("agent-a1", { agentType: "design-ux-writer", description: "Form\ntexts", finished: true, prompt: "secret" });
    transcript("agent-a1", start);
    meta("agent-b2", { agentType: "general-purpose", description: "x".repeat(300) });
    transcript("agent-b2", start);
    // Format changed (F34-R3): the subagent still appears, not recognised.
    meta("agent-c3", { kind: "Explore", done: true });
    transcript("agent-c3", start);
    // .meta.json missing, and type not allowed: not recognised.
    transcript("agent-e5", start);
    meta("agent-f6", { agentType: "<script>", description: "x", finished: true });
    transcript("agent-f6", start);
    // Started before the session, .meta.json written after (F34-R4): the time is the transcript's, so it stays out.
    meta("agent-d4", { agentType: "Explore", finished: true });
    transcript("agent-d4", "2020-01-01T00:00:00.000Z");
    // A .meta.json without a transcript is not a started subagent.
    meta("agent-g7", { agentType: "Plan" });
    const old = join(dir, "vecchia", "subagents");
    mkdirSync(old, { recursive: true });
    writeFileSync(join(old, "agent-h8.jsonl"), `${JSON.stringify({ timestamp: start })}\n`);
    utimesSync(old, new Date(0), new Date(0));

    const runs = await subagentRuns(dir, Date.now() - 60_000);
    const shape = runs.map(({ type, finished, recognized }) => [type, finished, recognized]).sort((a, b) => String(a).localeCompare(String(b)));
    assert.deepEqual(shape, [
      ["design-ux-writer", true, true],
      ["general-purpose", false, true],
      ["subagent", false, false],
      ["subagent", false, false],
      ["subagent", false, false],
    ]);
    const writer = runs.find((r) => r.type === "design-ux-writer")!;
    assert.equal(writer.description, "Form texts");
    assert.equal(writer.time, start, "start time from the transcript");
    assert.equal(runs.find((r) => r.type === "general-purpose")!.description.length, 120);
    assert.ok(runs.filter((r) => !r.recognized).every((r) => r.description === ""));
    assert.ok(!JSON.stringify(runs).includes("secret"), "the prompt does not leave");
    assert.deepEqual(await subagentRuns(dir, Date.now() + 60_000), [], "started before the session");
    assert.deepEqual(await subagentRuns(join(dir, "manca"), 0), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("subagentRuns closes the transcripts it reads only in part: the panel polling does not exhaust the descriptors (EMFILE)", { skip: !existsSync("/dev/fd") }, async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-fd-")));
  try {
    const sub = join(dir, "sessione-1", "subagents");
    mkdirSync(sub, { recursive: true });
    // Longer than a read chunk (64 KiB), so the stream is still open after the first line.
    const line = `${JSON.stringify({ type: "user", timestamp: new Date().toISOString() })}\n`;
    writeFileSync(join(sub, "agent-a1.jsonl"), line.repeat(4000));
    const open = () => readdirSync("/dev/fd").length;
    await subagentRuns(dir, 0);
    const before = open();
    for (let i = 0; i < 30; i++) await subagentRuns(dir, 0);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(open() - before < 5, `${open() - before} descriptors left open`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
