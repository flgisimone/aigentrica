// F145-09: the choices of the Prototypes studio, with no page: selection from the address, held revision, zoom and columns.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DesignView, RevisionState, RouteGroup } from "../../../mcp/src/design.ts";
import {
  CANVAS_MIN,
  arrowPan,
  columnRange,
  fitColumns,
  columnWidth,
  currentRevision,
  fitScale,
  hold,
  levelAbove,
  levelBelow,
  missingReason,
  pendingReviews,
  projectState,
  scaleOf,
  studioWidths,
  select,
  stageSize,
  stateOf,
  versionFor,
  wheelZoom,
  type DesignProject,
  type Device,
  type Held,
  type Screen,
} from "./studio.ts";

const at = "2026-12-15T10:00:00.000Z";
const screen = (name: string, device: Device, ...states: RevisionState[]): Screen => ({ name, device, revisions: states.map((state, i) => ({ n: i + 1, createdAt: at, source: "stitch", state })) });
const group = (route: string | null, ...versions: [string, Device, boolean?][]): RouteGroup => ({ route, planned: route !== null, versions: versions.map(([id, device, toDo = false]) => ({ id, device, toDo })) });
const project = (id: string, screens: Record<string, Screen>, routes: RouteGroup[]): DesignProject => ({ id, brief: null, routes, design: { version: 1, name: id, createdAt: at, updatedAt: at, screens } });

const shop = project(
  "shop",
  {
    "list-m": screen("List, phone", "mobile", "superseded", "approved", "generated"),
    list: screen("List", "desktop", "generated", "in_review"),
    cart: screen("Cart", "mobile", "generated"),
  },
  [group("/list", ["list-m", "mobile"], ["list", "desktop"]), group("/item", ["item", "mobile", true]), group("/cart", ["cart", "mobile"])],
);
const broken: DesignView = { id: "broken", error: "design/broken/design.json" };
const empty = project("empty", {}, []);
const list = [shop, broken, empty];
const pickOf = (params: Record<string, string>, held: Held | null = null) => {
  const s = select(list, params, held);
  return [s.project?.id, s.version?.id, s.rev, s.compare, s.tab];
};

test("studio: the project's state comes from its screens, the plan's included", () => {
  assert.equal(projectState(empty), "draft");
  assert.equal(projectState(shop), "in_review");
  const approved = screen("A", "mobile", "approved");
  assert.equal(projectState(project("p", { a: approved }, [group("/a", ["a", "mobile"])])), "approved");
  assert.equal(projectState(project("p", { a: approved }, [group("/a", ["a", "mobile"], ["b", "desktop", true])])), "generated", "a planned screen still to do");
  assert.equal(projectState(project("p", { a: screen("A", "mobile", "rejected") }, [group("/a", ["a", "mobile"])])), "generated");
});

test("studio: a screen shows its approved revision, else the last; without any it is to do", () => {
  assert.equal(currentRevision(shop.design.screens["list-m"]!)?.n, 2);
  assert.equal(currentRevision(shop.design.screens.list!)?.n, 2);
  assert.equal(currentRevision(screen("Empty", "mobile")), undefined);
  assert.equal(stateOf(shop, "list-m"), "approved");
  assert.equal(stateOf(shop, "item"), "toDo", "planned, not stored");
  assert.equal(stateOf(project("p", { a: screen("Empty", "mobile") }, []), "a"), "toDo");
});

test("studio: the address chooses project, screen, revision and tab; what it does not name falls back to the first", () => {
  assert.deepEqual(pickOf({}), ["shop", "list-m", 2, 1, "revisions"]);
  assert.deepEqual(pickOf({ design: "unknown" }), ["shop", "list-m", 2, 1, "revisions"]);
  assert.deepEqual(pickOf({ screen: "list" }), ["shop", "list", 2, 1, "revisions"]);
  assert.deepEqual(pickOf({ device: "desktop" }), ["shop", "list", 2, 1, "revisions"], "the first version of the device");
  assert.deepEqual(pickOf({ screen: "cart", device: "desktop" }), ["shop", "cart", 1, undefined, "revisions"], "the screen wins over the device");
  assert.deepEqual(pickOf({ device: "tablet" }), ["shop", "list-m", 2, 1, "revisions"], "no version for the device");
  assert.deepEqual(pickOf({ screen: "item" }), ["shop", "item", undefined, undefined, "revisions"], "still to do");
  assert.deepEqual(pickOf({ rev: "3", tab: "brief" }), ["shop", "list-m", 3, 2, "brief"]);
  for (const rev of ["9", "0", "", "x", "1.5"]) assert.deepEqual(pickOf({ rev, tab: "x" }), ["shop", "list-m", 2, 1, "revisions"], `rev=${rev}`);
  assert.deepEqual(select([], {}, null).project, undefined);
});

test("studio: a project without screens opens on the brief, an unreadable one shows nothing", () => {
  assert.deepEqual(pickOf({ design: "empty" }), ["empty", undefined, undefined, undefined, "brief"]);
  assert.deepEqual(pickOf({ design: "empty", tab: "compare" }), ["empty", undefined, undefined, undefined, "compare"]);
  assert.deepEqual(pickOf({ design: "broken" }), ["broken", undefined, undefined, undefined, "revisions"]);
  assert.equal(select(list, { design: "broken" }, null).view, undefined);
});

test("studio: the comparison is with the address's revision, else the one before, else the first of the others", () => {
  assert.equal(select(list, { rev: "1" }, null).compare, 2, "nothing before the first");
  assert.equal(select(list, { rev: "3" }, null).compare, 2);
  assert.equal(select(list, { rev: "3", compare: "1" }, null).compare, 1);
  assert.equal(select(list, { rev: "3", compare: "3" }, null).compare, 2, "never with itself");
  assert.deepEqual(select(list, { rev: "2" }, null).others, [1, 3]);
  assert.equal(select(list, { tab: "compare" }, null).comparing, true);
  assert.equal(select(list, {}, null).comparing, false);
  assert.equal(select(list, { screen: "cart", tab: "compare" }, null).comparing, false, "one revision only");
});

test("studio: a screen no longer there is gone; without a readable project nothing is", () => {
  assert.equal(select(list, { screen: "old" }, null).gone, true);
  assert.equal(select(list, { screen: "item" }, null).gone, false, "to do, but in the plan");
  assert.equal(select(list, {}, null).gone, false);
  assert.equal(select(list, { design: "broken", screen: "old" }, null).gone, false);
  assert.equal(select([], { screen: "old" }, null).gone, false, "the list is not read yet");
});

test("studio: a new revision does not replace the one in view, and it is announced once (F131-01)", () => {
  const cart = (n: number) => project("shop", { cart: screen("Cart", "mobile", ...Array<RevisionState>(n).fill("generated")) }, [group("/cart", ["cart", "mobile"])]);
  const first = select([cart(1)], {}, null);
  const start = hold(null, first);
  assert.deepEqual(start, { held: { id: "cart", latest: 1, rev: 1 }, arrived: null }, "the first sight is not an arrival");
  assert.equal(hold(start!.held, first), null, "nothing changed");

  const grown = select([cart(2)], {}, start!.held);
  assert.equal(grown.rev, 1, "the revision in view stays");
  const next = hold(start!.held, grown);
  assert.deepEqual(next, { held: { id: "cart", latest: 2, rev: 1 }, arrived: { id: "cart", name: "Cart", n: 2 } });
  assert.equal(hold(next!.held, select([cart(2)], {}, next!.held)), null, "announced once");
  assert.equal(select([cart(2)], { rev: "2" }, next!.held).rev, 2, "a choice wins over the held one");

  assert.deepEqual(hold(next!.held, select([cart(1)], {}, next!.held)), { held: { id: "cart", latest: 1, rev: 1 }, arrived: null }, "fewer revisions are not an arrival");
  assert.equal(select(list, {}, { id: "cart", latest: 1, rev: 1 }).rev, 2, "another screen's revision is not held");
  assert.equal(select(list, {}, { id: "list-m", latest: 9, rev: 9 }).rev, 2, "a held revision no longer there");
  assert.equal(hold(null, select(list, { screen: "item" }, null)), null, "nothing to hold on a screen to do");
});

test("studio: the version of a device, or why it is missing (F131-UX-01)", () => {
  const [both, toDo, mobile] = shop.routes;
  assert.equal(versionFor(both, "desktop")?.id, "list");
  assert.equal(versionFor(both, "tablet"), undefined);
  assert.equal(versionFor(undefined, "mobile"), undefined);
  assert.equal(missingReason(undefined, "mobile"), "all");
  assert.equal(missingReason(toDo, "mobile"), "all");
  assert.equal(missingReason(mobile, "desktop"), "device");
  assert.equal(missingReason(group("/x", ["x", "desktop"]), "mobile"), "mobile");
});

test("studio: the stage fits the canvas with its margins and labels, never above 100%", () => {
  assert.deepEqual(stageSize("mobile", null), { w: 390, h: 844 });
  assert.deepEqual(stageSize("mobile", "side"), { w: 828, h: 844 });
  assert.deepEqual(stageSize("mobile", "stack"), { w: 390, h: 1736 });
  assert.equal(fitScale({ w: 0, h: 0 }, "mobile", null), 1, "not measured yet");
  assert.equal(fitScale({ w: 4000, h: 4000 }, "desktop", null), 1);
  assert.equal(fitScale({ w: 784, h: 2000 }, "desktop", null), 0.5, "(784 − 64) / 1440");
  assert.equal(fitScale({ w: 2000, h: 510 }, "mobile", null), 0.5, "(510 − 64 − 24) / 844");
  assert.equal(fitScale({ w: 2000, h: 980 }, "mobile", "stack"), 0.5, "(980 − 64 − 48) / 1736: two labels");
  assert.equal(fitScale({ w: 40, h: 40 }, "desktop", "side"), 0.05, "never 0 or negative");
});

test("studio: the zoom of the address from 25 to 200 (F155-08), else the fitted one", () => {
  assert.equal(scaleOf("150", 0.4), 1.5);
  assert.equal(scaleOf("25", 0.4), 0.25);
  assert.equal(scaleOf("200", 0.4), 2);
  for (const zoom of [undefined, "", "24", "201", "10", "400", "-50", "x"]) assert.equal(scaleOf(zoom, 0.4), 0.4, `zoom=${zoom}`);
});

test("studio: zoom by levels and by wheel", () => {
  assert.deepEqual([10, 20, 25, 50, 63, 100, 199].map(levelAbove), [25, 25, 50, 75, 75, 150, 200]);
  assert.deepEqual([400, 200, 100, 63, 51, 30].map(levelBelow), [200, 150, 75, 50, 50, 25]);
  assert.equal(levelAbove(200), undefined);
  assert.equal(levelBelow(25), undefined, "the − button stops at 25 %");
  assert.equal(levelBelow(12), undefined, "below 25 % only «Fit» goes");
  assert.equal(wheelZoom(100, 0), 100);
  assert.ok(wheelZoom(100, -100) > 100 && wheelZoom(100, 100) < 100, "up zooms in, down zooms out");
  assert.equal(wheelZoom(190, -1000), 200);
  assert.equal(wheelZoom(60, 1000), 25);
});

test("studio: the arrows move the view, not the page, four times as far with Shift", () => {
  assert.deepEqual(arrowPan("ArrowLeft", false), { x: 32, y: 0 });
  assert.deepEqual(arrowPan("ArrowRight", false), { x: -32, y: 0 });
  assert.deepEqual(arrowPan("ArrowUp", true), { x: 0, y: 128 });
  assert.deepEqual(arrowPan("ArrowDown", true), { x: 0, y: -128 });
  assert.equal(arrowPan("Enter", false), undefined);
});

test("studio: a column keeps its range per view and leaves the canvas its minimum (F155-07)", () => {
  assert.deepEqual([columnWidth("devroom", "layers", null), columnWidth("devroom", "inspector", null)], [280, 0], "CR-154-03: only the left column");
  assert.deepEqual([columnWidth("studio", "layers", null), columnWidth("studio", "inspector", null)], [320, 320]);
  assert.equal(columnWidth("studio", "layers", 10), 200);
  assert.equal(columnWidth("studio", "inspector", 9999), 480);
  assert.equal(columnWidth("devroom", "inspector", 600), 0, "a width saved by 2.15 for the questions");
  assert.deepEqual([200, 300, 400].map((w) => columnWidth("devroom", "layers", w)), [240, 300, 360]);
  assert.deepEqual(columnRange("devroom", "layers", 0, 660), { def: 280, min: 240, max: 660 - CANVAS_MIN });
  assert.deepEqual(columnRange("studio", "inspector", 320, 1024), { def: 320, min: 260, max: 344 }, "1024 − 320 − 360");
});

test("studio: saved widths narrow to the view's room, the right column first, and come back (F155-09)", () => {
  assert.deepEqual(fitColumns("studio", { layers: 320, inspector: 320 }, 1184), { layers: 320, inspector: 320 }, "1440 − the sidebar: room enough");
  assert.deepEqual(fitColumns("studio", { layers: 336, inspector: 480 }, 1100), { layers: 336, inspector: 404 }, "saved at 1920 px, shown in a narrower room");
  assert.deepEqual(fitColumns("studio", { layers: 400, inspector: 480 }, 900), { layers: 280, inspector: 260 }, "inspector at its minimum, then layers");
  assert.deepEqual(fitColumns("studio", { layers: 320, inspector: 320 }, 700), { layers: 200, inspector: 260 }, "both at their minimum: the canvas gets what is left");
  assert.deepEqual(fitColumns("studio", { layers: 336, inspector: 480 }, 1664), { layers: 336, inspector: 480 }, "a wider room gives them back");
  assert.deepEqual(fitColumns("devroom", { layers: 360, inspector: 0 }, 680), { layers: 320, inspector: 0 }, "the Dev Room has only the left column");
});

test("studio: saved widths per view; the pair of 2.15.0 stays the full-window studio's (F155-07)", () => {
  const none = { layers: null, inspector: null };
  assert.deepEqual(studioWidths(undefined), { devroom: none, studio: none });
  assert.deepEqual(studioWidths({ layers: 250, inspector: 300 }), { devroom: none, studio: { layers: 250, inspector: 300 } });
  assert.deepEqual(studioWidths({ devroom: { inspector: 600 }, studio: { layers: "x" } }), { devroom: { layers: null, inspector: 600 }, studio: none });
  assert.deepEqual(studioWidths("bad"), { devroom: none, studio: none });
});

test("studio: the Dev Room's strip lists the screens whose last revision waits for a review (F153-09)", () => {
  const later = project("later", { home: screen("Home", "mobile", "in_review", "generated"), card: screen("Card", "mobile", "approved", "in_review") }, []);
  assert.deepEqual(pendingReviews([shop, broken, empty, later]), [
    { design: "shop", screen: "list", name: "List", n: 2 },
    { design: "later", screen: "card", name: "Card", n: 2 },
  ], "an earlier revision in review under a newer one does not count; unreadable and empty projects give none");
  assert.deepEqual(pendingReviews([]), []);
});
