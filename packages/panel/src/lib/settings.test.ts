import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULTS } from "../../../mcp/src/config.ts";
import { MAX_RULES_BYTES as SERVER_MAX } from "../../../mcp/src/common-settings.ts";
import { adopt, changes, commonFile, configFile, conflicts, dirty, edit, lineRange, localErrors, MAX_RULES_BYTES, optionOf, rebase, requestOf, rulesBytes, saved, shown, type Section } from "./settings.ts";

const config = (values = {}, fixed = {}, fingerprint = "c1", historyUnchosen = false): Section => ({ file: configFile({ state: "ok", values: { ...DEFAULTS, ...values }, fingerprint, fixed, historyUnchosen }, "it"), edits: {} });
const common = (values = {}, fingerprint = "p1"): Section => ({ file: commonFile({ state: "ok", values, fingerprint }), edits: {} });

test("settings: only the entries changed are sent, and one put back is not a change", () => {
  const start = config();
  assert.equal(shown(start, "lang"), "it", "an empty language shows the one in use");
  assert.equal(dirty(start), false);
  const off = edit(start, "history", false);
  assert.deepEqual(requestOf("config", off).body, { fingerprint: "c1", changes: { history: false } });
  assert.equal(dirty(edit(off, "history", true)), false);
  assert.deepEqual(requestOf("config", edit(start, "updateWaitHours", "48")).body.changes, { updateWaitHours: 48 });
});

test("settings: an entry fixed by the command is never sent; without the check the update's entries are not either", () => {
  const section = edit(config({}, { history: false }), "history", true);
  assert.equal(shown(section, "history"), false);
  assert.equal(dirty(section), false);
  const wait = edit(config(), "updateWaitHours", "abc");
  assert.equal(localErrors(wait).updateWaitHours, "wait");
  assert.deepEqual(changes(edit(wait, "updateCheck", false)), { updateCheck: false });
  assert.deepEqual([optionOf("panel", true), optionOf("panel", false), optionOf("lang", "en"), optionOf("history", false)], ["--panel", "--no-panel", "--lang", "--no-history"]);
});

test("settings: a section of new-projects.json sends the other's saved values, without the date nor the empty ones", () => {
  const file = { parent: "/a", rules: "one", rulesChangedAt: "2026-12-25T10:00:00.000Z" };
  const { body } = requestOf("projects", edit(edit(common(file), "parent", ""), "owner", "anna"));
  assert.deepEqual(body.values, { owner: "anna", stateRepo: false, subagents: false, reminder: true, stopCheck: true, rules: "one" });
  assert.equal(common(file).file.changedAt, file.rulesChangedAt);
});

test("settings: the file changed elsewhere; «Save anyway» keeps only the user's entries and never turns the terminal on", () => {
  const mine = edit(edit(config(), "panel", false), "history", false);
  const now = config({ terminal: false, panel: true, history: false, lang: "en" }, {}, "c2").file;
  assert.deepEqual(conflicts(mine, now), ["history"]);
  assert.deepEqual(requestOf("config", rebase(mine, now)).body, { fingerprint: "c2", changes: { panel: false } });
});

test("settings: a file read again moves a section with changes only if its own entries are the same", () => {
  const mine = edit(common({ parent: "/a" }), "parent", "/b");
  assert.equal(adopt("projects", mine, common({ parent: "/a", rules: "new" }, "p2").file).file.fingerprint, "p2");
  const kept = adopt("projects", mine, common({ parent: "/c" }, "p2").file);
  assert.equal(kept.file.fingerprint, "p1", "the save must still be refused");
  assert.equal(shown(kept, "parent"), "/b");
  assert.equal(shown(adopt("projects", common({ parent: "/a" }), common({ parent: "/c" }).file), "parent"), "/c", "without changes the file wins");
});

test("settings: after a save what was sent is clean, what was typed meanwhile is not", () => {
  const sent = edit(common(), "parent", " /link ");
  const typed = edit(sent, "owner", "anna");
  const after = saved(typed, changes(sent), common({ parent: "/real" }, "p2").file);
  assert.equal(shown(after, "parent"), "/real");
  assert.deepEqual(changes(after), { owner: "anna" });
});

test("settings: no agent chosen, the rules' bytes, the line to go to", () => {
  assert.equal(localErrors(edit(config(), "agents", null)).agents, "squadEmpty");
  assert.equal(localErrors(edit(config({ agents: "aisa" }), "agents", "")).agents, undefined, "all agents");
  assert.equal(MAX_RULES_BYTES, SERVER_MAX);
  assert.equal(rulesBytes("è\r\nb  \n"), 4);
  assert.equal(localErrors(edit(common(), "rules", "è".repeat(3001))).rules, "rulesLong");
  assert.deepEqual(lineRange("ab\ncde\nf", 2), [3, 6]);
  assert.deepEqual(lineRange("ab", 9), [0, 2]);
});

test("settings, F165-07: a history never chosen shows as it really is, off, until the panel or its own switch turns it on (PRIV-165-04)", () => {
  const start = config({ panel: false }, {}, "c1", true);
  assert.deepEqual([shown(start, "history"), dirty(start)], [false, false]);
  const on = edit(start, "history", true);
  assert.deepEqual(changes(on), { history: true }, "the same value as the file, but a choice");
  assert.equal(dirty(edit(on, "history", false)), false);

  // The panel brings the history with it, unless the user turns it off before saving.
  const panel = edit(start, "panel", true);
  assert.deepEqual([shown(panel, "history"), changes(panel)], [true, { panel: true }]);
  assert.deepEqual(changes(edit(panel, "history", false)), { panel: true, history: false });
  assert.equal(shown(edit(panel, "panel", false), "history"), false);

  // --no-panel in the command counts as the panel off; a history already chosen stays on.
  assert.equal(shown(config({}, { panel: false }, "c1", true), "history"), false);
  assert.equal(shown(config({ panel: false }), "history"), true);
  assert.equal(shown(edit(config(), "panel", false), "history"), true, "turning the panel off does not turn the history off");
});
