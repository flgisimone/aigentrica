import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  authorise,
  beginReview,
  decideReview,
  DesignError,
  listDesigns,
  NOTICE_VERSION,
  readDesign,
  readRevision,
  readyToAuthorise,
  recordNotice,
  saveBrief,
  storeRevision,
} from "./design.ts";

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
  symlinkSync(outside, join(root, "design/linked"));
  assert.equal(code(() => saveBrief(root, "linked", "x", "x")), "unsafe-path");
  assert.equal(code(() => readDesign(root, "linked")), "unsafe-path");
  assert.ok(!listDesigns(root).some((v) => v.id === "linked"));
  // design/ itself a link leading out: refused, and nothing is created outside.
  const other = fresh();
  symlinkSync(outside, join(other, "design"));
  assert.equal(code(() => saveBrief(other, "shop", "x", "x")), "unsafe-path");
  assert.deepEqual(readdirSync(outside), []);
});
