// `node scripts/installer-build.ts <tarball> <folder>` (F161-14): the two files people download to install AIgentrica
// without a terminal, from the tarball release-pack.ts built, whose fingerprint they carry. On macOS it also compiles the
// application's executable for both architectures and signs it locally (without a certificate: Apple silicon does not run
// an executable without at least that). SHA256SUMS.txt holds what the website shows.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { makeIcns } from "../packages/mcp/src/panel-icon.ts";
import { APP, MAC_FILE, macInstaller, macPlist, nodeRelease, WINDOWS_FILE, windowsInstaller, type InstallerInput } from "./installer-lib.ts";
import { TAR } from "./release-lib.ts";

function stop(message: string): never {
  process.stderr.write(`installer-build: ${message}\n`);
  process.exit(1);
}
const run = (command: string, args: string[]) => {
  const result = spawnSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  if (result.status !== 0) stop(`${command} exited with ${result.status ?? result.error?.message}`);
  return result.stdout;
};

const [tarball, folder] = process.argv.slice(2).map((path) => resolve(path));
if (!tarball || !folder) stop("usage: node scripts/installer-build.ts <tarball> <folder>");
const bytes = readFileSync(tarball);
const { name, version } = JSON.parse(run(TAR, ["-xOzf", tarball, "package/package.json"])) as { name: string; version: string };
if (name !== "@aigentrica/mcp") stop(`${tarball} is ${name}`);
const input: InstallerInput = { node: nodeRelease(), version, size: bytes.length, sha512: createHash("sha512").update(bytes).digest("hex") };
mkdirSync(folder, { recursive: true });
writeFileSync(join(folder, WINDOWS_FILE), windowsInstaller(input));
const made = [WINDOWS_FILE];

if (process.platform === "darwin") {
  const temp = mkdtempSync(join(tmpdir(), "aigentrica-installer-"));
  try {
    const contents = join(temp, APP, "Contents");
    const program = join(contents, "MacOS", "installer");
    for (const dir of ["MacOS", "Resources"]) mkdirSync(join(contents, dir), { recursive: true });
    writeFileSync(join(contents, "Info.plist"), macPlist(version));
    writeFileSync(join(contents, "Resources", "installer.sh"), macInstaller(input));
    // The panel's source image: the copy in src/page exists only after a build, which the release job does not do.
    const png = join(import.meta.dirname, "..", "packages", "panel", "public", "icon-512.png");
    if (!makeIcns(join(contents, "Resources", "AIgentrica.icns"), (command, args) => spawnSync(command, args, { encoding: "utf8" }), png)) stop("the icon was not made");
    // Older than Node's minimum on purpose: on such a Mac the installer still starts, and says what is missing.
    run("clang", ["-Os", "-Wall", "-Werror", "-arch", "arm64", "-arch", "x86_64", "-mmacosx-version-min=11.0", "-o", program, join(import.meta.dirname, "..", "installer", "launcher.c")]);
    run("codesign", ["--force", "--sign", "-", join(temp, APP)]);
    run("codesign", ["--verify", "--strict", join(temp, APP)]);
    // Without extended attributes: they would become a __MACOSX folder for whoever opens the zip with other programs.
    run("ditto", ["-c", "-k", "--norsrc", "--noextattr", "--keepParent", join(temp, APP), join(temp, MAC_FILE)]);
    copyFileSync(join(temp, MAC_FILE), join(folder, MAC_FILE));
    made.unshift(MAC_FILE);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
} else process.stderr.write(`installer-build: ${MAC_FILE} is made only on macOS\n`);

writeFileSync(join(folder, "SHA256SUMS.txt"), made.map((file) => `${createHash("sha256").update(readFileSync(join(folder, file))).digest("hex")}  ${file}\n`).join(""));
process.stdout.write(made.map((file) => `${join(folder, file)}\n`).join(""));
