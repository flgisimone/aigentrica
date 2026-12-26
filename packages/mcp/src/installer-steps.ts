// F161-15: what the installer's page does, in four steps that can be run again without harm: the launcher with its
// verified version, the registration in Claude Code, the short command `aigentrica-mcp`, the panel's icon. installer.ts
// runs them in a child process, because they wait for other programs. The first two stop the installation when they
// fail; the last two do not (aigentrica-state docs/f161-installatore-design.md §3). The page's texts are the page's: from
// here only codes and, as a detail, what a program said.
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, posix, win32 } from "node:path";
import { configPath, DEFAULTS, readConfig, updateConfig } from "./config.ts";
import { askShell, findClaude, onWindowsPath, realEnv, type FindEnv, type FoundClaude } from "./find-claude.ts";
import { launcherPaths, readState } from "./launcher/files.ts";
import { startVersion } from "./launcher/main.ts";
import { firstVersion, placeLauncher, registeredNode, stableNode, startScript, type FirstVersion, type StableNode } from "./launcher-install.ts";
import { iconCheck, iconPath, powershell, realIcon, shq } from "./panel-icon.ts";
import { VERSION } from "./prompt.ts";
import { isPrivateNode } from "./safe-node.ts";
import { clientServers, connect, entryArgs, fixedBy, fromSource, mergeFlags, otherEntries, realRun, registeredScopes, type RunOptions, type RunResult, type Scope } from "./setup.ts";
import { choices } from "./switches.ts";
import { isLang, type Lang } from "./texts/index.ts";
import { isNewer } from "./update.ts";
import { launcherStart } from "./via-launcher.ts";

export const STEPS = ["package", "claude", "command", "icon"] as const;
export type StepId = (typeof STEPS)[number];
export type StepError = "network" | "signature" | "sigstore" | "disk" | "claude" | "source" | "command" | "icon" | "other";
export interface Step {
  id: StepId;
  /** «there»: it was already in place; «skipped»: the icon, without the panel (F165-06). */
  state: "waiting" | "running" | "done" | "there" | "skipped" | "failed";
  error?: StepError;
  /** The folder that cannot be written, for «disk». */
  folder?: string;
  /** What a program said, in its language: shown closed, as text. */
  detail?: string;
  /** On a failed «package»: the older version that stays in use, so the other steps go on. */
  kept?: string;
}

/** What the page shows before «Install». */
export interface Checked {
  node: { version: string; own: boolean };
  /** null: not found. `inside`: the program that carries this copy. */
  claude: { inside: string | null } | null;
  /** The language AIgentrica already works in, null at the first installation. */
  lang: Lang | null;
  /** Whether the user has the panel; null at the first installation, when the page asks. */
  panel: boolean | null;
  /** The folder of the short command is missing from the user's PATH. */
  path: boolean;
  /** How to type the short command in the terminal while its folder is not in the PATH. */
  command: string;
  steps: Step[];
}

export interface Job {
  lang: Lang;
  panel: boolean;
  addToPath: boolean;
  /** The registration found by the first check: its options survive a «Try again» after it was removed (UX-161-19). */
  entry?: unknown;
}

export interface StepsEnv {
  home: string;
  find: FindEnv;
  claude(): FoundClaude | undefined;
  run(command: string, args: string[], options?: RunOptions): RunResult;
  entry(): unknown;
  registered(name: string): Scope[];
  /** The launcher's version that would run, if the launcher is in place. */
  version(): string | undefined;
  /** Places the launcher and installs its first verified version, or this one over an older one. */
  install(): Promise<FirstVersion>;
  /** The Node of a registration that works, and the one for a new registration. */
  registeredNode(entry: unknown): StableNode | undefined;
  stableNode(): StableNode;
  icon(): boolean;
  /** Adds the folder to the user's PATH on Windows. */
  windowsPath(dir: string): RunResult;
}

const PACKAGE_ROOT = join(import.meta.dirname, "..", "..", "..");
const CLAUDE_TIMEOUT_MS = 60_000;
/** Another session's launcher may be checking the registry: the installer waits for its turn. */
const TURN_MS = 2_000;
const TURNS = 60;

export function realSteps(home = homedir()): StepsEnv {
  const paths = launcherPaths(home);
  const start = startScript(paths);
  const run = realRun(process.platform);
  const find = realEnv();
  let found: FoundClaude | undefined;
  return {
    home,
    find,
    claude: () => (found = findClaude(find)),
    run(command, args, options) {
      if (command !== "claude") return run(command, args, options);
      found ??= findClaude(find);
      if (!found) return { status: null, stdout: "", stderr: "", missing: true };
      // An application has a short PATH: `claude` installed with npm needs Node there, and Windows starts it by name (SEC-161-31).
      const before = process.env.PATH;
      process.env.PATH = [found.dir, dirname(process.execPath), before].join(delimiter);
      try {
        return run(process.platform === "win32" ? "claude" : found.path, args, { timeout: CLAUDE_TIMEOUT_MS, ...options });
      } finally {
        process.env.PATH = before;
      }
    },
    entry: () => clientServers(home, home).user.aigentrica,
    registered: (name) => registeredScopes(home, home, undefined, name),
    version: () => (launcherStart(home) ? startVersion(paths) : undefined),
    async install() {
      placeLauncher(PACKAGE_ROOT, paths);
      for (let turn = 0; ; turn++) {
        const first = await firstVersion(home);
        if (turn === TURNS || first.message !== "another launcher is checking") return first;
        await new Promise((resolve) => setTimeout(resolve, TURN_MS));
      }
    },
    registeredNode: (entry) => registeredNode(entry, start),
    stableNode: () => stableNode({ home }),
    icon() {
      // An installer file older than the version in use does not know that version's icon: there it is enough that it exists.
      const current = readState(paths).current;
      if (current && isNewer(current, VERSION)) return existsSync(iconPath(realIcon(home)) ?? "");
      return iconCheck(home)?.ok === true;
    },
    windowsPath: (dir) => addWindowsPath(home, dir),
  };
}

/** A program's words as plain text: no escape sequences nor control characters (SEC-161-29), at most 2000 characters. */
export const plain = (text: string): string =>
  text
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "")
    .replace(/(?!\n)\p{Cc}/gu, " ")
    .trim()
    .slice(0, 2_000);
const reason = (error: unknown) => plain(String((error as Error)?.message ?? error));

/** The page's message for a version that was not installed, from the update cycle's words (launcher/updater.ts, verify.ts). */
export function packageError(message: string): StepError {
  if (/not a private folder|: not installed, /.test(message)) return "disk";
  if (/registry not reachable|npm install exited/.test(message)) return "network";
  // What the verification calls «later»: the signatures or the attestations did not arrive, nothing was found wrong.
  if (/npm audit signatures|attestations|not among the verified/.test(message)) return "sigstore";
  if (/signature|statement|certificate|provenance|integrity|lockfile|staging node_modules|not bundled|not from the registry|unsafe tree|failed verification/.test(message)) return "signature";
  return "other";
}

// ---- The short command ------------------------------------------------------------------------------------------------

/** In the files this installer writes, so that only those are ever written again. */
const MARK = "Made by AIgentrica's installer";
const NAME = "aigentrica-mcp";
const commandDir = ({ platform, home }: Pick<FindEnv, "platform" | "home">) => (platform === "win32" ? win32 : posix).join(home, ".local", "bin");

/**
 * The files of the command: a script on the Mac; on Windows one for cmd and PowerShell and one for Git Bash, which Claude
 * Code may use and which does not run a .cmd by its bare name (F161-11). The home folder stays a variable, because cmd
 * would read an accented name with another table of characters.
 */
export function commandFiles(platform: NodeJS.Platform, home: string, node: string): { name: string; text: string }[] {
  const windows = platform === "win32";
  const inHome = node.startsWith(home + (windows ? "\\" : "/")) ? node.slice(home.length) : undefined;
  if (!windows) {
    const program = inHome === undefined ? shq(node) : `"$HOME"${shq(inHome)}`;
    return [{ name: NAME, text: `#!/bin/sh\n# ${MARK}: the version of AIgentrica in use.\nexec ${program} "$HOME/.aigentrica/launcher/start.mjs" "$@"\n` }];
  }
  if (/[^\x20-\x7e]/.test(inHome ?? node)) throw new Error(`${node}: a path cmd cannot read`);
  const cmd = (inHome === undefined ? "" : "%USERPROFILE%") + (inHome ?? node).replaceAll("%", "%%");
  const sh = inHome === undefined ? shq(node) : `"$USERPROFILE"${shq(inHome)}`;
  return [
    { name: `${NAME}.cmd`, text: `@rem ${MARK}: the version of AIgentrica in use.\r\n@"${cmd}" "%USERPROFILE%\\.aigentrica\\launcher\\start.mjs" %*\r\n` },
    { name: NAME, text: `#!/bin/sh\n# ${MARK}: the version of AIgentrica in use.\nexec ${sh} "$USERPROFILE"'\\.aigentrica\\launcher\\start.mjs' "$@"\n` },
  ];
}

const read = (path: string): string | undefined => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
};
const present = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false }) !== undefined;

/** Where the command stands: someone else's (npm's, the user's), which is not touched; and whether its folder is in the PATH. */
export function commandState(e: FindEnv): { foreign: boolean; inPath: boolean } {
  const windows = e.platform === "win32";
  const path = windows ? win32 : posix;
  const dir = commandDir(e);
  const same = (a: string, b: string) => path.relative(a, b) === "";
  let found: string[];
  let folders: string[];
  if (windows) {
    found = onWindowsPath(e, NAME);
    folders = (e.env.PATH ?? e.env.Path ?? "").split(";");
  } else {
    const lines = askShell(e, `command -v ${NAME}; printf '\\n%s' "$PATH"`).split("\n");
    folders = (lines.pop() ?? "").split(":");
    found = lines;
  }
  const elsewhere = found.some((file) => path.isAbsolute(file) && !same(path.dirname(file), dir));
  const names = windows ? [`${NAME}.cmd`, NAME] : [NAME];
  const notOurs = names.some((name) => present(path.join(dir, name)) && !read(path.join(dir, name))?.includes(MARK));
  return { foreign: elsewhere || notOurs, inPath: folders.some((folder) => path.isAbsolute(folder) && same(folder, dir)) };
}

/** SEC-161-27: one line, at the end of the PATH; the README says how to remove it. */
export const PATH_LINE = 'export PATH="$PATH:$HOME/.local/bin" # AIgentrica';

/**
 * Adds PATH_LINE to ~/.zprofile without writing the rest again. The line comes back, for the user to add, when the shell
 * is not zsh or the file is a link or another user's.
 * ponytail: with ZDOTDIR set zsh reads another folder's .zprofile and the line has no effect; ask the shell if users report it.
 */
export function addMacPath({ env, home }: Pick<FindEnv, "env" | "home">): string | undefined {
  if (env.SHELL && !env.SHELL.endsWith("/zsh")) return PATH_LINE;
  const file = join(home, ".zprofile");
  try {
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (stat && (!stat.isFile() || stat.uid !== process.getuid?.())) return PATH_LINE;
    const text = stat ? readFileSync(file, "utf8") : "";
    if (!text.split("\n").includes(PATH_LINE)) appendFileSync(file, `${text === "" || text.endsWith("\n") ? "" : "\n"}${PATH_LINE}\n`);
    return undefined;
  } catch {
    return PATH_LINE;
  }
}

/**
 * SEC-161-26: the user's PATH as it is written in the registry, with its variables, plus the folder at the end if it is
 * missing, saved with the same type. Setting and removing a variable of ours then tells the open programs, as Windows does.
 */
export function addWindowsPath(home: string, dir: string, key = "Environment"): RunResult {
  const done = powershell(
    realIcon(home),
    "$ErrorActionPreference = 'Stop'; $k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($env:AIGENTRICA_KEY, $true); " +
      "$old = [string]$k.GetValue('Path', '', 'DoNotExpandEnvironmentNames'); " +
      "$kind = if ($k.GetValueNames() -contains 'Path') { $k.GetValueKind('Path') } else { [Microsoft.Win32.RegistryValueKind]::ExpandString }; " +
      "$have = @($old.Split(';') | ForEach-Object { [Environment]::ExpandEnvironmentVariables($_).TrimEnd('\\') }); " +
      "if ($have -notcontains $env:AIGENTRICA_DIR) { " +
      "$new = if ($old) { $old.TrimEnd(';') + ';' + $env:AIGENTRICA_DIR } else { $env:AIGENTRICA_DIR }; $k.SetValue('Path', $new, $kind); " +
      "[Environment]::SetEnvironmentVariable('AIGENTRICA_PATH_ADDED', '1', 'User'); [Environment]::SetEnvironmentVariable('AIGENTRICA_PATH_ADDED', [NullString]::Value, 'User') }",
    { KEY: key, DIR: dir },
  );
  return { status: done.status, stdout: done.stdout ?? "", stderr: "" };
}

// ---- The check and the steps ------------------------------------------------------------------------------------------

function currentLang(e: StepsEnv, entry: unknown): Lang | null {
  const args = entryArgs(entry);
  const at = args.findIndex((arg) => arg === "--lang" || arg.startsWith("--lang="));
  const flag = at === -1 ? undefined : args[at]!.includes("=") ? args[at]!.slice("--lang=".length) : args[at + 1];
  if (isLang(flag)) return flag;
  const saved = readConfig(configPath(e.home));
  return "config" in saved && isLang(saved.config.lang) ? saved.config.lang : null;
}

/**
 * The Node of a registration that `install` would leave as it is. One `registeredNode` refuses, because of a known
 * vulnerability, still counts when `install` would choose it again: the user has no better one (UX-161-23).
 */
function connectedNode(e: StepsEnv, entry: unknown): StableNode | undefined {
  const good = e.registeredNode(entry);
  if (good) return good;
  const { command, args } = (entry ?? {}) as { command?: unknown; args?: unknown };
  if (typeof command !== "string" || !Array.isArray(args) || args[0] !== startScript(launcherPaths(e.home))) return undefined;
  const chosen = e.stableNode();
  return chosen.node === command ? chosen : undefined;
}

/** The launcher has this installer's version or a newer one. */
function packageThere(e: StepsEnv): boolean {
  const version = e.version();
  return version !== undefined && !isNewer(VERSION, version);
}

/** The panel's choice for a registration: off in config.json or in its options. */
const hasPanel = (e: StepsEnv, entry: unknown): boolean => choices(e.home, fixedBy(entry)).panel === "on";

/**
 * The command by its path, for a terminal that does not find it by name. On Windows it must work in cmd and in PowerShell,
 * which start a quoted path in different ways.
 */
export function commandByPath(e: Pick<FindEnv, "platform" | "home">): string {
  if (e.platform !== "win32") return `~/.local/bin/${NAME}`;
  const path = win32.join(commandDir(e), `${NAME}.cmd`);
  return /^[\w.:\\-]+$/.test(path) ? path : `cmd /c "${path}"`;
}

/** What is there and what is missing; it changes nothing. */
export function check(e: StepsEnv): Checked {
  const entry = e.entry();
  const claude = e.claude();
  const { foreign, inPath } = commandState(e.find);
  const node = connectedNode(e, entry);
  const panel = hasPanel(e, entry);
  const step = (id: StepId, there: boolean): Step => ({ id, state: there ? "there" : "waiting" });
  return {
    // The Node running this page is also the one the installer's file chose.
    node: { version: process.versions.node, own: isPrivateNode(e.home) },
    claude: claude ? { inside: claude.inside ?? null } : null,
    lang: currentLang(e, entry),
    // A panel already off is a choice also before the first registration.
    panel: panel && entry === undefined ? null : panel,
    path: !foreign && !inPath,
    command: foreign || inPath ? NAME : commandByPath(e.find),
    steps: [
      step("package", packageThere(e)),
      fromSource(entry) ? { id: "claude", state: "failed", error: "source" } : step("claude", node !== undefined),
      step("command", foreign || (node !== undefined && commandInPlace(e, node.node))),
      panel ? step("icon", e.icon()) : { id: "icon", state: "skipped" },
    ],
  };
}

function commandInPlace(e: StepsEnv, node: string): boolean {
  const dir = commandDir(e.find);
  try {
    return commandFiles(e.find.platform, e.home, node).every(({ name, text }) => read(join(dir, name)) === text);
  } catch {
    return false;
  }
}

/**
 * The language goes in config.json, where the panel's «Common settings» change it (the user's choice, 2026-12-26): a
 * `--lang` in the registration would lock it there. One already registered stays while it says the same language; the
 * option comes back only if config.json cannot be written.
 */
function flagsFor(e: StepsEnv, entry: unknown, lang: Lang): string[] {
  const kept = mergeFlags(entry, []);
  const withLang = mergeFlags(entry, ["--lang", lang]);
  const others = withLang.slice(0, -2);
  if (kept.length !== others.length && currentLang(e, entry) === lang) return kept;
  const path = configPath(e.home);
  const saved = readConfig(path);
  if ("config" in saved && saved.config.lang === lang) return others;
  return "config" in updateConfig(path, (config) => ({ ...DEFAULTS, ...config, lang })) ? others : withLang;
}

/** The options to register. Like the language, a «no» to the panel goes in config.json and is an option only if that cannot be written. */
function optionsFor(e: StepsEnv, entry: unknown, job: Job): string[] {
  const flags = flagsFor(e, entry, job.lang);
  if (job.panel || !hasPanel(e, entry)) return flags;
  return "config" in updateConfig(configPath(e.home), (config) => ({ ...DEFAULTS, ...config, panel: false })) ? flags : mergeFlags({ args: ["start.mjs", ...flags] }, ["--no-panel"]);
}

/** The first step: this version, or an error that names the older one still in use. */
async function packageStep(e: StepsEnv, tell: (step: Step) => void): Promise<void> {
  tell({ id: "package", state: "running" });
  if (packageThere(e)) return tell({ id: "package", state: "there" });
  const failed = (error: StepError, detail: string) => {
    const kept = e.version();
    tell({ id: "package", state: "failed", error, detail: plain(detail), ...(error === "disk" ? { folder: join(e.home, ".aigentrica") } : {}), ...(kept ? { kept } : {}) });
  };
  const old = e.version();
  try {
    const first = await e.install();
    if (!first.version || first.kept) failed(packageError(first.message), first.message);
    else tell({ id: "package", state: first.version === old ? "there" : "done" });
  } catch (error) {
    failed("disk", reason(error));
  }
}

/** Runs the steps from the first one not done, telling each change; gives the PATH line the user has to add, if any. */
export async function install(e: StepsEnv, job: Job, tell: (step: Step) => void): Promise<string | undefined> {
  const now = e.entry();
  if (fromSource(now)) return void tell({ id: "claude", state: "failed", error: "source" });

  await packageStep(e, tell);
  // An older version that works does not stop the other steps.
  if (!e.version()) return;

  tell({ id: "claude", state: "running" });
  const start = startScript(launcherPaths(e.home));
  let node: StableNode;
  let panel: boolean;
  try {
    const entry = now ?? job.entry;
    node = e.registeredNode(now) ?? e.stableNode();
    const args = [start, ...optionsFor(e, entry, job)];
    panel = hasPanel(e, { args });
    // Only the variables of a registration already removed: `connect` must not take it for the one that is there.
    const connected = connect(e.run, "user", [node.node, ...args], now ?? { env: (job.entry as { env?: unknown } | undefined)?.env });
    if (connected.state === "missing" || connected.state === "refused") return void tell({ id: "claude", state: "failed", error: "claude", detail: connected.state === "refused" ? plain(connected.detail) : "" });
    otherEntries(e, "user", () => {});
    tell({ id: "claude", state: connected.state === "same" ? "there" : "done" });
  } catch (error) {
    return void tell({ id: "claude", state: "failed", error: "claude", detail: reason(error) });
  }

  tell({ id: "command", state: "running" });
  let line: string | undefined;
  try {
    const { foreign, inPath } = commandState(e.find);
    const there = foreign || commandInPlace(e, node.node);
    if (!there) {
      const dir = commandDir(e.find);
      mkdirSync(dir, { recursive: true });
      for (const { name, text } of commandFiles(e.find.platform, e.home, node.node)) writeFileSync(join(dir, name), text, { mode: 0o755 });
    }
    if (job.addToPath && !foreign && !inPath) {
      if (e.find.platform !== "win32") line = addMacPath(e.find);
      else if (e.windowsPath(commandDir(e.find)).status !== 0) throw new Error("the user's PATH was not changed");
    }
    tell({ id: "command", state: there ? "there" : "done" });
  } catch (error) {
    tell({ id: "command", state: "failed", error: "command", detail: reason(error) });
  }

  if (!panel) {
    tell({ id: "icon", state: "skipped" });
    return line;
  }
  tell({ id: "icon", state: "running" });
  if (e.icon()) tell({ id: "icon", state: "there" });
  else {
    // By the version just installed, so that `doctor` recognises it.
    const made = e.run(node.node, [start, "panel", "--icon", "--lang", job.lang]);
    tell(made.status === 0 ? { id: "icon", state: "done" } : { id: "icon", state: "failed", error: "icon", detail: plain(made.stderr || made.stdout) });
  }
  return line;
}

/** «Open the panel», by the installed version: undefined when it opened, otherwise what it said. */
export function openPanel(e: StepsEnv, lang: Lang): string | undefined {
  const node = e.registeredNode(e.entry()) ?? e.stableNode();
  const opened = e.run(node.node, [startScript(launcherPaths(e.home)), "panel", "--lang", lang]);
  return opened.status === 0 ? undefined : plain(opened.stderr || opened.stdout);
}
