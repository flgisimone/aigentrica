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
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("graph layout: no arrow crosses a node, nothing leaves the drawing, labels apart (F86-01)", () => {
  const g = graph(calls);
  assert.equal(g.nodes.length, 14);
  assert.equal(g.columns.length, 3);
  const skips = g.edges.filter((e) => Math.abs(g.nodes.find((n) => n.id === e.to)!.col - g.nodes.find((n) => n.id === e.from)!.col) > 1);
  assert.ok(skips.length > 0, "the case has arrows between non-adjacent columns");
  assert.ok(g.edges.some((e) => e.count > 1), "the case has repeated handoffs");

  const l = layoutGraph(g.columns.length, g.nodes, g.edges);
  const boxes = [...l.boxes.values()];
  for (const e of l.edges) {
    for (const p of e.points) {
      assert.ok(p[0] >= 0 && p[0] <= l.width && p[1] >= 0 && p[1] <= l.height, `${e.edge.from}>${e.edge.to} stays in the drawing`);
      assert.ok(!boxes.some((b) => inside(p, b)), `${e.edge.from}>${e.edge.to} does not cross a node at ${p.join(",")}`);
    }
  }
  const labels = l.edges.flatMap((e) => (e.label ? [e.label] : []));
  assert.equal(labels.length, g.edges.filter((e) => e.count > 1).length);
  labels.forEach((a, i) => {
    assert.ok(!boxes.some((b) => overlap(a, b)), `${a.text} is not over a node`);
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= l.width && a.y + a.h <= l.height, `${a.text} stays in the drawing`);
    labels.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `${a.text} and ${b.text} do not overlap`));
  });
});

test("graph layout: A→B and B→A take different paths (F86-01, UI-05)", () => {
  const g = graph(chain([call("AISA-02", 3), call("AIWDA-03", 2), call("AISA-02", 1)]));
  const [ab, ba] = layoutGraph(g.columns.length, g.nodes, g.edges).edges;
  assert.notEqual(ab!.d, ba!.d);
  assert.ok(Math.abs(ab!.points[0]![1] - ba!.points.at(-1)![1]) >= 8);
});
