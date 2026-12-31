import assert from "node:assert/strict";
import { test } from "node:test";
import { appLabel, appShown, appState, canvasMode, chooseCanvas, deviceChange, lastView, modeChange, onRoute, savedApps, savedViews, viewGone } from "./app.ts";
import type { Selection, Version } from "./studio.ts";

const PANEL = 29_990;
const at = (path: string) => ({ port: 3000, path, https: false });

test("the canvas: the address's choice if it can be used, else the prototypes, else the app (F177, RQ8)", () => {
  const all = { prototype: true, compare: true };
  const none = { prototype: false, compare: false };
  for (const mode of ["app", "prototype", "compare"] as const) assert.equal(canvasMode(mode, all), mode);
  assert.equal(canvasMode(undefined, all), "prototype");
  assert.equal(canvasMode("other", all), "prototype");
  assert.equal(canvasMode(undefined, none), "app", "«No port»");
  assert.equal(canvasMode("prototype", none), "app");
  assert.equal(canvasMode("compare", { prototype: true, compare: false }), "prototype");
});

test("the state of the app from the check; 4xx and 5xx are the app's own page", () => {
  const state = (status: number, frame: "yes" | "no" | "unknown" = "yes") => appState(at("/"), { reachable: true, status, frame });
  assert.equal(appState(undefined, undefined), "none");
  assert.equal(appState(at("/"), undefined), undefined);
  assert.equal(appState(at("/"), { reachable: false }), "unreachable");
  assert.deepEqual([state(200), state(404), state(500), state(302, "unknown"), state(401), state(403), state(200, "no"), state(401, "no")], ["ready", "ready", "ready", "redirect", "signin", "signin", "forbidden", "forbidden"]);
  assert.deepEqual((["ready", "redirect", "signin", "unreachable", "forbidden", "none", undefined] as const).map(appShown), [true, true, true, false, false, false, false]);
});

test("«Compare»: the app goes to the screen's route, under the address written; a variable route stays there", () => {
  const go = (path: string, route: string | null) => onRoute(at(path), route, PANEL).path;
  assert.equal(go("/", "/checkout/pay"), "/checkout/pay");
  assert.equal(go("/app/", "/checkout"), "/app/checkout");
  assert.equal(go("/app?x=1#y", "/checkout"), "/app/checkout");
  for (const route of ["/", null, "/orders/[id]", "/orders/:id", "/docs/*", "//evil.example"]) assert.equal(go("/app", route), "/app", String(route));
});

test("the label and the saved addresses: only valid ones, never the panel's port (SEC-154-01)", () => {
  assert.equal(appLabel(at("/")), "localhost:3000");
  assert.equal(appLabel(at("/app")), "localhost:3000/app");
  assert.deepEqual(savedApps({ a: { port: 3000, path: "/", https: true }, b: { port: PANEL, path: "/" }, c: { port: 1, path: "//x" }, d: null, e: "3000" }, PANEL), { a: { port: 3000, path: "/", https: true } });
  for (const raw of [undefined, null, "x", 3]) assert.deepEqual(savedApps(raw, PANEL), {});
});

test("the canvas's device and the screen beside the app; why a view cannot be used", () => {
  const version = (route: string, device: Version["device"], toDo = false) => ({ id: `${route}-${device}`, device, toDo, group: { route } }) as unknown as Version;
  const versions = [version("/", "mobile"), version("/pay", "mobile"), version("/pay", "desktop"), version("/pay", "tablet", true)];
  const on = (params: Record<string, string>, projects: number | null = 1, list = versions) => {
    const { shows, device, beside, blocked } = chooseCanvas(params, { versions: list, version: list[1] }, projects);
    return [shows, device, beside?.id, blocked];
  };
  assert.deepEqual(on({}), ["prototype", "mobile", "/pay-mobile", {}]);
  assert.deepEqual(on({ device: "desktop", canvas: "app" }), ["app", "desktop", "/pay-desktop", {}], "the app takes the device asked, the screen of the same route goes beside it");
  assert.deepEqual(on({ device: "tablet", canvas: "app" }), ["app", "tablet", undefined, { compare: "noScreen" }], "a screen to do is not one");
  assert.deepEqual(on({ device: "tablet", canvas: "prototype" }), ["prototype", "mobile", undefined, { compare: "noScreen" }], "the prototype keeps its own device");
  assert.deepEqual(on({ canvas: "compare" }), ["compare", "mobile", "/pay-mobile", {}]);
  assert.deepEqual(on({}, 0, []), ["app", "mobile", undefined, { prototype: "noPrototypes", compare: "noPrototypes" }]);
  assert.deepEqual(on({ canvas: "compare" }, null, []), ["compare", "mobile", undefined, {}], "nothing is refused while the prototypes are read");
});

test("another device or view, for the studio and the last view alike (F169, F177)", () => {
  const group = { route: "/pay", planned: true, versions: [] as Version[] };
  const version = (device: Version["device"], toDo = false) => ({ id: `pay-${device}`, device, toDo, group }) as unknown as Version;
  group.versions = [version("mobile"), version("desktop"), version("tablet", true)];
  const selection = { versions: group.versions, version: group.versions[0] };
  assert.deepEqual(deviceChange("app", selection, "tablet"), { device: "tablet" }, "the app shows any device");
  assert.deepEqual(deviceChange("compare", selection, "desktop"), { screen: "pay-desktop", device: "desktop", rev: "", compare: "", canvas: "compare" });
  assert.equal(deviceChange("compare", selection, "tablet")?.canvas, "prototype", "nothing to compare with a screen to do");
  assert.equal(deviceChange("prototype", { versions: [], version: undefined }, "mobile"), null, "no screen of the route on that device");
  const choice = chooseCanvas({ device: "desktop", canvas: "app" }, selection, 1);
  assert.deepEqual(modeChange("app", choice, selection.version), { canvas: "app", device: "desktop" });
  assert.deepEqual(modeChange("compare", choice, selection.version), { canvas: "compare", device: "desktop", screen: "pay-desktop", rev: "", compare: "" });
});

test("the last view: ids only, nothing while nothing is shown, and gone with its screen or its design project (F177, RQ9)", () => {
  const version = { id: "pay-mobile", device: "mobile", toDo: false } as unknown as Version;
  const project = { id: "shop" } as Selection["project"];
  const on = (shows: "prototype" | "app" | "compare", rev: number | undefined, connected = false) => lastView({ project, version, rev }, { shows, device: "mobile" }, connected);
  assert.deepEqual(on("prototype", 2), { design: "shop", screen: "pay-mobile", device: "mobile", canvas: "prototype" });
  assert.equal(on("prototype", undefined), null, "a screen to do has nothing to look at");
  assert.equal(on("app", 2), null, "no address for the app");
  assert.equal(on("app", undefined, true)?.canvas, "app");
  assert.deepEqual(lastView({ project: undefined, version: undefined, rev: undefined }, { shows: "app", device: "desktop" }, true), { design: "", screen: "", device: "desktop", canvas: "app" }, "a project without prototypes");
  assert.deepEqual([viewGone({ project, gone: false }, "shop"), viewGone({ project, gone: true }, "shop"), viewGone({ project, gone: false }, "old"), viewGone({ project: undefined, gone: false }, "old"), viewGone({ project, gone: false }, ""), viewGone({ project, gone: false }, undefined)], [false, true, true, true, false, false]);
});

test("the saved last views: only whole ones, and nothing but their four fields", () => {
  const view = { design: "shop", screen: "pay-mobile", device: "mobile", canvas: "compare" };
  assert.deepEqual(savedViews({ a: { ...view, name: "Pagamento" }, b: { ...view, device: "tv" }, c: { ...view, canvas: "" }, d: { ...view, screen: 3 }, e: null, f: "x" }), { a: view });
  for (const raw of [undefined, null, "x", 3]) assert.deepEqual(savedViews(raw), {});
});
