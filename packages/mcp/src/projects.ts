// Registry of projects (F140-03): ~/.aigentrica/projects.json, the list of folders the single panel may read. It is the
// only file with the projects' real paths (F138-P1): everywhere else a project is its id, the projectKey of history.ts,
// so the history needs no migration. Written only by `aigentrica-mcp projects` and, from F140-06, by the panel after an
// approval in the page, never by an MCP tool (F138-S3). Contract: aigentrica-state docs/f140-pannello-per-progetto.md §2.
import { lstatSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { clearPreview, KEY, projectKey, realRoot } from "./history.ts";
import { safeDir, takeLock, writePrivate } from "./local-files.ts";
import { VERSION } from "./prompt.ts";
import { isLang, T, type Lang } from "./texts/index.ts";

const MAX_PROJECTS = 100;
export const MAX_NAME = 80;
export const MAX_REGISTRY_BYTES = 200_000;
/** The versions of projects.json this package reads (F138-S8): any other is refused, never overwritten. 2 since F141-04, 3 since F150-08. */
const REGISTRY_VERSIONS = [1, 2, 3] as const;

// «owner/repo» on GitHub (F141-04); a name of dots only would move the URL to another path of the API.
const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/(?!\.\.?$)[A-Za-z0-9._-]{1,100}$/;
export const isRepo = (repo: string) => REPO.test(repo);
const owner = (repo: string) => repo.split("/")[0]!.toLowerCase();

/** Days of the token the setup path proposes (F143-01, the user's choice of 2026-12-20). */
export const TOKEN_DAYS = 90;
/** F142-08: the write token is proposed shorter, as on the site's Install page (noSecondGesture: keep it short). */
export const WRITE_TOKEN_DAYS = 30;

/**
 * F143-02: the link that opens GitHub's form for a fine-grained token with name, owner, expiry and the read permissions
 * already chosen (docs.github.com, «Pre-filling fine-grained personal access token details using URL parameters»,
 * verified 2026-12-20). The repositories cannot be chosen by URL: the text names them.
 */
export function tokenLink(name: string, state: string, now = Date.now(), write = false): string {
  // AISA-12: the creation date keeps the name unique when the token is renewed; GitHub's limit is 40 characters, cut on
  // whole characters.
  const date = new Date(now).toISOString().slice(0, 10);
  // F142-08: the write token, Issues in write on the state repository only (F142-03), its name marked «write».
  const label = write ? `AIgentrica write ${name}` : `AIgentrica ${name}`;
  const query = new URLSearchParams({
    name: `${[...label].slice(0, 29).join("").trimEnd()} ${date}`,
    target_name: state.split("/")[0]!,
    expires_in: String(write ? WRITE_TOKEN_DAYS : TOKEN_DAYS),
    metadata: "read",
    ...(write ? { issues: "write" } : { issues: "read", pull_requests: "read", actions: "read" }),
  });
  return `https://github.com/settings/personal-access-tokens/new?${query}`;
}

// ponytail: quotes only when needed, with double quotes, which sh, PowerShell and cmd all read; a root with " or $ is not escaped.
const shellArg = (path: string) => (/^[\w./:\\-]+$/.test(path) ? path : `"${path}"`);

/** The expiry date of a token created today from tokenLink, as YYYY-MM-DD in UTC like credentials.ts daysLeft. */
export const tokenExpiry = (now = Date.now(), days = TOKEN_DAYS) => new Date(now + days * 86_400_000).toISOString().slice(0, 10);

export const dataDir = (home = homedir()) => join(home, ".aigentrica");
export const registryPath = (home = homedir()) => join(dataDir(home), "projects.json");
export const questionsDir = (home = homedir()) => join(dataDir(home), "questions");
const shownRegistryPath = "~/.aigentrica/projects.json";

// Closed schema (§2.4): an unknown key makes the file invalid. The name has no control or format characters (F140-S-04:
// bidi marks would change how other names read in the panel).
export const NAME = /^[^\p{Cc}\p{Cf}]+$/u;
const NOT_NAME = /[\p{Cc}\p{Cf}]/gu;
const ProjectSchema = z.strictObject({
  id: z.string().regex(KEY),
  name: z.string().min(1).max(MAX_NAME).regex(NAME),
  root: z.string().min(1).max(4096),
  addedAt: z.iso.datetime(),
  // F141-04 (F138-S4): the state and code repositories, set only by `projects github`, never read from the project.
  github: z.strictObject({ state: z.string().regex(REPO), code: z.string().regex(REPO) }).optional(),
  // F150-08: the project's language (F87-03), which before F150 was --lang in its .mcp.json; set by `projects lang` and
  // `migrate`. The server started in this folder takes it before its own --lang and the configuration.
  lang: z.enum(["it", "en"]).optional(),
});
const RegistrySchema = z.strictObject({
  version: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  packageVersion: z.string().max(50),
  projects: z.array(ProjectSchema).max(MAX_PROJECTS),
});
export type Project = z.infer<typeof ProjectSchema>;

/** A registry of a known version and shape, for `backup --restore` (F140-09). */
export const validRegistry = (data: unknown) => RegistrySchema.safeParse(data).success;

type RegistryRead = { projects: Project[] } | { error: "version"; version: string } | { error: "invalid" | "unsafe" };

/** The registry: missing means empty. An entry whose id is not the key of its root is dropped (§2.2), and so is a repeated id. */
export function readRegistry(home = homedir()): RegistryRead {
  const path = registryPath(home);
  let text: string;
  try {
    if (!safeDir(dataDir(home))) return { error: "unsafe" };
    const stat = lstatSync(path);
    // F140-SEC-08-01: a regular file of this user, as panel.json and the session and question files.
    if (!stat.isFile() || (process.platform !== "win32" && stat.uid !== process.getuid?.()) || stat.size > MAX_REGISTRY_BYTES) return { error: "invalid" };
    text = readFileSync(path, "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? { projects: [] } : { error: "invalid" };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "invalid" };
  }
  const version = (data as { version?: unknown } | null)?.version;
  if (!(REGISTRY_VERSIONS as readonly unknown[]).includes(version)) return { error: "version", version: String(version).slice(0, 20) };
  const parsed = RegistrySchema.safeParse(data);
  if (!parsed.success) return { error: "invalid" };
  const seen = new Set<string>();
  const projects = parsed.data.projects.filter((p) => p.id === projectKey(p.root) && !seen.has(p.id) && seen.add(p.id));
  return { projects };
}

const inside = (child: string, parent: string) => {
  const rel = relative(parent, child);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
};

type RootProblem = "notDir" | "system" | "home" | "data";

/** Why a folder cannot be registered (F138-S3, F140-A-03), or null; `real` is its real path. */
export function rootProblem(folder: string, home = homedir()): { problem: RootProblem } | { real: string } {
  let real: string;
  try {
    // F140-S-01: the case stored on disk, so «/USERS» is /Users on macOS and the id is the server's projectKey(realRoot(cwd)).
    real = realRoot(folder);
    if (!statSync(real).isDirectory()) return { problem: "notDir" };
  } catch {
    return { problem: "notDir" };
  }
  let realHome = home;
  try {
    realHome = realRoot(home);
  } catch {
    // A home that does not exist contains nothing: the other checks still apply.
  }
  const data = join(realHome, ".aigentrica");
  if (dirname(real) === real) return { problem: "system" };
  if (real === realHome || inside(realHome, real)) return { problem: "home" };
  if (real === data || inside(real, data)) return { problem: "data" };
  return { real };
}

class RegistryError extends Error {
  readonly reason: "version" | "invalid" | "unsafe" | "busy" | "full";
  readonly version: string;
  constructor(reason: RegistryError["reason"], version = "") {
    super(reason);
    this.reason = reason;
    this.version = version;
  }
}

/**
 * Reads, changes and writes the registry under projects.lock, taken exclusively so the command and the panel do not lose
 * each other's changes. A lock left by a dead pid is removed once. `ponytail:` no waiting on a busy lock: both writers
 * are quick and run on a person's request, so «try again» is enough; add a short retry if it ever shows.
 */
export function updateRegistry(change: (projects: Project[]) => Project[], home = homedir()): Project[] {
  const dir = dataDir(home);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!safeDir(dir)) throw new RegistryError("unsafe");
  const release = takeLock(join(dir, "projects.lock"));
  if (!release) throw new RegistryError("busy");
  try {
    const read = readRegistry(home);
    if ("error" in read) throw new RegistryError(read.error, "version" in read ? read.version : "");
    const projects = change(read.projects);
    if (projects.length > MAX_PROJECTS) throw new RegistryError("full");
    // F140-S-02: what is written must read back, or one bad entry would make the registry invalid for every project.
    // Version 2 only when a project has GitHub repositories (F141-04), 3 only when one has a language (F150-08), so older
    // packages keep reading the others.
    const content = { version: projects.some((p) => p.lang) ? 3 : projects.some((p) => p.github) ? 2 : 1, packageVersion: VERSION, projects };
    if (!RegistrySchema.safeParse(content).success) throw new RegistryError("invalid");
    writePrivate(dir, "projects.json", `${JSON.stringify(content, null, 2)}\n`);
    return projects;
  } finally {
    release();
  }
}

/** The folder's name without control or format characters (F140-S-02), cut to the limit; the start of the id if nothing is left. */
export function defaultName(real: string, id: string): string {
  const name = [...basename(real).replace(NOT_NAME, "")].slice(0, MAX_NAME).join("").trim();
  return name || id.slice(0, 8);
}

type AddResult = { added: Project } | { exists: Project } | { problem: RootProblem };

/** Registers a folder by its real path; the name defaults to the folder's. */
export function addProject(folder: string, name: string | undefined, home = homedir(), now = new Date()): AddResult {
  const checked = rootProblem(folder, home);
  if ("problem" in checked) return checked;
  const id = projectKey(checked.real);
  const project: Project = { id, name: name ?? defaultName(checked.real, id), root: checked.real, addedAt: now.toISOString() };
  let existing: Project | undefined;
  updateRegistry((projects) => {
    existing = projects.find((p) => p.id === project.id);
    return existing ? projects : [...projects, project];
  }, home);
  return existing ? { exists: existing } : { added: project };
}

/**
 * F142-09 L1: the one way a project gets or loses its GitHub repositories, for `projects github` and the panel's
 * «Link». Format owner/repo and one owner for both (a fine-grained token has one resource owner); undefined unlinks.
 * The project as it was found, or why nothing changed.
 */
export function linkGitHub(home: string, target: string, github: { state: string; code: string } | undefined): Project | "ambiguous" | "badRepo" | "otherOwner" | undefined {
  if (github && !(isRepo(github.state) && isRepo(github.code))) return "badRepo";
  if (github && owner(github.state) !== owner(github.code)) return "otherOwner";
  let found: Project | "ambiguous" | undefined;
  updateRegistry((projects) => {
    found = findProject(projects, target);
    if (!found || found === "ambiguous") return projects;
    const id = found.id;
    return projects.map((x) => (x.id !== id ? x : github ? { ...x, github } : (({ github: _, ...rest }) => rest)(x)));
  }, home);
  return found;
}

/**
 * F150-08: sets (or with undefined removes) the language of the project registered with this id, name or real folder.
 * The project as it was found, "ambiguous", or undefined if none.
 */
export function setProjectLang(home: string, target: string, lang: Lang | undefined): Project | "ambiguous" | undefined {
  let found: Project | "ambiguous" | undefined;
  updateRegistry((projects) => {
    found = projects.find((p) => p.root === target) ?? findProject(projects, target);
    if (!found || found === "ambiguous") return projects;
    const id = found.id;
    return projects.map((x) => (x.id !== id ? x : lang ? { ...x, lang } : (({ lang: _, ...rest }) => rest)(x)));
  }, home);
  return found;
}

/** The entry with this id, or the only one with this name; "ambiguous" if the name is shared. */
function findProject(projects: Project[], target: string): Project | "ambiguous" | undefined {
  const byId = projects.find((p) => p.id === target);
  if (byId) return byId;
  const byName = projects.filter((p) => p.name === target);
  return byName.length > 1 ? "ambiguous" : byName[0];
}

const validName = (name: string) => name.length <= MAX_NAME && NAME.test(name) && name.trim() !== "";

const out = (text: string) => process.stdout.write(`${text}\n`);
const err = (text: string) => process.stderr.write(`${text}\n`);

interface Options {
  name?: string;
  history?: boolean;
  state?: string;
  code?: string;
  remove?: boolean;
}
/** What a subcommand works on: the folder, name or id, its options, and where. */
interface Call {
  target: string | undefined;
  /** The second positional, for `lang` only. */
  value?: string | undefined;
  values: Options;
  home: string;
  cwd: string;
}

function listProjects({ home }: Call): number {
  const read = readRegistry(home);
  if ("error" in read) throw new RegistryError(read.error, "version" in read ? read.version : "");
  if (read.projects.length === 0) return (out(T.projects.empty), 0);
  for (const project of read.projects) {
    let present = false;
    try {
      present = statSync(project.root).isDirectory();
    } catch {
      // A missing folder is shown as such.
    }
    out(T.projects.row(project.name, project.id, project.root, present));
  }
  return 0;
}

function add({ target, values, home, cwd }: Call): number {
  const p = T.projects;
  const result = addProject(target ?? cwd, values.name, home);
  if ("problem" in result) return (err(p.refused[result.problem]), 1);
  if ("exists" in result) return (out(p.exists(result.exists.name, result.exists.id)), 0);
  return (out(p.added(result.added.name, result.added.id, shownRegistryPath)), 0);
}

function github({ target, values, home }: Call): number {
  const p = T.projects;
  const repos = values.remove ? undefined : { state: values.state!, code: values.code! };
  const found = linkGitHub(home, target!, repos);
  if (found === "badRepo") return (err(p.badRepo), 2);
  if (found === "otherOwner") return (err(p.otherOwner(repos!.state, repos!.code)), 2);
  if (found === "ambiguous") return (err(p.ambiguous(target!)), 1);
  if (!found) return (err(p.notFound(target!)), 1);
  out(repos ? p.githubSet(found.name, repos.state, repos.code, tokenLink(found.name, repos.state), tokenExpiry(), shellArg(found.root)) : p.githubRemoved(found.name));
  return 0;
}

/** `projects lang <name|id> <it|en|none>` (F150-08). */
function projectLang({ target, value, home }: Call): number {
  const p = T.projects;
  if (value !== "none" && !isLang(value)) return (err(p.usage), 2);
  const found = setProjectLang(home, target!, value === "none" ? undefined : value);
  if (found === "ambiguous") return (err(p.ambiguous(target!)), 1);
  if (!found) return (err(p.notFound(target!)), 1);
  out(value === "none" ? p.langRemoved(found.name) : p.langSet(found.name, value!));
  return 0;
}

/** By id or name; with --history also the history and the question files of that id, even if the entry is gone. */
async function remove({ target, values, home }: Call): Promise<number> {
  const p = T.projects;
  let found: ReturnType<typeof findProject>;
  updateRegistry((projects) => {
    found = findProject(projects, target!);
    if (!found || found === "ambiguous") return projects;
    const { id } = found;
    return projects.filter((x) => x.id !== id);
  }, home);
  if (found === "ambiguous") return (err(p.ambiguous(target!)), 1);
  const id = found?.id ?? (KEY.test(target!) ? target! : undefined);
  if (!found && !(id && values.history)) return (err(p.notFound(target!)), 1);
  const history = clearPreview(home, id);
  if (found) out(p.removed(found.name));
  if (values.history) {
    for (const dir of history.dirs) rmSync(dir, { recursive: true, force: true });
    rmSync(join(questionsDir(home), id!), { recursive: true, force: true });
    // F140-09: and the files of ended sessions. Imported here: questions.ts and sessions.ts import this module.
    (await import("./questions.ts")).clearEnded(home);
    out(p.historyCleared(history.sessions));
  } else if (history.sessions > 0) out(p.historyLeft(history.sessions, id!));
  return 0;
}

const forGitHub = (v: Options) => v.state !== undefined || v.code !== undefined || v.remove === true;
/** The subcommands: whether the target and the options are the ones it takes, and what it does. */
const COMMANDS = new Map<string | undefined, { fits: (target: string | undefined, v: Options) => boolean; run: (call: Call) => number | Promise<number>; values?: 1 }>([
  ["list", { fits: (target, v) => target === undefined && v.name === undefined && !v.history && !forGitHub(v), run: listProjects }],
  ["add", { fits: (_, v) => !v.history && !forGitHub(v), run: add }],
  ["remove", { fits: (target, v) => target !== undefined && v.name === undefined && !forGitHub(v), run: remove }],
  ["lang", { fits: (target, v) => target !== undefined && v.name === undefined && !v.history && !forGitHub(v), run: projectLang, values: 1 }],
  [
    "github",
    {
      fits: (target, v) => target !== undefined && v.name === undefined && !v.history && (v.remove ? v.state === undefined && v.code === undefined : v.state !== undefined && v.code !== undefined),
      run: github,
    },
  ],
]);

/** `projects list | add [folder] [--name <name>] | remove <name|id> [--history] | lang <name|id> <it|en|none> | github <name|id> (--state o/r --code o/r | --remove)`. */
export async function runProjects(args: string[], home = homedir(), cwd = process.cwd()): Promise<number> {
  const p = T.projects;
  let values: Options;
  let positionals: string[];
  try {
    const options = { lang: { type: "string" }, name: { type: "string" }, history: { type: "boolean" }, state: { type: "string" }, code: { type: "string" }, remove: { type: "boolean" } } as const;
    ({ values, positionals } = parseArgs({ args, allowPositionals: true, options }));
  } catch {
    return (err(p.usage), 2);
  }
  const [name, target, ...rest] = positionals;
  const command = COMMANDS.get(name);
  if (!command || rest.length !== (command.values ?? 0) || !command.fits(target, values)) return (err(p.usage), 2);
  if (values.name !== undefined && !validName(values.name)) return (err(p.badName(MAX_NAME)), 2);
  try {
    return await command.run({ target, value: rest[0], values, home, cwd });
  } catch (error) {
    if (!(error instanceof RegistryError)) throw error;
    if (error.reason === "version") err(p.unknownVersion(shownRegistryPath, error.version, VERSION));
    else err(p.registryError[error.reason](shownRegistryPath));
    return 1;
  }
}
