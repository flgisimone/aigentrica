// F150-07 (ADR D9): the `aigentrica-mcp` of npm's global folder hands its commands to the launcher, so the terminal and
// the Stop hook run the version in use, not the one npm installed. Small on purpose: server.ts loads it for every command.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { LAUNCHER_ENV } from "./launcher/contract.ts";
import { launcherPaths, readState, type LauncherPaths } from "./launcher/files.ts";
import { installKind } from "./update.ts";

/** The path of the fixed launcher file Claude Code starts. */
export const startScript = (paths: LauncherPaths) => join(paths.launcher, "start.mjs");

/**
 * A command of the `aigentrica-mcp` in npm's global folder (`check --hook`, `doctor`, …) runs through the
 * launcher, so it is the version in use, not the one npm installed. Undefined (the command runs here) for any other
 * kind of installation, inside the launcher's child, or before the launcher has a version.
 */
export function viaLauncher(script: string, args: readonly string[], home = homedir(), env = process.env): number | undefined {
  if (env[LAUNCHER_ENV] !== undefined || installKind(script) !== "global") return undefined;
  const paths = launcherPaths(home);
  const start = startScript(paths);
  if (!existsSync(start) || Object.keys(readState(paths).installed).length === 0) return undefined;
  const run = spawnSync(process.execPath, [start, ...args], { stdio: "inherit", windowsHide: true });
  return run.status ?? 1;
}
