// F118-04: the panel changes Claude Code's configuration, only after a confirmation in the page: the Stitch server with
// its API key (until F150-09 also the pinned version of the «aigentrica» entry, now the launcher's job). Threat model SEC-CFG-01..09 and privacy
// requirements PRIV-STITCH-01..06 in plan/118 of the website repository.
// - The server never writes ~/.claude.json or .mcp.json: the client does, with `claude mcp`, without a shell.
// - The answers are a closed set (`ConfigResult`): neither the key nor the output of `claude` ever goes back to the page.
// - ponytail: the entry goes to `claude mcp add-json` as an argument, so for the length of the command the key is in the
//   process arguments, visible to other users of the same computer (risk accepted by the user, SEC-CFG-04). From stdin
//   (`add-json <name> -`) Claude Code refuses inside a session on purpose. On a shared computer: an environment variable
//   (`${STITCH_API_KEY}` in the header) instead of the key.
// - ponytail: no event in the panel activity or in the history (closed schema, F82): the write is the user's click.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { win32 } from "node:path";
import { cmdLine, missingOnWindows, type RunResult, type Scope } from "./setup.ts";

export const STITCH_URL = "https://stitch.googleapis.com/mcp";
/** F131-04: ten minutes, the per-server `timeout` field of Claude Code (code.claude.com/docs/en/mcp, checked 2026-12-16). */
export const STITCH_TIMEOUT_MS = 600_000;
/** A key: printable ASCII without spaces, so no CR/LF or other header injection (SEC-CFG-03). */
export const KEY = /^[\x21-\x7E]{10,512}$/;
const TIMEOUT_MS = 20_000;
/** The scope Claude Code uses when a name is in more than one: the closest to the project. */
const NEAREST: readonly Scope[] = ["local", "project", "user"];

export type Run = (command: string, args: string[]) => Promise<RunResult>;
export type ConfigFailure = "bad-key" | "exists" | "no-claude" | "failed" | "busy";
export type ConfigResult = { ok: true; scope: Scope } | { ok: false; reason: ConfigFailure };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The scope of a Stitch server (any name, an http entry with Stitch's host), never its headers (PRIV-STITCH-04). */
export function stitchScope(servers: Record<Scope, Record<string, unknown>>): Scope | null {
  for (const scope of NEAREST) {
    for (const entry of Object.values(servers[scope])) {
      if (!isRecord(entry) || typeof entry.url !== "string") continue;
      try {
        if (new URL(entry.url).host === "stitch.googleapis.com") return scope;
      } catch {
        // An invalid url is not Stitch.
      }
    }
  }
  return null;
}

/**
 * F129: npm installs `claude` on Windows as a claude.cmd shim (cmd-shim), which Node starts only through cmd.exe, and a
 * cmd.exe line cannot carry a JSON entry (" and %). The shim's last line names the real program next to it: that one
 * starts without a shell, so neither the entry nor the key reach a cmd.exe line (SEC-CFG-06). A .js goes to this Node.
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

/** `claude` without a shell, with a time limit (SEC-CFG-09); on Windows the npm shim's program, else the cmd.exe fallback of `install`. */
/** `cwd`: the project folder for the local and project scopes (F140-06: the single panel serves every project). */
export function runAsync(platform: NodeJS.Platform = process.platform, cwd?: string): Run {
  const once = (command: string, args: string[], verbatim = false) =>
    new Promise<RunResult>((resolve) => {
      let stdout = "";
      let stderr = "";
      const child = spawn(command, args, { cwd, timeout: TIMEOUT_MS, windowsVerbatimArguments: verbatim, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
      child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
      // The error is not passed on: its `spawnargs` holds the arguments, the key among them (SEC-CFG-06).
      child.on("error", (error: NodeJS.ErrnoException) => resolve({ status: null, stdout, stderr, missing: error.code === "ENOENT" }));
      child.on("close", (status) => resolve({ status, stdout, stderr }));
    });
  return async (command, args) => {
    const direct = await once(command, args);
    if (!(direct.missing && platform === "win32")) return direct;
    const shim = shimTarget(command, args);
    if (shim) return once(shim.command, shim.args);
    // cmdLine refuses " and %, which every JSON entry has: with a .cmd that is not npm's shim the page shows the command.
    const line = cmdLine(command, args);
    if (!line) return { status: null, stdout: "", stderr: "", missing: true };
    const viaCmd = await once("cmd.exe", ["/d", "/s", "/c", line], true);
    return { ...viaCmd, missing: missingOnWindows(command, viaCmd.status) };
  };
}

/** Writes Claude Code's configuration: one write at a time (SEC-CFG-08). */
export function clientWriter(run: Run) {
  let busy = false;
  const addJson = (name: string, entry: Record<string, unknown>, scope: Scope) => run("claude", ["mcp", "add-json", name, JSON.stringify(entry), "--scope", scope]);
  const once = async (write: () => Promise<ConfigResult>): Promise<ConfigResult> => {
    if (busy) return { ok: false, reason: "busy" };
    busy = true;
    try {
      return await write();
    } finally {
      busy = false;
    }
  };
  return {
    /** Stitch at user scope, never replacing an entry already there. */
    stitch: (servers: Record<Scope, Record<string, unknown>>, key: unknown) =>
      once(async () => {
        if (typeof key !== "string" || !KEY.test(key)) return { ok: false, reason: "bad-key" };
        if (stitchScope(servers) !== null || Object.hasOwn(servers.user, "stitch")) return { ok: false, reason: "exists" };
        // F131-04: Claude Code waits 60 s per request on an HTTP server; a Stitch generation can last minutes (timeout in ms).
        const added = await addJson("stitch", { type: "http", url: STITCH_URL, headers: { "X-Goog-Api-Key": key }, timeout: STITCH_TIMEOUT_MS }, "user");
        if (added.missing) return { ok: false, reason: "no-claude" };
        return added.status === 0 ? { ok: true, scope: "user" } : { ok: false, reason: "failed" };
      }),
  };
}
