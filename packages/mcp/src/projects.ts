// Registry of projects (F140-03): ~/.aigentrica/projects.json, the list of folders the single panel may read. It is the
// only file with the projects' real paths (F138-P1): everywhere else a project is its id, the projectKey of history.ts,
// so the history needs no migration. Written only by `aigentrica-mcp projects` and, from F140-06, by the panel after an
// approval in the page, never by an MCP tool (F138-S3). Contract: aigentrica-state docs/f140-pannello-per-progetto.md §2.
import { lstatSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { loadCatalog } from "./catalog.ts";
import { configLockPath, configPath, MAX_AGENTS } from "./config.ts";
import type { Keychain } from "./credentials.ts";
import { writeChoice } from "./history-choice.ts";
import { clearPreview, KEY, MAX_DAYS, projectKey, realRoot, shownHistoryPath } from "./history.ts";
import { safeDir, takeLock, writePrivate } from "./local-files.ts";
import { readCodeLink } from "./project.ts";
import { MAX_PROJECTS, registeredAbove, within } from "./project-lang.ts";
import { effective, readProjectSettings, SettingsError, writeProjectSettings, type ProjectSettings } from "./project-settings.ts";
import { squadProblem, VERSION } from "./prompt.ts";
import { fixedEntries, fixedIn } from "./setup.ts";
import { choices, historyLine } from "./switches.ts";
import { chooseLang, isLang, lang as language, T, type Lang } from "./texts/index.ts";

export const MAX_NAME = 80;
export const MAX_REGISTRY_BYTES = 200_000;
/** The versions of projects.json this package reads (F138-S8): any other is refused, never overwritten. 2 since F141-04, 3 since F150-08. */
const REGISTRY_VERSIONS = [1, 2, 3] as const;

// «owner/repo» on GitHub (F141-04); a name of dots only would move the URL to another path of the API.
const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/(?!\.\.?$)[A-Za-z0-9._-]{1,100}$/;
export const isRepo = (repo: string) => REPO.test(repo);
/** The «owner» half of REPO. */
export const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const owner = (repo: string) => repo.split("/")[0]!.toLowerCase();
/**
 * F166-05 (S1): the GitHub owner of a project, in lower case, only from the repositories in the registry. Undefined when
 * the two have different owners, which linkGitHub refuses but a registry written by hand can hold: no token is used (K4).
 */
export const ownerOf = ({ state, code }: { state: string; code: string }): string | undefined => (owner(state) === owner(code) ? owner(state) : undefined);
/** F170 (C1): one repository for the code, the tasks and the findings: the registry names it twice, and GitHub ignores the case. */
export const oneRepo = ({ state, code }: { state: string; code: string }): boolean => state.toLowerCase() === code.toLowerCase();
/** F170 (C2): the options of `projects github` for these repositories, as doctor and the panel suggest them. */
export const repoOptions = (repos: { state: string; code: string }): string => (oneRepo(repos) ? `--code ${repos.code}` : `--state ${repos.state} --code ${repos.code}`);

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

/**
 * A path or a name in a command to copy; quotes only when needed. Double ones, which sh, PowerShell and cmd all read,
 * unless the value holds what they would run or expand: a cloned folder can be called «a$(id)» (SEC-172-01).
 * ponytail: on Windows such a value is escaped for PowerShell; Git Bash there would still read it.
 */
export function shellArg(value: string, platform: NodeJS.Platform = process.platform): string {
  if ((platform === "win32" ? /^[\w./:\\-]+$/ : /^[\w./:-]+$/).test(value)) return value;
  if (platform === "win32") return `"${value.replace(/[$`"\u201C-\u201E]/g, "`$&")}"`;
  return /["$`\\!]/.test(value) ? `'${value.replaceAll("'", "'\\''")}'` : `"${value}"`;
}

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

/** F166-05: the owners in the registry, each with the repositories of its projects; a project with two owners belongs to none (K4). */
export function registryOwners(home = homedir()): Map<string, { state: string; code: string }[]> {
  const read = readRegistry(home);
  const owners = new Map<string, { state: string; code: string }[]>();
  for (const { github } of "projects" in read ? read.projects : []) {
    const name = github && ownerOf(github);
    if (name) owners.set(name, [...(owners.get(name) ?? []), github]);
  }
  return owners;
}

const inside = (child: string, parent: string) => {
  const rel = relative(parent, child);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
};

/**
 * F170 (R46, the user's choice of 2026-12-27): the projects registered twice, a support folder (`init --for`) and the code
 * its aigentrica.json names: questions and agents are split between the two. Said only, never removed here.
 */
export function doubles(projects: readonly Project[]): { plan: Project; code: Project }[] {
  return projects.flatMap((plan) => {
    const link = readCodeLink(plan.root);
    const code = link && "path" in link ? projects.find((p) => p.id === projectKey(realRoot(link.path))) : undefined;
    return code ? [{ plan, code }] : [];
  });
}

/**
 * F170 (C5, C6): the repository for the issues of the project a session works on, only from the registry (SEC-170-05),
 * never from git's remote: the closest registered folder's, or the one of the support folder whose aigentrica.json names
 * this code. Undefined without one, for any doubt, or when several would do. Whether it is private is not known here.
 */
export function issueRepo(home = homedir(), cwd = process.cwd()): string | undefined {
  const read = readRegistry(home);
  const projects = "projects" in read ? read.projects.filter((p) => p.github && ownerOf(p.github)) : [];
  const closest = registeredAbove(home, cwd)[0]?.id;
  const own = projects.find((p) => p.id === closest);
  if (own) return own.github!.state;
  let here: string;
  try {
    here = realRoot(cwd);
  } catch {
    return undefined;
  }
  const support = projects.filter((p) => {
    const link = readCodeLink(p.root);
    return link !== null && "path" in link && within(here, realRoot(link.path));
  });
  return support.length === 1 ? support[0]!.github!.state : undefined;
}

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

/** What a refusal of the registry says to the user, for the commands and the panel's page; undefined for any other error. */
export function registryProblem(error: unknown): string | undefined {
  if (!(error instanceof RegistryError)) return undefined;
  return error.reason === "version" ? T.projects.unknownVersion(shownRegistryPath, error.version, VERSION) : T.projects.registryError[error.reason](shownRegistryPath);
}

/**
 * Reads the registry and works on it under projects.lock, taken exclusively so the command and the panel do not lose
 * each other's changes. A lock left by a dead pid is removed once. `ponytail:` no waiting on a busy lock: both writers
 * are quick and run on a person's request, so «try again» is enough; add a short retry if it ever shows.
 */
function underLock<R>(home: string, work: (projects: Project[], dir: string) => R): R {
  const dir = dataDir(home);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!safeDir(dir)) throw new RegistryError("unsafe");
  const release = takeLock(join(dir, "projects.lock"));
  if (!release) throw new RegistryError("busy");
  try {
    const read = readRegistry(home);
    if ("error" in read) throw new RegistryError(read.error, "version" in read ? read.version : "");
    return work(read.projects, dir);
  } finally {
    release();
  }
}

/** Changes and writes the registry; `then` runs after the write, under the same lock. */
export function updateRegistry(change: (projects: Project[]) => Project[], home = homedir(), then?: () => void): Project[] {
  return underLock(home, (before, dir) => {
    const projects = change(before);
    if (projects.length > MAX_PROJECTS) throw new RegistryError("full");
    // F140-S-02: what is written must read back, or one bad entry would make the registry invalid for every project.
    // Version 2 only when a project has GitHub repositories (F141-04), 3 only when one has a language (F150-08), so older
    // packages keep reading the others.
    const content = { version: projects.some((p) => p.lang) ? 3 : projects.some((p) => p.github) ? 2 : 1, packageVersion: VERSION, projects };
    if (!RegistrySchema.safeParse(content).success) throw new RegistryError("invalid");
    writePrivate(dir, "projects.json", `${JSON.stringify(content, null, 2)}\n`);
    then?.();
    return projects;
  });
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
  const repos = github && oneRepo(github) ? { state: github.code, code: github.code } : github;
  let found: Project | "ambiguous" | undefined;
  updateRegistry((projects) => {
    found = findProject(projects, target);
    if (!found || found === "ambiguous") return projects;
    const id = found.id;
    return projects.map((x) => (x.id !== id ? x : repos ? { ...x, github: repos } : (({ github: _, ...rest }) => rest)(x)));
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

/**
 * F166-04: the one way a project gets or loses its own squad, panel (F172-13) «Agents as subagents» or (F177-10) conversation, for `projects` and the panel's page; null goes
 * back to the common value (R3). The registry is not written. Turning the panel off keeps the history if it is active
 * now: the same choice as `panel --off` (F165), written first, so a failure leaves the panel on. Entries of projects no
 * longer in the registry go. Throws SettingsError when the file, or the lock of config.json, stops it.
 */
export function setProjectSettings(home: string, target: string, change: { [K in keyof ProjectSettings]?: ProjectSettings[K] | null }): { project: Project; changed: boolean } | "ambiguous" | undefined {
  return underLock(home, (projects, dir) => {
    const project = findProject(projects, target);
    if (!project || project === "ambiguous") return project;
    const saved = readProjectSettings(home);
    const before = saved[project.id] ?? {};
    const agents = change.agents === undefined ? before.agents : (change.agents ?? undefined);
    const panel = change.panel === undefined ? before.panel : (change.panel ?? undefined);
    const subagents = change.subagents === undefined ? before.subagents : (change.subagents ?? undefined);
    const conversation = change.conversation === undefined ? before.conversation : (change.conversation ?? undefined);
    if (agents === before.agents && panel === before.panel && subagents === before.subagents && conversation === before.conversation) return { project, changed: false };
    // The user's registration, not the nearest one: a repository's .mcp.json must not decide a choice kept for the whole computer.
    if (change.panel === false && choices(home, fixedEntries(home), project.root).history === "on") {
      const release = takeLock(configLockPath(configPath(home)));
      if (!release) throw new SettingsError(T.settings.busy);
      try {
        writeChoice(dir, "on");
      } finally {
        release();
      }
    }
    const others = projects.flatMap(({ id }) => (id !== project.id && saved[id] ? [[id, saved[id]] as const] : []));
    const own: ProjectSettings = { ...(agents === undefined ? {} : { agents }), ...(panel === undefined ? {} : { panel }), ...(subagents === undefined ? {} : { subagents }), ...(conversation === undefined ? {} : { conversation }) };
    writeProjectSettings(home, Object.fromEntries(Object.keys(own).length > 0 ? [...others, [project.id, own]] : others));
    return { project, changed: true };
  });
}

/** After a project left the registry; an unusable file, or a failed write, leaves an entry without effect. */
function dropSettings(home: string, id: string): void {
  try {
    const { [id]: gone, ...others } = readProjectSettings(home);
    if (gone) writeProjectSettings(home, others);
  } catch {
    // See above.
  }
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
  /** The second positional, for `lang`, `panel`, `agents` and `subagents` only. */
  value?: string | undefined;
  values: Options;
  home: string;
  cwd: string;
  chain: Keychain | undefined;
}

/**
 * F166-05 (S8): after a project lost its repositories, if no other project has their owner, the commands that delete the
 * tokens that owner still has. Nothing is deleted here.
 */
async function sayTokensLeft({ home, chain }: Call, before: Project): Promise<void> {
  const name = before.github && ownerOf(before.github);
  if (!name || !chain || registryOwners(home).has(name)) return;
  // Imported here: credentials.ts imports this module.
  const { slotOf } = await import("./credentials.ts");
  const commands: string[] = [];
  for (const tool of ["github", "github.write"] as const) if (!(await chain.missing(slotOf(tool, name)))) commands.push(`aigentrica-mcp token remove ${tool} --owner ${name}`);
  if (commands.length > 0) out(T.projects.tokensLeft(name, commands.join("; ")));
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

async function github(call: Call): Promise<number> {
  const { target, values, home } = call;
  const p = T.projects;
  // One repository written twice, also with another case, is said as one.
  const separate = values.state !== undefined && values.code !== undefined && !oneRepo({ state: values.state, code: values.code });
  const repos = values.remove ? undefined : { state: separate ? values.state! : values.code!, code: values.code! };
  const found = linkGitHub(home, target!, repos);
  if (found === "badRepo") return (err(p.badRepo), 2);
  if (found === "otherOwner") return (err(p.otherOwner(repos!.state, repos!.code)), 2);
  if (found === "ambiguous") return (err(p.ambiguous(target!)), 1);
  if (!found) return (err(p.notFound(target!)), 1);
  out(repos ? p.githubSet(found.name, repos.state, repos.code, tokenLink(found.name, repos.state), repos.state.split("/")[0]!, tokenExpiry(), shellArg(found.root)) : p.githubRemoved(found.name));
  // C10: without a count, which needs the network and the token; the panel has it.
  if (repos && found.github && !oneRepo({ state: found.github.state, code: repos.state })) out(p.githubMoved(found.github.state));
  await sayTokensLeft(call, found);
  return 0;
}

/** What a session in the project's folder will use, with the registration there is. */
const nextSession = (home: string, project: Project) => effective(home, fixedIn(home, project.root), project.root);

/** `projects lang <name|id> <it|en|common>` (F150-08); «none», its name before F166, still works. */
function projectLang({ target, value, home }: Call): number {
  const p = T.projects;
  const common = value === "common" || value === "none";
  if (!common && !isLang(value)) return (err(p.usage), 2);
  const found = setProjectLang(home, target!, common ? undefined : value);
  if (found === "ambiguous") return (err(p.ambiguous(target!)), 1);
  if (!found) return (err(p.notFound(target!)), 1);
  if (!common) out(p.langSet(found.name, value!));
  else out(found.lang ? p.asCommon.lang(found.name, chooseLang(undefined, nextSession(home, found).lang.value)) : p.unchanged(found.name));
  return 0;
}

/** Saves one entry of the project's own settings; the project if it changed, otherwise the exit code, already said why. */
function setOwn({ target, home }: Call, change: Parameters<typeof setProjectSettings>[2]): Project | number {
  const p = T.projects;
  const set = setProjectSettings(home, target!, change);
  if (set === "ambiguous") return (err(p.ambiguous(target!)), 1);
  if (!set) return (err(p.notFound(target!)), 1);
  return set.changed ? set.project : (out(p.unchanged(set.project.name)), 0);
}

/** `projects panel <name|id> <on|off|common>` (F166-04). */
function projectPanel(call: Call): number {
  const p = T.projects;
  const { value, home, target } = call;
  if (value !== "on" && value !== "off" && value !== "common") return (err(p.usage), 2);
  // Before the change: turning the panel on, or back to the common value, can start or stop the history.
  const read = readRegistry(home);
  const known = "projects" in read ? findProject(read.projects, target!) : undefined;
  const before = known && known !== "ambiguous" ? choices(home, undefined, known.root).history : undefined;
  const project = setOwn(call, { panel: value === "common" ? null : value === "on" });
  if (typeof project === "number") return project;
  const now = choices(home, undefined, project.root);
  out(value === "common" ? p.asCommon.panel(project.name, now.panel === "on") : p.panelSet(project.name, value === "on"));
  if (value === "off") {
    out(p.questionsInChat);
    out(now.history === "on" ? T.switches.stillSaved(shownHistoryPath, MAX_DAYS) : T.switches.staysOff);
  } else if (now.history !== before) {
    out(historyLine(now));
    if (now.history === "on") out(T.switches.questionsToo);
  }
  return 0;
}

/** `projects agents <name|id> <squad|all|common>` (F166-04); the squad as in --agents. */
function projectAgents(call: Call): number {
  const p = T.projects;
  const squad = call.value!.trim();
  const own = squad !== "all" && squad !== "common";
  if (squad.length > MAX_AGENTS) return (err(p.usage), 2);
  const problem = own ? squadProblem(loadCatalog(language), squad) : undefined;
  if (problem) return (err(problem), 2);
  const project = setOwn(call, { agents: squad === "common" ? null : own ? squad : "" });
  if (typeof project === "number") return project;
  out(squad === "common" ? p.asCommon.agents(project.name, nextSession(call.home, project).agents.value) : p.squadSet(project.name, own ? squad : ""));
  return 0;
}

/** `projects subagents <name|id> <on|off|common>` (F172-13); with the setting on, also how many files the project lacks. */
async function projectSubagents(call: Call): Promise<number> {
  const p = T.projects;
  const { value, home } = call;
  if (value !== "on" && value !== "off" && value !== "common") return (err(p.usage), 2);
  const project = setOwn(call, { subagents: value === "common" ? null : value === "on" });
  if (typeof project === "number") return project;
  const on = nextSession(home, project).subagents.value;
  out(value === "common" ? p.asCommon.subagents(project.name, on) : p.subagentsSet(project.name, on));
  if (!on) return 0;
  // Imported here: subagents.ts imports init.ts, which imports this module.
  const { subagentState } = await import("./subagents.ts");
  const { missing, command } = subagentState(home, project.root);
  if (missing.length > 0) out(p.subagentsMissing(missing.length, command));
  return 0;
}

/** By id or name; with --history also the history and the question files of that id, even if the entry is gone. */
async function remove(call: Call): Promise<number> {
  const { target, values, home } = call;
  const p = T.projects;
  let found: ReturnType<typeof findProject>;
  updateRegistry((projects) => {
    found = findProject(projects, target!);
    if (!found || found === "ambiguous") return projects;
    const { id } = found;
    return projects.filter((x) => x.id !== id);
  }, home, () => found && found !== "ambiguous" && dropSettings(home, found.id));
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
  if (found) await sayTokensLeft(call, found);
  return 0;
}

const forGitHub = (v: Options) => v.state !== undefined || v.code !== undefined || v.remove === true;
/** The subcommands: whether the target and the options are the ones it takes, and what it does. */
const COMMANDS = new Map<string | undefined, { fits: (target: string | undefined, v: Options) => boolean; run: (call: Call) => number | Promise<number>; values?: 1 }>([
  ["list", { fits: (target, v) => target === undefined && v.name === undefined && !v.history && !forGitHub(v), run: listProjects }],
  ["add", { fits: (_, v) => !v.history && !forGitHub(v), run: add }],
  ["remove", { fits: (target, v) => target !== undefined && v.name === undefined && !forGitHub(v), run: remove }],
  ["lang", { fits: (target, v) => target !== undefined && v.name === undefined && !v.history && !forGitHub(v), run: projectLang, values: 1 }],
  ["panel", { fits: (target, v) => target !== undefined && v.name === undefined && !v.history && !forGitHub(v), run: projectPanel, values: 1 }],
  ["agents", { fits: (target, v) => target !== undefined && v.name === undefined && !v.history && !forGitHub(v), run: projectAgents, values: 1 }],
  ["subagents", { fits: (target, v) => target !== undefined && v.name === undefined && !v.history && !forGitHub(v), run: projectSubagents, values: 1 }],
  [
    "github",
    {
      fits: (target, v) => target !== undefined && v.name === undefined && !v.history && (v.remove ? v.state === undefined && v.code === undefined : v.code !== undefined),
      run: github,
    },
  ],
]);

/** `projects list | add [folder] [--name <name>] | remove <name|id> [--history] | lang <name|id> <it|en|common> | panel <name|id> <on|off|common> | agents <name|id> <squad|all|common> | subagents <name|id> <on|off|common> | github <name|id> (--code o/r [--state o/r] | --remove)`. `chain`: no
 * default, so that no test opens the system's keychain (F143). */
export async function runProjects(args: string[], home = homedir(), cwd = process.cwd(), chain?: Keychain): Promise<number> {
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
    return await command.run({ target, value: rest[0], values, home, cwd, chain });
  } catch (error) {
    const problem = error instanceof SettingsError ? error.message : registryProblem(error);
    if (problem === undefined) throw error;
    return (err(problem), 1);
  }
}
