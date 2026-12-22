// F150-08: the preview lines and the outcome of «Migration» in System, in the words of the terminal's migrate.
import assert from "node:assert/strict";
import { test } from "node:test";
import { en } from "../texts/en.ts";
import { it as texts } from "../texts/it.ts";
import { isTracked, itemText, resultText, type MigrationItem } from "./migrate.ts";

const project: MigrationItem = { kind: "project", file: ".mcp.json", tracked: true, version: "1.1.0", lang: "en", removesFile: true };
const local: MigrationItem = { kind: "local", version: "1.5.0" };
const hook: MigrationItem = { kind: "hook", file: ".claude/settings.json", tracked: false, command: "npx -y @aigentrica/mcp@1.1.0 check --hook" };

test("each item in one line, with its pinned version; only project files can be tracked by git", () => {
  assert.equal(itemText(project, texts), ".mcp.json: lo cancello, contiene solo la voce aigentrica (fissata alla 1.1.0)");
  assert.equal(itemText({ kind: "project", file: ".mcp.json", tracked: false, removesFile: false }, en), ".mcp.json: remove the aigentrica entry");
  assert.match(itemText(local, texts), /ambito local.*1\.5\.0/);
  assert.match(itemText(hook, en), /aigentrica-mcp check --hook/);
  assert.deepEqual([project, local, hook].map(isTracked), [true, false, false]);
});

test("the outcome counts what was done, left and failed, then the language and a missing Claude Code", () => {
  assert.equal(resultText({ applied: [{ item: hook, outcome: "done" }] }, texts), "1 modifica fatta.");
  const mixed = resultText({ applied: [{ item: project, outcome: "skipped" }, { item: local, outcome: "failed" }, { item: hook, outcome: "done" }], lang: "en", noClaude: true }, texts);
  assert.equal(mixed, [texts.migrate.done(1), texts.migrate.skipped(1), texts.migrate.failed(1), texts.migrate.langMoved("en"), texts.migrate.noClaude].join(" "));
});
