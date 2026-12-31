// The Markdown of the package's texts and of Claude's answers (F177-10): data, never HTML; no image, only https links.
import assert from "node:assert/strict";
import { test } from "node:test";
import { blocks, inline } from "./markdown.ts";

test("inline: code, bold, italic, links; what is not Markdown stays as it is written", () => {
  assert.deepEqual(inline("a `b` **c `d`** *e* 2*3*4 **"), ["a ", { code: "b" }, " ", { bold: ["c ", { code: "d" }] }, " ", { italic: ["e"] }, " 2*3*4 **"]);
  assert.deepEqual(inline("<script>x</script>"), ["<script>x</script>"]);
});

test("inline: only an https address is a link; a script, a file or an image gives its name alone (SEC-177-07)", () => {
  assert.deepEqual(inline("[a](https://x.example/y)"), [{ text: "a", url: "https://x.example/y" }]);
  for (const url of ["javascript:alert(1)", "http://x.example", "data:text/html,x", "src/a.ts#L42", "//x.example"]) assert.deepEqual(inline(`[a](${url})`), [{ file: "a", to: url }], url);
  assert.deepEqual(inline("![pixel](https://x.example/p.png)"), [{ text: "pixel", url: "https://x.example/p.png" }], "an address to follow, not an image to load");
});

test("blocks: headings, paragraphs, code blocks with a language or inside a list, rules left out", () => {
  assert.deepEqual(blocks("# T\n\none\ntwo\n---\n```ts\na\n\n  b\n```\n- x\n  ```\n  c\n  ```"), [
    { kind: "heading", content: ["T"] },
    { kind: "text", content: ["one"] },
    { kind: "text", content: ["two"] },
    { kind: "code", text: "a\n\n  b" },
    { kind: "list", ordered: false, items: [{ depth: 0, content: ["x"] }] },
    { kind: "code", text: "c" },
  ]);
  assert.deepEqual(blocks("```\nnever closed"), [{ kind: "code", text: "never closed" }]);
});

test("blocks: lists with their depth, also of the two kinds one inside the other; tables", () => {
  assert.deepEqual(blocks("1. a\n   - b\n\n2. c\n- d"), [
    { kind: "list", ordered: true, items: [{ depth: 0, content: ["a"] }, { depth: 1, content: ["b"] }, { depth: 0, content: ["c"] }] },
    { kind: "list", ordered: false, items: [{ depth: 0, content: ["d"] }] },
  ]);
  assert.deepEqual(blocks("| A | B |\n|---|:-:|\n| `x` | a \\| b |\nend"), [
    { kind: "table", head: [["A"], ["B"]], rows: [[[{ code: "x" }], ["a | b"]]] },
    { kind: "text", content: ["end"] },
  ]);
  assert.deepEqual(blocks("a | b\nc"), [{ kind: "text", content: ["a | b"] }, { kind: "text", content: ["c"] }], "no ruler, no table");
});

test("many code blocks cost what they hold, not the text before them (F177-R5)", () => {
  const from = performance.now();
  assert.equal(blocks("```\nx\n```\n".repeat(100_000)).length, 100_000);
  assert.ok(performance.now() - from < 3_000);
});

test("a long line does not block the page", () => {
  for (const text of ["[", "*a", "**a", "`", "![a](", "|-", "| -"]) {
    const from = performance.now();
    blocks(text.repeat(100_000));
    blocks(`a|b\n${text.repeat(100_000)}`);
    assert.ok(performance.now() - from < 3_000, text);
  }
});
