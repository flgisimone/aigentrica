// F145-11: the end of a write on GitHub in words; the shapes of the operations are checked in mcp/src/writes.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { it as texts } from "../texts/it.ts";
import { outcome, refusal } from "./operation.ts";

test("a refused write gives the server's reason, or says that the session does not answer", () => {
  assert.deepEqual(refusal({ status: 409, json: null, text: "Token scaduto" }, texts), { text: "Token scaduto", detail: "", failed: true, server: true });
  assert.deepEqual(refusal({ status: 500, json: null, text: "" }, texts), { text: texts.noResponse, detail: "", failed: true, server: true });
  assert.deepEqual(refusal({ status: 0, json: null, text: "" }, texts), { text: texts.noResponse, detail: "", failed: true, server: false });
});

test("an approved write says how much was written and why it stopped", () => {
  const end = (failed?: { status: number; permissions: string | null; public?: true }) => outcome({ done: 2, total: 5, ...(failed ? { failed } : {}) }, texts);
  assert.deepEqual(outcome({ done: 5, total: 5 }, texts), { text: texts.gh.written(5, 5), detail: "", failed: false, server: false });
  assert.deepEqual(end({ status: 403, permissions: "issues=write" }), { text: texts.gh.failed(2, 5, 403), detail: texts.gh.permissions("issues=write"), failed: true, server: false });
  assert.deepEqual(end({ status: 422, permissions: null }), { text: texts.gh.failed(2, 5, 422), detail: "", failed: true, server: false });
  assert.equal(end({ status: 0, permissions: null }).text, texts.gh.noAnswer);
  assert.equal(end({ status: 0, permissions: null, public: true }).text, texts.gh.public, "a repository made public comes first");
});
