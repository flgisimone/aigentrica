// GitHub read token (F141-03). Ported under MIT from aigentrica-archive 63555ae `credentials.ts` (same author, F141-01),
// reduced to one token: the keychain items «github» and «github.expires» of the service «aigentrica».
// - The system keychain through its own tool, run with execFile and the secret on stdin, never as an argument visible in
//   the process list; no dependency. A keychain tool's stderr is never read: `security -i` repeats the command line,
//   secret included, when it fails. macOS: `security -i` reads «add-generic-password … -X <hex>» from stdin (with `-w` the
//   secret on stdin is cut at 128 characters, tried on 2026-12-09). Linux: `secret-tool`, the secret on stdin.
// - No environment variable (F138-S6): the token goes in with the local `token` command or, since F142-08, the panel's
//   page (saveToken, one path for both), never with an MCP tool, and lives nowhere else (not in ~/.aigentrica, the
//   project, the history, the panel's answers or an error).
// - Fine-grained tokens only (AICA-06 R1, user's choice 2026-12-20): a classic token or gh's opens every repository.
// - verifyPermissions (F139-T1, AICA-06 R4): one call per permission, outcome yes or no, the body never read. Since F141-04
//   `token set` runs it on every state and code pair of the registry; a missing permission keeps the token (user's choice
//   2026-12-20): the reader then falls back to plan/.
// ponytail: no Windows keychain (PowerShell DPAPI) until someone uses it there: without a token the state comes from plan/.
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { parseArgs } from "node:util";
import { isRepo, readRegistry } from "./projects.ts";
import { T } from "./texts/index.ts";

const SERVICE = "aigentrica";
/** A fine-grained token: «github_pat_» and word characters; 1024 keeps the hex line of `security -i` (about 4 KB) whole. */
export const TOKEN = /^github_pat_\w{1,1013}$/;
const STORED = /^[\x21-\x7e]{1,1024}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// GitHub's fine-grained tokens last at most a year (2026-12); a date further on is a typing error.
const MAX_EXPIRY_DAYS = 366;
/** The days before the expiry from which `token status` warns. */
export const EXPIRY_WARN_DAYS = 14;

/** The time a keychain tool has, except the read of github.write after an approval (WRITE_READ_MS). */
const EXEC_MS = 10_000;
/** F142-04 W8: the read of github.write waits for the user at macOS's dialog, up to 120 seconds. */
export const WRITE_READ_MS = 120_000;

/**
 * Runs a keychain tool with `input` on stdin, killed after `timeout` ms: the exit code (-1 if it does not start or is
 * killed) and stdout. stderr is never read.
 */
export type Exec = (file: string, args: string[], input: string, timeout?: number) => Promise<{ code: number; stdout: string }>;

const exec: Exec = (file, args, input, timeout = EXEC_MS) =>
  new Promise((resolve) => {
    const child = execFile(file, args, { timeout, maxBuffer: 64 * 1024, windowsHide: true }, (error, stdout) =>
      resolve({ code: !error ? 0 : typeof error.code === "number" ? error.code : -1, stdout }),
    );
    child.stdin?.on("error", () => {}); // a tool that exits before reading
    child.stdin?.end(input);
  });

/** The read token, the write token (F142-03), and the expiry of each. */
export type Tool = "github" | "github.write";
export type Account = Tool | `${Tool}.expires`;

export interface Keychain {
  save(account: Account, value: string): Promise<boolean>;
  /** `timeout` only for github.write after an approval (W8); the other reads keep EXEC_MS. */
  read(account: Account, timeout?: number): Promise<string | undefined>;
  remove(account: Account): Promise<boolean>;
  /** Whether the item exists, without reading its secret: on macOS no dialog even for github.write (F142-03 W5). */
  has(account: Account): Promise<boolean>;
  /** Whether reading github.write asks the user (macOS's dialog); secret-tool on Linux does not (F142-03 W11). */
  asks: boolean;
}

const stored = (value: string | undefined) => (value !== undefined && STORED.test(value) ? value : undefined);

/** Whether a program is in one of PATH's folders: a look at the files, nothing run. */
const onPath = (name: string) => (process.env.PATH ?? "").split(delimiter).some((dir) => dir !== "" && existsSync(join(dir, name)));

/**
 * The system keychain, or undefined where there is none: Windows, and Linux without secret-tool (F155-05, #69), so that
 * every caller tells «no keychain» from «no token» with the same `!chain`.
 */
export function keychain(platform: NodeJS.Platform = process.platform, run: Exec = exec, found: (name: string) => boolean = onPath): Keychain | undefined {
  if (platform === "darwin") {
    const security = "/usr/bin/security";
    const remove = async (id: Account) => (await run(security, ["delete-generic-password", "-s", SERVICE, "-a", id], "")).code === 0;
    return {
      save: async (id, value) => {
        const hex = Buffer.from(value).toString("hex");
        if (id !== "github.write") return (await run(security, ["-i"], `add-generic-password -U -s ${SERVICE} -a ${id} -X ${hex}\n`)).code === 0;
        // F142-03 W3, W4: no trusted application (-T ""), so every read of the secret opens macOS's dialog, the second
        // gesture of an approved write; deleted and added again, because -U on such an item opens a dialog too.
        await remove(id);
        return (await run(security, ["-i"], `add-generic-password -s ${SERVICE} -a ${id} -T "" -X ${hex}\n`)).code === 0;
      },
      read: async (id, timeout) => {
        const { code, stdout } = await run(security, ["find-generic-password", "-s", SERVICE, "-a", id, "-w"], "", timeout);
        return code === 0 ? stored(stdout.replace(/\n$/, "")) : undefined;
      },
      remove,
      asks: true,
      has: async (id) => (await run(security, ["find-generic-password", "-s", SERVICE, "-a", id], "")).code === 0,
    };
  }
  if (platform === "linux" && found("secret-tool")) {
    const attributes = (id: Account) => ["service", SERVICE, "account", id];
    return {
      save: async (id, value) => (await run("secret-tool", ["store", "--label", `AIgentrica ${id}`, ...attributes(id)], value)).code === 0,
      read: async (id, timeout) => {
        const { code, stdout } = await run("secret-tool", ["lookup", ...attributes(id)], "", timeout);
        return code === 0 ? stored(stdout) : undefined;
      },
      remove: async (id) => (await run("secret-tool", ["clear", ...attributes(id)], "")).code === 0,
      asks: false,
      // ponytail: secret-tool has no lookup without the secret; it asks nothing anyway (F142-03 W11).
      has: async (id) => (await run("secret-tool", ["lookup", ...attributes(id)], "")).code === 0,
    };
  }
  return undefined;
}

/** Calendar days (UTC) from the day of `now` to `date` (YYYY-MM-DD): 0 today, negative once past. */
export const daysLeft = (date: string, now = Date.now()) => Math.round((Date.parse(date) - Date.parse(new Date(now).toISOString().slice(0, 10))) / 86_400_000);

/** The expiry saved with the token (the read one unless `tool` says otherwise). */
export async function expiryOf(chain: Keychain | undefined = keychain(), tool: Tool = "github"): Promise<string | undefined> {
  const date = await chain?.read(`${tool}.expires`);
  return date && DATE.test(date) ? date : undefined;
}

/**
 * The read token, for the GitHub reader only, at the moment of the call: undefined without a keychain or a valid token.
 * Whoever calls it never returns it, logs it or puts it in an error.
 */
// F143-07: no default keychain: with one, token(undefined) read the real keychain in a test and printed the token in its failure.
export async function token(chain: Keychain | undefined): Promise<string | undefined> {
  const value = await chain?.read("github");
  return value && TOKEN.test(value) ? value : undefined;
}

/** The permissions the read token needs (F139-A1): Metadata and Issues on the state repository, Pull requests and Actions on the code one. */
export type Permission = "metadata" | "issues" | "pulls" | "actions";
const API = "https://api.github.com/repos/";
const HEADERS = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "aigentrica" };

/**
 * One call per permission (F139-T1): true if GitHub answers 2xx. The body is never read, only the status; a network error,
 * a timeout or an invalid repository name is false. Never /user or the collaborators endpoint (F138-P4, F139-T2). On a
 * public repository a read passes even without the permission (AICA-06 R4). A redirect (a renamed or moved repository) is no, as
 * for the reader (AICA-03-01, F141-10).
 */
export async function verifyPermissions(
  secret: string,
  repos: { state: string; code: string },
  get: typeof fetch = fetch,
  which: readonly Permission[] = ["metadata", "issues", "pulls", "actions"],
): Promise<Partial<Record<Permission, boolean>>> {
  const paths: Record<Permission, [string, string]> = {
    metadata: [repos.state, ""],
    issues: [repos.state, "/issues?state=all&per_page=1"],
    pulls: [repos.code, "/pulls?state=all&per_page=1"],
    actions: [repos.code, "/actions/runs?per_page=1"],
  };
  const one = async ([repo, path]: [string, string]) => {
    if (!isRepo(repo)) return false;
    try {
      const response = await get(`${API}${repo}${path}`, { headers: { ...HEADERS, Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(10_000), redirect: "error" });
      await response.body?.cancel();
      return response.ok;
    } catch {
      return false;
    }
  };
  const keys = which;
  const results = await Promise.all(keys.map((k) => one(paths[k])));
  return Object.fromEntries(keys.map((k, i) => [k, results[i]!]));
}

/** The secret typed without echo in a terminal, or the whole of stdin from a pipe (the final newline dropped). */
function readSecret(prompt: string): Promise<string | undefined> {
  const stdin = process.stdin;
  if (!stdin.isTTY) return Promise.resolve(readFileSync(0, "utf8").replace(/\r?\n$/, ""));
  process.stderr.write(prompt);
  return new Promise((resolve) => {
    let typed = "";
    const done = (value: string | undefined) => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stderr.write("\n");
      resolve(value);
    };
    const onData = (chunk: Buffer) => {
      for (const char of chunk.toString("utf8")) {
        if (char === "\r" || char === "\n") return done(typed);
        if (char === "\u0003" || char === "\u0004") return done(undefined); // Ctrl-C, Ctrl-D
        typed = char === "\u007f" || char === "\b" ? typed.slice(0, -1) : typed + char;
      }
    };
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

interface TokenDeps {
  chain?: Keychain | undefined;
  input?: (prompt: string) => Promise<string | undefined>;
  out?: (text: string) => void;
  err?: (text: string) => void;
  /** The home of the registry, for the repositories to verify (F141-04). */
  home?: string;
  get?: typeof fetch;
}

type TokenArgs = { action: "status" } | { action: "set"; tool: Tool; expires: string } | { action: "remove"; tool: Tool };

/** The command asked for, undefined if the arguments are not exactly one of the three. */
function tokenArgs(args: string[]): TokenArgs | undefined {
  let positionals: string[];
  let expires: string | undefined;
  try {
    ({ positionals, values: { expires } } = parseArgs({ args, options: { lang: { type: "string" }, expires: { type: "string" } }, allowPositionals: true }));
  } catch {
    return undefined;
  }
  const [action, name, ...rest] = positionals;
  if (rest.length > 0) return undefined;
  if (action === "status") return name === undefined && expires === undefined ? { action } : undefined;
  if (name !== "github" && name !== "github.write") return undefined;
  if (action === "set" && expires !== undefined) return { action, tool: name, expires };
  if (action === "remove" && expires === undefined) return { action, tool: name };
  return undefined;
}

type Io = Required<Pick<TokenDeps, "out" | "err">>;

async function showTokens(chain: Keychain | undefined, { out }: Io): Promise<number> {
  if (!chain) return (out(T.token.noKeychain), 0);
  for (const t of ["github", "github.write"] as const) {
    const found = t === "github" ? (await token(chain)) !== undefined : await chain.has(t);
    const date = found ? await expiryOf(chain, t) : undefined;
    const days = date ? daysLeft(date) : undefined;
    out(`${t}: ${found ? T.token.present : T.token.absent}${date ? T.token.expires(date, days!) : ""}`);
    if (days !== undefined && days <= EXPIRY_WARN_DAYS) out(T.token.renew(t));
  }
  return 0;
}

async function removeToken(chain: Keychain | undefined, tool: Tool, { out, err }: Io): Promise<number> {
  const had = chain !== undefined && (await chain.has(tool));
  if (had && !(await chain.remove(tool))) return (err(T.token.removeFailed), 1); // VEGA-02
  if (chain && (await chain.has(`${tool}.expires`))) await chain.remove(`${tool}.expires`);
  if (!had) return (err(T.token.notStored), 1);
  out(T.token.removed);
  return 0;
}

async function setToken(chain: Keychain | undefined, tool: Tool, expires: string, input: NonNullable<TokenDeps["input"]>, deps: TokenDeps, { out, err }: Io): Promise<number> {
  if (!validExpiry(expires)) return (err(T.token.badExpiry(MAX_EXPIRY_DAYS)), 1);
  if (!chain) return (err(T.token.noKeychain), 1);
  const write = tool === "github.write";
  const secret = await input(write ? T.token.promptWrite : T.token.prompt);
  if (secret === undefined) return 1;
  const outcome = await saveToken(chain, tool, secret, expires);
  if (outcome !== "saved") return (err(outcome === "invalid" ? T.token.invalid : T.token.failed), 1);
  out(write ? T.token.savedWrite : T.token.saved);
  if (write && !chain.asks) out(T.token.noSecondGesture); // W11
  return reportPermissions(write, await verifyRegistry(tool, secret, deps.home ?? homedir(), deps.get), out);
}

/** The permissions found on the registry's repositories, one line each: 0 if none is missing. */
function reportPermissions(write: boolean, checked: Awaited<ReturnType<typeof verifyRegistry>>, out: Io["out"]): number {
  if (checked.length === 0) return (out(T.token.noRepos), 0);
  let complete = true;
  for (const { state, code, permissions } of checked) {
    out(write ? T.token.verifyingWrite(state) : T.token.verifying(state, code));
    for (const [perm, ok] of Object.entries(permissions)) {
      out(T.token.permission(perm, ok));
      complete &&= ok;
    }
  }
  if (!complete) out(write ? T.token.missingWrite : T.token.missing);
  return complete ? 0 : 1;
}

/**
 * `token status | set <tool> --expires <date> | remove <tool>`, tool github (read) or github.write (F142-03): 0 done,
 * 1 refused or failed, 2 wrong usage. Never prints a token, and never reads the write token's secret (W5): presence and
 * expiry only, so no command opens macOS's dialog; only an approved write in the panel does (F142-04).
 */
export async function runToken(args: string[], deps: TokenDeps = {}): Promise<number> {
  const { input = readSecret, out = (text: string) => process.stdout.write(`${text}\n`), err = (text: string) => process.stderr.write(`${text}\n`) } = deps;
  const io: Io = { out, err };
  const command = tokenArgs(args);
  if (!command) return (err(T.token.usage), 2);
  const chain = "chain" in deps ? deps.chain : keychain(); // undefined passed on purpose: no keychain
  if (command.action === "status") return showTokens(chain, io);
  if (command.action === "remove") return removeToken(chain, command.tool, io);
  return setToken(chain, command.tool, command.expires, input, deps, io);
}

/** An expiry the keychain takes: YYYY-MM-DD, from tomorrow to MAX_EXPIRY_DAYS. */
const validExpiry = (date: string) => {
  const days = DATE.test(date) ? daysLeft(date) : Number.NaN;
  return days >= 1 && days <= MAX_EXPIRY_DAYS;
};

/**
 * F142-08 R1: the one way a token enters the keychain, for `token set` and the panel's «Save token». Fine-grained only,
 * expiry required; the read token read back, the write token never (its read opens macOS's dialog, F142-03 W5); on a
 * failure both items are removed, so no half-saved token is left.
 */
export async function saveToken(chain: Keychain | undefined, tool: Tool, secret: string, expires: string): Promise<"saved" | "badExpiry" | "noKeychain" | "invalid" | "failed"> {
  if (!validExpiry(expires)) return "badExpiry";
  if (!chain) return "noKeychain";
  if (!TOKEN.test(secret)) return "invalid";
  // Read back: a keychain tool that cut or changed the token must not leave a token that does not work.
  const saved = (await chain.save(tool, secret)) && (tool === "github.write" ? await chain.has(tool) : (await chain.read(tool)) === secret);
  if (saved && (await chain.save(`${tool}.expires`, expires))) return "saved";
  await chain.remove(tool);
  await chain.remove(`${tool}.expires`);
  return "failed";
}

/**
 * F141-04: the permissions of `secret` on every distinct pair of the registry. The write token on the state repository
 * only, with the read half of its permissions: writing is checked by the first approved write. Status codes only (P-02).
 */
export async function verifyRegistry(tool: Tool, secret: string, home: string, get?: typeof fetch): Promise<{ state: string; code: string; permissions: Partial<Record<Permission, boolean>> }[]> {
  const write = tool === "github.write";
  const read = readRegistry(home);
  const pairs = new Map(
    ("projects" in read ? read.projects : []).flatMap((p) => (p.github ? [[write ? p.github.state : `${p.github.state} ${p.github.code}`, p.github] as const] : [])),
  );
  const out = [];
  for (const repos of pairs.values()) out.push({ ...repos, permissions: await verifyPermissions(secret, repos, get, write ? ["metadata", "issues"] : undefined) });
  return out;
}
