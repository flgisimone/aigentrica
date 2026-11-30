import assert from "node:assert/strict";
import { test } from "node:test";
import { legalUrl, setLang } from "./texts/index.ts";
import { createRatings, formMessage, MAX_COMMENT, notice, parseForm, previewText, ratingForm, REMINDER_AFTER_MS, type Rating } from "./ratings.ts";

/** Fake fetch: it records the requests and answers with the given status (or fails like a missing network). */
function fakeFetch(status: number | "offline") {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(init.body as string) });
    if (status === "offline") throw new TypeError("fetch failed");
    return new Response(null, { status });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

function setup(status: number | "offline" = 201) {
  let clock = 1_000_000;
  const net = fakeFetch(status);
  const ratings = createRatings({ version: "9.9.9", url: "https://example.test/api/ratings", fetch: net.fn, now: () => clock });
  return { ratings, net, advance: (ms: number) => (clock += ms) };
}

test("two steps: the preview sends nothing, the confirmation sends exactly the Rating fields", async () => {
  const { ratings, net } = setup();
  ratings.loaded("AISA-02");
  const { code, rating } = ratings.draft({ agentId: "AISA-02", rating: 4, comment: "  Chiaro, ma lento.  ", publish: true });
  assert.equal(net.calls.length, 0);
  assert.match(code, /^[0-9a-f]{8}$/);
  const result = await ratings.confirm(code, "AISA-02");
  assert.deepEqual(result, { ok: true, usageId: rating.usageId });
  assert.equal(net.calls.length, 1);
  assert.equal(net.calls[0]!.url, "https://example.test/api/ratings");
  assert.deepEqual(Object.keys(net.calls[0]!.body).sort(), ["agentId", "comment", "mcpVersion", "publish", "rating", "usageId"]);
  assert.deepEqual(net.calls[0]!.body, { usageId: rating.usageId, agentId: "AISA-02", rating: 4, comment: "Chiaro, ma lento.", publish: true, mcpVersion: "9.9.9" });
  assert.match(rating.usageId, /^[0-9a-f-]{36}$/);
  assert.equal(ratings.isRated("AISA-02"), true);
});

test("code: single-use, bound to the agent, expires after 10 minutes", async () => {
  const { ratings, net, advance } = setup();
  const first = ratings.draft({ agentId: "AISA-02", rating: 5 });
  assert.equal((await ratings.confirm(first.code, "AISA-03")).ok, false);
  assert.equal((await ratings.confirm("deadbeef", "AISA-02")).ok, false);
  const late = ratings.draft({ agentId: "AISA-04", rating: 3 });
  advance(10 * 60_000);
  assert.equal((await ratings.confirm(late.code, "AISA-04")).ok, false);
  assert.equal(net.calls.length, 0);
  // The first code, prepared earlier, has expired too.
  assert.equal((await ratings.confirm(first.code, "AISA-02")).ok, false);
  const again = ratings.draft({ agentId: "AISA-02", rating: 5 });
  assert.equal((await ratings.confirm(again.code, "AISA-02")).ok, true);
  assert.equal((await ratings.confirm(again.code, "AISA-02")).ok, false);
  assert.equal(net.calls.length, 1);
});

test("one rating per agent per session, same usageId for the same agent, different between agents", async () => {
  const { ratings, net } = setup();
  const a = ratings.draft({ agentId: "AISA-02", rating: 2 });
  const b = ratings.draft({ agentId: "AISA-02", rating: 3 });
  const c = ratings.draft({ agentId: "AIWDA-08", rating: 3 });
  assert.equal(a.rating.usageId, b.rating.usageId);
  assert.notEqual(a.rating.usageId, c.rating.usageId);
  assert.equal((await ratings.send(a.rating)).ok, true);
  const second = await ratings.send(b.rating);
  assert.equal(second.ok, false);
  assert.equal(net.calls.length, 1);
  assert.equal((await ratings.send(c.rating)).ok, true);
});

test("errors: offline, 429, 400, 500 do not mark the agent as rated; 409 does", async () => {
  const draft = (r: ReturnType<typeof setup>["ratings"]): Rating => r.draft({ agentId: "AISA-02", rating: 1 }).rating;
  for (const [status, pattern] of [
    ["offline", /non è raggiungibile/],
    [429, /già valutato questo agente oggi/],
    [400, /dati non validi/],
    [500, /errore 500/],
  ] as const) {
    const { ratings } = setup(status);
    const result = await ratings.send(draft(ratings));
    assert.equal(result.ok, false, String(status));
    assert.match(result.ok ? "" : result.message, pattern);
    assert.equal(ratings.isRated("AISA-02"), false);
  }
  const { ratings } = setup(409);
  assert.equal((await ratings.send(draft(ratings))).ok, true);
  assert.equal(ratings.isRated("AISA-02"), true);
});

test("reminder: after 30 minutes, only once, never for rated agents", async () => {
  const { ratings, advance } = setup();
  ratings.loaded("AISA-02");
  ratings.loaded("AIWDA-08");
  advance(REMINDER_AFTER_MS - 1);
  assert.deepEqual(ratings.due(), []);
  await ratings.send(ratings.draft({ agentId: "AIWDA-08", rating: 5 }).rating);
  advance(1);
  assert.deepEqual(ratings.due(), ["AISA-02"]);
  assert.deepEqual(ratings.due(), []);
  // Reloading the agent neither restarts from zero nor repeats the reminder.
  ratings.loaded("AISA-02");
  advance(REMINDER_AFTER_MS);
  assert.deepEqual(ratings.due(), []);
});

test("preview: fields, notice with the privacy policy, code and instruction to ask for the yes", () => {
  const { ratings } = setup();
  const { code, rating } = ratings.draft({ agentId: "AISA-02", rating: 4 });
  const text = previewText("AISA-02 · ALTAIR — Senior Software Architect, reparto AISA (AI Software)", code, rating);
  assert.match(text, /voto: 4\/5/);
  assert.match(text, /commento: \(nessuno\)/);
  assert.match(text, /pubblicazione del commento sul sito: no/);
  assert.ok(text.includes(notice()));
  assert.match(notice(), /\/it\/note-legali#valutazioni/);
  assert.ok(text.includes(`code "${code}"`));
  assert.match(text, /Solo dopo il suo sì/);
});

test("legalUrl (F33-08): the legal notes in the server language, with the translated anchors", () => {
  assert.equal(legalUrl("progetti"), "https://aigentrica.it/it/note-legali#progetti");
  setLang("en");
  try {
    assert.equal(legalUrl("valutazioni"), "https://aigentrica.it/en/legal#ratings");
    assert.equal(legalUrl("consumo"), "https://aigentrica.it/en/legal#usage");
    assert.match(notice(), /\/en\/legal#ratings/);
  } finally {
    setLang("it");
  }
});

test("form (F23): once per loaded and unrated agent; after the form no reminder", async () => {
  const { ratings, advance } = setup();
  assert.equal(ratings.claimAsk("AISA-02"), false, "non caricato");
  ratings.loaded("AISA-02");
  ratings.loaded("AISA-03");
  assert.equal(ratings.claimAsk("AISA-02"), true);
  assert.equal(ratings.claimAsk("AISA-02"), false, "already shown, even if refused");
  await ratings.send(ratings.build({ agentId: "AISA-03", rating: 5 }));
  assert.equal(ratings.claimAsk("AISA-03"), false, "already rated");
  advance(REMINDER_AFTER_MS);
  assert.deepEqual(ratings.due(), []);
});

test("parseForm: integer score 1–5, comment at most MAX_COMMENT, boolean; otherwise nothing", () => {
  assert.deepEqual(parseForm("AISA-02", { rating: "4" }), { agentId: "AISA-02", rating: 4, comment: "", publish: false });
  assert.deepEqual(parseForm("AISA-02", { rating: "1", comment: "Ok", publish: true }), { agentId: "AISA-02", rating: 1, comment: "Ok", publish: true });
  for (const bad of [undefined, {}, { rating: "0" }, { rating: "6" }, { rating: "2.5" }, { rating: 4 }, { rating: " 4" }, { rating: "4", comment: 3 }, { rating: "4", comment: "x".repeat(MAX_COMMENT + 1) }, { rating: "4", publish: "true" }]) {
    assert.equal(parseForm("AISA-02", bad), undefined, JSON.stringify(bad));
  }
});

test("form: notice equal to the preview, publication off, only simple fields", () => {
  assert.ok(formMessage("AISA-02 · ALTAIR").includes(notice()));
  assert.equal(ratingForm().properties.publish.default, false);
  assert.deepEqual(ratingForm().required, ["rating"]);
  assert.equal(ratingForm().properties.comment.maxLength, MAX_COMMENT);
});
