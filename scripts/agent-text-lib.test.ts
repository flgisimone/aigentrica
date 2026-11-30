import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCatalog } from "../packages/mcp/src/catalog.ts";
import { selectSquad } from "../packages/mcp/src/prompt.ts";
import { flowSizes, sizesReport, tokens } from "./agent-text-lib.ts";

test("flowSizes: only rules and library of a department already loaded are repeated (AISA-06 after AISA-01)", () => {
  const flow = flowSizes(selectSquad(loadCatalog()), "2026-11-25");
  assert.deepEqual(flow.map((f) => f.id), ["AIBPD-01", "AIWDA-01", "AIPCA-01", "AISA-01", "AISA-06"]);
  assert.deepEqual(flow.filter((f) => f.repeated > 0).map((f) => f.id), ["AISA-06"]);
  const last = flow.at(-1)!;
  assert.equal(last.repeated, last.sizes.rules + last.sizes.library);
  // F41: AISA-06 receives the reference, the others the whole text as before.
  assert.ok(last.total < last.before - 3000);
  for (const f of flow.slice(0, -1)) assert.equal(f.total, f.before, f.id);
});

test("sizesReport: stessa data, stessi numeri; token stimati come byte / 4", () => {
  assert.equal(sizesReport("2026-11-25"), sizesReport("2026-11-25"));
  assert.match(sizesReport("2026-11-25"), /## Italiano[\s\S]*## Inglese/);
  assert.equal(tokens(10), 3);
});
