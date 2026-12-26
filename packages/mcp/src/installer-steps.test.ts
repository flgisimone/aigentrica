// F161-15: the installer's four steps with a fake Claude Code; the files are real, in a temporary home.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { after, test } from "node:test";
import { configPath, readConfig, updateConfig, DEFAULTS } from "./config.ts";
import { addMacPath, addWindowsPath, check, commandByPath, commandFiles, commandState, install, openPanel, packageError, PATH_LINE, plain, type Job, type Step, type StepsEnv } from "./installer-steps.ts";
import { readChoice } from "./history-choice.ts";
import { VERSION } from "./prompt.ts";
import type { RunResult } from "./setup.ts";

const tmp = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-installer-")));
after(() => rmSync(tmp, { recursive: true, force: true }));
const windows = process.platform === "win32";
const onlyUnix = { skip: windows && "files of macOS and Linux" };
const OK: RunResult = { status: 0, stdout: "", stderr: "" };

interface Entry {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

/** A computer where everything goes well; `claude` keeps its registration as Claude Code does. */
function computer(change: Partial<StepsEnv> = {}, answers: (args: string[]) => RunResult | undefined = () => undefined) {
  const home = mkdtempSync(join(tmp, "home-"));
  const calls: string[][] = [];
  const now: { entry: Entry | undefined; version: string | undefined; icon: boolean } = { entry: undefined, version: undefined, icon: false };
  const path = { folders: "/usr/bin:/bin", command: "" };
  const start = join(home, ".aigentrica", "launcher", "start.mjs");
  const e: StepsEnv = {
    home,
    find: {
      platform: "darwin",
      env: { SHELL: "/bin/zsh" },
      home,
      runs: () => false,
      list: () => [],
      output: (_, args) => {
        const mark = /[0-9a-f]{24}/.exec(args[1] ?? "")![0];
        return `${mark}${path.command}\n${path.folders}${mark}`;
      },
    },
    claude: () => ({ path: "/x/claude", dir: "/x" }),
    run(command, args) {
      calls.push([command, ...args]);
      const answer = answers(args);
      if (answer) return answer;
      if (args[1] === "remove") now.entry = undefined;
      if (args[1] === "add") {
        const at = args.indexOf("--");
        const env = Object.fromEntries(args.slice(0, at).filter((_, i) => args[i - 1] === "--env").map((pair) => pair.split("=") as [string, string]));
        now.entry = { command: args[at + 1]!, args: args.slice(at + 2), env };
      }
      if (args.includes("--icon")) now.icon = true;
      return OK;
    },
    entry: () => now.entry,
    registered: () => [],
    version: () => now.version,
    install: async () => ((now.version = VERSION), { version: VERSION, message: "" }),
    registeredNode: (entry) => ((entry as Entry | undefined)?.args[0] === start ? { node: (entry as Entry).command, stable: true } : undefined),
    stableNode: () => ({ node: "/n/node", stable: true }),
    icon: () => now.icon,
    windowsPath: () => OK,
    ...change,
  };
  const go = async (job: Partial<Job> = {}) => {
    const told: Step[] = [];
    const line = await install(e, { lang: "it", panel: true, addToPath: false, ...job }, (step) => told.push(step));
    return { line, told, ended: Object.fromEntries(told.map((step) => [step.id, step.state])) };
  };
  return { e, home, start, calls, now, path, go };
}
const lang = (home: string) => {
  const read = readConfig(configPath(home));
  return "config" in read ? read.config.lang : undefined;
};
const states = (steps: Step[]) => steps.map((step) => step.state);

test("F161-15: the four steps on a new computer, and nothing to do the second time", onlyUnix, async () => {
  const { e, home, start, calls, go } = computer();
  assert.deepEqual(states(check(e).steps), ["waiting", "waiting", "waiting", "waiting"]);
  assert.deepEqual([check(e).lang, check(e).path, check(e).claude], [null, true, { inside: null }]);
  assert.equal(existsSync(join(home, ".aigentrica")), false, "the check writes nothing");

  const { told, line } = await go({ addToPath: true });
  assert.deepEqual(told.map((step) => `${step.id} ${step.state}`), ["package running", "package done", "claude running", "claude done", "command running", "command done", "icon running", "icon done"]);
  assert.equal(line, undefined);
  // The language goes in config.json: a --lang here would lock it in the panel.
  assert.deepEqual(calls.find((call) => call[2] === "add"), ["claude", "mcp", "add", "--scope", "user", "aigentrica", "--", "/n/node", start]);
  assert.equal(lang(home), "it");
  assert.deepEqual(calls.at(-1), ["/n/node", start, "panel", "--icon", "--lang", "it"]);
  assert.equal(readFileSync(join(home, ".zprofile"), "utf8"), `${PATH_LINE}\n`);

  assert.deepEqual(states(check(e).steps), ["there", "there", "there", "there"]);
  calls.length = 0;
  assert.deepEqual((await go()).ended, { package: "there", claude: "there", command: "there", icon: "there" });
  assert.deepEqual(calls, []);
});

test("UX-161-23: the user's only Node, with a known vulnerability: the second time everything is there", onlyUnix, async () => {
  const { e, now, go } = computer({ registeredNode: () => undefined });
  await go();
  assert.deepEqual(states(check(e).steps), ["there", "there", "there", "there"]);
  // With a better Node to choose, or without the launcher, the registration is to be made again.
  assert.equal(check({ ...e, stableNode: () => ({ node: "/better/node", stable: true }) }).steps[1]!.state, "waiting");
  now.entry = { command: "/n/node", args: ["/other/start.mjs"] };
  assert.equal(check(e).steps[1]!.state, "waiting");
});

test("SEC-161-29: a package that is not installed stops there, with its own message", async () => {
  for (const [message, error] of [
    ["registry not reachable", "network"],
    ["2.20.0 failed verification: signature of the statement", "signature"],
    ["2.20.0: npm audit signatures did not answer", "sigstore"],
    ["something else", "other"],
  ] as const) {
    const { calls, go } = computer({ install: async () => ({ message }) });
    const { told } = await go();
    assert.deepEqual(told.at(-1), { id: "package", state: "failed", error, detail: message });
    assert.deepEqual(calls, [], "Claude Code is not touched");
  }
  const full = computer({ install: () => Promise.reject(new Error("ENOSPC: no space left on device")) });
  assert.deepEqual((await full.go()).told.at(-1), { id: "package", state: "failed", error: "disk", detail: "ENOSPC: no space left on device", folder: join(full.home, ".aigentrica") });
  assert.equal(packageError("~/.aigentrica is not a private folder of this user"), "disk");
});

test("An older version already there: this one is installed over it; a newer one stays", onlyUnix, async () => {
  const { e, now, go } = computer();
  await go();
  now.version = "2.19.0";
  assert.deepEqual(states(check(e).steps), ["waiting", "there", "there", "there"], "the page offers «Install», not «already installed»");
  assert.deepEqual((await go()).ended, { package: "done", claude: "there", command: "there", icon: "there" });
  assert.equal(now.version, VERSION);
  now.version = "999.0.0";
  assert.equal(check(e).steps[0]!.state, "there");
  assert.equal((await go()).ended.package, "there");
  assert.equal(now.version, "999.0.0");
});

test("An older version that cannot be updated stays in use, is named, and the other steps go on", onlyUnix, async () => {
  for (const [work, error, detail] of [
    [async () => ({ version: "2.19.0", message: "registry not reachable", kept: true as const }), "network", "registry not reachable"],
    [() => Promise.reject(new Error("ENOSPC")), "disk", "ENOSPC"],
  ] as const) {
    const { home, now, go } = computer({ install: work });
    now.version = "2.19.0";
    const { told, ended } = await go();
    assert.deepEqual(told[1], { id: "package", state: "failed", error, detail, ...(error === "disk" ? { folder: join(home, ".aigentrica") } : {}), kept: "2.19.0" });
    assert.deepEqual(ended, { package: "failed", claude: "done", command: "done", icon: "done" });
  }
  // The registry has nothing newer than the version there: nothing is missing.
  const { now, go } = computer({ install: async () => ({ version: "2.19.0", message: "up to date" }) });
  now.version = "2.19.0";
  assert.equal((await go()).ended.package, "there");
});

test("UX-161-19: a refused registration stops there; «Try again» still has the options and variables it removed", async () => {
  let refuse = true;
  const { start, now, go } = computer({}, (args) => (args[1] === "add" && refuse ? { status: 1, stdout: "", stderr: "\u001b[31mbusy\u001b[0m\u0007" } : undefined));
  const entry = { command: "npx", args: ["-y", "@aigentrica/mcp@2.10.0", "--agents", "aisa", "--no-panel"], env: { A: "1" } };
  now.entry = entry;
  assert.deepEqual((await go({ entry })).told.at(-1), { id: "claude", state: "failed", error: "claude", detail: "busy" });
  assert.equal(now.entry, undefined, "removed, not added");
  refuse = false;
  const again = await go({ entry });
  assert.deepEqual([again.ended.package, again.ended.claude], ["there", "done"]);
  assert.deepEqual(now.entry, { command: "/n/node", args: [start, "--agents", "aisa", "--no-panel"], env: { A: "1" } });
});

const saved = (home: string) => {
  const read = readConfig(configPath(home));
  return "config" in read ? read.config : undefined;
};

test("F165-06: without the panel the choice is saved and there is no icon; it is asked only at the first installation", onlyUnix, async () => {
  const { e, home, start, calls, now, go } = computer();
  assert.equal(check(e).panel, null);
  const { told, ended } = await go({ panel: false });
  assert.deepEqual(told.at(-1), { id: "icon", state: "skipped" });
  assert.deepEqual([ended.command, now.entry?.args, now.icon], ["done", [start], false]);
  assert.ok(!calls.some((call) => call.includes("panel")));
  assert.deepEqual([saved(home)?.panel, saved(home)?.history, readChoice(join(home, ".aigentrica"))], [false, true, "on"]);
  assert.deepEqual([check(e).panel, states(check(e).steps)], [false, ["there", "there", "there", "skipped"]]);
  // Off is a choice also without a registration; on, only with one.
  now.entry = undefined;
  assert.equal(check(e).panel, false);
  const on = computer();
  await on.go();
  assert.deepEqual([check(on.e).panel, saved(on.home)?.panel, readChoice(join(on.home, ".aigentrica"))], [true, true, undefined]);
});

test("F165-06: a panel already off stays so, without choosing the history for the user; a file that cannot be written leaves the option", onlyUnix, async () => {
  const old = computer();
  old.now.entry = { command: "npx", args: ["-y", "@aigentrica/mcp@2.10.0", "--no-panel"] };
  assert.equal(check(old.e).panel, false);
  assert.equal((await old.go()).ended.icon, "skipped");
  assert.deepEqual([old.now.entry?.args, readChoice(join(old.home, ".aigentrica"))], [[old.start, "--no-panel"], undefined]);

  const broken = computer();
  mkdirSync(join(broken.home, ".aigentrica"), { mode: 0o700 });
  writeFileSync(configPath(broken.home), "{ mine", { mode: 0o600 });
  assert.equal((await broken.go({ panel: false })).ended.icon, "skipped");
  assert.deepEqual(broken.now.entry?.args, [broken.start, "--lang", "it", "--no-panel"]);
  assert.equal(readFileSync(configPath(broken.home), "utf8"), "{ mine");
});

test("F165-06: the command to type while its folder is not in the PATH", onlyUnix, async () => {
  const { e, home, path } = computer();
  assert.equal(check(e).command, "~/.local/bin/aigentrica-mcp");
  path.folders = `/usr/bin:${join(home, ".local", "bin")}`;
  assert.equal(check(e).command, "aigentrica-mcp");
  assert.equal(commandByPath({ platform: "win32", home: "C:\\Users\\ada" }), "C:\\Users\\ada\\.local\\bin\\aigentrica-mcp.cmd");
  assert.equal(commandByPath({ platform: "win32", home: "C:\\Users\\Ada Rossi" }), 'cmd /c "C:\\Users\\Ada Rossi\\.local\\bin\\aigentrica-mcp.cmd"');
});

test("F165-06: on Windows the command by its path starts from cmd and from PowerShell", { skip: !windows && "Windows only" }, () => {
  for (const name of ["ada", "Ada Rossi"]) {
    const home = join(mkdtempSync(join(tmp, "by-path-")), name);
    const start = join(home, ".aigentrica", "launcher", "start.mjs");
    const dir = join(home, ".local", "bin");
    for (const folder of [dirname(start), dir]) mkdirSync(folder, { recursive: true });
    writeFileSync(start, "process.stdout.write(JSON.stringify(process.argv.slice(2)));");
    for (const file of commandFiles("win32", home, process.execPath)) writeFileSync(join(dir, file.name), file.text);
    const line = `${commandByPath({ platform: "win32", home })} panel --on`;
    const env = { ...process.env, USERPROFILE: home };
    const cmd = spawnSync("cmd.exe", ["/d", "/s", "/c", `"${line}"`], { encoding: "utf8", env, windowsVerbatimArguments: true });
    assert.equal(cmd.stdout, '["panel","--on"]', cmd.stderr);
    const shell = spawnSync("powershell", ["-NoProfile", "-Command", line], { encoding: "utf8", env });
    assert.equal(shell.stdout.trim(), '["panel","--on"]', shell.stderr);
  }
});

test("ADR D10: an AIgentrica started from a clone is never replaced", async () => {
  const { e, now, calls, go } = computer();
  now.entry = { command: "node", args: ["/code/aigentrica/packages/mcp/src/server.ts"] };
  const failed = { id: "claude", state: "failed", error: "source" };
  assert.deepEqual(check(e).steps[1], failed);
  assert.deepEqual((await go()).told, [failed]);
  assert.deepEqual(calls, []);
});

test("The language: a --lang already registered stays while it says the same, then it moves to config.json", async () => {
  const { e, home, start, now, calls, go } = computer();
  now.entry = { command: "/n/node", args: [start, "--lang", "en", "--no-panel"] };
  assert.equal(check(e).lang, "en");
  await go({ lang: "en" });
  assert.ok(!calls.some((call) => call[0] === "claude"), "nothing to change");
  await go({ lang: "it" });
  assert.deepEqual(now.entry?.args, [start, "--no-panel"]);
  assert.equal(lang(home), "it");
  assert.equal(check(e).lang, "it");
  // The other settings stay; an invalid file is not written over, and only then the option comes back.
  updateConfig(configPath(home), (config) => ({ ...DEFAULTS, ...config, updateWaitHours: 48 }));
  await go({ lang: "en" });
  const read = readConfig(configPath(home));
  assert.ok("config" in read && read.config.updateWaitHours === 48 && read.config.lang === "en");
  writeFileSync(configPath(home), "{ mine", { mode: 0o600 });
  await go({ lang: "it" });
  assert.equal(readFileSync(configPath(home), "utf8"), "{ mine");
  assert.deepEqual(now.entry?.args, [start, "--no-panel", "--lang", "it"]);
});

test("The command and the icon do not stop the others when they fail", onlyUnix, async () => {
  const { home, go } = computer({}, (args) => (args.includes("--icon") ? { status: 1, stdout: "", stderr: "osacompile: error" } : undefined));
  writeFileSync(join(home, ".local"), "a file where the folder should be");
  const { told, ended } = await go();
  assert.deepEqual(ended, { package: "done", claude: "done", command: "failed", icon: "failed" });
  assert.equal(told.find((step) => step.state === "failed")?.error, "command");
  assert.deepEqual(told.at(-1), { id: "icon", state: "failed", error: "icon", detail: "osacompile: error" });
});

test("SEC-161-26: another program's command is not touched, nor is the PATH", onlyUnix, async () => {
  const npm = computer();
  npm.path.command = "/opt/homebrew/bin/aigentrica-mcp";
  assert.deepEqual([check(npm.e).steps[2]!.state, check(npm.e).path], ["there", false]);
  assert.equal((await npm.go({ addToPath: true })).ended.command, "there");
  assert.ok(!existsSync(join(npm.home, ".local")) && !existsSync(join(npm.home, ".zprofile")));

  const own = computer();
  const file = join(own.home, ".local", "bin", "aigentrica-mcp");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "#!/bin/sh\necho mine\n");
  assert.equal((await own.go()).ended.command, "there");
  assert.equal(readFileSync(file, "utf8"), "#!/bin/sh\necho mine\n");

  own.path.folders = `/usr/bin:${dirname(file)}/`;
  assert.deepEqual(commandState(own.e.find), { foreign: true, inPath: true });
});

test("SEC-161-27: one line at the end of ~/.zprofile, once; a link, another shell or no permission leaves the file alone", onlyUnix, () => {
  const home = mkdtempSync(join(tmp, "path-"));
  const file = join(home, ".zprofile");
  const zsh = { env: { SHELL: "/bin/zsh" }, home };
  writeFileSync(file, "export A=1");
  assert.equal(addMacPath(zsh), undefined);
  assert.equal(addMacPath(zsh), undefined);
  assert.equal(readFileSync(file, "utf8"), `export A=1\n${PATH_LINE}\n`);
  assert.equal(addMacPath({ ...zsh, env: { SHELL: "/opt/homebrew/bin/fish" } }), PATH_LINE);
  rmSync(file);
  writeFileSync(join(home, "dotfiles"), "x");
  symlinkSync(join(home, "dotfiles"), file);
  assert.equal(addMacPath(zsh), PATH_LINE);
  assert.equal(readFileSync(join(home, "dotfiles"), "utf8"), "x");
  if (process.getuid?.() === 0) return;
  rmSync(file);
  writeFileSync(file, "x", { mode: 0o400 });
  assert.equal(addMacPath(zsh), PATH_LINE);
});

test("The Mac's command runs from a home with spaces, quotes and accents, and passes its arguments on", onlyUnix, () => {
  const home = join(tmp, "José d'Arc $HOME `x`");
  const start = join(home, ".aigentrica", "launcher", "start.mjs");
  mkdirSync(dirname(start), { recursive: true });
  writeFileSync(start, "process.stdout.write(JSON.stringify(process.argv.slice(2)));");
  const inHome = join(home, "node");
  symlinkSync(process.execPath, inHome);
  for (const node of [process.execPath, inHome]) {
    const [{ name, text }] = commandFiles("darwin", home, node) as [{ name: string; text: string }];
    const file = join(home, name);
    writeFileSync(file, text);
    chmodSync(file, 0o755);
    const ran = spawnSync(file, ["check", "a b", "$HOME", ""], { encoding: "utf8", env: { HOME: home, PATH: "/usr/bin:/bin" } });
    assert.equal(ran.stdout, JSON.stringify(["check", "a b", "$HOME", ""]), ran.stderr);
  }
});

test("F161-11: on Windows a .cmd and a script for Git Bash, with the home as a variable", () => {
  const [cmd, sh] = commandFiles("win32", "C:\\Users\\Zoë", "C:\\Users\\Zoë\\.aigentrica\\node\\node.exe");
  assert.equal(cmd!.name, "aigentrica-mcp.cmd");
  assert.match(cmd!.text, /\r\n@"%USERPROFILE%\\\.aigentrica\\node\\node\.exe" "%USERPROFILE%\\\.aigentrica\\launcher\\start\.mjs" %\*\r\n$/);
  assert.match(sh!.text, /\nexec "\$USERPROFILE"'\\\.aigentrica\\node\\node\.exe' /);
  assert.ok(!`${cmd!.text}${sh!.text}`.includes("Zoë"));
  assert.match(commandFiles("win32", "C:\\Users\\ada", "D:\\100% node\\node.exe")[0]!.text, /@"D:\\100%% node\\node\.exe"/);
  assert.throws(() => commandFiles("win32", "C:\\Users\\ada", "D:\\più\\node.exe"), /cmd cannot read/);
});

test("F161-QA-04: on Windows the command of an accented user is this installer's, another one in the PATH is not", () => {
  const home = "C:\\Users\\Zoë";
  const own = `${home}\\.local\\bin`;
  const state = (path: string, files: string[]) => commandState({ platform: "win32", env: { PATH: path }, home, runs: (file) => files.includes(file), list: () => [], output: () => assert.fail("no program") });
  assert.deepEqual(state(`C:\\Windows;${own}`, [`${own}\\aigentrica-mcp.cmd`]), { foreign: false, inPath: true });
  assert.deepEqual(state("C:\\npm", ["C:\\npm\\aigentrica-mcp.cmd"]), { foreign: true, inPath: false });
});

test("F161-11: the real Windows command starts from cmd with its arguments", { skip: !windows && "Windows only" }, () => {
  const home = mkdtempSync(join(tmp, "Zoë è-"));
  const start = join(home, ".aigentrica", "launcher", "start.mjs");
  mkdirSync(dirname(start), { recursive: true });
  writeFileSync(start, "process.stdout.write(JSON.stringify(process.argv.slice(2)));");
  const dir = join(home, "bin");
  mkdirSync(dir);
  for (const { name, text } of commandFiles("win32", home, process.execPath)) writeFileSync(join(dir, name), text);
  const ran = spawnSync("cmd", ["/d", "/c", "aigentrica-mcp", "check", "a-b"], { encoding: "utf8", env: { ...process.env, USERPROFILE: home, PATH: `${dir}${delimiter}${process.env.PATH}` } });
  assert.equal(ran.stdout, JSON.stringify(["check", "a-b"]), ran.stderr);
});

test("SEC-161-26: the Windows PATH keeps its variables and its type, and gets the folder once", { skip: !windows && "Windows only" }, () => {
  const home = mkdtempSync(join(tmp, "reg-"));
  const key = `Software\\AIgentricaTest${process.pid}`;
  const reg = (...args: string[]) => spawnSync("reg", args, { encoding: "utf8" }).stdout;
  const dir = "C:\\Users\\Zoë\\.local\\bin";
  try {
    reg("add", `HKCU\\${key}`, "/v", "Path", "/t", "REG_EXPAND_SZ", "/d", "%USERPROFILE%\\x;C:\\y;", "/f");
    for (let time = 0; time < 2; time++) {
      const done = addWindowsPath(home, dir, key);
      assert.equal(done.status, 0, done.stdout);
      const text = spawnSync("powershell", ["-NoProfile", "-Command", `$k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('${key}'); [string]$k.GetValueKind('Path') + '|' + $k.GetValue('Path', '', 'DoNotExpandEnvironmentNames').Replace([string][char]235, 'E')`], { encoding: "utf8" }).stdout.trim();
      assert.match(text, /^ExpandString\|%USERPROFILE%\\x;C:\\y;C:\\Users\\ZoE\\\.local\\bin$/);
    }
  } finally {
    reg("delete", `HKCU\\${key}`, "/f");
  }
});

test("«Open the panel» runs the registered version; a program's words come back as plain text", () => {
  const { e, start, now, calls } = computer({}, (args) => (args.at(-1) === "en" ? { status: 1, stdout: "", stderr: "\u001b]0;x\u0007no\u0000 port\n" } : undefined));
  now.entry = { command: "/mine/node", args: [start] };
  assert.equal(openPanel(e, "it"), undefined);
  assert.deepEqual(calls[0], ["/mine/node", start, "panel", "--lang", "it"]);
  assert.doesNotMatch(openPanel(e, "en")!, /(?!\n)\p{Cc}/u);
  assert.equal(plain("a".repeat(3_000)).length, 2_000);
});
