// F59-08: the public repository is written in English (CONVENTIONS §3). This test finds Italian outside the localized
// paths: in code files only comments and test names (strings may be Italian fixtures or localized output under test),
// in every other text file every line. Terms quoted in «…» or `…` are names (an Italian heading, a file, a norm) and
// are not checked. ponytail: a word list, not a language detector; it misses an Italian line made only of words that
// also exist in English, and the exceptions below grow by hand.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

/** Localized product content: Italian on purpose (CONVENTIONS §3, «Language»). */
const LOCALIZED = [
  /^README\.it\.md$/,
  /^guides\/it\//,
  /^learn\/it\//,
  /^starter\/it\//,
  /^agents\/[^/]+\/it\//,
  /^packages\/mcp\/(README|CHANGELOG)\.it\.md$/,
  /^packages\/mcp\/src\/texts\/it\.ts$/,
  /^packages\/panel\/src\/texts\/it\.ts$/,
  /^\.github\/ISSUE_TEMPLATE\/(progetto|proposta)\.yml$/,
];

/** Files written by tools, not by people: an integrity hash or a base64 body can look like two Italian words (F66, F150-07). */
const GENERATED = /(^|\/)package-lock\.json$|^packages\/mcp\/src\/launcher\/fixtures\//;

/** Lines that are localized inside an English file: the Italian name of a source next to «nameEn». */
const LOCALIZED_LINES: [RegExp, RegExp][] = [[/^agents\/[^/]+\/sources\.json$/, /^\s*"name": /]];

/** Proper names that stay in Italian, removed before the check. */
const NAMES = [/Banca d'Italia/g, /Garante per la protezione dei dati personali/g, /Codice del consumo/g, /Codice della privacy/g, /via dell'Indipendenza/g];

const CODE = /\.(ts|js|mjs|css)$/;
const TEXT = /\.(md|json|ya?ml|html|txt|sql|example|sh|conf|csv|log|env)$|(^|\/)(\.gitignore|gitignore|\.gitattributes|\.nvmrc|LICENSE|Dockerfile)$/;

// Words that are Italian and (almost) never English. Two of them make a line Italian; one of STRONG is enough.
const WORDS = new Set(
  ("che della delle degli dello dei del nella nelle nel negli sono perché questo questa questi queste quando senza anche " +
    "ogni deve devono viene vengono alla alle allo dal dalla dalle dai gli il lo di da non si sul sulla sui fra tra " +
    "quello quella quelli valgono vale dopo oppure ancora sempre mai niente nessun nessuno nessuna cosa quindi poi essere fatto fare una uno un con " +
    "la le se").split(" "),
);
const STRONG = /(?<!\p{L})(è|perché|più|già|ciò|cioè|così|né|finché|poiché)(?!\p{L})|(?<!\p{L})(l|dell|dall|nell|all|sull|un|c|d|nient|quell|dev|com)'(?!s\b)\p{L}/iu;

export function isItalian(line: string): boolean {
  let text = line.replace(/«[^»]*»|`[^`]*`|https?:\/\/\S+|\be\.g\.|(?<!\p{L})(non|un)-/giu, " ");
  for (const name of NAMES) text = text.replace(name, " ");
  if (STRONG.test(text)) return true;
  let hits = 0;
  for (const word of text.toLowerCase().match(/\p{L}+/gu) ?? []) if (WORDS.has(word) && ++hits >= 2) return true;
  return false;
}

/** The parts of a code line that must be English: comments and test names. */
function codeText(line: string, inBlock: boolean): { text: string; inBlock: boolean } {
  if (inBlock) {
    const end = line.indexOf("*/");
    return end === -1 ? { text: line, inBlock: true } : { text: line.slice(0, end), inBlock: false };
  }
  const parts: string[] = [];
  const name = line.match(/^\s*test\(\s*(["'`])(.*?)\1/);
  if (name) parts.push(name[2]!);
  const block = line.match(/\/\*(.*?)(\*\/|$)/);
  if (block) parts.push(block[1]!);
  const comment = line.match(/(?<![:"'`\w\\])\/\/(.*)$/);
  if (comment) parts.push(comment[1]!);
  return { text: parts.join(" "), inBlock: Boolean(block && block[2] !== "*/") };
}

/** Italian lines of the repository as «path:line: text». */
export function italianLines(root = join(import.meta.dirname, "..")): string[] {
  const files = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  const found: string[] = [];
  for (const file of files) {
    if (GENERATED.test(file) || LOCALIZED.some((path) => path.test(file))) continue;
    const code = CODE.test(file);
    if (!code && !TEXT.test(file)) continue;
    const localizedLine = LOCALIZED_LINES.find(([path]) => path.test(file))?.[1];
    let inBlock = false;
    readFileSync(`${root}/${file}`, "utf8").split("\n").forEach((line, i) => {
      let text = line;
      if (code) ({ text, inBlock } = codeText(line, inBlock));
      if (localizedLine?.test(line)) return;
      if (isItalian(text)) found.push(`${file}:${i + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  return found;
}

test("isItalian: Italian sentences yes, English and quoted Italian names no", () => {
  assert.equal(isItalian("Il file resta nella cartella."), true);
  assert.equal(isItalian("È il caso di prova."), true);
  assert.equal(isItalian("The «## Rilievi aperti» heading of the plan, e.g. `fuori dalla cartella`."), false);
  assert.equal(isItalian("The Garante per la protezione dei dati personali is the Italian authority."), false);
  assert.equal(isItalian("A non-ASCII character in a URL: https://example.org/della/cartella"), false);
});

test("the repository is in English outside the localized paths", () => {
  const found = italianLines();
  assert.deepEqual(found, [], `${found.length} Italian lines:\n${found.slice(0, 50).join("\n")}`);
});
