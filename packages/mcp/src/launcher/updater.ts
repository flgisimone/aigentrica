// One update cycle (ADR D5-D6, SEC-150-09): one launcher per computer checks the registry every 6 hours under
// update.lock, downloads a newer version into a staging folder, verifies it, proves it starts and only then renames it
// into versions/<x.y.z>. Every other launcher finds it in update.json. Nothing here switches the running server: the
// bridge does, at a quiet moment.
import { spawn } from "node:child_process";
import { readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { CHECK_EVERY_MS, LAUNCHER_CONTRACT, LAUNCHER_ENV, PACKAGE, PREPARE_TIMEOUT_MS } from "./contract.ts";
import { clearStarts, copyLauncherCode, launcherPaths, logLine, packageDir, privateDir, prune, readState, serverScript, slowStart, takeLock, treeProblem, updateState, versionDir, type LauncherPaths, type UpdateState } from "./files.ts";
import { auditArgs, installArgs, prepareNpm, registry, type RunNpm } from "./npm.ts";
import { chooseCandidate, compareVersions, deprecated, type Candidate } from "./versions.ts";
import { verifyStaging } from "./verify.ts";

/** The names in a node_modules folder, scoped ones as scope/name (SEC-150-09: only the package may be there). */
export function modulesOf(dir: string): string[] | undefined {
  try {
    return readdirSync(dir).flatMap((name) => (name.startsWith("@") ? readdirSync(join(dir, name)).map((inner) => `${name}/${inner}`) : [name]));
  } catch {
    return undefined;
  }
}

export interface CycleOptions {
  home: string;
  /** autoUpdate of config.json and --no-auto-update: off, only the check for the notice. */
  autoUpdate: boolean;
  waitHours: number;
  /** «Update now»: checks even within the 6 hours and skips the wait, never the verification. */
  force?: boolean;
  /** `aigentrica-mcp update`: the user asked, so it installs with the automatic update off too (CR-150-02). */
  byHand?: boolean;
  /** Undefined when there is no npm next to Node. */
  runNpm: RunNpm | undefined;
  /** Why the npm next to Node cannot verify a download (cycleNpm, SEC-150-13): nothing is downloaded, only the notice. */
  npmProblem?: string | undefined;
  fetchPackument?: (url: string) => Promise<unknown>;
  probe?: (script: string) => Promise<StartProof>;
  now?: () => number;
  uid?: number | undefined;
  env?: NodeJS.ProcessEnv;
  /** Only the tests pass another one, as for the test root of trust of SEC-150-10: never configuration nor environment. */
  verify?: typeof verifyStaging;
}

export interface CycleResult {
  /** The version installed by this cycle. */
  installed?: string;
  message: string;
}

const MAX_PACKUMENT = 8 * 1024 * 1024;

/** The whole packument (time and deprecated are only there), at most 8 MB, or undefined for any problem. */
export async function fetchPackument(url: string): Promise<unknown> {
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok || !response.body) return undefined;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > MAX_PACKUMENT) return undefined;
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return undefined;
  }
}

/** true: it starts; false: it exits or answers wrong; «slow»: no answer within the start time. */
export type StartProof = boolean | "slow";

/**
 * ADR D2.1 for a downloaded version: the server starts with neither panel nor registry check, answers initialize and
 * tools/list within the start time, then is closed.
 */
export function probeServer(script: string, timeoutMs = PREPARE_TIMEOUT_MS): Promise<StartProof> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, "--no-panel", "--no-update-check", "--no-history"], {
      cwd: tmpdir(),
      stdio: ["pipe", "pipe", "ignore"],
      env: { ...process.env, [LAUNCHER_ENV]: String(LAUNCHER_CONTRACT) },
      windowsHide: true,
    });
    const done = (ok: StartProof) => {
      clearTimeout(timer);
      child.kill();
      resolve(ok);
    };
    const timer = setTimeout(() => done("slow"), timeoutMs);
    const send = (message: object) => child.stdin.write(`${JSON.stringify(message)}\n`);
    child.stdin.on("error", () => {});
    child.on("error", () => done(false));
    child.on("exit", () => done(false));
    createInterface({ input: child.stdout }).on("line", (line) => {
      let message: { id?: unknown; result?: { tools?: unknown } };
      try {
        message = JSON.parse(line) as typeof message;
      } catch {
        return;
      }
      if (message.id === 1 && message.result) {
        send({ jsonrpc: "2.0", method: "notifications/initialized" });
        send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
      } else if (message.id === 2) done(Array.isArray(message.result?.tools));
    });
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "aigentrica-launcher", version: String(LAUNCHER_CONTRACT) } } });
  });
}

/** The launcher contract a package declares: the one it ships and the lowest it needs (package.json, ADR D7). */
export function launcherContract(packageJson: string): { contract: number; requires: number } {
  const launcher = (JSON.parse(readFileSync(packageJson, "utf8")) as { aigentrica?: { launcher?: { contract?: unknown; requires?: unknown } } }).aigentrica?.launcher;
  const int = (value: unknown) => (Number.isInteger(value) && (value as number) >= 1 ? (value as number) : 1);
  return { contract: int(launcher?.contract), requires: int(launcher?.requires) };
}

const TURNED_OFF = "turned off (autoUpdate false or --no-auto-update)";

/** Why the launcher must not download, or undefined (SEC-150-08 and the user's choices). */
function inactiveReason(options: CycleOptions): string | undefined {
  if (options.uid === 0) return "running as root: the automatic update never downloads as root";
  if (!options.runNpm) return "npm not found next to Node";
  if (options.npmProblem) return options.npmProblem;
  return options.autoUpdate ? undefined : TURNED_OFF;
}

export async function updateCycle(options: CycleOptions): Promise<CycleResult> {
  const paths = launcherPaths(options.home);
  const now = options.now ?? Date.now;
  if (!privateDir(paths.root) || !privateDir(paths.versions) || !privateDir(paths.npm)) return { message: "~/.aigentrica is not a private folder of this user" };
  const release = takeLock(paths.lock);
  if (!release) return { message: "another launcher is checking" };
  try {
    const state = readState(paths);
    const last = state.lastCheck ? Date.parse(state.lastCheck) : 0;
    if (!options.force && now() - last < CHECK_EVERY_MS) return { message: "checked less than 6 hours ago" };
    state.lastCheck = new Date(now()).toISOString();
    const packument = await (options.fetchPackument ?? fetchPackument)(`${registry(options.env)}${PACKAGE.replace("/", "%2f")}`);
    if (packument === undefined) return finish(paths, state, "registry not reachable");
    state.lastCheckOk = state.lastCheck;
    const choice = chooseCandidate({ packument, current: state.current, installed: Object.keys(state.installed), invalid: Object.keys(state.invalid), now: now(), waitHours: options.waitHours, force: options.force ?? false });
    if (choice.latest) state.latestSeen = choice.latest;
    if (state.current && deprecated(packument, state.current)) state.lastError = { at: state.lastCheck, message: `${state.current} is deprecated on the registry` };
    const inactive = inactiveReason(options);
    if (inactive) state.inactive = inactive;
    else delete state.inactive;
    if (inactive && !(options.byHand && inactive === TURNED_OFF)) return finish(paths, state, inactive, false);
    if ("none" in choice) return finish(paths, state, choice.none, false);
    return await install(paths, state, choice.candidate, options, now).catch((error: unknown) => {
      // CR-150-03: a folder the system refuses to move or remove (an antivirus on Windows). Saved as any other failure, so
      // it is tried again after 6 hours, not at the next minute; the code only, the message holds paths.
      drop(stagingDir(paths, choice.candidate.version));
      return finish(paths, state, `${choice.candidate.version}: not installed, ${(error as NodeJS.ErrnoException).code ?? "unexpected error"}`);
    });
  } finally {
    release();
  }
}

function finish(paths: LauncherPaths, state: UpdateState, message: string, error = true): CycleResult {
  if (error && state.lastCheck) state.lastError = { at: state.lastCheck, message };
  save(paths, state);
  logLine(paths, "check", { message });
  return { message };
}

/** The cycle's fields over the file as it is now: current, previous and the bridges' marks stay theirs. */
function save(paths: LauncherPaths, cycle: UpdateState, removed: readonly string[] = []): void {
  updateState(paths, (state) => {
    for (const key of ["lastCheck", "lastCheckOk", "latestSeen", "lastUpdate", "lastError", "inactive"] as const) {
      if (cycle[key] === undefined) delete state[key];
      else (state as unknown as Record<string, unknown>)[key] = cycle[key];
    }
    Object.assign(state.invalid, cycle.invalid);
    Object.assign(state.installed, cycle.installed);
    for (const version of removed) delete state.installed[version];
  });
}

const stagingDir = (paths: LauncherPaths, version: string) => join(paths.versions, `.staging-${version}-${process.pid}`);

/** Removes the staging folder; one still held open is left to `prune`. */
function drop(staging: string): void {
  try {
    rmSync(staging, { recursive: true, force: true });
  } catch {
    // see above
  }
}

async function install(paths: LauncherPaths, state: UpdateState, candidate: Candidate, options: CycleOptions, now: () => number): Promise<CycleResult> {
  const { version } = candidate;
  const staging = stagingDir(paths, version);
  const fail = (reason: string, retry: boolean) => {
    drop(staging);
    if (!retry) state.invalid[version] = reason;
    logLine(paths, retry ? "retry later" : "refused", { version, reason });
    return finish(paths, state, `${version}: ${reason}`);
  };
  rmSync(staging, { recursive: true, force: true });
  if (!privateDir(staging)) return fail("staging folder not private", true);
  prepareNpm(paths);
  const runNpm = options.runNpm!;
  const installed = await runNpm(installArgs(staging, version));
  if (installed.code !== 0) return fail(`npm install exited with ${installed.code}`, true);
  const audit = await runNpm(auditArgs(staging));
  const read = (path: string) => {
    try {
      return readFileSync(path, "utf8");
    } catch {
      return undefined;
    }
  };
  const verdict = (options.verify ?? verifyStaging)({
    version,
    integrity: candidate.integrity,
    publishedAt: candidate.publishedAt,
    auditExitCode: audit.code,
    auditStdout: audit.stdout,
    lockfile: read(join(staging, "node_modules", ".package-lock.json")) ?? "",
    modules: modulesOf(join(staging, "node_modules")),
    now: now(),
    waitHours: options.waitHours,
    force: options.force ?? false,
  });
  if (!verdict.ok) return fail(verdict.reason, verdict.retry);
  const tree = treeProblem(staging);
  if (tree) return fail(`unsafe tree: ${tree}`, false);
  const proof = await (options.probe ?? probeServer)(serverScript(staging));
  if (proof === "slow") {
    // SEC-150-14: tried again at the next cycles, invalid only after MAX_SLOW_STARTS.
    const refused = updateState(paths, (s) => slowStart(s, version, "does not start")).invalid[version] !== undefined;
    return fail(refused ? "does not start" : "no answer within the start time", !refused);
  }
  if (!proof) return fail("does not start", false);
  const { contract, requires } = launcherContract(join(packageDir(staging), "package.json"));
  const dir = versionDir(paths, version);
  rmSync(dir, { recursive: true, force: true });
  renameSync(staging, dir);
  const at = new Date(now()).toISOString();
  state.installed[version] = { integrity: candidate.integrity, commit: verdict.commit, logIndex: verdict.logIndex, installedAt: at, requires };
  state.lastUpdate = { version, at };
  delete state.lastError;
  // ADR D7: a newer launcher waits for the next session in launcher/app.next; the running one is never changed.
  if (contract > LAUNCHER_CONTRACT && privateDir(paths.launcher)) copyLauncherCode(join(packageDir(dir), "dist", "mcp", "src", "launcher"), join(paths.launcher, "app.next"));
  // PRIV-150-06: the tarballs go, the TUF metadata stays so Sigstore is asked rarely.
  rmSync(join(paths.cache, "_cacache"), { recursive: true, force: true });
  const removed = prune(paths, state, [version]);
  logLine(paths, "installed", { version, commit: verdict.commit, logIndex: verdict.logIndex });
  save(paths, state, removed);
  updateState(paths, (s) => clearStarts(s, version));
  return { installed: version, message: `${version} installed` };
}

/**
 * The version to run: the newest installed one this launcher can run, never marked invalid. `lastResort`: marked ones
 * too. Every installed version passed the verification, so its mark only says that it did not start (SEC-150-14).
 */
export function pickVersion(state: UpdateState, contract = LAUNCHER_CONTRACT, lastResort = false): string | undefined {
  return Object.entries(state.installed)
    .filter(([version, info]) => info.requires <= contract && (lastResort || !state.invalid[version]))
    .map(([version]) => version)
    .sort(compareVersions)
    .at(-1);
}

/** The verified version below `version` to go back to (ADR D3): only folders already in versions/, never a download. */
export function previousVersion(state: UpdateState, version: string, contract = LAUNCHER_CONTRACT): string | undefined {
  return pickVersion({ ...state, installed: Object.fromEntries(Object.entries(state.installed).filter(([v]) => compareVersions(v, version) < 0)) }, contract);
}
