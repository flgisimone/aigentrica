import assert from "node:assert/strict";
import { test } from "node:test";
import { layoutGraph, type Box } from "./graph-layout.ts";
import { chain, graph, type Activity } from "./model.ts";

const call = (id: string, minute: number): Activity => ({
  time: `2026-12-01T10:${String(minute).padStart(2, "0")}:00.000Z`,
  id,
  codeName: id,
  role: "role",
  department: id.split("-")[0]!,
  director: id.endsWith("-01"),
  task: "task",
});

// The user's case of 2026-12-07: 14 agents in three departments, handoffs back and forth, across the middle column,
// within a column and repeated.
const order = [
  "AIWDA-01", "AIWDA-05", "AIWDA-03", "AIWDA-04", "AIWDA-08", "AIWDA-01",
  "AISA-01", "AISA-05", "AISA-08", "AISA-12", "AISA-02", "AISA-05", "AISA-08", "AISA-05",
  "AIPCA-01", "AIPCA-03", "AIPCA-02", "AIPCA-04",
  "AISA-01", "AIWDA-01", "AIPCA-01", "AIWDA-03", "AISA-12", "AIPCA-01", "AISA-01", "AIWDA-01", "AIPCA-01",
  "AISA-05", "AIWDA-05", "AISA-05", "AIWDA-05",
];
const calls = chain(order.map((id, i) => call(id, i)).reverse());

const inside = (p: [number, number], b: Box) => p[0] > b.x + 1 && p[0] < b.x + b.w - 1 && p[1] > b.y + 1 && p[1] < b.y + b.h - 1;

test("graph layout: one turn per column, arrows only forward to the next column, none across a turn (F86-01)", () => {
  const g = graph(calls);
  // One turn per run of consecutive calls of the same agent, each in its own column.
  assert.equal(g.nodes.length, g.columns);
  assert.deepEqual(new Set(g.nodes.map((n) => n.col)).size, g.nodes.length, "never two turns in a column");
  assert.equal(g.edges.length, g.nodes.length - 1);
  const col = new Map(g.nodes.map((n) => [n.id, n.col]));
  for (const e of g.edges) assert.equal(col.get(e.to)! - col.get(e.from)!, 1, `${e.from} > ${e.to} goes to the next column`);

  const l = layoutGraph(g.columns, g.nodes, g.edges, 5);
  const boxes = [...l.boxes.values()];
  for (const e of l.edges) {
    for (const p of e.points) {
      assert.ok(p[0] >= 0 && p[0] <= l.width && p[1] >= 0 && p[1] <= l.height, `${e.edge.from}>${e.edge.to} stays in the drawing`);
      assert.ok(!boxes.some((b) => inside(p, b)), `${e.edge.from}>${e.edge.to} does not cross a turn at ${p.join(",")}`);
    }
  }
});
