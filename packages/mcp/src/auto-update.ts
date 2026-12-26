// F150-09: the automatic update as the panel shows it (System › «Automatic update», the signal in the sidebar), in place
// of F118's «Update to vX.Y.Z». Read only from update.json, which only launchers write (ADR D4), and from config.json;
// the one write is autoUpdate in config.json, which the launcher reads again at every cycle. Nothing here asks the
// registry: under the launcher the registry is the launcher's alone (F150-06).
import { canUseConfig, configPath, DEFAULTS, readConfig, updateConfig, type Config } from "./config.ts";
import { OLD_NPM } from "./launcher/contract.ts";
import { launcherPaths, readState } from "./launcher/files.ts";
import { oldNpm } from "./launcher/npm.ts";
import { VERSION } from "./prompt.ts";
import { nodeWarning } from "./safe-node.ts";
import { T } from "./texts/index.ts";
import { isNewer, type InstallKind } from "./update.ts";

/** Why the launcher does not download, from update.json's `inactive` (written in English by the launcher, never shown as it is). */
export type Inactive = "off" | "root" | "npm" | "old-npm" | "other";

export interface AutoUpdateView {
  kind: InstallKind;
  /** The panel's own version. */
  version: string;
  /** A newer version known to this panel, for an installation without the launcher (F23's check). */
  latest: string | null;
  /**
   * Without the launcher: the command that installs it (the user's choice for F150-09: no write in the client's
   * configuration). With an npm too old for the automatic update, the command that updates by hand (SEC-150-13).
   */
  install: string | null;
  /** Without the launcher: this Node's npm, too old for the automatic update. */
  oldNpm: string | null;
  /** Something the user should look at: a newer version refused, the version in use deprecated, an update that cannot run. */
  problem: boolean;
  /** SEC-161-23: this panel's Node, when it has known vulnerabilities; `own`: the copy the installer placed. */
  node: { version: string; minimum: string; own: boolean } | null;
  launcher: LauncherView | null;
}

export interface LauncherView {
  /** autoUpdate of config.json (false also when updateCheck is false, as for the launcher). */
  autoUpdate: boolean;
  updateCheck: boolean;
  /** config.json is invalid or not writable here: the switch is not offered, so a hand-written file is never overwritten. */
  configLocked: boolean;
  waitHours: number;
  current: string | null;
  previous: string | null;
  lastCheck: string | null;
  lastCheckOk: string | null;
  latestSeen: string | null;
  lastUpdate: { version: string; at: string } | null;
  /** The launcher's message, in English: the page shows it as a technical detail under its own sentence. */
  lastError: { at: string; message: string } | null;
  inactive: Inactive | null;
  deprecated: boolean;
  /** Versions newer than the one in use that were refused or did not start, so the previous one stayed (ADR D3). */
  refused: { version: string; reason: string }[];
}

export function inactiveCode(text: string | undefined): Inactive | null {
  if (!text) return null;
  if (text.startsWith("turned off")) return "off";
  if (text.startsWith("running as root")) return "root";
  if (text.startsWith("npm not found")) return "npm";
  if (OLD_NPM.test(text)) return "old-npm";
  return "other";
}

function config(home: string): { config: Config; locked: boolean } {
  const path = configPath(home);
  if (!canUseConfig(path)) return { config: DEFAULTS, locked: true };
  const read = readConfig(path);
  if ("config" in read) return { config: read.config, locked: false };
  return { config: DEFAULTS, locked: "invalid" in read };
}

/** The command that moves an installation without the launcher to the one that updates itself (also `doctor`). */
export const installCommand = (latest?: string) => `npx -y @aigentrica/mcp@${latest ?? "latest"} install`;

export function autoUpdateView(home: string, kind: InstallKind, latest: string | undefined, old = oldNpm(), node = nodeWarning(home)): AutoUpdateView {
  const base = { kind, version: VERSION, latest: latest ?? null, node };
  if (kind !== "launcher") return { ...base, install: kind === "source" ? null : installCommand(latest), oldNpm: kind === "source" ? null : (old ?? null), problem: false, launcher: null };
  const state = readState(launcherPaths(home));
  const { config: saved, locked } = config(home);
  const current = state.current ?? VERSION;
  const refused = Object.entries(state.invalid)
    .filter(([version]) => isNewer(version, current))
    .sort(([a], [b]) => (isNewer(a, b) ? -1 : 1))
    .map(([version, reason]) => ({ version, reason }));
  const inactive = inactiveCode(state.inactive);
  const autoUpdate = saved.updateCheck && saved.autoUpdate;
  // The launcher writes «<version> is deprecated on the registry» for the version in use (SEC-150-07).
  const deprecated = state.lastError?.message === `${current} is deprecated on the registry`;
  const launcher: LauncherView = {
    autoUpdate,
    updateCheck: saved.updateCheck,
    configLocked: locked,
    waitHours: saved.updateWaitHours,
    current: state.current ?? null,
    previous: state.previous ?? null,
    lastCheck: state.lastCheck ?? null,
    lastCheckOk: state.lastCheckOk ?? null,
    latestSeen: state.latestSeen ?? null,
    lastUpdate: state.lastUpdate ?? null,
    lastError: state.lastError ?? null,
    inactive,
    deprecated,
    refused,
  };
  // An unreachable registry is not a problem to signal: a computer offline would show it all the time.
  const problem = refused.length > 0 || deprecated || (autoUpdate && (inactive === "root" || inactive === "npm" || inactive === "old-npm"));
  return { ...base, install: inactive === "old-npm" ? installCommand(state.latestSeen) : null, oldNpm: null, problem, launcher };
}

/** POST /api/update/auto: autoUpdate in config.json, the other keys as they are. Never over an invalid file (SEC-CFG-02). */
export function setAutoUpdate(home: string, on: unknown): { status: number; result?: { autoUpdate: boolean }; text?: string } {
  if (typeof on !== "boolean") return { status: 400, text: T.panel.badRequest };
  const written = updateConfig(configPath(home), (saved) => ({ ...DEFAULTS, ...saved, autoUpdate: on }));
  if ("refused" in written) return { status: 409, text: written.refused === "busy" ? T.settings.busy : T.panel.configLocked };
  return { status: 200, result: { autoUpdate: on } };
}
