// The Windows installer's file from start to page (F161-14), as installer-mac.test.ts: cmd, Windows PowerShell, curl, tar
// and the locks are the real ones; the windows, Node's archive and the page are fakes. The windows are tried by hand (F161-16).
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { after, test } from "node:test";
import { TEXTS } from "../packages/mcp/src/texts/index.ts";
import { HOME_NAME, pagePackage, sha, tar, until } from "./installer-fixtures.ts";
import { windowsInstaller, type InstallerInput } from "./installer-lib.ts";

const windowsOnly = { skip: process.platform !== "win32" };
const tmp = mkdtempSync(join(tmpdir(), "aigentrica-installer-win-"));
after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }));
const NODE = process.versions.node;

/** Each window goes to «windows»; the answer is the first line of «answers». */
const ASK = `function Ask([string]$Text, [string]$Buttons, [string]$Icon) {
  [IO.File]::AppendAllText("$UserHome\\windows", "\${Buttons}:$Text\`0")
  if ($Buttons -eq 'OK') { return 'OK' }
  $lines = @([IO.File]::ReadAllLines("$UserHome\\answers"))
  [IO.File]::WriteAllLines("$UserHome\\answers", [string[]]@($lines | Select-Object -Skip 1))
  $lines[0]
}
try { Install-All }`;

/** A Node folder: this Node, with an npm new enough. */
function nodeFolder(dir: string): void {
  mkdirSync(join(dir, "node_modules", "npm"), { recursive: true });
  cpSync(process.execPath, join(dir, "node.exe"));
  writeFileSync(join(dir, "node_modules", "npm", "package.json"), '{ "version": "11.21.3" }');
}

let made: InstallerInput | undefined;
function release(): InstallerInput {
  if (made) return made;
  const dir = join(tmp, "release");
  const entries = (["arm64", "x64"] as const).map((arch) => {
    const name = `node-v${NODE}-win-${arch}`;
    nodeFolder(join(dir, name));
    mkdirSync(join(dir, `v${NODE}`), { recursive: true });
    const file = join(dir, `v${NODE}`, `${name}.zip`);
    tar(["-a", "-cf", file, "-C", dir, name]);
    return [`win-${arch}.zip`, { sha256: sha(file, "sha256"), size: 41_000_000 }];
  });
  const tgz = pagePackage(dir);
  const node = { version: NODE, files: Object.fromEntries(entries) } as InstallerInput["node"];
  return (made = { node, version: "2.20.0", size: 8_000_000, sha512: sha(tgz, "sha512"), nodeUrl: pathToFileURL(dir).href, packageUrl: pathToFileURL(tgz).href, protocol: "file", windowsPaths: [["FNM_DIR", "node.exe"]] });
}

/** This computer's variables, whatever their case, without those each test sets. */
const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(?:path|userprofile|fnm_dir)$/i.test(name)));
let count = 0;
function computer(change: (text: string) => string = (s) => s, more: Partial<InstallerInput> = {}) {
  const home = join(tmp, String(++count), HOME_NAME);
  const downloads = join(home, "Downloads");
  mkdirSync(downloads, { recursive: true });
  const at = (...path: string[]) => join(home, ...path);
  const file = join(downloads, "AIgentrica-Installer-Windows.cmd");
  const text = windowsInstaller({ ...release(), ...more });
  const changed = text.replace("try { Install-All }", () => ASK).replace("$PageWait = 30", "$PageWait = 4").replace("if errorlevel 1 pause", "").replace("$uac -ne 0", "$uac -eq 99");
  writeFileSync(file, change(changed));
  // SEC-161-30: programs planted next to the file must not start.
  for (const name of ["powershell", "curl", "tar", "node", "chcp"]) writeFileSync(join(downloads, `${name}.cmd`), `@echo planted> "%USERPROFILE%\\planted"\r\n`);
  const answer = (...lines: string[]) => writeFileSync(at("answers"), lines.map((line) => `${line}\r\n`).join(""));
  answer("OK");
  const run = (env: NodeJS.ProcessEnv = {}) =>
    new Promise<number | null>((resolve) => {
      const child = spawn("cmd.exe", ["/d", "/s", "/c", `""${file}""`], { cwd: downloads, windowsVerbatimArguments: true, stdio: "ignore", env: { ...inherited, PATH: `${process.env.SystemRoot}\\System32`, USERPROFILE: home, ...env } });
      child.once("exit", resolve);
    });
  const windows = () => (existsSync(at("windows")) ? readFileSync(at("windows"), "utf8").replaceAll("\r\n", "\n").split("\0").filter(Boolean) : []);
  const page = () => JSON.parse(readFileSync(at("page.json"), "utf8")) as { args: string[]; pid: number; cwd: string; title: string };
  const stop = async () => {
    const { pid } = page();
    writeFileSync(at("stop"), "");
    await until("the page ends", () => !existsSync(at(".aigentrica", "installer")) && !alive(pid));
    rmSync(at("stop"));
    assert.ok(!existsSync(at("planted")));
  };
  return { home, at, answer, run, windows, page, stop };
}
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
const said = (window: string | undefined, text: (t: typeof TEXTS.it.installer) => string) => assert.ok(Object.values(TEXTS).some((t) => window?.slice(window.indexOf(":") + 1) === text(t.installer)), window ?? "no window");
// The size of the fakes is the same for both architectures.
const numbers = { node: NODE, nodeMb: "41", packageMb: "8", diskMb: "160" };
const last = (t: typeof TEXTS.it.installer) => `${t.page}\n${t.pressOk}`;

test("F161-14: without Node, one question, then Node in its place and the page, which holds the lock", windowsOnly, async () => {
  const c = computer();
  assert.equal(await c.run(), 0);
  assert.equal(c.windows().length, 1);
  said(c.windows()[0], (t) => t.confirmNode(numbers, last(t)));
  assert.match(c.page().args.join(" "), /^installer --lang (it|en)$/);
  assert.equal(c.page().title.toLowerCase(), c.at(".aigentrica", "node", "node.exe").toLowerCase());
  const lock = readFileSync(c.at(".aigentrica", "installer", "lock"), "utf8").split("\n");
  assert.deepEqual([lock[0], lock[2]], [String(c.page().pid), "page"]);
  assert.match(lock[1]!, /^\d+$/);
  // UX-161-17: the file opened again opens the page again.
  assert.equal(await c.run(), 0);
  assert.equal(readFileSync(c.at("opened"), "utf8"), "1");
  assert.equal(c.windows().length, 1);
  await c.stop();
  c.answer("OK");
  assert.equal(await c.run(), 0);
  said(c.windows()[1], (t) => t.confirmOnly(numbers, NODE, last(t)));
  await c.stop();
});

test("SEC-161-28, R-161-17: without a yes, or with a wrong fingerprint, everything stays as it was", windowsOnly, async () => {
  const no = computer(undefined, { nodeUrl: "file:///C:/nowhere" });
  no.answer("Cancel");
  assert.equal(await no.run(), 0);
  assert.ok(!existsSync(no.at(".aigentrica")));
  const { node } = release();
  const bad = { sha256: "0".repeat(64), size: 41_000_000 };
  for (const [site, more] of [
    ["nodejs.org", { node: { ...node, files: { ...node.files, "win-arm64.zip": bad, "win-x64.zip": bad } } }],
    ["registry.npmjs.org", { sha512: "0".repeat(128) }],
  ] as const) {
    const c = computer(undefined, more);
    c.answer("OK", "Cancel");
    assert.equal(await c.run(), 0);
    said(c.windows()[1], (t) => t.mismatch(site));
    assert.ok(!existsSync(c.at(".aigentrica")) && !existsSync(c.at("page.json")), site);
  }
});

test("R-161-16, R-161-21: a suitable Node of the user's is used; a download that fails can be tried again", windowsOnly, async () => {
  const theirs = join(tmp, "theirs");
  nodeFolder(theirs);
  const c = computer(undefined, { nodeUrl: "file:///C:/nowhere", packageUrl: "file:///C:/nowhere.tgz" });
  c.answer("OK", "Cancel");
  assert.equal(await c.run({ FNM_DIR: theirs }), 0);
  said(c.windows()[0], (t) => t.confirmOnly(numbers, NODE, last(t)));
  said(c.windows()[1], (t) => t.network("registry.npmjs.org"));
  assert.ok(!existsSync(c.at(".aigentrica")));
});

test("UX-161-18, SEC-161-32: AIgentrica's own Node in use stays as it is, and is replaced when it is free", windowsOnly, async () => {
  // The version in the file is made higher than the copy's; the archive's Node then says another one, so the check after
  // the extraction is aligned to it.
  const [major] = NODE.split(".");
  const { node } = release();
  const next = `${major}.99.0`;
  const c = computer((s) => s.replace('"v$NodeVersion"', `"v${NODE}"`).replace(`$name = "node-v$NodeVersion`, `$name = "node-v${NODE}`).replace("$NodeUrl/v$NodeVersion/", `$NodeUrl/v${NODE}/`), { node: { ...node, version: next } });
  const own = c.at(".aigentrica", "node");
  nodeFolder(own);
  writeFileSync(join(own, "old"), "");
  const user = spawn(join(own, "node.exe"), ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
  try {
    c.answer("OK", "Cancel");
    assert.equal(await c.run(), 0);
    said(c.windows()[0], (t) => t.confirmReplace({ ...numbers, node: next }, NODE, last(t)));
    said(c.windows()[1], (t) => t.nodeInUse);
    assert.ok(existsSync(join(own, "old")));
    assert.deepEqual(readdirSync(c.at(".aigentrica")), ["node"]);
  } finally {
    const gone = new Promise((resolve) => user.once("exit", resolve));
    user.kill();
    await gone;
  }
  c.answer("OK");
  assert.equal(await c.run(), 0);
  assert.ok(!existsSync(join(own, "old")) && existsSync(join(own, "node.exe")));
  assert.match(c.page().args.join(" "), / --node-updated$/);
  await c.stop();
});

test("SEC-161-32: one installer at a time; a lock of a process that is gone does not count", windowsOnly, async () => {
  const c = computer();
  const dir = c.at(".aigentrica", "installer");
  mkdirSync(dir, { recursive: true });
  const ticks = spawnSync("powershell.exe", ["-NoProfile", "-Command", `[Diagnostics.Process]::GetProcessById(${process.pid}).StartTime.ToUniversalTime().Ticks`], { encoding: "utf8" }).stdout.trim();
  writeFileSync(join(dir, "lock"), `${process.pid}\n${ticks}\ndownload\n`);
  c.answer("Cancel");
  assert.equal(await c.run(), 0);
  said(c.windows()[0], (t) => t.busy);
  assert.ok(existsSync(join(dir, "lock")));
  writeFileSync(join(dir, "lock"), `${process.pid}\n1\npage\n`);
  mkdirSync(join(dir, "work.old"));
  c.answer("OK");
  assert.equal(await c.run(), 0);
  assert.ok(!existsSync(join(dir, "work.old")));
  await c.stop();
});

test("F161-14: a page that does not open is opened again, or started again if it ended", windowsOnly, async () => {
  const silent = computer();
  writeFileSync(silent.at("silent"), "");
  silent.answer("OK", "Retry");
  assert.equal(await silent.run(), 0);
  said(silent.windows()[1], (t) => t.noPage);
  assert.equal(readFileSync(silent.at("opened"), "utf8"), "1");
  await silent.stop();
  const dead = computer();
  writeFileSync(dead.at("die"), "");
  dead.answer("OK", "Retry");
  assert.equal(await dead.run(), 0);
  await dead.stop();
  const closed = computer();
  writeFileSync(closed.at("silent"), "");
  closed.answer("OK", "Cancel");
  assert.equal(await closed.run(), 0);
  assert.ok(!alive(closed.page().pid));
  assert.deepEqual(readdirSync(closed.at(".aigentrica")), ["node"]);
});

test("SEC-161-34: started as administrator it says so and does nothing; an old Windows too", windowsOnly, async () => {
  const admin = computer((s) => s.replace("if ($elevated -and $uac -eq 99 -and -not $user.User.Value.EndsWith('-500'))", "if ($true)"));
  assert.equal(await admin.run(), 0);
  said(admin.windows()[0], (t) => t.admin);
  const old = computer((s) => s.replace("$system.Build -lt 17763", "$system.Build -lt 99999"));
  assert.equal(await old.run(), 0);
  assert.match(old.windows()[0]!, /^OK:.*1809/);
  for (const c of [admin, old]) assert.ok(!existsSync(c.at(".aigentrica")));
});
