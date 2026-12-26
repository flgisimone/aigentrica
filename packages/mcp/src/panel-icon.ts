// F151-08: the icon that starts the panel and opens it, even with Claude Code closed. `panel --icon` makes it once,
// `panel --no-icon` removes it; the icon runs `~/.aigentrica/launcher/start.mjs panel --window`, which opens the page in
// a window of its own with a Chromium default browser (F151-04). macOS: an unsigned application in ~/Applications, whose
// bash script chooses Node at every click (F151-ARC-04). Windows: a minimised shortcut in the Start menu to the stable
// node.exe (F151-02). Neither holds a token, an address or a version; the Mac script not even the account (S151-06).
import { spawn, spawnSync, type SpawnSyncReturns } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, posix, win32 } from "node:path";
import { launcherPaths } from "./launcher/files.ts";
import { nodeCandidates, probeNode, stableNode } from "./launcher-install.ts";
import { startScript } from "./via-launcher.ts";
import { T, TEXTS } from "./texts/index.ts";

/** The Mac application's id: `tccutil reset` takes it (S151-08). */
export const BUNDLE_ID = "com.github.flgisimone.aigentrica.panel";
/**
 * The id up to 2.19.0. macOS remembers by id and place that an application started under Rosetta, and that choice wins
 * over LSArchitecturePriority: with the old id an icon made again would stay there (F161-ARC-04).
 */
export const OLD_BUNDLE_ID = "com.github.flgisimone.aigentrica";
/** The variable that makes the Mac script print the Node it chose, for `doctor`, instead of opening the panel. */
export const CHECK_ENV = "AIGENTRICA_ICON_CHECK";
const PAGE = join(import.meta.dirname, "page");

export type Run = (command: string, args: string[], env?: NodeJS.ProcessEnv) => Pick<SpawnSyncReturns<string>, "status" | "stdout">;
const runFor = (timeout?: number): Run => (command, args, env) =>
  spawnSync(command, args, { encoding: "utf8", windowsHide: true, ...(timeout ? { timeout } : {}), ...(env ? { env: { ...process.env, ...env } } : {}) });
const run = runFor(30_000);

/**
 * SEC-151-01: a Windows program by its full path in System32, never by name: a program named like it in the current
 * folder would come before the PATH.
 */
const system32 = (env: NodeJS.ProcessEnv, ...path: string[]) => win32.join(env.SystemRoot ?? "C:\\Windows", "System32", ...path);

export interface IconEnv {
  home: string;
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
  run: Run;
}
export const realIcon = (home: string): IconEnv => ({ home, platform: process.platform, env: process.env, run });

/** Where the icon lives; null where there is none (Linux). */
export function iconPath({ home, platform, env }: Pick<IconEnv, "home" | "platform" | "env">): string | null {
  if (platform === "darwin") return posix.join(home, "Applications", "AIgentrica.app");
  if (platform === "win32") return win32.join(env.APPDATA ?? win32.join(home, "AppData", "Roaming"), "Microsoft", "Windows", "Start Menu", "Programs", "AIgentrica.lnk");
  return null;
}

/** A word for bash, in single quotes. */
export const shq = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

/**
 * The bash function `pick`, which prints the first Node its companion `ok` accepts: the fixed paths of `nodeCandidates`,
 * then nvm's default alias, then the newest nvm has; written with $HOME, never with the account's folder (S151-06), and
 * never from the PATH. The installer for macOS uses it too (scripts/installer-lib.ts).
 * ponytail: AIgentrica's own Node comes first even below the safe minimum, unlike in stableNode: the version numbers
 * would make every icon «old» at each change; doctor and the panel say it.
 */
export function macPick(paths = nodeCandidates("darwin", {}, "$HOME")): string {
  return `pick() {
  for n in ${paths.map((path) => `"${path}"`).join(" ")}; do ok "$n" && { echo "$n"; return; }; done
  dir="$HOME/.nvm/versions/node"; want=$(cat "$HOME/.nvm/alias/default" 2>/dev/null); want=\${want#v}; first=""
  for v in $(ls "$dir" 2>/dev/null | sort -t. -k1.2,1nr -k2,2nr -k3,3nr); do
    ok "$dir/$v/bin/node" || continue
    [ -z "$first" ] && first="$dir/$v/bin/node"
    case "$v" in "v$want"|"v$want".*) [ -n "$want" ] && { echo "$dir/$v/bin/node"; return; };; esac
  done
  echo "$first"
}`;
}

/** The Mac application's script: Node 22 or later, chosen by `macPick` at every click. */
export function macScript(noNode = T.cli.iconNoNode): string {
  const alert = (message: string) => `osascript -e 'on run argv' -e 'display alert (item 1 of argv) message (item 2 of argv) as critical' -e 'end run' AIgentrica ${message} >/dev/null`;
  return `#!/bin/bash
# AIgentrica: starts the panel and opens it. Made by \`aigentrica-mcp panel --icon\`, removed by \`aigentrica-mcp panel --no-icon\`.
ok() { [ -x "$1" ] && [ "$("$1" -p 'Number(process.versions.node.split(".")[0]) >= 22' 2>/dev/null)" = true ]; }
${macPick()}
node=$(pick)
[ -n "$${CHECK_ENV}" ] && { echo "$node"; exit 0; }
[ -z "$node" ] && { ${alert(shq(noNode))}; exit 1; }
cd "$HOME" || exit 1
err=$("$node" "$HOME/.aigentrica/launcher/start.mjs" panel --window 2>&1 >/dev/null) || ${alert('"$err"')}
`;
}

/**
 * F161-ARC-04: without LSArchitecturePriority macOS takes an application that is only a script for an Intel one and starts
 * it under Rosetta, even on Apple silicon (SEC-161-25).
 */
export function infoPlist(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleExecutable</key><string>aigentrica</string>
  <key>CFBundleIdentifier</key><string>${BUNDLE_ID}</string>
  <key>CFBundleName</key><string>AIgentrica</string>
  <key>CFBundleIconFile</key><string>AIgentrica</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1</string>
  <key>LSUIElement</key><true/>
  <key>LSArchitecturePriority</key><array><string>arm64</string><string>x86_64</string></array>
</dict></plist>
`;
}

/** An .ico holding one PNG, as Windows reads since Vista (F151-ARC-03): no converter needed. */
export function icoFrom(png: Buffer): Buffer {
  const head = Buffer.alloc(22);
  const side = (offset: number) => Math.min(png.readUInt32BE(offset), 256) % 256; // 0 means 256
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(1, 4);
  head.writeUInt8(side(16), 6);
  head.writeUInt8(side(20), 7);
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}

/** The .icns from the package's PNG, with the system's sips and iconutil; false if they fail (the app keeps a plain icon). */
export function makeIcns(to: string, run: Run): boolean {
  const set = join(mkdtempSync(join(tmpdir(), "aigentrica-icon-")), "AIgentrica.iconset");
  try {
    mkdirSync(set);
    const png = join(PAGE, "icon-512.png");
    for (const size of [16, 32, 128, 256]) {
      for (const [scale, name] of [[1, `icon_${size}x${size}.png`], [2, `icon_${size}x${size}@2x.png`]] as const) {
        if (run("sips", ["-z", String(size * scale), String(size * scale), png, "--out", join(set, name)]).status !== 0) return false;
      }
    }
    return run("iconutil", ["-c", "icns", set, "-o", to]).status === 0;
  } finally {
    rmSync(join(set, ".."), { recursive: true, force: true });
  }
}

/** PowerShell with its values in variables, never in the command: paths with quotes cannot break it. */
export const powershell = (e: IconEnv, script: string, values: Record<string, string>) =>
  e.run(system32(e.env, "WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoProfile", "-NonInteractive", "-Command", script], Object.fromEntries(Object.entries(values).map(([k, v]) => [`AIGENTRICA_${k}`, v])));

export type IconResult = { made: string; unstable?: string } | { problem: string };

/**
 * Makes the icon, or makes it again over the old one (on the Mac the same bundle, so macOS keeps its permissions; one with
 * the old id loses them, and macOS asks once more).
 */
export function makeIcon(home: string, e: IconEnv = realIcon(home)): IconResult {
  const path = iconPath(e);
  if (!path) return { problem: T.cli.iconUnsupported };
  const start = startScript(launcherPaths(home));
  if (!existsSync(start)) return { problem: T.cli.iconNoLauncher };
  if (e.platform === "darwin") {
    const contents = join(path, "Contents");
    const plist = join(contents, "Info.plist");
    if (existsSync(plist) && readFileSync(plist, "utf8").includes(`<string>${OLD_BUNDLE_ID}</string>`)) e.run("tccutil", ["reset", "All", OLD_BUNDLE_ID]);
    mkdirSync(join(contents, "MacOS"), { recursive: true });
    mkdirSync(join(contents, "Resources"), { recursive: true });
    writeFileSync(plist, infoPlist());
    writeFileSync(join(contents, "MacOS", "aigentrica"), macScript(), { mode: 0o755 });
    makeIcns(join(contents, "Resources", "AIgentrica.icns"), e.run);
    return { made: path };
  }
  const { node, stable } = stableNode({ platform: e.platform, env: e.env, home });
  const ico = join(launcherPaths(home).root, "icon.ico");
  writeFileSync(ico, icoFrom(readFileSync(join(PAGE, "icon-192.png"))));
  const made = powershell(
    e,
    "$l = (New-Object -ComObject WScript.Shell).CreateShortcut($env:AIGENTRICA_LINK); $l.TargetPath = $env:AIGENTRICA_NODE; $l.Arguments = $env:AIGENTRICA_ARGS; $l.WorkingDirectory = $env:AIGENTRICA_DIR; $l.IconLocation = $env:AIGENTRICA_ICON; $l.WindowStyle = 7; $l.Description = 'AIgentrica'; $l.Save()",
    { LINK: path, NODE: node, ARGS: `"${start}" panel --window`, DIR: home, ICON: ico },
  );
  if (made.status !== 0) return { problem: T.cli.iconFailed };
  return stable ? { made: path } : { made: path, unstable: node };
}

/** Removes the icon; on the Mac first the permission for protected folders, while macOS still knows the app (S151-08). */
export function removeIcon(home: string, e: IconEnv = realIcon(home)): string | null {
  const path = iconPath(e);
  if (!path || !existsSync(path)) return null;
  if (e.platform === "darwin") for (const id of [BUNDLE_ID, OLD_BUNDLE_ID]) e.run("tccutil", ["reset", "All", id]);
  rmSync(path, { recursive: true, force: true });
  if (e.platform === "win32") rmSync(join(launcherPaths(home).root, "icon.ico"), { force: true });
  return path;
}

/** `doctor`: nothing without an icon; otherwise ok, or what breaks it (F151-08). */
export function iconCheck(home: string, e: IconEnv = realIcon(home), probe = probeNode): { ok: boolean; text: string } | null {
  const path = iconPath(e);
  if (!path || !existsSync(path)) return null;
  const broken = (why: string) => ({ ok: false, text: T.doctor.iconBroken(path, why) });
  if (!existsSync(startScript(launcherPaths(home)))) return broken(T.doctor.iconNoLauncher);
  if (e.platform === "darwin") {
    const script = join(path, "Contents", "MacOS", "aigentrica");
    try {
      if (!(statSync(script).mode & 0o100)) return broken(T.doctor.iconOld);
      // CR-151-01: the script holds one text in the language of `panel --icon`, which may not be doctor's.
      const text = readFileSync(script, "utf8");
      if (!Object.values(TEXTS).some((texts) => text === macScript(texts.cli.iconNoNode))) return broken(T.doctor.iconOld);
    } catch {
      return broken(T.doctor.iconOld);
    }
    const node = e.run(script, [], { HOME: home, [CHECK_ENV]: "1" }).stdout?.trim();
    return node ? { ok: true, text: T.doctor.iconOk(path, node) } : broken(T.cli.iconNoNode);
  }
  // In base64: PowerShell writes with the console's characters, and an accented user's name would not come back (F161-QA-04).
  const read = powershell(e, "$l = (New-Object -ComObject WScript.Shell).CreateShortcut($env:AIGENTRICA_LINK); [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($l.TargetPath))", { LINK: path });
  const node = Buffer.from(read.stdout ?? "", "base64").toString("utf8");
  const version = node ? probe(node)?.version : undefined;
  if (!version || Number(version.split(".")[0]) < 22) return broken(T.doctor.iconNode(node));
  return { ok: true, text: T.doctor.iconOk(path, node) };
}

const CHROMIUM_APP = /^(Google Chrome|Microsoft Edge|Brave Browser|Chromium)( [\w ]+)?\.app$/;
const CHROMIUM_EXE = /^(chrome|msedge|brave|chromium)\.exe$/i;

/** The default browser's application (Mac) or program (Windows), when it is a Chromium one that takes `--app`. */
export function chromiumDefault(e: Pick<IconEnv, "platform" | "run"> & { env?: NodeJS.ProcessEnv }): string | null {
  if (e.platform === "darwin") {
    // NSWorkspace, read without permissions (F151-02).
    const app = e.run("osascript", ["-l", "JavaScript", "-e", 'ObjC.import("AppKit"); $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString("http://127.0.0.1")).path.js']).stdout?.trim() ?? "";
    return CHROMIUM_APP.test(basename(app)) ? app : null;
  }
  if (e.platform === "win32") {
    const reg = system32(e.env ?? process.env, "reg.exe");
    const choice = e.run(reg, ["query", "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice", "/v", "ProgId"]).stdout ?? "";
    const progId = /ProgId\s+REG_SZ\s+(\S+)/.exec(choice)?.[1];
    if (!progId) return null;
    const command = e.run(reg, ["query", `HKCR\\${progId}\\shell\\open\\command`, "/ve"]).stdout ?? "";
    const exe = /REG_SZ\s+"([^"]+)"/.exec(command)?.[1];
    return exe && CHROMIUM_EXE.test(win32.basename(exe)) ? exe : null;
  }
  return null;
}

/**
 * SEC-152-01 (F153-04): the icon's window has a browser profile of its own, without extensions or sync, because an extension
 * that reads every site could use the terminal. One folder per browser: a profile does not pass from one to another. It
 * goes away with ~/.aigentrica (PRIV-153-03).
 */
export function windowCommand(browser: string, url: string, home: string, platform: NodeJS.Platform): { command: string; args: string[]; profile: string } {
  const name = (platform === "win32" ? win32.basename(browser, ".exe") : posix.basename(browser, ".app")).toLowerCase().replace(/\W+/g, "-");
  const profile = join(home, ".aigentrica", "browser", name);
  const args = [`--app=${url}`, `--user-data-dir=${profile}`, "--disable-extensions", "--disable-sync", "--no-first-run", "--no-default-browser-check"];
  return platform === "darwin" ? { command: "open", args: ["-na", browser, "--args", ...args], profile } : { command: browser, args, profile };
}

/**
 * The icon's opener: a window of its own (`--app`) with a Chromium default browser, otherwise `fallback` (the tab of
 * today, Safari too). True once the browser started.
 */
export function windowOpener(home: string, fallback: (url: string) => Promise<boolean>, e: Pick<IconEnv, "platform" | "run"> & { env?: NodeJS.ProcessEnv } = { platform: process.platform, run }) {
  return (url: string): Promise<boolean> => {
    const browser = chromiumDefault(e);
    if (!browser) return fallback(url);
    const { command, args, profile } = windowCommand(browser, url, home, e.platform);
    return new Promise((resolve) => {
      try {
        mkdirSync(profile, { recursive: true, mode: 0o700 });
        const child = spawn(command, args, { stdio: "ignore", detached: true });
        child.once("error", () => resolve(false));
        child.once("spawn", () => resolve(true));
        child.unref();
      } catch {
        resolve(false);
      }
    });
  };
}

/**
 * F151-ARC-02: the icon has no terminal, so on Windows its errors are shown in a window (the Mac script shows them
 * itself, with osascript). Elsewhere the error stays on stderr. No time limit: the window stays until it is read (CR-151-02).
 */
export function alertWindow(text: string, e: IconEnv = { ...realIcon(""), run: runFor() }): void {
  if (e.platform === "win32") powershell(e, "Add-Type -AssemblyName PresentationFramework; [void][System.Windows.MessageBox]::Show($env:AIGENTRICA_TEXT, 'AIgentrica')", { TEXT: text });
}
