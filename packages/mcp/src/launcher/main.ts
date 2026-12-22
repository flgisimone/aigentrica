// The launcher's entry (ADR D1, D6, D9, D10), loaded by the fixed ~/.aigentrica/launcher/start.mjs. Without a command it
// is the MCP server for the client: it bridges to the version in use, runs the update cycle every 6 hours and rereads
// update.json every minute for a version another session installed. With a command (`check --hook`, `doctor`, …) it
// runs the version in use with those arguments and returns its exit code; `update` is «Update now» from the terminal.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Bridge, processSpawner, type Message } from "./bridge.ts";
import { CHECK_EVERY_MS, LAUNCHER_CONTRACT, LAUNCHER_ENV, MAX_WAIT_HOURS, NO_AUTO_UPDATE, NO_UPDATE_CHECK, REREAD_MS, WAIT_HOURS } from "./contract.ts";
import { clearStarts, launcherPaths, logLine, markInUse, readState, serverScript, slowStart, unmarkInUse, updateState, versionDir, versionProblem, type LauncherPaths, type UpdateState } from "./files.ts";
import { cycleNpm } from "./npm.ts";
import { pickVersion, previousVersion, updateCycle, type CycleOptions } from "./updater.ts";
import { compareVersions } from "./versions.ts";

export interface Settings {
  autoUpdate: boolean;
  updateCheck: boolean;
  waitHours: number;
}

/**
 * The three keys of config.json the launcher needs, read on their own because config.ts is not copied with the launcher.
 * A missing or unreadable file, or a key of the wrong type, counts as the default, as for the server.
 */
export function readSettings(file: string, args: readonly string[]): Settings {
  let saved: Record<string, unknown> = {};
  try {
    const data: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (typeof data === "object" && data !== null && !Array.isArray(data)) saved = data as Record<string, unknown>;
  } catch {
    // defaults
  }
  const updateCheck = saved.updateCheck !== false && !args.includes(NO_UPDATE_CHECK);
  const autoUpdate = updateCheck && saved.autoUpdate !== false && !args.includes(NO_AUTO_UPDATE);
  const wait = saved.updateWaitHours;
  // F150-05: the wait only goes up from 24 hours.
  const waitHours = Number.isInteger(wait) ? Math.min(Math.max(wait as number, WAIT_HOURS), MAX_WAIT_HOURS) : WAIT_HOURS;
  return { autoUpdate, updateCheck, waitHours };
}

/** The newest verified version whose folder still passes the checks (SEC-150-04, SEC-150-12). */
export function usableVersion(paths: LauncherPaths, state: UpdateState, below?: string, reported = new Set<string>(), lastResort = false): string | undefined {
  const usable = { ...state, installed: { ...state.installed } };
  for (;;) {
    const version = below ? previousVersion(usable, below) : pickVersion(usable, LAUNCHER_CONTRACT, lastResort);
    if (!version) return undefined;
    const problem = versionProblem(paths, version, usable.installed[version]?.integrity);
    if (!problem) return version;
    // Said once per session, not at every reread.
    if (!reported.has(version)) {
      reported.add(version);
      logLine(paths, "version not usable", { version, problem });
      updateState(paths, (s) => (s.lastError = { at: new Date().toISOString(), message: `${version}: ${problem}` }));
    }
    delete usable.installed[version];
  }
}

/**
 * The version a session starts with: a usable one or, when every installed version is marked as not starting, the newest
 * of them again. Better a new try than no server until the next release (SEC-150-14).
 */
export const startVersion = (paths: LauncherPaths, state = readState(paths)) => usableVersion(paths, state) ?? usableVersion(paths, state, undefined, undefined, true);

export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  const home = homedir();
  const paths = launcherPaths(home);
  // F150-09: read again at every cycle and tick, so the panel's switch counts from the next check without a new session.
  const settingsNow = () => readSettings(join(paths.root, "config.json"), argv);
  const settings = settingsNow();
  const npm = cycleNpm(paths, home);
  const cycle = (force: boolean, byHand = false) => {
    const now = settingsNow();
    return updateCycle({
      home,
      autoUpdate: now.autoUpdate,
      waitHours: now.waitHours,
      force,
      byHand,
      ...npm,
      uid: process.getuid?.(),
    } satisfies CycleOptions);
  };
  const command = argv[0] !== undefined && !argv[0].startsWith("-") ? argv[0] : undefined;

  if (command === "update") {
    // «Update now»: skips the 6 hours and the wait, never the verification (SEC-150-05); also with the automatic update off.
    const result = settings.updateCheck ? await cycle(true, true) : { message: "update check off (--no-update-check or updateCheck false)" };
    process.stdout.write(`${result.message}\n`);
    process.exit(result.installed || /up to date/.test(result.message) ? 0 : 1);
  }

  let version = startVersion(paths);
  if (!version && settings.updateCheck) {
    await cycle(true);
    version = startVersion(paths);
  }
  if (!version) {
    process.stderr.write(`aigentrica: no verified version installed in ~/.aigentrica/versions (${readState(paths).lastError?.message ?? "update check off"})\n`);
    process.exit(1);
  }

  const serverArgs = argv.filter((arg) => arg !== NO_AUTO_UPDATE);
  const script = (v: string) => serverScript(versionDir(paths, v));
  if (command) {
    const run = spawnSync(process.execPath, [script(version), ...serverArgs], { stdio: "inherit", env: { ...process.env, [LAUNCHER_ENV]: String(LAUNCHER_CONTRACT) } });
    process.exit(run.status ?? 1);
  }
  serve(paths, version, serverArgs, settingsNow, cycle);
}

function serve(paths: LauncherPaths, version: string, serverArgs: readonly string[], settingsNow: () => Settings, cycle: (force: boolean) => Promise<unknown>): void {
  const log = (event: string, data?: Record<string, string | number>) => logLine(paths, event, data);
  const now = () => new Date().toISOString();
  /** Failed in this session: offered again only in the next one, even if another session cleared its mark (CR-150-04). */
  const failedHere = new Set<string>();
  const bridge = new Bridge({
    spawn: processSpawner((v) => serverScript(versionDir(paths, v)), serverArgs),
    toClient: (message) => process.stdout.write(`${JSON.stringify(message)}\n`),
    failed: (v, reason, slow) => {
      failedHere.add(v);
      updateState(paths, (state) => {
        if (slow) slowStart(state, v, reason);
        else state.invalid[v] = reason;
        state.lastError = { at: now(), message: `${v}: ${reason}` };
      });
    },
    switched: (from, to) => {
      markInUse(paths, to);
      updateState(paths, (state) => {
        state.previous = from;
        state.current = to;
      });
    },
    // F150-10: update.json says the version that runs, so the panel and doctor do not show the fallen one as in use.
    restored: (from, to) => {
      markInUse(paths, to);
      updateState(paths, (state) => {
        state.current = to;
        if (state.previous === to) delete state.previous;
      });
      log("restored", { from, to });
    },
    previous: (v) => usableVersion(paths, readState(paths), v),
    gone: (reason) => {
      log("gone", { reason });
      process.stderr.write(`aigentrica: ${reason}\n`);
      process.exit(1);
    },
    log,
  });
  markInUse(paths, version);
  updateState(paths, (state) => {
    if (state.current !== version) {
      if (state.current) state.previous = state.current;
      state.current = version;
    }
  });
  bridge.start(version);
  log("session", { version });

  createInterface({ input: process.stdin }).on("line", (line) => {
    if (!line.trim()) return;
    try {
      const message: unknown = JSON.parse(line);
      if (typeof message === "object" && message !== null && !Array.isArray(message)) bridge.fromClient(message as Message);
    } catch {
      // not JSON-RPC: dropped, as the SDK's transport does
    }
  });
  process.stdin.on("end", () => {
    bridge.close();
    unmarkInUse(paths);
    setTimeout(() => process.exit(0), 200).unref();
  });

  const reported = new Set<string>();
  const tick = async () => {
    const settings = settingsNow();
    if (settings.updateCheck) {
      const last = readState(paths).lastCheck;
      if (!last || Date.now() - Date.parse(last) >= CHECK_EVERY_MS) await cycle(false).catch((error: unknown) => log("cycle error", { reason: (error as Error).message }));
    }
    const current = bridge.version;
    // Also with the automatic update off: then an installed version comes from «update», by hand (CR-150-02).
    const best = usableVersion(paths, readState(paths), undefined, reported);
    if (best && current && !failedHere.has(best) && compareVersions(best, current) > 0) bridge.offer(best);
  };
  void tick();
  // After a minute the version in use has answered and still runs: what slow or failed starts left is cleared.
  const settle = () => {
    const v = bridge.version;
    if (!v) return;
    const state = readState(paths);
    if (state.invalid[v] || state.slowStarts?.[v]) updateState(paths, (s) => clearStarts(s, v));
  };
  setInterval(() => {
    settle();
    void tick();
  }, REREAD_MS).unref();
}
