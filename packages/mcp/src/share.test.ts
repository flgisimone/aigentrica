// Sending the token totals (F27): it starts only with the preview code and sends exactly those rows.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { EvalShareRow } from "./cases.ts";
import { createShare, evalPreviewText, sharePreviewText } from "./share.ts";
import type { ShareRow } from "./usage.ts";

const row: ShareRow = { key: "a".repeat(64), day: "2026-11-18", agent: "AISA-02", model: "sonnet", effort: "medium", input: 12000, output: 30, cacheRead: 5, cacheWrite: 0 };

function fakeFetch(status: number) {
  const calls: { url: string; body: unknown }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(init.body as string) });
    return new Response("", { status });
  }) as unknown as typeof globalThis.fetch;
  return { calls, fetch };
}

test("draft and confirm: sends exactly the preview, only once", async () => {
  const { calls, fetch } = fakeFetch(201);
  const share = createShare({ version: "0.7.0", url: "http://127.0.0.1:1/api/usage", fetch });
  const { code, payload } = share.draft([row]);
  assert.match(code, /^[0-9a-f]{8}$/);
  assert.deepEqual(await share.confirm(code), { ok: true, rows: 1, kind: "totals" });
  assert.deepEqual(calls, [{ url: "http://127.0.0.1:1/api/usage", body: payload }]);
  assert.deepEqual(payload, { mcpVersion: "0.7.0", rows: [row] });
  assert.equal((await share.confirm(code)).ok, false, "the code works once");
  assert.equal(calls.length, 1);
});

test("confirm: codice scaduto, nessuna riga, limite, dati respinti, rete assente", async () => {
  let now = 0;
  const { calls, fetch } = fakeFetch(429);
  const share = createShare({ version: "0.7.0", fetch, now: () => now });
  const old = share.draft([row]).code;
  now = 10 * 60_000;
  const expired = await share.confirm(old);
  assert.match(expired.ok ? "" : expired.message, /scaduto/);
  assert.equal(calls.length, 0);
  const empty = share.draft([]).code;
  assert.deepEqual(await share.confirm(empty), { ok: false, message: "Nessuna riga da inviare." });
  const limited = await share.confirm(share.draft([row]).code);
  assert.match(limited.ok ? "" : limited.message, /Limite/);
  const bad = createShare({ version: "0.7.0", fetch: fakeFetch(400).fetch });
  const rejected = await bad.confirm(bad.draft([row]).code);
  assert.match(rejected.ok ? "" : rejected.message, /respinti/);
  const offline = createShare({ version: "0.7.0", fetch: (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch });
  const failed = await offline.confirm(offline.draft([row]).code);
  assert.match(failed.ok ? "" : failed.message, /non è raggiungibile/);
});

test("sharePreviewText: every row, the notice with the privacy policy and the code", () => {
  const text = sharePreviewText("0123abcd", { mcpVersion: "0.7.0", rows: [row] }, 2);
  assert.match(text, /1 righe, ultimi 30 giorni, versione 0\.7\.0/);
  assert.match(text, /- 2026-11-18 · AISA-02 · sonnet · medium: ingresso 12\.000, uscita 30, letti dalla cache 5, scritti in cache 0/);
  assert.match(text, /2 righe più vecchie restano fuori/);
  assert.match(text, /\/it\/note-legali#consumo/);
  assert.match(text, /code "0123abcd"/);
  assert.match(sharePreviewText("0123abcd", { mcpVersion: "0.7.0", rows: [] }, 0), /non c'è nulla da inviare/);
});

const measurement: EvalShareRow = {
  key: "b".repeat(64),
  day: "2026-11-30",
  case: "aisa-warehouse-manager",
  agent: "AISA-04",
  model: "sonnet",
  effort: "predefinito",
  client: "claude-code",
  version: "1.4.0",
  defects: 6,
  found: ["B1", "B3"],
  false: 1,
  extra: 2,
  acceptable: 0,
};

test("draftEval (F61): the same code sends the measurements, exactly the preview, to their own URL", async () => {
  const { calls, fetch } = fakeFetch(201);
  const share = createShare({ version: "1.4.0", url: "http://127.0.0.1:1/api/usage", evalUrl: "http://127.0.0.1:1/api/eval", fetch });
  const { code, payload } = share.draftEval([measurement]);
  assert.deepEqual(payload, { mcpVersion: "1.4.0", results: [measurement] });
  assert.deepEqual(await share.confirm(code), { ok: true, rows: 1, kind: "measurements" });
  assert.deepEqual(calls, [{ url: "http://127.0.0.1:1/api/eval", body: payload }]);
  assert.equal((await share.confirm(code)).ok, false, "the code works once");
  const bad = createShare({ version: "1.4.0", fetch: fakeFetch(400).fetch });
  const rejected = await bad.confirm(bad.draftEval([measurement]).code);
  assert.match(rejected.ok ? "" : rejected.message, /Misure respinte/);
});

test("evalPreviewText: every result with the defect ids, the notice of the measurements and the code", () => {
  const text = evalPreviewText("0123abcd", { mcpVersion: "1.4.0", results: [measurement] }, 3);
  assert.match(text, /1 risultati, ultimi 12 mesi, versione 1\.4\.0/);
  assert.match(text, /- 2026-11-30 · aisa-warehouse-manager · AISA-04 · sonnet, predefinito, claude-code · versione 1\.4\.0: trovati 2 su 6 \(B1, B3\), falsi 1, extra validi 2, accettabili 0/);
  assert.match(text, /3 risultati più vecchi restano fuori/);
  assert.match(text, /\/it\/note-legali#misure/);
  assert.match(text, /code "0123abcd"/);
  assert.match(evalPreviewText("0123abcd", { mcpVersion: "1.4.0", results: [] }, 0), /non c'è nulla da inviare/);
});
