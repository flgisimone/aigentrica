// F177-10: the mask of the secrets the panel recognises and the characters that do not show (SEC-177-08, SEC-177-10).
import assert from "node:assert/strict";
import { test } from "node:test";
import { mask, MASKED, TOKENS, visible } from "./secrets.ts";

const X = MASKED;
// Made up here, piece by piece, so no scanner takes this file for a leak.
const fakes: Record<string, string> = {
  GitHub: `ghp_${"a1".repeat(18)}`,
  GitLab: `glpat-${"b2".repeat(10)}`,
  Anthropic: `sk-ant-${"c3".repeat(12)}`,
  OpenAI: `sk-proj-${"d4".repeat(12)}`,
  AWS: `AKIA${"E5".repeat(8)}`,
  Slack: `xoxb-${"f6".repeat(8)}`,
  Stripe: `sk_live_${"g7".repeat(8)}`,
  npm: `npm_${"h8".repeat(18)}`,
  Google: `AIza${"i9".repeat(17)}j`,
};

test("mask: every known form of a token, whole, also when it is longer than its form", () => {
  for (const [service] of TOKENS) {
    const token = fakes[service]!;
    assert.equal(mask(`before ${token} after`), `before ${X} after`, service);
    assert.equal(mask(`"${token}"`), `"${X}"`, service);
  }
  assert.equal(mask(`${fakes.GitLab}.x ${fakes.GitHub}zzz`), `${X}.x ${X}`);
});

test("mask: a private key to its end or to the text's, and what a .env file or a command assigns", () => {
  assert.equal(mask("a -----BEGIN RSA PRIVATE KEY-----\nabc\ndef\n-----END RSA PRIVATE KEY----- b"), `a ${X} b`);
  assert.equal(mask("a -----BEGIN PRIVATE KEY-----\nabc"), `a ${X}`);
  assert.equal(mask("API_KEY=abc DB_PASSWORD='x y' MY_TOKEN=\"z\" npm test"), `API_KEY=${X} DB_PASSWORD=${X} MY_TOKEN=${X} npm test`);
  assert.equal(mask("NODE_ENV=test PATH=/bin key=value"), "NODE_ENV=test PATH=/bin key=value", "nothing secret in the name");
});

test("mask: the text cannot bring the mark itself, nor cost more than its length", () => {
  assert.equal(mask(`a${X}b`), "ab");
  for (const text of ["KEY".repeat(300_000), 'A="'.repeat(300_000), "-----BEGIN PRIVATE ".repeat(50_000), "xoxb-".repeat(200_000)]) {
    const from = performance.now();
    mask(text);
    assert.ok(performance.now() - from < 2_000, text.slice(0, 10));
  }
});

test("visible: characters that do not show or turn the text are written; emoji, accents, tabs and lines stay", () => {
  assert.equal(visible("rm \u{202E}txt.exe\u{200B}"), "rm ⟨U+202E⟩txt.exe⟨U+200B⟩");
  assert.equal(visible(`x${X}`), "x⟨U+E000⟩");
  assert.equal(visible("è 👨‍👩‍👧 ⚠️ 1️⃣\r\n\tok"), "è 👨‍👩‍👧 ⚠️ 1️⃣\n\tok");
});
