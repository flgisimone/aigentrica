// The fixed launcher file, copied by `install` (F150-07) to ~/.aigentrica/launcher/start.mjs and registered in Claude Code.
// It changes almost never, so it does little (ADR D7, SEC-150-04): it checks that ~/.aigentrica, launcher/ and the
// launcher's code are this user's and closed to others, gives a waiting launcher/app.next the next number (app, app-1, …),
// and loads main.js of the highest one. Only node:* here: this file stands alone.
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

/** A complete copy of the launcher's code: anything less never runs (SEC-150-15). */
function complete(dir: string): boolean {
  try {
    return safeFolder(dir) && ["main.js", "package.json"].every((name) => safe(join(dir, name)));
  } catch {
    return false; // taken by another session in the meantime
  }
}

function fail(reason: string): never {
  process.stderr.write(`aigentrica: ${reason}; run \`aigentrica-mcp doctor\` for the fix\n`);
  process.exit(1);
}

const root = join(homedir(), ".aigentrica");
const launcher = join(root, "launcher");
const next = join(launcher, "app.next");
if (!safe(root) || !safe(launcher)) fail("~/.aigentrica or its launcher folder is not a private folder of this user");

/**
 * The code is in launcher/app, then app-1, app-2…: the highest complete one runs. A waiting app.next takes the next number
 * with one rename, which only one of the sessions starting together can do, and no folder that another session may be
 * loading is moved (CR-150-01). The one before stays, the older ones go.
 */
const folder = (n: number) => join(launcher, n === 0 ? "app" : `app-${n}`);
const numbers = () =>
  readdirSync(launcher)
    .map((name) => (name === "app" ? 0 : Number(/^app-([1-9]\d{0,5})$/.exec(name)?.[1] ?? NaN)))
    .filter((n) => !Number.isNaN(n))
    .sort((x, y) => y - x);
if (complete(next)) {
  try {
    renameSync(next, folder((numbers()[0] ?? -1) + 1));
  } catch {
    // another session took it
  }
}
const [current, , ...older] = numbers().filter((n) => complete(folder(n)));
if (current === undefined) fail("the launcher's code is missing, incomplete or not private to this user");
for (const n of older) {
  try {
    rmSync(folder(n), { recursive: true, force: true });
  } catch {
    // in use: at the next start
  }
}
const entry = (await import(pathToFileURL(join(folder(current), "main.js")).href)) as { main(): Promise<void> };
await entry.main();
