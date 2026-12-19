// F140-IA-03: every internal link keeps the project of the address, in one point (href); the Workspace ignores it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { href, parseHash, setProject, withInspect } from "./route.ts";

test("href keeps the current project, unless the link changes it or leads to the Workspace (F140-IA-03)", () => {
  setProject("");
  assert.equal(href("plan"), "#/plan");
  setProject("a1b2");
  assert.equal(href("plan"), "#/plan?project=a1b2");
  assert.equal(href("findings", "", { prio: "P1" }), "#/findings?project=a1b2&prio=P1");
  assert.equal(href("overview", "", { project: "c3d4" }), "#/?project=c3d4", "a link that changes the project");
  assert.equal(href("prototypes", "", { design: "catalogo" }), "#/prototypes?project=a1b2&design=catalogo", "the design project does not replace the registry's (F140-09)");
  assert.equal(href("workspace"), "#/workspace");
  assert.equal(href("workspace", "activity"), "#/workspace/activity");
  // The inspector and the filters compose with it as before.
  const route = parseHash("#/findings?project=a1b2&prio=P1");
  assert.equal(withInspect(route, { kind: "finding", id: "x~F1" }), "#/findings?project=a1b2&prio=P1&inspect=finding%3Ax%7EF1");
  assert.equal(parseHash("#/workspace/usage").view, "workspace");
  setProject("");
});
