// The fixed launcher file, copied by `install` (F150-07) to ~/.aigentrica/launcher/start.mjs and registered in Claude Code.
// It changes almost never, so it does little (ADR D7, SEC-150-04): it checks that ~/.aigentrica, launcher/ and the
// launcher's code are this user's and closed to others, moves a waiting launcher/app.next in place of launcher/app, and
// loads app/main.js. Only node:* here: this file stands alone.
import { lstatSync, readdirSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** This user's, not writable by group or others; folders closed to others too. A link counts as unsafe. */
function safe(path: string): boolean {
  try {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) return false;
    if (process.platform === "win32") return true;
    return stat.uid === process.getuid?.() && (stat.mode & (stat.isDirectory() ? 0o077 : 0o022)) === 0;
  } catch {
    return false;
  }
}

/** The folder and every file in it are safe (the launcher's code is a flat folder of modules). */
const safeFolder = (dir: string) => safe(dir) && readdirSync(dir).every((name) => safe(join(dir, name)));

/** A complete copy of the launcher's code: anything less never replaces the one in use (SEC-150-15). */
const complete = (dir: string) => safeFolder(dir) && ["main.js", "package.json"].every((name) => safe(join(dir, name)));

function fail(reason: string): never {
  process.stderr.write(`aigentrica: ${reason}; run \`aigentrica-mcp doctor\` for the fix\n`);
  process.exit(1);
}

const root = join(homedir(), ".aigentrica");
const launcher = join(root, "launcher");
const app = join(launcher, "app");
const next = join(launcher, "app.next");
if (!safe(root) || !safe(launcher)) fail("~/.aigentrica or its launcher folder is not a private folder of this user");
if (complete(next)) {
  const old = join(launcher, "app.old");
  rmSync(old, { recursive: true, force: true });
  if (safe(app)) renameSync(app, old);
  renameSync(next, app);
  rmSync(old, { recursive: true, force: true });
}
if (!safeFolder(app)) fail("the launcher's code is not private to this user");
const entry = (await import(pathToFileURL(join(app, "main.js")).href)) as { main(): Promise<void> };
await entry.main();
