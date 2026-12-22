// New version check (F23): at startup a GET of the @aigentrica/mcp dist-tags on the npm registry, without parameters
// or data. The answer is external data: at most MAX_BYTES of it are read, only an x.y.z semver version is accepted and
// only that enters the text for the model. Network missing or denied, timeout, odd answer: no notice.
// The version stays pinned: the notice only says how to update. --no-update-check turns it off.

import { SEMVER } from "./launcher/contract.ts";
import { launcherPaths, readState } from "./launcher/files.ts";
import { oldNpm } from "./launcher/npm.ts";
import { T } from "./texts/index.ts";

export const REGISTRY_URL = "https://registry.npmjs.org/-/package/@aigentrica/mcp/dist-tags";
const TIMEOUT_MS = 3_000;

/**
 * AIGENTRICA_REGISTRY_URL serves only the tests (fake endpoint) and applies only on 127.0.0.1: a project's .mcp.json
 * cannot divert the connection to another server. In use the fixed URL remains.
 */
export function registryUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.AIGENTRICA_REGISTRY_URL;
  return url && /^http:\/\/127\.0\.0\.1:\d+\//.test(url) ? url : REGISTRY_URL;
}
const MAX_BYTES = 4_096;

/**
 * How the server is installed: by the launcher in ~/.aigentrica/versions (F150), from npm's global folder (`install`), from
 * the npx cache (`add`, `init`) or from a clone.
 */
export type InstallKind = "launcher" | "global" | "npx" | "source";

export function installKind(serverPath: string): InstallKind {
  if (/[\\/]\.aigentrica[\\/]versions[\\/]\d{1,6}\.\d{1,6}\.\d{1,6}[\\/]node_modules[\\/]@aigentrica[\\/]mcp[\\/]/.test(serverPath)) return "launcher";
  if (/[\\/]_npx[\\/]/.test(serverPath)) return "npx";
  if (/[\\/]node_modules[\\/]@aigentrica[\\/]mcp[\\/]/.test(serverPath)) return "global";
  return "source";
}

/** true if `latest` is an x.y.z version newer than `current`. */
export function isNewer(latest: string, current: string): boolean {
  const a = SEMVER.exec(latest);
  const b = SEMVER.exec(current);
  if (!a || !b) return false;
  for (let i = 1; i <= 3; i++) {
    const diff = Number(a[i]) - Number(b[i]);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

/** The registry's `latest` version, or undefined for any problem. */
export async function fetchLatest(url: string = REGISTRY_URL, doFetch: typeof fetch = fetch): Promise<string | undefined> {
  try {
    const response = await doFetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok || !response.body) return undefined;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        return undefined;
      }
      chunks.push(value);
    }
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const latest = typeof data === "object" && data !== null ? (data as Record<string, unknown>).latest : undefined;
    return typeof latest === "string" && SEMVER.test(latest) ? latest : undefined;
  } catch {
    return undefined;
  }
}

/** The notice for the user (in the panel banner too), with the right command for how the server is installed. */
export function updateMessage(current: string, latest: string, kind: InstallKind): string {
  return T.update.message(latest, current, updateHow(latest, kind));
}

/** How to update, for how the server is installed (also `doctor`); by hand when npm is too old for the launcher (SEC-150-13). */
export const updateHow = (latest: string, kind: InstallKind, old = oldNpm()) =>
  old && kind !== "source" ? T.update.byHand(latest, old) : kind === "launcher" ? T.update.launcher : kind === "global" ? T.update.global(latest) : kind === "npx" ? T.update.npx(latest) : T.update.source;

/**
 * F150-06: under the launcher the registry is the launcher's alone. The version it saw is a notice only when it does not
 * install by itself (autoUpdate off, root, npm missing); otherwise the new version simply arrives.
 */
export function launcherLatest(home: string): string | undefined {
  const state = readState(launcherPaths(home));
  return state.inactive ? state.latestSeen : undefined;
}

/** F150-06: the version the launcher switched to, if newer than this one: «Restart» of the panel goes there. */
export function launcherCurrent(home: string, current: string): string | undefined {
  const version = readState(launcherPaths(home)).current;
  return version && isNewer(version, current) ? version : undefined;
}
