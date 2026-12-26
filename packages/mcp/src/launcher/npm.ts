// The npm process the launcher starts (ADR D5, SEC-150-02, SEC-150-10, PRIV-150-03, PRIV-150-06): the npm next to the
// Node in use, started with process.execPath, without a shell and without PATH, with an environment and a configuration
// built from scratch, so neither ~/.npmrc nor npm_config_*, NODE_OPTIONS or a proxy of the user's move registry, scripts
// or certificates. A mirror or a corporate proxy is therefore not supported by the automatic update (F150-05).
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix, win32 } from "node:path";
import { MIN_NPM, oldNpmReason, PACKAGE, REGISTRY, SEMVER } from "./contract.ts";
import type { LauncherPaths } from "./files.ts";
import { compareVersions, isVersion } from "./versions.ts";

/** npm-cli.js next to the Node in use, or undefined: without it there is no automatic update, only the notice. */
export function npmCli(execPath: string, platform: NodeJS.Platform = process.platform, exists = existsSync): string | undefined {
  const { dirname, join } = platform === "win32" ? win32 : posix;
  const bin = dirname(execPath);
  const path = platform === "win32" ? join(bin, "node_modules", "npm", "bin", "npm-cli.js") : join(bin, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js");
  return exists(path) ? path : undefined;
}

/**
 * The version of the npm next to `execPath` if it is too old to verify a download (SEC-150-13), read from its package.json
 * without starting it. An unreadable version is not «old»: the verification itself refuses a report it does not know.
 */
export function oldNpm(execPath: string = process.execPath, platform: NodeJS.Platform = process.platform): string | undefined {
  const cli = npmCli(execPath, platform);
  if (!cli) return undefined;
  try {
    const { version } = JSON.parse(readFileSync(join(dirname(dirname(cli)), "package.json"), "utf8")) as { version?: unknown };
    return isVersion(version) && compareVersions(version, MIN_NPM) < 0 ? version : undefined;
  } catch {
    return undefined;
  }
}

const WINDOWS_ENV = ["USERPROFILE", "APPDATA", "LOCALAPPDATA", "SystemRoot", "TEMP", "TMP"] as const;

/**
 * Only the variables npm needs to find the home folder; nothing else of the launcher's environment (SEC-150-10). npm would
 * keep its compiled code in /tmp/node-compile-cache, a name another user of the computer can take first (F161-QA-05).
 */
export function npmEnv(home: string, from: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): Record<string, string> {
  const env: Record<string, string> = { HOME: home, NODE_DISABLE_COMPILE_CACHE: "1" };
  if (platform === "win32") for (const key of WINDOWS_ENV) if (from[key]) env[key] = from[key];
  return env;
}

/**
 * The registry: the constant, or AIGENTRICA_REGISTRY_URL only on 127.0.0.1 for the tests of F150-10 (as update.ts). The
 * provenance identity stays the constant one, so a test registry alone never makes a version acceptable (SEC-150-10).
 */
export function registry(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.AIGENTRICA_REGISTRY_URL;
  return url && /^http:\/\/127\.0\.0\.1:\d{1,5}\/$/.test(url) ? url : REGISTRY;
}

/** The flags every npm call gets: two empty private configuration files, the launcher's cache, no notifier, at most 3 logs. */
export function commonArgs(paths: LauncherPaths, registryUrl: string): string[] {
  return [
    "--userconfig",
    paths.userconfig,
    "--globalconfig",
    paths.globalconfig,
    "--cache",
    paths.cache,
    "--registry",
    registryUrl,
    "--update-notifier=false",
    "--fund=false",
    "--audit=false",
    "--logs-max=3",
    "--ignore-scripts",
  ];
}

const checked = (version: string) => {
  if (!SEMVER.test(version)) throw new Error(`not a version: ${version}`);
  return version;
};

export const installArgs = (staging: string, version: string) => ["install", "--prefix", staging, `${PACKAGE}@${checked(version)}`, "--no-audit", "--no-fund"];
export const auditArgs = (staging: string) => ["audit", "signatures", "--json", "--include-attestations", "--prefix", staging];

/** The two configuration files must exist and be distinct, or npm stops (F150-03, prova 1). */
export function prepareNpm(paths: LauncherPaths): void {
  for (const file of [paths.userconfig, paths.globalconfig]) writeFileSync(file, "", { mode: 0o600 });
}

export interface NpmResult {
  code: number;
  stdout: string;
}

export type RunNpm = (args: string[]) => Promise<NpmResult>;

const MAX_OUTPUT = 32 * 1024 * 1024;
const NPM_TIMEOUT_MS = 5 * 60_000;

/** Runs npm and collects stdout (stderr is dropped: it may hold paths, PRIV-150-06); code -1 for a timeout or a spawn error. */
export function npmRunner(execPath: string, cli: string, paths: LauncherPaths, home: string, spawnFn: typeof spawn = spawn, env = process.env): RunNpm {
  const base = commonArgs(paths, registry(env));
  return (args) =>
    new Promise((resolve) => {
      const child = spawnFn(execPath, [cli, ...args, ...base], { cwd: paths.versions, env: npmEnv(home, env), shell: false, stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
      const chunks: Buffer[] = [];
      let size = 0;
      const timer = setTimeout(() => child.kill(), NPM_TIMEOUT_MS);
      child.stdout?.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size <= MAX_OUTPUT) chunks.push(chunk);
        else child.kill();
      });
      const done = (code: number) => {
        clearTimeout(timer);
        resolve({ code: size > MAX_OUTPUT ? -1 : code, stdout: Buffer.concat(chunks).toString("utf8") });
      };
      child.on("error", () => done(-1));
      child.on("close", (code) => done(code ?? -1));
    });
}

/** The npm of this Node for the update cycle, or why it cannot verify a download. */
export function cycleNpm(paths: LauncherPaths, home: string, execPath: string = process.execPath): { runNpm: RunNpm | undefined; npmProblem: string | undefined } {
  const cli = npmCli(execPath);
  const old = oldNpm(execPath);
  return { runNpm: cli ? npmRunner(execPath, cli, paths, home) : undefined, npmProblem: old ? oldNpmReason(old) : undefined };
}
