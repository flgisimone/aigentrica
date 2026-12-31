// F177-13: the Dev Room's files without a browser: the tree of the paths, its visible rows, the search and the paths that the
// conversation names. The list comes from packages/mcp/src/project-tree.ts.
import { visible } from "../../../mcp/src/secrets.ts";

/** A name or a path as the page writes it (SEC-177-10); the server gets it as it is. */
export const shownName = (name: string): string => visible(name).replaceAll("\n", "⟨U+000A⟩");

export interface Node {
  name: string;
  path: string;
  /** null for a file. */
  children: Node[] | null;
}

const order = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
/** Folders first, then files. */
const byName = (a: Node, b: Node) => Number(!a.children) - Number(!b.children) || order.compare(a.name, b.name);

export function treeOf(paths: readonly string[]): Node[] {
  const root: Node[] = [];
  // A Map: a folder may be called «__proto__».
  const folders = new Map<string, Node[]>([["", root]]);
  const folder = (path: string): Node[] => {
    let children = folders.get(path);
    if (!children) {
      const cut = path.lastIndexOf("/");
      children = [];
      folders.set(path, children);
      folder(path.slice(0, Math.max(0, cut))).push({ name: path.slice(cut + 1), path, children });
    }
    return children;
  };
  for (const path of paths) {
    const cut = path.lastIndexOf("/");
    folder(path.slice(0, Math.max(0, cut))).push({ name: path.slice(cut + 1), path, children: null });
  }
  for (const children of folders.values()) children.sort(byName);
  return root;
}

export interface Line {
  name: string;
  path: string;
  folder: boolean;
  open: boolean;
  /** From 0. */
  depth: number;
  /** The place among its siblings, from 1, and how many they are. */
  pos: number;
  size: number;
}

export function linesOf(tree: readonly Node[], open: ReadonlySet<string>): Line[] {
  const lines: Line[] = [];
  const add = (nodes: readonly Node[], depth: number) =>
    nodes.forEach(({ name, path, children }, i) => {
      const opened = !!children && open.has(path);
      lines.push({ name, path, folder: !!children, open: opened, depth, pos: i + 1, size: nodes.length });
      if (opened) add(children, depth + 1);
    });
  add(tree, 0);
  return lines;
}

export const MAX_FOUND = 200;
/** By name; with «/» in the whole path. `more`: how many are not in `found`. */
export function search(paths: readonly string[], query: string): { found: string[]; more: number } {
  const wanted = query.toLowerCase();
  const whole = wanted.includes("/");
  const all = paths.filter((path) => (whole ? path : path.slice(path.lastIndexOf("/") + 1)).toLowerCase().includes(wanted));
  return { found: all.slice(0, MAX_FOUND), more: Math.max(0, all.length - MAX_FOUND) };
}

/** The folders to open for a path to show. */
export function foldersOf(path: string): string[] {
  const parts = path.split("/");
  return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join("/"));
}

/** The path of the list that a text of the conversation names, with or without «./» and a line number; null if none. */
export function pathIn(text: string, has: (path: string) => boolean): string | null {
  if (has(text)) return text;
  const path = text.replace(/(?:#L\d{1,9}(?:-L?\d{1,9})?|(?::\d{1,9}(?:-\d{1,9})?){1,2})$/, "").replace(/^\.\//, "");
  return has(path) ? path : null;
}

/** The rows of a list to draw: those in view with a margin, and always the active one, so that Tab finds it. */
export function drawn(top: number, height: number, row: number, total: number, active: number, margin = 8): number[] {
  const from = Math.max(0, Math.min(total, Math.floor(top / row) - margin));
  const to = Math.min(total, Math.ceil((top + height) / row) + margin);
  const all = Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
  if (active >= 0 && active < total && (active < from || active >= to)) {
    if (active < from) all.unshift(active);
    else all.push(active);
  }
  return all;
}
