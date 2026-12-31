// F140-IA-03: every internal link keeps the project of the address, in one point (href); the Workspace ignores it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { activityTab, backProject, href, newProjectAlias, newProjectHref, pageOf, parseHash, pickOrAll, previewHref, previewOpen, requestHref, searchViews, SETTINGS_SECTIONS, setProject, settingsHref, studioAlias, studioHref, systemAlias, withInspect, withoutPreview, withoutStudio, workspaceTab, WORKSPACE_TABS } from "./route.ts";
import type { PanelQuestion } from "./model.ts";

test("href keeps the current project, unless the link changes it or leads to the Workspace (F140-IA-03)", () => {
  setProject("");
  assert.equal(href("plan"), "#/plan");
  setProject("a1b2");
  assert.equal(href("plan"), "#/plan?project=a1b2");
  assert.equal(href("findings", "", { prio: "P1" }), "#/findings?project=a1b2&prio=P1");
  assert.equal(href("overview", "", { project: "c3d4" }), "#/?project=c3d4", "a link that changes the project");
  assert.equal(href("prototypes", "", { design: "catalogo" }), "#/prototypes?project=a1b2&design=catalogo", "the design project does not replace the registry's (F140-09)");
  assert.equal(href("workspace"), "#/workspace");
  assert.equal(href("workspace", "settings"), "#/workspace/settings");
  // The inspector and the filters compose with it as before.
  const route = parseHash("#/findings?project=a1b2&prio=P1");
  assert.equal(withInspect(route, { kind: "finding", id: "x~F1" }), "#/findings?project=a1b2&prio=P1&inspect=finding%3Ax%7EF1");
  setProject("");
});

test("The Workspace lists the projects and holds the common settings: its old activity and usage lead to the list (F168, R64)", () => {
  for (const old of ["#/workspace/activity", "#/workspace/usage"]) {
    const route = parseHash(old);
    assert.equal(route.view, "workspace");
    assert.equal(workspaceTab(route.sub), "");
  }
  assert.equal(workspaceTab(parseHash("#/workspace/settings").sub), "settings");
});

test("F177 (RQ2): «Add project» is a page of the Workspace, after the Overview, with its own address", () => {
  assert.deepEqual([...WORKSPACE_TABS], ["", "add", "settings"], "the order of the sidebar");
  setProject("a1b2");
  assert.equal(href("workspace", "add"), "#/workspace/add", "the same from inside a project");
  setProject("");
  assert.equal(workspaceTab(parseHash("#/workspace/add?tab=new").sub), "add");
  // Each page of the Workspace takes the focus and the transition; the tabs of a page do not.
  const page = (hash: string) => pageOf(parseHash(hash));
  assert.equal(new Set(WORKSPACE_TABS.map((tab) => page(href("workspace", tab)))).size, WORKSPACE_TABS.length);
  assert.equal(page("#/workspace/add?tab=new"), page("#/workspace/add?tab=existing"));
  assert.equal(page("#/workspace/usage"), page("#/workspace"), "an old address is the Overview");
  assert.equal(page("#/agents/map"), page("#/agents/directory"));
});

test("F177 (RQ6): from the Workspace nothing leads to one project's settings, and the old addresses lead to the common ones", () => {
  setProject("");
  assert.equal(systemAlias(href("system")), "#/workspace/settings", "System without a project no longer opens the last one");
  assert.equal(systemAlias("#/system?project=a1b2&news=1"), settingsHref("news"), "«Read what's new» of an earlier version");
  for (const kept of ["#/system?project=a1b2", "#/system?project=a1b2&github=1", "#/plan", "#/workspace/settings", ""]) assert.equal(systemAlias(kept), null, kept);
  assert.ok(!searchViews("workspace").includes("system"));
  assert.ok(searchViews("plan").includes("system"));
  // A link to a section is the same from every project.
  setProject("a1b2");
  assert.deepEqual(SETTINGS_SECTIONS.map(settingsHref), ["browser", "update", "panel", "config", "projects", "rules"].map((id) => `#/workspace/settings?section=${id}`));
  setProject("");
});

test("«New project» is a tab of «Add project», and the Dev Room of before leads there (F177)", () => {
  setProject("a1b2");
  assert.equal(newProjectHref(), "#/workspace/add?tab=new");
  setProject("");
  assert.equal(newProjectAlias("#/devroom?new=1"), "#/workspace/add?tab=new");
  for (const other of ["#/devroom", "#/devroom?project=a1b2&new=1", "#/plan?new=1", newProjectHref()]) assert.equal(newProjectAlias(other), null, other);
});

test("Activity opens «Earlier sessions» at #/activity/past and for a project whose folder is gone (F148-02, #147)", () => {
  assert.equal(parseHash("#/activity/past").sub, "past");
  assert.equal(activityTab(""), "");
  assert.equal(activityTab("past"), "past");
  assert.equal(activityTab("other"), "", "an unknown sub-view is the live stream");
  assert.equal(activityTab("", true), "past", "no live stream without the folder");
});

test("a filter value the page does not know is «All» (F167, R3), such as the base-ui ids saved in old links", () => {
  assert.equal(pickOrAll("done", ["todo", "done"]), "done");
  for (const value of ["base-ui-_r_21_", "", null]) assert.equal(pickOrAll(value, ["todo", "done"]), "");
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
  assert.equal(withoutStudio(parseHash("#/devroom?project=a1b2&studio=1&design=catalogo&screen=home&rev=2&tab=compare&compare=1&device=mobile&zoom=75")), "#/devroom?project=a1b2&design=catalogo&screen=home&rev=2&tab=compare&compare=1&device=mobile&zoom=75", "closing the studio keeps the selection for the next opening");
  assert.equal(studioAlias("#/prototypes?project=a1b2&design=catalogo&screen=home"), "#/devroom?studio=1&project=a1b2&design=catalogo&screen=home");
  assert.equal(studioAlias("#/prototypes"), "#/devroom?studio=1");
  assert.equal(studioAlias("#prototypes?studio=0"), "#/devroom?studio=1", "the old address without the slash too, and one studio parameter");
  assert.equal(studioAlias("#/devroom?studio=1"), null);
  assert.equal(studioAlias("#/plan"), null);
  assert.equal(studioAlias(""), null);
  setProject("");
});

test("The last view is in the address, leaves the studio's selection there and is never open with the studio (F169, F177)", () => {
  setProject("a1b2");
  const open = previewHref(parseHash("#/devroom?project=a1b2&studio=1&design=catalogo&device=mobile"));
  assert.equal(open, "#/devroom?project=a1b2&design=catalogo&device=mobile&preview=1");
  assert.equal(withoutPreview(parseHash(open)), "#/devroom?project=a1b2&design=catalogo&device=mobile");
  assert.equal(studioHref(Object.fromEntries(parseHash(open).params)), "#/devroom?project=a1b2&studio=1&design=catalogo&device=mobile");
  assert.deepEqual(["#/devroom?preview=1", "#/devroom?preview=1&studio=1", "#/plan?preview=1", "#/devroom"].map((h) => previewOpen(parseHash(h))), [true, false, false, false]);
  setProject("");
});

test("A design request opens the studio on its form, on the prototype whatever was in view (F169, F177 RQ8)", () => {
  setProject("a1b2");
  const question = (design?: object) => ({ id: "q1", design }) as unknown as PanelQuestion;
  const base = "#/devroom?project=a1b2&studio=1&tab=approve&ask=q1";
  assert.equal(requestHref(question()), base);
  assert.equal(requestHref(question({ action: "generate", project: "shop" })), `${base}&design=shop`);
  assert.equal(requestHref(question({ action: "review", project: "shop", screen: "pay", revision: 2 })), `${base}&design=shop&screen=pay&rev=2`);
  setProject("");
});
