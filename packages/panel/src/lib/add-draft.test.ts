import assert from "node:assert/strict";
import { test } from "node:test";
import { begunName, begunTab, draft, inGuide, EMPTY, keep, parseDraft, unconfirm } from "./add-draft.ts";

test("the draft is read back whole or not at all, and holds only its keys: no room for a token", () => {
  const stored = new Map<string, string>();
  // Defined, not assigned: newer Node has a getter of its own there.
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) } });
  keep({ tab: "new", form: { name: "gym", owner: "acme" }, confirmed: ["source"], added: { id: "a1", name: "gym" } });
  const text = [...stored.values()][0]!;
  assert.deepEqual(Object.keys(JSON.parse(text) as object).sort(), ["added", "confirmed", "form", "parent", "path", "repo", "tab", "where"]);
  assert.deepEqual(parseDraft(text), draft());
  const skipped = { ...EMPTY, confirmed: ["skipped" as const] };
  assert.deepEqual(parseDraft(JSON.stringify(skipped)), skipped);
  for (const bad of [null, "", "{", "[]", JSON.stringify({ ...EMPTY, token: "github_pat_x" }), JSON.stringify({ ...EMPTY, form: { token: "x" } }), JSON.stringify({ ...EMPTY, confirmed: ["x"] }), JSON.stringify({ ...EMPTY, confirmed: ["skipped", "x"] }),JSON.stringify({ ...EMPTY, added: { id: "a", name: "b", token: "x" } })]) assert.equal(parseDraft(bad), null, String(bad));
});

test("the name of a path begun, and none before its first step", () => {
  assert.equal(begunName({ ...EMPTY, path: "/w/gym" }), "");
  assert.equal(begunName({ ...EMPTY, confirmed: ["source"], path: "/w/gym/" }), "gym");
  assert.equal(begunName({ ...EMPTY, confirmed: ["source"], where: "github", repo: "acme/shop" }), "shop");
});

test("a project that is ready is not still to finish", () => {
  const added = { id: "a1", name: "gym" };
  const existing = { ...EMPTY, tab: "existing" as const, confirmed: ["source" as const], added };
  assert.equal(begunName(existing), "gym");
  for (const end of ["github", "skipped"] as const) assert.equal(begunName({ ...existing, confirmed: ["source", end] }), "");
  const onNew = { ...EMPTY, tab: "new" as const, confirmed: ["name" as const, "where" as const], added };
  assert.equal(begunName({ ...onNew, form: { github: false } }), "");
  assert.equal(begunName({ ...onNew, form: { github: true } }), "gym");
});

test("the terminals of the guide are its own until the project is opened, or the guide given up (F177-R9)", () => {
  const ready = { ...EMPTY, tab: "new" as const, form: { github: false }, confirmed: ["name" as const, "where" as const], added: { id: "a1", name: "gym" } };
  assert.equal(begunName(ready), "");
  assert.equal(inGuide(ready), true);
  assert.equal(inGuide({ ...EMPTY, confirmed: ["source"], path: "/w/gym" }), true);
  assert.equal(inGuide(EMPTY), false);
});

test("each tab keeps its own steps, and the one begun is found from the other", () => {
  keep({ ...EMPTY, confirmed: ["source", "name", "where"] });
  assert.deepEqual(unconfirm("name", "where"), ["source"]);
  const onNew = { ...EMPTY, tab: "new" as const, path: "/w/gym", confirmed: ["source" as const] };
  assert.equal(begunTab(onNew), "existing");
  assert.equal(begunName(onNew), "gym");
  const onExisting = { ...EMPTY, tab: "existing" as const, form: { name: "shop" }, confirmed: ["name" as const] };
  assert.equal(begunTab(onExisting), "new");
  assert.equal(begunName(onExisting), "shop");
});
