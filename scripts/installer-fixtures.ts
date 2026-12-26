// For the tests of the installer (F161-14): a package whose server.js plays the page's part, a home folder with the
// characters that break scripts, and waiting. The real page is F161-15.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TAR } from "./release-lib.ts";

export const HOME_NAME = "Anna D'Orò & figli";

/**
 * It writes page.json in the home folder, says it is connected unless the file «silent» is there, opens again when asked
 * (counted in «opened»), exits at once with «die», and at «stop» removes the installer's folder as the page will.
 */
const PAGE = `import { existsSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
const at = (...path) => join(homedir(), ...path);
const dir = at(".aigentrica", "installer");
writeFileSync(at("page.json"), JSON.stringify({ args: process.argv.slice(2), pid: process.pid, cwd: process.cwd(), title: process.env.AIGENTRICA_FAKE_NODE ?? process.execPath }));
if (existsSync(at("die"))) { rmSync(at("die")); process.exit(1); }
if (!existsSync(at("silent"))) writeFileSync(join(dir, "connected"), "");
let opened = 0;
setInterval(() => {
  if (existsSync(join(dir, "open"))) { rmSync(join(dir, "open")); writeFileSync(at("opened"), String(++opened)); writeFileSync(join(dir, "connected"), ""); }
  if (existsSync(at("stop"))) { process.chdir(homedir()); rmSync(dir, { recursive: true, force: true }); process.exit(0); }
}, 50);
setTimeout(() => process.exit(0), 60_000);
`;

export const sha = (path: string, algorithm: "sha256" | "sha512") => createHash(algorithm).update(readFileSync(path)).digest("hex");

export function tar(args: string[]): void {
  const result = spawnSync(TAR, args, { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`tar ${args.join(" ")}: ${result.stderr}`);
}

/** The package's tarball with the page above. */
export function pagePackage(dir: string): string {
  const src = join(dir, "package", "dist", "mcp", "src");
  mkdirSync(src, { recursive: true });
  writeFileSync(join(src, "server.js"), PAGE);
  writeFileSync(join(dir, "package", "package.json"), '{ "type": "module" }');
  const file = join(dir, "package.tgz");
  tar(["-czf", file, "-C", dir, "package"]);
  return file;
}

export async function until(what: string, test: () => boolean, ms = 15_000): Promise<void> {
  for (const end = Date.now() + ms; !test(); ) {
    if (Date.now() > end) throw new Error(`timeout: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
