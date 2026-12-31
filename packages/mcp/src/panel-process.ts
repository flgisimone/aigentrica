// The single panel's process (F140-04): one HTTP server for every session and project, started detached by the first MCP
// server with `aigentrica-mcp panel --serve` and closed after 15 minutes with no live session. The panel decides alone
// whether it runs: it takes panel.lock exclusively, so two servers starting it together leave only one (§2.5). Its address
// is in ~/.aigentrica/panel.json (0600) with a token new at every start (F138-S3) and the port actually taken (F138-S7).
// Since F140-05 the MCP servers start it (ensurePanel) and it shows the questions written in files (questions.ts); since
// F140-06 it serves the whole page for every project of the registry (panel-api.ts). Contract: aigentrica-state
// docs/f140-pannello-per-progetto.md §2.4 and §2.5.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { autoUpdateView, setAutoUpdate } from "./auto-update.ts";
import { loadCatalog } from "./catalog.ts";
import { clientWriter, runAsync } from "./client-config.ts";
import { configPath, DEFAULTS, readConfig, type Config } from "./config.ts";
import { devroomRoute } from "./devroom-api.ts";
import { readResults } from "./eval.ts";
import { historyActive } from "./history.ts";
import { launcherPaths, markInUse, serverScript, unmarkInUse, versionDir } from "./launcher/files.ts";
import { pidAlive, portAnswers, safeDir, takeLock, writePrivate } from "./local-files.ts";
import { admit, pageFiles, readBody, SECURITY_HEADERS, send, type CatalogEntry, type Gate } from "./panel.ts";
import { checkApp, checkFolder, clientWrite, directory, migrateProject, migrations, panelState, projectLang, projectRoute, registerFolder, registerSession, resolveProject, signature, stateWritten, workspace, type ApiContext } from "./panel-api.ts";
import { approveFirstPush, prepareFirstPush, type FirstPushContext } from "./first-push.ts";
import { cloneProject, newProject } from "./new-project.ts";
import { dataDir } from "./projects.ts";
import { VERSION } from "./prompt.ts";
import { clearEnded, DESIGN_VERSION, pendingQuestions, QUESTION_NEEDED, QUESTION_VERSIONS, writeAnswer } from "./questions.ts";
import { agentView, changelogView } from "./panel-texts.ts";
import { addProjectSubagents, projectSettingsView, saveCommon, saveConfig, saveProjectSettings, settingsView } from "./settings-api.ts";
import { fixedEntries, fixedIn } from "./setup.ts";
import { choices } from "./switches.ts";
import { liveSessions, PACKAGE_VERSION, SESSION_VERSIONS } from "./sessions.ts";
import { OpenSchema, panelPages, SeenSchema, type Pages, type PageTimes } from "./panel-pages.ts";
import { panelTerminal, type TerminalOptions } from "./terminal.ts";
import { pullPlan } from "./plan-git.ts";
import { lang, T } from "./texts/index.ts";
import { fetchLatest, installKind, isNewer, launcherLatest, registryUrl, updateMessage, type InstallKind } from "./update.ts";
import { launcherInstalled, updateNow, type UpdateNow, type UpdateNowOptions } from "./update-now.ts";
import { approve, githubCheck, githubLink, githubLinkCheck, prepare, tokenRemove, tokenSave, tokenStatus, type WriteContext } from "./writes.ts";

/**
 * The fixed port and the 9 tried after it if it is taken: the last ten of the range 20000-29999 the per-project panels
 * used until F140-06, below the ephemeral ranges (Linux from 32768, macOS and Windows from 49152), SEC-122-09.
 */
export const PANEL_PORT = 29_990;
export const PANEL_PORTS = 10;
const IDLE_MS = 15 * 60_000;
const CHECK_MS = 60_000;
const START_WAIT_MS = 5_000;
/** How often the page's events check for a change, only with a page open. */
const EVENTS_MS = 2_000;
const KEEPALIVE_MS = 25_000;
const MAX_PANEL_FILE_BYTES = 10_000;
/** F147-05: the registry checked again every 6 hours while the panel runs (the user's choice, 2026-12-21). */
const UPDATE_MS = 6 * 3_600_000;
/** F147-05: how long the panel started by «Restart» waits for the old one to release the lock. */
const HANDOVER_WAIT_MS = 10_000;
/** F147-05: what the old panel passes on stdin to the one it starts, so the page's cookie still opens it. */
// F153-05: and the terminal's secret, so a page paired with the old panel stays paired with the new one.
export const HandoverSchema = z.strictObject({ port: z.number().int().min(1).max(65535), token: z.string().regex(/^[0-9a-f]{64}$/), terminal: z.string().regex(/^[0-9a-f]{64}$/).optional() });
export type Handover = z.infer<typeof HandoverSchema>;

export const panelJsonPath = (home = homedir()) => join(dataDir(home), "panel.json");
const panelLockPath = (home = homedir()) => join(dataDir(home), "panel.lock");

/** SEC-122-03: the only address passed to the browser. */
const PANEL_URL = /^http:\/\/127\.0\.0\.1:(\d{1,5})\/\?t=[0-9a-f]{64}$/;
const PanelSchema = z.strictObject({
  version: z.literal(1),
  packageVersion: z.string().max(50),
  contracts: z.strictObject({ session: z.array(z.number().int().positive()).max(20), question: z.array(z.number().int().positive()).max(20) }),
  url: z.string().regex(PANEL_URL),
  port: z.number().int().min(1).max(65535),
  pid: z.number().int().positive(),
  startedAt: z.iso.datetime(),
  /** F140-06: more than zero with a page open, or expected back for a moment (F158, panel-pages.ts). */
  viewers: z.number().int().min(0).max(1000),
});
export type PanelInfo = z.infer<typeof PanelSchema>;

/** The JSON of panel.json if it is a regular file of this user in a safe folder, not too big; undefined otherwise. */
function readPanelRaw(home: string): unknown {
  const path = panelJsonPath(home);
  try {
    if (!safeDir(dataDir(home))) return undefined;
    const stat = lstatSync(path);
    if (!stat.isFile() || (process.platform !== "win32" && stat.uid !== process.getuid?.()) || stat.size > MAX_PANEL_FILE_BYTES) return undefined;
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

/** panel.json if it passes every check, without asking its panel; null otherwise (A10:2025: fail closed). */
function readPanelJson(home: string): PanelInfo | null {
  const parsed = PanelSchema.safeParse(readPanelRaw(home));
  return parsed.success && PANEL_URL.exec(parsed.data.url)?.[1] === String(parsed.data.port) ? parsed.data : null;
}

/**
 * F140-07: the package version of a panel this session cannot use, null if there is none. Such a panel wrote panel.json
 * in a format this package does not read, or does not read the session and question files it needs. Only the envelope
 * is trusted (§2.3: version, packageVersion and, for panel.json, pid, which says whether that panel still runs; a file
 * without it counts as running, F140-SEC-07-01). ensurePanel does not start another panel next to it: the lock would
 * stop it anyway.
 */
export function otherPanel(home = homedir()): string | null {
  const raw = readPanelRaw(home) as { version?: unknown; packageVersion?: unknown; pid?: unknown } | undefined;
  if (!raw || typeof raw.packageVersion !== "string" || !PACKAGE_VERSION.test(raw.packageVersion)) return null;
  if (Number.isInteger(raw.pid) && (raw.pid as number) > 0 && !pidAlive(raw.pid as number)) return null;
  const info = readPanelJson(home);
  const reads = (have: number[], need: readonly number[]) => need.every((v) => have.includes(v));
  if (info && reads(info.contracts.session, SESSION_VERSIONS) && reads(info.contracts.question, QUESTION_NEEDED)) return null;
  return info || raw.version !== 1 ? raw.packageVersion : null;
}

/**
 * F169-02: whether a design request may say what it is about (question files of version 2). Not with a running panel that
 * does not read them: it would ignore the file, so the request goes in version 1, as before. Without a panel, the one that
 * starts is of this version or newer.
 * ponytail: read when the question is asked; a panel replaced by an older one meanwhile does not show it until it expires.
 */
export function panelReadsDesign(home = homedir()): boolean {
  const info = readPanelJson(home);
  return !info || !pidAlive(info.pid) || info.contracts.question.includes(DESIGN_VERSION);
}

/**
 * For the tests (issue 35): stops the panel a server started in a temporary `home`, waiting up to `wait` ms for its
 * panel.json (a test can end before the panel is up). Left running, those panels hold the ports PANEL_PORT… and the
 * last test of the suite to start one finds none free. A panel that comes even later finds no `home`, once the test has
 * deleted it, and does not start (servePanel).
 */
export async function stopPanel(home: string, wait = START_WAIT_MS): Promise<void> {
  let info = readPanelJson(home);
  for (const end = Date.now() + wait; !info && Date.now() < end; info = readPanelJson(home)) await new Promise((resolve) => setTimeout(resolve, 100));
  if (!info) return;
  try {
    process.kill(info.pid, "SIGTERM");
  } catch {
    // Already closed.
  }
}

/** panel.json if it passes every check and its panel answers (pid alive, port open), else null. */
export async function readLivePanel(home = homedir()): Promise<PanelInfo | null> {
  const info = readPanelJson(home);
  return info && pidAlive(info.pid) && (await portAnswers(info.port)) ? info : null;
}

/** F140-06: the open pages of the live panel, read at every tool answer, so without asking the port; 0 without a panel. */
export function panelViewers(home = homedir()): number {
  const info = readPanelJson(home);
  return info && pidAlive(info.pid) ? info.viewers : 0;
}

/** Starts `aigentrica-mcp panel --serve` detached from this process, with the same Node and flags. */
function spawnPanel(script: string): void {
  // F140-09: not in the session's folder, which on Windows could not be deleted or renamed while the panel runs.
  const child = spawn(process.execPath, [...process.execArgv, script, "panel", "--serve"], { cwd: tmpdir(), detached: true, stdio: "ignore" });
  // A failed start must not stop the session's server: ensurePanel then finds no panel.json and gives null.
  child.on("error", () => {});
  child.unref();
}

/**
 * F147-05: the version of the installed package, from its package.json, if newer than this process: after `npm i -g` the
 * files on disk are the new version while the panel still runs the old one. Undefined if missing, unreadable or not newer.
 */
export function installedVersion(packageJson: string): string | undefined {
  try {
    const { name, version } = JSON.parse(readFileSync(packageJson, "utf8")) as { name?: unknown; version?: unknown };
    return name === "@aigentrica/mcp" && typeof version === "string" && isNewer(version, VERSION) ? version : undefined;
  } catch {
    return undefined;
  }
}

/**
 * F147-05: starts the same script as `panel --serve --handover`, detached, with port and token on its stdin, never as an
 * argument visible in the process list.
 */
function respawnPanel(handover: Handover, script = process.argv[1]!): void {
  const child = spawn(process.execPath, [...process.execArgv, script, "panel", "--serve", "--handover"], { cwd: tmpdir(), detached: true, stdio: ["pipe", "ignore", "ignore"] });
  child.on("error", () => {});
  child.stdin?.on("error", () => {});
  child.stdin?.end(JSON.stringify(handover));
  child.unref();
}

/**
 * The live panel, starting it if there is none and waiting up to 5 seconds for its panel.json; null if it does not come,
 * or at once if a panel of a version this session cannot use runs (otherPanel, F140-07).
 */
export async function ensurePanel(script: string, home = homedir(), start = spawnPanel, wait = START_WAIT_MS): Promise<PanelInfo | null> {
  if (otherPanel(home)) return null;
  const live = await readLivePanel(home);
  if (live) return live;
  start(script);
  for (const end = Date.now() + wait; Date.now() < end; ) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const started = await readLivePanel(home);
    if (started) return started;
  }
  return null;
}

interface ServedPanel {
  info: PanelInfo;
  /** Resolves when the panel has closed, by itself after the idle time or with close(). */
  closed: Promise<void>;
  close(): Promise<void>;
}

/** Listens on the first free port among the fixed one and the next 9; throws if all are taken. */
async function listenFixed(server: Server, first: number): Promise<number> {
  for (let port = first; port < first + PANEL_PORTS; port++) {
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => {
          server.off("error", reject);
          resolve();
        });
      });
      return port;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "EADDRINUSE" && code !== "EACCES") throw error;
    }
  }
  throw new Error(`ports ${first}-${first + PANEL_PORTS - 1} taken`);
}

/**
 * The panel process: takes panel.lock, listens, writes panel.json and closes after `idleMs` with no live session. Null if
 * another live panel holds the lock or the folder is not safe: the caller exits without writing anything.
 */
interface ServeOptions {
  idleMs?: number;
  checkMs?: number;
  eventsMs?: number;
  firstPort?: number;
  /** The tests give their own; by default the whole catalogue in the server's language. */
  catalog?: readonly CatalogEntry[];
  /** By default config.json's history and updateCheck, as the servers read them. */
  historyOn?: boolean;
  updateCheck?: boolean;
  /** F142-04: the tests give a fake keychain and GitHub; by default the system's. */
  writes?: Pick<WriteContext, "chain" | "get">;
  /** F177-07: the tests give their own git, GitHub and server script. */
  firstPush?: Omit<FirstPushContext, "home">;
  /** F147-05: port and token of the panel that restarted into this one, read from stdin by `panel --serve --handover`. */
  handover?: Handover;
  /** F147-05: the package.json of the installed package; by default this package's, for a global install only; undefined: none. */
  packageJson?: string | undefined;
  /** F147-05: how «Restart» starts the new panel; the tests give their own. */
  respawn?: (handover: Handover) => void;
  /** F158: how long codes, openings and waits last; the tests give short ones. */
  times?: PageTimes;
  /** F150-09: how the panel is installed; the tests and the screenshots give their own, by default from this file's path. */
  kind?: InstallKind;
  /** F153-05: config.json's «terminal» by default; the tests give their own and the terminal's pieces (window, node-pty). */
  terminal?: boolean;
  terminalOptions?: Partial<TerminalOptions>;
  /** F176-07: the tests give a fake update process. */
  updateOptions?: UpdateNowOptions;
}

/** history and updateCheck of config.json; an unreadable or invalid file counts as the defaults, as for the servers. */
function settings(home: string): Config {
  const read = readConfig(configPath(home));
  return "config" in read ? { ...DEFAULTS, ...read.config } : DEFAULTS;
}

/**
 * F161-21: the entries this panel read at its start are not the saved ones any more, so «Restart» applies them. A file
 * that cannot be read changes nothing: the panel keeps what it has.
 */
function outdated(home: string, started: Config, recorded: boolean): boolean {
  const read = readConfig(configPath(home));
  if ("invalid" in read) return false;
  const now = "config" in read ? read.config : DEFAULTS;
  // F165-07: the history as it really is, not only its entry: the user may have chosen it with the panel off.
  if (historyActive({ ...now, ...fixedEntries(home) }, home) !== recorded) return true;
  return (["updateCheck", "terminal"] as const).some((key) => now[key] !== started[key]) || (now.lang !== "" && now.lang !== lang);
}

/** What the routes work on; they are reached only through `admit` in servePanel. */
interface Routes {
  home: string;
  ctx: ApiContext;
  writeCtx: WriteContext;
  firstPush: FirstPushContext;
  /** F147-05: «Restart with vX.Y.Z»; F153-08: `force` closes the open terminals, only from a paired page. */
  restart: (req: IncomingMessage, force: unknown) => { status: number; result?: unknown; text?: string };
  /** F161-21: a restart would apply entries saved since this panel started. */
  outdated: () => boolean;
  /** F154-04: the port this panel answers on, which the app's frame may never use (SEC-154-01). */
  port: () => number;
  /** F176-07: «Update now», and whether the page that asks for it must be paired and is not (SEC-176-06). */
  updater: UpdateNow;
  unpaired: (req: IncomingMessage) => boolean;
  terminals: () => number;
  /** F158: the open pages, the opening codes and the decision to open another page. */
  pages: Pages;
}
type Reply = { status: number; result?: unknown; text?: string };

const json = (res: ServerResponse, value: unknown, status = 200) => send(res, status, JSON.stringify(value), "application/json; charset=utf-8");
const ok = (result: unknown): Reply => ({ status: 200, result });

/** The GET routes of the whole panel; those of one project are in panel-api.ts, projectRoute. None changes anything. */
const READS = new Map<string, (routes: Routes, query: URLSearchParams) => Reply | Promise<Reply>>([
  ["/api/state", async ({ ctx }, q) => ok(await panelState(ctx, q.get("project"), q.get("refresh") === "1", q.get("new")))],
  ["/api/workspace", ({ home }) => ok(workspace(home))],
  // F77-01: the catalogue for the directory, fixed while the panel runs.
  ["/api/catalog", ({ ctx }) => ok(ctx.catalog)],
  // F60-07: the saved results of the eval tool, from ~/.aigentrica/eval/.
  ["/api/eval", () => ok(readResults())],
  // F142-08: presence and expiry of the tokens, never a secret.
  ["/api/github/token", async ({ writeCtx }, q) => ok(await tokenStatus(writeCtx, q.get("project")))],
  // F142-09 L5: doctor's GitHub checks, read only.
  ["/api/github/check", ({ writeCtx }, q) => githubCheck(writeCtx, q.get("project"))],
  // F150-08: the per-project installations of the registered projects, read only.
  ["/api/migrate", async ({ home }) => ok(await migrations(home))],
  // F150-09: the automatic update from update.json and config.json, read only; nothing asks the registry here.
  // F176-07: with the state of «Update now», the version waiting for a restart and the terminals that restart would close.
  ["/api/update", ({ home, ctx, updater, terminals }) => ok({ ...autoUpdateView(home, ctx.kind, ctx.latest()), canUpdate: updater.can(), run: updater.view(), restart: ctx.installed?.() ?? null, terminals: terminals() })],
  // F161-21: config.json and new-projects.json for «Common settings», read only.
  ["/api/settings", ({ home, outdated }) => ok(settingsView(home, outdated()))],
  // F166-07: one project's language, squad and panel with where they come from, read only.
  ["/api/projects/settings", ({ home }, q) => projectSettingsView(home, q.get("project"))],
  // F167-11: the package's own texts, in the page's language and in the one of the project's agents.
  ["/api/changelog", (_, q) => changelogView(q.get("lang"))],
  ["/api/agent", ({ home }, q) => agentView(home, q.get("id"), q.get("project"))],
]);

/** Answers a GET route; false if the path is not one. */
async function readRoute(routes: Routes, url: URL, res: ServerResponse): Promise<boolean> {
  const read = READS.get(url.pathname);
  if (!read) return projectRoute(routes.ctx, url.pathname, url.searchParams, res);
  const { status, result, text } = await read(routes, url.searchParams);
  if (text === undefined) json(res, result, status);
  else send(res, status, text);
  return true;
}

/** F158: POST /api/panel/open, for a registered project or one with a live session (SEC-158-02). */
async function openPage(home: string, pages: Pages, body: unknown, res: ServerResponse): Promise<void> {
  const parsed = OpenSchema.safeParse(body);
  if (!parsed.success) return send(res, 400, T.panel.badRequest);
  const { project, auto } = parsed.data;
  if (!resolveProject(home, project) && !liveSessions(home).some((s) => s.project === project)) return send(res, 404, T.panel.unknownProject);
  const gone = new AbortController();
  res.once("close", () => gone.abort());
  const reply = await pages.open(project, auto, gone.signal);
  if (gone.signal.aborted) return;
  return reply ? json(res, reply) : send(res, 429, T.panel.error);
}

/** Answers a POST: the only requests that write, each on the page's explicit action. */
async function writeRoute(routes: Routes, url: URL, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { home, ctx, writeCtx, restart, port, pages } = routes;
  let sent: {
    project?: unknown; session?: unknown; id?: unknown; key?: unknown; operation?: unknown; approval?: unknown; fingerprint?: unknown;
    tool?: unknown; token?: unknown; expires?: unknown; replace?: unknown; state?: unknown; code?: unknown; remove?: unknown;
    scope?: unknown; tracked?: unknown; on?: unknown; lang?: unknown; path?: unknown; root?: unknown; force?: unknown; port?: unknown; https?: unknown;
  } | null;
  try {
    sent = JSON.parse(await readBody(req));
  } catch {
    return send(res, 400, T.panel.badRequest);
  }
  const body = sent ?? {};
  const reply = ({ status, result, text }: { status: number; result?: unknown; text?: string }) => (result ? json(res, result, status) : send(res, status, text ?? T.panel.error));
  // F118-04: the key is never sent back (SEC-CFG-02, SEC-CFG-06). F150-09: F118's
  // «Update to» no longer writes the client's configuration; without the launcher the page gives the install command.
  if (url.pathname === "/api/client/stitch") return reply(await clientWrite(ctx, body));
  const paired = await pairedRoute(routes, url, req, sent);
  if (paired) return reply(paired);
  // F150-09: the language of a registered project (as `projects lang`), only an id and it, en or null read.
  if (url.pathname === "/api/projects/lang") return reply(projectLang(home, body.project, body.lang));
  // F150-08: migrate of one project, after the confirmation in the page that showed the preview with this fingerprint.
  if (url.pathname === "/api/migrate") return reply(await migrateProject(ctx, body.project, body.fingerprint, body.tracked));
  // F151-11: no field read; the opening code for the browser that a local command opens (S151-01).
  if (url.pathname === "/api/panel/code") {
    const code = pages.newCode();
    return code ? json(res, { code }) : send(res, 429, T.panel.error);
  }
  // F158: a session asks whether to open the browser; a page confirms the notice it shows.
  if (url.pathname === "/api/panel/open") return openPage(home, pages, sent, res);
  if (url.pathname === "/api/panel/seen") {
    const seen = SeenSchema.safeParse(sent);
    if (!seen.success) return send(res, 400, T.panel.badRequest);
    if (!pages.seen(seen.data.id)) return send(res, 404, T.panel.notFound);
    res.writeHead(204, SECURITY_HEADERS);
    res.end();
    return;
  }
  // F147-05: the panel starts the installed version and closes; F153-08: only `force`, a boolean, is read.
  if (url.pathname === "/api/panel/restart") return reply(restart(req, body.force));
  // F154-04 (SEC-154-05): writes nothing; a POST for its defences, because it makes the panel ask a local port.
  if (url.pathname === "/api/app/check") return reply(await checkApp(body, port()));
  // F142-04: the approved writes on GitHub. Only the page reaches them (cookie, Origin, JSON); the second gesture is
  // macOS's keychain dialog at approve (T1, T3). Answer files are never read here (T2).
  if (url.pathname === "/api/github/prepare") return reply(await prepare(writeCtx, body.project, body.operation));
  if (url.pathname === "/api/github/approve") return reply(await approveWrite(writeCtx, body));
  // F142-08 «Save token»: the token only in this body, saved as `token set` does, never sent back (R1, R2).
  // F142-09: «Link» and «Unlink» (as projects github), «Remove» a token (as token remove).
  // F170: «Link» first asks GitHub about the repositories; read only, a POST for its defences, because it uses the read token.
  // F155-05 (#69): «Update plan/», git pull --ff-only after the confirmation in the page; only the project's id is read.
  if (url.pathname === "/api/plan/pull") return reply(await pullPlan(writeCtx, body.project));
  const setup = { "/api/github/token": tokenSave, "/api/github/link": githubLink, "/api/github/link/check": githubLinkCheck, "/api/github/token/remove": tokenRemove }[url.pathname];
  if (setup) return reply(await setup(writeCtx, body));
  // F161-21: «Common settings», one save per file, refused if the file changed since the page read it.
  // F161-04, F177-06: new-project and projects/clone write nothing; POSTs for their defences, because the values carry paths.
  // F166-07: the squad and panel of a registered project (as `projects agents` and `projects panel`), null for the common value.
  // F172-13: the subagents a registered project lacks, only its id read; new files only (subagents.ts).
  const form = { "/api/projects/settings": saveProjectSettings, "/api/projects/subagents": addProjectSubagents, "/api/settings/config": saveConfig, "/api/settings/new-projects": saveCommon, "/api/new-project": newProject, "/api/projects/clone": cloneProject }[url.pathname];
  if (form) return reply(await form(home, sent));
  // F151-06: «Add project» in two steps, only the path written and then the real path confirmed (S151-02..05).
  if (url.pathname === "/api/projects/check") return reply(checkFolder(home, body.path));
  if (url.pathname === "/api/projects/register") {
    const { status, text, id } = registerFolder(home, body.root);
    return id ? json(res, { id }, status) : send(res, status, text);
  }
  // §2.6: «Add to the registry», after the confirmation in the page that shows the full path.
  if (url.pathname === "/api/projects/add") {
    const { status, text, id } = registerSession(home, body.project, body.session);
    return id ? json(res, { id }, status) : send(res, status, text);
  }
  // F140-05: the answer written next to its question (questions.ts).
  if (url.pathname === "/api/answer") {
    const written = writeAnswer(home, { project: body.project, session: body.session, qid: body.id }, body);
    if (written === "missing") return send(res, 404, T.panel.notPending);
    if (written === "bad") return send(res, 400, T.panel.badAnswer);
    res.writeHead(204, SECURITY_HEADERS);
    res.end();
    return;
  }
  return send(res, 404, T.panel.notFound);
}

/**
 * F176-07 (SEC-176-06): POST /api/update/now. An empty body: no version, path or option comes from the page. Where there
 * is a terminal only a paired page may ask, because the token on disk alone would skip the 24 hours' wait.
 */
function startUpdate({ updater, unpaired }: Routes, req: IncomingMessage, body: unknown): Reply {
  if (!updater.can()) return { status: 409, text: T.panel.noUpdate };
  if (!z.strictObject({}).safeParse(body).success) return { status: 400, text: T.panel.badRequest };
  if (unpaired(req)) return { status: 403, text: T.terminal.notPaired };
  return { status: 202, result: updater.start() };
}

/** The POSTs that look at whether the page is paired: the update, the first push, a repository to download; undefined for any other path. */
function pairedRoute(routes: Routes, url: URL, req: IncomingMessage, sent: { on?: unknown; look?: unknown } | null): Reply | undefined | Promise<Reply | undefined> {
  // F150-09: the switch of the automatic update (autoUpdate in config.json), only a boolean read.
  if (url.pathname === "/api/update/auto") return setAutoUpdate(routes.home, sent?.on);
  if (url.pathname === "/api/update/now") return startUpdate(routes, req, sent);
  // F177-R6: with `look` git asks GitHub with the user's access, so as for the first push; the rest of it reads only this computer.
  if (url.pathname === "/api/projects/clone" && sent?.look === true && routes.unpaired(req)) return { status: 403, text: T.terminal.notPaired };
  return firstPushRoute(routes, url, req, sent);
}

/**
 * F177-07: the first push of a new project, with what it would do first. As for the update (SEC-176-06), where there is a
 * terminal only a paired page: the token on disk alone must not publish files nor ask GitHub. Undefined for any other path.
 */
async function firstPushRoute({ firstPush, unpaired }: Routes, url: URL, req: IncomingMessage, sent: unknown): Promise<Reply | undefined> {
  const step = { "/api/new-project/prepare": prepareFirstPush, "/api/new-project/approve": approveFirstPush }[url.pathname];
  if (!step) return undefined;
  return unpaired(req) ? { status: 403, text: T.terminal.notPaired } : step(firstPush, sent);
}

/** Runs an approved write; if anything was sent, also without an answer, the next «Refresh» reads GitHub again whatever the age of the last reading (F172). */
async function approveWrite(ctx: Routes["writeCtx"], body: { project?: unknown; approval?: unknown; fingerprint?: unknown }) {
  const written = await approve(ctx, body.project, body.approval, body.fingerprint);
  if (written.result) stateWritten(ctx.home, body.project);
  return written;
}

/** F153-05: the panel's terminal, from the options or config.json, with the secret of a restarted panel (outside servePanel). */
const serveTerminal = (options: ServeOptions, configured: boolean, home: string, port: () => number) =>
  panelTerminal(options.terminal ?? configured, { home, port, secret: options.handover?.terminal, ...options.terminalOptions });

/** F150-09: the tests' kind of installation, or this file's (outside servePanel, which is at its complexity limit). */
const panelKind = (options: ServeOptions): InstallKind => options.kind ?? installKind(import.meta.filename);

/**
 * F153-08: under the launcher the panel marks its version as in use, like a launcher, so prune keeps its files (node-pty's
 * spawn-helper among them) while it runs. Gives what removes the mark (outside servePanel, at its complexity limit).
 */
function markPanelInUse(kind: InstallKind, home: string): () => void {
  if (kind !== "launcher") return () => {};
  const paths = launcherPaths(home);
  try {
    markInUse(paths, VERSION);
  } catch {
    // A mark not written (a full disk) does not stop the panel: at worst prune removes its version, if neither the
    // current nor the previous one.
    return () => {};
  }
  return () => unmarkInUse(paths);
}

export async function servePanel(home = homedir(), options: ServeOptions = {}): Promise<ServedPanel | null> {
  const { idleMs = IDLE_MS, checkMs = CHECK_MS, eventsMs = EVENTS_MS, firstPort = PANEL_PORT } = options;
  const dir = dataDir(home);
  // MIRFAK-04: a detached panel can start after its home is gone (a test's folder): not recursive, so it does not create
  // it again. No existsSync(home): with --permission the server may read only ~/.aigentrica.
  try {
    mkdirSync(dir, { mode: 0o700 });
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT") return null;
    if (code !== "EEXIST") throw error;
  }
  if (!safeDir(dir)) return null;
  const handover = options.handover;
  let release = takeLock(panelLockPath(home));
  // F147-05: the old panel closes right after starting this one; its lock goes within a moment.
  for (const end = Date.now() + HANDOVER_WAIT_MS; !release && handover && Date.now() < end; release = takeLock(panelLockPath(home))) await new Promise((resolve) => setTimeout(resolve, 100));
  if (!release) return null;

  // F138-S3: a new token at every start, except after «Restart» (F147-05, AISA-09): the restarted panel keeps the old
  // one, which only this user's processes can pass (stdin of a child) or read (panel.json 0600, the page's cookie).
  const token = handover?.token ?? randomBytes(32).toString("hex");
  const files = pageFiles(join(import.meta.dirname, "page"));
  let port = 0;
  const config = settings(home);
  const recorded = historyActive({ ...config, ...fixedEntries(home) }, home);
  const kind = panelKind(options);
  let latest: string | undefined;
  // F23: the panel's own check for a new version, only with updateCheck on: at its start and, since F147-05, every 6 hours.
  // F150-06: under the launcher it reads update.json instead, and asks the registry nothing.
  const check = () =>
    void (kind === "launcher" ? Promise.resolve(launcherLatest(home)) : fetchLatest(registryUrl())).then((version) => {
      if (version && isNewer(version, VERSION)) latest = version;
    });
  const updates = (options.updateCheck ?? config.updateCheck) ? setInterval(check, UPDATE_MS) : undefined;
  if (updates) check();
  const packageJson = "packageJson" in options ? options.packageJson : kind === "global" ? join(import.meta.dirname, "..", "..", "..", "package.json") : undefined;
  // F176-07: under the launcher «Restart» goes to the newest verified version, as soon as it is installed.
  const installed = () => (kind === "launcher" ? launcherInstalled(home) : packageJson ? installedVersion(packageJson) : undefined);
  const writers = new Map<string, ReturnType<typeof clientWriter>>();
  const ctx: ApiContext = {
    home,
    catalog: options.catalog ?? directory(loadCatalog(lang)),
    // F166-07: a project whose own settings decide the panel is read as it is now; the others as this panel started.
    historyOn: (root) => {
      if (options.historyOn !== undefined || root === undefined) return options.historyOn ?? recorded;
      // Who decides the panel does not depend on the command's options, so Claude Code's file, large, is read only if needed.
      const own = choices(home, {}, root).project !== undefined;
      return own ? choices(home, fixedIn(home, root), root).history === "on" : recorded;
    },
    latest: () => latest,
    update: () => (latest ? updateMessage(VERSION, latest, kind) : undefined),
    installed,
    kind,
    writer: (root) => {
      let writer = writers.get(root);
      if (!writer) writers.set(root, (writer = clientWriter(runAsync(process.platform, root))));
      return writer;
    },
    claude: (root) => runAsync(process.platform, root),
  };
  const writeCtx: WriteContext = { home, resolve: (id) => resolveProject(home, id), ...options.writes };
  const updater = updateNow(home, kind, options.updateOptions);
  let restarting = false;
  /**
   * F147-05: starts the installed version with this port and token, then closes, so the page's cookie opens the new
   * panel. ponytail: a session that looks for the panel in the moment between the two can start one with a new token;
   * the page then says it did not come back and to open it again from Claude Code.
   */
  const restart = (force: boolean) => {
    // F161-21: or this same version again, when the saved entries are not those it started with.
    const to = installed() ?? (outdated(home, config, recorded) ? VERSION : undefined);
    if (!to || restarting) return { status: 409, text: restarting ? T.panel.restarting : T.panel.noRestart };
    if (updater.running()) return { status: 409, text: T.panel.updating };
    // F153-08 (SEC-153-12): open terminals close only after the page's warning; renewPanel never forces, so a command
    // that opens the panel leaves an older one with terminals as it is.
    const open = terminal.count();
    if (open > 0 && !force) return { status: 409, result: { terminals: open } };
    restarting = true;
    (options.respawn ?? respawnPanel)({ port, token, ...terminal.handover() }, kind === "launcher" && to !== VERSION ? serverScript(versionDir(launcherPaths(home), to)) : undefined);
    // ponytail: 200 ms let the answer leave before close() cuts every connection.
    setTimeout(() => void close(), 200).unref();
    return { status: 202, result: { version: to } };
  };
  const pages = panelPages(writeInfo, handover !== undefined, options.times);
  // SEC-153-08: `force` counts only from a paired page (terminal.ts), so the token on disk alone does not close the terminals.
  const routes: Routes = { home, ctx, writeCtx, firstPush: { home, ...options.firstPush }, restart: (req, force) => restart(force === true && terminal.paired(req)), port: () => port, pages, updater, unpaired: (req) => terminal.available() && !terminal.paired(req), terminals: () => terminal.count(), outdated: () => outdated(home, config, recorded) };
  // F153-05: with «terminal» off nothing of the terminal exists and its routes answer 404 like any unknown one.
  const terminal = serveTerminal(options, config.terminal, home, () => port);
  // The defences of panel.ts's header: fixed Host, token exchanged for an HttpOnly cookie, closed routes.
  const server = createServer((req, res) => {
    // F140-S-05: an error in a request (a malformed URL makes new URL throw) must not stop the panel of every session.
    handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 400, T.panel.error);
      else res.end();
    });
  });
  const gate = (): Gate => ({
    port,
    cookieName: `aigentrica_panel_${port}`,
    token,
    useCode: pages.useCode,
    tokenInAddress: true,
    texts: { usedCode: `${T.panel.usedCode} ${T.panel.openFromTool}`, badToken: `${T.panel.badToken} ${T.panel.openFromTool}`, noCookie: T.panel.openFromTool, stale: T.panel.staleSession },
  });
  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = admit(req, res, gate());
    if (!url) return;
    if (url.pathname.startsWith("/api/terminal/")) return terminal.route(req, res, url);
    if (url.pathname.startsWith("/api/devroom/")) return devroomRoute(home, terminal, req, res, url);
    if (req.method === "POST") return writeRoute(routes, url, req, res);
    if (req.method === "GET" && url.pathname === "/api/events") return events(req, res);
    if (req.method === "GET" && (await readRoute(routes, url, res))) return;
    page(req, res, url.pathname);
  }
  function page(req: IncomingMessage, res: ServerResponse, path: string): void {
    const file = req.method === "GET" ? files.get(path) : undefined;
    if (file) {
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": file.type });
      res.end(file.body);
    } else if (req.method === "GET" && path === "/" && !files.has("/")) send(res, 503, T.panel.notBuilt);
    else send(res, 404, T.panel.notFound);
  }
  // The page's events: «change» when signature() moves, read only while a page is open; panel.json says how many.
  let seen = "";
  function events(req: IncomingMessage, res: ServerResponse): void {
    res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "text/event-stream; charset=utf-8", Connection: "keep-alive" });
    pages.connect(req, res);
  }

  let info: PanelInfo;
  try {
    port = await listenFixed(server, handover?.port ?? firstPort);
    info = { version: 1, packageVersion: VERSION, contracts: { session: [...SESSION_VERSIONS], question: [...QUESTION_VERSIONS] }, url: `http://127.0.0.1:${port}/?t=${token}`, port, pid: process.pid, startedAt: new Date().toISOString(), viewers: pages.viewers() };
    writePrivate(dir, "panel.json", `${JSON.stringify(info)}\n`);
  } catch (error) {
    server.close();
    release();
    throw error;
  }
  // F138-P6, F140-09: the files of ended sessions are deleted when the panel starts.
  clearEnded(home);
  const unmark = markPanelInUse(kind, home);

  // F140-S-06: only a missing file or another pid count as «not this panel's»; a read that fails for another reason
  // (too many open files, a file being written) does not close the panel of every session.
  const ownsFile = () => {
    try {
      return (JSON.parse(readFileSync(panelJsonPath(home), "utf8")) as { pid?: unknown }).pid === process.pid;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
  };
  // Written again only when the number of pages changes, and only while the file is this panel's.
  function writeInfo(): void {
    const viewers = pages.viewers();
    if (info.viewers === viewers || closing || !ownsFile()) return;
    info = { ...info, viewers };
    try {
      writePrivate(dir, "panel.json", `${JSON.stringify(info)}\n`);
    } catch {
      // The servers then see an old number: at worst one browser window more or less.
    }
  }
  const tick = setInterval(() => {
    if (pages.count() === 0) return;
    const now = signature(home);
    if (now !== seen) {
      seen = now;
      pages.write("event: change\ndata: {}\n\n");
    }
  }, eventsMs);
  const keepalive = setInterval(() => pages.write(": ping\n\n"), KEEPALIVE_MS);
  let busyAt = Date.now();
  let finish!: () => void;
  const closed = new Promise<void>((resolve) => (finish = resolve));
  let closing: Promise<void> | undefined;
  const close = () =>
    (closing ??= new Promise<void>((resolve) => {
      clearInterval(idle);
      clearInterval(updates);
      clearInterval(tick);
      clearInterval(keepalive);
      updater.stop();
      pages.end();
      // F153-08: the lock goes only after every shell has ended, so no shell outlives the panel that started it.
      const shells = terminal.closeAll();
      server.closeAllConnections();
      server.close(() => void shells.then(() => resolve()));
    }).then(() => {
      // Only this panel's file: a panel started after a crash of this one has already written its own.
      if (ownsFile()) rmSync(panelJsonPath(home), { force: true });
      unmark();
      release();
      finish();
    }));
  const idle = setInterval(() => {
    // panel.json gone or another panel's (folder deleted, a panel started after a stall of this one): the sessions no
    // longer find this panel, which closes instead of holding the port.
    if (!ownsFile()) return void close();
    const now = Date.now();
    // F151-05: a connected page counts as a live session; after the last one, the same idle time. F153-08: so does an
    // open terminal, whose page may have gone for a moment.
    if (pages.count() > 0 || terminal.count() > 0 || updater.running() || liveSessions(home, now).length > 0 || pendingQuestions(home, now).length > 0) busyAt = now;
    else if (now - busyAt >= idleMs) void close();
  }, checkMs);
  return { info, closed, close };
}
