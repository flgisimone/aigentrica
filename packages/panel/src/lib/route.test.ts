// F140-IA-03: every internal link keeps the project of the address, in one point (href); the Workspace ignores it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { activityTab, backProject, href, isNewProject, newProjectHref, parseHash, setProject, studioAlias, studioHref, withInspect, withoutStudio } from "./route.ts";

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

test("«New project» is the Dev Room without a project, whatever the current one (UX-161-01)", () => {
  setProject("a1b2");
  assert.equal(newProjectHref(), "#/devroom?new=1");
  setProject("");
  assert.equal(isNewProject(parseHash("#/devroom?new=1")), true);
  for (const other of ["#/devroom", "#/devroom?project=a1b2&new=1", "#/plan?new=1"]) assert.equal(isNewProject(parseHash(other)), false);
});

test("Activity opens «Earlier sessions» at #/activity/past and for a project whose folder is gone (F148-02, #147)", () => {
  assert.equal(parseHash("#/activity/past").sub, "past");
  assert.equal(activityTab(""), "");
  assert.equal(activityTab("past"), "past");
  assert.equal(activityTab("other"), "", "an unknown sub-view is the live stream");
  assert.equal(activityTab("", true), "past", "no live stream without the folder");
});

test("The Workspace item leads back to the last project still in the registry, else to the only one (F148-02, #147)", () => {
  const projects = [{ id: "a1", name: "Alpha" }, { id: "b2", name: "Beta" }];
  assert.equal(backProject(projects, "b2")?.name, "Beta");
  assert.equal(backProject(projects, "gone"), null, "a project removed from the registry: «Choose project»");
  assert.equal(backProject([projects[0]!], ""), projects[0]);
  assert.equal(backProject([], ""), null);
});

test("The Design Studio opens over the Dev Room; the old #/prototypes addresses lead there for ever (F153-09, F152-IA-04)", () => {
  setProject("a1b2");
  assert.equal(studioHref({ design: "catalogo" }), "#/devroom?project=a1b2&studio=1&design=catalogo");
  assert.equal(withoutStudio(parseHash("#/devroom?project=a1b2&studio=1&design=catalogo&screen=home&rev=2&tab=compare&compare=1&device=mobile&zoom=75")), "#/devroom?project=a1b2&design=catalogo&screen=home&rev=2&tab=compare&compare=1&device=mobile&zoom=75", "closing the full window keeps the selection for the studio inside the Dev Room");
  assert.equal(studioAlias("#/prototypes?project=a1b2&design=catalogo&screen=home"), "#/devroom?studio=1&project=a1b2&design=catalogo&screen=home");
  assert.equal(studioAlias("#/prototypes"), "#/devroom?studio=1");
  assert.equal(studioAlias("#prototypes?studio=0"), "#/devroom?studio=1", "the old address without the slash too, and one studio parameter");
  assert.equal(studioAlias("#/devroom?studio=1"), null);
  assert.equal(studioAlias("#/plan"), null);
  assert.equal(studioAlias(""), null);
  setProject("");
});
