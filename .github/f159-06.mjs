// TEMPORARY (F159-06), see workflows/f159-06.yml: the trials, in order, on a runner without tokensave. It installs
// programs and writes in the home, so it only runs on GitHub's runners.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir, release } from "node:os";
import { delimiter, join } from "node:path";

if (process.env.GITHUB_ACTIONS !== "true") throw new Error("only on GitHub Actions");
const win = process.platform === "win32";
const home = homedir();
const temp = process.env.RUNNER_TEMP;
const server = join(import.meta.dirname, "..", "packages", "mcp", "src", "server.ts");
const CONFIG = join(home, ".tokensave", "config.toml");
const CLAUDE = join(home, ".claude.json");
const OFFICIAL = "https://github.com/aovestdipaperino/scoop-bucket";

// The fake Claude Code, first in the PATH.
const bin = join(temp, "fake");
mkdirSync(bin, { recursive: true });
if (win) writeFileSync(join(bin, "claude.cmd"), "@exit /b 0\r\n");
else {
  writeFileSync(join(bin, "claude"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(bin, "claude"), 0o755);
}
const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === "PATH");
process.env[pathKey] = bin + delimiter + process.env[pathKey];

let failed = 0;
const check = (what, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${ok || detail === "" ? "" : ` (${detail})`}`);
};
const title = (text) => console.log(`\n=== ${text}`);
const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { encoding: "utf8", timeout: 600_000, ...options });
  return { code: result.status, out: `${result.stdout ?? ""}${result.stderr ?? ""}${result.error ?? ""}` };
};
const shell = (line) => run(line, [], { shell: true });
const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : "");
const install = (...args) => {
  const result = run(process.execPath, [server, "install", ...args], { stdio: ["ignore", "pipe", "pipe"] });
  console.log(result.out);
  check("exit code 0", result.code === 0, String(result.code));
  check("AIgentrica registered", /registered in Claude Code/.test(result.out));
  return result.out;
};
const version = () => /^tokensave (\d\S*)/m.exec(shell("tokensave --version").out)?.[1];
const linked = () => Object.hasOwn(JSON.parse(read(CLAUDE) || "{}").mcpServers ?? {}, "tokensave");
/** install in a real terminal (macOS), with the answer to the question. */
const answer = (keys) => {
  const script = `set timeout 600\nspawn {${process.execPath}} {${server}} install\nexpect {\n  -ex {[y/N]} { send "${keys}" }\n  eof { exit 90 }\n  timeout { exit 91 }\n}\nexpect {\n  eof {}\n  timeout { exit 92 }\n}\nexit [lindex [wait] 3]\n`;
  const result = run("/usr/bin/expect", ["-c", script]);
  console.log(result.out);
  check("exit code 0", result.code === 0, String(result.code));
  return result.out;
};

title(`${process.platform} ${process.arch}, release ${release()}, Node ${process.version}`);
console.log(shell(win ? "scoop --version" : "brew --version && sw_vers").out);
check("start: no tokensave", version() === undefined && !existsSync(CONFIG));
writeFileSync(CLAUDE, "{}\n", { mode: 0o600 });
mkdirSync(join(home, ".claude"), { recursive: true });
if (!existsSync(join(home, ".claude", "settings.json"))) writeFileSync(join(home, ".claude", "settings.json"), "{}\n", { mode: 0o600 });

title("no terminal, no option: the commands, nothing installed");
let out = install();
check("shows the commands", out.includes(win ? "scoop install tokensave/tokensave" : "brew install aovestdipaperino/tap/tokensave"));
check("nothing installed", version() === undefined && !linked());

title("--no-tokensave: not a word");
out = install("--no-tokensave");
check("tokensave not named", !/tokensave/.test(out.replaceAll("--no-tokensave", "")));
check("nothing installed", version() === undefined && !linked());

if (win) {
  title("Scoop: a bucket «tokensave» with another address (SEC-159-03)");
  console.log(shell("scoop bucket add tokensave https://github.com/ScoopInstaller/PHP").out);
  const again = shell(`scoop bucket add tokensave ${OFFICIAL}`);
  console.log(`${again.out}\nINFO  code of «scoop bucket add» for a name already taken, through scoop.cmd: ${again.code}`);
  out = install("--tokensave");
  check("stops and names the official address", out.includes("does not point to the official address") && out.includes(OFFICIAL));
  check("nothing installed", version() === undefined && !linked() && !existsSync(CONFIG));
  console.log(shell("scoop bucket rm tokensave").out);
} else {
  title("the question: Enter, Ctrl-C and Ctrl-D are a no");
  for (const [name, keys] of [["Enter", "\\r"], ["Ctrl-C", "\\003"], ["Ctrl-D", "\\004"]]) {
    out = answer(keys);
    check(`${name}: not installed`, out.includes("tokensave not installed: AIgentrica works without it") && version() === undefined && !linked());
  }
}

// macos-15 answers the question, the others use the option.
const asked = !win && release().startsWith("24.");
title(asked ? "yes in the terminal" : "--tokensave");
out = asked ? answer("y\\r") : install("--tokensave");
const installed = version();
console.log(`INFO  tokensave ${installed}`);
check("installed and connected, counter off", /tokensave \S+ installed and connected to Claude Code/.test(out));
check("tokensave answers", installed !== undefined);
check("upload_enabled = false", /^upload_enabled\s*=\s*false\s*$/m.test(read(CONFIG)));
check("automatic index left on", !/^auto_init\s*=\s*false/m.test(read(CONFIG)));
check("in ~/.claude.json", linked());
check("no global git hooks", shell("git config --global core.hooksPath").out.trim() === "");
if (!win) {
  check("a ready-made binary, not compiled", !/cargo install|Installing dependencies.*rust/i.test(out.slice(out.indexOf("==>"))));
  for (const [file, mode] of [[CLAUDE, 0o600], [join(home, ".claude", "settings.json"), 0o600], [join(home, ".tokensave"), 0o700], [CONFIG, 0o600]]) {
    const found = existsSync(file) ? statSync(file).mode & 0o777 : 0;
    check(`permissions ${mode.toString(8)}: ${file.replace(home, "~")}`, found === mode, found.toString(8));
  }
}

title("again, with tokensave here: nothing changes");
const before = [read(CONFIG), JSON.stringify(JSON.parse(read(CLAUDE) || "{}").mcpServers?.tokensave), read(join(home, ".claude", "settings.json"))];
out = install("--tokensave");
check("says it is already here", /is already installed and connected to Claude Code: I changed nothing/.test(out));
check("same settings", JSON.stringify(before) === JSON.stringify([read(CONFIG), JSON.stringify(JSON.parse(read(CLAUDE) || "{}").mcpServers?.tokensave), read(join(home, ".claude", "settings.json"))]));

title("doctor");
out = run(process.execPath, [server, "doctor", "--no-update-check"]).out;
console.log(out.split("\n").filter((line) => /tokensave/.test(line)).join("\n"));
check("connected", new RegExp(`tokensave ${installed?.replaceAll(".", "\\.")}, connected to Claude Code\\.`).test(out));

console.log(`\n${failed === 0 ? "ALL PASSED" : `${failed} FAILED`}`);
process.exitCode = failed === 0 ? 0 : 1;
