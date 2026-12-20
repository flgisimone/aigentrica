// GitHub read token (F141-03). Ported under MIT from aigentrica-archive 63555ae `credentials.ts` (same author, F141-01),
// reduced to one token: the keychain items «github» and «github.expires» of the service «aigentrica».
// - The system keychain through its own tool, run with execFile and the secret on stdin, never as an argument visible in
//   the process list; no dependency. A keychain tool's stderr is never read: `security -i` repeats the command line,
//   secret included, when it fails. macOS: `security -i` reads «add-generic-password … -X <hex>» from stdin (with `-w` the
//   secret on stdin is cut at 128 characters, tried on 2026-12-09). Linux: `secret-tool`, the secret on stdin.
// - No environment variable (F138-S6): the token goes in with the local `token` command only, never with an MCP tool,
//   and lives nowhere else (not in ~/.aigentrica, the project, the history, the panel or an error).
// - Fine-grained tokens only (AICA-06 R1, user's choice 2026-12-20): a classic token or gh's opens every repository.
// - verifyPermissions (F139-T1, AICA-06 R4): one call per permission, outcome yes or no, the body never read. Since F141-04
//   `token set` runs it on every state and code pair of the registry; a missing permission keeps the token (user's choice
//   2026-12-20): the reader then falls back to plan/.
// ponytail: no Windows keychain (PowerShell DPAPI) until someone uses it there: without a token the state comes from plan/.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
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

/** Runs a keychain tool with `input` on stdin: the exit code (-1 if it does not start) and stdout. stderr is never read. */
export type Exec = (file: string, args: string[], input: string) => Promise<{ code: number; stdout: string }>;

const exec: Exec = (file, args, input) =>
  new Promise((resolve) => {
    const child = execFile(file, args, { timeout: 10_000, maxBuffer: 64 * 1024 }, (error, stdout) =>
      resolve({ code: !error ? 0 : typeof error.code === "number" ? error.code : -1, stdout }),
    );
    child.stdin?.on("error", () => {}); // a tool that exits before reading
    child.stdin?.end(input);
  });

export type Account = "github" | "github.expires";

export interface Keychain {
  save(account: Account, value: string): Promise<boolean>;
  read(account: Account): Promise<string | undefined>;
  remove(account: Account): Promise<boolean>;
}

const stored = (value: string | undefined) => (value !== undefined && STORED.test(value) ? value : undefined);

/** The system keychain, or undefined where there is none (Windows). */
export function keychain(platform: NodeJS.Platform = process.platform, run: Exec = exec): Keychain | undefined {
  if (platform === "darwin") {
    const security = "/usr/bin/security";
    return {
      save: async (id, value) =>
        (await run(security, ["-i"], `add-generic-password -U -s ${SERVICE} -a ${id} -X ${Buffer.from(value).toString("hex")}\n`)).code === 0,
      read: async (id) => {
        const { code, stdout } = await run(security, ["find-generic-password", "-s", SERVICE, "-a", id, "-w"], "");
        return code === 0 ? stored(stdout.replace(/\n$/, "")) : undefined;
      },
      remove: async (id) => (await run(security, ["delete-generic-password", "-s", SERVICE, "-a", id], "")).code === 0,
    };
  }
  if (platform === "linux") {
    const attributes = (id: Account) => ["service", SERVICE, "account", id];
    return {
      save: async (id, value) => (await run("secret-tool", ["store", "--label", `AIgentrica ${id}`, ...attributes(id)], value)).code === 0,
      read: async (id) => {
        const { code, stdout } = await run("secret-tool", ["lookup", ...attributes(id)], "");
        return code === 0 ? stored(stdout) : undefined;
      },
      remove: async (id) => (await run("secret-tool", ["clear", ...attributes(id)], "")).code === 0,
    };
  }
  return undefined;
}

/** Calendar days (UTC) from the day of `now` to `date` (YYYY-MM-DD): 0 today, negative once past. */
export const daysLeft = (date: string, now = Date.now()) => Math.round((Date.parse(date) - Date.parse(new Date(now).toISOString().slice(0, 10))) / 86_400_000);

/** The expiry saved with the token. */
export async function expiryOf(chain: Keychain | undefined = keychain()): Promise<string | undefined> {
  const date = await chain?.read("github.expires");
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
): Promise<Record<Permission, boolean>> {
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
  const keys = Object.keys(paths) as Permission[];
  const results = await Promise.all(keys.map((k) => one(paths[k])));
  return Object.fromEntries(keys.map((k, i) => [k, results[i]!])) as Record<Permission, boolean>;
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

export interface TokenDeps {
  chain?: Keychain | undefined;
  input?: (prompt: string) => Promise<string | undefined>;
  out?: (text: string) => void;
  err?: (text: string) => void;
  /** The home of the registry, for the repositories to verify (F141-04). */
  home?: string;
  get?: typeof fetch;
}

/** `token status | set github --expires <date> | remove github`: 0 done, 1 refused or failed, 2 wrong usage. Never prints a token. */
export async function runToken(args: string[], deps: TokenDeps = {}): Promise<number> {
  const { input = readSecret, out = (text: string) => process.stdout.write(`${text}\n`), err = (text: string) => process.stderr.write(`${text}\n`) } = deps;
  const chain = "chain" in deps ? deps.chain : keychain(); // undefined passed on purpose: no keychain
  let positionals: string[];
  let expires: string | undefined;
  try {
    ({ positionals, values: { expires } } = parseArgs({ args, options: { lang: { type: "string" }, expires: { type: "string" } }, allowPositionals: true }));
  } catch {
    positionals = [];
  }
  const [action, tool, ...rest] = positionals;
  const ok =
    rest.length === 0 &&
    ((action === "status" && tool === undefined && expires === undefined) ||
      (action === "set" && tool === "github" && expires !== undefined) ||
      (action === "remove" && tool === "github" && expires === undefined));
  if (!ok) return (err(T.token.usage), 2);

  if (action === "status") {
    if (!chain) return (out(T.token.noKeychain), 0);
    const found = await token(chain);
    const date = found ? await expiryOf(chain) : undefined;
    const days = date ? daysLeft(date) : undefined;
    out(`github: ${found ? T.token.present : T.token.absent}${date ? T.token.expires(date, days!) : ""}`);
    if (days !== undefined && days <= EXPIRY_WARN_DAYS) out(T.token.renew);
    return 0;
  }

  if (action === "remove") {
    const had = chain !== undefined && (await chain.read("github")) !== undefined && (await chain.remove("github"));
    if (chain && (await chain.read("github.expires")) !== undefined) await chain.remove("github.expires");
    if (!had) return (err(T.token.notStored), 1);
    out(T.token.removed);
    return 0;
  }

  const days = DATE.test(expires!) ? daysLeft(expires!) : Number.NaN;
  if (!(days >= 1 && days <= MAX_EXPIRY_DAYS)) return (err(T.token.badExpiry(MAX_EXPIRY_DAYS)), 1);
  if (!chain) return (err(T.token.noKeychain), 1);
  const secret = await input(T.token.prompt);
  if (secret === undefined) return 1;
  if (!TOKEN.test(secret)) return (err(T.token.invalid), 1);
  // Read back: a keychain tool that cut or changed the token must not leave a token that does not work.
  if (!(await chain.save("github", secret)) || (await chain.read("github")) !== secret || !(await chain.save("github.expires", expires!))) {
    await chain.remove("github");
    await chain.remove("github.expires");
    return (err(T.token.failed), 1);
  }
  out(T.token.saved);
  // F141-04: the permissions on every distinct pair of the registry, one line each; exit 1 if one is missing.
  const read = readRegistry(deps.home ?? homedir());
  const pairs = new Map(("projects" in read ? read.projects : []).flatMap((p) => (p.github ? [[`${p.github.state} ${p.github.code}`, p.github] as const] : [])));
  if (pairs.size === 0) return (out(T.token.noRepos), 0);
  let complete = true;
  for (const repos of pairs.values()) {
    out(T.token.verifying(repos.state, repos.code));
    for (const [name, ok] of Object.entries(await verifyPermissions(secret, repos, deps.get))) {
      out(T.token.permission(name, ok));
      complete &&= ok;
    }
  }
  if (!complete) out(T.token.missing);
  return complete ? 0 : 1;
}
