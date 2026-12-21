// F148 (#55): a module that copies the texts at load keeps the language of the first load after a change of language.
// The texts are read from the live binding `t` at render; a top-level value taken from `t` would not follow setLang.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const SRC = join(import.meta.dirname, "..");
/** A top-level const or let whose value is read from `t` when the module loads (a function that reads it later is fine). */
const AT_LOAD = /^(?:export )?(?:const|let) [^=]+= (?!.*=>).*\bt(?:\.|\[)/m;

test("panel texts (F148, #55): no module copies the texts of `t` at load, so a change of language reaches every view", () => {
  const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts") && !f.startsWith("texts"));
  assert.ok(files.length > 20);
  const atLoad = files.filter((f) => AT_LOAD.test(readFileSync(join(SRC, f), "utf8")));
  assert.deepEqual(atLoad, []);
});
