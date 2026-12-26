// F161-14: where the `claude` program is, for the installer's page. A program opened from the Finder or the Start menu does
// not have the terminal's PATH, so a name is not enough (F161-11). In order: the paths of Claude Code's installers, what
// the user's login shell answers (macOS) or the PATH (Windows), then the copy inside the VS Code extension or Claude's
// application, for those who never installed the command (UX-161-16). All of them write the same ~/.claude.json.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { accessSync, constants, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { posix, win32 } from "node:path";

export interface FoundClaude {
  path: string;
  /** Its folder: on Windows it goes first in the child's PATH and `claude` starts by name (SEC-161-31). */
  dir: string;
  /** The program that carries this copy; absent for an installed command. */
  inside?: string;
}

export interface FindEnv {
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
  home: string;
  /** Whether the path is a file this user can run. */
  runs(path: string): boolean;
  /** The names in a folder; empty if it cannot be read. */
  list(dir: string): string[];
  /** The output of a program, with its input closed and a time limit. */
  output(command: string, args: string[]): string;
}

const SHELL_TIMEOUT_MS = 5_000;

export const realEnv = (): FindEnv => ({
  platform: process.platform,
  env: process.env,
  home: homedir(),
  runs: (path) => {
    try {
      accessSync(path, constants.X_OK);
      return statSync(path).isFile();
    } catch {
      return false;
    }
  },
  list: (dir) => {
    try {
      return readdirSync(dir);
    } catch {
      return [];
    }
  },
  output: (command, args) => spawnSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: SHELL_TIMEOUT_MS, killSignal: "SIGKILL", windowsHide: true }).stdout ?? "",
});

function knownPaths({ platform, env, home }: FindEnv): string[] {
  if (platform === "win32") {
    const { join } = win32;
    return [
      join(home, ".local", "bin", "claude.exe"),
      env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Microsoft", "WinGet", "Links", "claude.exe"),
      env.APPDATA && join(env.APPDATA, "npm", "claude.cmd"),
    ].filter((path): path is string => Boolean(path));
  }
  return [posix.join(home, ".local", "bin", "claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude", posix.join(home, ".npm-global", "bin", "claude")];
}

/**
 * The programs with that name in the PATH's folders, never in the current one. Without where.exe, whose answer loses the
 * accents of a user's name (F161-QA-04). Only what Windows starts: npm also writes a `claude` without extension, for Git Bash.
 */
export const onWindowsPath = (e: Pick<FindEnv, "env" | "runs">, name: string): string[] =>
  (e.env.PATH ?? e.env.Path ?? "")
    .split(";")
    .filter((dir) => win32.isAbsolute(dir))
    .flatMap((dir) => [".exe", ".cmd"].map((ext) => win32.join(dir, name + ext)))
    .filter((path) => e.runs(path));

/**
 * SEC-161-31: the login shell also prints whatever the user's profile prints, so the answer is only what stands between
 * two random marks, and only an absolute path: an alias or a function is not one.
 */
function fromShell(e: FindEnv): string[] {
  if (e.platform === "win32") return onWindowsPath(e, "claude");
  const answer = askShell(e, "command -v claude").trim();
  return posix.isAbsolute(answer) && !/[\r\n]/.test(answer) ? [answer] : [];
}

/** What `script` (a constant of ours) prints in the user's login shell, zsh or bash; empty if it does not answer in time. */
export function askShell(e: FindEnv, script: string): string {
  const shell = e.env.SHELL && /\/(?:zsh|bash)$/.test(e.env.SHELL) ? e.env.SHELL : "/bin/zsh";
  const mark = randomBytes(12).toString("hex");
  return e.output(shell, ["-lic", `printf '%s' ${mark}; ${script}; printf '%s' ${mark}`]).split(mark)[1] ?? "";
}

/** Names like «2.1.358» or «anthropic.claude-code-2.1.358-darwin-arm64», from the newest version. */
function newestFirst(names: string[], pattern: RegExp): string[] {
  const version = (name: string) => pattern.exec(name)?.slice(1, 4).map(Number);
  return names
    .filter((name) => version(name))
    .sort((a, b) => {
      const [x, y] = [version(a)!, version(b)!];
      return y[0]! - x[0]! || y[1]! - x[1]! || y[2]! - x[2]!;
    });
}

/**
 * The copies inside other programs. The extension's path and the one of Claude's application were read on macOS: the
 * application 20.3155.1 keeps its copy one folder below the version, named after the build (F165-08), older ones right in
 * the version's folder (anthropics/claude-code#90748). On Windows its two folders come from Anthropic's page on data
 * storage and were not seen here. A wrong path finds nothing and the page says how to install Claude Code.
 */
function insidePrograms(e: FindEnv): { path: string; inside: string }[] {
  const windows = e.platform === "win32";
  const { join } = windows ? win32 : posix;
  const exe = windows ? "claude.exe" : "claude";
  const editors = [["VS Code", ".vscode"], ["VS Code Insiders", ".vscode-insiders"], ["Cursor", ".cursor"]] as const;
  const found: { path: string; inside: string }[] = editors.flatMap(([inside, folder]) => {
    const dir = join(e.home, folder, "extensions");
    return newestFirst(e.list(dir), /^anthropic\.claude-code-(\d+)\.(\d+)\.(\d+)(?:-|$)/).map((name) => ({ path: join(dir, name, "resources", "native-binary", exe), inside }));
  });
  const apps = windows
    ? [e.env.APPDATA && join(e.env.APPDATA, "Claude"), e.env.LOCALAPPDATA && join(e.env.LOCALAPPDATA, "Packages", "Claude_pzs8sxrjxfjjc", "LocalCache", "Roaming", "Claude")]
    : [join(e.home, "Library", "Application Support", "Claude")];
  for (const app of apps) {
    if (!app) continue;
    const dir = join(app, "claude-code");
    for (const name of newestFirst(e.list(dir), /^(\d+)\.(\d+)\.(\d+)$/)) {
      const version = join(dir, name);
      for (const folder of [version, ...e.list(version).map((build) => join(version, build))]) {
        if (!windows) found.push({ path: join(folder, "claude.app", "Contents", "MacOS", exe), inside: "Claude" });
        found.push({ path: join(folder, exe), inside: "Claude" });
      }
    }
  }
  return found;
}

/** The `claude` to use, or undefined. */
export function findClaude(e: FindEnv = realEnv()): FoundClaude | undefined {
  const { dirname } = e.platform === "win32" ? win32 : posix;
  const known = knownPaths(e).find((path) => e.runs(path)) ?? fromShell(e).find((path) => e.runs(path));
  if (known) return { path: known, dir: dirname(known) };
  const copy = insidePrograms(e).find(({ path }) => e.runs(path));
  return copy && { ...copy, dir: dirname(copy.path) };
}
