// `doctor` and `status` (F83): two read-only commands for the terminal, without models; `panel` (F122-04) at the end.
// - doctor says what is missing or wrong in the installation and, for each item, the command that fixes it; it writes
//   nothing and fixes nothing (the user's choice, 2026-12-06). Problems (exit 1, for CI): Node too old, server not
//   registered, unreadable configuration or settings, a broken aigentrica.json, `check` errors or contradictions.
//   Warnings (exit 0): what `init` writes by default but a project may leave out on purpose (reminder, Stop hook,
//   permissions.ask), an older pinned version, a newer version on the registry, a configuration others can read.
//   Its network requests: the version check (update.ts), off with --no-update-check or in the configuration, and since
//   F143-03, only for a project registered with `projects github` and with a token saved, read-only calls to GitHub's
//   API on its two repositories (githubChecks): visibility, the token's permissions, labels and open milestones.
// - status summarises the project: version, language, panel and history, open phase, `check`, last saved sessions.
//   It writes nothing (the history is read without pruning) and makes no request.
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { checkProject, type Issue } from "./check.ts";
import { daysLeft, EXPIRY_WARN_DAYS, expiryOf, keychain, token, verifyPermissions, type Permission } from "./credentials.ts";
import { PRIORITIES, readSetup, Unavailable, type Sources } from "./github.ts";
import { configPath, DEFAULTS, readConfig, shownPath, type Config } from "./config.ts";
import { lastTaskId, projectKey, realRoot, savedSessions } from "./history.ts";
import { openBrowser } from "./panel.ts";
import { ensurePanel, otherPanel, projectAddress, readLivePanel, servePanel, type PanelInfo } from "./panel-process.ts";
import { CONFIRM_RULES, isReminder, isStopCheck, STOP_COMMAND } from "./init.ts";
import { isInProgress, LINK_FILE, readCodeLink, readPlan } from "./project.ts";
import { readRegistry } from "./projects.ts";
import { VERSION } from "./prompt.ts";
import { identifierGaps, localFolders } from "./rename.ts";
import { clientServers, keyIn, NAME, NEAREST, OLD_NAME, registeredScopes } from "./setup.ts";
import { lang, T } from "./texts/index.ts";
import { fetchLatest, installKind, isNewer, updateHow } from "./update.ts";

/** A command of this package at this exact version, as the messages show it. */
export const npxCommand = (args: string) => `npx -y @aigentrica/mcp@${VERSION} ${args}`;

export interface Check {
  level: "ok" | "warn" | "fail";
  text: string;
  /** What to run or do, for warn and fail. */
  fix?: string;
}

export interface DoctorDeps {
  home: string;
  /** The project folder, resolved with realpath. */
  root: string;
  nodeVersion: string;
  platform: NodeJS.Platform;
  /** The registry's version; null when the check is off, undefined when the registry did not answer. */
  latest: string | null | undefined;
  /** Where this server runs from, for the update command. */
  serverPath: string;
  /** The folder as given to doctor, added to the suggested commands; empty for the current folder. */
  folder?: string | undefined;
  /** F122-04: the port of the running panel (one for every project since F140-06), null if off; undefined leaves the line out. */
  panel?: number | null | undefined;
  /** F140-07: the version of a running panel this package cannot use (otherPanel). */
  otherPanel?: string | null | undefined;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const counts = (issues: readonly Issue[]) => ({ errors: issues.filter((i) => i.kind === "error").length, contradictions: issues.filter((i) => i.kind === "contradiction").length });

/** The saved configuration, or the defaults when it is missing or invalid. */
function savedConfig(home: string): Config {
  const read = readConfig(configPath(home));
  return "config" in read ? read.config : DEFAULTS;
}

/** The hooks of a settings group (`hooks.Stop`, `hooks.UserPromptSubmit`), flattened; a wrong shape gives none. */
function hooksOf(settings: Record<string, unknown>, event: string): Record<string, unknown>[] {
  const groups = isObject(settings.hooks) ? settings.hooks[event] : undefined;
  if (!Array.isArray(groups)) return [];
  return groups.flatMap((group) => (isObject(group) && Array.isArray(group.hooks) ? group.hooks.filter(isObject) : []));
}

/** AIgentrica's entry in the project's .mcp.json, under either key (F146), if any. */
function projectServer(root: string): unknown {
  try {
    const data: unknown = JSON.parse(readFileSync(join(root, ".mcp.json"), "utf8"));
    const servers = isObject(data) && isObject(data.mcpServers) ? data.mcpServers : {};
    return servers[keyIn(servers) ?? ""];
  } catch {
    return undefined;
  }
}

/** The version pinned in the project's .mcp.json, if it registers AIgentrica with an exact version. */
const pinnedVersion = (server: unknown) => /@aigentrica\/mcp@(\d+\.\d+\.\d+)\b/.exec(JSON.stringify(server ?? null))?.[1];

/** The language given to the project's server with --lang (F87-03), if any. */
function serverLang(server: unknown): string | undefined {
  const args = isObject(server) && Array.isArray(server.args) ? server.args.map(String) : [];
  const at = args.findIndex((arg) => arg === "--lang" || arg.startsWith("--lang="));
  return at === -1 ? undefined : args[at]!.includes("=") ? args[at]!.slice("--lang=".length) : args[at + 1];
}

/** The project checks: only in a folder with plan/README.md or aigentrica.json. */
function projectChecks(root: string, folder: string, out: Check[], savedLang: string): void {
  const d = T.doctor;
  const at = folder ? ` "${folder}"` : "";
  const link = readCodeLink(root);
  if (link && "error" in link) out.push({ level: "fail", text: link.error, fix: d.fixLink(LINK_FILE) });

  const server = projectServer(root);
  // F87-03: the language comes from --lang in .mcp.json, else from the configuration; «system» only in old configurations.
  const projectLang = serverLang(server);
  if (projectLang !== undefined) out.push({ level: "ok", text: d.langProject(projectLang) });
  else if (savedLang) out.push({ level: "ok", text: d.langSaved(savedLang) });
  else out.push({ level: "warn", text: d.langSystem, fix: d.fixLang });
  const pinned = pinnedVersion(server);
  if (pinned && pinned !== VERSION) {
    out.push(isNewer(VERSION, pinned)
      ? { level: "warn", text: d.pinnedOlder(pinned, VERSION), fix: npxCommand("add --project") }
      : { level: "warn", text: d.pinnedNewer(pinned, VERSION), fix: `npx -y @aigentrica/mcp@${pinned} doctor` });
  }

  const file = join(root, ".claude", "settings.json");
  let settings: Record<string, unknown> | undefined;
  let raw: string | undefined;
  try {
    raw = readFileSync(file, "utf8");
  } catch {
    // Missing: every item below is reported as missing.
  }
  if (raw !== undefined) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!isObject(parsed)) throw new Error();
      settings = parsed;
    } catch {
      out.push({ level: "fail", text: d.badSettings(".claude/settings.json"), fix: d.fixSettings });
      return;
    }
  }
  const existing = npxCommand(`init${at} --existing`);
  const reminder = settings ? hooksOf(settings, "UserPromptSubmit").some((h) => isReminder(h.command)) : false;
  out.push(reminder ? { level: "ok", text: d.reminderOk } : { level: "warn", text: d.reminderMissing, fix: npxCommand(`reminder${at}`) });

  const stop = settings ? hooksOf(settings, "Stop").find(isStopCheck) : undefined;
  if (!stop) out.push({ level: "warn", text: d.stopMissing, fix: existing });
  else if (stop.command !== STOP_COMMAND) out.push({ level: "warn", text: d.stopOld, fix: d.fixStop(STOP_COMMAND) });
  else out.push({ level: "ok", text: d.stopOk });

  const permissions = settings && isObject(settings.permissions) ? settings.permissions : undefined;
  const ask = Array.isArray(permissions?.ask) ? permissions.ask : [];
  const missing = CONFIRM_RULES.filter((rule) => !ask.includes(rule));
  out.push(missing.length === 0 ? { level: "ok", text: d.confirmOk } : { level: "warn", text: d.confirmMissing(missing.join(", ")), fix: existing });

  const { errors, contradictions } = counts(checkProject(root));
  out.push(errors + contradictions === 0
    ? { level: "ok", text: d.checkOk }
    : { level: "fail", text: d.checkIssues(errors, contradictions), fix: npxCommand(`check${at}`) });
}

/**
 * F146-04: the server's key. The one before F146 is fine by itself; two keys are two servers, and rules, hooks or
 * subagents that name only the other key do nothing, a `deny` included. ponytail: to remove at 3.0 with OLD_NAME.
 */
function keyChecks(home: string, root: string, folder: string): Check[] {
  const servers = clientServers(home, root);
  const has = (key: string) => NEAREST.some((scope) => Object.hasOwn(servers[scope], key)) || (key === OLD_NAME && localFolders(home, root).length > 0);
  const fix = npxCommand(`rename${folder ? ` "${folder}"` : ""}`);
  if (has(NAME) && has(OLD_NAME)) return [{ level: "warn", text: T.doctor.twoKeys, fix }];
  if (!has(NAME) && !has(OLD_NAME)) return [];
  const key = has(NAME) ? NAME : OLD_NAME;
  const gaps = identifierGaps(home, root, key);
  if (gaps.length > 0) return [{ level: "warn", text: T.doctor.otherIdentifier(key, gaps.slice(0, 5).join("; "), Math.max(0, gaps.length - 5)), fix }];
  return key === OLD_NAME ? [{ level: "ok", text: T.doctor.oldKey(fix) }] : [];
}

/** Every check, in order; nothing is written. */
export function diagnose(deps: DoctorDeps): Check[] {
  const d = T.doctor;
  const out: Check[] = [];
  const major = Number(deps.nodeVersion.split(".")[0]);
  out.push(major >= 22 ? { level: "ok", text: d.nodeOk(deps.nodeVersion) } : { level: "fail", text: d.nodeOld(deps.nodeVersion), fix: d.fixNode });

  if (deps.latest === null) out.push({ level: "ok", text: d.updateOff(VERSION) });
  else if (deps.latest === undefined) out.push({ level: "ok", text: d.updateUnknown(VERSION) });
  else if (isNewer(deps.latest, VERSION)) out.push({ level: "warn", text: d.updateNew(deps.latest, VERSION), fix: updateHow(deps.latest, installKind(deps.serverPath)) });
  else out.push({ level: "ok", text: d.updateOk(VERSION) });

  const scopes = registeredScopes(deps.home, deps.root);
  const legacy = registeredScopes(deps.home, deps.root, undefined, ["agentrica"]);
  if (scopes.length === 0) out.push({ level: "fail", text: d.notRegistered, fix: npxCommand("add") });
  else out.push({ level: "ok", text: d.registered(scopes.map((s) => T.setup.scope[s]).join("; ")) });
  out.push(...keyChecks(deps.home, deps.root, deps.folder ?? ""));
  for (const scope of legacy) out.push({ level: "warn", text: d.legacy(T.setup.scope[scope]), fix: `claude mcp remove agentrica --scope ${scope}` });

  const path = configPath(deps.home);
  const read = readConfig(path);
  if ("invalid" in read) out.push({ level: "fail", text: d.configBad(shownPath, read.invalid), fix: d.fixConfig(shownPath) });
  else if ("missing" in read) out.push({ level: "ok", text: d.configMissing(shownPath) });
  else {
    let open = false;
    try {
      open = deps.platform !== "win32" && (statSync(path).mode & 0o077) !== 0;
    } catch {
      // Read a moment ago: a failure here leaves the permissions unchecked.
    }
    out.push(open ? { level: "warn", text: d.configOpen(shownPath), fix: `chmod 600 ${shownPath}` } : { level: "ok", text: d.configOk(shownPath) });
  }

  const isProject = existsSync(join(deps.root, "plan", "README.md")) || existsSync(join(deps.root, LINK_FILE));
  if (deps.otherPanel) out.push({ level: "warn", text: T.cli.panelOther(deps.otherPanel, VERSION) });
  else if (deps.panel !== undefined) out.push({ level: "ok", text: deps.panel === null ? d.panelOff : d.panelOn(deps.panel) });
  if (isProject) projectChecks(deps.root, deps.folder ?? "", out, "config" in read ? read.config.lang : "");
  else out.push({ level: "warn", text: d.noProject, fix: npxCommand(`init${deps.folder ? ` "${deps.folder}"` : ""} --existing`) });
  return out;
}


/**
 * F143-03: the GitHub setup of the project in `root`, if `projects github` registered it; none otherwise, and then no
 * request. Read only: the token, its expiry and permissions, a private state repository, the `prio:`, `rep:` and `stato:`
 * labels and the milestone of the phase open in plan/, each with its fix.
 */
export async function githubChecks(root: string, home: string, sources: Pick<Sources, "chain" | "get"> = {}): Promise<Check[]> {
  const read = readRegistry(home);
  const project = "projects" in read ? read.projects.find((p) => p.id === projectKey(root)) : undefined;
  if (!project?.github) return [];
  const { state, code } = project.github;
  const g = T.doctor.github;
  // AISA-09: a name with spaces or quotes would break the command once copied; the id always works.
  const again = `aigentrica-mcp projects github ${/^[\w.-]+$/.test(project.name) ? project.name : project.id} --state ${state} --code ${code}`;
  const chain = "chain" in sources ? sources.chain : keychain();
  if (!chain) return [{ level: "warn", text: T.token.noKeychain }];
  const secret = await token(chain);
  if (!secret) return [{ level: "warn", text: g.noToken(state), fix: g.fixToken(again) }];
  const out: Check[] = [];
  const date = await expiryOf(chain);
  const days = date ? daysLeft(date) : undefined;
  if (days !== undefined && days < 0) return [{ level: "warn", text: g.expired(date!), fix: g.fixToken(again) }];
  out.push(days !== undefined && days <= EXPIRY_WARN_DAYS ? { level: "warn", text: g.expiring(date!, days), fix: g.fixToken(again) } : { level: "ok", text: g.tokenOk(date) });
  // F142-03 W5, W6: the write token by presence and expiry only, never its secret, whose read opens macOS's dialog.
  if (await chain.has("github.write")) {
    const until = await expiryOf(chain, "github.write");
    const left = until ? daysLeft(until) : undefined;
    out.push(
      left !== undefined && left <= EXPIRY_WARN_DAYS
        ? { level: "warn", text: left < 0 ? g.writeExpired(until!) : g.writeExpiring(until!, left), fix: g.fixWrite }
        : { level: "ok", text: g.writeOk(until) },
    );
  }

  const get = sources.get; // undefined: the readers' own default
  // A refusal is a permission to fix; no network or the rate limit leave the rest unchecked.
  let setup: Awaited<ReturnType<typeof readSetup>> | undefined;
  try {
    setup = await readSetup(state, secret, get);
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    if (error.reason !== "denied") return [...out, { level: "warn", text: g.unreachable }];
  }
  const permissions = await verifyPermissions(secret, { state, code }, get);
  const missing = (Object.keys(permissions) as Permission[]).filter((k) => !permissions[k]);
  if (missing.length > 0) out.push({ level: "warn", text: g.permissionsMissing(missing.map((k) => g.permission[k]).join(", ")), fix: g.fixPermissions(state, code) });
  else out.push({ level: "ok", text: g.permissionsOk });
  if (!setup) return out;
  if (!setup.private) out.push({ level: "fail", text: g.public(state), fix: g.fixPublic(state) });
  else out.push({ level: "ok", text: g.private(state) });
  const labels = [...PRIORITIES.filter((l) => !setup.labels.includes(l)), ...["rep:", "stato:"].filter((prefix) => !setup.labels.some((l) => l.startsWith(prefix)))];
  out.push(labels.length > 0 ? { level: "warn", text: g.labelsMissing(labels.join(", ")), fix: g.fixLabels(state) } : { level: "ok", text: g.labelsOk });
  const open = readPlan(root).openPhase;
  if (open) {
    const has = setup.milestones.some((m) => /^(F\d{1,4})\b/.exec(m)?.[1] === open.id);
    out.push(has ? { level: "ok", text: g.milestoneOk(open.id) } : { level: "warn", text: g.milestoneMissing(open.id), fix: g.fixMilestone(state, open.id) });
  }
  return out;
}

const MARK = { ok: "✓", warn: "!", fail: "✗" } as const;

/** The report: one line per check, the fix indented below it, then the totals. */
export function doctorText(checks: readonly Check[]): string {
  const lines = [T.doctor.title(VERSION)];
  for (const c of checks) {
    lines.push(`${MARK[c.level]} ${c.text}`);
    if (c.fix) lines.push(`    → ${c.fix}`);
  }
  const fails = checks.filter((c) => c.level === "fail").length;
  const warns = checks.filter((c) => c.level === "warn").length;
  lines.push("", T.doctor.summary(fails, warns));
  return lines.join("\n");
}

/** `doctor [folder] [--no-update-check]`: prints the report; 1 with at least one problem, 0 otherwise, 2 wrong usage. */
export async function runDoctor(args: string[], home = homedir(), latest: (on: boolean) => Promise<string | null | undefined> = async (on) => (on ? fetchLatest() : null)): Promise<number> {
  let root: string;
  let folder: string | undefined;
  let noUpdate: boolean;
  try {
    const { values, positionals } = parseArgs({ args, options: { lang: { type: "string" }, "no-update-check": { type: "boolean" } }, allowPositionals: true });
    if (positionals.length > 1) throw new Error();
    folder = positionals[0];
    root = realRoot(folder ?? ".");
    noUpdate = values["no-update-check"] ?? false;
  } catch {
    process.stderr.write(`${T.doctor.usage}\n`);
    return 2;
  }
  const checks = diagnose({
    home,
    root,
    nodeVersion: process.versions.node,
    platform: process.platform,
    latest: await latest(!noUpdate && savedConfig(home).updateCheck),
    serverPath: process.argv[1] ?? "",
    folder,
    panel: (await readLivePanel(home))?.port ?? null,
    otherPanel: otherPanel(home),
  });
  checks.push(...(await githubChecks(root, home)));
  process.stdout.write(`${doctorText(checks)}\n`);
  return checks.some((c) => c.level === "fail") ? 1 : 0;
}

/** `status [folder]`: the project summary; 0, or 2 for wrong usage. */
export function runStatus(args: string[], home = homedir()): number {
  let root: string;
  try {
    const { positionals } = parseArgs({ args, options: { lang: { type: "string" } }, allowPositionals: true });
    if (positionals.length > 1) throw new Error();
    root = realRoot(positionals[0] ?? ".");
  } catch {
    process.stderr.write(`${T.status.usage}\n`);
    return 2;
  }
  const s = T.status;
  const config = savedConfig(home);
  // F87-01: as the panel, the phase of the last backlog task, here from the saved sessions.
  const plan = readPlan(root, config.history ? lastTaskId(root, home) : undefined);
  const link = readCodeLink(root);
  const lines = [s.head(VERSION, lang, config.panel, config.history), s.project(plan.name, root)];
  if (link) lines.push("path" in link ? s.code(link.path) : link.error);
  const open = plan.openPhase;
  if (open) lines.push(s.phase(open.title, open.status, open.tasks.filter((t) => t.done).length, open.tasks.length));
  else lines.push(plan.notice ?? s.noOpenPhase);
  const others = plan.phases.filter((p) => isInProgress(p.status) && p.id !== open?.id).map((p) => p.id);
  if (others.length > 0) lines.push(s.alsoInProgress(others.join(", ")));
  const { errors, contradictions } = counts(checkProject(root));
  lines.push(errors + contradictions === 0 ? s.checkOk : s.checkIssues(errors, contradictions, npxCommand("check")));
  if (!config.history) lines.push(s.historyOff);
  else {
    const sessions = savedSessions(root, home);
    const last = sessions[0];
    lines.push(last ? s.sessions(sessions.length, last.startedAt.slice(0, 16).replace("T", " "), last.calls, last.questions) : s.noSessions);
  }
  process.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

/**
 * F140-04: `panel --serve`, the single panel's process, started detached by an MCP server (panel-process.ts). It exits 0
 * without writing anything if another panel holds the lock, and closes cleanly on the signals.
 */
async function serve(home: string, print: (line: string, error?: boolean) => unknown): Promise<number> {
  let served;
  try {
    served = await servePanel(home);
  } catch (error) {
    // All ten ports taken or panel.json not written: one line, which the detached start discards and a person sees.
    print(`aigentrica: ${(error instanceof Error ? error.message : String(error)).replace(/\p{Cc}/gu, " ")}`, true);
    return 1;
  }
  if (!served) return 0;
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(signal, () => void served.close());
  await served.closed;
  return 0;
}

/** The id of the registered project of `root` or of the nearest folder above it; else `root`'s own (an unregistered folder). */
function nearestProject(root: string, home: string): string {
  const registry = readRegistry(home);
  const projects = "projects" in registry ? registry.projects : [];
  for (let dir = root; ; dir = dirname(dir)) {
    const found = projects.find((p) => p.root === dir);
    if (found) return found.id;
    if (dirname(dir) === dir) return projectKey(root);
  }
}

/**
 * F122-04: `panel` reopens the panel in the browser on this folder's project, without the model (`!npx @aigentrica/mcp
 * panel` in Claude Code too); since F140-06 it starts the single panel if it is not running. The URL is printed only if
 * the browser does not open (SEC-122-07). 0 opened, 1 not started, 2 wrong usage.
 */
export async function runPanel(
  args: string[],
  home = homedir(),
  open: (url: string) => Promise<boolean> = openBrowser,
  print = (line: string, error = false): unknown => (error ? process.stderr : process.stdout).write(`${line}\n`),
  ensure: (home: string) => Promise<PanelInfo | null> = (home) => ensurePanel(process.argv[1] ?? "", home),
): Promise<number> {
  let root: string;
  let serving: boolean | undefined;
  try {
    const { positionals, values } = parseArgs({ args, options: { lang: { type: "string" }, serve: { type: "boolean" } }, allowPositionals: true });
    if (positionals.length > 0) throw new Error();
    serving = values.serve;
    root = realRoot(".");
  } catch {
    print(T.cli.panelUsage, true);
    return 2;
  }
  if (serving) return serve(home, print);
  const panel = await ensure(home);
  if (!panel) {
    const other = otherPanel(home);
    print(other ? T.cli.panelOther(other, VERSION) : T.cli.panelNotStarted, true);
    return 1;
  }
  const url = projectAddress(panel, nearestProject(root, home));
  print((await open(url)) ? T.cli.panelOpened : T.cli.panelUrl(url));
  return 0;
}
