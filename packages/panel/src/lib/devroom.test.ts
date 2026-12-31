// F177-10: which session the Dev Room shows, its rows and the sizes of its areas.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DevSession, Messages, Row } from "../../../mcp/src/conversation.ts";
import { columnRange, filesRange, itemsOf, sessionToShow, sizeIn, termRange, toolName, verbOf, withEarlier, withNext, type Log } from "./devroom.ts";

const s = (id: string, more: Partial<DevSession> = {}): DevSession => ({ id, title: id, above: null, open: false, working: false, asking: false, terminal: null, modified: "", ...more });
const shown = (...args: Parameters<typeof sessionToShow>) => sessionToShow(...args)?.id ?? null;

test("the session shown: the project's open or latest one, never one of a folder above by itself (PRIV-177-08)", () => {
  assert.equal(shown([s("a", { open: true }), s("b")], null, null), "a");
  assert.equal(shown([s("b"), s("up", { above: "/work", open: true })], null, null), "b");
  assert.equal(shown([s("up", { above: "/work", open: true })], null, null), null);
  assert.equal(shown([s("up", { above: "/work" }), s("b")], { id: "up", open: false }, null), "up", "chosen by the user");
  assert.equal(shown([s("b")], { id: "gone", open: true }, null), "b");
});

test("the session shown does not change by itself while it is open, and gives way when it closes (/clear)", () => {
  const two = [s("b", { open: true }), s("a", { open: true })];
  assert.equal(shown(two, null, "a"), "a");
  assert.equal(shown([s("b", { open: true }), s("a")], null, "a"), "b");
  assert.equal(shown([s("b"), s("a")], null, "a"), "a", "none open: the one being read stays");
  assert.equal(shown([s("b", { open: true }), s("a")], { id: "a", open: true }, "a"), "b", "chosen while open, then closed");
  assert.equal(shown([s("b", { open: true }), s("a")], { id: "a", open: false }, null), "a", "chosen when already closed");
  assert.equal(shown([s("b", { open: true }), s("up", { above: "/work" })], { id: "up", open: true }, "up"), "up");
});

const row = (at: number, kind: "user" | "claude" = "claude"): Row => (kind === "user" ? { kind, at, time: "", text: `${at}`, attachments: 0 } : { kind, at, time: "", text: `${at}` });
const page = (rows: Row[], start: number, end: number, more: Partial<Messages> = {}): Messages => ({ rows, start, end, earlier: false, reset: false, unknown: false, ...more });

test("the log grows at the end and at the start; a shorter file starts it again", () => {
  const first = withNext(null, page([row(10)], 10, 20, { earlier: true }), true);
  const next = withNext(first, page([row(20)], 20, 30), true);
  assert.deepEqual([next.rows.map((r) => r.at), next.start, next.end, next.earlier], [[10, 20], 10, 30, true]);
  assert.equal(withNext(next, page([], 30, 30), true), next, "nothing new: the same object, no render");
  const before = withEarlier(next, page([row(0)], 0, 10));
  assert.deepEqual([before.rows.map((r) => r.at), before.start, before.earlier], [[0, 10, 20], 0, false]);
  assert.equal(withEarlier(before, page([row(0)], 0, 10)), before, "the same answer twice");
  assert.deepEqual(withNext(before, page([row(0)], 0, 5, { reset: true }), true).rows.map((r) => r.at), [0]);
});

test("a very long log loses its top only while the reader is at the bottom, and can read it again", () => {
  // Two rows a line.
  const rows = Array.from({ length: 1_001 }, (_, i) => row(Math.floor(i / 2)));
  const log: Log = { rows, start: 0, end: 501, earlier: false, unknown: false };
  assert.equal(withNext(log, page([row(501)], 501, 502), false).rows.length, 1_002);
  const cut = withNext(log, page([row(501)], 501, 502), true);
  assert.ok(cut.rows.length >= 600 && cut.rows.length < 610);
  assert.deepEqual([cut.start, cut.earlier], [cut.rows[0]!.at, true]);
  assert.equal(cut.rows.filter((r) => r.at === cut.start).length, 2, "a line is never cut in two");
});

test("the items: each tool with its outcome, which can come later or be too large; the keys are unique", () => {
  const tool = (at: number, id: string, name = "Bash"): Row => ({ kind: "tool", at, time: "", id, name, what: "", description: "" });
  const result: Row = { kind: "result", at: 3, time: "", id: "t1", ok: true, created: false, added: 0, removed: 0 };
  const items = itemsOf([row(1, "user"), tool(2, "t1"), tool(2, "t2"), tool(2, "t3"), result, { kind: "skipped", at: 4, time: "", id: "t2" }, { kind: "skipped", at: 5, time: "", id: "" }, { ...result, id: "gone" }]);
  assert.deepEqual(items.map((i) => (i.kind === "tool" ? `${i.row.id} ${i.outcome?.kind ?? "none"}` : i.row.kind)), ["user", "t1 result", "t2 skipped", "t3 none", "skipped"]);
  assert.equal(new Set(items.map((i) => i.key)).size, items.length);
});

test("the tools' words", () => {
  const outcome = { kind: "result", at: 0, time: "", id: "", ok: true, created: false, added: 0, removed: 0 } as const;
  assert.deepEqual([verbOf("Read", null), verbOf("Bash", null), verbOf("Edit", null), verbOf("Write", { ...outcome, created: true }), verbOf("Write", outcome), verbOf("Grep", null)], ["read", "ran", "edited", "created", "edited", null]);
  assert.equal(toolName("mcp__github__search"), "github · search");
});

test("the sizes: the saved ones within the room there is, the conversation always keeps its own", () => {
  assert.equal(sizeIn(null, termRange(900)), 320);
  assert.equal(sizeIn(800, termRange(900)), 600);
  assert.equal(sizeIn(800, termRange(300)), 160);
  assert.deepEqual([sizeIn(null, columnRange(1390)), sizeIn(null, columnRange(976)), sizeIn(900, columnRange(976))], [380, 340, 556]);
});

test("the files column: its width leaves room to the conversation and the questions (F177-13)", () => {
  // From 1280 px the conversation keeps 420, between 1024 and 1279 it keeps 360.
  assert.equal(sizeIn(null, filesRange(1216)), 248);
  assert.equal(sizeIn(900, filesRange(1216)), 476);
  assert.equal(sizeIn(900, columnRange(1216, 248)), 548);
  assert.equal(sizeIn(null, filesRange(976, 360)), 248);
  assert.equal(sizeIn(900, columnRange(976, 248, 360)), 368);
  assert.equal(sizeIn(100, filesRange(976, 360)), 200);
});
