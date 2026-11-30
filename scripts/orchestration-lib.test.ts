import { test } from "node:test";
import assert from "node:assert/strict";
import { checkOrchestration, toolCalls, type Call } from "./orchestration-lib.ts";

const line = (id: string, blocks: object[], extra: object = {}) =>
  JSON.stringify({ type: "assistant", message: { id, content: blocks }, ...extra });
const use = (name: string, input: object = {}) => ({ type: "tool_use", name, input });
const ok = (calls: Call[], asked = false) => Object.fromEntries(checkOrchestration(calls, asked).map((c) => [c.criterion, c.ok]));

test("the calls are read in order, without the subagents and without texts", () => {
  const calls = toolCalls([
    line("m1", [{ type: "text", text: "ciao" }, use("mcp__aigentrica__list_agents")]),
    line("m2", [use("mcp__aigentrica__agent", { id: "aiwda-01", task: "segreto" })]),
    line("m3", [use("Read", { file_path: "x" })], { isSidechain: true }),
    line("m4", [use("Agent", { subagent_type: "Explore", prompt: "x" })]),
    "not json with \"tool_use\"",
    JSON.stringify({ type: "user", message: { content: [use("Bash")] } }),
  ]);
  assert.deepEqual(calls, [
    { message: "m1", name: "mcp__aigentrica__list_agents" },
    { message: "m2", name: "mcp__aigentrica__agent", target: "AIWDA-01" },
    { message: "m4", name: "Agent", target: "Explore" },
  ]);
});

const agent = (message: string, id: string): Call => ({ message, name: "mcp__aigentrica__agent", target: id });
const list: Call = { message: "m0", name: "mcp__aigentrica__list_agents" };
const ask: Call = { message: "mq", name: "mcp__aigentrica__ask_user" };

test("a session in order passes all criteria", () => {
  const calls = [list, agent("z", "AIBPD-01"), agent("a", "AIWDA-01"), agent("b", "AIWDA-03"), agent("c", "AIPCA-01"), ask, agent("d", "AISA-01"), agent("e", "AISA-05"), agent("f", "AIWDA-01")];
  assert.ok(Object.values(ok(calls)).every(Boolean));
});

test("subagents, specialist before the director, agents together, missing order and confirmation do not pass", () => {
  const calls: Call[] = [
    { message: "s", name: "Agent", target: "sw-cto" },
    agent("a", "AISA-05"),
    agent("b", "AIWDA-01"),
    agent("b", "AIWDA-02"),
  ];
  const result = ok(calls);
  assert.equal(result["No subagents without a request"], false);
  assert.equal(result["list_agents before agent"], false);
  assert.equal(result["Director before the specialists"], false);
  assert.equal(result["One agent at a time"], false);
  assert.equal(result["Order between departments"], false);
  // A single department that is not business is not in order: software alone is the red of F43 and F48.
  assert.equal(ok([list, agent("a", "AISA-01")])["Order between departments"], false);
  assert.equal(ok([list, agent("a", "AIBPD-01")])["Order between departments"], true);
  assert.equal(ok([list, agent("a", "AIWDA-01"), agent("b", "AISA-01"), agent("c", "AISA-02")])["User confirmation before software"], false);
  // The software director may ask for the confirmation before the specialists (VS Code test of 2026-11-22).
  assert.equal(ok([list, agent("a", "AIWDA-01"), agent("b", "AISA-01"), ask, agent("c", "AISA-02")])["User confirmation before software"], true);
  assert.equal(ok([{ message: "s", name: "Task" }], true)["No subagents without a request"], true);
});

test("without agents the criteria on agents do not pass", () => {
  const result = ok([list]);
  assert.equal(result["list_agents before agent"], false);
  assert.equal(result["Director before the specialists"], false);
});
