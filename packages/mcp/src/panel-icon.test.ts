import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { BUNDLE_ID, CHECK_ENV, chromiumDefault, icoFrom, iconCheck, iconPath, infoPlist, macScript, makeIcon, OLD_BUNDLE_ID, powershell, realIcon, removeIcon, windowCommand, windowOpener, type IconEnv, type Run } from "./panel-icon.ts";
import { T, TEXTS } from "./texts/index.ts";

const posixOnly = { skip: process.platform === "win32" };

function tempHome(launcher = true): string {
  const home = mkdtempSync(join(tmpdir(), "aigentrica-icon-"));
  if (launcher) {
    mkdirSync(join(home, ".aigentrica", "launcher"), { recursive: true });
    writeFileSync(join(home, ".aigentrica", "launcher", "start.mjs"), "");
  }
  return home;
}

/** A Run that answers from `answer` and keeps every call, with whether the icon still existed at that moment. */
function recorder(answer: (command: string, args: string[]) => { status: number; stdout: string } = () => ({ status: 0, stdout: "" })) {
  const calls: { command: string; args: string[]; env?: NodeJS.ProcessEnv }[] = [];
  const run: Run = (command, args, env) => (calls.push({ command, args, ...(env ? { env } : {}) }), answer(command, args));
  return { calls, run };
}

test("F151-08: where the icon lives, and none on Linux", () => {
  assert.equal(iconPath({ home: "/Users/u", platform: "darwin", env: {} }), "/Users/u/Applications/AIgentrica.app");
  assert.equal(iconPath({ home: "C:\\Users\\u", platform: "win32", env: { APPDATA: "C:\\Users\\u\\AppData\\Roaming" } }), "C:\\Users\\u\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\AIgentrica.lnk");
  assert.equal(iconPath({ home: "/home/u", platform: "linux", env: {} }), null);
});

test("F151-08 (S151-06): the Mac script holds no token, address, version or account, and no Node from the PATH", posixOnly, () => {
  const script = macScript();
  assert.match(script, /"\$HOME\/\.volta\/bin\/node"/);
  assert.match(script, /"\$HOME\/\.aigentrica\/launcher\/start\.mjs" panel --window/);
  assert.doesNotMatch(script, /127\.0\.0\.1|\?t=|\?c=|\d+\.\d+\.\d+|PATH=|which node|command -v/);
  assert.ok(!script.includes(tmpdir()) && !script.includes(process.env.HOME ?? "/nonexistent"));
  assert.equal(spawnSync("bash", ["-n"], { input: script }).status, 0, "bash syntax");
  assert.match(infoPlist(), new RegExp(`<string>${BUNDLE_ID.replaceAll(".", "\\.")}</string>`));
  // F161-ARC-04: the native architecture first, so an Apple silicon Mac does not start the script under Rosetta.
  assert.match(infoPlist(), /<key>LSArchitecturePriority<\/key><array><string>arm64<\/string><string>x86_64<\/string><\/array>/);
});

test("F151-08 (F151-ARC-04): the Mac script prefers nvm's default alias over the newest version", { skip: process.platform !== "darwin" }, () => {
  const home = tempHome();
  for (const v of ["v22.0.0", "v24.1.0", "v26.0.0"]) {
    mkdirSync(join(home, ".nvm", "versions", "node", v, "bin"), { recursive: true });
    symlinkSync(process.execPath, join(home, ".nvm", "versions", "node", v, "bin", "node"));
  }
  mkdirSync(join(home, ".nvm", "alias"));
  writeFileSync(join(home, ".nvm", "alias", "default"), "24");
  try {
    const script = join(home, "script.sh");
    writeFileSync(script, macScript(), { mode: 0o755 });
    const chosen = spawnSync(script, [], { encoding: "utf8", env: { HOME: home, [CHECK_ENV]: "1" } }).stdout.trim();
    assert.ok(chosen, "a Node is chosen");
    // A fixed path of this computer wins when it has Node 22 or later; otherwise the alias, not the newest.
    if (chosen.startsWith(home)) assert.equal(chosen, join(home, ".nvm", "versions", "node", "v24.1.0", "bin", "node"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("F151-08 (F151-ARC-03): an .ico holding the PNG, with its size", () => {
  const png = Buffer.alloc(40);
  png.writeUInt32BE(192, 16);
  png.writeUInt32BE(192, 20);
  const ico = icoFrom(png);
  assert.deepEqual([...ico.subarray(0, 8)], [0, 0, 1, 0, 1, 0, 192, 192]);
  assert.equal(ico.readUInt32LE(14), 40);
  assert.equal(ico.readUInt32LE(18), 22);
  assert.deepEqual(ico.subarray(22), png);
});

test("F151-08: the Mac application, made, checked by doctor and removed after tccutil reset (S151-08)", posixOnly, () => {
  const home = tempHome();
  try {
    const { calls, run } = recorder((command) => ({ status: command === "sips" ? 1 : 0, stdout: "/opt/node\n" }));
    const e: IconEnv = { home, platform: "darwin", env: {}, run };
    const made = makeIcon(home, e);
    const app = join(home, "Applications", "AIgentrica.app");
    assert.deepEqual(made, { made: app });
    assert.equal(readFileSync(join(app, "Contents", "Info.plist"), "utf8"), infoPlist());
    const script = join(app, "Contents", "MacOS", "aigentrica");
    assert.equal(readFileSync(script, "utf8"), macScript());
    assert.ok(statSync(script).mode & 0o100);

    assert.deepEqual(iconCheck(home, e), { ok: true, text: T.doctor.iconOk(app, "/opt/node") });
    assert.deepEqual(calls.at(-1)?.env, { HOME: home, [CHECK_ENV]: "1" });
    // CR-151-01: an icon made in the other language is not «another version».
    for (const texts of Object.values(TEXTS)) {
      writeFileSync(script, macScript(texts.cli.iconNoNode), { mode: 0o755 });
      assert.equal(iconCheck(home, e)?.ok, true);
    }
    writeFileSync(script, "#!/bin/bash\n", { mode: 0o755 });
    assert.deepEqual(iconCheck(home, e), { ok: false, text: T.doctor.iconBroken(app, T.doctor.iconOld) });
    const resets = () => calls.filter(({ command }) => command === "tccutil").map(({ args }) => args.at(-1));
    makeIcon(home, e);
    assert.deepEqual(resets(), [], "made again with the same id, macOS keeps the permissions");
    // F161-ARC-04: over an icon of 2.19.0 the old id goes, with its permissions.
    writeFileSync(join(app, "Contents", "Info.plist"), infoPlist().replace(BUNDLE_ID, OLD_BUNDLE_ID));
    makeIcon(home, e);
    assert.deepEqual(resets(), [OLD_BUNDLE_ID]);
    assert.equal(readFileSync(join(app, "Contents", "Info.plist"), "utf8"), infoPlist());
    rmSync(join(home, ".aigentrica", "launcher", "start.mjs"));
    assert.deepEqual(iconCheck(home, e), { ok: false, text: T.doctor.iconBroken(app, T.doctor.iconNoLauncher) });

    let existedAtReset = false;
    const removal = recorder((command) => ((existedAtReset ||= command === "tccutil" && existsSync(app)), { status: 0, stdout: "" }));
    assert.equal(removeIcon(home, { ...e, run: removal.run }), app);
    assert.deepEqual(removal.calls[0], { command: "tccutil", args: ["reset", "All", BUNDLE_ID] });
    assert.ok(existedAtReset, "tccutil reset runs while the application is still there");
    assert.ok(!existsSync(app));
    assert.equal(removeIcon(home, e), null);
    assert.equal(iconCheck(home, e), null);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("F151-08: no icon without the launcher, nor on Linux", () => {
  const home = tempHome(false);
  try {
    const { run } = recorder();
    assert.deepEqual(makeIcon(home, { home, platform: "darwin", env: {}, run }), { problem: T.cli.iconNoLauncher });
    assert.deepEqual(makeIcon(home, { home, platform: "linux", env: {}, run }), { problem: T.cli.iconUnsupported });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("F151-08: the Windows shortcut, minimised, to node.exe with start.mjs, values never in the command", () => {
  const home = tempHome();
  try {
    const { calls, run } = recorder((_, args) => ({ status: 0, stdout: args.at(-1)?.includes("ToBase64String") ? `${Buffer.from("C:\\Zoë\\node.exe").toString("base64")}\r\n` : "" }));
    // ProgramFiles without Node: on Windows the real one would be found.
    const e: IconEnv = { home, platform: "win32", env: { APPDATA: join(home, "Roaming"), ProgramFiles: join(home, "Programs"), SystemRoot: "D:\\Win" }, run };
    const made = makeIcon(home, e);
    assert.ok("made" in made && made.unstable, "no stable Node on this computer: the one in use, said");
    // SEC-151-01: PowerShell by its full path, never looked up in the current folder.
    const call = calls.find((c) => c.command === "D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    assert.ok(call?.env);
    assert.match(call.args.at(-1) ?? "", /\$l\.WindowStyle = 7/);
    assert.ok(!(call.args.at(-1) ?? "").includes(home), "paths go in variables");
    assert.equal(call.env.AIGENTRICA_ARGS, `"${join(home, ".aigentrica", "launcher", "start.mjs")}" panel --window`);
    assert.equal(call.env.AIGENTRICA_DIR, home);
    const ico = readFileSync(join(home, ".aigentrica", "icon.ico"));
    assert.deepEqual([...ico.subarray(0, 6)], [0, 0, 1, 0, 1, 0]);

    // doctor reads the shortcut's Node; this test creates no real .lnk, so it makes one to find.
    const link = iconPath(e) as string;
    mkdirSync(join(link, ".."), { recursive: true });
    writeFileSync(link, "");
    assert.deepEqual(iconCheck(home, e, () => ({ execPath: "C:\\node\\node.exe", version: "24.1.0" })), { ok: true, text: T.doctor.iconOk(link, "C:\\Zoë\\node.exe") });
    assert.deepEqual(iconCheck(home, e, () => ({ execPath: "C:\\node\\node.exe", version: "20.1.0" })), { ok: false, text: T.doctor.iconBroken(link, T.doctor.iconNode("C:\\Zoë\\node.exe")) });
    assert.equal(removeIcon(home, e), link);
    assert.ok(!existsSync(link) && !existsSync(join(home, ".aigentrica", "icon.ico")));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("F161-QA-04: a real Windows shortcut to a Node in an accented folder works for doctor", { skip: process.platform !== "win32" }, () => {
  const home = join(realpathSync.native(tempHome()), "Zoë");
  try {
    const e: IconEnv = { ...realIcon(home), env: { ...process.env, APPDATA: join(home, "Roaming") } };
    const link = iconPath(e) as string;
    const node = join(home, "node.exe");
    for (const dir of [join(link, ".."), join(home, ".aigentrica", "launcher")]) mkdirSync(dir, { recursive: true });
    writeFileSync(join(home, ".aigentrica", "launcher", "start.mjs"), "");
    copyFileSync(process.execPath, node);
    powershell(e, "$l = (New-Object -ComObject WScript.Shell).CreateShortcut($env:AIGENTRICA_LINK); $l.TargetPath = $env:AIGENTRICA_NODE; $l.Save()", { LINK: link, NODE: node });
    assert.deepEqual(iconCheck(home, e), { ok: true, text: T.doctor.iconOk(link, node) });
  } finally {
    rmSync(join(home, ".."), { recursive: true, force: true });
  }
});

test("F151-08 (F151-04): a window of its own only with a Chromium default browser", async () => {
  const mac = (path: string) => chromiumDefault({ platform: "darwin", run: () => ({ status: 0, stdout: `${path}\n` }) });
  assert.equal(mac("/Applications/Google Chrome.app"), "/Applications/Google Chrome.app");
  assert.equal(mac("/Applications/Brave Browser.app"), "/Applications/Brave Browser.app");
  assert.equal(mac("/Applications/Microsoft Edge Beta.app"), "/Applications/Microsoft Edge Beta.app");
  assert.equal(mac("/Applications/Safari.app"), null);
  assert.equal(mac("/Applications/Firefox.app"), null);

  const win = (progId: string, command: string) =>
    chromiumDefault({
      platform: "win32",
      env: { SystemRoot: "C:\\Windows" },
      // SEC-151-01: reg by its full path; by name it answers nothing.
      run: (program, args) => ({
        status: 0,
        stdout: program !== "C:\\Windows\\System32\\reg.exe" ? "" : args.includes("ProgId") ? `\r\n    ProgId    REG_SZ    ${progId}\r\n` : `\r\n    (Default)    REG_SZ    ${command}\r\n`,
      }),
    });
  assert.equal(win("MSEdgeHTM", '"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe" --single-argument %1'), "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe");
  assert.equal(win("FirefoxURL-308046B0AF4A39CB", '"C:\\Program Files\\Mozilla Firefox\\firefox.exe" -osint -url "%1"'), null);
  assert.equal(chromiumDefault({ platform: "linux", run: () => ({ status: 0, stdout: "" }) }), null);

  const opened: string[] = [];
  const open = windowOpener("/Users/u", async (url) => (opened.push(url), true), { platform: "darwin", run: () => ({ status: 0, stdout: "/Applications/Safari.app" }) });
  assert.equal(await open("http://127.0.0.1:1/?c=x"), true);
  assert.deepEqual(opened, ["http://127.0.0.1:1/?c=x"]);
});

test("SEC-152-01: the icon's window opens in a browser profile of its own, without extensions or sync", () => {
  const flags = ["--disable-extensions", "--disable-sync", "--no-first-run", "--no-default-browser-check"];
  const mac = join("/Users/u", ".aigentrica", "browser", "google-chrome");
  assert.deepEqual(windowCommand("/Applications/Google Chrome.app", "http://127.0.0.1:1/", "/Users/u", "darwin"), {
    command: "open",
    args: ["-na", "/Applications/Google Chrome.app", "--args", "--app=http://127.0.0.1:1/", `--user-data-dir=${mac}`, ...flags],
    profile: mac,
  });
  const win = join("C:\\Users\\u", ".aigentrica", "browser", "msedge");
  assert.deepEqual(windowCommand("C:\\Edge\\msedge.exe", "http://127.0.0.1:1/", "C:\\Users\\u", "win32"), {
    command: "C:\\Edge\\msedge.exe",
    args: ["--app=http://127.0.0.1:1/", `--user-data-dir=${win}`, ...flags],
    profile: win,
  });
});

test("F151-08: panel refuses --icon together with --no-icon", async () => {
  const { runPanel } = await import("./doctor.ts");
  const said: string[] = [];
  assert.equal(await runPanel(["--icon", "--no-icon"], tempHome(false), async () => true, (line) => said.push(line)), 2);
  assert.deepEqual(said, [T.cli.panelUsage]);
});

test("F151-08 (S151-08): a folder macOS does not let the panel read is denied, not missing", { skip: process.platform === "win32" || process.getuid?.() === 0 }, async () => {
  const { resolveProject } = await import("./panel-api.ts");
  const { addProject } = await import("./projects.ts");
  const home = tempHome(false);
  mkdirSync(join(home, ".aigentrica"), { mode: 0o700 });
  const parent = join(home, "closed");
  const root = join(parent, "project");
  mkdirSync(root, { recursive: true });
  try {
    const added = addProject(root, undefined, home);
    assert.ok("added" in added);
    assert.deepEqual(resolveProject(home, added.added.id), { id: added.added.id, name: added.added.name, root: added.added.root, missing: false, denied: false });
    chmodSync(parent, 0o000);
    assert.deepEqual(resolveProject(home, added.added.id), { id: added.added.id, name: added.added.name, root: added.added.root, missing: true, denied: true });
  } finally {
    chmodSync(parent, 0o700);
    rmSync(home, { recursive: true, force: true });
  }
});
