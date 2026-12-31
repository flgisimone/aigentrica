// F177-13: the tree of the Dev Room's files, its search, the paths of the conversation and the lines of an open file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { drawn, foldersOf, linesOf, MAX_FOUND, pathIn, search, shownName, treeOf } from "./files.ts";
import { hastLines } from "./highlight.ts";

const paths = ["b.ts", "a10.ts", "A2.ts", "src/__proto__", "src/lib/x.ts", "__proto__/y"];

test("the tree: folders first, natural order, only the open folders show their content", () => {
  const tree = treeOf(paths);
  assert.deepEqual(linesOf(tree, new Set()).map((l) => l.path), ["__proto__", "src", "A2.ts", "a10.ts", "b.ts"]);
  const open = linesOf(tree, new Set(["src"]));
  assert.deepEqual(open.slice(1, 4).map((l) => [l.path, l.depth, l.pos, l.size]), [["src", 0, 2, 5], ["src/lib", 1, 1, 2], ["src/__proto__", 1, 2, 2]]);
  assert.deepEqual(foldersOf("src/lib/x.ts"), ["src", "src/lib"]);
  assert.deepEqual(foldersOf("b.ts"), []);
});

test("the search: by name, by path with «/», 200 at most", () => {
  assert.deepEqual(search(paths, "X.T").found, ["src/lib/x.ts"]);
  assert.deepEqual(search(paths, "src").found, []);
  assert.deepEqual(search(paths, "src/lib").found, ["src/lib/x.ts"]);
  const many = Array.from({ length: MAX_FOUND + 3 }, (_, i) => `f${i}`);
  assert.equal(search(many, "f").more, 3);
});

test("a path of the conversation, with «./» or a line number", () => {
  const has = (p: string) => p === "src/a.ts";
  for (const text of ["src/a.ts", "src/a.ts:42", "src/a.ts:42:7", "src/a.ts#L42", "src/a.ts#L4-L9", "./src/a.ts"]) assert.equal(pathIn(text, has), "src/a.ts", text);
  for (const text of ["a.ts", "src/a.tsx", "cat src/a.ts"]) assert.equal(pathIn(text, has), null, text);
  assert.equal(shownName("a\u202Eb"), "a⟨U+202E⟩b");
});

test("the rows drawn: those in view, and always the active one", () => {
  assert.deepEqual(drawn(260, 52, 26, 100, 0, 1), [0, 9, 10, 11, 12]);
  assert.deepEqual(drawn(0, 52, 26, 3, 2, 0), [0, 1, 2]);
});

test("the coloured lines keep the colour over a line break and the text as it was (SEC-177-07)", () => {
  const source = "/* a\nb */ x <i>\n";
  const lines = hastLines({
    type: "root",
    children: [
      { type: "element", tagName: "span", properties: { className: ["hljs-comment"] }, children: [{ type: "text", value: "/* a\nb */" }] },
      { type: "text", value: " x <i>\n" },
    ],
  });
  assert.deepEqual(lines.map((l) => l.map((p) => p.kind)), [["hljs-comment"], ["hljs-comment", ""], []]);
  assert.equal(lines.map((l) => l.map((p) => p.text).join("")).join("\n"), source);
});

test("an escape inside a string has the string's colour", () => {
  const text = (value: string) => ({ type: "text" as const, value });
  const escape = { type: "element" as const, tagName: "span", properties: { className: ["hljs-char", "escape_"] }, children: [text("\\n")] };
  const [line] = hastLines({ type: "root", children: [{ type: "element", tagName: "span", properties: { className: ["hljs-string"] }, children: [text('"a'), escape, text('"')] }] });
  assert.deepEqual(line!.map((p) => p.kind), ["hljs-string", "hljs-string", "hljs-string"]);
});
