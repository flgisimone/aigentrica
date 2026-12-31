// F161-04: «New project» from the panel, server side: from the form's values, where the project would be, whether it can
// be created there and the commands the user copies into a terminal. The panel runs none of them and this module writes
// nothing, lists no folder in an answer and logs no path (SEC-161-05). Contract: aigentrica-state
// docs/f161-architettura.md §2 and §3, with SEC-161-01…12 of audit/2026-12-25-f161/report-sicurezza.md.
import { execFile } from "node:child_process";
import { existsSync, lstatSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { projectKey, realRoot } from "./history.ts";
import { NETWORK, writtenPath } from "./panel-api.ts";
import { GIT_PLACE, runGit, type Git } from "./plan-git.ts";
import { readGitHubRepo } from "./project.ts";
import { isRepo, MAX_NAME, readRegistry, rootProblem } from "./projects.ts";
import { T } from "./texts/index.ts";
import { launcherStart } from "./via-launcher.ts";

const Text = z.string().max(5000);
/** Closed (SEC-161-10): the state repository has no visibility to choose, the code's must be said. */
export const FormSchema = z.strictObject({
  name: Text,
  folder: Text,
  lang: z.enum(["it", "en"]),
  /** How the commands are quoted; the first of the system without it. */
  shell: z.enum(["posix", "powershell", "cmd"]).optional(),
  github: z.strictObject({ owner: Text, repo: Text, visibility: z.enum(["private", "public"]), exists: z.boolean().optional() }).optional(),
});
type Form = z.infer<typeof FormSchema>;
type Quoting = NonNullable<Form["shell"]>;
type Field = "name" | "folder" | "owner" | "repo";

/** Never in a value of a command: controls, invisible formats and Unicode line separators (SEC-161-09). */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
/** An argument every shell reads as it is; no leading digit, which PowerShell could take for a number. */
const BARE = /^[A-Za-z/-][A-Za-z0-9_./:-]*$/;
/** SEC-161-09: cmd takes 8191 characters on a line. */
const MAX_CMD = 8000;

/**
 * F161-QA-01: what bash, zsh or PowerShell read between double quotes. A value with an apostrophe and none of these goes
 * there: '\'' of a Git Bash command, pasted in PowerShell by mistake, ends the string and runs the «(…)» of the name.
 * ponytail: with one of these in the path too, '\'' stays; the page says which shell the command is for.
 */
const READ_IN_DOUBLE = /["$`!\u201C-\u201E]|\\(?:\\|$)/;

/**
 * How each shell takes a value, and the characters it would read even between quotes. PowerShell takes the typographic
 * apostrophes for «'»; cmd's $ and ` are refused for a command pasted in another shell by mistake (SEC-161-07).
 */
const QUOTING: Record<Quoting, { refused: RegExp; quote: (value: string) => string; call: string }> = {
  posix: { refused: INVISIBLE, quote: (v) => (v.includes("'") && !READ_IN_DOUBLE.test(v) ? `"${v}"` : `'${v.replaceAll("'", "'\\''")}'`), call: "" },
  powershell: { refused: /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}"\u2018-\u201B]/u, quote: (v) => `'${v.replaceAll("'", "''")}'`, call: "& " },
  cmd: { refused: /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}"%!$`]/u, quote: (v) => `"${v}"`, call: "" },
};

/** The character as the message names it: an invisible one by its code. */
const shown = (char: string) => (INVISIBLE.test(char) ? `U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}` : char);

/** One line for the shell, without a final newline: Enter stays the user's. Or the character refused, or a line too long. */
export function commandLine(shell: Quoting, args: readonly string[]): { line: string } | { refused: string } | { tooLong: true } {
  const { refused, quote, call } = QUOTING[shell];
  for (const arg of args) {
    const bad = refused.exec(arg)?.[0];
    if (bad !== undefined) return { refused: shown(bad) };
  }
  const line = args.map((arg) => (BARE.test(arg) ? arg : quote(arg))).join(" ");
  const whole = BARE.test(args[0]!) ? line : call + line;
  return shell === "cmd" && whole.length > MAX_CMD ? { tooLong: true } : { line: whole };
}

/**
 * UX-161-04: the ways of quoting to choose from on this system, with the ids of the panel's terminals (findShells) each
 * is for. Not only the shells found: the commands can go to a terminal outside the panel. A terminal in none of them
 * (fish, tcsh) reads quotes in its own way, and the page says which shell the commands are for.
 */
export function shellChoices(platform: NodeJS.Platform): { id: Quoting; name: string; terminals: string[] }[] {
  if (platform !== "win32") return [{ id: "posix", name: T.newProject.posix, terminals: ["zsh", "bash"] }];
  return [
    { id: "powershell", name: "PowerShell", terminals: ["powershell", "pwsh"] },
    { id: "cmd", name: T.terminal.cmd, terminals: ["cmd"] },
    { id: "posix", name: "Git Bash", terminals: ["gitbash"] },
  ];
}

const NAME_CHAR = /[^\p{L}\p{M}\p{Nd} _\-.,'()+]/u;
const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d) *(?:\.|$)/i;

/** Why the name cannot be a folder's, on this system and in every shell (SEC-161-07); undefined if it can. */
export function nameProblem(name: string, platform: NodeJS.Platform): string | undefined {
  const t = T.newProject;
  if (!name.trim()) return t.nameEmpty;
  if (INVISIBLE.test(name)) return t.nameInvisible;
  const bad = NAME_CHAR.exec(name)?.[0];
  if (bad !== undefined) return t.nameCharacter(bad);
  if (name.length > MAX_NAME) return t.nameLong(MAX_NAME);
  if (name === "." || name === "..") return t.nameDots;
  if (platform !== "win32") return undefined;
  if (RESERVED.test(name)) return t.nameReserved(name);
  return /[. ]$/.test(name) ? t.nameEnd : undefined;
}

/** A name ending in .git is refused: GitHub drops it, so «x.git» would be «x». */
const repoProblem = (name: string) => (!isRepo(`a/${name}`) ? T.newProject.repo : /\.git$/i.test(name) ? T.newProject.repoGit : undefined);

/** The GitHub fields that cannot be used. */
function githubProblems({ owner, repo }: NonNullable<Form["github"]>): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  if (!isRepo(`${owner}/a`)) errors.owner = T.newProject.owner;
  const code = repoProblem(repo);
  if (code) errors.repo = code;
  return errors;
}

/** The real path of the folder the project goes in: a home or a drive's root is fine here, unlike for a project. */
export function parentFolder(home: string, written: string, platform: NodeJS.Platform): { real: string } | { problem: string } {
  const cleaned = writtenPath(written, home, platform);
  if ("problem" in cleaned) return { problem: T.panel.addPath[cleaned.problem] };
  const checked = rootProblem(cleaned.path, home);
  if ("problem" in checked && checked.problem === "notDir") return { problem: T.panel.addPath.notDir };
  if ("problem" in checked && checked.problem === "data") return { problem: T.newProject.reserved };
  const real = "real" in checked ? checked.real : realRoot(cleaned.path);
  if (NETWORK.test(real)) return { problem: T.panel.addPath.network };
  return INVISIBLE.test(real) ? { problem: T.newProject.folderInvisible } : { real };
}

type Place = "missing" | "empty" | "taken";

/** Where the project would be: its path, real if something is already there, and what is there. */
function destination(parent: string, name: string): { root: string; place: Place } {
  const path = join(parent, name);
  try {
    lstatSync(path);
  } catch (error) {
    return { root: path, place: (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "taken" };
  }
  try {
    const root = realRoot(path);
    return { root, place: statSync(root).isDirectory() && readdirSync(root).length === 0 ? "empty" : "taken" };
  } catch {
    // A broken link or a folder that cannot be read: something is there.
    return { root: path, place: "taken" };
  }
}

const GIT_MS = 2_000;

/**
 * A local read of git: its output, null when it answers no, "noGit" without a git that works (exit codes other than 128
 * too: macOS's stand-in without the developer tools). Throws past GIT_MS: the page offers to try again.
 */
export function readGit(cwd: string, args: string[]): Promise<string | null | "noGit"> {
  const env: NodeJS.ProcessEnv = { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" };
  for (const name of Object.keys(env)) if (GIT_PLACE.test(name)) delete env[name];
  return new Promise((resolve, reject) => {
    execFile("git", args, { cwd, timeout: GIT_MS, windowsHide: true, env }, (error, stdout) => {
      if (!error) return resolve(stdout.replace(/\r?\n$/, ""));
      if (error.killed) return reject(error);
      resolve(error.code === 128 ? null : "noGit");
    });
  });
}

/** Before the creation, the same check as init (initGit): inside a repository it makes none of its own. */
export async function repoBefore(cwd: string): Promise<"new" | "inside" | "noGit"> {
  const inside = await readGit(cwd, ["rev-parse", "--is-inside-work-tree"]);
  return inside === "noGit" ? "noGit" : inside === "true" ? "inside" : "new";
}

/** After it (SEC-161-01): `git -C` acts on the project only if the repository's root is its folder; both branches must be there. */
export async function repoAfter(root: string): Promise<"ready" | "noBranches" | "inside" | "noGit"> {
  const top = await readGit(root, ["rev-parse", "--show-toplevel"]);
  if (top === "noGit") return "noGit";
  if (!top) return "noBranches";
  if (realRoot(top) !== root) return "inside";
  const refs = ((await readGit(root, ["for-each-ref", "--format=%(refname)", "refs/heads/main", "refs/heads/develop"])) ?? "").split(/\r?\n/);
  return refs.includes("refs/heads/main") && refs.includes("refs/heads/develop") ? "ready" : "noBranches";
}

/** `root` is a repository of its own, not a folder inside another. */
async function ownRepo(root: string): Promise<boolean> {
  // A file as the working folder makes execFile throw: there is no repository to ask about.
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) return false;
  const top = await readGit(root, ["rev-parse", "--show-toplevel"]);
  return top !== null && top !== "noGit" && realRoot(top) === root;
}

/** `origin` of `root` is that repository of GitHub, whatever the case. */
const originIs = async (root: string, repo: string) => (await readGitHubRepo(root))?.toLowerCase() === `https://github.com/${repo}`.toLowerCase();

/** The branches git last saw on origin: no network. */
export async function pushedBranches(root: string): Promise<("main" | "develop")[]> {
  const refs = ((await readGit(root, ["for-each-ref", "--format=%(refname)", "refs/remotes/origin/main", "refs/remotes/origin/develop"])) ?? "").split(/\r?\n/);
  return (["main", "develop"] as const).filter((branch) => refs.includes(`refs/remotes/origin/${branch}`));
}

type Command = "create" | "repo" | "main" | "develop";

/** A registered folder against that repository of GitHub: whether its commands can run, and which are done. */
async function githubState(root: string, repo: string): Promise<{ repo: NewProject["repo"]; done: Command[] }> {
  const local = await repoAfter(root);
  if (local !== "ready" && local !== "noBranches") return { repo: local, done: [] };
  // «noBranches» can be a clone with main alone here: what is on GitHub is done all the same.
  if (await originIs(root, repo)) return { repo: local, done: ["repo", ...(await pushedBranches(root))] };
  const other = local === "ready" && ((await readGit(root, ["remote"])) ?? "").split(/\r?\n/).includes("origin");
  return { repo: other ? "otherRemote" : local, done: [] };
}

/** The GitHub commands, main pushed first so it becomes the default branch. The host is written: gh's own default can be a company's server (SEC-161-06). */
function githubCommands(root: string, { owner, repo, visibility, exists }: NonNullable<Form["github"]>): [Command, string[]][] {
  const push = (branch: string) => ["git", "-C", root, "push", "-u", "origin", branch];
  return [
    ["repo", exists ? ["git", "-C", root, "remote", "add", "origin", `https://github.com/${owner}/${repo}.git`] : ["gh", "repo", "create", `github.com/${owner}/${repo}`, `--${visibility}`, "--source", root, "--remote", "origin"]],
    ["main", push("main")],
    ["develop", push("develop")],
  ];
}

export interface NewProject {
  /** The id the project has, or will have once created: the page looks for it in /api/state. */
  id: string;
  root: string;
  /** Can be created, already in the registry, or a folder with something in it that is not registered. */
  state: "free" | "registered" | "taken";
  /**
   * Free: a repository of its own («new»), none because the folder is inside another, or no git. Registered, only with
   * GitHub asked: ready for its commands, or why not («otherRemote»: origin is another repository). Null: not looked at
   * (a registered folder that is gone included).
   */
  repo: "new" | "ready" | "noBranches" | "inside" | "noGit" | "otherRemote" | null;
  shells: ReturnType<typeof shellChoices>;
  shell: Quoting;
  /** create when free; the GitHub ones only when registered and ready (SEC-161-01, UX-161-02). */
  commands: Partial<Record<Command, string>>;
  /** Why there are no commands for this shell. */
  refused: string | null;
  /** The commands whose result is already there, read on this computer: the page hides them. */
  done: Command[];
}

/** The line for the shell, or why there is none. */
function lineFor(shell: Quoting, name: string, args: string[]): { line: string; refused: null } | { line: null; refused: string } {
  const made = commandLine(shell, args);
  if ("refused" in made) return { line: null, refused: T.newProject.pathCharacter(made.refused, name) };
  return "tooLong" in made ? { line: null, refused: T.newProject.tooLong } : { line: made.line, refused: null };
}

/** All the commands for the shell, or none and why. */
function compose(shell: Quoting, name: string, list: [Command, string[]][]): Pick<NewProject, "commands" | "refused"> {
  const commands: NewProject["commands"] = {};
  for (const [key, args] of list) {
    const made = lineFor(shell, name, args);
    if (made.line === null) return { commands: {}, refused: made.refused };
    commands[key] = made.line;
  }
  return { commands, refused: null };
}

export interface Target {
  id: string;
  root: string;
  place: Place;
  state: NewProject["state"];
}

/** Where the form's project is or would be, or the answer that refuses the form. */
export function newProjectTarget(home: string, { name, folder, github }: Form, platform: NodeJS.Platform): Target | { status: number; result?: { errors: Partial<Record<Field, string>> }; text?: string } {
  const errors: Partial<Record<Field, string>> = github ? githubProblems(github) : {};
  const badName = nameProblem(name, platform);
  if (badName) errors.name = badName;
  const parent = parentFolder(home, folder, platform);
  if ("problem" in parent) errors.folder = parent.problem;
  if ("problem" in parent || Object.keys(errors).length > 0) return { status: 422, result: { errors } };

  const { root, place } = destination(parent.real, name);
  const refusedRoot = destinationProblem(root, place, home);
  if (refusedRoot) return { status: 422, result: { errors: { folder: refusedRoot } } };

  const read = readRegistry(home);
  if ("error" in read) return { status: 500, text: T.panel.registryFailed };
  const id = projectKey(root);
  return { id, root, place, state: read.projects.some((p) => p.id === id) ? "registered" : place === "taken" ? "taken" : "free" };
}

/**
 * POST /api/new-project: 422 with one text per wrong field, otherwise the answer above. No pairing asked: the steps are
 * there also with the terminal off (R-161-15). `script` is the panel's own, used when the launcher has nothing to start.
 */
export async function newProject(home: string, sent: unknown, script = process.argv[1]!, platform: NodeJS.Platform = process.platform): Promise<{ status: number; result?: NewProject | { errors: Partial<Record<Field, string>> }; text?: string }> {
  const parsed = FormSchema.safeParse(sent);
  if (!parsed.success) return { status: 400, text: T.panel.badRequest };
  const { lang, github } = parsed.data;
  const shells = shellChoices(platform);
  const choice = parsed.data.shell ? shells.find((s) => s.id === parsed.data.shell) : shells[0];
  if (!choice) return { status: 400, text: T.panel.badRequest };

  const target = newProjectTarget(home, parsed.data, platform);
  if ("status" in target) return target;
  const { id, root, place, state } = target;
  const start = launcherStart(home);
  const aigentrica = [process.execPath, start ?? script];
  let repo: NewProject["repo"] = null;
  let list: [Command, string[]][] = [];
  const done: Command[] = state === "registered" ? ["create"] : [];
  try {
    if (state === "free") {
      repo = await repoBefore(place === "empty" ? root : dirname(root));
      list = [["create", [...aigentrica, "init", root, "--lang", lang]]];
    } else if (state === "registered" && github && place !== "missing") {
      const found = await githubState(root, `${github.owner}/${github.repo}`);
      repo = found.repo;
      done.push(...found.done);
      if (repo === "ready") list = githubCommands(root, github);
    }
  } catch {
    return { status: 500, text: T.panel.error };
  }
  return { status: 200, result: { id, root, state, repo, shells, shell: choice.id, ...compose(choice.id, choice.name, list), done } };
}

/** Why the destination cannot be used: the folder there can be a link to elsewhere, so its real path gets the parent's checks. */
function destinationProblem(root: string, place: Place, home: string): string | undefined {
  if (place === "missing") return root === join(realRoot(home), ".aigentrica") ? T.newProject.reserved : undefined;
  const checked = rootProblem(root, home);
  if ("problem" in checked && checked.problem === "data") return T.newProject.reserved;
  if (NETWORK.test(root)) return T.panel.addPath.network;
  return INVISIBLE.test(root) ? T.newProject.folderInvisible : undefined;
}

/** Closed, as FormSchema. */
const CloneSchema = z.strictObject({ repo: Text, folder: Text, shell: FormSchema.shape.shell, look: z.boolean().optional() });
/** The address the browser or GitHub's «Code» button gives; anything else is read as «owner/name». */
const ADDRESS = /^(?:https:\/\/github\.com\/|git@github\.com:)(.+?)(?:\.git)?\/?$/;
const LOOK_MS = 15_000;

export interface CloneProject {
  /** «owner/name», as understood from what was written. */
  repo: string;
  id: string;
  root: string;
  /** free: the command can run. cloning: git has started and not finished. ready: that repository, whole. taken: something else is there. */
  state: "free" | "cloning" | "ready" | "registered" | "taken";
  /** Only with `look`; unknown: no git, no access, no network, too slow. */
  contents: "empty" | "full" | "unknown" | null;
  shells: ReturnType<typeof shellChoices>;
  shell: Quoting;
  command: string | null;
  refused: string | null;
}

/** Git makes the folder at once and fills it later: «ready» needs a commit and no checkout still writing. */
async function cloneState(root: string, repo: string, registered: boolean, place: Place): Promise<CloneProject["state"]> {
  // A registered folder that is gone can be downloaded again in its place.
  if (place === "missing" || (!registered && place === "empty")) return "free";
  if (!(await ownRepo(root)) || !(await originIs(root, repo))) return "taken";
  if (registered) return "registered";
  const head = await readGit(root, ["rev-parse", "--verify", "HEAD^{commit}"]);
  return head && !existsSync(join(root, ".git", "index.lock")) ? "ready" : "cloning";
}

/** POST /api/projects/clone: where a repository would be downloaded, the command for it and how far it is. Writes nothing. */
export async function cloneProject(home: string, sent: unknown, git: Git = runGit, platform: NodeJS.Platform = process.platform): Promise<{ status: number; result?: CloneProject | { errors: { repo?: string; folder?: string } }; text?: string }> {
  const parsed = CloneSchema.safeParse(sent);
  if (!parsed.success) return { status: 400, text: T.panel.badRequest };
  const { repo: written, folder, look } = parsed.data;
  const shells = shellChoices(platform);
  const choice = parsed.data.shell ? shells.find((s) => s.id === parsed.data.shell) : shells[0];
  if (!choice) return { status: 400, text: T.panel.badRequest };

  const errors: { repo?: string; folder?: string } = {};
  const repo = ADDRESS.exec(written)?.[1] ?? written;
  const name = repo.slice(repo.indexOf("/") + 1);
  const badRepo = isRepo(repo) ? repoProblem(name) : T.newProject.cloneRepo;
  if (badRepo) errors.repo = badRepo;
  const parent = parentFolder(home, folder, platform);
  if ("problem" in parent) errors.folder = parent.problem;
  if ("problem" in parent || errors.repo) return { status: 422, result: { errors } };

  const { root, place } = destination(parent.real, name);
  const refusedRoot = destinationProblem(root, place, home);
  if (refusedRoot) return { status: 422, result: { errors: { folder: refusedRoot } } };

  const read = readRegistry(home);
  if ("error" in read) return { status: 500, text: T.panel.registryFailed };
  const id = projectKey(root);
  const url = `https://github.com/${repo}.git`;
  let state: CloneProject["state"];
  try {
    state = await cloneState(root, repo, read.projects.some((p) => p.id === id), place);
  } catch {
    return { status: 500, text: T.panel.error };
  }
  let contents: CloneProject["contents"] = null;
  if (look) {
    // stderr stays here: it can carry an address with credentials.
    const asked = await git(home, ["ls-remote", "--", url], LOOK_MS);
    contents = asked.code !== 0 ? "unknown" : asked.stdout.trim() ? "full" : "empty";
  }
  const made = state === "free" ? lineFor(choice.id, choice.name, ["git", "clone", url, root]) : { line: null, refused: null };
  return { status: 200, result: { repo, id, root, state, contents, shells, shell: choice.id, command: made.line, refused: made.refused } };
}
