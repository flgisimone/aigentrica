import { test } from "node:test";
import assert from "node:assert/strict";
import { formatWeekly, lastMonthsRange, toWeekly, weekStartOf } from "./stats-lib.ts";

test("the period ends yesterday and covers the requested months", () => {
  assert.deepEqual(lastMonthsRange(new Date("2026-11-15T10:00:00Z"), 3), { start: "2026-08-15", end: "2026-11-14" });
  assert.deepEqual(lastMonthsRange(new Date("2026-03-01T00:00:00Z"), 1), { start: "2026-01-29", end: "2026-02-28" });
});

test("the week starts on Monday", () => {
  assert.equal(weekStartOf("2026-11-16"), "2026-11-16"); // Monday
  assert.equal(weekStartOf("2026-11-15"), "2026-11-09"); // Sunday
  assert.equal(weekStartOf("2026-01-01"), "2025-12-29"); // across the year
});

test("the days are summed per week in chronological order", () => {
  const weekly = toWeekly([
    { day: "2026-11-16", downloads: 4 },
    { day: "2026-11-09", downloads: 1 },
    { day: "2026-11-15", downloads: 2 },
    { day: "2026-11-17", downloads: 0 },
  ]);
  assert.deepEqual(weekly, [
    { weekStart: "2026-11-09", downloads: 3 },
    { weekStart: "2026-11-16", downloads: 4 },
  ]);
  assert.deepEqual(toWeekly([]), []);
});

test("the bars are proportional to the maximum and empty if everything is zero", () => {
  const lines = formatWeekly(
    [
      { weekStart: "2026-11-02", downloads: 10 },
      { weekStart: "2026-11-09", downloads: 5 },
    ],
    10,
  );
  assert.deepEqual(lines, ["2026-11-02  10  ██████████", "2026-11-09   5  █████"]);
  assert.deepEqual(formatWeekly([{ weekStart: "2026-11-02", downloads: 0 }]), ["2026-11-02  0  "]);
});
