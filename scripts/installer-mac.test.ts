// The macOS installer's script from start to page (F161-14), in a temporary home folder: osascript, Node, the package and
// the page are fakes, curl, tar, shasum and the locks are the real ones. The windows themselves are tried by hand (F161-16).
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { TEXTS } from "../packages/mcp/src/texts/index.ts";
import { HOME_NAME, pagePackage, sha, tar, until } from "./installer-fixtures.ts";
import { macInstaller, type InstallerInput } from "./installer-lib.ts";

const mac = { skip: process.platform !== "darwin" };
const tmp = mkdtempSync(join(tmpdir(), "aigentrica-installer-mac-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const NODE = "26.15.1";

/** A Node that says that version and runs scripts with this one. */
const fakeNode = (version: string) => `#!/bin/bash
case "$1" in -v) echo v${version} ;; -p) echo ${version} ;; *) export AIGENTRICA_FAKE_NODE=${version}; exec "${process.execPath}" "$@" ;; esac
`;

/** Writes each window in «windows»; a question takes its answer from the first line of «answers»: a code and a command. */
const OSASCRIPT = `#!/bin/bash
kind=ask
while [ "$1" != "end run" ]; do case "$1" in *"cancel button 1 with icon"*) [ "\${1/default button/}" = "$1" ] && kind=wait ;; *"default button 1"*) kind=tell ;; esac; shift; done
printf '%s\\0' "$kind:$2" >>"$HOME/windows"
if [ $kind = wait ]; then [ -e "$HOME/cancel" ] && { sleep 0.5; exit 1; }; exec sleep 30; fi
[ $kind = tell ] && exit 0
line=$(head -1 "$HOME/answers" 2>/dev/null); sed -i '' 1d "$HOME/answers" 2>/dev/null
eval "\${line#* }"
exit "\${line%% *}"
`;

let files: { url: string; input: InstallerInput } | undefined;
function release() {
  if (files) return files;
  const dir = join(tmp, "release");
  const size = 31_000_000;
  const entries = (["arm64", "x64"] as const).map((arch) => {
    const name = `node-v${NODE}-darwin-${arch}`;
    mkdirSync(join(dir, name, "bin"), { recursive: true });
    mkdirSync(join(dir, name, "include"));
    writeFileSync(join(dir, name, "bin", "node"), fakeNode(NODE), { mode: 0o755 });
    mkdirSync(join(dir, `v${NODE}`), { recursive: true });
    const file = join(dir, `v${NODE}`, `${name}.tar.xz`);
    tar(["-cJf", file, "-C", dir, name]);
    return [`darwin-${arch}.tar.xz`, { sha256: sha(file, "sha256"), size }];
  });
  const tgz = pagePackage(dir);
  const node = { version: NODE, files: Object.fromEntries(entries) } as InstallerInput["node"];
  return (files = { url: `file://${dir}`, input: { node, version: "2.20.0", size: 8_000_000, sha512: sha(tgz, "sha512"), nodeUrl: `file://${dir}`, packageUrl: `file://${tgz}`, protocol: "file", macPaths: ["$HOME/.volta/bin/node"] } });
}

let count = 0;
function computer(change: (script: string) => string = (s) => s, more: Partial<InstallerInput> = {}) {
  const home = join(tmp, String(++count), HOME_NAME);
  mkdirSync(home, { recursive: true });
  const at = (...path: string[]) => join(home, ...path);
  const osascript = join(tmp, "osascript");
  writeFileSync(osascript, OSASCRIPT, { mode: 0o755 });
  const script = join(home, "..", "installer.sh");
  writeFileSync(script, change(macInstaller({ ...release().input, ...more }).replace("/usr/bin/osascript", osascript).replace("PAGE_WAIT=30", "PAGE_WAIT=2")));
  const answer = (...lines: string[]) => writeFileSync(at("answers"), lines.map((line) => `${line}\n`).join(""));
  answer("0 :");
  const start = () => {
    const child = spawn("/bin/bash", [script], { env: { HOME: home, TMPDIR: tmpdir() }, stdio: "ignore" });
    const code = new Promise<number | null>((resolve) => child.once("exit", resolve));
    return { child, code };
  };
  const windows = () => (existsSync(at("windows")) ? readFileSync(at("windows"), "utf8").split("\0").filter(Boolean) : []);
  const page = () => JSON.parse(readFileSync(at("page.json"), "utf8")) as { args: string[]; pid: number; cwd: string; title: string };
  const stop = async () => {
    writeFileSync(at("stop"), "");
    await until("the page ends", () => !existsSync(at(".aigentrica", "installer")));
  };
  const putNode = (path: string, version: string) => {
    mkdirSync(join(at(path), ".."), { recursive: true });
    writeFileSync(at(path), fakeNode(version));
    chmodSync(at(path), 0o755);
  };
  return { home, at, answer, start, run: () => start().code, windows, page, stop, putNode };
}
/** The text in the language of this computer. */
const said = (window: string | undefined, text: (t: typeof TEXTS.it.installer) => string) => assert.ok(Object.values(TEXTS).some((t) => window?.slice(window.indexOf(":") + 1) === text(t.installer)), window ?? "no window");
const numbers = { node: NODE, nodeMb: "31", packageMb: "8", diskMb: "200" };

test("F161-14: without Node, one question, then Node in its place and the page, which holds the lock", mac, async () => {
  const c = computer();
  // SEC-161-33: the user's curl settings do not count.
  writeFileSync(c.at(".curlrc"), 'output = "/dev/null"\n');
  assert.equal(await c.run(), 0);
  assert.equal(c.windows().length, 2, "a question and one waiting window");
  said(c.windows()[0], (t) => t.confirmNode(numbers, t.page));
  assert.match(c.page().args.join(" "), /^installer --lang (it|en)$/);
  assert.equal(c.page().title, NODE);
  assert.equal(c.page().cwd, realpathSync(c.home));
  const own = c.at(".aigentrica", "node");
  assert.ok(existsSync(join(own, "bin", "node")) && !existsSync(join(own, "include")));
  assert.equal(statSync(c.at(".aigentrica")).mode & 0o777, 0o700);
  const lock = readFileSync(c.at(".aigentrica", "installer", "lock"), "utf8").split("\n");
  assert.deepEqual([lock[0], lock[2]], [String(c.page().pid), "page"]);
  assert.ok(lock[1]);
  assert.deepEqual(readdirSync(c.at(".aigentrica", "installer")).map((name) => name.replace(/\..*/, "")).sort(), ["connected", "lock", "work"]);

  // UX-161-17: the file opened again opens the page again, without a window; the page is still the first one.
  const { pid } = c.page();
  assert.equal(await c.run(), 0);
  assert.equal(readFileSync(c.at("opened"), "utf8"), "1");
  assert.equal(c.windows().length, 2);
  assert.equal(c.page().pid, pid);
  await c.stop();

  // Next time the copy is there: only AIgentrica is downloaded.
  rmSync(c.at("stop"));
  c.answer("0 :");
  assert.equal(await c.run(), 0);
  said(c.windows()[2], (t) => t.confirmOnly(numbers, NODE, t.page));
  await c.stop();
});

test("SEC-161-28: without a yes nothing is downloaded and nothing stays", mac, async () => {
  const c = computer(undefined, { nodeUrl: "file:///nowhere" });
  c.answer("1 :");
  assert.equal(await c.run(), 0);
  assert.equal(c.windows().length, 1);
  assert.ok(!existsSync(c.at(".aigentrica")));
});

test("R-161-17: a wrong fingerprint, of Node or of the package, leaves everything as it was", mac, async () => {
  const { input } = release();
  const bad = { sha256: "0".repeat(64), size: 1 };
  for (const [site, more] of [
    ["nodejs.org", { node: { ...input.node, files: { ...input.node.files, "darwin-arm64.tar.xz": bad, "darwin-x64.tar.xz": bad } } }],
    ["registry.npmjs.org", { sha512: "0".repeat(128) }],
  ] as const) {
    const c = computer(undefined, more);
    c.answer("0 :", "1 :");
    assert.equal(await c.run(), 0);
    said(c.windows()[2], (t) => t.mismatch(site));
    assert.ok(!existsSync(c.at(".aigentrica")) && !existsSync(c.at("page.json")), site);
  }
});

test("R-161-21: a download that fails says which site, and «Try again» goes on", mac, async () => {
  const link = join(tmp, "later");
  const c = computer(undefined, { packageUrl: `file://${link}` });
  c.answer("0 :", `0 ln -s "${join(tmp, "release", "package.tgz")}" "${link}"`);
  assert.equal(await c.run(), 0);
  said(c.windows()[2], (t) => t.network("registry.npmjs.org"));
  assert.equal(c.windows().length, 4, "question, wait, error, wait");
  await c.stop();
});

test("R-161-16: a suitable Node of the user's is used and not touched", mac, async () => {
  const c = computer(undefined, { nodeUrl: "file:///nowhere" });
  c.putNode(".volta/bin/node", "24.24.0");
  assert.equal(await c.run(), 0);
  said(c.windows()[0], (t) => t.confirmOnly(numbers, "24.24.0", t.page));
  assert.equal(c.page().title, "24.24.0");
  assert.ok(!existsSync(c.at(".aigentrica", "node")));
  await c.stop();
});

test("SEC-161-23: AIgentrica's own Node is replaced when older, kept when newer", mac, async () => {
  const old = computer();
  old.putNode(".aigentrica/node/bin/node", "26.9.0");
  // Another suitable Node does not keep the old copy: Claude Code is registered with it.
  old.putNode(".volta/bin/node", "24.24.0");
  assert.equal(await old.run(), 0);
  said(old.windows()[0], (t) => t.confirmReplace(numbers, "26.9.0", t.page));
  assert.match(old.page().args.join(" "), / --node-updated$/);
  assert.equal(old.page().title, NODE);
  await old.stop();
  const newer = computer(undefined, { nodeUrl: "file:///nowhere" });
  newer.putNode(".aigentrica/node/bin/node", "26.20.0");
  assert.equal(await newer.run(), 0);
  assert.equal(newer.page().title, "26.20.0");
  await newer.stop();
});

test("SEC-161-32: one installer at a time; a lock of a process that is gone does not count", mac, async () => {
  const c = computer();
  const dir = c.at(".aigentrica", "installer");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  c.answer("1 :");
  // Held by this test, alive, still downloading.
  const { stdout } = spawnSync("/bin/ps", ["-o", "lstart=", "-p", String(process.pid)], { encoding: "utf8", env: { TZ: "UTC0", LC_ALL: "C" } });
  writeFileSync(join(dir, "lock"), `${process.pid}\n${stdout.replace(/\s+/g, " ").trim()}\ndownload\n`);
  assert.equal(await c.run(), 0);
  said(c.windows()[0], (t) => t.busy);
  assert.ok(existsSync(join(dir, "lock")), "someone else's lock stays");
  // The same pid given to another process after a restart.
  writeFileSync(join(dir, "lock"), `${process.pid}\nMon Jan 1 00:00:00 2024\npage\n`);
  mkdirSync(join(dir, "work.old"));
  c.answer("0 :");
  assert.equal(await c.run(), 0);
  assert.ok(!existsSync(join(dir, "work.old")), "what a dead installer left goes");
  await c.stop();
});

test("F161-14: a page that does not open is opened again, or started again if it ended", mac, async () => {
  const silent = computer();
  writeFileSync(silent.at("silent"), "");
  silent.answer("0 :", "0 :");
  assert.equal(await silent.run(), 0);
  said(silent.windows()[2], (t) => t.noPage);
  assert.equal(readFileSync(silent.at("opened"), "utf8"), "1");
  await silent.stop();

  const dead = computer();
  writeFileSync(dead.at("die"), "");
  dead.answer("0 :", "0 :");
  assert.equal(await dead.run(), 0);
  assert.equal(dead.windows().length, 4);
  await dead.stop();

  const closed = computer();
  writeFileSync(closed.at("silent"), "");
  closed.answer("0 :", "1 :");
  assert.equal(await closed.run(), 0);
  const { pid } = closed.page();
  await until("the page's process ends", () => { try { process.kill(pid, 0); return false; } catch { return true; } });
  assert.deepEqual(readdirSync(closed.at(".aigentrica")), ["node"]);
});

test("F161-14: «Cancel» in the waiting window stops the download and leaves nothing", mac, async () => {
  const slow = join(tmp, "slow-curl");
  writeFileSync(slow, "#!/bin/bash\nexec sleep 30\n", { mode: 0o755 });
  const c = computer((s) => s.replace("CURL=/usr/bin/curl", `CURL=${slow}`));
  writeFileSync(c.at("cancel"), "");
  const begin = Date.now();
  assert.equal(await c.run(), 0);
  assert.ok(Date.now() - begin < 10_000);
  assert.equal(c.windows().length, 2);
  assert.ok(!existsSync(c.at(".aigentrica")));
});

test("F161-14: an old macOS and a folder that cannot be written are said", mac, async () => {
  const system = computer((s) => s.replace('older "$SYSTEM" 13.5', 'older "$SYSTEM" 99.0'));
  assert.equal(await system.run(), 1);
  assert.match(system.windows()[0]!, /^tell:.*macOS 13\.5.*macOS \d+/);
  assert.ok(!existsSync(system.at(".aigentrica")));
  const link = computer();
  writeFileSync(link.at(".aigentrica"), "a file");
  link.answer("1 :");
  assert.equal(await link.run(), 0);
  said(link.windows()[0], (t) => t.disk);
});
