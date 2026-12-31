// F155-05 (#69): how fresh plan/ is, and «Update plan/» from the panel, with git in the folder of a registered project.
// Where there is no keychain the state comes from plan/, so the page says how old it is and offers a pull, after a
// confirmation in the page (the user's choice, 2026-12-24). The pull (F155-02, AICA): the folder only from the registry,
// fixed arguments and no shell; no prompt can block it (no stdin, no terminal, GIT_TERMINAL_PROMPT=0, GCM_INTERACTIVE=never)
// and after PULL_MS the whole process group is stopped (SEC-155-02). The repository's hooks and configuration stay the
// user's, as in their terminal (SEC-155-03). stderr is read only to classify the failure, never sent back or logged:
// it can carry a remote's address with credentials (SEC-155-05).
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
/** SEC-161-03: inherited, these choose the repository in place of the folder git works in, `git -C` included. */
export const GIT_PLACE = /^GIT_(?:DIR|WORK_TREE|INDEX_FILE)$/i;
/** LC_ALL=C: git's messages in English, the only ones `failure` reads. */
const env = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !GIT_PLACE.test(name))), GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", LC_ALL: "C" });
/** The time git has for the pull; the reads of `planFreshness` have READ_MS. */
export const PULL_MS = 30_000;
const READ_MS = 2_000;

/** When plan/ last changed in a commit, the branch, and how many commits the remote has more since the last fetch (null: no upstream). */
export interface Freshness {
  lastCommit: string | null;
  branch: string | null;
  behind: number | null;
}

/** Local git only, no network: «behind» counts against the last fetch, not against the remote now. */
export async function planFreshness(root: string): Promise<Freshness> {
  const git = async (args: string[]) => {
    try {
      return (await run("git", args, { cwd: root, timeout: READ_MS, windowsHide: true, env: env() })).stdout.trim() || null;
    } catch {
      return null;
    }
  };
  const [lastCommit, branch, behind] = await Promise.all([git(["log", "-1", "--format=%cI", "--", "plan"]), git(["symbolic-ref", "--short", "-q", "HEAD"]), git(["rev-list", "--count", "HEAD..@{u}"])]);
  return { lastCommit, branch, behind: behind === null ? null : Number(behind) };
}

export interface Exit {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}
/** Runs git in `cwd` with `args`, stopped with its children after `timeout` ms. */
export type Git = (cwd: string, args: string[], timeout: number) => Promise<Exit>;

export const runGit: Git = (cwd, args, timeout) =>
  new Promise((resolve) => {
    // detached on POSIX: a session of its own, without the panel's terminal, so ssh cannot ask on /dev/tty, and a group
    // that the timeout stops whole (ssh and the remote helpers too, which execFile's timeout would leave running).
    const child = spawn("git", args, { cwd, env: env(), stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32", windowsHide: true });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
    child.stderr.on("data", (d: Buffer) => stderr.length < 64_000 && (stderr += d.toString()));
    let done = false;
    const end = (code: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
        else process.kill(-child.pid!, "SIGKILL");
      } catch {
        // already gone
      }
      // SEC-155-08: a process outside the group (a helper gone to the background) may still hold stderr, so «close»
      // would never come: the answer goes now, and the folder is free for another pull.
      end(null);
    }, timeout);
    child.on("error", () => end(-1));
    child.on("close", end);
  });

export type PullReason = "unknownProject" | "folderMissing" | "notRepo" | "busy" | "noUpstream" | "dirty" | "notFastForward" | "auth" | "network" | "timeout" | "failed";
export type PullResult = { ok: true; branch: string; commits: number } | { ok: false; reason: PullReason; branch?: string };

/** What a failed pull means, from git's English stderr; the text itself goes nowhere. */
export function failure(stderr: string): PullReason {
  if (/would be overwritten|Your local changes/i.test(stderr)) return "dirty";
  if (/Not possible to fast-forward|diverg|non-fast-forward|fatal: refusing to merge/i.test(stderr)) return "notFastForward";
  if (/no tracking information|no such ref was fetched/i.test(stderr)) return "noUpstream";
  if (/Authentication failed|could not read (Username|Password)|terminal prompts disabled|Permission denied|Permission to \S+ denied|403|Repository not found|access denied/i.test(stderr)) return "auth";
  if (/Could not resolve host|unable to access|Connection (timed out|refused|reset|closed)|Network is unreachable|Operation timed out|Could not read from remote/i.test(stderr)) return "network";
  return "failed";
}

const STATUS: Record<PullReason, number> = { unknownProject: 404, folderMissing: 409, notRepo: 422, busy: 409, noUpstream: 409, dirty: 409, notFastForward: 409, auth: 502, network: 502, timeout: 504, failed: 502 };
/** SEC-155-06: one pull per folder at a time. */
const running = new Set<string>();

export interface PullContext {
  resolve: (id: string) => { root: string; missing: boolean } | null;
  git?: Git;
}

/** «Update plan/»: `git pull --ff-only` in the project's folder, after the confirmation in the page; only the id is read. */
export async function pullPlan(ctx: PullContext, projectId: unknown): Promise<{ status: number; result: PullResult }> {
  const no = (reason: PullReason, branch?: string) => ({ status: STATUS[reason], result: { ok: false as const, reason, ...(branch ? { branch } : {}) } });
  const project = typeof projectId === "string" ? ctx.resolve(projectId) : null;
  if (!project) return no("unknownProject");
  if (project.missing) return no("folderMissing");
  const { root } = project;
  if (running.has(root)) return no("busy");
  running.add(root);
  const g = ctx.git ?? runGit;
  const read = async (...args: string[]) => {
    const r = await g(root, args, READ_MS);
    return r.code === 0 ? r.stdout.trim() : null;
  };
  try {
    if ((await read("rev-parse", "--show-toplevel")) === null) return no("notRepo");
    const branch = (await read("symbolic-ref", "--short", "-q", "HEAD")) ?? undefined;
    if (!branch || (await read("rev-parse", "--abbrev-ref", "@{u}")) === null) return no("noUpstream", branch);
    const status = await read("status", "--porcelain", "--untracked-files=no");
    if (status === null) return no("failed", branch);
    if (status !== "") return no("dirty", branch);
    const before = await read("rev-parse", "HEAD");
    const pulled = await g(root, ["pull", "--ff-only", "--no-rebase", "--no-recurse-submodules"], PULL_MS);
    if (pulled.timedOut) return no("timeout", branch);
    if (pulled.code !== 0) return no(failure(pulled.stderr), branch);
    const commits = before ? Number((await read("rev-list", "--count", `${before}..HEAD`)) ?? 0) : 0;
    return { status: 200, result: { ok: true, branch, commits } };
  } finally {
    running.delete(root);
  }
}
