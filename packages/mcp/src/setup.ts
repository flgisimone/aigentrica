// `aigentrica-mcp add` and `aigentrica-mcp install` (F23): they register the server in Claude Code with a single command,
// the same on Mac, Windows and Linux. They call `claude mcp add` (and for install `npm install -g`) without a shell, with
// the arguments in an array: no PowerShell, cmd, zsh or bash quoting. The version is always this package's, pinned.
// - add: the server starts with npx (on Windows `cmd /c npx`, because npx is npx.cmd); user scope, --project or --local.
// - install: installs this version with npm -g and registers `node <global folder>/…/server.js` with user scope.
// A registration with the same name in the same scope is replaced: running again with a new version updates it.
// If Node ≥ 22, npm or claude are missing, it says so and prints the commands to run by hand.
// If AIgentrica is also registered in another scope, it says so after the registration (F30-08): Claude Code uses the
// one closest to the project and the user would see two different commands.
// Since F146 the server's key is «AIgentrica», the name Claude Code shows before every tool. A registration with the key
// before it, «aigentrica», keeps it: the user's permission rules name the tools with it (mcp__aigentrica__agent).
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, sep } from "node:path";
import { parseArgs } from "node:util";
import { VERSION } from "./prompt.ts";
import { isLang, T } from "./texts/index.ts";

/** The key of AIgentrica's server in Claude Code: part of its tools' identifiers, mcp__AIgentrica__agent. */
export const NAME = "AIgentrica";
// ponytail: the key before F146 (2.13.0), kept where it is found and never written elsewhere; to remove at 3.0.
export const OLD_NAME = "aigentrica";
const NAMES: readonly string[] = [NAME, OLD_NAME];
// The name before F54: its entry in the same scope is removed, in another scope it is reported.
const LEGACY = "agentrica";
const PACKAGE = `@aigentrica/mcp@${VERSION}`;
const SERVER_IN_PACKAGE = ["@aigentrica", "mcp", "dist", "mcp", "src", "server.js"];

export type Scope = "user" | "project" | "local";
export type Servers = Record<Scope, Record<string, unknown>>;
/** The scope Claude Code uses when a name is in more than one: the closest to the project. */
export const NEAREST: readonly Scope[] = ["local", "project", "user"];
export interface RunResult {
  status: number | null;
  stdout: string;
  stderr: string;
  /** The program is missing (ENOENT). */
  missing?: boolean;
}
export interface SetupDeps {
  platform: NodeJS.Platform;
  nodeVersion: string;
  run(command: string, args: string[]): RunResult;
  exists(path: string): boolean;
  out(text: string): void;
  /** The scopes in which a server with that name is already registered in Claude Code; absent in the tests that do not use it. */
  registered?(name: string): Scope[];
}

/**
 * On Windows npm and (if installed with npm) claude are .cmd files, which Node does not start without a shell: they go
 * through cmd.exe with every argument in quotes. The arguments are ours; with " or % (which cmd expands even inside
 * quotes) the command does not start and the one to run by hand is printed.
 * The command name stays without quotes: with `"npm"` cmd gives the .cmd a wrong %~dp0 (the current folder instead of
 * its own), and npm.cmd looks for node_modules\npm\bin\npm-cli.js in the user's project.
 */
export function cmdLine(command: string, args: string[]): string | undefined {
  if (!/^[A-Za-z0-9._-]+$/.test(command) || args.some((arg) => /["%\r\n]/.test(arg))) return undefined;
  return `"${[command, ...args.map((arg) => `"${arg}"`)].join(" ")}"`;
}

function realRun(platform: NodeJS.Platform) {
  return (command: string, args: string[]): RunResult => {
    const direct = spawnSync(command, args, { encoding: "utf8" });
    const missing = (direct.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
    if (!(missing && platform === "win32")) return { status: direct.status, stdout: direct.stdout ?? "", stderr: direct.stderr ?? "", missing };
    const line = cmdLine(command, args);
    if (!line) return { status: null, stdout: "", stderr: "", missing: true };
    const viaCmd = spawnSync("cmd.exe", ["/d", "/s", "/c", line], { encoding: "utf8", windowsVerbatimArguments: true });
    // cmd answers 9009 when the command does not exist.
    return { status: viaCmd.status, stdout: viaCmd.stdout ?? "", stderr: viaCmd.stderr ?? "", missing: viaCmd.status === 9009 };
  };
}

/**
 * The scopes with an AIgentrica entry, under one of `names`, in Claude Code's files: `mcpServers` of ~/.claude.json
 * (user), of the current folder in `projects` of the same file (local) and of ./.mcp.json (project). An unreadable file
 * does not count.
 * ponytail: it does not follow CLAUDE_CONFIG_DIR or a change of Claude Code's format. For the scope it writes, `register`
 * asks Claude Code itself; for the other scopes this is a help, not a check.
 */
export function registeredScopes(home: string, cwd: string, read = (path: string) => readFileSync(path, "utf8"), names = NAMES): Scope[] {
  const servers = clientServers(home, cwd, read);
  return (["user", "project", "local"] as const).filter((scope) => names.some((name) => Object.hasOwn(servers[scope], name)));
}

/** AIgentrica's key among the servers of one scope, the new one first; undefined if it is not there. */
export const keyIn = (servers: Record<string, unknown>): string | undefined => NAMES.find((name) => Object.hasOwn(servers, name));

/**
 * The key to write in `scope` (F146): the one already there, else the one in the scope nearest to the project, because
 * Claude Code starts one server for the same key in two scopes and two for two keys; else the new one.
 */
export function serverKey(servers: Servers, scope: Scope): string {
  return [scope, ...NEAREST].map((s) => keyIn(servers[s])).find((key) => key !== undefined) ?? NAME;
}

/** The `mcpServers` of each scope of Claude Code (empty if the file is missing or unreadable); same limits as above. */
export function clientServers(home: string, cwd: string, read = (path: string) => readFileSync(path, "utf8")): Servers {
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
  return {
    user: servers(user),
    project: servers(json(join(cwd, ".mcp.json"))),
    // On Windows Claude Code writes the folder with /, older versions with \ (F146-03).
    local: { ...servers(projects?.[cwd]), ...servers(projects?.[cwd.split(sep).join("/")]) },
  };
}

const REAL: SetupDeps = {
  platform: process.platform,
  nodeVersion: process.versions.node,
  run: realRun(process.platform),
  exists: existsSync,
  out: (text) => process.stdout.write(text),
  registered: (name) => registeredScopes(homedir(), process.cwd(), undefined, [name]),
};

/** The command the client starts the server with. */
export function serverCommand(mode: "add" | "install", platform: NodeJS.Platform, flags: string[], globalRoot = ""): string[] {
  if (mode === "install") return ["node", join(globalRoot, ...SERVER_IN_PACKAGE), ...flags];
  const npx = ["npx", "-y", PACKAGE, ...flags];
  return platform === "win32" ? ["cmd", "/c", ...npx] : npx;
}

/** The command to type in the terminal, for the messages: the arguments with spaces in quotes. */
const shown = (args: string[]) => args.map((arg) => (/[\s"]/.test(arg) ? `"${arg}"` : arg)).join(" ");

interface SetupArgs {
  scope: Scope;
  /** The server's own flags, forwarded to the registered command. */
  flags: string[];
  from: string | undefined;
}

/** The checked options of the command; a wrong one throws with the message for the user. */
function setupArgs(mode: "add" | "install", args: string[]): SetupArgs {
  const { values } = parseArgs({
    args,
    options: {
      project: { type: "boolean" },
      local: { type: "boolean" },
      lang: { type: "string" },
      agents: { type: "string" },
      panel: { type: "boolean" },
      "no-panel": { type: "boolean" },
      // ponytail: accepted and dropped since F120 (2.2.0), like the server does; to remove at 3.0.
      "no-ratings": { type: "boolean" },
      "no-update-check": { type: "boolean" },
      // ponytail: --from installs from an npm pack .tgz, to try install before the release (F23-10).
      from: { type: "string" },
    },
  });
  if (values.project && values.local) throw new Error(T.setup.projectAndLocal);
  if (mode === "install" && (values.project || values.local)) throw new Error(T.setup.installScope);
  if (mode === "add" && values.from) throw new Error(T.setup.fromOnlyInstall);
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
  return { scope: values.project ? "project" : values.local ? "local" : "user", flags, from: values.from };
}

type Say = (line?: string) => void;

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

/** The servers of each scope as `registered` tells them: only AIgentrica's keys. */
function knownServers(deps: SetupDeps): Servers {
  const servers: Servers = { user: {}, project: {}, local: {} };
  for (const name of NAMES) for (const scope of deps.registered?.(name) ?? []) servers[scope][name] = {};
  return servers;
}

/**
 * Registers `command` in Claude Code in place of an entry of the same scope: its key, undefined if it failed (already
 * said why). Both keys are removed first, so one server is left; which of them was there is Claude Code's own answer.
 */
function register(deps: SetupDeps, scope: Scope, command: string[], say: Say): string | undefined {
  const known = serverKey(knownServers(deps), scope);
  const remove = (name: string) => deps.run("claude", ["mcp", "remove", name, "--scope", scope]);
  const current = remove(NAME);
  const old = current.missing ? current : remove(OLD_NAME);
  const key = current.status === 0 ? NAME : old.status === 0 ? OLD_NAME : known;
  const addArgs = ["mcp", "add", "--scope", scope, key, "--", ...command];
  const manual = () => {
    say(T.setup.manual);
    say(`  ${shown(["claude", ...addArgs])}`);
  };
  if (current.missing) {
    say(T.setup.noClaude);
    manual();
    say(T.setup.otherClients);
    return undefined;
  }
  const added = deps.run("claude", addArgs);
  if (added.status !== 0) {
    say(T.setup.addFailed);
    if ((added.stderr || added.stdout).trim()) say((added.stderr || added.stdout).trim());
    manual();
    return undefined;
  }
  say(T.setup.registered(VERSION, T.setup.scope[scope], current.status === 0 || old.status === 0));
  say(T.setup.command(shown(command)));
  if (current.status === 0 && old.status === 0) say(T.setup.doubleRemoved(OLD_NAME, T.setup.scope[scope]));
  return key;
}

/** The entries in the other scopes are reported; one with the name before F54 in the same scope is removed. */
function otherEntries(deps: SetupDeps, scope: Scope, key: string, say: Say): void {
  for (const name of NAMES) {
    const text = name === key ? T.setup.otherScope : T.setup.otherKey;
    for (const other of deps.registered?.(name).filter((s) => s !== scope) ?? []) say(text(T.setup.scope[other], name, other));
  }
  for (const old of deps.registered?.(LEGACY) ?? []) {
    if (old !== scope) say(T.setup.otherScope(T.setup.scope[old], LEGACY, old));
    else if (deps.run("claude", ["mcp", "remove", LEGACY, "--scope", scope]).status === 0) say(T.setup.legacyRemoved(T.setup.scope[scope]));
  }
}

/** Runs the command; returns the exit code. */
export function runSetup(mode: "add" | "install", args: string[], deps: SetupDeps = REAL): number {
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
  const root = mode === "install" ? installGlobally(deps, options.from, say) : "";
  if (root === undefined) return 1;
  const key = register(deps, options.scope, serverCommand(mode, deps.platform, options.flags, root), say);
  if (key === undefined) return 1;
  otherEntries(deps, options.scope, key, say);
  say(T.setup.restart);
  return 0;
}
