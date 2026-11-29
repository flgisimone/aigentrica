// Minimal reading of the role files: title (#), introductory text and sections (##).
// ponytail: no full Markdown parser; the bodies stay raw Markdown. When the website has to show them
// formatted (F4) the website or an approved dependency renders them, not this file.

export interface Section {
  heading: string;
  body: string;
}

export interface ParsedRole {
  title: string;
  intro: string;
  sections: Section[];
}

export function parseRole(markdown: string): ParsedRole {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const titleIndex = lines.findIndex((line) => line.startsWith("# "));
  if (titleIndex === -1) throw new Error("role file without a «# …» title");

  const title = lines[titleIndex]!.slice(2).trim();
  const intro: string[] = [];
  const sections: Section[] = [];
  let current: { heading: string; lines: string[] } | null = null;
  // A «## » inside a code block is text, not a section (the lessons in learn/ show Markdown examples).
  let fenced = false;

  for (const line of lines.slice(titleIndex + 1)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (!fenced && line.startsWith("## ")) {
      if (current) sections.push(close(current));
      current = { heading: line.slice(3).trim(), lines: [] };
    } else if (current) {
      current.lines.push(line);
    } else {
      intro.push(line);
    }
  }
  if (current) sections.push(close(current));

  return { title, intro: intro.join("\n").trim(), sections };
}

function close(section: { heading: string; lines: string[] }): Section {
  return { heading: section.heading, body: section.lines.join("\n").trim() };
}
