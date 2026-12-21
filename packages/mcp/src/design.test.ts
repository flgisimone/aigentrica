import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  authorise,
  beginReview,
  briefColours,
  decideReview,
  DesignError,
  ignoreStitch,
  importable,
  importOptions,
  IMPORT_DISCARD,
  IMPORT_OFF,
  IMPORT_PLAN,
  planScreenFromNote,
  offPlanId,
  listDesigns,
  NOTICE_VERSION,
  readDesign,
  readPlanScreens,
  readRevision,
  readyToAuthorise,
  recordNotice,
  replaceSection,
  routeId,
  routes,
  saveBrief,
  saveBriefSection,
  savePlanned,
  storeRevision,
} from "./design.ts";
import { noFileLinks } from "../test-support.ts";

const base = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-design-")));
after(() => rmSync(base, { recursive: true, force: true }));
let count = 0;
/** A new project folder for each test. */
const fresh = () => {
  const root = join(base, `p${++count}`);
  mkdirSync(root);
  return root;
};
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return error instanceof DesignError ? error.code : `other: ${(error as Error).message}`;
  }
  return "none";
};
const html = (text: string) => `<!DOCTYPE html><html><body>${text}</body></html>`;

test("the brief creates the project in draft, with the closed schema; a second brief replaces the text only", () => {
  const root = fresh();
  saveBrief(root, "shop", "Shop", "# Product Brief\n");
  const design = readDesign(root, "shop")!;
  assert.equal(design.name, "Shop");
  assert.deepEqual(design.screens, {});
  saveBrief(root, "shop", undefined, "# Product Brief\n\n# Design Brief");
  assert.equal(readFileSync(join(root, "design/shop/brief.md"), "utf8"), "# Product Brief\n\n# Design Brief\n");
  assert.equal(readDesign(root, "shop")!.createdAt, design.createdAt);
  assert.equal(code(() => saveBrief(root, "../up", "x", "x")), "slug");
  assert.equal(code(() => saveBrief(root, "Shop", "x", "x")), "slug");
});

test("F108-PRIV-01: no screen from Stitch without the current notice; without Stitch only the model's screens", () => {
  const root = fresh();
  saveBrief(root, "shop", "Shop", "brief");
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", html: html("a"), source: "stitch" })), "no-notice");
  recordNotice(root, "shop", false);
  assert.equal(readDesign(root, "shop")!.stitch, false);
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", html: html("a"), source: "stitch" })), "without-stitch");
  assert.equal(storeRevision(root, "shop", { screen: "home", html: html("a"), source: "model" }).n, 1);
  recordNotice(root, "shop", true);
  const design = readDesign(root, "shop")!;
  assert.equal(design.notice?.version, NOTICE_VERSION);
  assert.equal(design.stitch, undefined);
  assert.equal(storeRevision(root, "shop", { screen: "home", html: html("b"), source: "stitch", stitchScreen: "abc123" }).n, 2);
  // An old notice version asks again.
  const file = join(root, "design/shop/design.json");
  writeFileSync(file, readFileSync(file, "utf8").replace(`"version": ${NOTICE_VERSION},\n    "acceptedAt"`, `"version": ${NOTICE_VERSION + 1},\n    "acceptedAt"`));
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", html: html("c"), source: "stitch" })), "no-notice");
});

test("a revision is never overwritten: numbers grow, earlier unapproved ones are superseded, the approved one stays", () => {
  const root = fresh();
  saveBrief(root, "shop", "Shop", "brief");
  storeRevision(root, "shop", { screen: "home", name: "Home", device: "mobile", html: html("1"), source: "model" });
  assert.equal(beginReview(root, "shop", "home"), 1);
  decideReview(root, "shop", "home", 1, "approved", "ok");
  storeRevision(root, "shop", { screen: "home", html: html("2"), source: "model" });
  storeRevision(root, "shop", { screen: "home", html: html("3"), source: "model" });
  const states = readDesign(root, "shop")!.screens.home!.revisions.map((r) => r.state);
  assert.deepEqual(states, ["approved", "superseded", "generated"]);
  assert.equal(readRevision(root, "shop", "home", 1), html("1"));
  assert.equal(readRevision(root, "shop", "home", 3), html("3"));
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", device: "desktop", html: html("x"), source: "model" })), "screen-mismatch");
  // A file already there (design.json out of step) refuses the revision and keeps the file.
  writeFileSync(join(root, "design/shop/screens/home/4.html"), "keep");
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", html: html("4"), source: "model" })), "invalid-file");
  assert.equal(readFileSync(join(root, "design/shop/screens/home/4.html"), "utf8"), "keep");
  // A new approval supersedes the old one (F108-UX-04).
  beginReview(root, "shop", "home");
  decideReview(root, "shop", "home", 3, "approved", "");
  assert.deepEqual(readDesign(root, "shop")!.screens.home!.revisions.map((r) => r.state), ["superseded", "superseded", "approved"]);
});

test("review outcomes: changes go back to generated with the note, rejected stays rejected, only in_review can be decided", () => {
  const root = fresh();
  saveBrief(root, "shop", "Shop", "brief");
  storeRevision(root, "shop", { screen: "home", html: html("1"), source: "model" });
  assert.equal(code(() => decideReview(root, "shop", "home", 1, "approved", "")), "not-in-review");
  beginReview(root, "shop", "home");
  decideReview(root, "shop", "home", 1, "changes", "Bigger buttons");
  const revision = readDesign(root, "shop")!.screens.home!.revisions[0]!;
  assert.equal(revision.state, "generated");
  assert.equal(revision.reason, "Bigger buttons");
  beginReview(root, "shop", "home");
  decideReview(root, "shop", "home", 1, "rejected", "");
  assert.equal(code(() => beginReview(root, "shop", "home")), "not-reviewable");
  assert.equal(code(() => beginReview(root, "shop", "cart")), "no-screen");
});

test("F108-UX-02: the implementation is authorised only with an approved revision for every screen", () => {
  const root = fresh();
  saveBrief(root, "shop", "Shop", "brief");
  assert.equal(code(() => readyToAuthorise(root, "shop")), "not-approved");
  for (const screen of ["home", "cart"]) storeRevision(root, "shop", { screen, html: html(screen), source: "model" });
  beginReview(root, "shop", "home");
  decideReview(root, "shop", "home", 1, "approved", "");
  assert.equal(code(() => readyToAuthorise(root, "shop")), "not-approved");
  beginReview(root, "shop", "cart");
  decideReview(root, "shop", "cart", 1, "approved", "");
  const revisions = readyToAuthorise(root, "shop");
  assert.deepEqual(revisions, { home: 1, cart: 1 });
  assert.deepEqual(authorise(root, "shop", revisions).implementation?.revisions, { home: 1, cart: 1 });
});

test("the closed schema and the paths: unknown keys, symbolic links and missing revisions are refused", () => {
  const root = fresh();
  assert.deepEqual(listDesigns(root), []);
  saveBrief(root, "shop", "Shop", "brief");
  storeRevision(root, "shop", { screen: "home", html: html("1"), source: "model" });
  const file = join(root, "design/shop/design.json");
  const good = readFileSync(file, "utf8");
  writeFileSync(file, good.replace('"version": 1,', '"version": 1, "extra": true,'));
  assert.equal(code(() => readDesign(root, "shop")), "invalid-file");
  assert.deepEqual(listDesigns(root), [{ id: "shop", error: "design/shop/design.json" }]);
  assert.equal(readRevision(root, "shop", "home", 1), null);
  writeFileSync(file, good);
  assert.equal(readRevision(root, "shop", "home", 2), null);
  assert.equal(readRevision(root, "shop", "../x", 1), null);
  const view = listDesigns(root)[0]!;
  assert.ok("design" in view && view.brief === "brief\n");
  // A project folder that is a link leading out is never used.
  const outside = join(base, `outside${count}`);
  mkdirSync(outside);
  symlinkSync(outside, join(root, "design/linked"), "junction");
  assert.equal(code(() => saveBrief(root, "linked", "x", "x")), "unsafe-path");
  assert.equal(code(() => readDesign(root, "linked")), "unsafe-path");
  assert.ok(!listDesigns(root).some((v) => v.id === "linked"));
  // design/ itself a link leading out: refused, and nothing is created outside.
  const other = fresh();
  symlinkSync(outside, join(other, "design"), "junction");
  assert.equal(code(() => saveBrief(other, "shop", "x", "x")), "unsafe-path");
  assert.deepEqual(readdirSync(outside), []);
});

/** F121: a plan list in design.json, as the action screens writes it. */
const plan = (root: string, project: string, ids: string[]) => {
  const file = join(root, "design", project, "design.json");
  const design = JSON.parse(readFileSync(file, "utf8"));
  design.planned = ids.map((id) => ({ id, route: `/${id}`, phase: "F1", device: id.endsWith("-desktop") ? "desktop" : "mobile", description: "" }));
  writeFileSync(file, JSON.stringify(design));
};

test("F121-04: store from path keeps the bytes and gives their sha256; files outside, folders, missing and too large are refused", async (t) => {
  const root = fresh();
  saveBrief(root, "shop", "Shop", "brief");
  recordNotice(root, "shop", false);
  const bytes = Buffer.from(html("caffè ☕\r\n"));
  mkdirSync(join(root, "tmp"));
  writeFileSync(join(root, "tmp", "home.html"), bytes);
  const stored = storeRevision(root, "shop", { screen: "home", path: "tmp/home.html", source: "model" });
  assert.deepEqual(readFileSync(join(root, "design/shop/screens/home/1.html")), bytes);
  assert.equal(stored.bytes, bytes.length);
  assert.equal(stored.sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.equal(storeRevision(root, "shop", { screen: "home", path: join(root, "tmp", "home.html"), source: "model" }).n, 2);
  // The same answer for html.
  assert.equal(storeRevision(root, "shop", { screen: "home", html: "é", source: "model" }).bytes, 2);

  const outside = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-outside-")));
  writeFileSync(join(outside, "x.html"), "x");
  const skip = noFileLinks();
  await t.test("a link that leads outside is refused", { skip }, () => {
    symlinkSync(join(outside, "x.html"), join(root, "tmp", "link.html"));
    assert.equal(code(() => storeRevision(root, "shop", { screen: "home", path: "tmp/link.html", source: "model" })), "unsafe-path");
  });
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", path: join(outside, "x.html"), source: "model" })), "unsafe-path");
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", path: "../x.html", source: "model" })), "not-a-file");
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", path: "tmp", source: "model" })), "not-a-file");
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", path: "tmp/none.html", source: "model" })), "not-a-file");
  // Only HTML: a mistaken path never copies a .env into the versioned design/.
  writeFileSync(join(root, ".env"), "KEY=x");
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", path: ".env", source: "model" })), "not-a-file");
  mkdirSync(join(root, "tmp", "dir.html"));
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", path: "tmp/dir.html", source: "model" })), "not-a-file");
  writeFileSync(join(root, "tmp", "big.html"), Buffer.alloc(1_000_001));
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", path: "tmp/big.html", source: "model" })), "too-large");
  assert.equal(code(() => storeRevision(root, "shop", { screen: "home", path: "tmp/home.html", html: "x", source: "model" })), "path-and-html");
  await t.test("a link that stays inside the project is fine", { skip }, () => {
    symlinkSync(join(root, "tmp", "home.html"), join(root, "tmp", "inside.html"));
    assert.equal(storeRevision(root, "shop", { screen: "home", path: "tmp/inside.html", source: "model" }).n, 4);
  });
  rmSync(outside, { recursive: true, force: true });
});

test("F121-05: with a plan list an id off it needs extra, kept on the screen; without a list store checks nothing", () => {
  const root = fresh();
  saveBrief(root, "shop", "Shop", "brief");
  recordNotice(root, "shop", false);
  assert.equal(storeRevision(root, "shop", { screen: "anything", html: html("a"), source: "model" }).n, 1);
  plan(root, "shop", ["checkout-pay", "checkout-pay-mobile", "home"]);
  storeRevision(root, "shop", { screen: "home", html: html("a"), source: "model" });
  try {
    storeRevision(root, "shop", { screen: "promo", html: html("a"), source: "model" });
    assert.fail("stored off plan");
  } catch (error) {
    assert.ok(error instanceof DesignError);
    assert.equal(error.code, "off-plan");
    assert.deepEqual(error.list, ["checkout-pay", "checkout-pay-mobile"]);
  }
  assert.equal(readdirSync(join(root, "design/shop/screens")).includes("promo"), false);
  // A screen stored before the list, and now off it, needs a reason too.
  assert.equal(code(() => storeRevision(root, "shop", { screen: "anything", html: html("b"), source: "model" })), "off-plan");
  storeRevision(root, "shop", { screen: "promo", html: html("a"), source: "model", extra: "  Asked by the user for the campaign " });
  assert.equal(readDesign(root, "shop")!.screens.promo!.extra, "Asked by the user for the campaign");
  // The next revision needs no reason; a planned screen takes its device from the plan and ignores extra.
  assert.equal(storeRevision(root, "shop", { screen: "promo", html: html("b"), source: "model" }).n, 2);
  const mobile = storeRevision(root, "shop", { screen: "checkout-pay-mobile", html: html("a"), source: "model", extra: "no" }).design.screens["checkout-pay-mobile"]!;
  assert.equal(mobile.device, "mobile");
  assert.equal(mobile.extra, undefined);
  // When the plan takes in an off-plan screen, its reason goes at the next revision.
  plan(root, "shop", ["checkout-pay", "checkout-pay-mobile", "home", "promo"]);
  assert.equal(storeRevision(root, "shop", { screen: "promo", html: html("c"), source: "model" }).design.screens.promo!.extra, undefined);
});

test("F121: the authorisation waits for the planned screens never stored", () => {
  const root = fresh();
  saveBrief(root, "shop", "Shop", "brief");
  recordNotice(root, "shop", false);
  plan(root, "shop", ["home", "cart"]);
  storeRevision(root, "shop", { screen: "home", html: html("a"), source: "model" });
  decideReview(root, "shop", "home", beginReview(root, "shop", "home"), "approved", "");
  assert.equal(code(() => readyToAuthorise(root, "shop")), "not-approved");
  try {
    readyToAuthorise(root, "shop");
  } catch (error) {
    assert.equal((error as DesignError).detail, "cart");
  }
});

test("F121-03: ids from the routes, the plan's tables in file and row order, rows left out with their line", () => {
  assert.equal(routeId("/checkout/pay"), "checkout-pay");
  assert.equal(routeId("/"), "home");
  assert.equal(routeId("/orders/[id]/Edit"), "orders-id-edit");
  const root = fresh();
  mkdirSync(join(root, "plan"));
  // Seven routes in two phases, an Italian and an English table, the columns in another order and with an Id.
  writeFileSync(
    join(root, "plan", "02-checkout.md"),
    [
      "# F2", "", "## Schermate", "",
      "| Rotta | Dispositivo | Descrizione |", "|---|---|---|",
      "| `/checkout/pay` | | Pagamento con il gateway |",
      "| /checkout/pay | Desktop | Pagamento, desktop |",
      "| /checkout/done | desktop | Conferma |",
      "| checkout | desktop | senza barra |",
      "| /checkout/x | watch | dispositivo sconosciuto |",
      "| /checkout/pay | mobile | doppia |",
      "", "## Backlog", "", "| Rotta |", "|---|", "| /not-a-screen |",
    ].join("\n"),
  );
  writeFileSync(join(root, "plan", "10-account.md"), ["## Screens", "", "| Description | Id | Route |", "|---|---|---|", "| Home | | / |", "| Login | sign-in | /login |", "| Orders | | /orders |", "| Order | | /orders/[id] |"].join("\n"));
  writeFileSync(join(root, "plan", "03-none.md"), "## Backlog\n");
  writeFileSync(join(root, "plan", "README.md"), "## Schermate\n\n| Rotta |\n|---|\n| /readme |\n");
  const found = readPlanScreens(root);
  assert.deepEqual(found.files, ["plan/02-checkout.md", "plan/10-account.md"]);
  assert.deepEqual(
    found.planned!.map((p) => [p.id, p.route, p.device, p.phase]),
    [
      ["checkout-pay", "/checkout/pay", "mobile", "F2"],
      ["checkout-pay-desktop", "/checkout/pay", "desktop", "F2"],
      ["checkout-done", "/checkout/done", "desktop", "F2"],
      ["home", "/", "mobile", "F10"],
      ["sign-in", "/login", "mobile", "F10"],
      ["orders", "/orders", "mobile", "F10"],
      ["orders-id", "/orders/[id]", "mobile", "F10"],
    ],
  );
  assert.equal(found.planned![0]!.description, "Pagamento con il gateway");
  assert.deepEqual(found.skipped, [
    { file: "plan/02-checkout.md", line: 10, reason: "route" },
    { file: "plan/02-checkout.md", line: 11, reason: "device" },
    { file: "plan/02-checkout.md", line: 12, reason: "duplicate" },
  ]);
  // Without tables, or without plan/, there is no list.
  const empty = fresh();
  assert.deepEqual(readPlanScreens(empty), { planned: null, files: [], skipped: [] });
  mkdirSync(join(empty, "plan"));
  writeFileSync(join(empty, "plan", "01-a.md"), "## Backlog\n");
  assert.equal(readPlanScreens(empty).planned, null);
});

test("F121-03: the list in design.json, what was added and removed; stored screens stay, the name from the plan", () => {
  const root = fresh();
  saveBrief(root, "shop", "Shop", "brief");
  recordNotice(root, "shop", false);
  const row = (id: string) => ({ id, route: `/${id}`, phase: "F1", device: "mobile" as const, description: `The ${id} page` });
  assert.deepEqual(savePlanned(root, "shop", [row("home"), row("cart")]).first, true);
  assert.equal(storeRevision(root, "shop", { screen: "cart", html: html("a"), source: "model" }).design.screens.cart!.name, "The cart page");
  const again = savePlanned(root, "shop", [row("home"), row("pay")]);
  assert.deepEqual([again.first, again.added, again.removed], [false, ["pay"], ["cart"]]);
  assert.ok(readDesign(root, "shop")!.screens.cart);
  assert.equal(code(() => storeRevision(root, "shop", { screen: "cart", html: html("b"), source: "model" })), "off-plan");
  savePlanned(root, "shop", null);
  assert.equal(readDesign(root, "shop")!.planned, undefined);
  // A duplicate id never reaches design.json.
  assert.throws(() => savePlanned(root, "shop", [row("home"), row("home")]));
  assert.equal(readDesign(root, "shop")!.planned, undefined);
});

test("F121-08: a section of brief.md is replaced or added, the rest stays as it is; the Design Brief's colours", () => {
  const brief = "# Product Brief\n\nText.\n\n## Palette\n\nPrimary #1F5FD1, accent #0a0.\n\n## Type\n\nInter.\n";
  assert.equal(replaceSection(brief, "Palette", "Primary #1f5fd1."), "# Product Brief\n\nText.\n\n## Palette\n\nPrimary #1f5fd1.\n\n## Type\n\nInter.\n");
  assert.equal(replaceSection(brief, "Type", "Inter, 16 px.\n"), "# Product Brief\n\nText.\n\n## Palette\n\nPrimary #1F5FD1, accent #0a0.\n\n## Type\n\nInter, 16 px.\n");
  assert.equal(replaceSection(brief, "Screens", "### home"), `${brief}\n## Screens\n\n### home\n`);
  // A «# » heading ends the section too.
  assert.equal(replaceSection("## A\n\nold\n# B\n", "A", "new"), "## A\n\nnew\n\n# B\n");
  assert.deepEqual(briefColours(brief), ["#1f5fd1", "#0a0"]);
  const root = fresh();
  saveBrief(root, "shop", "Shop", brief);
  saveBriefSection(root, "shop", "Type", "Inter.");
  assert.equal(readFileSync(join(root, "design/shop/brief.md"), "utf8"), brief);
});

test("F121-07: import offers only the Stitch screens neither stored nor discarded; off-plan ids from the title", () => {
  const root = fresh();
  saveBrief(root, "shop", "Shop", "# Brief\n");
  recordNotice(root, "shop", true);
  storeRevision(root, "shop", { screen: "home", html: html("x"), source: "stitch", stitchScreen: "s1" });
  ignoreStitch(root, "shop", ["s2"]);
  ignoreStitch(root, "shop", ["s2", "s3"]);
  const design = readDesign(root, "shop")!;
  assert.deepEqual(design.ignored, ["s2", "s3"]);
  const list = [
    { id: "s1", title: "Home" },
    { id: "s2", title: "Promo" },
    { id: "s4", title: "Order summary" },
    { id: "s4", title: "Order summary" },
    { id: "s5", title: "Home" },
  ];
  assert.deepEqual(importable(design, list).map((s) => s.id), ["s4", "s5"]);
  const taken = new Set(["home", "home-2"]);
  assert.equal(offPlanId("Order summary", taken), "order-summary");
  assert.equal(offPlanId("Home", taken), "home-3");
  assert.equal(offPlanId("¿?", new Set()), "home");
});

test("F131-03: mobile first, a tablet or desktop version only after the mobile one of its route; routes() groups the versions", () => {
  const root = fresh();
  saveBrief(root, "shop", "Shop", "brief");
  recordNotice(root, "shop", false);
  const row = (id: string, route: string, device: "mobile" | "tablet" | "desktop") => ({ id, route, phase: "F1", device, description: "" });
  savePlanned(root, "shop", [row("checkout-pay-desktop", "/checkout/pay", "desktop"), row("checkout-pay", "/checkout/pay", "mobile"), row("home", "/", "mobile")]);
  try {
    storeRevision(root, "shop", { screen: "checkout-pay-desktop", html: html("d"), source: "model" });
    assert.fail("desktop before mobile");
  } catch (error) {
    assert.equal((error as DesignError).code, "mobile-first");
    assert.equal((error as DesignError).detail, "/checkout/pay");
    assert.deepEqual((error as DesignError).list, ["checkout-pay"]);
  }
  assert.equal(readdirSync(join(root, "design/shop")).includes("screens"), false);
  storeRevision(root, "shop", { screen: "checkout-pay", html: html("m"), source: "model" });
  assert.equal(storeRevision(root, "shop", { screen: "checkout-pay-desktop", html: html("d"), source: "model" }).design.screens["checkout-pay-desktop"]!.device, "desktop");
  // Off the plan: without a route a tablet screen has no mobile to follow; with one, it joins the route's versions.
  assert.equal(code(() => storeRevision(root, "shop", { screen: "promo-tablet", device: "tablet", html: html("t"), source: "model", extra: "campaign" })), "mobile-first");
  assert.equal(code(() => storeRevision(root, "shop", { screen: "promo-tablet", device: "tablet", route: "/promo", html: html("t"), source: "model", extra: "campaign" })), "mobile-first");
  assert.equal(storeRevision(root, "shop", { screen: "promo", route: "/promo", html: html("m"), source: "model", extra: "campaign" }).design.screens.promo!.route, "/promo");
  storeRevision(root, "shop", { screen: "promo-tablet", device: "tablet", route: "/promo", html: html("t"), source: "model", extra: "campaign" });
  storeRevision(root, "shop", { screen: "banner", html: html("b"), source: "model", extra: "test" });
  // A planned screen ignores route.
  assert.equal(readDesign(root, "shop")!.screens["checkout-pay"]!.route, undefined);
  const design = readDesign(root, "shop")!;
  assert.deepEqual(routes(design), [
    { route: "/checkout/pay", planned: true, versions: [{ id: "checkout-pay", device: "mobile", toDo: false }, { id: "checkout-pay-desktop", device: "desktop", toDo: false }] },
    { route: "/", planned: true, versions: [{ id: "home", device: "mobile", toDo: true }] },
    { route: "/promo", planned: false, versions: [{ id: "promo", device: "mobile", toDo: false }, { id: "promo-tablet", device: "tablet", toDo: false }] },
    { route: null, planned: false, versions: [{ id: "banner", device: "mobile", toDo: false }] },
  ]);
  const view = listDesigns(root)[0]!;
  assert.ok("routes" in view && view.routes.length === 4);
});

test("F140-CR-02: import's question stays within 4 options; more than 2 free screens become one option with the id in the note", () => {
  const t = { plan: "Plan screen", planDescription: (ids: string) => `Free: ${ids}`, offPlan: "Off", offPlanDescription: "", discard: "Discard", discardDescription: "" };
  const screen = (id: string) => ({ id, route: `/${id}`, device: "desktop" as const });
  const two = importOptions([screen("home"), screen("cart")], t);
  assert.deepEqual(two.map((o) => o.value), ["home", "cart", IMPORT_OFF, IMPORT_DISCARD]);
  assert.equal(two[0]?.description, "/home · desktop");
  const five = importOptions(["a", "b", "c", "d", "e"].map(screen), t);
  assert.deepEqual(five.map((o) => o.value), [IMPORT_PLAN, IMPORT_OFF, IMPORT_DISCARD]);
  assert.equal(five[0]?.description, "Free: a, b, c, d, e");
  assert.deepEqual(importOptions([], t).map((o) => o.value), [IMPORT_OFF, IMPORT_DISCARD]);
  const free = ["home", "cart", "checkout"].map(screen);
  assert.equal(planScreenFromNote("  Cart ", free), "cart");
  assert.equal(planScreenFromNote("orders", free), undefined);
  assert.equal(planScreenFromNote("", free), undefined);
});
