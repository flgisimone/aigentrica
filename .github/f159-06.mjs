// TEMPORARY (F159-06): what `scoop` answers when setup.ts starts it. The trials come back in the next commit.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { realRun } from "../packages/mcp/src/setup.ts";

const show = (name, r) => console.log(`--- ${name}\n${JSON.stringify({ status: r.status, missing: r.missing, signal: r.signal, error: r.error?.code, stdout: r.stdout?.slice(0, 600), stderr: r.stderr?.slice(0, 1200) }, null, 1)}`);
console.log(readFileSync(join(homedir(), "scoop", "shims", "scoop.cmd"), "utf8"));
const run = realRun("win32");
for (const flag of [undefined, "1"]) {
  if (flag) process.env.NoDefaultCurrentDirectoryInExePath = flag;
  show(`direct, NoDefault ${flag}`, spawnSync("scoop", ["--version"], { encoding: "utf8" }));
  show(`realRun, NoDefault ${flag}`, run("scoop", ["--version"]));
  show(`realRun with timeout, NoDefault ${flag}`, run("scoop", ["--version"], { timeout: 20_000 }));
  show(`cmd without quotes, NoDefault ${flag}`, spawnSync("cmd.exe", ["/d", "/s", "/c", '"scoop --version"'], { encoding: "utf8", windowsVerbatimArguments: true }));
  show(`realRun bucket list, NoDefault ${flag}`, run("scoop", ["bucket", "list"]));
}
