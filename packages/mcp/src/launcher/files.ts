// The launcher's files in ~/.aigentrica (ADR D4): private folder checks (SEC-150-04), the installed versions and the check
// before starting one (SEC-150-12), update.json and launcher.log. The primitives shared with the panel (safeDir,
// writePrivate, takeLock, pidAlive) live here since F150-06, because the launcher is copied alone; local-files.ts
// re-exports them. Contract of the files: aigentrica-state docs/f140-pannello-per-progetto.md §2.2 and docs/f150-*.
import { appendFileSync, chmodSync, closeSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { MAX_SLOW_STARTS, PACKAGE, SEMVER } from "./contract.ts";

/** The folder is a real directory of this user, closed to others (SEC-122-01); on Windows the profile's ACL applies (README). */
export function safeDir(dir: string): boolean {
  const stat = lstatSync(dir);
  if (!stat.isDirectory()) return false;
  if (process.platform === "win32") return true;
  return stat.uid === process.getuid?.() && (stat.mode & 0o077) === 0;
}

/** safeDir that answers false instead of throwing for a missing folder. */
export function isSafeDir(dir: string): boolean {
  try {
    return safeDir(dir);
  } catch {
    return false;
  }
}

/** Creates the folder 0700 if missing, then requires it safe. */
export function privateDir(dir: string): boolean {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return safeDir(dir);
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

export function launcherPaths(home: string) {
  const root = join(home, ".aigentrica");
  const versions = join(root, "versions");
  const npm = join(root, "npm");
  return {
    root,
    launcher: join(root, "launcher"),
    versions,
    lock: join(versions, "update.lock"),
    inUse: join(versions, ".in-use"),
    state: join(root, "update.json"),
    log: join(root, "launcher.log"),
    npm,
    userconfig: join(npm, "user.npmrc"),
    globalconfig: join(npm, "global.npmrc"),
    cache: join(npm, "cache"),
  };
}
export type LauncherPaths = ReturnType<typeof launcherPaths>;

/** The folder of an installed version; the version is checked again, so no path read from a file enters as it is (ADR D4). */
export function versionDir(paths: LauncherPaths, version: string): string {
  if (!SEMVER.test(version)) throw new Error(`not a version: ${version}`);
  return join(paths.versions, version);
}
export const packageDir = (dir: string) => join(dir, "node_modules", ...PACKAGE.split("/"));
export const serverScript = (dir: string) => join(packageDir(dir), "dist", "mcp", "src", "server.js");

/**
 * SEC-150-04: every file and folder of the tree is this user's and not writable by group or others, and no symbolic link
 * leads out of it (npm's node_modules/.bin links stay inside). The first problem, or undefined.
 */
export function treeProblem(root: string): string | undefined {
  const real = realpathSync(root);
  const uid = process.getuid?.();
  const stack = [root];
  while (stack.length > 0) {
    const path = stack.pop()!;
    const stat = lstatSync(path);
    const shown = relative(root, path) || ".";
    if (stat.isSymbolicLink()) {
      let target: string;
      try {
        target = realpathSync(path);
      } catch {
        return `${shown}: broken link`;
      }
      if (target !== real && !target.startsWith(real + sep)) return `${shown}: link out of the folder`;
      continue;
    }
    if (process.platform !== "win32") {
      if (stat.uid !== uid) return `${shown}: owned by another user`;
      if (stat.mode & 0o022) return `${shown}: writable by group or others`;
    }
    if (stat.isDirectory()) for (const name of readdirSync(path)) stack.push(join(path, name));
  }
  return undefined;
}

/**
 * SEC-150-04 and SEC-150-12, before starting a version: the folders are private, the package is the one expected and the
 * lockfile carries the integrity verified at installation. The problem, or undefined.
 */
export function versionProblem(paths: LauncherPaths, version: string, integrity: string | undefined): string | undefined {
  try {
    const dir = versionDir(paths, version);
    if (!safeDir(paths.root) || !safeDir(paths.versions) || !safeDir(dir)) return "folder not private";
    if (!integrity) return "never verified";
    const pkg = JSON.parse(readFileSync(join(packageDir(dir), "package.json"), "utf8")) as { name?: unknown; version?: unknown };
    if (pkg.name !== PACKAGE || pkg.version !== version) return "package.json of another package or version";
    const lock = JSON.parse(readFileSync(join(dir, "node_modules", ".package-lock.json"), "utf8")) as { packages?: Record<string, { integrity?: unknown }> };
    if (lock.packages?.[`node_modules/${PACKAGE}`]?.integrity !== integrity) return "integrity differs from the verified one";
    const script = serverScript(dir);
    const stat = statSync(script);
    if (process.platform !== "win32" && (stat.uid !== process.getuid?.() || stat.mode & 0o022)) return "server.js writable by others";
    return undefined;
  } catch (error) {
    return `unreadable: ${(error as NodeJS.ErrnoException).code ?? "error"}`;
  }
}

export interface Installed {
  integrity: string;
  commit: string;
  logIndex: string;
  installedAt: string;
  /** The lowest launcher contract the version needs (package.json aigentrica.launcher.requires). */
  requires: number;
}

/** update.json (ADR D4, SEC-150-07): written only by launchers, read by the server, the panel and doctor. */
export interface UpdateState {
  current?: string;
  previous?: string;
  lastCheck?: string;
  lastCheckOk?: string;
  latestSeen?: string;
  lastUpdate?: { version: string; at: string };
  lastError?: { at: string; message: string };
  /** Why the automatic update is not active, when it is not (root, npm missing, turned off). */
  inactive?: string;
  invalid: Record<string, string>;
  installed: Record<string, Installed>;
  /** Starts over the time limit, by version, not yet enough to make it invalid (SEC-150-14). */
  slowStarts?: Record<string, number>;
}

const MAX_STATE_BYTES = 64 * 1024;
const MAX_TEXT = 300;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const isText = (value: unknown, max = MAX_TEXT): value is string => typeof value === "string" && value.length <= max;
const isTime = (value: unknown): value is string => typeof value === "string" && ISO.test(value);
const isVersion = (value: unknown): value is string => typeof value === "string" && SEMVER.test(value);
const record = (value: unknown) => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined);

function parseInstalled(value: unknown): Installed | undefined {
  const v = record(value);
  if (!v) return undefined;
  const { integrity, commit, logIndex, installedAt, requires } = v;
  if (!isText(integrity) || !/^sha512-/.test(integrity) || !isText(commit, 40) || !isText(logIndex, 20) || !isTime(installedAt)) return undefined;
  if (!Number.isInteger(requires) || (requires as number) < 1) return undefined;
  return { integrity, commit, logIndex, installedAt, requires: requires as number };
}

/** Starts by version: only positive integers; undefined with none. */
function parseCounts(value: unknown): Record<string, number> | undefined {
  const counts = Object.entries(record(value) ?? {}).filter((e): e is [string, number] => isVersion(e[0]) && Number.isInteger(e[1]) && (e[1] as number) > 0);
  return counts.length > 0 ? Object.fromEntries(counts) : undefined;
}

/** Field by field: a wrong field is dropped, never trusted; a file that is not a JSON object is an empty state. */
export function parseState(raw: string): UpdateState {
  const state: UpdateState = { invalid: {}, installed: {} };
  if (Buffer.byteLength(raw) > MAX_STATE_BYTES) return state;
  let data: Record<string, unknown> | undefined;
  try {
    data = record(JSON.parse(raw));
  } catch {
    return state;
  }
  if (!data || data.version !== 1) return state;
  if (isVersion(data.current)) state.current = data.current;
  if (isVersion(data.previous)) state.previous = data.previous;
  if (isVersion(data.latestSeen)) state.latestSeen = data.latestSeen;
  if (isTime(data.lastCheck)) state.lastCheck = data.lastCheck;
  if (isTime(data.lastCheckOk)) state.lastCheckOk = data.lastCheckOk;
  if (isText(data.inactive)) state.inactive = data.inactive;
  const update = record(data.lastUpdate);
  if (isVersion(update?.version) && isTime(update.at)) state.lastUpdate = { version: update.version, at: update.at };
  const error = record(data.lastError);
  if (isTime(error?.at) && isText(error.message)) state.lastError = { at: error.at, message: error.message };
  for (const [version, reason] of Object.entries(record(data.invalid) ?? {})) if (isVersion(version) && isText(reason)) state.invalid[version] = reason;
  for (const [version, info] of Object.entries(record(data.installed) ?? {})) {
    const parsed = parseInstalled(info);
    if (isVersion(version) && parsed) state.installed[version] = parsed;
  }
  const slow = parseCounts(data.slowStarts);
  if (slow) state.slowStarts = slow;
  return state;
}

/** A start over the time limit: tried again, and invalid only at the MAX_SLOW_STARTS-th (SEC-150-14). */
export function slowStart(state: UpdateState, version: string, reason: string): void {
  const count = (state.slowStarts?.[version] ?? 0) + 1;
  if (count >= MAX_SLOW_STARTS) {
    state.invalid[version] = reason;
    delete state.slowStarts?.[version];
  } else (state.slowStarts ??= {})[version] = count;
}

/** The version starts and runs: what its earlier starts left goes. */
export function clearStarts(state: UpdateState, version: string): void {
  delete state.invalid[version];
  delete state.slowStarts?.[version];
}

export function readState(paths: LauncherPaths): UpdateState {
  try {
    return parseState(readFileSync(paths.state, "utf8"));
  } catch {
    return parseState("");
  }
}

export function writeState(paths: LauncherPaths, state: UpdateState): void {
  writePrivate(paths.root, "update.json", `${JSON.stringify({ version: 1, ...state }, null, 2)}\n`);
}

/**
 * Read, change and write update.json under a short lock, because the cycle of one session and the bridges of the others
 * write it. ponytail: after 2 s without the lock it writes anyway; a lost field is rewritten at the next event.
 */
export function updateState(paths: LauncherPaths, change: (state: UpdateState) => void): UpdateState {
  const lock = `${paths.state}.lock`;
  let release = takeLock(lock);
  for (const end = Date.now() + 2_000; !release && Date.now() < end; release = takeLock(lock)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  try {
    const state = readState(paths);
    change(state);
    writeState(paths, state);
    return state;
  } finally {
    release?.();
  }
}

const MAX_LOG_BYTES = 256 * 1024;

/**
 * One line of launcher.log (0600, the last 256 KB plus one older file): versions, outcomes and times, never project
 * paths nor tool arguments (PRIV-150-06). A log that cannot be written is not a reason to stop.
 */
export function logLine(paths: LauncherPaths, event: string, data: Record<string, string | number | boolean | undefined> = {}): void {
  try {
    if ((statSync(paths.log, { throwIfNoEntry: false })?.size ?? 0) > MAX_LOG_BYTES) renameSync(paths.log, `${paths.log}.1`);
    appendFileSync(paths.log, `${JSON.stringify({ t: new Date().toISOString(), event, ...data })}\n`, { mode: 0o600 });
  } catch {
    // vedi sopra
  }
}

/** The modules of the launcher's code in a built package: the .js files of dist/…/launcher, without start.js and the tests. */
export const launcherModules = (from: string) => readdirSync(from).filter((name) => name.endsWith(".js") && name !== "start.js" && !name.endsWith(".test.js"));

/**
 * Copies the launcher's code of a built package (`from`, its dist/mcp/src/launcher) into `to`, a flat private folder
 * with a package.json of type module, as start.mjs requires it (ADR D4, D7): `launcher/app` at the first install,
 * `launcher/app.next` when a launcher is already there, which start.mjs then gives the next number. Whatever `to` held goes. The copy is made beside it and renamed
 * when complete, so an interrupted copy never takes the place of a working launcher (SEC-150-15).
 */
export function copyLauncherCode(from: string, to: string): void {
  const modules = launcherModules(from);
  if (!modules.includes("main.js")) throw new Error(`no launcher in ${from}`);
  const temp = `${to}.${process.pid}.tmp`;
  try {
    rmSync(temp, { recursive: true, force: true });
    if (!privateDir(temp)) throw new Error(`${temp} is not private`);
    for (const name of modules) writeFileSync(join(temp, name), readFileSync(join(from, name)), { mode: 0o600 });
    writeFileSync(join(temp, "package.json"), '{ "type": "module" }\n', { mode: 0o600 });
    rmSync(to, { recursive: true, force: true });
    renameSync(temp, to);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

/** This launcher's version, for the cleanup of the others (ADR D6). */
export function markInUse(paths: LauncherPaths, version: string): void {
  if (privateDir(paths.inUse)) writePrivate(paths.inUse, String(process.pid), version);
}
export const unmarkInUse = (paths: LauncherPaths) => rmSync(join(paths.inUse, String(process.pid)), { force: true });

/** The versions run by live launchers. */
export function versionsInUse(paths: LauncherPaths, alive = pidAlive): Set<string> {
  const out = new Set<string>();
  let names: string[];
  try {
    names = readdirSync(paths.inUse);
  } catch {
    return out;
  }
  for (const name of names) {
    const pid = Number(name);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    if (!alive(pid)) {
      rmSync(join(paths.inUse, name), { force: true });
      continue;
    }
    try {
      const version = readFileSync(join(paths.inUse, name), "utf8");
      if (SEMVER.test(version)) out.add(version);
    } catch {
      // gone in the meantime
    }
  }
  return out;
}

/** A folder deleted as far as it goes: what a file in use (EPERM, EBUSY on Windows) holds stays for the next round. */
function removeTree(path: string): void {
  try {
    rmSync(path, { recursive: true, force: true });
  } catch {
    // the rest goes at the next prune
  }
}

/**
 * F153-10: Windows renames a folder even while its .node, .dll and .exe files are running, so a rename that succeeds does
 * not say that a version is free; opening one of those files for writing does (EBUSY). ponytail: a panel without its mark
 * and with no terminal opened yet has loaded none of them and is not seen here; the marks of `.in-use` cover it.
 */
function runsFrom(dir: string): boolean {
  if (process.platform !== "win32") return false;
  for (const name of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
    if (!/\.(?:node|dll|exe)$/i.test(name)) continue;
    try {
      closeSync(openSync(join(dir, name), "r+"));
    } catch {
      return true;
    }
  }
  return false;
}

/**
 * ADR D6: keeps the version in use, the previous one, `keepAlso` (the one just installed) and those live launchers run; removes the others and the staging
 * folders of dead processes. Returns what it removed.
 *
 * F153-08: an old version is first renamed to `.trash-<version>-<pid>`, then deleted. A version running from its files
 * (runsFrom) or whose rename fails (a file held open on Windows) stays whole, tried again next time; a deletion that
 * stops halfway leaves only a `.trash-` folder, removed at the next round, never a broken version.
 */
export function prune(paths: LauncherPaths, state: UpdateState, keepAlso: readonly string[] = [], alive = pidAlive): string[] {
  const keep = versionsInUse(paths, alive);
  for (const version of [state.current, state.previous, ...keepAlso]) if (version) keep.add(version);
  const removed: string[] = [];
  for (const name of readdirSync(paths.versions)) {
    if (/^\.trash-/.test(name)) {
      removeTree(join(paths.versions, name));
      continue;
    }
    const staging = /^\.staging-(\d{1,6}\.\d{1,6}\.\d{1,6})-(\d+)$/.exec(name);
    const old = SEMVER.test(name) && !keep.has(name);
    if (!old && !(staging && !alive(Number(staging[2])))) continue;
    if (old) {
      const trash = join(paths.versions, `.trash-${name}-${process.pid}`);
      try {
        if (runsFrom(join(paths.versions, name))) continue;
        renameSync(join(paths.versions, name), trash);
      } catch {
        continue;
      }
      removeTree(trash);
      delete state.installed[name];
    } else removeTree(join(paths.versions, name));
    removed.push(name);
  }
  return removed;
}
