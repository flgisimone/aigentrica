// One update cycle end to end with a fake registry and a fake npm: the order of SEC-150-09 (install, audit, verify, tree,
// start proof, only then rename), nothing downloaded as root or with the automatic update off (SEC-150-08), no request
// at all within the 6 hours (PRIV-150-04), the npm tarball cache emptied after an install (PRIV-150-06).
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { clearStarts, launcherPaths, packageDir, readState, serverScript, slowStart, takeLock, versionDir, writeState, type UpdateState } from "./files.ts";
import { oldNpmReason } from "./contract.ts";
import { startVersion } from "./main.ts";
import type { RunNpm } from "./npm.ts";
import { modulesOf, pickVersion, previousVersion, updateCycle, type CycleOptions } from "./updater.ts";
import type { Verdict } from "./verify.ts";

const INTEGRITY = `sha512-${"D".repeat(86)}==`;
const PUBLISHED = Date.parse("2027-01-10T10:00:00.000Z");
const NOW = PUBLISHED + 25 * 3_600_000;
const OK: Verdict = { ok: true, commit: "c".repeat(40), logIndex: "42", integratedTime: PUBLISHED };

const packument = (latest = "2.14.0") => ({
  "dist-tags": { latest },
  versions: { [latest]: { dist: { integrity: INTEGRITY } } },
  time: { [latest]: new Date(PUBLISHED).toISOString() },
});

/** npm that "installs" a version into the --prefix folder, as the real one leaves it; `cache` to see the cleanup. */
function fakeNpm(calls: string[][], options: { installCode?: number; unsafe?: boolean; launcherContract?: number } = {}): RunNpm {
  return async (args) => {
    calls.push(args);
    const staging = args[args.indexOf("--prefix") + 1]!;
    if (args[0] === "audit") return { code: 0, stdout: "{}" };
    if (options.installCode) return { code: options.installCode, stdout: "" };
    const version = args.find((a) => a.startsWith("@aigentrica/mcp@"))!.split("@")[2]!;
    const pkg = packageDir(staging);
    mkdirSync(join(pkg, "dist", "mcp", "src", "launcher"), { recursive: true, mode: 0o700 });
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "@aigentrica/mcp", version, aigentrica: { launcher: { contract: options.launcherContract ?? 1, requires: 1 } } }));
    writeFileSync(serverScript(staging), "", { mode: 0o644 });
    writeFileSync(join(pkg, "dist", "mcp", "src", "launcher", "main.js"), "", { mode: 0o644 });
    writeFileSync(join(staging, "node_modules", ".package-lock.json"), JSON.stringify({ packages: { "node_modules/@aigentrica/mcp": { version, integrity: INTEGRITY } } }));
    if (options.unsafe) chmodSync(serverScript(staging), 0o666);
    return { code: 0, stdout: "" };
  };
}

function setup(over: Partial<CycleOptions> = {}) {
  const home = mkdtempSync(join(tmpdir(), "aigentrica-updater-"));
  const paths = launcherPaths(home);
  const calls: string[][] = [];
  const fetched: string[] = [];
  const probed: string[] = [];
  const options: CycleOptions = {
    home,
    autoUpdate: true,
    waitHours: 24,
    runNpm: fakeNpm(calls),
    fetchPackument: async (url) => {
      fetched.push(url);
      return packument();
    },
    probe: async (script) => {
      probed.push(script);
      return true;
    },
    verify: () => OK,
    now: () => NOW,
    uid: 501,
    env: {},
    ...over,
  };
  return { home, paths, calls, fetched, probed, options, [Symbol.dispose]: () => rmSync(home, { recursive: true, force: true }) };
}

const seed = (paths: ReturnType<typeof launcherPaths>, state: Partial<UpdateState>) => {
  mkdirSync(paths.root, { recursive: true, mode: 0o700 });
  writeState(paths, { invalid: {}, installed: {}, ...state });
};

test("a verified newer version is installed into versions/<x.y.z>, with its provenance in update.json", async () => {
  using t = setup();
  const result = await updateCycle(t.options);
  assert.deepEqual(result, { installed: "2.14.0", message: "2.14.0 installed" });
  assert.deepEqual(t.fetched, ["https://registry.npmjs.org/@aigentrica%2fmcp"]);
  assert.deepEqual(t.calls.map((c) => c.slice(0, 2)), [["install", "--prefix"], ["audit", "signatures"]]);
  assert.ok(t.probed[0]!.includes(".staging-2.14.0-"), "the start proof runs before the rename");
  assert.ok(existsSync(serverScript(versionDir(t.paths, "2.14.0"))));
  assert.deepEqual(readdirSync(t.paths.versions).filter((n) => n.startsWith(".staging")), []);
  const state = readState(t.paths);
  assert.deepEqual(state.installed["2.14.0"], { integrity: INTEGRITY, commit: "c".repeat(40), logIndex: "42", installedAt: new Date(NOW).toISOString(), requires: 1 });
  assert.equal(state.lastUpdate?.version, "2.14.0");
  assert.equal(pickVersion(state), "2.14.0");
});

test("PRIV-150-06: the npm tarball cache goes after an install, the TUF metadata stays", async () => {
  using t = setup();
  mkdirSync(join(t.paths.cache, "_cacache"), { recursive: true, mode: 0o700 });
  mkdirSync(join(t.paths.cache, "_tuf"), { recursive: true, mode: 0o700 });
  assert.equal((await updateCycle(t.options)).installed, "2.14.0");
  assert.deepEqual(readdirSync(t.paths.cache), ["_tuf"]);
});

test("SEC-150-09: a verification that fails on content marks the version invalid and leaves nothing; a retry does not", async () => {
  {
    using t = setup({ verify: () => ({ ok: false, retry: false, reason: "certificate issued to someone else" }) });
    assert.match((await updateCycle(t.options)).message, /certificate issued/);
    assert.deepEqual(readdirSync(t.paths.versions).filter((n) => !n.startsWith("update")), []);
    assert.deepEqual(readState(t.paths).invalid, { "2.14.0": "certificate issued to someone else" });
    assert.equal(t.probed.length, 0, "never started");
  }
  {
    using t = setup({ verify: () => ({ ok: false, retry: true, reason: "attestations not served yet" }) });
    await updateCycle(t.options);
    assert.deepEqual(readState(t.paths).invalid, {});
    assert.equal(readState(t.paths).lastError?.message, "2.14.0: attestations not served yet");
  }
});

test("SEC-150-09: npm install failing, an unsafe tree or a server that does not start → never renamed into versions/", async () => {
  {
    using t = setup();
    t.options.runNpm = fakeNpm(t.calls, { installCode: 1 });
    await updateCycle(t.options);
    assert.equal(t.calls.length, 1, "no audit after a failed install");
    assert.deepEqual(readState(t.paths).invalid, {}, "a network failure is retried");
  }
  if (process.platform !== "win32") {
    using t = setup();
    t.options.runNpm = fakeNpm(t.calls, { unsafe: true });
    await updateCycle(t.options);
    assert.match(readState(t.paths).invalid["2.14.0"]!, /unsafe tree/);
    assert.equal(t.probed.length, 0);
  }
  {
    using t = setup({ probe: async () => false });
    await updateCycle(t.options);
    assert.equal(readState(t.paths).invalid["2.14.0"], "does not start");
    assert.equal(existsSync(versionDir(t.paths, "2.14.0")), false);
  }
});

test("SEC-150-14: a download that only goes over the start time is tried again, refused at the third time", async () => {
  using t = setup({ probe: async () => "slow", force: true });
  for (const count of [1, 2]) {
    assert.match((await updateCycle(t.options)).message, /no answer within the start time/);
    assert.deepEqual(readState(t.paths).invalid, {});
    assert.deepEqual(readState(t.paths).slowStarts, { "2.14.0": count });
  }
  await updateCycle(t.options);
  assert.deepEqual(readState(t.paths).invalid, { "2.14.0": "does not start" });
  assert.equal(existsSync(versionDir(t.paths, "2.14.0")), false);
  assert.match((await updateCycle(t.options)).message, /failed verification before/);
});

test("SEC-150-14: a slow download that then starts leaves no count behind", async () => {
  using t = setup({ probe: async () => "slow", force: true });
  await updateCycle(t.options);
  t.options.probe = async () => true;
  assert.equal((await updateCycle(t.options)).installed, "2.14.0");
  assert.deepEqual(readState(t.paths).slowStarts ?? {}, {});
});

test("SEC-150-14: the only installed version starts again after a failed start; with another one, that one is chosen", async () => {
  using t = setup();
  await updateCycle(t.options);
  const state = readState(t.paths);
  state.invalid["2.14.0"] = "no answer to initialize";
  assert.equal(pickVersion(state), undefined);
  assert.equal(startVersion(t.paths, state), "2.14.0");
  assert.equal(previousVersion(state, "2.15.0"), undefined, "never gone back to in the middle of a session");
  slowStart(state, "2.14.0", "x");
  clearStarts(state, "2.14.0");
  assert.deepEqual([state.invalid, state.slowStarts], [{}, {}]);
  state.installed["2.13.0"] = state.installed["2.14.0"]!;
  state.invalid["2.14.0"] = "does not start";
  assert.equal(pickVersion(state), "2.13.0");
});

test("SEC-150-08 and autoUpdate off: the registry is read for the notice, nothing is downloaded", async () => {
  for (const [over, reason] of [
    [{ uid: 0 }, /root/],
    [{ autoUpdate: false }, /turned off/],
    [{ runNpm: undefined }, /npm not found/],
    [{ npmProblem: oldNpmReason("10.9.9") }, /npm 10\.9\.9 is older than 11\.12\.0/],
  ] as const) {
    using t = setup(over);
    await updateCycle(t.options);
    assert.equal(t.calls.length, 0);
    assert.equal(t.fetched.length, 1);
    const state = readState(t.paths);
    assert.match(state.inactive!, reason);
    assert.equal(state.latestSeen, "2.14.0");
  }
});

test("CR-150-02: «update» installs also with the automatic update off, never as root or with an npm too old", async () => {
  using t = setup({ autoUpdate: false, force: true, byHand: true });
  assert.equal((await updateCycle(t.options)).installed, "2.14.0");
  assert.match(readState(t.paths).inactive ?? "", /turned off/, "the panel still says it is off");
  assert.equal((await updateCycle(t.options)).installed, undefined, "nothing newer the second time");
  for (const over of [{ uid: 0 }, { npmProblem: oldNpmReason("10.9.9") }]) {
    using u = setup({ autoUpdate: false, force: true, byHand: true, ...over });
    assert.equal((await updateCycle(u.options)).installed, undefined);
    assert.deepEqual(u.calls, []);
  }
});

test("CR-150-03: an error of the file system during the install counts as a check: said, and tried again after 6 hours", async () => {
  using t = setup({
    probe: async () => {
      throw Object.assign(new Error("EPERM: operation not permitted, rename 'C:\\Users\\someone'"), { code: "EPERM" });
    },
  });
  assert.equal((await updateCycle(t.options)).message, "2.14.0: not installed, EPERM");
  const state = readState(t.paths);
  assert.equal(state.lastError?.message, "2.14.0: not installed, EPERM", "no path");
  assert.equal(state.invalid["2.14.0"], undefined);
  assert.deepEqual(readdirSync(t.paths.versions).filter((name) => name.startsWith(".staging")), []);
  const calls = t.calls.length;
  assert.match((await updateCycle(t.options)).message, /less than 6 hours/);
  assert.equal(t.calls.length, calls, "not downloaded again at the next minute");
});

test("PRIV-150-04: within 6 hours of the last check no request leaves; «Update now» checks anyway", async () => {
  using t = setup();
  seed(t.paths, { lastCheck: new Date(NOW - 3_600_000).toISOString() });
  assert.equal((await updateCycle(t.options)).message, "checked less than 6 hours ago");
  assert.equal(t.fetched.length, 0);
  t.options.force = true;
  assert.equal((await updateCycle(t.options)).installed, "2.14.0");
});

test("ADR D6: one launcher checks at a time; the others find update.json", async () => {
  using t = setup();
  mkdirSync(t.paths.versions, { recursive: true, mode: 0o700 });
  chmodSync(t.paths.root, 0o700);
  const release = takeLock(t.paths.lock)!;
  assert.equal((await updateCycle(t.options)).message, "another launcher is checking");
  assert.equal(t.fetched.length, 0);
  release();
});

test("SEC-150-04: ~/.aigentrica or its folders open to others → nothing is checked or downloaded", { skip: process.platform === "win32" }, async () => {
  using t = setup();
  mkdirSync(t.paths.versions, { recursive: true, mode: 0o700 });
  chmodSync(t.paths.root, 0o755);
  assert.match((await updateCycle(t.options)).message, /not a private folder/);
  assert.equal(t.fetched.length, 0);
});

test("registry unreachable: the error is in update.json, the next cycle tries again", async () => {
  using t = setup({ fetchPackument: async () => undefined });
  await updateCycle(t.options);
  const state = readState(t.paths);
  assert.equal(state.lastError?.message, "registry not reachable");
  assert.equal(state.lastCheckOk, undefined);
});

test("ADR D7: a package with a newer launcher contract leaves it in launcher/app.next for the next session", async () => {
  using t = setup();
  t.options.runNpm = fakeNpm(t.calls, { launcherContract: 2 });
  await updateCycle(t.options);
  assert.deepEqual(readdirSync(join(t.paths.launcher, "app.next")).sort(), ["main.js", "package.json"]);
});

test("pickVersion and previousVersion: newest runnable, never invalid, only versions already verified", () => {
  const info = (requires = 1) => ({ integrity: INTEGRITY, commit: "c".repeat(40), logIndex: "1", installedAt: new Date(NOW).toISOString(), requires });
  const state: UpdateState = { invalid: { "2.15.0": "does not start" }, installed: { "2.13.0": info(), "2.14.0": info(), "2.15.0": info(), "2.16.0": info(2) } };
  assert.equal(pickVersion(state), "2.14.0", "2.15.0 invalid, 2.16.0 needs a newer launcher");
  assert.equal(pickVersion(state, 2), "2.16.0");
  assert.equal(previousVersion(state, "2.14.0"), "2.13.0");
  assert.equal(previousVersion(state, "2.13.0"), undefined);
});

test("SEC-150-09: modulesOf lists staging/node_modules with scoped packages as scope/name, undefined if unreadable", () => {
  const dir = mkdtempSync(join(tmpdir(), "aig-modules-"));
  try {
    mkdirSync(join(dir, "@aigentrica", "mcp"), { recursive: true });
    mkdirSync(join(dir, "@aigentrica", "other"));
    mkdirSync(join(dir, ".bin"));
    writeFileSync(join(dir, ".package-lock.json"), "{}");
    assert.deepEqual(modulesOf(dir)!.sort(), [".bin", ".package-lock.json", "@aigentrica/mcp", "@aigentrica/other"]);
    assert.equal(modulesOf(join(dir, "missing")), undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
