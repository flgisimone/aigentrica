// SEC-150-03 and SEC-150-05: which `latest` the launcher may install.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseCandidate, compareVersions, deprecated, highest, type ChooseInput } from "./versions.ts";

const INTEGRITY = `sha512-${"A".repeat(86)}==`;
const PUBLISHED = "2027-01-10T10:00:00.000Z";
const HOUR = 3_600_000;

const packument = (latest: unknown, extra: Record<string, unknown> = {}) => ({
  "dist-tags": { latest },
  versions: { [String(latest)]: { dist: { integrity: INTEGRITY }, ...extra } },
  time: { [String(latest)]: PUBLISHED },
});
const input = (over: Partial<ChooseInput> = {}): ChooseInput => ({
  packument: packument("2.14.0"),
  current: "2.13.0",
  installed: ["2.13.0"],
  invalid: [],
  now: Date.parse(PUBLISHED) + 25 * HOUR,
  waitHours: 24,
  force: false,
  ...over,
});
const none = (over: Partial<ChooseInput>, reason: RegExp) => {
  const choice = chooseCandidate(input(over));
  assert.ok("none" in choice, JSON.stringify(choice));
  assert.match(choice.none, reason);
};

test("compareVersions and highest: numeric, x.y.z only", () => {
  assert.ok(compareVersions("2.10.0", "2.9.9") > 0);
  assert.equal(compareVersions("2.13.0", "2.13.0"), 0);
  assert.throws(() => compareVersions("2.13.0-rc.1", "2.13.0"));
  assert.equal(highest(["2.13.0", "2.13.10", "2.13.9", "junk"]), "2.13.10");
});

test("a newer x.y.z latest, published more than the wait ago, is the candidate", () => {
  assert.deepEqual(chooseCandidate(input()), { candidate: { version: "2.14.0", integrity: INTEGRITY, publishedAt: Date.parse(PUBLISHED) }, latest: "2.14.0" });
});

test("SEC-150-03: never older, equal, a prerelease, below the launcher's threshold or failed before", () => {
  none({ packument: packument("2.12.9"), current: "2.11.0", installed: [] }, /below 2.13.0/);
  none({ packument: packument("1.39.0"), current: undefined, installed: [] }, /below/);
  none({ packument: packument("2.13.0") }, /up to date/);
  none({ packument: packument("2.13.5"), installed: ["2.13.0", "2.13.6"] }, /up to date/);
  for (const bad of ["2.14.0-rc.1", "v2.14.0", "0.0.0-stage", "2.14", 214, null]) none({ packument: packument(bad) }, /no x.y.z/);
  none({ invalid: ["2.14.0"] }, /failed verification/);
});

test("SEC-150-05: deprecated, without integrity or time, or within the wait → no candidate; force skips only the wait", () => {
  none({ packument: packument("2.14.0", { deprecated: "broken" }) }, /deprecated/);
  none({ packument: { ...packument("2.14.0"), versions: { "2.14.0": { dist: { integrity: "sha1-abc" } } } } }, /sha512/);
  none({ packument: { ...packument("2.14.0"), time: {} } }, /publication time/);
  none({ now: Date.parse(PUBLISHED) + 23 * HOUR }, /24 h wait/);
  none({ now: Date.parse(PUBLISHED) + 30 * HOUR, waitHours: 48 }, /48 h wait/);
  assert.ok("candidate" in chooseCandidate(input({ now: Date.parse(PUBLISHED) + HOUR, force: true })));
  none({ force: true, packument: packument("2.14.0", { deprecated: "broken" }) }, /deprecated/);
  assert.equal(deprecated(packument("2.14.0", { deprecated: "x" }), "2.14.0"), true);
  assert.equal(deprecated(packument("2.14.0"), "2.14.0"), false);
});
