// Private files of ~/.aigentrica shared by the panel file (F122) and the registry of projects (F140-03): a folder that
// is a real directory of this user closed to others, files 0600 written atomically, and whether a pid is alive.
// Contract of the files: aigentrica-site docs/f140-pannello-per-progetto.md §2.2.
import { chmodSync, lstatSync, renameSync, rmSync, writeFileSync } from "node:fs";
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
