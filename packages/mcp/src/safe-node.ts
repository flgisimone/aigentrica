// F161: which Node versions have no known vulnerability and where AIgentrica's own copy is. Apart from launcher-install.ts
// because the panel and the server read it at every start, without loading what installs.
import { realpathSync } from "node:fs";
import { posix, win32 } from "node:path";
import { compareVersions } from "./launcher/versions.ts";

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

/** The version a Node must reach to be safe: the minimum of its line or, for a line without one (23, 25), of the next. */
export function safeMinimum(version: string): string {
  const major = Number(version.split(".")[0]);
  const lines = Object.keys(SAFE_NODE).map(Number);
  return SAFE_NODE[lines.find((line) => line >= major) ?? lines.at(-1)!]!;
}

/** F161: the copy of Node only AIgentrica uses, placed by the installer when the computer has no suitable one. */
export const privateNode = (platform: NodeJS.Platform, home: string): string =>
  platform === "win32" ? win32.join(home, ".aigentrica", "node", "node.exe") : posix.join(home, ".aigentrica", "node", "bin", "node");

/** Whether a Node, this process's by default, is that copy. */
export function isPrivateNode(home: string, path = process.execPath): boolean {
  try {
    return realpathSync(path) === realpathSync(privateNode(process.platform, home));
  } catch {
    return false;
  }
}

/** SEC-161-23: what to say of a Node with known vulnerabilities; null for a safe one. */
export const nodeWarning = (home: string, version = process.versions.node, path = process.execPath): { version: string; minimum: string; own: boolean } | null =>
  safeNode(version) ? null : { version, minimum: safeMinimum(version), own: isPrivateNode(home, path) };
