// The Markdown of the package's own texts (F167-12, F167-13), the changelog and the agents' instructions, and since F177-10
// of Claude's answers in the Dev Room. It becomes data that the page draws as elements, never HTML; an image is never
// loaded and only an https address becomes a link (SEC-177-07).
// ponytail: headings, lists with their depth, tables, paragraphs line by line, code blocks; `code`, bold, italic, links.
// Anything else stays as it is written. Every pattern is bounded: the text can be long and not the user's.

/** `file`: a link to something that is not an https address: its words, and `to`, where it says it goes, never an address. */
export type Inline = string | { code: string } | { bold: Inline[] } | { italic: Inline[] } | { text: string; url: string } | { file: string; to: string };
export type Block =
  | { kind: "heading"; content: Inline[] }
  | { kind: "text"; content: Inline[] }
  | { kind: "code"; text: string }
  | { kind: "list"; ordered: boolean; items: { depth: number; content: Inline[] }[] }
  | { kind: "table"; head: Inline[][]; rows: Inline[][][] };

const INLINE = /`([^`]{1,2000})`|\*\*(\S.{0,2000}?)\*\*|(?<![\w*])\*(?![\s*])([^*]{1,1000}?)(?<!\s)\*(?![\w*])|!?\[([^\]]{1,500})\]\(((?:[^\s()]|\([^\s()]{0,200}\)){1,2000})\)/g;

export function inline(text: string): Inline[] {
  const parts: Inline[] = [];
  let from = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > from) parts.push(text.slice(from, m.index));
    const [all, code, bold, italic, label, url] = m;
    if (code) parts.push({ code });
    else if (bold) parts.push({ bold: inline(bold) });
    else if (italic) parts.push({ italic: inline(italic) });
    else parts.push(url!.startsWith("https://") ? { text: label!, url: url! } : { file: label!.replaceAll("`", ""), to: url! });
    from = m.index + all.length;
  }
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    // A «\|» is a bar of the text.
    .split(/(?<!\\)\|/)
    .map((cell) => inline(cell.trim().replaceAll("\\|", "|")));
const RULER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

/** The table that starts at `at`, with the line after it; null if none does. */
function table(lines: readonly string[], at: number): { block: Block; next: number } | null {
  const ruler = lines[at + 1] ?? "";
  if (!lines[at]!.includes("|") || !ruler.includes("|") || ruler.length > 1_000 || !RULER.test(ruler)) return null;
  let next = at + 2;
  while (lines[next]?.includes("|")) next++;
  return { block: { kind: "table", head: cells(lines[at]!), rows: lines.slice(at + 2, next).map(cells) }, next };
}

export function blocks(markdown: string): Block[] {
  const out: Block[] = [];
  const lines = markdown.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = /^(\s{0,20})(`{3,20}|~{3,20})/.exec(line);
    if (fence) {
      const [, indent, mark] = fence;
      // From here, not from the first line: many blocks would cost their square (F177-R5).
      let stop = i + 1;
      while (stop < lines.length && lines[stop]!.trim() !== mark) stop++;
      out.push({ kind: "code", text: lines.slice(i + 1, stop).map((l) => (l.startsWith(indent!) ? l.slice(indent!.length) : l)).join("\n") });
      i = stop;
      continue;
    }
    const found = table(lines, i);
    if (found) {
      out.push(found.block);
      i = found.next - 1;
      continue;
    }
    const heading = /^#{1,6} (.+)$/.exec(line);
    const item = /^(\s{0,20})(?:[-*]|(\d{1,9})\.) (.+)$/.exec(line);
    if (heading) out.push({ kind: "heading", content: inline(heading[1]!) });
    else if (item) {
      const last = out.at(-1);
      const depth = Math.min(4, Math.floor(item[1]!.replaceAll("\t", "  ").length / 2));
      const ordered = item[2] !== undefined;
      const content = { depth, content: inline(item[3]!) };
      // A blank line between two items does not start a new list; an item inside another follows its list.
      if (last?.kind === "list" && (last.ordered === ordered || depth > 0)) last.items.push(content);
      else out.push({ kind: "list", ordered, items: [content] });
    } else if (line.trim() && !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) out.push({ kind: "text", content: inline(line) });
  }
  return out;
}
