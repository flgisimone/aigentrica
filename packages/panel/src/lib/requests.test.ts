// F158-05: the list of the requests to open a project.
import assert from "node:assert/strict";
import { test } from "node:test";
import { added, leaving, without, type OpenRequest } from "./requests.ts";

test("one request for each project, the newest first, three at most; a repeated one has a new key (UX-158-04)", () => {
  let list: OpenRequest[] = [];
  for (const project of ["a", "b", "a"]) list = added(list, project);
  assert.deepEqual(list.map((r) => r.project), ["a", "b"]);
  assert.ok(list[0]!.key > list[1]!.key);
  for (const project of ["c", "d"]) list = added(list, project);
  assert.deepEqual(list.map((r) => r.project), ["d", "c", "a"]);
  assert.equal(new Set(list.map((r) => r.key)).size, 3);
  assert.deepEqual(without(list, "c").map((r) => r.project), ["d", "a"]);
  const left = leaving(list, (p) => p === "c");
  assert.deepEqual(left.map((r) => r.leaving ?? false), [false, true, false]);
  assert.equal(leaving(left, (p) => p === "c"), left, "nothing new: the same list");
  assert.equal(added(left, "c")[0]!.leaving, undefined, "asked again while it goes: it stays");
});
