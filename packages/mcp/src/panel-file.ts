// F122-03: the panel's address on disk, so `panel` (F122-04) reopens it from the terminal without the model, and a stable
// port per project, so a bookmark or the installed page (F122-05) keeps working across sessions.
// The file holds a bearer secret (the URL with the session token): folder 0700, file 0600 written atomically, and no
// file at all if the folder is a link, is someone else's or is open to others (SEC-122-01). The name is the hash of the
// real root plus the pid, and the root is inside, so the reader can check it (SEC-122-02). One file per session
// (QA-122-01): each process deletes only its own (SEC-122-06), and with two sessions on one project closing one leaves
// the other reachable. The token stays per session (F122-02): the port is predictable, the secret is not.
import { createHash } from "node:crypto";
import { chmodSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export interface PanelFile {
  root: string;
  port: number;
  url: string;
  pid: number;
  startedAt: string;
}

/** SEC-122-09: below the ephemeral ranges (Linux from 32768, macOS and Windows from 49152) and above common dev ports. */
export const STABLE_PORTS = { first: 20000, count: 10000 };

const hash = (root: string) => createHash("sha256").update(root).digest();

export const panelsDir = (home = homedir()) => join(home, ".aigentrica", "panels");

/** `root` is already the real path (realpathSync in server.ts). */
export const panelFilePath = (root: string, pid: number, home = homedir()) => join(panelsDir(home), `${hash(root).toString("hex")}-${pid}.json`);

export const stablePort = (root: string) => STABLE_PORTS.first + (hash(root).readUInt32BE(0) % STABLE_PORTS.count);

/** The folder is a real directory of this user, closed to others; on Windows the profile's ACL applies (README). */
function safeDir(dir: string): boolean {
  const stat = lstatSync(dir);
  if (!stat.isDirectory()) return false;
  if (process.platform === "win32") return true;
  return stat.uid === process.getuid?.() && (stat.mode & 0o077) === 0;
}

/** Writes the file; false (and nothing written) if the folder is not safe or the write fails. */
export function writePanelFile(info: PanelFile, home = homedir()): boolean {
  const dir = panelsDir(home);
  const temp = join(dir, `.${process.pid}.tmp`);
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!safeDir(dir)) return false;
    writeFileSync(temp, `${JSON.stringify(info)}\n`, { mode: 0o600 });
    chmodSync(temp, 0o600);
    renameSync(temp, panelFilePath(info.root, info.pid, home));
    return true;
  } catch {
    rmSync(temp, { force: true });
    return false;
  }
}

/** Deletes this session's file; the other sessions on the same project keep theirs. */
export function removePanelFile(root: string, pid = process.pid, home = homedir()): void {
  rmSync(panelFilePath(root, pid, home), { force: true });
}

/** SEC-122-03: the only address the reader passes to the browser. */
const PANEL_URL = /^http:\/\/127\.0\.0\.1:(\d{1,5})\/\?t=[0-9a-f]{64}$/;

/** A file of `root` that passes every check (SEC-122-02, SEC-122-03), else null (A10:2025: fail closed). */
function readPanelFile(path: string, name: string, root: string): PanelFile | null {
  try {
    const file = JSON.parse(readFileSync(path, "utf8")) as Partial<PanelFile>;
    const port = typeof file.url === "string" ? PANEL_URL.exec(file.url)?.[1] : undefined;
    // A port out of range would make connect() throw instead of reading as a dead session.
    if (!port || file.port !== Number(port) || file.port < 1 || file.port > 65535 || file.root !== root || typeof file.startedAt !== "string") return null;
    if (!Number.isInteger(file.pid) || file.pid! <= 0 || name !== `${hash(root).toString("hex")}-${file.pid}.json`) return null;
    return file as PanelFile;
  } catch {
    return null;
  }
}

const pidAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

/** Something listens on the port: with the pid alive, the panel (SEC-122-05). */
const portAnswers = (port: number, ms = 500) =>
  new Promise<boolean>((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(ms, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });

/**
 * F122-04: the newest running panel of `start` (a real path) or of the nearest folder above it with one. With `clean`
 * the files of sessions that ended, or that fail the checks, are deleted on the way (not by doctor, which writes nothing).
 */
export async function findPanel(start: string, home = homedir(), clean = true): Promise<PanelFile | null> {
  const dir = panelsDir(home);
  let names: string[];
  try {
    if (!safeDir(dir)) return null;
    names = readdirSync(dir);
  } catch {
    return null;
  }
  for (let root = start; ; root = dirname(root)) {
    const prefix = `${hash(root).toString("hex")}-`;
    const live: PanelFile[] = [];
    for (const name of names.filter((n) => n.startsWith(prefix) && n.endsWith(".json"))) {
      const file = readPanelFile(join(dir, name), name, root);
      if (file && pidAlive(file.pid) && (await portAnswers(file.port))) live.push(file);
      else if (clean) rmSync(join(dir, name), { force: true });
    }
    if (live.length > 0) return live.sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]!;
    if (dirname(root) === root) return null;
  }
}
