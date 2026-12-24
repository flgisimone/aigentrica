// F153-07: the page's side of the terminal that needs no browser: pieces of input, their order, paste and pairing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chunks, cleanPaste, inputQueue, pairOutcome, pasteLines } from "./terminal.ts";

test("chunks keep the order and never split a surrogate pair", () => {
  assert.deepEqual(chunks(""), []);
  assert.deepEqual(chunks("abcdef", 4), ["abcd", "ef"]);
  const emoji = "abc😀def";
  const pieces = chunks(emoji, 4);
  assert.deepEqual(pieces, ["abc", "😀de", "f"]);
  assert.equal(pieces.join(""), emoji);
});

test("the input queue sends one request at a time, in order, joining what waits", async () => {
  const sent: string[] = [];
  let release!: () => void;
  const push = inputQueue(
    (data) =>
      new Promise<void>((resolve) => {
        sent.push(data);
        release = resolve;
      }),
  );
  push("a");
  push("b");
  push("c");
  assert.deepEqual(sent, ["a"]);
  release();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(sent, ["a", "bc"]);
  release();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(sent, ["a", "bc"]);
});

test("a failed request does not stop the next keys", async () => {
  const sent: string[] = [];
  const push = inputQueue(async (data) => {
    sent.push(data);
    throw new Error("down");
  });
  push("x");
  await new Promise((r) => setImmediate(r));
  push("y");
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(sent, ["x", "y"]);
});

test("a paste asks for confirmation only with a line break and without bracketed paste", () => {
  assert.equal(pasteLines("ls -la", false), 0);
  assert.equal(pasteLines("ls\n", false), 1);
  assert.equal(pasteLines("a\nb\nc", false), 3);
  assert.equal(pasteLines("a\r\nb\r\n", false), 2);
  assert.equal(pasteLines("a\rb", false), 2);
  assert.equal(pasteLines("a\nb", true), 0);
});

test("a paste loses its control characters, so it cannot end the bracketed paste by itself (SEC-153-19)", () => {
  assert.equal(cleanPaste("echo a\x1b[201~\necho b\x0f"), "echo a[201~\necho b");
  assert.equal(cleanPaste("\x9b201~\x00\x03\x7fx"), "201~x");
  assert.equal(cleanPaste("a\tb\r\nè 日本 😀"), "a\tb\r\nè 日本 😀");
});

test("the pairing's answers", () => {
  assert.deepEqual(pairOutcome({ status: 200, json: { key: "k" }, text: "" }), { ok: true });
  assert.deepEqual(pairOutcome({ status: 403, json: { left: 2 }, text: "" }), { ok: false, kind: "wrong", left: 2 });
  assert.equal(pairOutcome({ status: 410, json: null, text: "expired" }).ok, false);
  assert.deepEqual(pairOutcome({ status: 423, json: null, text: "blocked" }), { ok: false, kind: "blocked", text: "blocked" });
  assert.deepEqual(pairOutcome({ status: 429, json: null, text: "wait" }), { ok: false, kind: "wait", text: "wait" });
  assert.deepEqual(pairOutcome({ status: 0, json: null, text: "" }), { ok: false, kind: "error", text: "" });
});
