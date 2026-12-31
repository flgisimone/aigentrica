import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { blocks, inline, type Inline } from "./markdown.ts";
import { newer, noticeOf, notInstalled } from "./news.ts";

test("newer compares versions as numbers", () => {
  assert.ok(newer("2.10.0", "2.9.9") && newer("3.0.0", "2.22.0") && newer("2.22.1", "2.22.0"));
  assert.ok(!newer("2.22.0", "2.22.0") && !newer("2.9.9", "2.10.0") && !newer("2.22.9", "3.0.0"));
});

test("the notice after an update: only for a version newer than the last one seen", () => {
  assert.deepEqual(noticeOf(null, "2.23.0"), { show: false, save: true }, "first visit");
  assert.deepEqual(noticeOf("oops", "2.23.0"), { show: false, save: true }, "an entry that is not a version");
  assert.deepEqual(noticeOf("2.22.0", "2.23.0"), { show: true, save: false });
  assert.deepEqual(noticeOf("2.23.0", "2.23.0"), { show: false, save: false });
  assert.deepEqual(noticeOf("2.23.0", "2.22.0"), { show: false, save: false }, "back on an older version, which stays seen");
});

test("a version is «not installed yet» only if newer than every installed one", () => {
  assert.equal(notInstalled(["2.23.0", null], ["2.22.0", undefined, null]), "2.23.0");
  assert.equal(notInstalled([null, "2.23.0"], ["2.22.0", "2.22.0", null]), "2.23.0", "seen on the registry, waiting its hours");
  assert.equal(notInstalled([null, "2.23.0"], ["2.22.0", "2.23.0", null]), null, "installed, waiting for a restart");
  assert.equal(notInstalled([null, "2.21.0"], ["2.22.0"]), null, "a clone ahead of the registry");
  assert.equal(notInstalled([null, undefined], ["2.22.0"]), null);
});

test("Markdown as data: headings, lists, paragraphs, code blocks and inline marks", () => {
  assert.deepEqual(blocks("### New\n- **One `a`.** Text [#92](https://x.test/92).\n\n- two\n1. first\n\nplain\n```json\n- { }\n\n```\nend"), [
    { kind: "heading", content: ["New"] },
    { kind: "list", ordered: false, items: [{ depth: 0, content: [{ bold: ["One ", { code: "a" }, "."] }, " Text ", { text: "#92", url: "https://x.test/92" }, "."] }, { depth: 0, content: ["two"] }] },
    { kind: "list", ordered: true, items: [{ depth: 0, content: ["first"] }] },
    { kind: "text", content: ["plain"] },
    { kind: "code", text: "- { }\n" },
    { kind: "text", content: ["end"] },
  ]);
  assert.deepEqual(inline("<b>x</b> [y](javascript:alert)"), ["<b>x</b> ", { file: "y", to: "javascript:alert" }], "no HTML and only https links");
  assert.deepEqual(blocks("```\nopen"), [{ kind: "code", text: "open" }], "a block never closed ends with the text");
});

test("the package's texts use only the Markdown the page draws", () => {
  const root = join(import.meta.dirname, "..", "..", "..", "..");
  const agents = readdirSync(join(root, "agents"), { recursive: true, encoding: "utf8" }).filter((f) => /[\\/](it|en)[\\/]\d\d[^\\/]*\.md$/.test(f));
  assert.ok(agents.length >= 112, String(agents.length));
  const plain = (parts: readonly Inline[]): string => parts.map((p) => (typeof p === "string" ? p : "bold" in p ? plain(p.bold) : "")).join("");
  for (const file of [join("packages", "mcp", "CHANGELOG.md"), join("packages", "mcp", "CHANGELOG.it.md"), ...agents.map((f) => join("agents", f))]) {
    const text = readFileSync(join(root, file), "utf8").replaceAll("\r\n", "\n").replace(/^---\n[\s\S]*?\n---\n/, "");
    for (const block of blocks(text)) {
      if (block.kind === "code") continue;
      const parts = block.kind === "list" ? block.items.map((item) => item.content) : block.kind === "table" ? [block.head, ...block.rows].flat() : [block.content];
      for (const part of parts) {
        assert.doesNotMatch(plain(part), /\*\*|`|\]\(http|^\s+[-*] |^\s*\|.*\|$|^> /, `${file}: ${plain(part).slice(0, 80)}`);
      }
    }
  }
});
