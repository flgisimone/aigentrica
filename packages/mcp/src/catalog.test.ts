// The «@aigentrica/mcp/catalog» export (F17): it reads the package's agents/ and package.json points to the files tsc produces.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { AGENTS_DIR, loadCatalog, subagentIds, subagentsDir } from "./catalog.ts";

test("loadCatalog: agents/ three levels up, five departments and 56 agents", () => {
  assert.equal(AGENTS_DIR, join(import.meta.dirname, "..", "..", "..", "agents"));
  const catalog = loadCatalog();
  assert.equal(catalog.length, 5);
  assert.equal(catalog.flatMap((d) => d.agents).length, 56);
});

test("exports: ./catalog porta a JavaScript e tipi di src/catalog.ts dentro dist", () => {
  const pkg = JSON.parse(readFileSync(join(import.meta.dirname, "..", "package.json"), "utf8")) as {
    exports: Record<string, { types: string; default: string }>;
    files: string[];
  };
  assert.deepEqual(pkg.exports["./catalog"], { types: "./dist/mcp/src/catalog.d.ts", default: "./dist/mcp/src/catalog.js" });
  assert.ok(existsSync(join(import.meta.dirname, "catalog.ts")));
  assert.ok(pkg.files.includes("dist") && pkg.files.includes("agents"));
});

test("subagentIds: each of the 56 subagents leads to its agent", () => {
  for (const lang of ["it", "en"] as const) {
    const ids = subagentIds(loadCatalog(), subagentsDir(lang));
    assert.equal(ids.size, 56, lang);
    assert.equal(new Set(ids.values()).size, 56, lang);
    assert.equal(ids.get("sw-architect"), "AISA-02", lang);
  }
});
