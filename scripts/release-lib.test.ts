import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bundleProblems, lockOf, lockProblem, MAX_TARBALL, packInfo, prunedFromPty, ptyManifest, ptyMode, ptyProblems, releaseManifest, resolveIn, type Lock, type PtyFiles } from "./release-lib.ts";

const repo = join(import.meta.dirname, "..");
const R = "https://registry.npmjs.org/";
const pkg = (name: string, version: string, more: Record<string, unknown> = {}) => ({ version, resolved: `${R}${name}/-/${name}-${version}.tgz`, integrity: `sha512-${name}${version}`, ...more });

const LOCK: Lock = {
  lockfileVersion: 3,
  packages: {
    "": { name: "monorepo", workspaces: ["packages/*"] },
    "packages/app": { name: "@x/app", version: "1.0.0", dependencies: { a: "1.0.0", b: "^2.0.0" }, optionalDependencies: { gone: "1" }, devDependencies: { typescript: "6" } },
    "packages/app/node_modules/b": pkg("b", "2.1.0", { dependencies: { c: "^1" } }),
    "node_modules/@x/app": { resolved: "packages/app", link: true },
    "node_modules/a": pkg("a", "1.0.0", { dependencies: { c: "^2" }, peerDependencies: { p: "1", q: "1" }, peerDependenciesMeta: { q: { optional: true } }, funding: "https://x" }),
    "node_modules/a/node_modules/c": pkg("c", "2.0.0"),
    "node_modules/b": pkg("b", "1.0.0"),
    "node_modules/c": pkg("c", "1.5.0", { optional: true }),
    "node_modules/p": pkg("p", "1.0.0"),
    "node_modules/typescript": pkg("typescript", "6.0.3", { dev: true }),
  },
};

test("packInfo (F150-10): npm pack --json as an array (npm 11) and as an object by name (npm 12)", () => {
  const info = { name: "@x/app", filename: "x-app-1.0.0.tgz", size: 1, files: [{ path: "package.json" }] };
  assert.deepEqual(packInfo(JSON.stringify([info]), "@x/app"), info);
  assert.deepEqual(packInfo(JSON.stringify({ "@x/app": info }), "@x/app"), info);
  assert.equal(packInfo(JSON.stringify([info]), "other"), undefined);
});

test("resolveIn: the package's own node_modules first, then each one above it", () => {
  assert.equal(resolveIn(LOCK.packages!, "node_modules/a", "c"), "node_modules/a/node_modules/c");
  assert.equal(resolveIn(LOCK.packages!, "packages/app/node_modules/b", "c"), "node_modules/c");
  assert.equal(resolveIn(LOCK.packages!, "packages/app", "b"), "packages/app/node_modules/b");
  assert.equal(resolveIn(LOCK.packages!, "packages/app", "nessuno"), undefined);
});

test("lockOf: the production tree of the workspace, with the workspace's own copies at the top and nothing for development", () => {
  const out = lockOf(LOCK, "packages/app") as { name: string; version: string; lockfileVersion: number; packages: Record<string, Record<string, unknown>> };
  assert.equal(out.name, "@x/app");
  assert.equal(out.lockfileVersion, 3);
  assert.deepEqual(Object.keys(out.packages), ["", "node_modules/a", "node_modules/a/node_modules/c", "node_modules/b", "node_modules/c", "node_modules/p"]);
  assert.deepEqual(out.packages[""], { name: "@x/app", version: "1.0.0", dependencies: { a: "1.0.0", b: "^2.0.0" } });
  assert.equal(out.packages["node_modules/b"]!.version, "2.1.0", "the workspace's copy, not the root's");
  assert.equal(out.packages["node_modules/a"]!.funding, undefined);
  assert.equal(out.packages["node_modules/c"]!.optional, true);
});

test("lockOf: a link, a package outside the registry, without sha512 or missing stops the pack", () => {
  const broken = (path: string, entry: Record<string, unknown>) => ({ lockfileVersion: 3, packages: { ...LOCK.packages, [path]: entry } });
  assert.throws(() => lockOf(broken("node_modules/p", { resolved: "packages/p", link: true }), "packages/app"), /p is a link/);
  assert.throws(() => lockOf(broken("node_modules/p", pkg("p", "1.0.0", { resolved: "https://evil.test/p.tgz" })), "packages/app"), /outside/);
  assert.throws(() => lockOf(broken("node_modules/p", pkg("p", "1.0.0", { integrity: "sha1-x" })), "packages/app"), /sha512/);
  const { "node_modules/p": _, ...withoutP } = LOCK.packages!;
  assert.throws(() => lockOf({ lockfileVersion: 3, packages: withoutP }, "packages/app"), /p, needed by node_modules\/a/);
  assert.throws(() => lockOf({ ...LOCK, lockfileVersion: 2 }, "packages/app"), /lockfile v3/);
  assert.throws(() => lockOf(LOCK, "packages/nessuno"), /not in package-lock/);
});

test("SEC-150-09: the repository's lock gives @aigentrica/mcp a lock of production packages, each with sha512 and the registry", () => {
  const lock = JSON.parse(readFileSync(join(repo, "package-lock.json"), "utf8")) as Lock;
  const manifest = JSON.parse(readFileSync(join(repo, "packages", "mcp", "package.json"), "utf8")) as { version: string; dependencies: Record<string, string>; files: string[]; scripts: { prepack: string }; bundleDependencies?: unknown };
  const out = lockOf(lock, "packages/mcp") as { packages: Record<string, { version?: string; integrity?: string; resolved?: string; dependencies?: unknown; dev?: boolean; os?: unknown; cpu?: unknown; hasInstallScript?: unknown }> };
  assert.equal(lockProblem(out, manifest), undefined, "npm install after a dependency change");
  const names = Object.keys(out.packages).filter(Boolean).map((path) => path.slice(path.lastIndexOf("node_modules/") + 13));
  for (const name of Object.keys(manifest.dependencies)) assert.ok(names.includes(name), name);
  for (const dev of ["typescript", "eslint", "@types/node", "vite"]) assert.ok(!names.includes(dev), dev);
  for (const [path, entry] of Object.entries(out.packages).filter(([path]) => path)) {
    assert.match(entry.integrity ?? "", /^sha512-/, path);
    assert.ok(entry.resolved?.startsWith(R), path);
    assert.equal(entry.dev, undefined, path);
    // The bundle is built on Linux and runs everywhere, installed with --ignore-scripts: a package bound to a platform
    // or needing an install script would need a decision first (ADR D5, F150-07). F153-04 decided node-pty: its compiled
    // files for every system are in its own tarball; release-pack takes out its install scripts (F153-06).
    if (path.endsWith("node_modules/node-pty")) assert.equal(entry.os ?? entry.cpu, undefined, path);
    else assert.equal(entry.os ?? entry.cpu ?? entry.hasInstallScript, undefined, path);
  }
  // npm 12 neither reads nor publishes npm-shrinkwrap.json; the bundle is made only in the release copy, never in the
  // workspace, where the dependencies are hoisted to the root.
  assert.ok(!manifest.files.includes("npm-shrinkwrap.json"));
  assert.doesNotMatch(manifest.scripts.prepack, /shrinkwrap/);
  assert.equal(manifest.bundleDependencies, undefined);
});

test("releaseManifest and lockProblem: every dependency bundled, no scripts, and never an older lock", () => {
  const manifest = { name: "@x/app", version: "1.0.0", dependencies: { a: "1.0.0" }, devDependencies: { t: "1" }, scripts: { prepack: "x" }, bundledDependencies: ["a"] };
  assert.deepEqual(releaseManifest(manifest), { name: "@x/app", version: "1.0.0", dependencies: { a: "1.0.0" }, bundleDependencies: true });
  const lock = { packages: { "": { version: "1.0.0", dependencies: { a: "1.0.0" } } } };
  assert.equal(lockProblem(lock, manifest), undefined);
  assert.match(lockProblem(lock, { ...manifest, version: "1.0.1" }) ?? "", /not up to date/);
  assert.match(lockProblem(lock, { ...manifest, dependencies: { a: "1.0.1" } }) ?? "", /not up to date/);
});

test("SEC-150-09: bundleProblems passes only a bundle that is exactly the lock", () => {
  const lock = { packages: { "": { name: "@x/app" }, "node_modules/a": pkg("a", "1.0.0"), "node_modules/a/node_modules/c": pkg("c", "2.0.0"), "node_modules/c": pkg("c", "1.5.0") } };
  const files = ["package.json", "node_modules/a/package.json", "node_modules/a/lib/package.json", "node_modules/a/node_modules/c/package.json", "node_modules/c/package.json", "node_modules/c/index.js"];
  const facts = { lock, installed: structuredClone(lock), files, links: [], size: 5_000_000 };
  assert.deepEqual(bundleProblems(facts), []);
  const installed = (edit: (p: Record<string, Record<string, unknown>>) => void) => {
    const copy = structuredClone(lock) as { packages: Record<string, Record<string, unknown>> };
    edit(copy.packages);
    return { ...facts, installed: copy };
  };
  assert.match(bundleProblems(installed((p) => void delete p["node_modules/c"]))[0]!, /node_modules\/c not installed/);
  assert.match(bundleProblems(installed((p) => (p["node_modules/a"]!.version = "1.0.1")))[0]!, /installed as 1.0.1/);
  assert.match(bundleProblems(installed((p) => (p["node_modules/a"]!.integrity = "sha512-other")))[0]!, /installed as/);
  assert.match(bundleProblems(installed((p) => (p["node_modules/z"] = pkg("z", "1.0.0"))))[0]!, /z installed but not in the lock/);
  // A nested copy counts by its path, not by its name: npm pack's `bundled` would name only the top-level ones.
  assert.match(bundleProblems({ ...facts, files: files.filter((f) => !f.startsWith("node_modules/a/node_modules/")) })[0]!, /node_modules\/a\/node_modules\/c not bundled/);
  assert.match(bundleProblems({ ...facts, files: [...files, "node_modules/@s/z/package.json"] })[0]!, /node_modules\/@s\/z bundled but not in the lock/);
  assert.match(bundleProblems({ ...facts, links: ["node_modules/a/x"] })[0]!, /is a link/);
  assert.match(bundleProblems({ ...facts, size: MAX_TARBALL + 1 })[0]!, /over/);
});

test("F153-06: node-pty keeps lib, typings and the compiled files of macOS and Windows, without debug symbols", () => {
  for (const kept of ["package.json", "LICENSE", "lib/index.js", "typings/node-pty.d.ts", "prebuilds/darwin-arm64/spawn-helper", "prebuilds/win32-x64/conpty/conpty.dll"]) assert.equal(prunedFromPty(kept), false, kept);
  for (const gone of ["binding.gyp", "scripts/prebuild.js", "src/unix/pty.cc", "deps/winpty/README.md", "third_party/conpty/x.dll", "prebuilds/win32-x64/pty.pdb", "prebuilds/linux-x64/pty.node", "build/Release/pty.node"]) assert.equal(prunedFromPty(gone), true, gone);
  assert.equal(ptyMode("prebuilds/darwin-x64/spawn-helper"), 0o755);
  assert.equal(ptyMode("prebuilds/win32-x64/winpty-agent.exe"), 0o644);
  const manifest = JSON.parse(ptyManifest({ name: "node-pty", version: "1.1.0", scripts: { install: "node scripts/prebuild.js || node-gyp rebuild", postinstall: "x" } }));
  assert.deepEqual(manifest, { name: "node-pty", version: "1.1.0", gypfile: false });
});

test("SEC-152-09: a node-pty file added, removed or changed, or another version, stops the release", () => {
  const expected: PtyFiles = { version: "1.1.0", files: { "lib/index.js": "aa", "package.json": "bb" } };
  assert.deepEqual(ptyProblems(expected, "1.1.0", { "lib/index.js": "aa", "package.json": "bb" }), []);
  assert.match(ptyProblems(expected, "1.1.0", { ...expected.files, "lib/new.js": "cc" })[0]!, /lib\/new.js not in the list/);
  assert.match(ptyProblems(expected, "1.1.0", { "package.json": "bb" })[0]!, /lib\/index.js missing/);
  assert.match(ptyProblems(expected, "1.1.0", { ...expected.files, "lib/index.js": "zz" })[0]!, /another sha256/);
  assert.match(ptyProblems(expected, "1.2.0", expected.files)[0]!, /node-pty 1.2.0, the list is for 1.1.0/);
});

test("F153-06: the tarball holds exactly node-pty's listed files", () => {
  const lock = { packages: { "": { name: "@x/app" }, "node_modules/node-pty": pkg("node-pty", "1.1.0") } };
  const files = ["package.json", "node_modules/node-pty/package.json", "node_modules/node-pty/lib/index.js"];
  const facts = { lock, installed: structuredClone(lock), files, links: [], size: 1, pty: ["package.json", "lib/index.js"] };
  assert.deepEqual(bundleProblems(facts), []);
  assert.match(bundleProblems({ ...facts, files: [...files, "node_modules/node-pty/binding.gyp"] })[0]!, /binding.gyp in the tarball but not in the list/);
  assert.match(bundleProblems({ ...facts, files: files.slice(0, 2) })[0]!, /lib\/index.js not in the tarball/);
});

test("F153-06: node-pty at the exact version of scripts/node-pty-files.json, every file with a sha256", () => {
  const list = JSON.parse(readFileSync(join(repo, "scripts", "node-pty-files.json"), "utf8")) as PtyFiles;
  const manifest = JSON.parse(readFileSync(join(repo, "packages", "mcp", "package.json"), "utf8")) as { dependencies: Record<string, string> };
  assert.equal(manifest.dependencies["node-pty"], list.version);
  assert.match(list.version, /^\d+\.\d+\.\d+$/);
  for (const [path, sha] of Object.entries(list.files)) {
    assert.equal(prunedFromPty(path), false, path);
    assert.match(sha, /^[0-9a-f]{64}$/, path);
  }
  assert.ok(list.files["prebuilds/darwin-arm64/spawn-helper"] && list.files["prebuilds/win32-x64/conpty/conpty.dll"]);
});
