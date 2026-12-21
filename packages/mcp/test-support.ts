// For the tests only, next to src/ because it is not a source of the package: what this computer does not let a test do, as
// the reason for its `skip`. Never a skip in CI: there a missing permission or an old Node must fail (F145-02).
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Windows allows links to files only with Developer Mode or administrator rights; for folders use a "junction". */
export function noFileLinks(): string | false {
  if (process.env.CI) return false;
  const dir = mkdtempSync(join(tmpdir(), "aigentrica-links-"));
  try {
    writeFileSync(join(dir, "file"), "");
    symlinkSync(join(dir, "file"), join(dir, "link"));
    return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
    return "Windows does not allow links to files here: turn on Developer Mode";
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** With `--permission`, realpathSync of Node 26.7.0 resolves a folder that may not be read; 26.15.1 refuses it. */
export function uncheckedRealpath(): string | false {
  if (process.env.CI) return false;
  const { status } = spawnSync(process.execPath, ["--permission", "-e", "fs.realpathSync(process.cwd())"], { cwd: tmpdir(), stdio: "ignore" });
  return status === 0 && `Node ${process.version} does not check realpathSync with --permission: update Node`;
}
