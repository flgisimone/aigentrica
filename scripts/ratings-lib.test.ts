import assert from "node:assert/strict";
import { test } from "node:test";
import {
  commentStatus,
  findAnomalies,
  formatAnomalies,
  formatSummary,
  parseCommand,
  resultMessage,
  summarize,
  type RatingRow,
} from "./ratings-lib.ts";

let next = 0;
const row = (
  agent_id: string,
  rating: number,
  mcp_version = "0.5.0",
  comment = "",
  created_at = "2026-12-01T10:00:00Z",
  extra: Partial<RatingRow> = {},
): RatingRow => ({
  usage_id: `00000000-0000-4000-8000-${String(next++).padStart(12, "0")}`,
  agent_id,
  rating,
  comment,
  mcp_version,
  created_at,
  publish_consent: false,
  comment_status: "pending",
  excluded: false,
  ...extra,
});

test("summarize: average, distribution, versions from the newest, agents from the lowest average", () => {
  const out = summarize([
    row("AISA-02", 5),
    row("AISA-02", 4, "0.10.0"),
    row("AISA-02", 3, "0.9.1"),
    row("AIWDA-08", 2),
    row("AIWDA-08", 1),
  ]);
  assert.deepEqual(out.map((s) => s.agentId), ["AIWDA-08", "AISA-02"]);
  const altair = out[1]!;
  assert.equal(altair.count, 3);
  assert.equal(altair.mean, 4);
  assert.deepEqual(altair.distribution, [0, 0, 1, 1, 1]);
  assert.deepEqual(altair.byVersion.map((v) => v.version), ["0.10.0", "0.9.1", "0.5.0"]);
});

test("summarize: only non-empty comments, most recent first, short date", () => {
  const [s] = summarize([
    row("AISA-02", 2, "0.5.0", "Too generic", "2026-12-01T10:00:00Z"),
    row("AISA-02", 4, "0.5.0", "   ", "2026-12-03T10:00:00Z"),
    row("AISA-02", 5, "0.5.1", " Great ", "2026-12-02T10:00:00Z"),
  ]);
  assert.deepEqual(s!.comments, [
    { rating: 5, version: "0.5.1", date: "2026-12-02", status: "private", text: "Great" },
    { rating: 2, version: "0.5.0", date: "2026-12-01", status: "private", text: "Too generic" },
  ]);
});

test("formatSummary: empty, total, header, versions and comments on one line", () => {
  assert.deepEqual(formatSummary([]), ["No ratings."]);
  const lines = formatSummary(summarize([row("AISA-02", 3, "0.5.0", "Broken\nline")]));
  assert.equal(lines[0], "1 rating for 1 agent.");
  assert.equal(lines[2], "AISA-02  average 3.00  of 1  [1★ 0  2★ 0  3★ 1  4★ 0  5★ 0]");
  assert.equal(lines[3], "  0.5.0: average 3.00 of 1");
  assert.equal(lines[4], "  - 2026-12-01 3★ (0.5.0) [private] Broken line");
});

test("summarize: excluded ratings do not count and are shown apart", () => {
  const [s] = summarize([row("AISA-02", 5), row("AISA-02", 1, "0.5.0", "spam", undefined, { excluded: true })]);
  assert.equal(s!.count, 1);
  assert.equal(s!.mean, 5);
  assert.equal(s!.excluded, 1);
  assert.deepEqual(s!.comments, []);
  assert.match(formatSummary([s!])[2]!, /excluded 1$/);
  const [only] = summarize([row("AISA-03", 1, "0.5.0", "", undefined, { excluded: true })]);
  assert.match(formatSummary([only!])[2]!, /^AISA-03  average –  of 0 /);
});

test("commentStatus: private without consent, then the moderation status", () => {
  assert.equal(commentStatus({ publish_consent: false, comment_status: "approved" }), "private");
  assert.equal(commentStatus({ publish_consent: true, comment_status: "pending" }), "pending");
  assert.equal(commentStatus({ publish_consent: true, comment_status: "approved" }), "published");
  assert.equal(commentStatus({ publish_consent: true, comment_status: "rejected" }), "rejected");
});

test("findAnomalies: 5 ratings to the same agent in less than an hour are a spike, 4 are not", () => {
  const at = (minute: number) => `2026-12-01T10:${String(minute).padStart(2, "0")}:00Z`;
  const spike = [0, 10, 20, 30, 59].map((m) => row("AISA-02", 5, "0.5.0", "", at(m)));
  const [a] = findAnomalies([...spike, row("AISA-02", 5, "0.5.0", "", "2026-12-01T12:00:00Z")]);
  assert.equal(a!.kind, "spike");
  assert.deepEqual(a!.usageIds, spike.map((r) => r.usage_id));
  assert.deepEqual(findAnomalies(spike.slice(0, 4)), []);
  assert.deepEqual(findAnomalies(spike.map((r) => ({ ...r, excluded: true }))), []);
  const late = [0, 15, 30, 45].map((m) => row("AISA-02", 5, "0.5.0", "", at(m))).concat(row("AISA-02", 5, "0.5.0", "", "2026-12-01T11:00:00Z"));
  assert.deepEqual(findAnomalies(late), []);
});

test("findAnomalies: comments equal after normalization, also on different agents", () => {
  const a = row("AISA-02", 5, "0.5.0", "The best!");
  const b = row("AIWDA-08", 5, "0.5.0", "  the BEST ", "2026-12-05T10:00:00Z");
  const [d] = findAnomalies([a, b, row("AISA-02", 4, "0.5.0", "Altro")]);
  assert.equal(d!.kind, "duplicate comment");
  assert.match(d!.detail, /^2 times \(AISA-02, AIWDA-08\): «the best»$/);
  assert.deepEqual(d!.usageIds, [a.usage_id, b.usage_id]);
  assert.deepEqual(formatAnomalies([]), []);
  assert.match(formatAnomalies([d!])[1]!, /--exclude/);
});

test("parseCommand: summary, moderation, actions with a valid code", () => {
  const id = "3f2b9c1e-8a4d-4f6b-9c2e-1d7a5b8e0f42";
  assert.deepEqual(parseCommand([]), { kind: "summary" });
  assert.deepEqual(parseCommand(["--moderate"]), { kind: "moderate" });
  assert.deepEqual(parseCommand(["--revoke", id.toUpperCase()]), { kind: "action", action: "revoke", usageId: id });
  for (const flag of ["--exclude", "--include", "--delete"]) assert.equal(parseCommand([flag, id]).kind, "action");
  for (const args of [["--approve", id], ["--exclude"], ["--exclude", "x"], ["--moderate", id], ["--delete", id, id]]) {
    assert.deepEqual(parseCommand(args), { kind: "usage" }, args.join(" "));
  }
});

test("resultMessage: outcomes of moderate_rating", () => {
  assert.match(resultMessage("ok"), /within an hour/);
  assert.match(resultMessage("not_found"), /No rating/);
  assert.match(resultMessage("not_publishable"), /consent/);
  assert.match(resultMessage(undefined), /Unexpected/);
});
