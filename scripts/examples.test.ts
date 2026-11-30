// F59-04: the test cases in examples/cases/ point to their defects with a «Where» column. After the translation of the
// projects every place must still exist: a file or folder named in backticks, a symbol in backticks, a heading or a
// quoted text in «…». ponytail: a text search, not a parser; a token with spaces, a glob or an HTTP route is skipped,
// and a symbol counts as found if its text appears anywhere in the project.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..", "examples");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

/** Problems of one case: places in the «Where» column that its projects do not have. */
export function missingPlaces(caseText: string, projectDirs: string[]): string[] {
  const all = projectDirs.flatMap((dir) => files(dir).map((file) => ({ file, rel: file.slice(dir.length + 1).split(sep).join("/") })));
  const texts = all.filter(({ file }) => !file.endsWith(".png") && !file.endsWith(".pdf")).map(({ file }) => readFileSync(file, "utf8"));
  const names = new Set(all.map(({ rel }) => rel).flatMap((rel) => {
    const parts = rel.split("/");
    return parts.map((_, i) => parts.slice(i).join("/")).concat(parts.slice(0, -1).map((_, i) => `${parts.slice(0, i + 1).join("/")}/`));
  }));
  const inText = (s: string) => texts.some((t) => t.includes(s));
  const missing: string[] = [];
  let where = -1;
  for (const line of caseText.split("\n")) {
    if (!line.startsWith("|")) { where = -1; continue; }
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    if (cells.includes("Where")) { where = cells.indexOf("Where"); continue; }
    if (where < 0 || /^-+$/.test(cells[0] ?? "")) continue;
    const cell = cells[where] ?? "";
    for (const [, token] of cell.matchAll(/`([^`]+)`/g)) {
      if (/\s|\*|^(GET|POST|PUT|PATCH|DELETE) /.test(token!)) continue;
      // A file or folder, or text in a file; `#id`, `.class` and `<tag>` are looked up without their sign.
      const bare = token!.replace(/^[#.]|^<|>$/g, "");
      if (!names.has(token!) && !inText(token!) && !inText(bare)) missing.push(`\`${token}\``);
    }
    for (const [, quoted] of cell.matchAll(/«([^»]+)»/g)) if (!quoted!.includes("…") && !inText(quoted!)) missing.push(`«${quoted}»`);
  }
  return missing;
}

test("missingPlaces: files, symbols and quoted headings must be in the project", () => {
  const dir = join(ROOT, "projects", "notes-api");
  const table = "| # | Defect | Where |\n|---|---|---|\n| S1 | x | `server.js`, `readBody`, «REST API» |\n| S2 | y | `gone.js`, `nothing`, «Nope» |\n";
  assert.deepEqual(missingPlaces(table, [dir]), ["`gone.js`", "`nothing`", "«Nope»"]);
});

test("every «Where» of the test cases exists in the translated projects", () => {
  const problems: string[] = [];
  for (const name of readdirSync(join(ROOT, "cases"))) {
    const text = readFileSync(join(ROOT, "cases", name), "utf8");
    const dirs = [...new Set([...text.matchAll(/\]\(\.\.\/projects\/([\w-]+)\/\)/g)].map((m) => join(ROOT, "projects", m[1]!)))];
    assert.ok(dirs.every(existsSync), `${name}: project folder missing`);
    for (const place of missingPlaces(text, dirs)) problems.push(`${name}: ${place}`);
  }
  assert.deepEqual(problems, []);
});
