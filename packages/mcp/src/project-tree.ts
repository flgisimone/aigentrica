// F177-13: the project's files for the Dev Room (RQ12, RQ14), the tree and one file, read only. Only the panel's process imports
// it, through devroom-api.ts (conversation.test.ts checks the imports).
// - What git ignores does not show, and the repository cannot make git run a command (SEC-177-04).
// - A file opens only by a path of the list made here (SEC-177-05), never through a link, never if it holds secrets (SEC-177-06).
// - No text and no list is kept between two requests (PRIV-177-05).
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readdir, realpath, type FileHandle } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { promisify } from "node:util";
import { mask, PRIVATE_KEY, visible } from "./secrets.ts";
import { GIT_PLACE } from "./plan-git.ts";

export type FileMark = "A" | "M" | "D";
export type FilesView = { print: string } | { print: string; paths: string[]; changed: Record<string, FileMark>; more: boolean };
export type Refusal = "secret" | "link" | "binary" | "large" | "gone" | "other";
/** Without `text` when the page already has this print. */
export type FileView = { print: string; text?: string } | { refused: Refusal };

const MB = 1024 * 1024;
export const MAX_FILES = 50_000;
export const MAX_FILE = MB;

interface Found {
  paths: Set<string>;
  changed: Record<string, FileMark>;
  /** The reading of the disk stopped before the end. */
  cut: boolean;
}
// No prototype: a file may be called «__proto__».
const nothing = (): Found => ({ paths: new Set(), changed: Object.create(null) as Record<string, FileMark>, cut: false });

const run = promisify(execFile);

async function git(cwd: string, args: string[], extra?: NodeJS.ProcessEnv): Promise<string> {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra, LC_ALL: "C", GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1" };
  for (const name of Object.keys(env)) if (GIT_PLACE.test(name)) delete env[name];
  // SEC-177-04: no fsmonitor (a command chosen by the repository config), no lock, and no download of what a partial clone misses.
  const { stdout } = await run("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", ...args], { cwd, env, timeout: 5000, maxBuffer: 64 * MB, windowsHide: true });
  return stdout;
}

/**
 * Variables that switch off every filter: `status` would run their clean and process commands, which the repository's config
 * can choose, also through a global filter (the extensions of Git LFS) (SEC-177-04). Not with `-c`: a name may hold «=».
 * The price: a file with a filter and a new date may show «M» without being changed.
 * ponytail: git reads these variables since 2.31 (2021); an older one still runs the filters, as `git status` by hand does.
 */
async function noFilters(cwd: string): Promise<NodeJS.ProcessEnv> {
  const listed = await git(cwd, ["config", "--null", "--name-only", "--get-regexp", "^filter\\..*\\.(clean|process|required)$"]).catch((error: { code?: unknown }) => {
    // 1: there is no such key.
    if (error.code === 1) return "";
    throw error;
  });
  const names = new Set(listed.split("\0").filter(Boolean).map((key) => key.slice("filter.".length, key.lastIndexOf("."))));
  // From 0: with a filter to switch off, a config inherited the same way does not count for this command.
  const off = [...names].flatMap((name) => [[`filter.${name}.clean`, ""], [`filter.${name}.process`, ""], [`filter.${name}.required`, "false"]] as const);
  if (off.length === 0) return {};
  return Object.fromEntries([["GIT_CONFIG_COUNT", String(off.length)], ...off.flatMap(([key, value], i) => [[`GIT_CONFIG_KEY_${i}`, key], [`GIT_CONFIG_VALUE_${i}`, value]])]) as NodeJS.ProcessEnv;
}

/** Adds what git knows of `cwd`, with `under` in front; adds nothing if git fails. Without `marks` only the files that are there. */
async function addFromGit(found: Found, cwd: string, under: string, marks: boolean): Promise<void> {
  const [listed, status, prefix] = await Promise.all([
    git(cwd, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]),
    marks ? noFilters(cwd).then((env) => git(cwd, ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--ignore-submodules=all", "--", "."], env)) : "",
    git(cwd, ["rev-parse", "--show-prefix"]),
  ]);
  // ponytail: a submodule is one entry that does not open («other»); list its files when a project needs them.
  // A name that ends with «/» is a repository inside this one.
  for (const path of listed.split("\0")) if (path && !path.endsWith("/")) found.paths.add(under + path);
  // status names from the repository's root, and the project may be a folder of it; the prefix ends with a newline.
  const skip = 3 + prefix.length - 1;
  for (const entry of status.split("\0")) {
    if (!entry || entry.endsWith("/")) continue;
    const code = entry.slice(0, 2);
    const path = under + entry.slice(skip);
    // git lists the untracked ones last: removed from the index but still on disk («D » and «??») ends as «A».
    const mark = code.includes("D") ? "D" : code === "??" || code.startsWith("A") ? "A" : "M";
    found.changed[path] = mark;
    if (mark === "D") found.paths.add(path);
  }
}

/** Anything but «there is no .git here» counts as there. */
const hasGit = (dir: string) =>
  lstat(join(dir, ".git")).then(
    () => true,
    (error: NodeJS.ErrnoException) => error.code !== "ENOENT",
  );

/** A folder that holds more repositories: each one, at any depth, through git, the rest from the disk, never through a link. */
async function fromDisk(root: string, marks: boolean): Promise<Found> {
  const found = nothing();
  let read = 0;
  const visit = async (dir: string, under: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (read > MAX_FILES) {
        found.cut = true;
        return;
      }
      read++;
      const path = under + entry.name;
      if (entry.isFile() || entry.isSymbolicLink()) found.paths.add(path);
      if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const inner = join(dir, entry.name);
      // What cannot be read is left out, that folder alone.
      const inside = (await hasGit(inner)) ? addFromGit(found, inner, `${path}/`, marks) : visit(inner, `${path}/`);
      await inside.catch(() => {});
    }
  };
  await visit(root, "");
  return found;
}

const sorted = ({ paths, changed, cut }: Found) => ({ paths: [...paths].sort(), changed, cut });

/** Every file of the project, relative to its folder; null if they cannot be read. `marks`: also what changed, the slow part. */
export async function listFiles(root: string, marks = true): Promise<{ paths: string[]; changed: Record<string, FileMark>; cut: boolean } | null> {
  try {
    const found = nothing();
    await addFromGit(found, root, "", marks);
    return sorted(found);
  } catch (error) {
    const { code, stderr } = error as { code?: unknown; stderr?: string };
    // Only without a repository: after any other failure the disk would show what git ignores.
    if ((code !== "ENOENT" && !stderr?.includes("not a git repository")) || (await hasGit(root))) return null;
    // Without git nobody says whether a folder above is the repository: its .git does.
    if (code === "ENOENT") for (let dir = root; dir !== dirname(dir); dir = dirname(dir)) if (await hasGit(dirname(dir))) return null;
    return fromDisk(root, marks).then(sorted, () => null);
  }
}

export async function filesView(root: string, known?: string): Promise<FilesView | null> {
  const list = await listFiles(root);
  if (!list) return null;
  const paths = list.paths.slice(0, MAX_FILES);
  const { changed } = nothing();
  for (const path of paths) {
    const mark = list.changed[path];
    if (mark) changed[path] = mark;
  }
  const more = list.cut || list.paths.length > MAX_FILES;
  const print = createHash("sha1").update(JSON.stringify([paths, changed, more])).digest("hex").slice(0, 16);
  return print === known ? { print } : { print, paths, changed, more };
}

// SEC-177-06. The `s` flag: a name may hold a newline.
const SECRET_FILE =
  /^(?:\.env.*|.*\.env(?:\.(?:bak|backup|old|orig|save))?|\.npmrc|\.yarnrc(?:\.yml)?|\.vault-token|(?:.*\.)?kubeconfig(?:\.(?:yml|yaml))?|\.pypirc|\.netrc|_netrc|\.git-credentials|\.pgpass|\.htpasswd|credentials(?:\.json)?|client_secret.*\.json|service[-_]account.*\.json|secrets\.(?:json|yml|yaml|toml)|.*\.(?:pem|key|p12|pfx|jks|keystore|ppk|kdbx|ovpn)|id_(?:rsa|dsa|ecdsa|ed25519)|.*\.tfstate(?:\..*)?|.*\.tfvars(?:\.json)?)$/s;
const EXAMPLE = /^\.env\.(?:example|sample|template)$/;
const SECRET_FOLDERS = [".ssh", ".gnupg", ".aws"];

/** A file that is never opened, by its name or its folder. */
export function excluded(path: string): boolean {
  const folders = path.toLowerCase().split("/");
  const name = folders.pop()!;
  const parent = folders.at(-1);
  if (folders.some((folder) => SECRET_FOLDERS.includes(folder))) return true;
  if ((parent === ".docker" && name === "config.json") || (parent === ".kube" && name === "config")) return true;
  return SECRET_FILE.test(name) && !EXAMPLE.test(name);
}

/** macOS and Windows ignore the case and the Unicode form of a name. */
const fold = (path: string) => (process.platform === "darwin" || process.platform === "win32" ? path.normalize("NFC").toLowerCase() : path);

/** One file of the list; null if the path is not in it, "unreadable" if there is no list to compare it with. */
export async function openFile(root: string, path: string, known?: string): Promise<FileView | "unreadable" | null> {
  // SEC-177-05: the page's path is only compared; an absolute one, «..» or a Windows stream cannot be in the list.
  const list = await listFiles(root, false);
  if (!list) return "unreadable";
  if (!list.paths.includes(path)) return null;
  if (excluded(path)) return { refused: "secret" };
  let file: FileHandle | undefined;
  try {
    const full = join(root, path);
    const entry = await lstat(full);
    if (entry.isSymbolicLink()) return { refused: "link" };
    if (!entry.isFile()) return { refused: "other" };
    // A folder on the way may have become a link, outwards or to what git ignores: the real path must be the one asked.
    const [real, base] = await Promise.all([realpath(full), realpath(root)]);
    if (fold(relative(base, real).split(sep).join("/")) !== fold(path)) return { refused: "link" };
    const wanted = await lstat(real, { bigint: true });
    // Neither flag exists on Windows. O_NONBLOCK: a pipe put there meanwhile must not hold the panel.
    file = await open(real, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const stat = await file.stat({ bigint: true });
    if (!stat.isFile() || stat.dev !== wanted.dev || stat.ino !== wanted.ino) return { refused: "other" };
    const print = `${stat.size}-${stat.mtimeNs}`;
    if (print === known) return { print };
    if (stat.size > MAX_FILE) return { refused: "large" };
    // One byte more than the limit: the file may grow between the check and the reading.
    const buffer = Buffer.alloc(MAX_FILE + 1);
    let got = 0;
    while (got < buffer.length) {
      const { bytesRead } = await file.read(buffer, got, buffer.length - got, got);
      if (bytesRead === 0) break;
      got += bytesRead;
    }
    if (got > MAX_FILE) return { refused: "large" };
    const bytes = buffer.subarray(0, got);
    if (bytes.includes(0)) return { refused: "binary" };
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return { refused: "binary" };
    }
    if (PRIVATE_KEY.test(text)) return { refused: "secret" };
    // This order: the other way, `visible` would rewrite the MASKED mark.
    return { print, text: mask(visible(text)) };
  } catch (error) {
    return { refused: (error as NodeJS.ErrnoException).code === "ENOENT" ? "gone" : "other" };
  } finally {
    await file?.close().catch(() => {});
  }
}
