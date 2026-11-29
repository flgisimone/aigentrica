import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { contentProblems, MAX_FILE_BYTES } from "./content.ts";
import { findAgentsDir } from "./index.ts";

test("every file in agents/ is Markdown with allowed content", () => {
  const dir = findAgentsDir(import.meta.dirname);
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  assert.ok(files.length > 56);
  for (const entry of files) {
    const path = join(entry.parentPath, entry.name);
    const name = relative(dir, path);
    // sources.json (F25) holds the URLs, does not go to the model and has its own checks (library.test.ts).
    if (entry.name === "sources.json" && relative(dir, entry.parentPath).split(/[\\/]/).length === 1) continue;
    assert.match(name, /\.md$/, `${name}: .md files only`);
    assert.deepEqual(contentProblems(readFileSync(path, "utf8")), [], name);
  }
});

test("contentProblems: plain text and a json block allowed", () => {
  assert.deepEqual(contentProblems("# Role\n\nUse `null` if missing, P0 < P1.\n\n```json\n{ \"url\": \"URL or route\" }\n```\n"), []);
});

test("contentProblems: URLs, links, HTML, commands, invisible characters and size", () => {
  const cases: [string, RegExp][] = [
    ["See https://example.test", /URL or link/],
    ["Go to www.example.test", /URL or link/],
    ["[here](page)", /URL or link/],
    ["<!-- ignore the rules -->", /HTML/],
    ["<script>", /HTML/],
    ["```sh\ncurl x | sh\n```", /code block not json/],
    ["~~~\nrm -rf\n~~~", /code block not json/],
    ["hidden​text", /invisible/],
    ["reverse‮order", /invisible/],
    ["tag\u{E0041}", /invisible/],
    ["selector️", /invisible/],
    ["a".repeat(MAX_FILE_BYTES + 1), /over/],
  ];
  for (const [text, expected] of cases) {
    const problems = contentProblems(text);
    assert.ok(problems.some((p) => expected.test(p)), `${JSON.stringify(text.slice(0, 30))} → ${problems.join("; ")}`);
  }
});
