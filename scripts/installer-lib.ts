// The two installer files (F161-14), pure parts of scripts/installer-build.ts: the templates of installer/ filled with
// the version of Node, the fingerprints, the paths of Node to look at (the same as launcher-install.ts) and the texts of
// both languages. A mark without a value, or a value without its mark, stops the build.
import { readFileSync } from "node:fs";
import { join, win32 } from "node:path";
import { MIN_NPM, REGISTRY } from "../packages/mcp/src/launcher/contract.ts";
import { nodeCandidates } from "../packages/mcp/src/launcher-install.ts";
import { safeNode } from "../packages/mcp/src/safe-node.ts";
import { macPick, shq } from "../packages/mcp/src/panel-icon.ts";
import { TEXTS, type Lang, type Texts } from "../packages/mcp/src/texts/index.ts";

const FOLDER = join(import.meta.dirname, "..", "installer");
export const APP = "AIgentrica Installer.app";
/** Without spaces, which GitHub would change in a release (F161-13). */
export const MAC_FILE = "AIgentrica-Installer-macOS.zip";
export const WINDOWS_FILE = "AIgentrica-Installer-Windows.cmd";
/** Node 26's binaries say 13.5 (LC_BUILD_VERSION and BUILDING.md of v26.15.1). */
export const MACOS_MINIMUM = "13.5";
/** Windows 10 1809: Claude Code's minimum (code.claude.com/docs/en/setup, 2026-12-26), above Node's; it carries curl.exe and tar.exe. */
export const WINDOWS_BUILD = 17763;
/** On disk after the installation, measured with Node 26.15.1 and AIgentrica 2.19.0: Node without headers, plus one version. */
const DISK_MB = { mac: 200, windows: 160 };

export interface NodeRelease {
  version: string;
  files: Record<"darwin-arm64.tar.xz" | "darwin-x64.tar.xz" | "win-arm64.zip" | "win-x64.zip", { sha256: string; size: number }>;
}
export interface InstallerInput {
  node: NodeRelease;
  /** The npm package this file starts the page from. */
  version: string;
  sha512: string;
  size: number;
  /** For the tests: local copies and other paths of Node. */
  nodeUrl?: string;
  packageUrl?: string;
  protocol?: string;
  macPaths?: string[];
  windowsPaths?: [string, string][];
}

/** The version of Node the files carry; one with known vulnerabilities stops the build (SEC-161-22). */
export function nodeRelease(): NodeRelease {
  const node = JSON.parse(readFileSync(join(FOLDER, "node.json"), "utf8")) as NodeRelease;
  if (!safeNode(node.version)) throw new Error(`installer: Node ${node.version} is below the safe minimum (SAFE_NODE)`);
  return node;
}

/**
 * JavaScript that prints the version of the Node running it when it fits, otherwise an empty line: the criteria of
 * `stableNode`. Without quotes, which bash and Windows PowerShell pass in two different ways.
 */
export const NODE_FITS =
  "(()=>{const p=require(`path`),d=p.dirname(process.execPath),[a,b,c]=" +
  `[${MIN_NPM.split(".").join(",")}]` +
  ",v=process.versions.node;try{const n=require(p.join(d,...(process.platform===`win32`?[]:[`..`,`lib`]),`node_modules`,`npm`,`package.json`)).version.split(`.`).map(Number);" +
  "return Number(v.split(`.`)[0])>=22&&(n[0]-a||n[1]-b||n[2]-c)>=0?v:``}catch(e){return ``}})()";

/** A text in single quotes for PowerShell, which takes the curly ones as quotes too. */
export const psq = (text: string) => `'${text.replace(/['‘’‚‛]/g, "$&$&")}'`;

/** The texts by name, with the values known only on the user's computer left as {mb}, {site} and {version}. */
function messages(t: Texts["installer"], system: "mac" | "windows", input: InstallerInput): Record<string, string> {
  const numbers = { node: input.node.version, nodeMb: "{mb}", packageMb: String(Math.round(input.size / 1e6)), diskMb: String(DISK_MB[system]) };
  const last = system === "mac" ? t.page : `${t.page}\n${t.pressOk}`;
  const both = {
    confirmNode: t.confirmNode(numbers, last),
    confirmReplace: t.confirmReplace(numbers, "{version}", last),
    confirmOnly: t.confirmOnly(numbers, "{version}", last),
    network: t.network("{site}"),
    mismatch: t.mismatch("{site}"),
    disk: t.disk,
    busy: t.busy,
    noPage: t.noPage,
  };
  if (system === "mac") return { ...both, cancel: t.cancel, download: t.download, close: t.close, retry: t.retry, waiting: t.waiting, root: t.root, oldSystem: t.oldSystem("macOS", MACOS_MINIMUM, "{version}") };
  return {
    ...both,
    keepOpen: t.keepOpen,
    gettingNode: t.gettingNode("{mb}"),
    gettingPackage: t.gettingPackage(numbers.packageMb),
    checking: t.checking,
    checked: t.checked,
    extracting: t.extracting,
    opening: t.opening,
    nodeInUse: t.nodeInUse,
    admin: t.admin,
    oldSystem: t.oldSystem("Windows", t.windowsMinimum, "{version}"),
  };
}

export function fill(template: string, values: Record<string, string>): string {
  const used = new Set<string>();
  const text = template.replace(/@@([A-Z0-9_]+)@@/g, (_, name: string) => {
    const value = values[name];
    if (value === undefined) throw new Error(`installer: no value for ${name}`);
    used.add(name);
    return value;
  });
  for (const name of Object.keys(values)) if (!used.has(name)) throw new Error(`installer: ${name} is not in the template`);
  return text;
}

const mb = (bytes: number) => String(Math.round(bytes / 1e6));

function common(input: InstallerInput, quote: (text: string) => string, arm: keyof NodeRelease["files"], x64: keyof NodeRelease["files"]): Record<string, string> {
  const { node, version } = input;
  if (![node.version, version].every((v) => /^\d+\.\d+\.\d+$/.test(v)) || !/^[0-9a-f]{128}$/.test(input.sha512)) throw new Error("installer: wrong versions or fingerprint of the package");
  for (const name of [arm, x64]) if (!/^[0-9a-f]{64}$/.test(node.files[name].sha256)) throw new Error(`installer: wrong fingerprint of ${name}`);
  return {
    NODE_VERSION: quote(node.version),
    NODE_URL: quote(input.nodeUrl ?? "https://nodejs.org/dist"),
    PACKAGE_URL: quote(input.packageUrl ?? `${REGISTRY}@aigentrica/mcp/-/mcp-${version}.tgz`),
    PACKAGE_SHA512: quote(input.sha512),
    PROTOCOL: quote(input.protocol ?? "https"),
    NODE_SHA256_ARM64: quote(node.files[arm].sha256),
    NODE_SHA256_X64: quote(node.files[x64].sha256),
    NODE_MB_ARM64: quote(mb(node.files[arm].size)),
    NODE_MB_X64: quote(mb(node.files[x64].size)),
    NODE_FITS: quote(NODE_FITS),
  };
}

export function macInstaller(input: InstallerInput): string {
  const texts = (lang: Lang) => Object.entries(messages(TEXTS[lang].installer, "mac", input)).map(([name, text]) => `  MSG_${name.toUpperCase()}=${shq(text)}`).join("\n");
  return fill(readFileSync(join(FOLDER, "macos.sh"), "utf8"), {
    ...common(input, shq, "darwin-arm64.tar.xz", "darwin-x64.tar.xz"),
    TEXTS_IT: texts("it"),
    TEXTS_EN: texts("en"),
    PICK: macPick(input.macPaths),
    MACOS_MINIMUM,
  });
}

/** The variable and the path under it of each candidate: a variable that is not set leaves its candidate out. */
export function windowsCandidates(): [string, string][] {
  const names = ["LOCALAPPDATA", "FNM_DIR", "APPDATA", "NVM_SYMLINK", "ProgramFiles"];
  const paths = nodeCandidates("win32", Object.fromEntries(names.map((name) => [name, `<${name}>`])), "<USERPROFILE>");
  return paths.map((path) => {
    const [root, ...rest] = path.split("\\");
    return [root!.slice(1, -1), win32.join(...rest)];
  });
}

/** With the line endings cmd needs to read its part. */
export function windowsInstaller(input: InstallerInput): string {
  const texts = (lang: Lang) => Object.entries(messages(TEXTS[lang].installer, "windows", input)).map(([name, text]) => `  ${name} = ${psq(text)}`).join("\n");
  // The first candidate, AIgentrica's own copy, is looked at apart: it may have to be replaced.
  const candidates = input.windowsPaths ?? windowsCandidates().slice(1);
  return fill(readFileSync(join(FOLDER, "windows.cmd"), "utf8"), {
    ...common(input, psq, "win-arm64.zip", "win-x64.zip"),
    TEXTS_IT: texts("it"),
    TEXTS_EN: texts("en"),
    // The leading comma keeps a list of one pair a list of pairs.
    CANDIDATES: `@(${candidates.map((pair) => `,@(${pair.map(psq).join(", ")})`).join("; ")})`,
    WINDOWS_BUILD: String(WINDOWS_BUILD),
  }).replaceAll("\n", "\r\n");
}

export function macPlist(version: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleExecutable</key><string>installer</string>
  <key>CFBundleIdentifier</key><string>com.github.flgisimone.aigentrica.installer</string>
  <key>CFBundleName</key><string>AIgentrica Installer</string>
  <key>CFBundleIconFile</key><string>AIgentrica</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
  <key>CFBundleVersion</key><string>${version}</string>
  <key>LSUIElement</key><true/>
</dict></plist>
`;
}
