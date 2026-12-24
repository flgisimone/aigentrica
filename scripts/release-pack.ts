// `node scripts/release-pack.ts [folder]` (F150-07, ADR D5, SEC-150-09): builds the tarball of @aigentrica/mcp with its
// production dependencies bundled, in a release folder outside the workspace, and prints its path; release.yml publishes
// that file and nothing else. Steps: npm pack of the workspace (prepack builds), a copy with bundleDependencies and
// without scripts, the package-lock.json from the repository's lock, npm ci without scripts, npm audit signatures on the
// bundled dependencies, node-pty pruned and checked file by file against scripts/node-pty-files.json (F153-06), npm pack
// of the copy and the check that the bundle is exactly the lock. Any failure stops.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, chmodSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { npmCli } from "../packages/mcp/src/launcher/npm.ts";
import { bundleProblems, lockOf, lockProblem, NODE_PTY, packInfo, prunedFromPty, ptyManifest, ptyMode, ptyProblems, releaseManifest, TAR, type Lock, type PtyFiles } from "./release-lib.ts";

const repo = join(import.meta.dirname, "..");
const workspace = "packages/mcp";
const out = resolve(process.argv[2] ?? mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), "aigentrica-release-")));
const source = join(out, "source");
const folder = join(out, "package");

function stop(message: string): never {
  process.stderr.write(`release-pack: ${message}\n`);
  process.exit(1);
}

// The npm next to this Node, run with it: on Windows «npm» is a .cmd file, which spawn does not start without a shell.
const cli = npmCli(process.execPath);

function npm(args: string[], cwd: string, capture = false): string {
  const result = spawnSync(cli ? process.execPath : "npm", cli ? [cli, ...args] : args, { cwd, encoding: "utf8", stdio: ["ignore", capture ? "pipe" : "inherit", "inherit"], shell: false });
  if (result.status !== 0) stop(`npm ${args.join(" ")} exited with ${result.status ?? result.signal}`);
  return result.stdout ?? "";
}

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;

/** Symbolic links under node_modules, without the .bin folders that npm pack leaves out. */
function linksIn(dir: string, found: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === ".bin") continue;
    const path = join(dir, name);
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) found.push(path.slice(folder.length + 1));
    else if (stat.isDirectory()) linksIn(path, found);
  }
  return found;
}

/** The files under `dir`, relative to it with «/». */
function filesIn(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix + entry.name;
    return entry.isDirectory() ? filesIn(join(dir, entry.name), `${rel}/`) : [rel];
  });
}

mkdirSync(source, { recursive: true });
// 1. The package as today: prepack builds dist, the panel and the copies of agents/ and the rest.
npm(["pack", "-w", "@aigentrica/mcp", "--pack-destination", source], repo);
const packed = readdirSync(source).filter((name) => name.endsWith(".tgz"));
if (packed.length !== 1) stop(`expected one tarball in ${source}, found ${packed.length}`);
const tar = spawnSync(TAR, ["-xzf", join(source, packed[0]!), "-C", out], { stdio: "inherit" });
if (tar.status !== 0) stop("tar could not extract the package");

// 2-3. The release copy and its lock, from the repository's lock that npm run verify tested.
const manifest = readJson(join(folder, "package.json"));
const lock = lockOf(readJson(join(repo, "package-lock.json")) as Lock, workspace);
const stale = lockProblem(lock, manifest);
if (stale) stop(stale);
writeFileSync(join(folder, "package.json"), `${JSON.stringify(releaseManifest(manifest), null, 2)}\n`);
writeFileSync(join(folder, "package-lock.json"), `${JSON.stringify(lock, null, 2)}\n`);
npm(["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], folder);

// 4. Registry signatures of every bundled dependency (T3): the launcher's npm checks them again by name and version.
npm(["audit", "signatures"], folder);

// 4b. node-pty pruned after the signature check, its package.json without scripts, then every kept file against the list
// (SEC-152-09). On a difference the files found are written next to the tarball, to read before updating the list.
const pty = join(folder, NODE_PTY);
for (const path of filesIn(pty)) if (prunedFromPty(path)) rmSync(join(pty, path));
writeFileSync(join(pty, "package.json"), ptyManifest(readJson(join(pty, "package.json"))));
const found: PtyFiles["files"] = {};
for (const path of filesIn(pty).sort()) {
  const file = join(pty, path);
  chmodSync(file, ptyMode(path));
  found[path] = createHash("sha256").update(readFileSync(file)).digest("hex");
}
const expected = readJson(join(repo, "scripts", "node-pty-files.json")) as unknown as PtyFiles;
const ptyVersion = readJson(join(pty, "package.json")).version;
const ptyIssues = ptyProblems(expected, ptyVersion, found);
if (ptyIssues.length > 0) {
  const seen = join(out, "node-pty-files.json");
  writeFileSync(seen, `${JSON.stringify({ version: ptyVersion, files: found }, null, 2)}\n`);
  stop(`node-pty is not the list in scripts/node-pty-files.json (files found in ${seen}):\n  ${ptyIssues.slice(0, 10).join("\n  ")}`);
}

// 5. The tarball, and the check that its bundle is exactly the lock.
const info = packInfo(npm(["pack", "--json", "--ignore-scripts", "--pack-destination", out], folder, true), "@aigentrica/mcp");
if (!info) stop("npm pack --json did not report @aigentrica/mcp");
const problems = bundleProblems({
  lock,
  installed: readJson(join(folder, "node_modules", ".package-lock.json")),
  files: info.files.map((file) => file.path),
  links: linksIn(join(folder, "node_modules")),
  size: info.size,
  pty: Object.keys(expected.files),
});
if (problems.length > 0) stop(`the bundle is not the lock:\n  ${problems.slice(0, 10).join("\n  ")}`);

// 6. spawn-helper as a program in the tarball itself, the copy every installation gets (F152-05).
const tarball = join(out, info.filename);
const check = join(out, "check");
mkdirSync(check, { recursive: true });
const ptyIn = `package/${NODE_PTY}/prebuilds`;
if (spawnSync(TAR, ["-xzf", tarball, "-C", check, ptyIn], { stdio: "inherit" }).status !== 0) stop("tar could not extract node-pty from the tarball");
for (const path of Object.keys(expected.files).filter((p) => ptyMode(p) === 0o755)) {
  if ((statSync(join(check, "package", NODE_PTY, path)).mode & 0o111) === 0) stop(`node-pty/${path} is not executable in the tarball`);
}
process.stdout.write(`${tarball}\n`);
process.stderr.write(`release-pack: ${Object.keys(lock.packages as object).length - 1} bundled packages, ${(info.size / 1024 / 1024).toFixed(1)} MB\n`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tarball=${tarball}\n`);
