// F150-08: the language of the project a server starts in (F87-03), from the registry of projects. Before F150 it was
// --lang in the project's .mcp.json; now the server is registered once for the user, so a project's language lives in
// ~/.aigentrica/projects.json («lang», set by `projects lang` and `migrate`). Small on purpose, without zod: server.ts
// reads it at every start, the Stop hook's check included. Only what projects.ts would accept counts: a private folder,
// a regular file of this user under the size limit, a known version, an entry whose id is the key of its root.
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, relative } from "node:path";
import { safeDir } from "./launcher/files.ts";
import { isLang, type Lang } from "./texts/index.ts";

const MAX_BYTES = 200_000;
const key = (root: string) => createHash("sha256").update(root).digest("hex").slice(0, 32);
const within = (child: string, parent: string) => {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

/** The language of the registered project that is `cwd` or its closest parent; undefined for none or any doubt. */
export function registeredLang(home = homedir(), cwd = process.cwd()): Lang | undefined {
  try {
    const dir = join(home, ".aigentrica");
    const path = join(dir, "projects.json");
    if (!safeDir(dir)) return undefined;
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size > MAX_BYTES || (process.platform !== "win32" && stat.uid !== process.getuid?.())) return undefined;
    const data = JSON.parse(readFileSync(path, "utf8")) as { version?: unknown; projects?: unknown };
    if (![1, 2, 3].includes(data.version as number) || !Array.isArray(data.projects)) return undefined;
    const real = realpathSync.native(cwd);
    let best: { root: string; lang: Lang } | undefined;
    for (const p of data.projects as Array<{ id?: unknown; root?: unknown; lang?: unknown }>) {
      if (typeof p.root !== "string" || p.id !== key(p.root) || !isLang(p.lang) || !within(real, p.root)) continue;
      if (!best || p.root.length > best.root.length) best = { root: p.root, lang: p.lang };
    }
    return best?.lang;
  } catch {
    return undefined;
  }
}
