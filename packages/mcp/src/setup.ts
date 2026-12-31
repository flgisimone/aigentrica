// `aigentrica-mcp add` and `aigentrica-mcp install` (F23): they register the server in Claude Code with a single command,
// the same on Mac, Windows and Linux. They call `claude mcp add` (and for install `npm install -g`) without a shell, with
// the arguments in an array: no PowerShell, cmd, zsh or bash quoting. The version is always this package's, pinned.
// - add: the server starts with npx (on Windows `cmd /c npx`, because npx is npx.cmd), with user scope.
// - install: installs this version with npm -g (the `aigentrica-mcp` command of the terminal and of the Stop hook), then,
//   since F150-07, places the launcher in ~/.aigentrica, installs its first verified version and registers
//   `<stable node> ~/.aigentrica/launcher/start.mjs` with user scope (ADR D8). Without a verified version it registers
//   `node <global folder>/…/server.js` as before and says why.
// Since F150 AIgentrica is registered only for the user: --project and --local are gone (`doctor` finds the old ones).
// A registration from a clone is not replaced without --force (ADR D10).
// A registration with the same name in the same scope is replaced: running again with a new version updates it.
// If Node ≥ 22, npm or claude are missing, it says so and prints the commands to run by hand.
// Since F159 install then offers tokensave (tokensave.ts): --tokensave is a yes, --no-tokensave skips it.
// Since F161-15 a registration that is already right is not touched, one to replace keeps its options (UX-161-19), and
// install ends by offering the panel's icon (R-161-24). Since F165-06 the first installation asks there whether to use the
// panel at all; a choice already made is not asked again. The installer's page (installer-steps.ts) registers from here too.
// If AIgentrica is also registered in another scope, it says so after the registration (F30-08): Claude Code uses the
// one closest to the project and the user would see two different commands.
import { spawnSync, type StdioOptions } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir, release } from "node:os";
import { basename, dirname, isAbsolute, join, resolve, sep, win32 } from "node:path";
import type { FirstVersion, StableNode } from "./launcher-install.ts";
import { parseArgs } from "node:util";
import type { TokensaveDeps } from "./tokensave.ts";
import { serverFlags, type Config } from "./config.ts";
import { MAX_DAYS, shownHistoryPath } from "./history.ts";
import { VERSION } from "./prompt.ts";
import { isLang, lang, T } from "./texts/index.ts";
import { launcherStart } from "./via-launcher.ts";
import { installKind } from "./update.ts";

const NAME = "aigentrica";
const PACKAGE = `@aigentrica/mcp@${VERSION}`;
const SERVER_IN_PACKAGE = ["@aigentrica", "mcp", "dist", "mcp", "src", "server.js"];

export type Scope = "user" | "project" | "local";
export interface RunResult {
  status: number | null;
  stdout: string;
  stderr: string;
  /** The program is missing (ENOENT). */
  missing?: boolean;
}
export interface RunOptions {
  /** Variables added to those of this process. */
  env?: Record<string, string>;
  /** The output goes to the terminal, with the input closed: stdout and stderr come back empty. */
  show?: boolean;
  /** Milliseconds after which the program is killed, with status null. */
  timeout?: number;
}
export interface SetupDeps {
  platform: NodeJS.Platform;
  nodeVersion: string;
  run(command: string, args: string[], options?: RunOptions): RunResult;
  exists(path: string): boolean;
  out(text: string): void;
  /** The scopes in which a server with that name is already registered in Claude Code; absent in the tests that do not use it. */
  registered?(): Scope[];
  /** The user-scope entry of AIgentrica in Claude Code, to keep one from a clone (ADR D10). */
  userEntry?(): unknown;
  sharedLauncher?(): string | undefined;
  /** F150-07: places the launcher from the package installed in `packageRoot` and gives what to register; absent: no launcher. */
  launcher?(packageRoot: string): Promise<LauncherSetup>;
  /** F159: the optional tokensave step of install; absent: no step. */
  tokensave?: TokensaveDeps;
  /** F161-15: the last step of install; absent: no step. `icon`: whether this system has one; `ask` needs a terminal. */
  panel?: PanelDeps;
}

export interface PanelDeps {
  icon: boolean;
  /** undefined: nobody answered. */
  ask?: ((question: string) => Promise<boolean | undefined>) | undefined;
  /** Whether the panel is off, for config.json or the registration. */
  isOff(): Promise<boolean>;
  /** Saves the choice not to use it; false if it could not (already said why). */
  turnOff(say: (line: string) => void): Promise<boolean>;
}

export interface LauncherSetup {
  node: StableNode;
  start: string;
  first: FirstVersion;
}

/**
 * On Windows npm and (if installed with npm) claude are .cmd files, which Node does not start without a shell: they go
 * through cmd.exe with the arguments in quotes, except those made only of characters cmd leaves alone: scoop.cmd turns
 * every double quote into a single one, and Scoop would look for a command called '--version' (F159-06). The arguments
 * are ours; with " or % (which cmd expands even inside quotes) the command does not start and the one to run by hand is
 * printed.
 * The command name stays without quotes: with `"npm"` cmd gives the .cmd a wrong %~dp0 (the current folder instead of
 * its own), and npm.cmd looks for node_modules\npm\bin\npm-cli.js in the user's project.
 */
export function cmdLine(command: string, args: string[]): string | undefined {
  if (!/^[A-Za-z0-9._-]+$/.test(command) || args.some((arg) => /["%\r\n]/.test(arg))) return undefined;
  return `"${[command, ...args.map((arg) => (/^[A-Za-z0-9._:/@-]+$/.test(arg) ? arg : `"${arg}"`))].join(" ")}"`;
}

/**
 * F129: npm installs `claude` on Windows as a claude.cmd shim (cmd-shim), which Node starts only through cmd.exe, and a
 * cmd.exe line cannot carry a JSON entry (" and %). The shim's last line names the real program next to it: that one
 * starts without a shell, so neither the entry nor the key reach a cmd.exe line (SEC-CFG-06), nor a registration's
 * variable (SEC-161-35). A .js goes to this Node.
 * ponytail: only npm's shim format (`"%dp0%\<file>" %*`, older `%~dp0`); any other .cmd keeps the cmd.exe fallback.
 */
export function shimTarget(command: string, args: string[], env: NodeJS.ProcessEnv = process.env, read = (path: string) => readFileSync(path, "utf8")): { command: string; args: string[] } | undefined {
  if (!/^[A-Za-z0-9._-]+$/.test(command)) return undefined;
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === "PATH");
  for (const dir of (pathKey ? (env[pathKey] ?? "") : "").split(";")) {
    // Only absolute folders: a relative one (".") would read a claude.cmd from the user's project.
    if (!win32.isAbsolute(dir)) continue;
    let text: string;
    try {
      text = read(win32.join(dir, `${command}.cmd`));
    } catch {
      continue;
    }
    const target = /"%~?dp0%?\\([^"\r\n]+)"\s+%\*/.exec(text)?.[1];
    if (!target) return undefined;
    const file = win32.join(dir, target);
    if (/\.[cm]?js$/i.test(file)) return { command: process.execPath, args: [file, ...args] };
    if (/\.exe$/i.test(file)) return { command: file, args };
    return undefined;
  }
  return undefined;
}

/**
 * Whether a command that failed through `cmd /c` does not exist. The code does not say it: `cmd /c` answers 1 for an
 * unknown command (9009 is only for the lines of a batch file), like many programs that fail, and its message is
 * translated. where.exe looks for it in the PATH alone, with the extensions of PATHEXT.
 */
export const missingOnWindows = (command: string, status: number | null): boolean => status !== 0 && spawnSync("where.exe", ["/q", `$PATH:${command}`]).status !== 0;

export function realRun(platform: NodeJS.Platform) {
  return (command: string, args: string[], { env, show, timeout }: RunOptions = {}): RunResult => {
    const options = {
      encoding: "utf8" as const,
      ...(env && { env: { ...process.env, ...env } }),
      ...(show && { stdio: ["ignore", "inherit", "inherit"] as StdioOptions }),
      // Not SIGTERM: spawnSync would wait for a program that ignores it (SEC-159-10).
      ...(timeout !== undefined && { timeout, killSignal: "SIGKILL" as const }),
    };
    const direct = spawnSync(command, args, options);
    const missing = (direct.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
    if (!(missing && platform === "win32")) return { status: direct.status, stdout: direct.stdout ?? "", stderr: direct.stderr ?? "", missing };
    const line = cmdLine(command, args);
    if (!line) {
      // SEC-161-35: `connect` has already removed the registration when a variable with " or % has to be written again.
      const shim = shimTarget(command, args);
      if (!shim) return { status: null, stdout: "", stderr: "", missing: true };
      const viaShim = spawnSync(shim.command, shim.args, options);
      return { status: viaShim.status, stdout: viaShim.stdout ?? "", stderr: viaShim.stderr ?? "" };
    }
    const viaCmd = spawnSync("cmd.exe", ["/d", "/s", "/c", line], { ...options, windowsVerbatimArguments: true });
    return { status: viaCmd.status, stdout: viaCmd.stdout ?? "", stderr: viaCmd.stderr ?? "", missing: missingOnWindows(command, viaCmd.status) };
  };
}

/**
 * The scopes with an «aigentrica» entry in Claude Code's files: `mcpServers` of ~/.claude.json (user), of the current
 * folder in `projects` of the same file (local) and of ./.mcp.json (project). An unreadable file does not count.
 * ponytail: it does not follow CLAUDE_CONFIG_DIR or a change of Claude Code's format: the warning is a help, not a check.
 */
export function registeredScopes(home: string, cwd: string, read = (path: string) => readFileSync(path, "utf8")): Scope[] {
  const servers = clientServers(home, cwd, read);
  return (["user", "project", "local"] as const).filter((scope) => Object.hasOwn(servers[scope], NAME));
}

/** The `mcpServers` of each scope of Claude Code (empty if the file is missing or unreadable); same limits as above. */
export function clientServers(home: string, cwd: string, read = (path: string) => readFileSync(path, "utf8")): Record<Scope, Record<string, unknown>> {
  const json = (path: string): Record<string, unknown> | undefined => {
    try {
      const value: unknown = JSON.parse(read(path));
      return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
    } catch {
      return undefined;
    }
  };
  const servers = (config: unknown): Record<string, unknown> => {
    const value = (config as { mcpServers?: unknown } | undefined)?.mcpServers;
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  };
  const user = json(join(home, ".claude.json"));
  const projects = user?.projects as Record<string, unknown> | undefined;
  const folder = repositoryRoot(cwd) ?? cwd;
  return {
    user: servers(user),
    project: servers(json(join(cwd, ".mcp.json"))),
    // On Windows Claude Code writes the folder with /, older versions with \ (F146), and the drive letter as the
    // current folder has it, c:/ or C:/ (#59): every entry of the same folder counts.
    local: Object.assign({}, ...Object.entries(projects ?? {}).filter(([key]) => sameFolder(key, folder)).map(([, config]) => servers(config))),
  };
}

/**
 * The git repository `folder` is in, for a worktree the main one; null outside git. Claude Code keeps the local scope there,
 * for every subfolder and worktree (F166 K10, tried with 2.1.358 on 2026-12-26). A submodule is its own root; the worktrees of
 * a bare repository, or of a submodule, share the git folder itself (F166-09, 2026-12-27). Without running git, whose
 * environment and configuration would count too.
 */
export function repositoryRoot(folder: string): string | null {
  for (let dir = folder; isAbsolute(dir); dir = dirname(dir)) {
    const git = join(dir, ".git");
    if (existsSync(git)) {
      try {
        if (!statSync(git).isFile()) return dir;
        const own = resolve(dir, /^gitdir: (.+)$/m.exec(readFileSync(git, "utf8"))![1]!.trim());
        const common = resolve(own, readFileSync(join(own, "commondir"), "utf8").trim());
        return basename(common) === ".git" ? dirname(common) : common;
      } catch {
        return dir;
      }
    }
    if (dirname(dir) === dir) break;
  }
  return null;
}

/** The same folder written with / or \ and, for a Windows path, with the drive letter in either case. */
function sameFolder(a: string, b: string): boolean {
  const norm = (path: string) => {
    const slashed = path.split(sep).join("/");
    return /^[a-z]:[\\/]/i.test(slashed) ? slashed.replaceAll("\\", "/").replace(/^./, (drive) => drive.toLowerCase()) : slashed;
  };
  return norm(a) === norm(b);
}

const run = realRun(process.platform);
const terminal = process.stdin.isTTY && process.stdout.isTTY;
const REAL: SetupDeps = {
  platform: process.platform,
  nodeVersion: process.versions.node,
  run,
  exists: existsSync,
  out: (text) => process.stdout.write(text),
  registered: () => registeredScopes(homedir(), process.cwd()),
  userEntry: () => clientServers(homedir(), process.cwd()).user[NAME],
  sharedLauncher: launcherStart,
  launcher: async (packageRoot) => {
    const { firstVersion, placeLauncher, registeredNode, stableNode, startScript } = await import("./launcher-install.ts");
    const { launcherPaths } = await import("./launcher/files.ts");
    const paths = launcherPaths(homedir());
    placeLauncher(packageRoot, paths);
    const start = startScript(paths);
    return { node: registeredNode(clientServers(homedir(), process.cwd()).user[NAME], start) ?? stableNode(), start, first: await firstVersion() };
  },
  tokensave: {
    platform: process.platform,
    arch: process.arch,
    release: release(),
    home: homedir(),
    cwd: process.cwd(),
    env: process.env,
    run,
    read: (path) => readFileSync(path, "utf8"),
    umask: (mask) => process.umask(mask),
    ask: terminal ? async (question) => (await import("./tokensave.ts")).askYes(question) : undefined,
  },
  panel: {
    icon: process.platform === "darwin" || process.platform === "win32",
    ask: terminal ? async (question) => (await import("./tokensave.ts")).askYes(question, undefined, true) : undefined,
    isOff: async () => (await import("./switches.ts")).choices(homedir()).panel !== "on",
    turnOff: async (say) => (await import("./switches.ts")).save(homedir(), { panel: false }, say),
  },
};

/** An entry that starts AIgentrica from a clone (ADR D10): its server path is neither npm's, npx's nor the launcher's. */
export function fromSource(entry: unknown): boolean {
  const args = (entry as { args?: unknown } | undefined)?.args;
  const script = Array.isArray(args) ? args.find((arg): arg is string => typeof arg === "string" && /server\.[jt]s$/.test(arg)) : undefined;
  return script !== undefined && installKind(script) === "source";
}

/** Where the server's own options start in a registered command: after the script or the package. */
const SCRIPT = /(?:^|[\\/])(?:server\.[jt]s|start\.mjs)$|^@aigentrica\/mcp(?:@.*)?$/;

/** The server's options in a registered command; none for a command of another shape. */
export function entryArgs(entry: unknown): string[] {
  const args = (entry as { args?: unknown } | null | undefined)?.args;
  if (!Array.isArray(args) || !args.every((arg): arg is string => typeof arg === "string")) return [];
  const script = args.findIndex((arg) => SCRIPT.test(arg));
  return script === -1 ? [] : args.slice(script + 1);
}

/**
 * The entries fixed by the command registered in Claude Code for the user, read as the server reads them. Not seen: a
 * registration inside one project, other clients, CLAUDE_CONFIG_DIR (the page says so). A command the server would
 * refuse fixes nothing.
 */
export const fixedEntries = (home: string): Partial<Config> => fixedBy(clientServers(home, home).user[NAME]);

/**
 * F166-07 (K11): the command a session in `root` starts, the closest to the project (local, .mcp.json, user), with the
 * entries it fixes. The panel, `status`, `doctor`, `history` and `projects` all read it here.
 */
export function registrationIn(home: string, root: string): { scope: Scope; fixed: Partial<Config> } {
  const servers = clientServers(home, root);
  const scope = (["local", "project"] as const).find((each) => Object.hasOwn(servers[each], NAME)) ?? "user";
  return { scope, fixed: fixedBy(servers[scope][NAME]) };
}
export const fixedIn = (home: string, root: string): Partial<Config> => registrationIn(home, root).fixed;

/** The same for one registered command. */
export function fixedBy(entry: unknown): Partial<Config> {
  try {
    const flags = serverFlags(entryArgs(entry));
    // Without the check there is nothing to install (launcher/main.ts).
    return flags.updateCheck === false ? { ...flags, autoUpdate: false } : flags;
  } catch {
    return {};
  }
}

/** An option without its value: `--lang=en` is `--lang`. */
const bare = (arg: string) => arg.split("=")[0]!;

/** The options in groups: each with its value, if it takes one. */
function optionPairs(args: readonly string[]): string[][] {
  const pairs: string[][] = [];
  for (const arg of args) {
    if (arg.startsWith("--")) pairs.push([arg]);
    else pairs.at(-1)?.push(arg);
  }
  return pairs;
}

/**
 * UX-161-19: the options of the registration there is, with `given` in place of the same ones; those the server would
 * refuse are all left out. `--panel` and `--no-panel` are the same option. `dropped`: the options of --drop.
 */
export function mergeFlags(entry: unknown, given: readonly string[], dropped: readonly string[] = []): string[] {
  const kept = entryArgs(entry);
  try {
    serverFlags(kept);
  } catch {
    return [...given];
  }
  const name = (flag: string) => bare(flag).replace("--no-panel", "--panel");
  const taken = new Set(["--no-ratings", ...given.filter((arg) => arg.startsWith("--")).map(name)]);
  return [...optionPairs(kept).filter(([flag]) => !dropped.includes(bare(flag!)) && !taken.has(name(flag!))).flat(), ...given];
}

/** The command the client starts the server with. */
export function serverCommand(mode: "add" | "install", platform: NodeJS.Platform, flags: string[], globalRoot = ""): string[] {
  if (mode === "install") return ["node", join(globalRoot, ...SERVER_IN_PACKAGE), ...flags.filter((flag) => flag !== "--no-auto-update")];
  const npx = ["npx", "-y", PACKAGE, ...flags];
  return platform === "win32" ? ["cmd", "/c", ...npx] : npx;
}

/** The command to type in the terminal, for the messages: the arguments with spaces in quotes. */
const shown = (args: string[]) => args.map((arg) => (/[\s"]/.test(arg) ? `"${arg}"` : arg)).join(" ");

interface SetupArgs {
  codex: CodexOptions | undefined;
  /** The server's own flags, forwarded to the registered command. */
  flags: string[];
  from: string | undefined;
  force: boolean;
  /** F165-07: options to take out of the registration there is, which is replaced and never removed first: the others and its variables stay. */
  drop: string[];
  /** F159: true with --tokensave, false with --no-tokensave, undefined to ask. */
  tokensave: boolean | undefined;
}

/** What --drop takes: every option a registration can hold (serverFlags). */
const DROPPABLE = ["lang", "agents", "panel", "no-panel", "no-history", "no-update-check", "no-auto-update"];

type CodexOptions = { history: boolean; shared: boolean };

function codexTarget(mode: string, clients: string[] | undefined, keys: string[]): CodexOptions | undefined {
  const history = keys.includes("use-history");
  const shared = keys.includes("use-launcher");
  if (!clients && !history && !shared) return undefined;
  const allowed = ["client", "lang", "agents", "panel", "no-panel", "use-history", "no-history", "use-launcher", "no-update-check", "no-auto-update"];
  if (mode !== "install" || clients?.length !== 1 || clients[0] !== "codex" || keys.some((key) => !allowed.includes(key)) ||
      (history && (!keys.includes("panel") || keys.includes("no-history")))) throw new Error(T.setup.codexUsage);
  return { history, shared };
}

/** The checked options of the command; a wrong one throws with the message for the user. */
function setupArgs(mode: "add" | "install", args: string[]): SetupArgs {
  const { values } = parseArgs({
    args,
    options: {
      "use-history": { type: "boolean" },
      "use-launcher": { type: "boolean" },
      client: { type: "string", multiple: true },
      project: { type: "boolean" },
      local: { type: "boolean" },
      lang: { type: "string" },
      agents: { type: "string" },
      panel: { type: "boolean" },
      "no-panel": { type: "boolean" },
      // ponytail: accepted and dropped since F120 (2.2.0), like the server does; to remove at 3.0.
      "no-ratings": { type: "boolean" },
      "no-update-check": { type: "boolean" },
      // F165-05: as the server accepts it, so the command that rewrites a registration with it works.
      "no-history": { type: "boolean" },
      // ponytail: --from installs from an npm pack .tgz, to try install before the release (F23-10).
      from: { type: "string" },
      // F150-07: the launcher's flag (ADR D10), and the replacement of a registration from a clone.
      "no-auto-update": { type: "boolean" },
      force: { type: "boolean" },
      drop: { type: "string", multiple: true },
      tokensave: { type: "boolean" },
      "no-tokensave": { type: "boolean" },
    },
  });
  const codex = codexTarget(mode, values.client, Object.keys(values));
  // F150: only the user scope; the old per-project registrations are found by doctor.
  if (values.project || values.local) throw new Error(T.setup.noProjectScope);
  if (mode === "add" && (values.from || values["no-auto-update"] || values.drop || values.tokensave || values["no-tokensave"])) throw new Error(T.setup.onlyInstall);
  if (values.tokensave && values["no-tokensave"]) throw new Error(T.setup.tokensaveBoth);
  const drop = values.drop ?? [];
  if (!drop.every((name) => DROPPABLE.includes(name))) throw new Error(T.setup.badDrop(DROPPABLE.join(", ")));
  const flags: string[] = [];
  if (values.lang !== undefined) {
    if (!isLang(values.lang)) throw new Error(T.server.langInvalid(values.lang));
    flags.push("--lang", values.lang);
  }
  if (values.agents !== undefined) {
    if (!/^[A-Za-z0-9,-]{1,300}$/.test(values.agents)) throw new Error(T.setup.badAgents);
    flags.push("--agents", values.agents);
  }
  if (values.panel && values["no-panel"]) throw new Error(T.server.panelBoth);
  if (values.panel) flags.push("--panel");
  if (values["no-panel"]) flags.push("--no-panel");
  if (values["no-update-check"]) flags.push("--no-update-check");
  if (values["no-history"]) flags.push("--no-history");
  if (values["no-auto-update"]) flags.push("--no-auto-update");
  return { codex, flags, from: values.from, force: values.force ?? false, drop: drop.map((name) => `--${name}`), tokensave: values["no-tokensave"] ? false : values.tokensave };
}

type Say = (line?: string) => void;

/** Never print MCP configuration or credentials. Only share a launcher when explicitly requested. */
function installCodex(deps: SetupDeps, flags: string[], options: CodexOptions, say: Say): number {
  const fail = (message: string) => {
    say(message);
    return 1;
  };
  const list = deps.run("codex", ["mcp", "list", "--json"], { timeout: 30_000 });
  if (list.missing) return fail(T.setup.codexMissing);
  if (list.status !== 0) return fail(T.setup.codexList);
  const prefix = join(homedir(), ".local", "share", "aigentrica-codex", VERSION);
  const server = options.shared ? deps.sharedLauncher?.() : join(prefix, "node_modules", ...SERVER_IN_PACKAGE);
  if (!server) return fail(T.setup.codexLauncher);
  const args = [server, ...flags.filter((flag) => !flag.startsWith("--no-"))];
  if (!flags.includes("--panel")) args.push("--no-panel");
  if (!options.history) args.push("--no-history");
  if (!options.shared || flags.includes("--no-update-check")) args.push("--no-update-check");
  if (!options.shared || flags.includes("--no-auto-update")) args.push("--no-auto-update");
  try {
    const servers: unknown = JSON.parse(list.stdout);
    if (!Array.isArray(servers) || !servers.every((entry) => typeof entry?.name === "string")) return fail(T.setup.codexList);
    const entry = servers.find((item) => item.name === NAME);
    if (entry) {
      const transport = entry.transport;
      if (!entry.enabled || transport?.type !== "stdio" || transport.command !== process.execPath ||
        JSON.stringify(transport.args) !== JSON.stringify(args) || !deps.exists(server)) return fail(T.setup.codexConflict);
      say(T.setup.codexReady);
      return 0;
    }
  } catch {
    return fail(T.setup.codexList);
  }
  if (!options.shared) {
    const install = deps.run("npm", ["install", "--prefix", prefix, "--ignore-scripts", PACKAGE]);
    if (install.missing) return fail(T.setup.noNpm);
    if (install.status !== 0 || !deps.exists(server)) return fail(T.setup.codexInstall);
  }
  const add = deps.run("codex", ["mcp", "add", NAME, "--", process.execPath, ...args], { timeout: 30_000 });
  if (add.status !== 0) return fail(T.setup.codexAdd);
  say(T.setup.codexReady);
  return 0;
}

/** Installs the package globally with npm: its folder, undefined if it failed (already said why). */
function installGlobally(deps: SetupDeps, from: string | undefined, say: Say): string | undefined {
  const install = deps.run("npm", ["install", "-g", from ?? PACKAGE]);
  if (install.missing) return void say(T.setup.noNpm);
  if (install.status !== 0) {
    say(T.setup.npmFailed(deps.platform === "win32"));
    if (install.stderr.trim()) say(install.stderr.trim());
    return undefined;
  }
  const root = deps.run("npm", ["root", "-g"]).stdout.trim();
  if (!root || !deps.exists(join(root, ...SERVER_IN_PACKAGE))) return void say(T.setup.serverMissing(root || T.setup.unknownRoot));
  say(T.setup.installed(from ? from : PACKAGE, root));
  return root;
}

export type Connected = { state: "same" } | { state: "added"; replaced: boolean } | { state: "missing" } | { state: "refused"; detail: string };

/**
 * The variables of an entry, as options of `claude mcp add`: before --scope, because --env takes every word that follows it.
 * ponytail: for the length of the command they are in the process arguments, visible to other users of the same computer
 * (risk accepted by the user, SEC-161-36, as SEC-CFG-04 in client-config.ts).
 */
function envArgs(entry: unknown): string[] {
  const env = (entry as { env?: unknown } | null | undefined)?.env;
  if (typeof env !== "object" || env === null) return [];
  return Object.entries(env).flatMap(([name, value]) => (typeof value === "string" ? ["--env", `${name}=${value}`] : []));
}
const addCommand = (scope: Scope, command: readonly string[], entry: unknown) => ["mcp", "add", ...envArgs(entry), "--scope", scope, NAME, "--", ...command];

/**
 * Registers `command` in place of `entry`, the registration of the same scope: one that is already that command is not
 * touched, one to replace keeps its variables (UX-161-19).
 */
export function connect(run: SetupDeps["run"], scope: Scope, command: readonly string[], entry: unknown): Connected {
  const now = entry as { command?: unknown; args?: unknown } | null | undefined;
  if (Array.isArray(now?.args) && JSON.stringify([now.command, ...now.args]) === JSON.stringify(command)) return { state: "same" };
  const removed = run("claude", ["mcp", "remove", NAME, "--scope", scope]);
  if (removed.missing) return { state: "missing" };
  const added = run("claude", addCommand(scope, command, entry));
  return added.status === 0 ? { state: "added", replaced: removed.status === 0 } : { state: "refused", detail: (added.stderr || added.stdout).trim() };
}

/** `connect` for the terminal; false if it failed (already said why). */
function register(deps: SetupDeps, scope: Scope, command: string[], version: string, say: Say): boolean {
  const entry = deps.userEntry?.();
  const manual = () => {
    say(T.setup.manual);
    say(`  ${shown(["claude", ...addCommand(scope, command, entry)])}`);
  };
  const done = connect(deps.run, scope, command, entry);
  if (done.state === "missing") {
    say(T.setup.noClaude);
    manual();
    say(T.setup.otherClients);
    return false;
  }
  if (done.state === "refused") {
    say(T.setup.addFailed);
    if (done.detail) say(done.detail);
    manual();
    return false;
  }
  say(done.state === "same" ? T.setup.same : T.setup.registered(version, T.setup.scope[scope], done.replaced));
  say(T.setup.command(shown(command)));
  return true;
}

/** The entries in the other scopes are reported. */
export function otherEntries(deps: Pick<SetupDeps, "registered">, scope: Scope, say: Say): void {
  for (const other of deps.registered?.().filter((s) => s !== scope) ?? []) say(T.setup.otherScope(T.setup.scope[other], NAME, other));
}

/**
 * install with the launcher (F150-07): the command to register and the version it runs, or undefined to register the
 * global folder's server as before (already said why). A launcher that cannot be placed is not a reason to stop.
 */
async function launcherCommand(deps: SetupDeps, root: string, flags: string[], say: Say): Promise<{ command: string[]; version: string } | undefined> {
  if (!deps.launcher) return undefined;
  let setup: LauncherSetup;
  try {
    setup = await deps.launcher(join(root, "@aigentrica", "mcp"));
  } catch (error) {
    say(T.setup.launcherFailed(String((error as Error).message ?? error).replace(/\p{Cc}/gu, " ")));
    return undefined;
  }
  if (setup.first.oldNpm) {
    say(T.setup.oldNpm(setup.first.oldNpm));
    return undefined;
  }
  if (!setup.first.version) {
    say(T.setup.launcherNoVersion(setup.first.message.replace(/\p{Cc}/gu, " ")));
    return undefined;
  }
  say(T.setup.launcherReady(setup.first.version));
  if (setup.first.kept) say(T.setup.launcherKept(VERSION, setup.first.version, setup.first.message.replace(/\p{Cc}/gu, " ")));
  if (!setup.node.stable) say(T.setup.nodeUnstable(setup.node.node));
  say(flags.includes("--no-auto-update") ? T.setup.autoUpdateOff : T.setup.autoUpdateOn);
  return { command: [setup.node.node, setup.start, ...flags], version: setup.first.version };
}

/**
 * F161-15 (R-161-24): the icon and the panel, by the version just registered; without a terminal only their commands.
 * F165-06: the first installation (`first`) asks whether to use the panel; a panel already off is only said.
 */
async function panelStep({ icon, ask, isOff, turnOff }: PanelDeps, run: SetupDeps["run"], base: string[], first: boolean, say: Say): Promise<void> {
  const t = T.setup;
  if (await isOff()) return say(t.panelStaysOff);
  if (!ask) {
    if (icon) say(t.iconByHand);
    say(t.panelByHand);
    return say(t.panelIsOn);
  }
  if (first) {
    for (const line of t.panelAbout(shownHistoryPath, MAX_DAYS)) say(line);
    const use = await ask(t.panelUse);
    // Ctrl-C or Ctrl-D is not a choice: the panel stays as it is.
    if (use === undefined) return say(t.panelIsOn);
    if (!use) {
      if (await turnOff(say)) say(t.panelOff);
      return;
    }
  }
  if (!icon) return say(t.panelByHand);
  if (!first && !(await ask(t.panelQuestion))) return;
  const [node, ...script] = base;
  for (const args of [["--icon"], []]) run(node!, [...script, "panel", ...args, "--lang", lang], { show: true });
}

/** Runs the command; returns the exit code. */
export async function runSetup(mode: "add" | "install", args: string[], deps: SetupDeps = REAL): Promise<number> {
  const say: Say = (line = "") => deps.out(`${line}\n`);
  let options: SetupArgs;
  try {
    options = setupArgs(mode, args);
  } catch (error) {
    say(`aigentrica ${mode}: ${(error instanceof Error ? error.message : String(error)).replace(/\p{Cc}/gu, " ")}`);
    return 1;
  }
  if (Number(deps.nodeVersion.split(".")[0]) < 22) {
    say(T.setup.oldNode(mode, deps.nodeVersion));
    say(`  npx -y ${PACKAGE} ${mode}`);
    return 1;
  }
  if (options.codex) return installCodex(deps, options.flags, options.codex, say);
  if (!options.force && fromSource(deps.userEntry?.())) {
    say(T.setup.sourceKept(mode));
    return 1;
  }
  const before = deps.userEntry?.();
  const root = mode === "install" ? installGlobally(deps, options.from, say) : "";
  if (root === undefined) return 1;
  const flags = mergeFlags(before, options.flags, options.drop);
  const viaLauncher = mode === "install" ? await launcherCommand(deps, root, flags, say) : undefined;
  const command = viaLauncher?.command ?? serverCommand(mode, deps.platform, flags, root);
  const kept = flags.slice(0, flags.length - options.flags.length);
  if (kept.length > 0) say(T.setup.kept(shown(kept)));
  if (!register(deps, "user", command, viaLauncher?.version ?? VERSION, say)) return 1;
  for (const option of options.drop) say(entryArgs(before).some((arg) => bare(arg) === option) ? T.setup.dropped(option) : T.setup.notThere(option));
  otherEntries(deps, "user", say);
  if (mode === "install" && deps.tokensave && options.tokensave !== false) {
    const { tokensaveStep } = await import("./tokensave.ts");
    await tokensaveStep(options.tokensave === true, deps.tokensave, say);
  }
  say(T.setup.restart);
  // `--panel` is a choice too; `--no-panel` is read back from the registration.
  const first = before === undefined && !options.flags.includes("--panel");
  if (mode === "install" && deps.panel) await panelStep(deps.panel, deps.run, command.slice(0, 2), first, say);
  return 0;
}
