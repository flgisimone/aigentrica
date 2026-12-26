// F161-04: «New project» from the panel, server side: from the form's values, where the project would be, whether it can
// be created there and the commands the user copies into a terminal. The panel runs none of them and this module writes
// nothing, lists no folder in an answer and logs no path (SEC-161-05). Contract: aigentrica-state
// docs/f161-architettura.md §2 and §3, with SEC-161-01…12 of audit/2026-12-25-f161/report-sicurezza.md.
import { execFile } from "node:child_process";
import { lstatSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { projectKey, realRoot } from "./history.ts";
import { NETWORK, writtenPath } from "./panel-api.ts";
import { isRepo, MAX_NAME, readRegistry, rootProblem } from "./projects.ts";
import { GIT_PLACE } from "./terminal.ts";
import { T } from "./texts/index.ts";
import { launcherStart } from "./via-launcher.ts";

const Text = z.string().max(5000);
/** Closed (SEC-161-10): the state repository has no visibility to choose, the code's must be said. */
const FormSchema = z.strictObject({
  name: Text,
  folder: Text,
  lang: z.enum(["it", "en"]),
  /** How the commands are quoted; the first of the system without it. */
  shell: z.enum(["posix", "powershell", "cmd"]).optional(),
  github: z.strictObject({ owner: Text, repo: Text, visibility: z.enum(["private", "public"]), state: Text.optional() }).optional(),
});
type Form = z.infer<typeof FormSchema>;
type Quoting = NonNullable<Form["shell"]>;
type Field = "name" | "folder" | "owner" | "repo" | "state";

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

/** The GitHub fields that cannot be used. A name ending in .git is refused: GitHub drops it, so «x.git» would be «x». */
function githubProblems({ owner, repo, state }: NonNullable<Form["github"]>): Partial<Record<Field, string>> {
  const t = T.newProject;
  const repoProblem = (name: string) => (!isRepo(`a/${name}`) ? t.repo : /\.git$/i.test(name) ? t.repoGit : undefined);
  const errors: Partial<Record<Field, string>> = {};
  if (!isRepo(`${owner}/a`)) errors.owner = t.owner;
  const code = repoProblem(repo);
  if (code) errors.repo = code;
  if (state === undefined) return errors;
  const second = repoProblem(state) ?? (state.toLowerCase() === repo.toLowerCase() ? t.sameRepo : undefined);
  if (second) errors.state = second;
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
function readGit(cwd: string, args: string[]): Promise<string | null | "noGit"> {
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
async function repoBefore(cwd: string): Promise<"new" | "inside" | "noGit"> {
  const inside = await readGit(cwd, ["rev-parse", "--is-inside-work-tree"]);
  return inside === "noGit" ? "noGit" : inside === "true" ? "inside" : "new";
}

/** After it (SEC-161-01): `git -C` acts on the project only if the repository's root is its folder; both branches must be there. */
async function repoAfter(root: string): Promise<"ready" | "noBranches" | "inside" | "noGit"> {
  const top = await readGit(root, ["rev-parse", "--show-toplevel"]);
  if (top === "noGit") return "noGit";
  if (!top) return "noBranches";
  if (realRoot(top) !== root) return "inside";
  const refs = ((await readGit(root, ["for-each-ref", "--format=%(refname)", "refs/heads/main", "refs/heads/develop"])) ?? "").split(/\r?\n/);
  return refs.includes("refs/heads/main") && refs.includes("refs/heads/develop") ? "ready" : "noBranches";
}

type Command = "create" | "repo" | "main" | "develop" | "state" | "link";

/** The GitHub commands, main pushed first so it becomes the default branch. The host is written: gh's own default can be a company's server (SEC-161-06). */
function githubCommands(root: string, id: string, { owner, repo, visibility, state }: NonNullable<Form["github"]>, aigentrica: readonly string[]): [Command, string[]][] {
  const push = (branch: string) => ["git", "-C", root, "push", "-u", "origin", branch];
  const code: [Command, string[]][] = [
    ["repo", ["gh", "repo", "create", `github.com/${owner}/${repo}`, `--${visibility}`, "--source", root, "--remote", "origin"]],
    ["main", push("main")],
    ["develop", push("develop")],
  ];
  if (state === undefined) return code;
  return [
    ...code,
    ["state", ["gh", "repo", "create", `github.com/${owner}/${state}`, "--private"]],
    ["link", [...aigentrica, "projects", "github", id, "--state", `${owner}/${state}`, "--code", `${owner}/${repo}`]],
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
   * GitHub asked: ready for its commands, or why not. Null: not looked at (a registered folder that is gone included).
   */
  repo: "new" | "ready" | "noBranches" | "inside" | "noGit" | null;
  shells: ReturnType<typeof shellChoices>;
  shell: Quoting;
  /** create when free; the GitHub ones only when registered and ready (SEC-161-01, UX-161-02). */
  commands: Partial<Record<Command, string>>;
  /** Why there are no commands for this shell. */
  refused: string | null;
}

/** All the commands for the shell, or none and why. */
function compose(shell: Quoting, name: string, list: [Command, string[]][]): Pick<NewProject, "commands" | "refused"> {
  const commands: NewProject["commands"] = {};
  for (const [key, args] of list) {
    const made = commandLine(shell, args);
    if ("refused" in made) return { commands: {}, refused: T.newProject.pathCharacter(made.refused, name) };
    if ("tooLong" in made) return { commands: {}, refused: T.newProject.tooLong };
    commands[key] = made.line;
  }
  return { commands, refused: null };
}

/**
 * POST /api/new-project: 422 with one text per wrong field, otherwise the answer above. No pairing asked: the steps are
 * there also with the terminal off (R-161-15). `script` is the panel's own, used when the launcher has nothing to start.
 */
export async function newProject(home: string, sent: unknown, script = process.argv[1]!, platform: NodeJS.Platform = process.platform): Promise<{ status: number; result?: NewProject | { errors: Partial<Record<Field, string>> }; text?: string }> {
  const parsed = FormSchema.safeParse(sent);
  if (!parsed.success) return { status: 400, text: T.panel.badRequest };
  const { name, folder, lang, github } = parsed.data;
  const shells = shellChoices(platform);
  const choice = parsed.data.shell ? shells.find((s) => s.id === parsed.data.shell) : shells[0];
  if (!choice) return { status: 400, text: T.panel.badRequest };

  const errors: Partial<Record<Field, string>> = github ? githubProblems(github) : {};
  const badName = nameProblem(name, platform);
  if (badName) errors.name = badName;
  const parent = parentFolder(home, folder, platform);
  if ("problem" in parent) errors.folder = parent.problem;
  if ("problem" in parent || Object.keys(errors).length > 0) return { status: 422, result: { errors } };

  const { root, place } = destination(parent.real, name);
  // The folder can be a link to elsewhere: its real path gets the checks of the parent's.
  const refusedRoot = place === "missing" ? (root === join(realRoot(home), ".aigentrica") ? T.newProject.reserved : undefined) : linkedProblem(root, home);
  if (refusedRoot) return { status: 422, result: { errors: { folder: refusedRoot } } };

  const read = readRegistry(home);
  if ("error" in read) return { status: 500, text: T.panel.registryFailed };
  const id = projectKey(root);
  const state = read.projects.some((p) => p.id === id) ? "registered" : place === "taken" ? "taken" : "free";
  const start = launcherStart(home);
  const aigentrica = [process.execPath, start ?? script];
  let repo: NewProject["repo"] = null;
  let list: [Command, string[]][] = [];
  try {
    if (state === "free") {
      repo = await repoBefore(place === "empty" ? root : parent.real);
      list = [["create", [...aigentrica, "init", root, "--lang", lang]]];
    } else if (state === "registered" && github && place !== "missing") {
      repo = await repoAfter(root);
      if (repo === "ready") list = githubCommands(root, id, github, aigentrica);
    }
  } catch {
    return { status: 500, text: T.panel.error };
  }
  return { status: 200, result: { id, root, state, repo, shells, shell: choice.id, ...compose(choice.id, choice.name, list) } };
}

function linkedProblem(root: string, home: string): string | undefined {
  const checked = rootProblem(root, home);
  if ("problem" in checked && checked.problem === "data") return T.newProject.reserved;
  if (NETWORK.test(root)) return T.panel.addPath.network;
  return INVISIBLE.test(root) ? T.newProject.folderInvisible : undefined;
}
