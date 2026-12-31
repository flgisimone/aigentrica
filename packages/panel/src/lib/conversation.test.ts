// F145-11: which session, channel and messages Conversation shows.
import assert from "node:assert/strict";
import { test } from "node:test";
import { channelView, shownSession } from "./conversation.ts";
import type { Activity } from "./model.ts";

const call = (id: string, minute: number, task: string): Activity => ({ time: `2026-12-01T10:0${minute}:00.000Z`, id, codeName: id, role: "role", department: id.split("-")[0]!, director: id.endsWith("-01"), task });
const source = { activity: [call("AIWDA-03", 2, "Review the filters"), call("AISA-05", 1, "Fix the graph")], questions: [] };

test("conversation view: the address's session, else the newest of several live ones, else the current one", () => {
  const two = [{ session: "new" }, { session: "old" }];
  assert.equal(shownSession("past", two, true), "past");
  assert.equal(shownSession("", two, true), "", "«Back to current» asks for the current one");
  assert.equal(shownSession(null, two, true), "new");
  assert.equal(shownSession(null, two, false), "", "without the history they cannot be told apart");
  assert.equal(shownSession(null, [{ session: "only" }], true), "");
  assert.equal(shownSession(null, [], true), "");
});

test("conversation view: one channel per department used; an unknown one leads to the whole session", () => {
  const all = channelView(source, "", "");
  assert.deepEqual(all.channels, ["", "AISA", "AIWDA"]);
  assert.deepEqual(all.messages.map((m) => m.call?.id), ["AISA-05", "AIWDA-03"], "oldest first");
  assert.equal(all.latest, "2026-12-01T10:02:00.000Z");
  assert.equal(all.shown, all.messages);
  assert.deepEqual(channelView(source, "AISA", "").messages.map((m) => m.call?.id), ["AISA-05"]);
  assert.equal(channelView(source, "AICA", "").channel, "", "a department with no calls");
  assert.deepEqual(channelView(null, "AISA", "graph"), { channels: [""], channel: "", messages: [], shown: [], searching: true, latest: "" }, "not read yet");
});

test("conversation view: the search narrows what is shown, not the channel; spaces alone are not a search", () => {
  const view = channelView(source, "", " GRAPH ");
  assert.deepEqual([view.searching, view.shown.length, view.messages.length], [true, 1, 2]);
  assert.equal(channelView(source, "", "nothing").shown.length, 0);
  assert.equal(channelView(source, "", "nothing").latest, "2026-12-01T10:02:00.000Z", "what is seen does not depend on the search");
  assert.deepEqual([channelView(source, "", "  ").searching, channelView(source, "", "  ").shown.length], [false, 2]);
});
