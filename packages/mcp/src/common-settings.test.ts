// F161-21: the checks of the common values and of the rules (SEC-161-14…19), the same for a save, init, doctor and
// restore. Every token here is made up; a text never comes back in a message.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { commonPath, parseCommon, readCommon, rulesProblems } from "./common-settings.ts";

const temp = mkdtempSync(join(tmpdir(), "aigentrica-common-"));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;
function home(content?: unknown) {
  const h = join(temp, `home${++n}`);
  mkdirSync(join(h, ".aigentrica"), { recursive: true, mode: 0o700 });
  if (content !== undefined) writeFileSync(commonPath(h), typeof content === "string" ? content : JSON.stringify(content));
  return h;
}
const lines = (rules: string) => rulesProblems(rules).map((p) => p.line);
const code = (...points: number[]) => String.fromCodePoint(...points);

test("SEC-161-15: accents, tabs and composed emoji pass; invisible characters are named by line and code", () => {
  assert.deepEqual(rulesProblems("Perché è così: «sì»\n\t- uno\n👩‍💻 ❤️ 🏳️‍🌈 1️⃣ 🏴󠁧󠁢󠁥󠁮󠁧󠁿 ✔️"), []);
  for (const point of [0x202e, 0x200b, 0x200d, 0xe0041, 0xe0100, 0x2028, 0x3164, 0xd800, 0xe000, 0x1b, 0x0d]) {
    const [problem, ...rest] = rulesProblems(`one\na${code(point)}b`);
    assert.equal(problem?.line, 2, point.toString(16));
    assert.match(problem.text, new RegExp(`U\\+${point.toString(16).toUpperCase().padStart(4, "0")}\\)`));
    assert.equal(rest.length, 0);
  }
  assert.deepEqual(lines(`👍${code(0xe0068, 0xe0069)}`), [1], "tags hidden after an emoji");
});

test("SEC-161-14: an @ that could import a file is refused outside Markdown code; in doubt it is not code", () => {
  for (const ok of ["write to a.b@example.com", "use `@types/node`", "```\n@x.md\n```", "~~~ts\n@x.md\n~~~", "alone @ here", "a <b> and `@x`", "it`s\n```\n@x.md\n```", "- a\n  ```\n  b\n  ```\n\nuse `@x`"]) assert.deepEqual(rulesProblems(ok), [], ok);
  for (const [text, line] of [
    ["@.env", 1],
    ["see @~/x.md", 1],
    ["(@docs/a.md)", 1],
    ["```\n@x.md", 2],
    ["```\ncode\n````\n@x.md\n```", 4],
    ["```\ncode\n  ```\n@x.md\n```", 4],
    ["```a`b\n@x.md\n```", 2],
    ["\\`@x.md`", 1],
    ["a\n\n```\n@ok\n```\n@x.md", 6],
    // F161-24: a Markdown parser leaves these outside code.
    ["`a\nb` @x.md `c`", 2],
    ["  ~~~\n```\n  ~~~\n@x.md\n```", 4],
    ["```\na\n```~\nb\n```\n@x.md\n```", 6],
    ["<div>\n```\n@x.md\n```\n</div>", 3],
    ["<pre>\n\n```\n@x.md\n```", 4],
    ["<a title=\"`\"> @x.md <a title=\"`\">", 1],
    ["<a title='>`'> @x.md <a title='>`'>", 1],
    ["<http://a`> @x.md `", 1],
    ["a|b|c\n-|-|-\n` | @x.md | `", 3],
    ["`a\n\u00a0\nb` @x.md `c` `", 3],
  ] as const) assert.deepEqual(lines(text), [line], text);
});

test("SEC-161-16, SEC-161-19: known tokens, private keys and comments are refused without repeating them", () => {
  const a = (length: number) => "a".repeat(length);
  const tokens = { GitHub: `ghp_${a(36)}`, GitLab: `glpat-${a(20)}`, Anthropic: `sk-ant-${a(30)}`, OpenAI: `sk-proj-${a(30)}`, AWS: `AKIA${"A".repeat(16)}`, Slack: `xoxb-${a(12)}`, Stripe: `sk_live_${a(12)}`, npm: `npm_${a(36)}`, Google: `AIza${a(35)}` };
  for (const [service, token] of Object.entries({ ...tokens, "GitHub ": `github_pat_${a(82)}` })) {
    for (const text of [`ok\nkey ${token}`, `ok\n\`${token}\``]) {
      const problems = rulesProblems(text);
      assert.deepEqual(problems.map((p) => p.line), [2], service);
      assert.ok(problems[0]!.text.includes(service.trim()) && !problems[0]!.text.includes(token));
    }
  }
  assert.deepEqual(lines("-----BEGIN OPENSSH PRIVATE KEY-----"), [1]);
  assert.deepEqual(lines("a\n<!-- hidden -->"), [2]);
  assert.deepEqual(rulesProblems("Never save ghp_ or sk-ant- tokens; use npm_config_cache and skip-tests"), []);
});

test("the rules take 6000 bytes, not characters", () => {
  assert.deepEqual(rulesProblems("è".repeat(3000)), []);
  const [long] = rulesProblems("è".repeat(3001));
  assert.equal(long?.line, null);
  assert.match(long!.text, / 2\./);
});

test("parseCommon: a closed schema; a later version is recognised; reasons without the content (SEC-161-18)", () => {
  assert.deepEqual(parseCommon('{"version":1}'), { values: {} });
  assert.deepEqual(parseCommon('{"version":2,"other":1}'), { newer: true });
  // A folder of another computer stays valid: only its use looks at the disk.
  assert.ok("values" in parseCommon(JSON.stringify({ version: 1, parent: "C:\\Progetti", owner: "anna", rules: "x", rulesChangedAt: "2026-12-25T10:00:00.000Z" })));
  for (const wrong of ["", "[]", "null", "{}", '{"version":1,"extra":1}', '{"version":1,"reminder":"no"}', '{"version":1,"lang":"fr"}', '{"version":1,"owner":"a b"}', '{"version":1,"rulesChangedAt":"2026-12-25T10:00:00.000Z"}', JSON.stringify({ version: 1, parent: `/${"a".repeat(1024)}` }), " ".repeat(16_001)]) assert.ok("invalid" in parseCommon(wrong), wrong.slice(0, 80));
  const secret = parseCommon(JSON.stringify({ version: 1, rules: `my secret plan ghp_${"b".repeat(36)}` }));
  assert.ok("invalid" in secret && secret.invalid.length === 1 && !/secret plan|bbb/.test(secret.invalid[0]!));
});

test("readCommon: missing, valid, a link refused, a folder open to others refused", { skip: process.platform === "win32" }, () => {
  assert.deepEqual(readCommon(home()), { read: { missing: true }, fingerprint: "missing" });
  const h = home({ version: 1, lang: "it" });
  assert.deepEqual(readCommon(h).read, { values: { lang: "it" } });
  chmodSync(join(h, ".aigentrica"), 0o755);
  assert.deepEqual(readCommon(h).read, { unsafe: true });
  const linked = home();
  symlinkSync(commonPath(h), commonPath(linked));
  assert.ok("invalid" in readCommon(linked).read);
});
