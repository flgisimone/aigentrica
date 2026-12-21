// `aigentrica-mcp rename` (F146-04): moves an existing installation from the server key «aigentrica» to «AIgentrica», the
// name Claude Code shows before every tool. ponytail: the whole file goes away at 3.0 with OLD_NAME (setup.ts).
// - Without options it only shows what would change; with --apply it writes; with --all also the other registered projects.
// - The key is part of the tools' identifiers (mcp__aigentrica__agent): a `deny` rule with the old one stops blocking when
//   the key changes. So the rules, the hook matchers and the subagents' tools get the new identifier NEXT TO the old one,
//   and before the key moves: a crash halfway, a teammate or a project still on the old key never lose a prohibition.
// - What cannot be carried over (a `deny` such as mcp__a*, an unreadable file, the organisation's settings) stops --apply.
// - A key at user scope is in every project: with old identifiers in other registered projects, --apply asks for --all.
// - If a step fails, everything goes back as it was. ~/.claude.json is written only by Claude Code (`claude mcp`).
import { chmodSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, sep } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { runAsync, type Run } from "./client-config.ts";
import { realRoot } from "./history.ts";
import { sameFormat } from "./init.ts";
import { readRegistry } from "./projects.ts";
import { VERSION } from "./prompt.ts";
import { clientServers, NAME, OLD_NAME, type Scope } from "./setup.ts";
import { T } from "./texts/index.ts";

/** The server's tools: what a rule or matcher with a wildcard is tried on. rename.test.ts compares them with the server. */
export const TOOLS = ["agent", "ask_user", "check", "design", "eval", "library", "list_agents", "open_panel", "report"];

const printable = (text: string) => text.replace(/[\p{Cc}\p{Cf}]/gu, " ");
type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** One file to rewrite, and what the user reads about it. */
interface Change {
  file: string;
  before: string;
  after: string;
  /** The entries added; empty for a subagent where only the text names the tool. */
  added: string[];
}
interface Scan {
  changes: Change[];
  /** What rename cannot carry over by itself: it stops --apply. */
  problems: string[];
}
/** What changes in one place: the user's level or one project. */
interface Place extends Scan {
  root: string;
  title: string;
  /** The keys Claude Code moves, at user or local scope, and the folder to start it in; .mcp.json is among the changes. */
  keys: { scope: Scope; cwd: string }[];
  /** Files that name the old identifier and are left to the user. */
  mentions: string[];
}

// ---- Rules, matchers and subagents: the identifier `to` next to `from` -----------------------------------------------

/** The same permission rule for the other key; undefined if it does not name the server literally. */
function twinRule(rule: unknown, from: string, to: string): string | undefined {
  const prefix = `mcp__${from}`;
  if (typeof rule !== "string" || !rule.startsWith(prefix)) return undefined;
  const rest = rule.slice(prefix.length);
  return /^(?:$|__|[(*])/.test(rest) ? `mcp__${to}${rest}` : undefined;
}

const glob = (pattern: string) => new RegExp(`^${pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
/** The rule's tool part and its specifier: `mcp__a*(x)` is ["mcp__a*", "(x)"]. */
const ruleParts = (rule: string): [string, string] => (rule.includes("(") ? [rule.slice(0, rule.indexOf("(")), rule.slice(rule.indexOf("("))] : [rule, ""]);

/** The rules with a wildcard that reach some tool of `from` and that no rule replaces for `to`. */
function lostRules(rules: unknown[], from: string, to: string): string[] {
  const texts = rules.filter((rule) => typeof rule === "string");
  const covers = (rule: string, server: string, tool: string) => ruleParts(rule)[0] === `mcp__${server}` || glob(ruleParts(rule)[0]).test(`mcp__${server}__${tool}`);
  return texts.filter((rule) =>
    ruleParts(rule)[0].includes("*") &&
    TOOLS.some((tool) => covers(rule, from, tool) && !texts.some((other) => ["", ruleParts(rule)[1]].includes(ruleParts(other)[1]) && covers(other, to, tool))),
  );
}

/** Claude Code reads a matcher of names, | and commas as exact names, any other as an unanchored regular expression (code.claude.com/docs/en/hooks, checked 2026-12-21). */
const isList = (matcher: string) => /^[\w|, -]*$/.test(matcher);
const listed = (matcher: string) => matcher.split(/[|,]/).map((name) => name.trim());
function matches(matcher: string, server: string, tool: string): boolean {
  const name = `mcp__${server}__${tool}`;
  if (isList(matcher)) return listed(matcher).includes(name);
  try {
    return new RegExp(matcher).test(name);
  } catch {
    return false;
  }
}
const matcherLoses = (before: string, after: string, from: string, to: string) => TOOLS.some((tool) => matches(before, from, tool) && !matches(after, to, tool));

/** The matcher that fires for both keys: in place, so a hook on other tools too does not run twice. */
function twinMatcher(matcher: string, from: string, to: string): string {
  if (isList(matcher)) {
    const names = listed(matcher);
    const twins = names.flatMap((name) => (name === from ? to : (twinRule(name, from, to) ?? [])));
    return [matcher, ...twins.filter((name) => !names.includes(name))].join(matcher.includes(",") ? ", " : "|");
  }
  if (!matcherLoses(matcher, matcher, from, to)) return matcher;
  return matcher.replace(new RegExp(`(?<![A-Za-z])${from}(?![A-Za-z-])`, "g"), `(?:${from}|${to})`);
}

/**
 * A copy of Claude Code's settings where whatever names the server `from` names `to` too. `approve`: also
 * enabledMcpjsonServers, only where the approved entry itself moves, or it would approve an entry nobody has seen.
 */
function twinSettings(original: Json, from: string, to: string, approve: boolean): { settings: Json; added: string[]; lost: string[] } {
  const settings = structuredClone(original);
  const added: string[] = [];
  const lost: string[] = [];
  const twins = (where: string, holder: Json, key: string, twin: (item: unknown) => unknown) => {
    const list = holder[key];
    if (!Array.isArray(list)) return;
    holder[key] = list.flatMap((item: unknown) => {
      const other = twin(item);
      if (other === undefined || list.some((present) => isDeepStrictEqual(present, other))) return [item];
      added.push(`${where}: ${typeof other === "string" ? other : to}`);
      return [item, other];
    });
  };
  if (isObject(settings.permissions)) {
    for (const kind of ["allow", "ask", "deny"]) {
      twins(`permissions.${kind}`, settings.permissions, kind, (rule) => twinRule(rule, from, to));
      const rules = settings.permissions[kind];
      if (kind !== "allow" && Array.isArray(rules)) lost.push(...lostRules(rules, from, to).map((rule) => `permissions.${kind}: ${rule}`));
    }
  }
  for (const list of [...(approve ? ["enabledMcpjsonServers"] : []), "disabledMcpjsonServers"]) twins(list, settings, list, (name) => (name === from ? to : undefined));
  for (const list of ["allowedMcpServers", "deniedMcpServers"]) {
    twins(list, settings, list, (entry) => (isObject(entry) && entry.serverName === from ? { ...entry, serverName: to } : undefined));
  }
  for (const [event, groups] of Object.entries(isObject(settings.hooks) ? settings.hooks : {})) {
    for (const group of Array.isArray(groups) ? groups.filter(isObject) : []) {
      if (typeof group.matcher === "string") {
        const matcher = twinMatcher(group.matcher, from, to);
        if (matcherLoses(group.matcher, matcher, from, to)) lost.push(`hooks.${event}: ${group.matcher}`);
        else if (matcher !== group.matcher) added.push(`hooks.${event}: ${matcher}`);
        group.matcher = matcher;
      }
      twins(`hooks.${event}`, group, "hooks", (hook) => {
        const rule = isObject(hook) ? twinRule(hook.if, from, to) : undefined;
        return rule === undefined ? undefined : { ...(hook as Json), if: rule };
      });
    }
  }
  return { settings, added, lost };
}

const frontmatter = (text: string) => /^---\r?\n[\s\S]*?\r?\n---/.exec(text)?.[0] ?? "";
const TOOL_FIELDS = /^(tools|disallowedTools):.*(?:\r?\n[ \t]*-[ \t].*|\r?\n[ \t]+\S.*)*/gm;

/** A subagent with the new identifier next to the old one in `tools` and `disallowedTools`, and in its place in the text. */
function twinAgent(text: string, from: string, to: string): { text: string; added: string[] } {
  const head = frontmatter(text);
  const eol = head.includes("\r\n") ? "\r\n" : "\n";
  const added: string[] = [];
  const id = `mcp__${from}(?:__[\\w*-]+)?(?![\\w*-])`;
  const fields = head.replace(TOOL_FIELDS, (field: string, name: string) => {
    const present = new Set(field.match(/mcp__[\w*-]+/g));
    const twin = (found: string) => {
      const other = twinRule(found, from, to)!;
      if (present.has(other)) return undefined;
      added.push(`${name}: ${other}`);
      return other;
    };
    // A YAML list with one tool per line, else a list on one line, with quotes or without.
    return new RegExp(`^${name}:[ \\t]*\\r?\\n`).test(field)
      ? field.replace(new RegExp(`^([ \\t]*-[ \\t]+)(["']?)(${id})\\2[ \\t]*$`, "gm"), (line: string, dash: string, quote: string, found: string) => {
          const other = twin(found);
          return other === undefined ? line : `${line}${eol}${dash}${quote}${other}${quote}`;
        })
      : field.replace(new RegExp(`(["']?)(?<![\\w-])(${id})\\1`, "g"), (all: string, quote: string, found: string) => {
          const other = twin(found);
          return other === undefined ? all : `${all}, ${quote}${other}${quote}`;
        });
  });
  return { text: fields + text.slice(head.length).replace(new RegExp(`(?<![\\w-])mcp__${from}__`, "g"), `mcp__${to}__`), added };
}

// ---- What there is to change -----------------------------------------------------------------------------------------

/** The text of a file, undefined if it is not there; any other failure throws. */
function textOf(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return undefined;
    throw error;
  }
}

/** The .md files under a folder, the linked ones too but not the linked folders; none if it is not there. */
function markdown(dir: string): string[] {
  try {
    return readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.name.endsWith(".md"))
      .map((entry) => join(entry.parentPath, entry.name))
      .filter((file) => statSync(file, { throwIfNoEntry: false })?.isFile());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

/** Whether a text names the server `name` as Claude Code's configuration does, not the package @aigentrica/mcp. */
const names = (text: string, name: string) => new RegExp(`mcp__${name}(?![A-Za-z-])|"${name}"`).test(text);

/** The settings files and the subagents of a .claude folder that name `from` and not `to`. */
function scan(claude: string, settingsFiles: string[], from: string, to: string, approve: boolean): Scan {
  const out: Scan = { changes: [], problems: [] };
  const each = (file: string, read: (text: string) => void) => {
    try {
      const text = textOf(file);
      if (text !== undefined) read(text);
    } catch (error) {
      out.problems.push(T.rename.unreadable(file, message(error)));
    }
  };
  for (const file of settingsFiles.map((name) => join(claude, name))) {
    each(file, (before) => {
      let data: unknown;
      try {
        data = JSON.parse(before);
      } catch (error) {
        if (names(before, from)) throw error;
        return;
      }
      if (!isObject(data)) return;
      const { settings, added, lost } = twinSettings(data, from, to, approve);
      out.problems.push(...lost.map((rule) => T.rename.lost(file, rule, to)));
      if (added.length > 0) out.changes.push({ file, before, after: sameFormat(before, settings), added });
    });
  }
  let agents: string[] = [];
  try {
    agents = markdown(join(claude, "agents"));
  } catch (error) {
    out.problems.push(T.rename.unreadable(join(claude, "agents"), message(error)));
  }
  for (const file of agents) {
    each(file, (before) => {
      const { text: after, added } = twinAgent(before, from, to);
      if (after !== before) out.changes.push({ file, before, after, added });
    });
  }
  return out;
}

const userScan = (home: string, from: string, to: string) => scan(join(home, ".claude"), ["settings.json"], from, to, false);
const projectScan = (root: string, from: string, to: string, approve: boolean) => scan(join(root, ".claude"), ["settings.json", "settings.local.json"], from, to, approve);

/** For doctor: the files whose rules, hooks or subagents name only the key that is not `key`, the one in use. */
export function identifierGaps(home: string, root: string, key: string): string[] {
  const other = key === NAME ? OLD_NAME : NAME;
  const scans = [userScan(home, other, key), projectScan(root, other, key, false)];
  // The same file twice when the folder is the home itself.
  return [...new Set(scans.flatMap((s) => [...s.changes.filter((c) => c.added.length > 0).map((c) => c.file), ...s.problems]).map(printable))];
}

/** .mcp.json with the new key in the place of the old one; with both, the new one stays, as `add` does. */
function mcpFile(root: string, place: Scan): boolean {
  const file = join(root, ".mcp.json");
  try {
    const before = textOf(file);
    if (before === undefined || !names(before, OLD_NAME)) return false;
    const data: unknown = JSON.parse(before);
    if (!isObject(data) || !isObject(data.mcpServers) || !Object.hasOwn(data.mcpServers, OLD_NAME)) return false;
    const both = Object.hasOwn(data.mcpServers, NAME);
    const entries = Object.entries(data.mcpServers).flatMap(([key, entry]) => (key !== OLD_NAME ? [[key, entry]] : both ? [] : [[NAME, entry]]));
    place.changes.push({ file, before, after: sameFormat(before, { ...data, mcpServers: Object.fromEntries(entries) as Json }), added: [both ? T.rename.keyRemoved : T.rename.key] });
    return !both;
  } catch (error) {
    place.problems.push(T.rename.unreadable(file, message(error)));
    return false;
  }
}

/** ~/.claude.json's `projects`, by folder; empty if the file is missing or unreadable. */
function clientProjects(home: string): Json {
  try {
    const projects = (JSON.parse(readFileSync(join(home, ".claude.json"), "utf8")) as Json).projects;
    return isObject(projects) ? projects : {};
  } catch {
    return {};
  }
}

/**
 * The folders of ~/.claude.json that are `root` and have the old key at local scope. Claude Code writes the folder as it
 * was started in, so on Windows c:/x (VS Code) and C:/x are two entries: each is moved from its own spelling. The ones
 * with \ are of older versions, which today's Claude Code does not read.
 */
export const localFolders = (home: string, root: string): string[] =>
  Object.keys(clientProjects(home)).filter((folder) => {
    if ((sep === "\\" && folder.includes(sep)) || !Object.hasOwn(clientServers(home, folder).local, OLD_NAME)) return false;
    try {
      return realRoot(folder) === root;
    } catch {
      return false;
    }
  });

/** Text that names only the old tools: with both names there is nothing left to do. */
const namesOldTool = (text: string) => new RegExp(`mcp__${OLD_NAME}(?![A-Za-z-])`).test(text) && !text.includes(`mcp__${NAME}`);

/**
 * What names the old identifier and is left to the user: the instructions, commands and skills, and the subagents that
 * name it in the frontmatter outside tools and disallowedTools (their own hooks).
 */
function mentions(root: string, files: string[]): string[] {
  const read = (file: string) => {
    try {
      return textOf(file) ?? "";
    } catch {
      return "";
    }
  };
  const under = (dir: string) => {
    try {
      return markdown(join(root, ".claude", dir));
    } catch {
      return []; // Only a help for the user: an unreadable folder is left out.
    }
  };
  return [
    ...[...files.map((file) => join(root, file)), ...under("commands"), ...under("skills")].filter((file) => namesOldTool(read(file))),
    ...under("agents").filter((file) => namesOldTool(frontmatter(read(file)).replace(TOOL_FIELDS, ""))),
  ];
}

function projectPlace(home: string, root: string): Place {
  const key: Scan = { changes: [], problems: [] };
  const approve = mcpFile(root, key);
  const found = projectScan(root, OLD_NAME, NAME, approve);
  return {
    root,
    title: root,
    // The key last: until then the rules already hold both identifiers.
    changes: [...found.changes, ...key.changes],
    problems: [...key.problems, ...found.problems],
    keys: localFolders(home, root).map((cwd) => ({ scope: "local", cwd })),
    mentions: mentions(root, ["AGENTS.md", "CLAUDE.md", "CLAUDE.local.md"]),
  };
}

/** The organisation's settings, which this command cannot write. */
function managedFiles(platform: NodeJS.Platform): string[] {
  const dir = platform === "win32" ? "C:\\Program Files\\ClaudeCode" : platform === "darwin" ? "/Library/Application Support/ClaudeCode" : "/etc/claude-code";
  let extra: string[] = [];
  try {
    extra = readdirSync(join(dir, "managed-settings.d")).filter((name) => name.endsWith(".json")).map((name) => join(dir, "managed-settings.d", name));
  } catch {
    // Usually not there.
  }
  return [join(dir, "managed-settings.json"), ...extra];
}

/** The folders where the server was turned off in Claude Code (~/.claude.json), which would start again with the new key. */
const turnedOff = (home: string): string[] =>
  Object.entries(clientProjects(home)).flatMap(([folder, project]) =>
    ["disabledMcpServers", "disabledMcpjsonServers"].some((key) => {
      const list = isObject(project) ? project[key] : undefined;
      return Array.isArray(list) && list.includes(OLD_NAME) && !list.includes(NAME);
    }) ? [folder] : [],
  );

// ---- Writing, and going back -----------------------------------------------------------------------------------------

/** Through a temporary file and a rename, so a file is never half written; a link keeps pointing to the same file. */
function replaceFile(file: string, text: string): void {
  const real = realpathSync(file);
  const mode = statSync(real).mode & 0o777;
  const temp = `${real}.${process.pid}.tmp`;
  // «wx»: never through a file or a link already there.
  writeFileSync(temp, text, { mode, flag: "wx" });
  try {
    chmodSync(temp, mode);
    renameSync(temp, real);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

const addJson = (run: Run, name: string, entry: unknown, scope: Scope) => run("claude", ["mcp", "add-json", name, JSON.stringify(entry), "--scope", scope]);
const removeKey = (run: Run, name: string, scope: Scope) => run("claude", ["mcp", "remove", name, "--scope", scope]);

/** Moves the key of one scope with Claude Code's own commands; what counts is what its file says afterwards. */
async function moveKey(home: string, root: string, scope: Scope, run: Run): Promise<void> {
  const before = clientServers(home, root)[scope];
  if (!Object.hasOwn(before, NAME)) {
    const added = await addJson(run, NAME, before[OLD_NAME], scope);
    if (added.missing) throw new Error(T.rename.noClaude);
    const now = clientServers(home, root)[scope][NAME];
    const entry = before[OLD_NAME];
    if (!isObject(now) || !isObject(entry) || !Object.entries(entry).every(([key, value]) => isDeepStrictEqual(now[key], value))) throw new Error(T.rename.claudeFailed("add-json", scope));
  }
  const removed = await removeKey(run, OLD_NAME, scope);
  if (removed.missing) throw new Error(T.rename.noClaude);
  if (Object.hasOwn(clientServers(home, root)[scope], OLD_NAME)) throw new Error(T.rename.claudeFailed("remove", scope));
}

/** The keys of one scope as they were; false if Claude Code did not do it. */
async function restoreKey(home: string, root: string, scope: Scope, before: Json, run: Run): Promise<boolean> {
  const now = () => clientServers(home, root)[scope];
  if (!Object.hasOwn(now(), OLD_NAME)) await addJson(run, OLD_NAME, before[OLD_NAME], scope);
  // The new one goes only once the old one is back: one of the two always stays.
  if (!Object.hasOwn(before, NAME) && Object.hasOwn(now(), OLD_NAME) && Object.hasOwn(now(), NAME)) await removeKey(run, NAME, scope);
  return Object.hasOwn(now(), OLD_NAME) && Object.hasOwn(now(), NAME) === Object.hasOwn(before, NAME);
}

/** Writes everything or nothing: undefined when done, else why it stopped and what could not be put back. */
async function write(places: Place[], home: string, runIn: (cwd: string) => Run): Promise<{ reason: string; left: string[] } | undefined> {
  const undo: { what: string; back: () => boolean | Promise<boolean> }[] = [];
  const isKey = (change: Change) => change.file.endsWith(`${sep}.mcp.json`);
  const changes = places.flatMap((place) => place.changes);
  try {
    // The rules of every place first, then the keys.
    for (const { file, before, after } of [...changes.filter((c) => !isKey(c)), ...changes.filter(isKey)]) {
      if (textOf(file) !== before) throw new Error(T.rename.changed(file));
      undo.push({
        what: file,
        back: () => {
          const now = textOf(file);
          if (now === after) replaceFile(file, before);
          // Changed by someone else in the meantime: their text is not overwritten.
          return now === after || now === before;
        },
      });
      replaceFile(file, after);
    }
    for (const { scope, cwd } of places.flatMap((place) => place.keys)) {
      const before = clientServers(home, cwd)[scope];
      undo.push({ what: `claude mcp (${T.setup.scope[scope]}): ${cwd}`, back: () => restoreKey(home, cwd, scope, before, runIn(cwd)) });
      await moveKey(home, cwd, scope, runIn(cwd));
    }
    return undefined;
  } catch (error) {
    const left: string[] = [];
    for (const { what, back } of undo.reverse()) {
      try {
        if (!(await back())) left.push(what);
      } catch {
        left.push(what);
      }
    }
    return { reason: message(error), left };
  }
}

// ---- The command -----------------------------------------------------------------------------------------------------

export interface RenameDeps {
  home: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** `claude` in a folder, which decides the local scope. */
  runIn: (cwd: string) => Run;
  managed: string[];
  out: (text: string) => void;
}
const REAL = (): RenameDeps => ({
  home: homedir(),
  cwd: process.cwd(),
  env: process.env,
  runIn: (cwd) => runAsync(process.platform, cwd),
  managed: managedFiles(process.platform),
  out: (text) => process.stdout.write(text),
});

const toDo = (place: Place) => place.changes.length + place.keys.length + place.problems.length > 0;
const toShow = (place: Place) => toDo(place) || place.mentions.length > 0;

/** The lines of one place; the subagents, dozens of files, are counted. */
function placeLines(place: Place): string[] {
  const agents = place.changes.filter((c) => c.file.endsWith(".md"));
  return [
    place.title,
    ...place.changes.filter((c) => !agents.includes(c)).flatMap((c) => c.added.map((line) => `  ${relative(place.root, c.file)}: ${line}`)),
    ...(agents.length > 0 ? [`  ${T.rename.agents(agents.length)}`] : []),
    ...place.keys.map(({ scope }) => `  ${T.setup.scope[scope]}: ${T.rename.key}`),
    ...place.mentions.map((file) => `  ${T.rename.mention(relative(place.root, file))}`),
  ];
}

interface Survey {
  /** What --apply writes: the user's level, this folder and, with --all, the other registered projects. */
  chosen: Place[];
  /** The other registered projects with something to change or to say, when they are left out. */
  others: Place[];
  problems: string[];
  /** Registered folders that are not there now. */
  absent: string[];
}

/** Everything there is to change, read only. */
function survey(deps: RenameDeps, root: string, all: boolean): Survey {
  const { home } = deps;
  const user: Place = {
    ...userScan(home, OLD_NAME, NAME),
    root: home,
    title: T.rename.userLevel,
    keys: Object.hasOwn(clientServers(home, root).user, OLD_NAME) ? [{ scope: "user", cwd: root }] : [],
    mentions: mentions(home, [join(".claude", "CLAUDE.md")]),
  };
  const problems: string[] = [];
  for (const file of deps.managed) {
    try {
      const data: unknown = JSON.parse(textOf(file) ?? "{}");
      const { added, lost } = twinSettings(isObject(data) ? data : {}, OLD_NAME, NAME, false);
      if (added.length + lost.length > 0) problems.push(T.rename.managed(file));
    } catch (error) {
      problems.push(T.rename.unreadable(file, message(error)));
    }
  }
  const registry = readRegistry(home);
  if ("error" in registry && (all || user.keys.length > 0)) problems.push(T.rename.registry);
  const folders = ("projects" in registry ? registry.projects.map((p) => p.root) : []).filter((folder) => folder !== root && folder !== home);
  const present = folders.filter((folder) => {
    try {
      return statSync(folder).isDirectory();
    } catch {
      return false;
    }
  });
  const others = present.map((folder) => projectPlace(home, folder)).filter(toShow);
  // In the home folder settings.json and the subagents are the user's own, already there.
  const here = projectPlace(home, root);
  const mine = new Set(user.changes.map((c) => c.file));
  here.changes = here.changes.filter((c) => !mine.has(c.file));
  const chosen = [user, here, ...(all ? others : [])].filter(toShow);
  return { chosen, others: all ? [] : others, problems: [...new Set([...problems, ...chosen.flatMap((place) => place.problems)])], absent: folders.filter((folder) => !present.includes(folder)) };
}

/** `rename [folder] [--all] [--apply]`: 0 shown, done or nothing to do; 1 stopped or failed, nothing changed; 2 wrong usage. */
export async function runRename(args: string[], deps: RenameDeps = REAL()): Promise<number> {
  const r = T.rename;
  // The rules and paths come from the projects' files: no control or format characters reach the terminal.
  const say = (...lines: string[]) => deps.out(`${lines.map(printable).join("\n")}\n`);
  let folder: string | undefined;
  let root: string;
  let all: boolean;
  let apply: boolean;
  try {
    const { values, positionals } = parseArgs({ args, options: { lang: { type: "string" }, all: { type: "boolean" }, apply: { type: "boolean" } }, allowPositionals: true });
    if (positionals.length > 1) throw new Error();
    folder = positionals[0];
    root = realRoot(folder ?? deps.cwd);
    all = values.all ?? false;
    apply = values.apply ?? false;
  } catch {
    return (say(r.usage), 2);
  }
  // ponytail: Claude Code's files are read in the home, as everywhere in this package; with another folder nothing is touched.
  if (deps.env.CLAUDE_CONFIG_DIR) return (say(r.configDir), 1);

  const found = survey(deps, root, all);
  const userKey = found.chosen.some((place) => place.keys.some((key) => key.scope === "user"));
  const off = found.chosen.some((place) => place.keys.length > 0 || place.changes.some((c) => c.file.endsWith(".mcp.json"))) ? turnedOff(deps.home) : [];
  const needsAll = userKey && found.others.some(toDo);
  const idle = found.problems.length === 0 && !found.chosen.some(toDo);
  say(idle ? r.nothing : r.title(apply), ...found.chosen.flatMap((place) => ["", ...placeLines(place)]));
  if (found.others.length > 0) say("", r.others(needsAll), ...found.others.flatMap(placeLines));
  if (found.absent.length > 0) say("", r.absent, ...found.absent.map((folder) => `  ${folder}`));
  if (off.length > 0) say("", r.turnedOff, ...off.map((folder) => `  ${folder}`));

  if (found.problems.length > 0) say("", r.problems, ...found.problems.map((problem) => `  ${problem}`));
  if (found.problems.length > 0 || (apply && needsAll)) return (say("", found.problems.length > 0 ? r.stopped : r.needsAll), apply ? 1 : 0);
  if (idle) return 0;
  if (!apply) return (say("", r.kept, r.howTo(`npx -y @aigentrica/mcp@${VERSION} rename${folder ? ` "${folder}"` : ""}${all || needsAll ? " --all" : ""} --apply`)), 0);

  const failed = await write(found.chosen, deps.home, deps.runIn);
  if (failed) {
    say("", r.failed(failed.reason), ...(failed.left.length > 0 ? [r.notRestored, ...failed.left.map((what) => `  ${what}`)] : [r.restored]));
    return 1;
  }
  say("", r.done, r.unknown, T.setup.restart);
  return 0;
}
