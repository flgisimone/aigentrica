import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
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

test("agent-text --lang (F133-04): the agent text in the language asked, Italian by default, other values a usage error", () => {
  const run = (...args: string[]) => spawnSync(process.execPath, [join(import.meta.dirname, "agent-text.ts"), "aisa-02", "Check the build", ...args], { encoding: "utf8" });
  assert.match(run("--lang", "en").stdout, /^You are AISA-02 · ALTAIR/m);
  assert.match(run("--lang", "en").stdout, /Check the build/);
  assert.match(run().stdout, /^Sei AISA-02 · ALTAIR/m);
  const wrong = run("--lang", "fr");
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /--lang it\|en/);
});
