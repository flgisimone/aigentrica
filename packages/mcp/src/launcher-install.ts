// F150-07: the launcher's side of `install` (ADR D4, D7, D8, D9). It chooses a Node path that survives a change of the
// Node version, places the fixed start.mjs and the launcher's code in ~/.aigentrica/launcher, installs the first version
// with the same verified cycle the launcher runs every 6 hours, and lets the `aigentrica-mcp` of npm's global folder hand
// its commands to the launcher (via-launcher.ts).
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, posix, win32 } from "node:path";
import { copyLauncherCode, launcherPaths, privateDir, readState, writePrivate, type LauncherPaths } from "./launcher/files.ts";
import { readSettings, usableVersion } from "./launcher/main.ts";
import { npmCli, npmRunner } from "./launcher/npm.ts";
import { updateCycle } from "./launcher/updater.ts";

export { startScript } from "./via-launcher.ts";

/**
 * ADR D8: the Node paths that do not change with the version in use, in order: Volta's shim, fnm's default alias,
 * nvm-windows' link, then Homebrew, the system and the official installer. nvm on Unix has none (its alias is a text file).
 */
export function nodeCandidates(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): string[] {
  if (platform === "win32") {
    const { join } = win32;
    return [
      env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Volta", "bin", "node.exe"),
      env.FNM_DIR && join(env.FNM_DIR, "aliases", "default", "node.exe"),
      env.APPDATA && join(env.APPDATA, "fnm", "aliases", "default", "node.exe"),
      env.NVM_SYMLINK && join(env.NVM_SYMLINK, "node.exe"),
      join(env.ProgramFiles ?? "C:\\Program Files", "nodejs", "node.exe"),
    ].filter((path): path is string => Boolean(path));
  }
  const fnm = (dir: string) => posix.join(dir, "aliases", "default", "bin", "node");
  return [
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
 * could not update); otherwise the Node running install.
 */
export function stableNode(options: { platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv; home?: string; execPath?: string; exists?: (path: string) => boolean; probe?: (path: string) => NodeProbe | undefined } = {}): StableNode {
  const { platform = process.platform, env = process.env, home = homedir(), execPath = process.execPath, exists = existsSync, probe = probeNode } = options;
  for (const candidate of nodeCandidates(platform, env, home)) {
    if (!exists(candidate)) continue;
    const found = probe(candidate);
    if (found && Number(found.version.split(".")[0]) >= 22 && npmCli(found.execPath, platform, (path) => exists(String(path)))) return { node: candidate, stable: true };
  }
  return { node: execPath, stable: false };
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
  const present = lstatSync(app, { throwIfNoEntry: false }) !== undefined;
  const target = present ? "app.next" : "app";
  copyLauncherCode(from, `${app}${present ? ".next" : ""}`);
  writePrivate(paths.launcher, "start.mjs", readFileSync(join(from, "start.js"), "utf8"));
  return target;
}

export interface FirstVersion {
  version?: string | undefined;
  message: string;
}

/**
 * The version the launcher will run: the newest verified one already installed or, without one, the one the update
 * cycle installs now. install is a gesture of the user, like «Update now»: it skips the wait after publication, never
 * the verification (SEC-150-05), and runs even with autoUpdate off, because without a version nothing starts.
 */
export async function firstVersion(home = homedir()): Promise<FirstVersion> {
  const paths = launcherPaths(home);
  const found = usableVersion(paths, readState(paths));
  if (found) return { version: found, message: "already installed" };
  const cli = npmCli(process.execPath);
  const settings = readSettings(join(paths.root, "config.json"), []);
  const result = await updateCycle({ home, autoUpdate: true, waitHours: settings.waitHours, force: true, runNpm: cli ? npmRunner(process.execPath, cli, paths, home) : undefined, uid: process.getuid?.() });
  return { version: usableVersion(paths, readState(paths)), message: result.message };
}
