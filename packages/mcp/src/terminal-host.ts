// F177-15: which of the panel's terminals a Claude Code session runs in, from the processes of this computer, so «Copy and go
// to the terminal» never gives the focus to a shell in place of the session (SEC-177-23). It reads the numbers of the
// processes and of their parents, never a command line.
import { execFile } from "node:child_process";
import { win32 } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const TIMEOUT_MS = 5_000;

export interface Process {
  parent: number;
  /** It has its terminal's keys: false for one suspended (Ctrl+Z) or in the background, where the shell has them. */
  front: boolean;
}

/** The lines of ps (pid, parent, group, group that has the terminal) or of Windows (pid, parent), which suspends nothing. */
export function parseProcesses(out: string): Map<number, Process> {
  const table = new Map<number, Process>();
  for (const line of out.split("\n")) {
    const [pid, parent, group, front] = line.trim().split(/\s+/).map(Number);
    if (pid && parent !== undefined) table.set(pid, { parent, front: group === front });
  }
  return table;
}

/** Every process of this computer; empty if the system does not say. */
export async function processes(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): Promise<Map<number, Process>> {
  const root = env.SystemRoot ?? "C:\\Windows";
  const [file, args] =
    platform === "win32"
      ? [win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoProfile", "-NonInteractive", "-Command", 'Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId)" }']]
      : ["/bin/ps", ["-axo", "pid=,ppid=,pgid=,tpgid="]];
  try {
    return parseProcesses((await run(file, args, { timeout: TIMEOUT_MS, windowsHide: true, maxBuffer: 4 * 1024 * 1024 })).stdout);
  } catch {
    return new Map();
  }
}

/**
 * The terminal, by its shell's pid in `shells`, that the session `pid` runs in and has the keys of; null for one opened
 * elsewhere, not in front, or started by another session, which is the one a paste would reach.
 */
export function hostOf(pid: number, sessions: ReadonlySet<number>, shells: ReadonlyMap<number, string>, table: ReadonlyMap<number, Process>): string | null {
  if (!table.get(pid)?.front) return null;
  const seen = new Set<number>();
  for (let at: number | undefined = pid; at && !seen.has(at); at = table.get(at)?.parent) {
    const terminal = shells.get(at);
    if (terminal) return terminal;
    if (at !== pid && sessions.has(at)) return null;
    seen.add(at);
  }
  return null;
}
