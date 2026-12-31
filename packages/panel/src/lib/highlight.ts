// F177-13: the colours of an open file. The grammars load with the first file opened; the result is data that the page draws
// as elements, never HTML (SEC-177-07).
import type { Root, RootContent } from "hast";

/** A piece of a line; `kind`: the hljs classes that index.css colours, "" for plain text. */
export interface Piece {
  text: string;
  kind: string;
}

// ponytail: 233 ms for 1 MB, on the page's thread; over 300 KB no colours, a worker when someone asks for them.
export const COLOUR_LIMIT = 300 * 1024;

export const plainLines = (text: string): Piece[][] => text.split("\n").map((line) => [{ text: line, kind: "" }]);

/** The tree of lowlight as lines of pieces: a comment or a string over several lines keeps its colour in each, and an escape has the string's. */
export function hastLines(root: Root): Piece[][] {
  const lines: Piece[][] = [[]];
  const walk = (nodes: readonly RootContent[], kind: string) => {
    for (const node of nodes) {
      if (node.type === "element") {
        const classes = node.properties.className;
        walk(node.children as RootContent[], Array.isArray(classes) && classes[0] !== "hljs-char" ? classes.join(" ") : kind);
      } else if (node.type === "text") {
        node.value.split("\n").forEach((text, i) => {
          if (i > 0) lines.push([]);
          if (text) lines.at(-1)!.push({ text, kind });
        });
      }
    }
  };
  walk(root.children, "");
  return lines;
}

async function load() {
  // Taken by name, so that the bundle leaves the other grammars out.
  const { common, createLowlight } = await import("lowlight");
  return createLowlight(common);
}
let loading: ReturnType<typeof load> | undefined;

/** The coloured lines; null for plain text: too big, unknown language, or the grammars do not arrive. */
export async function colour(path: string, text: string): Promise<Piece[][] | null> {
  if (text.length > COLOUR_LIMIT) return null;
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  const language = name === "Makefile" ? "makefile" : dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
  if (!language) return null;
  try {
    const lowlight = await (loading ??= load());
    return lowlight.registered(language) ? hastLines(lowlight.highlight(language, text)) : null;
  } catch {
    // The next file asks for them again.
    loading = undefined;
    return null;
  }
}
