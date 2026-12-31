// F177-07 (RQ5): «New project» creates the start files and sends them to an empty repository on GitHub, after a confirmation
// in the page that showed the repository, its visibility, the files, the author and the working rules (SEC-177-13…20).
// - prepare reads and gives an approval, kept in this process's memory only, single use, for APPROVAL_MS;
// - approve consumes it, reads everything again and goes on only if it is what was shown; then it runs this same package's
//   `init` and pushes the commit by its id, main first, then develop.
// A repository with anything in it is never written: no --force, no tags, and each branch only if GitHub does not have it.
// After a stop nothing is undone: the answer says what is done and carries a new approval for the rest.
// git's stderr is read only to say why it stopped, never sent back or logged: it can carry an address with credentials.
import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { dirname } from "node:path";
import { z } from "zod";
import { API, HEADERS } from "./github.ts";
import { newProjectFiles, registerProject } from "./init.ts";
import { LAUNCHER_CONTRACT, LAUNCHER_ENV } from "./launcher/contract.ts";
import { FormSchema, newProjectTarget, pushedBranches, readGit, repoAfter, repoBefore, type Target } from "./new-project.ts";
import { failure, GIT_PLACE, runGit, type Exit, type Git } from "./plan-git.ts";
import { GITHUB_REMOTE } from "./project.ts";
import { T, TEXTS } from "./texts/index.ts";

type Form = z.infer<typeof FormSchema>;
type Branch = "main" | "develop";
const BRANCHES = ["main", "develop"] as const;

/** Why the files are not on GitHub yet; the page says how to go on. */
export type Stop =
  /** On this computer: something else in the folder, the folder gone, no git, inside a repository, no commit, not the start files any more, origin is another repository. */
  | "taken" | "gone" | "noGit" | "inside" | "noCommit" | "changed" | "otherRemote"
  /** No name and email for the commit. */
  | "identity"
  /** What GitHub said, or that it did not answer; «filled»: someone wrote there after main was sent; «timeout»: whether the push arrived is read again. */
  | "notFound" | "notEmpty" | "filled" | "auth" | "workflow" | "refused" | "network" | "timeout" | "failed";

export interface FirstPush {
  id: string;
  root: string;
  /** What is already there, read again at every answer. */
  done: ("files" | "commit" | Branch)[];
  /** Of the first commit, by path. */
  files: string[];
  /** «Name <email>» of who wrote the commit and who made it, once if the same. */
  authors: string[];
  /** The commit's message, if it is not init's own: it would be published too. */
  message: string | null;
  /** The working rules of the common settings, written in AGENTS.md. */
  rules: string | null;
  /** What GitHub says to anyone; unknown counts as public. Null: not asked. */
  visibility: "public" | "private" | "unknown" | null;
  stopped: Stop | null;
  /** The files can be sent with this approval. */
  sendable: boolean;
  /** Null: nothing the panel can do. */
  approval: string | null;
}

export interface FirstPushContext {
  home: string;
  git?: Git;
  get?: typeof fetch;
  /** The server's script, for its `init`; the panel's own by default, so the files are the ones shown. */
  script?: string;
  now?: () => number;
}

type Answer = { status: number; result?: unknown; text?: string };
interface Seen extends Omit<FirstPush, "approval"> {
  state: Target["state"];
  sha: string | null;
  /** The start files by path and content, as one value. */
  digest: string;
  /** The repository already has the right `origin`. */
  origin: boolean;
}

/** As long as the approvals of the writes on GitHub (writes.ts). */
export const APPROVAL_MS = 10 * 60_000;
const LOOK_MS = 15_000;
const PUSH_MS = 120_000;
const INIT_MS = 60_000;
const MAX_PENDING = 20;
/** A renamed repository answers with another address: what was shown is not where the files would go. */
const STRICT = ["-c", "http.followRedirects=false"];

const pending = new Map<string, { form: Form; local: string; sent: string; expiresAt: number }>();
/** One creation or push per folder at a time. */
const running = new Set<string>();

const lines = (text: string | null) => (text ?? "").split(/\r?\n/).filter(Boolean);
/** readGit's answer, with «no git» as no answer. */
const local = async (cwd: string, args: string[]) => {
  const out = await readGit(cwd, args);
  return out === "noGit" ? null : out;
};

export function stopOf({ code, stderr, timedOut }: Exit): Stop {
  if (timedOut) return "timeout";
  if (code === -1) return "noGit";
  if (/Repository not found|returned error: 30\d/i.test(stderr)) return "notFound";
  if (/without [`'"]?workflow[`'"]? scope/i.test(stderr)) return "workflow";
  if (/stale info|\[rejected\]/i.test(stderr)) return "notEmpty";
  if (/\[remote rejected\]|GH0\d\d/.test(stderr)) return "refused";
  const reason = failure(stderr);
  return reason === "auth" || reason === "network" ? reason : "failed";
}

/** A blob's id as git computes it, with the repository's hash (SHA-1 or SHA-256, by its length). */
const blobId = (content: string, length: number) => createHash(length === 64 ? "sha256" : "sha1").update(`blob ${Buffer.byteLength(content)}\0`).update(content).digest("hex");

interface Commit {
  sha: string;
  files: string[];
  authors: string[];
  message: string | null;
  rules: string | null;
  digest: string;
}

const digestOf = (files: Map<string, string>) => createHash("sha256").update(JSON.stringify([...files])).digest("hex");

const COMMIT = ["%(objectname)", "%(parent)", "%(committerdate:unix)", "%(authorname) %(authoremail)", "%(committername) %(committeremail)"].join("%00");

/** The first commit, if main and develop are both it and it holds only the start files, as init writes them; else why not. */
async function startCommit(root: string, form: Form, home: string): Promise<Commit | Stop> {
  const repo = await repoAfter(root);
  if (repo === "noGit" || repo === "inside") return repo;
  if (repo === "noBranches") return "noCommit";
  const [develop, main, ...others] = lines(await local(root, ["for-each-ref", `--format=${COMMIT}`, "refs/heads/develop", "refs/heads/main"]));
  const [sha, parents, date, author, committer] = (main ?? "").split("\0");
  if (!sha || main !== develop || others.length > 0 || parents !== "") return "changed";
  // The date in the files is the day init ran, in UTC: the commit's.
  const { files, rules } = newProjectFiles(root, form.lang, home, new Date(Number(date) * 1000).toISOString().slice(0, 10));
  const paths: string[] = [];
  for (const entry of ((await local(root, ["ls-tree", "-r", "-z", sha])) ?? "").split("\0").filter(Boolean)) {
    const [, id, path] = /^100644 blob ([0-9a-f]+)\t(.+)$/s.exec(entry) ?? [];
    const content = path === undefined ? undefined : files.get(path);
    if (content === undefined || blobId(content, id!.length) !== id) return "changed";
    paths.push(path!);
  }
  // A file can be missing: the user's own global .gitignore leaves it out of the commit.
  const message = await local(root, ["show", "-s", "--format=%B", sha]);
  return paths.length === 0 ? "changed" : { sha, message: message?.trim() === TEXTS[form.lang].init.commit ? null : (message ?? "").trim(), files: paths, authors: [...new Set([author!, committer!])], rules: rules ?? null, digest: digestOf(files) };
}

/** Who git would write in the commit; empty without a name and an email. */
async function identity(cwd: string): Promise<string[]> {
  const found = await Promise.all(["GIT_AUTHOR_IDENT", "GIT_COMMITTER_IDENT"].map((name) => local(cwd, ["var", name])));
  return found.every((ident) => ident) ? [...new Set(found.map((ident) => ident!.replace(/ \d+ [+-]\d{4}$/, "")))] : [];
}

type Remote = { stopped: Stop } | { stopped: null; origin: boolean };

/** `origin`, if there is one, reads and pushes to that repository and nowhere else, whatever git's configuration rewrites. */
async function originOf(root: string, repo: string): Promise<Remote> {
  if (!lines(await local(root, ["remote"])).includes("origin")) return { stopped: null, origin: false };
  const fetches = lines(await local(root, ["remote", "get-url", "--all", "origin"]));
  const pushes = lines(await local(root, ["remote", "get-url", "--push", "--all", "origin"]));
  const same = [fetches, pushes].every((urls) => urls.length === 1 && GITHUB_REMOTE.exec(urls[0]!)?.[1]?.toLowerCase() === repo.toLowerCase());
  return same ? { stopped: null, origin: true } : { stopped: "otherRemote" };
}

/** SEC-177-20: what anyone sees, asked without a token, so nothing of the user's leaves; a private repository answers 404. */
async function visibilityOf(repo: string, get: typeof fetch): Promise<"public" | "private" | "unknown"> {
  try {
    const { status } = await get(API + repo, { headers: HEADERS, redirect: "error", signal: AbortSignal.timeout(LOOK_MS) });
    return status === 200 ? "public" : status === 404 ? "private" : "unknown";
  } catch {
    return "unknown";
  }
}

const addressOf = (repo: string) => `https://github.com/${repo}.git`;

/** What GitHub has: nothing, or only this commit from a push that stopped halfway; anything else is a stop. */
async function branchesOn(ctx: FirstPushContext, repo: string, root: string | null, sha: string | null, origin: boolean): Promise<{ stopped: Stop | null; sent: Branch[] }> {
  const asked = await (ctx.git ?? runGit)(root ?? ctx.home, [...STRICT, "ls-remote", origin ? "origin" : addressOf(repo)], LOOK_MS);
  // Without an answer, what git last saw there.
  if (asked.code !== 0) return { stopped: stopOf(asked), sent: origin ? await pushedBranches(root!) : [] };
  const refs = new Map(lines(asked.stdout).map((line) => line.split("\t").reverse() as [string, string]));
  const allowed = ["HEAD", ...BRANCHES.map((branch) => `refs/heads/${branch}`)];
  const sent = BRANCHES.filter((branch) => sha && refs.get(`refs/heads/${branch}`) === sha);
  return { stopped: [...refs].every(([name, id]) => id === sha && allowed.includes(name)) ? null : sent.length > 0 ? "filled" : "notEmpty", sent };
}

async function lookRemote(ctx: FirstPushContext, repo: string, root: string | null, sha: string | null): Promise<Pick<Seen, "stopped" | "visibility" | "origin"> & { sent: Branch[] }> {
  const remote: Remote = root ? await originOf(root, repo) : { stopped: null, origin: false };
  if (remote.stopped) return { stopped: remote.stopped, origin: false, sent: [], visibility: null };
  const there = await branchesOn(ctx, repo, root, sha, remote.origin);
  return { ...there, origin: remote.origin, visibility: there.stopped ? null : await visibilityOf(repo, ctx.get ?? fetch) };
}

const repoOf = ({ github }: Form) => (github ? `${github.owner}/${github.repo}` : null);

/** Before the creation: what init would write, and whether it could be sent. */
async function lookFree(ctx: FirstPushContext, form: Form, { id, root, place, state }: Target): Promise<Seen> {
  const cwd = place === "empty" ? root : dirname(root);
  const { files, rules } = newProjectFiles(root, form.lang, ctx.home);
  const before = await repoBefore(cwd);
  const authors = before === "new" ? await identity(cwd) : [];
  const seen = { id, root, state, done: [], files: [...files.keys()], authors, message: null, rules: rules ?? null, digest: digestOf(files), sha: null, visibility: null, origin: false, sendable: false };
  const here: Stop | null = before !== "new" ? before : authors.length === 0 ? "identity" : null;
  const repo = repoOf(form);
  if (here || !repo) return { ...seen, stopped: here };
  const remote = await lookRemote(ctx, repo, null, null);
  return { ...seen, stopped: remote.stopped, visibility: remote.visibility, sendable: !remote.stopped };
}

/** What a push that ends well leaves in git. */
async function track(root: string, branch: Branch, sha: string) {
  await local(root, ["update-ref", `refs/remotes/origin/${branch}`, sha]);
  await local(root, ["branch", `--set-upstream-to=origin/${branch}`, branch]);
}

/** After it: what is done and what is left to send. */
async function lookCreated(ctx: FirstPushContext, form: Form, { id, root, place, state }: Target): Promise<Seen> {
  const seen: Seen = { id, root, state, done: ["files"], files: [], authors: [], message: null, rules: null, digest: "", sha: null, visibility: null, origin: false, sendable: false, stopped: null };
  const repo = repoOf(form);
  if (place === "missing") return { ...seen, done: [], stopped: "gone" };
  const commit = await startCommit(root, form, ctx.home);
  if (typeof commit === "string") {
    const sent = repo && commit === "changed" && !(await originOf(root, repo)).stopped ? await pushedBranches(root) : [];
    return { ...seen, stopped: commit, done: commit === "changed" ? ["files", "commit", ...sent] : ["files"] };
  }
  const made: Seen = { ...seen, ...commit, done: ["files", "commit"] };
  if (!repo) return made;
  const { sent, ...remote } = await lookRemote(ctx, repo, root, commit.sha);
  // A push that arrived without its answer: git does not know, and the page reads from git what is on GitHub.
  if (remote.origin && !remote.stopped) {
    const known = await pushedBranches(root);
    for (const branch of sent) if (!known.includes(branch)) await track(root, branch, commit.sha);
  }
  return { ...made, ...remote, done: [...made.done, ...sent], sendable: !remote.stopped && (sent.length < BRANCHES.length || !remote.origin) };
}

async function look(ctx: FirstPushContext, form: Form): Promise<Seen | Answer> {
  const target = newProjectTarget(ctx.home, form, process.platform);
  if ("status" in target) return target;
  if (target.state === "registered") return lookCreated(ctx, form, target);
  if (target.state === "free") return lookFree(ctx, form, target);
  return { id: target.id, root: target.root, state: "taken", done: [], files: [], authors: [], message: null, rules: null, digest: "", sha: null, visibility: null, origin: false, sendable: false, stopped: "taken" };
}

/** What the user confirms: another value for any of these asks again. */
const localKey = ({ root, digest, authors, files, message, sha }: Seen) => JSON.stringify([root, digest, authors, [...files].sort(), message, sha]);
const sentKey = (seen: Seen) => JSON.stringify([localKey(seen), seen.visibility]);

/** The answer for the page, with an approval if there is something the panel can do. */
function offer(ctx: FirstPushContext, form: Form, seen: Seen, stopped = seen.stopped): Answer {
  const { state, sha: _, digest: __, origin: ___, ...shown } = seen;
  const now = (ctx.now ?? Date.now)();
  for (const [key, { expiresAt }] of pending) if (expiresAt < now || pending.size >= MAX_PENDING) pending.delete(key);
  const approval = state === "free" || seen.sendable ? randomBytes(16).toString("hex") : null;
  if (approval) pending.set(approval, { form, local: localKey(seen), sent: sentKey(seen), expiresAt: now + APPROVAL_MS });
  return { status: 200, result: { ...shown, stopped, approval } satisfies FirstPush };
}

/** `init` of this same package, in a process of its own: it sets the language of the texts it writes with. False: it refused. */
function runStart(ctx: FirstPushContext, root: string, lang: Form["lang"]): Promise<boolean> {
  // On Windows git's HOME can be another folder: it stays, or the author would not be the one shown.
  const env: NodeJS.ProcessEnv = { ...process.env, [process.platform === "win32" ? "USERPROFILE" : "HOME"]: ctx.home, [LAUNCHER_ENV]: String(LAUNCHER_CONTRACT) };
  for (const name of Object.keys(env)) if (GIT_PLACE.test(name)) delete env[name];
  return new Promise((resolve) => {
    // How it went is read from the folder and git: init ends well also without a commit.
    const child = execFile(process.execPath, [...process.execArgv, ctx.script ?? process.argv[1]!, "init", root, "--lang", lang], { cwd: dirname(root), env, timeout: INIT_MS, windowsHide: true }, (error) => resolve(!error || !!error.killed));
    child.stdin?.end();
  });
}

/** The commit by its id to the branches GitHub does not have, main first so it becomes the default; why it stopped, or null. */
async function send(ctx: FirstPushContext, repo: string, { root, sha, origin }: Seen): Promise<Stop | null> {
  const git = ctx.git ?? runGit;
  if (!origin && (await local(root, ["remote", "add", "origin", addressOf(repo)])) === null) return "failed";
  const stop = async (stopped: Stop, arrived: number): Promise<Stop> => {
    // Nothing got there: without the origin added here, another repository can still be chosen.
    if (!origin && arrived === 0 && stopped !== "timeout") await local(root, ["remote", "remove", "origin"]);
    return stopped;
  };
  const added = await originOf(root, repo);
  // It stays: its addresses are what the page asks to look at.
  if (added.stopped) return added.stopped;
  for (const branch of BRANCHES) {
    // Read again right before: the lease below looks only at its own branch, not at what else came meanwhile.
    // ponytail: git has no «only if the repository is empty»; between this read and the push a moment is left.
    const there = await branchesOn(ctx, repo, root, sha, true);
    if (there.stopped) return stop(there.stopped, there.sent.length);
    if (!there.sent.includes(branch)) {
      // An empty lease: only if GitHub has no such branch now, whatever was read before.
      const pushed = await git(root, [...STRICT, "push", "--no-follow-tags", "--recurse-submodules=no", `--force-with-lease=refs/heads/${branch}:`, "origin", `${sha}:refs/heads/${branch}`], PUSH_MS);
      if (pushed.code !== 0) return stop(stopOf(pushed), there.sent.length);
    }
    await track(root, branch, sha!);
  }
  return null;
}

const ApproveSchema = z.strictObject({ approval: z.string().regex(/^[0-9a-f]{32}$/), send: z.boolean() });

/** POST /api/new-project/prepare: creates and sends nothing. */
export async function prepareFirstPush(ctx: FirstPushContext, sent: unknown): Promise<Answer> {
  const parsed = FormSchema.safeParse(sent);
  if (!parsed.success) return { status: 400, text: T.panel.badRequest };
  try {
    const seen = await look(ctx, parsed.data);
    return "status" in seen ? seen : offer(ctx, parsed.data, seen);
  } catch {
    return { status: 500, text: T.panel.error };
  }
}

/** Creates and sends what was confirmed; `asked` false: only on this computer. */
async function carryOut(ctx: FirstPushContext, form: Form, confirmed: { local: string; sent: string }, asked: boolean): Promise<Answer> {
  const before = await look(ctx, form);
  if ("status" in before) return before;
  const repo = asked ? repoOf(form) : null;
  if (repo && !before.sendable) return offer(ctx, form, before);
  if (repo ? sentKey(before) !== confirmed.sent : localKey(before) !== confirmed.local) return { status: 409, text: T.newProject.changed };
  let seen = before;
  if (before.state === "free") {
    const made = await runStart(ctx, before.root, form.lang);
    let after = await look(ctx, form);
    // The files are there but not in the registry, which init writes last: it was stopped (a signature waiting for its
    // passphrase) or found the registry busy.
    if (made && "state" in after && after.state === "taken") {
      registerProject(after.root, form.name, form.lang, ctx.home);
      after = await look(ctx, form);
    }
    if ("status" in after) return after;
    seen = after;
    // The commit is not the one shown (another author for this folder, a changed file): nothing leaves, the page asks again.
    if (repo && seen.sendable && sentKey({ ...seen, sha: null }) !== confirmed.sent) return offer(ctx, form, seen);
  }
  if (!repo || !seen.sendable) return offer(ctx, form, seen);
  const stopped = await send(ctx, repo, seen);
  const end = await look(ctx, form);
  // Read again after a push without an answer: if everything arrived, it did not stop.
  if ("status" in end) return end;
  // «Not empty» is told apart from «filled» by what GitHub has now.
  return offer(ctx, form, end, end.done.includes("develop") && !end.stopped ? null : stopped === "notEmpty" ? (end.stopped ?? stopped) : (stopped ?? end.stopped));
}

/** POST /api/new-project/approve: the approval is consumed before anything else, so a double click acts once. */
export async function approveFirstPush(ctx: FirstPushContext, sent: unknown): Promise<Answer> {
  const parsed = ApproveSchema.safeParse(sent);
  if (!parsed.success) return { status: 400, text: T.panel.badRequest };
  const { approval, send: asked } = parsed.data;
  const confirmed = pending.get(approval);
  pending.delete(approval);
  if (!confirmed || confirmed.expiresAt < (ctx.now ?? Date.now)()) return { status: 409, text: T.newProject.expired };
  const root = JSON.parse(confirmed.local)[0] as string;
  if (running.has(root)) return { status: 409, text: T.newProject.busy };
  running.add(root);
  try {
    return await carryOut(ctx, confirmed.form, confirmed, asked);
  } catch {
    return { status: 500, text: T.panel.error };
  } finally {
    running.delete(root);
  }
}
