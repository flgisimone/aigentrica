// F150-07: the launcher's side of `install` (ADR D4, D7, D8, D9). It chooses a Node path that survives a change of the
// Node version, places the fixed start.mjs and the launcher's code in ~/.aigentrica/launcher, installs the first version
// with the same verified cycle the launcher runs every 6 hours, and lets the `aigentrica-mcp` of npm's global folder hand
// its commands to the launcher (via-launcher.ts).
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, posix, win32 } from "node:path";
import { OLD_NPM, oldNpmReason } from "./launcher/contract.ts";
import { clearStarts, copyLauncherCode, launcherPaths, privateDir, updateState, writePrivate, type LauncherPaths } from "./launcher/files.ts";
import { readSettings, startVersion } from "./launcher/main.ts";
import { cycleNpm, npmCli, oldNpm } from "./launcher/npm.ts";
import { updateCycle } from "./launcher/updater.ts";
import { compareVersions } from "./launcher/versions.ts";

export { startScript } from "./via-launcher.ts";

/**
 * SEC-161-23: the lowest version of each LTS line without known vulnerabilities (nodejs.org, security releases of
 * 2026-12-09 and CVE-2026-143945, read on 2026-12-24). It travels with the package: no request to know it.
 */
export const SAFE_NODE: Readonly<Record<number, string>> = { 22: "22.24.0", 24: "24.24.0", 26: "26.15.1" };

/** Whether a Node has no known vulnerability: at or above the minimum of its line, or of a line newer than those known. */
export function safeNode(version: string): boolean {
  const major = Number(version.split(".")[0]);
  const min = SAFE_NODE[major];
  return min ? compareVersions(version, min) >= 0 : major > Math.max(...Object.keys(SAFE_NODE).map(Number));
}

/** F161: the copy of Node only AIgentrica uses, placed by the installer when the computer has no suitable one. */
export const privateNode = (platform: NodeJS.Platform, home: string): string =>
  platform === "win32" ? win32.join(home, ".aigentrica", "node", "node.exe") : posix.join(home, ".aigentrica", "node", "bin", "node");

/**
 * ADR D8: the Node paths that do not change with the version in use, in order: AIgentrica's own copy (it is there only
 * if it was needed), Volta's shim, fnm's default alias, nvm-windows' link, then Homebrew, the system and the official
 * installer. nvm on Unix has none (its alias is a text file).
 */
export function nodeCandidates(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): string[] {
  if (platform === "win32") {
    const { join } = win32;
    return [
      privateNode(platform, home),
      env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Volta", "bin", "node.exe"),
      env.FNM_DIR && join(env.FNM_DIR, "aliases", "default", "node.exe"),
      env.APPDATA && join(env.APPDATA, "fnm", "aliases", "default", "node.exe"),
      env.NVM_SYMLINK && join(env.NVM_SYMLINK, "node.exe"),
      join(env.ProgramFiles ?? "C:\\Program Files", "nodejs", "node.exe"),
    ].filter((path): path is string => Boolean(path));
  }
  const fnm = (dir: string) => posix.join(dir, "aliases", "default", "bin", "node");
  return [
    privateNode(platform, home),
    posix.join(env.VOLTA_HOME ?? posix.join(home, ".volta"), "bin", "node"),
    env.FNM_DIR && fnm(env.FNM_DIR),
    platform === "darwin" ? fnm(posix.join(home, "Library", "Application Support", "fnm")) : fnm(posix.join(env.XDG_DATA_HOME ?? posix.join(home, ".local", "share"), "fnm")),
    fnm(posix.join(home, ".fnm")),
    "/opt/homebrew/bin/node",
    "/usr/local/bin/node",
    "/usr/bin/node",
  ].filter((path): path is string => Boolean(path));
}

export interface NodeProbe {
  /** The real binary behind the path (Volta's shim and fnm's alias lead elsewhere). */
  execPath: string;
  version: string;
}

/** Starts the Node at `path` and asks it for its real binary and its version; undefined if it does not answer. */
export function probeNode(path: string): NodeProbe | undefined {
  const run = spawnSync(path, ["-p", "process.execPath + '\\n' + process.versions.node"], { encoding: "utf8", timeout: 10_000, windowsHide: true, env: { ...process.env, NODE_OPTIONS: "" } });
  const [execPath, version] = (run.status === 0 ? run.stdout : "").trim().split("\n");
  return execPath && version && /^\d+\.\d+\.\d+$/.test(version) ? { execPath, version } : undefined;
}

export interface StableNode {
  node: string;
  /** false: the Node in use, which goes away with its version (nvm on Unix, or none of the candidates fits). */
  stable: boolean;
}

/**
 * The first candidate that exists, is Node 22 or newer and has npm next to its real binary (without npm the launcher
 * could not update), new enough to verify a download (SEC-150-13); otherwise the Node running install. AIgentrica's own
 * copy with a known vulnerability gives way to any other candidate that fits (SEC-161-23).
 */
export function stableNode(options: { platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv; home?: string; execPath?: string; exists?: (path: string) => boolean; probe?: (path: string) => NodeProbe | undefined } = {}): StableNode {
  const { platform = process.platform, env = process.env, home = homedir(), execPath = process.execPath, exists = existsSync, probe = probeNode } = options;
  const own = privateNode(platform, home);
  let unsafeOwn = false;
  for (const candidate of nodeCandidates(platform, env, home)) {
    if (!exists(candidate)) continue;
    const found = probe(candidate);
    if (!found || Number(found.version.split(".")[0]) < 22 || !npmCli(found.execPath, platform, (path) => exists(String(path))) || oldNpm(found.execPath, platform)) continue;
    if (candidate !== own || safeNode(found.version)) return { node: candidate, stable: true };
    unsafeOwn = true;
  }
  return unsafeOwn ? { node: own, stable: true } : { node: execPath, stable: false };
}

/**
 * Places start.mjs and the launcher's code of the package in `packageRoot` (ADR D4, D7): the code goes to launcher/app the
 * first time, to launcher/app.next when a launcher is already there, so a running session keeps its own. Throws if
 * ~/.aigentrica or its launcher folder cannot be made private.
 */
export function placeLauncher(packageRoot: string, paths: LauncherPaths): "app" | "app.next" {
  const from = join(packageRoot, "dist", "mcp", "src", "launcher");
  if (!privateDir(paths.root) || !privateDir(paths.launcher)) throw new Error("~/.aigentrica is not a private folder of this user");
  const app = join(paths.launcher, "app");
  // app-1, app-2… after start.mjs took an app.next (CR-150-01).
  const present = readdirSync(paths.launcher).some((name) => /^app(?:-\d+)?$/.test(name));
  const target = present ? "app.next" : "app";
  copyLauncherCode(from, `${app}${present ? ".next" : ""}`);
  writePrivate(paths.launcher, "start.mjs", readFileSync(join(from, "start.js"), "utf8"));
  return target;
}

export interface FirstVersion {
  version?: string | undefined;
  message: string;
  /** The npm of this Node, too old for the automatic update (SEC-150-13): install registers the global folder's server. */
  oldNpm?: string;
}

/**
 * The version the launcher will run: the newest verified one already installed or, without one, the one the update
 * cycle installs now. install is a gesture of the user, like «Update now»: it skips the wait after publication, never
 * the verification (SEC-150-05), and runs even with autoUpdate off, because without a version nothing starts.
 */
export async function firstVersion(home = homedir(), old = oldNpm()): Promise<FirstVersion> {
  const paths = launcherPaths(home);
  if (old) {
    // Said in update.json too, so the global `aigentrica-mcp` runs itself and not a launcher that no longer updates.
    updateState(paths, (state) => (state.inactive = oldNpmReason(old)));
    return { message: oldNpmReason(old), oldNpm: old };
  }
  const found = startVersion(paths);
  if (found) {
    updateState(paths, (state) => {
      clearStarts(state, found);
      if (OLD_NPM.test(state.inactive ?? "")) delete state.inactive;
    });
    return { version: found, message: "already installed" };
  }
  const settings = readSettings(join(paths.root, "config.json"), []);
  const result = await updateCycle({ home, autoUpdate: true, waitHours: settings.waitHours, force: true, ...cycleNpm(paths, home), uid: process.getuid?.() });
  return { version: startVersion(paths), message: result.message };
}
