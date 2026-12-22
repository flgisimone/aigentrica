// The release of @aigentrica/mcp with its dependencies inside the tarball (F150-07, ADR D5, SEC-150-09), pure parts of
// scripts/release-pack.ts. npm 12 neither reads nor publishes npm-shrinkwrap.json, so the production dependencies travel
// bundled, under the tarball's own sha512 that the provenance attests. `lockOf` writes the package-lock.json of the
// release folder from the repository's lock, offline: the production dependencies, transitive ones included, each with
// version, sha512 integrity and the registry's tarball, as the workspace lock resolved and tested them. Development
// dependencies and the other workspaces stay out. Any doubt stops the release: a link, a missing dependency, a package
// outside the registry, a bundle that is not exactly the lock.
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

const REGISTRY = "https://registry.npmjs.org/";
/** The fields of a lock entry npm ci needs; dev, funding and the rest stay out. */
const KEPT = ["version", "resolved", "integrity", "license", "dependencies", "optionalDependencies", "peerDependencies", "peerDependenciesMeta", "bin", "engines", "os", "cpu", "hasInstallScript"] as const;

/** On Windows the system's bsdtar by path: Git Bash's GNU tar, first in its PATH, reads «D:» as a remote host. */
export const TAR = process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";

export interface PackInfo {
  name?: string;
  filename: string;
  size: number;
  files: { path: string }[];
}

/** The entry of `name` in `npm pack --json`: an array up to npm 11 (the one official Node 26 releases carry), an object by name from npm 12. */
export function packInfo(stdout: string, name: string): PackInfo | undefined {
  const report = JSON.parse(stdout) as PackInfo[] | Record<string, PackInfo>;
  return Array.isArray(report) ? report.find((entry) => entry.name === name) : report[name];
}

type Entry = Record<string, unknown>;
export interface Lock {
  lockfileVersion?: unknown;
  packages?: Record<string, Entry>;
}

const names = (value: unknown) => (typeof value === "object" && value !== null ? Object.keys(value) : []);

/** Where npm finds `name` required from the package at `from`: its own node_modules, then each one above it. */
export function resolveIn(packages: Record<string, Entry>, from: string, name: string): string | undefined {
  for (let dir = from; ; ) {
    const path = dir ? `${dir}/node_modules/${name}` : `node_modules/${name}`;
    if (packages[path]) return path;
    if (!dir) return undefined;
    const up = dir.lastIndexOf("/node_modules/");
    dir = up === -1 ? "" : dir.slice(0, up);
  }
}

/** The package-lock.json, for the release folder, of the workspace at `workspace` (e.g. packages/mcp) of a lockfile v3. */
export function lockOf(lock: Lock, workspace: string): Record<string, unknown> {
  const packages = lock.packages;
  if (lock.lockfileVersion !== 3 || !packages) throw new Error("package-lock.json is not a lockfile v3");
  const root = packages[workspace];
  if (!root || typeof root.name !== "string" || typeof root.version !== "string") throw new Error(`${workspace} is not in package-lock.json`);
  const out: Record<string, Entry> = { "": Object.fromEntries(["name", "version", "license", "dependencies", "bin", "engines"].filter((key) => root[key] !== undefined).map((key) => [key, root[key]])) };
  const placed = new Map<string, string>();
  const queue: { from: string; name: string; optional: boolean }[] = [];
  const edges = (from: string, entry: Entry) => {
    const meta = (entry.peerDependenciesMeta ?? {}) as Record<string, { optional?: boolean }>;
    for (const name of names(entry.dependencies)) queue.push({ from, name, optional: false });
    for (const name of names(entry.optionalDependencies)) queue.push({ from, name, optional: true });
    for (const name of names(entry.peerDependencies)) queue.push({ from, name, optional: meta[name]?.optional === true });
  };
  edges(workspace, root);
  while (queue.length > 0) {
    const { from, name, optional } = queue.shift()!;
    const path = resolveIn(packages, from, name);
    if (!path) {
      if (optional) continue;
      throw new Error(`${name}, needed by ${from}, is not in package-lock.json: run npm install`);
    }
    if (placed.has(path)) continue;
    const entry = packages[path]!;
    const shown = path.startsWith(`${workspace}/`) ? path.slice(workspace.length + 1) : path;
    if (entry.link === true) throw new Error(`${name} is a link (${path}): the package cannot depend on a workspace`);
    if (typeof entry.integrity !== "string" || !entry.integrity.startsWith("sha512-")) throw new Error(`${name} without sha512 integrity`);
    if (typeof entry.resolved !== "string" || !entry.resolved.startsWith(REGISTRY)) throw new Error(`${name} resolved outside ${REGISTRY}`);
    if (out[shown]) throw new Error(`${shown} twice in the tree: the workspace and the root resolve it differently`);
    placed.set(path, shown);
    const copy: Entry = Object.fromEntries(KEPT.filter((key) => entry[key] !== undefined).map((key) => [key, entry[key]]));
    if (entry.optional === true || entry.devOptional === true) copy.optional = true;
    out[shown] = copy;
    edges(path, entry);
  }
  const sorted = Object.fromEntries(Object.keys(out).sort().map((key) => [key, out[key]]));
  return { name: root.name, version: root.version, lockfileVersion: 3, requires: true, packages: sorted };
}

interface Manifest {
  version?: unknown;
  dependencies?: unknown;
  [key: string]: unknown;
}

/** The lock was written from the same version and dependencies as the package.json: never a release with an older lock. */
export function lockProblem(lock: Record<string, unknown>, manifest: Manifest): string | undefined {
  const root = (lock.packages as Record<string, Entry>)[""]!;
  if (root.version !== manifest.version || !isDeepStrictEqual(root.dependencies ?? {}, manifest.dependencies ?? {})) return "package-lock.json is not up to date with packages/mcp/package.json: run npm install";
  return undefined;
}

/** The package.json of the release copy: every dependency bundled, no scripts nor development dependencies. */
export function releaseManifest(manifest: Manifest): Manifest {
  const { scripts: _scripts, devDependencies: _dev, bundleDependencies: _b, bundledDependencies: _bd, ...rest } = manifest;
  return { ...rest, bundleDependencies: true };
}

/** What the release folder must show before publishing (SEC-150-09); empty when the bundle is exactly the lock. */
export interface BundleFacts {
  /** The lock written by lockOf. */
  lock: Record<string, unknown>;
  /** node_modules/.package-lock.json that npm ci left. */
  installed: Record<string, unknown>;
  /** The paths of the tarball's files, from `npm pack --json` (its `bundled` names only the top-level packages). */
  files: string[];
  /** Symbolic links under node_modules, outside the .bin folders (which npm pack leaves out). */
  links: string[];
  /** Tarball size in bytes. */
  size: number;
}

export const MAX_TARBALL = 10 * 1024 * 1024;
/** A package folder: node_modules/name or node_modules/@scope/name, nested any number of times. */
const PACKAGE_DIR = /^node_modules\/(?:@[^/]+\/)?[^/@][^/]*(?:\/node_modules\/(?:@[^/]+\/)?[^/@][^/]*)*$/;

export function bundleProblems(facts: BundleFacts): string[] {
  const problems: string[] = [];
  const wanted = Object.entries((facts.lock.packages ?? {}) as Record<string, Entry>).filter(([path]) => path !== "");
  const installed = (facts.installed.packages ?? {}) as Record<string, Entry>;
  for (const [path, entry] of wanted) {
    const got = installed[path];
    if (!got) problems.push(`${path} not installed`);
    else if (got.version !== entry.version || got.integrity !== entry.integrity) problems.push(`${path} installed as ${String(got.version)}, not ${String(entry.version)}`);
  }
  for (const path of Object.keys(installed)) if (path !== "" && !wanted.some(([p]) => p === path)) problems.push(`${path} installed but not in the lock`);
  const paths = new Set(wanted.map(([path]) => path));
  const bundled = new Set(facts.files.filter((file) => file.endsWith("/package.json")).map((file) => file.slice(0, -"/package.json".length)).filter((dir) => PACKAGE_DIR.test(dir)));
  for (const path of paths) if (!bundled.has(path)) problems.push(`${path} not bundled`);
  for (const path of bundled) if (!paths.has(path)) problems.push(`${path} bundled but not in the lock`);
  for (const link of facts.links) problems.push(`${link} is a link`);
  if (facts.size > MAX_TARBALL) problems.push(`tarball of ${facts.size} bytes, over ${MAX_TARBALL}`);
  return problems;
}
