// Private files of ~/.aigentrica shared by the panel file (F122), the registry of projects (F140-03) and the single panel
// with its session files (F140-04): a folder that is a real directory of this user closed to others, files 0600 written
// atomically, locks taken exclusively, whether a pid is alive and whether a port answers.
// Contract of the files: aigentrica-state docs/f140-pannello-per-progetto.md §2.2.
import { chmodSync, lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";

/** The folder is a real directory of this user, closed to others (SEC-122-01); on Windows the profile's ACL applies (README). */
export function safeDir(dir: string): boolean {
  const stat = lstatSync(dir);
  if (!stat.isDirectory()) return false;
  if (process.platform === "win32") return true;
  return stat.uid === process.getuid?.() && (stat.mode & 0o077) === 0;
}

/** Writes `dir/name` with mode 0600 through a temporary file in the same folder and a rename; throws on failure, leaving nothing behind. */
export function writePrivate(dir: string, name: string, text: string): void {
  const temp = join(dir, `.${name}.${process.pid}.tmp`);
  try {
    writeFileSync(temp, text, { mode: 0o600 });
    chmodSync(temp, 0o600);
    renameSync(temp, join(dir, name));
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

/** The process exists; EPERM means it exists but belongs to someone else. */
export function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Creates `path` exclusively (`wx`) with this pid inside and gives the function that releases it; null if a live process
 * holds it. A lock left by a dead pid (or unreadable) is removed once. The release removes the file only if it is still
 * this process's, so a late release never frees someone else's lock. `ponytail:` two processes that find the same dead
 * lock at the same moment can both take it (read, remove and create are three steps, F140-S-03); the cost is a second
 * panel that closes when idle, or a lost registry update; move to a takeover by rename if it ever shows.
 */
export function takeLock(path: string): (() => void) | null {
  for (let attempt = 0; ; attempt++) {
    try {
      writeFileSync(path, String(process.pid), { flag: "wx", mode: 0o600 });
      return () => {
        if (lockOwner(path) === process.pid) rmSync(path, { force: true });
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const owner = lockOwner(path);
      if (attempt > 0 || (owner > 0 && pidAlive(owner))) return null;
      rmSync(path, { force: true });
    }
  }
}

/** The pid written in a lock; 0 if it is missing or not a pid. */
function lockOwner(path: string): number {
  try {
    const owner = Number(readFileSync(path, "utf8"));
    return Number.isInteger(owner) && owner > 0 ? owner : 0;
  } catch {
    return 0;
  }
}

/** Something listens on the port of 127.0.0.1: with the pid alive, the panel (SEC-122-05). */
export const portAnswers = (port: number, ms = 500) =>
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
