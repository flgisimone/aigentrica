// Content allowed in the files of agents/: they become instructions for the model of whoever uses the MCP server, so an
// altered text must not be able to carry links, commands or hidden text (F5 security review, SEC-ARCH-01).
// content.test.ts applies it to every file, in npm test and therefore in CI.

/** Maximum size of a file in agents/, in bytes. Today the largest is under 4 KB. */
export const MAX_FILE_BYTES = 8_000;

const RULES: [RegExp, string][] = [
  [/\b[a-z][a-z0-9+.-]*:\/\/|\bwww\.|\]\(/i, "URL or link"],
  [/<[a-z/!?]/i, "HTML or HTML comment"],
  // Format (zero-width, bidi, soft hyphen, tag), private use, surrogates, controls and variation selectors.
  [/[\p{Cf}\p{Co}\p{Cs}\u0000-\u0008\u000B-\u001F\u007F︀-️\u{E0100}-\u{E01EF}]/u, "invisible or control character"],
];

/** The problems of a file in agents/; empty if the content is allowed. */
export function contentProblems(text: string): string[] {
  const problems: string[] = [];
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > MAX_FILE_BYTES) problems.push(`file of ${bytes} bytes, over ${MAX_FILE_BYTES}`);
  text.split("\n").forEach((line, index) => {
    for (const [pattern, label] of RULES) if (pattern.test(line)) problems.push(`line ${index + 1}: ${label}`);
  });
  // Code blocks: only JSON data (the findings schema), no commands.
  let open = false;
  text.split("\n").forEach((line, index) => {
    const fence = /^\s*(```|~~~)\s*(\S*)/.exec(line);
    if (!fence) return;
    if (!open && fence[2] !== "json") problems.push(`line ${index + 1}: code block not json`);
    open = !open;
  });
  return problems;
}
