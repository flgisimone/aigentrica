import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, constants, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { MIN_NPM } from "../packages/mcp/src/launcher/contract.ts";
import { fill, macInstaller, macPlist, NODE_FITS, nodeRelease, psq, windowsCandidates, windowsInstaller, type InstallerInput } from "./installer-lib.ts";

const input = (more: Partial<InstallerInput> = {}): InstallerInput => ({ node: nodeRelease(), version: "2.20.0", sha512: "ab".repeat(64), size: 7_900_000, ...more });

test("F161-14: fill stops at a mark without a value and at a value without a mark", () => {
  assert.equal(fill("a @@X@@ b", { X: "$&" }), "a $& b");
  assert.throws(() => fill("@@X@@", {}), /no value for X/);
  assert.throws(() => fill("", { X: "" }), /X is not in the template/);
});

test("F161-14: both files carry the versions, the fingerprints and the texts of both languages, over https only", () => {
  const node = nodeRelease();
  for (const [text, arm, x64] of [
    [macInstaller(input()), "darwin-arm64.tar.xz", "darwin-x64.tar.xz"],
    [windowsInstaller(input()), "win-arm64.zip", "win-x64.zip"],
  ] as const) {
    assert.ok(text.includes(node.files[arm].sha256) && text.includes(node.files[x64].sha256) && text.includes("ab".repeat(64)));
    assert.ok(text.includes("'https://registry.npmjs.org/@aigentrica/mcp/-/mcp-2.20.0.tgz'") && text.includes("'https://nodejs.org/dist'"));
    assert.match(text, /PROTOCOL ?= ?'https'/i);
    assert.ok(text.includes("premi «Installa»") && text.includes("press “Install”") && text.includes("circa 8 MB") && text.includes("Sigstore"));
    assert.doesNotMatch(text, /@@|undefined|http:\/\/(?!www\.apple)/);
    // SEC-161-24, SEC-161-26: no protection of the system is touched, no administrator is asked for.
    assert.doesNotMatch(text, /quarantine|xattr|spctl|setx|Set-ExecutionPolicy|RunAs|administrator privileges|sudo -|npm install/i);
  }
});

test("F161-14: a wrong fingerprint or version never reaches a file", () => {
  assert.throws(() => macInstaller(input({ sha512: "ab" })), /fingerprint of the package/);
  assert.throws(() => windowsInstaller(input({ version: "2.20.0'; calc" })), /versions/);
  const node = nodeRelease();
  assert.throws(() => macInstaller(input({ node: { ...node, files: { ...node.files, "darwin-x64.tar.xz": { sha256: "", size: 1 } } } })), /darwin-x64/);
});

test("F161-14: installer.sh is valid bash and Info.plist holds the version", { skip: process.platform === "win32" }, () => {
  const run = spawnSync("bash", ["-n"], { input: macInstaller(input()), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.match(macPlist("2.20.0"), /<string>2\.20\.0<\/string>/);
});

test("SEC-161-30: the Windows file has CRLF, leaves its folder first and starts programs by their full path", () => {
  const text = windowsInstaller(input());
  assert.doesNotMatch(text, /[^\r]\n/);
  const cmd = text.slice(0, text.lastIndexOf("#PS#")).split("\r\n").filter((line) => !line.startsWith("rem "));
  assert.ok(cmd.indexOf('set "NoDefaultCurrentDirectoryInExePath=1"') < cmd.findIndex((line) => line.includes("powershell.exe")));
  assert.ok(cmd.indexOf('cd /d "%SystemRoot%\\System32"') < cmd.findIndex((line) => line.includes("powershell.exe")));
  assert.ok(cmd.some((line) => line.startsWith('"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"')));
  // cmd reads its part in the computer's old encoding.
  assert.match(cmd.join("\n"), /^[\x20-\x7e\n]*$/);
  assert.equal(text.split("#PS#").length, 3, "the mark only in the command and before the script");
});

test("F161-14: PowerShell texts keep straight and curly single quotes", () => {
  assert.equal(psq("l'icona ‘x’"), "'l''icona ‘‘x’’'");
});

test("F161-14: the Windows candidates are those of stableNode, by variable", () => {
  assert.deepEqual(windowsCandidates(), [
    ["USERPROFILE", ".aigentrica\\node\\node.exe"],
    ["LOCALAPPDATA", "Volta\\bin\\node.exe"],
    ["FNM_DIR", "aliases\\default\\node.exe"],
    ["APPDATA", "fnm\\aliases\\default\\node.exe"],
    ["NVM_SYMLINK", "node.exe"],
    ["ProgramFiles", "nodejs\\node.exe"],
  ]);
});

test("SEC-150-13: NODE_FITS accepts a Node with an npm that can verify a download, without quotes in it", () => {
  assert.doesNotMatch(NODE_FITS, /['"$\\]/);
  const dir = mkdtempSync(join(tmpdir(), "aigentrica-fits-"));
  try {
    const windows = process.platform === "win32";
    const exe = windows ? join(dir, "node.exe") : join(dir, "bin", "node");
    const npm = join(dir, ...(windows ? [] : ["lib"]), "node_modules", "npm");
    mkdirSync(join(dir, "bin"));
    mkdirSync(npm, { recursive: true });
    cpSync(process.execPath, exe, { mode: constants.COPYFILE_FICLONE });
    const ask = () => spawnSync(exe, ["-p", NODE_FITS], { encoding: "utf8" }).stdout.trim();
    assert.equal(ask(), "", "no npm");
    for (const [version, fits] of [["10.9.9", false], ["11.11.9", false], [MIN_NPM, true], ["12.0.0", true]] as const) {
      writeFileSync(join(npm, "package.json"), JSON.stringify({ version }));
      assert.equal(ask(), fits ? process.versions.node : "", `npm ${version}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
});
