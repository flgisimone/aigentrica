// The single panel's process (F140-04): one HTTP server for every session and project, started detached by the first MCP
// server with `aigentrica-mcp panel --serve` and closed after 15 minutes with no live session. The panel decides alone
// whether it runs: it takes panel.lock exclusively, so two servers starting it together leave only one (§2.5). Its address
// is in ~/.aigentrica/panel.json (0600) with a token new at every start (F138-S3) and the port actually taken (F138-S7).
// Since F140-05 the MCP servers start it (ensurePanel) and it shows the questions written in files (questions.ts); the
// servers keep their own panel for the rest of the page until F140-06 (user's choice, 2026-12-19). Contract:
// aigentrica-site docs/f140-pannello-per-progetto.md §2.4 and §2.5.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { pidAlive, portAnswers, safeDir, takeLock, writePrivate } from "./local-files.ts";
import { cookie, pageFiles, readBody, refuse, SECURITY_HEADERS, sameSecret, send } from "./panel.ts";
import { STABLE_PORTS } from "./panel-file.ts";
import { dataDir } from "./projects.ts";
import { VERSION } from "./prompt.ts";
import { pendingQuestions, QUESTION_VERSIONS, writeAnswer } from "./questions.ts";
import { liveSessions, SESSION_VERSIONS } from "./sessions.ts";
import { T } from "./texts/index.ts";

/** The last 10 ports of STABLE_PORTS: the fixed one and the 9 tried if it is taken. */
export const PANEL_PORT = STABLE_PORTS.first + STABLE_PORTS.count - 10;
export const PANEL_PORTS = 10;
export const IDLE_MS = 15 * 60_000;
export const CHECK_MS = 60_000;
export const START_WAIT_MS = 5_000;
const MAX_PANEL_FILE_BYTES = 10_000;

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
});
export type PanelInfo = z.infer<typeof PanelSchema>;

/** panel.json if it passes every check and its panel answers (pid alive, port open), else null (A10:2025: fail closed). */
export async function readLivePanel(home = homedir()): Promise<PanelInfo | null> {
  const path = panelJsonPath(home);
  let info: PanelInfo;
  try {
    if (!safeDir(dataDir(home))) return null;
    const stat = lstatSync(path);
    if (!stat.isFile() || (process.platform !== "win32" && stat.uid !== process.getuid?.()) || stat.size > MAX_PANEL_FILE_BYTES) return null;
    const parsed = PanelSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
    if (!parsed.success || PANEL_URL.exec(parsed.data.url)?.[1] !== String(parsed.data.port)) return null;
    info = parsed.data;
  } catch {
    return null;
  }
  return pidAlive(info.pid) && (await portAnswers(info.port)) ? info : null;
}

/** Starts `aigentrica-mcp panel --serve` detached from this process, with the same Node and flags. */
export function spawnPanel(script: string): void {
  const child = spawn(process.execPath, [...process.execArgv, script, "panel", "--serve"], { detached: true, stdio: "ignore" });
  // A failed start must not stop the session's server: ensurePanel then finds no panel.json and gives null.
  child.on("error", () => {});
  child.unref();
}

/** The live panel, starting it if there is none and waiting up to 5 seconds for its panel.json; null if it does not come. */
export async function ensurePanel(script: string, home = homedir(), start = spawnPanel, wait = START_WAIT_MS): Promise<PanelInfo | null> {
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

export interface ServedPanel {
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
export async function servePanel(home = homedir(), { idleMs = IDLE_MS, checkMs = CHECK_MS, firstPort = PANEL_PORT } = {}): Promise<ServedPanel | null> {
  const dir = dataDir(home);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!safeDir(dir)) return null;
  const release = takeLock(panelLockPath(home));
  if (!release) return null;

  const token = randomBytes(32).toString("hex");
  const pages = pageFiles(join(import.meta.dirname, "page"));
  let port = 0;
  // Same defences as the session panel (panel.ts): fixed Host, token exchanged for an HttpOnly cookie, closed routes.
  // ponytail: the page and the questions for now; the state of the projects comes with F140-06.
  const server = createServer((req, res) => {
    // F140-S-05: an error in a request (a malformed URL makes new URL throw) must not stop the panel of every session.
    handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 400, T.panel.error);
      else res.end();
    });
  });
  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.headers.host !== `127.0.0.1:${port}`) return send(res, 421, T.panel.badHost);
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    const cookieName = `aigentrica_panel_${port}`;
    if (req.method === "GET" && url.pathname === "/" && url.searchParams.has("t")) {
      if (!sameSecret(url.searchParams.get("t") ?? undefined, token)) return refuse(req, res, `${T.panel.badToken} ${T.panel.openFromTool}`);
      res.writeHead(303, { ...SECURITY_HEADERS, Location: "/", "Set-Cookie": `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/` });
      res.end();
      return;
    }
    const given = cookie(req, cookieName);
    if (!sameSecret(given, token)) return refuse(req, res, given === undefined ? T.panel.openFromTool : T.panel.staleSession);
    // F140-05: the questions of every live session, and the answer written next to its question (questions.ts).
    if (req.method === "GET" && url.pathname === "/api/questions") return send(res, 200, JSON.stringify(pendingQuestions(home)), "application/json; charset=utf-8");
    if (req.method === "POST" && url.pathname === "/api/answer") {
      if (req.headers.origin !== `http://127.0.0.1:${port}`) return send(res, 403, T.panel.badOrigin);
      if (!req.headers["content-type"]?.startsWith("application/json")) return send(res, 415, T.panel.needJson);
      let body: { project?: unknown; session?: unknown; id?: unknown };
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        return send(res, 400, T.panel.badRequest);
      }
      const written = writeAnswer(home, { project: body?.project, session: body?.session, qid: body?.id }, body);
      if (written === "missing") return send(res, 404, T.panel.notPending);
      if (written === "bad") return send(res, 400, T.panel.badAnswer);
      res.writeHead(204, SECURITY_HEADERS);
      res.end();
      return;
    }
    const page = req.method === "GET" ? pages.get(url.pathname) : undefined;
    if (!page) return send(res, 404, T.panel.notFound);
    res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": page.type });
    res.end(page.body);
  }

  let info: PanelInfo;
  try {
    port = await listenFixed(server, firstPort);
    info = { version: 1, packageVersion: VERSION, contracts: { session: [...SESSION_VERSIONS], question: [...QUESTION_VERSIONS] }, url: `http://127.0.0.1:${port}/?t=${token}`, port, pid: process.pid, startedAt: new Date().toISOString() };
    writePrivate(dir, "panel.json", `${JSON.stringify(info)}\n`);
  } catch (error) {
    server.close();
    release();
    throw error;
  }
  // F138-P6: the files of sessions that ended, their questions and the answers without a question are deleted when the panel starts.
  liveSessions(home, Date.now(), true);
  pendingQuestions(home, Date.now(), true);

  // F140-S-06: only a missing file or another pid count as «not this panel's»; a read that fails for another reason
  // (too many open files, a file being written) does not close the panel of every session.
  const ownsFile = () => {
    try {
      return (JSON.parse(readFileSync(panelJsonPath(home), "utf8")) as { pid?: unknown }).pid === process.pid;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
  };
  let busyAt = Date.now();
  let finish!: () => void;
  const closed = new Promise<void>((resolve) => (finish = resolve));
  let closing: Promise<void> | undefined;
  const close = () =>
    (closing ??= new Promise<void>((resolve) => {
      clearInterval(idle);
      server.closeAllConnections();
      server.close(() => resolve());
    }).then(() => {
      // Only this panel's file: a panel started after a crash of this one has already written its own.
      if (ownsFile()) rmSync(panelJsonPath(home), { force: true });
      release();
      finish();
    }));
  const idle = setInterval(() => {
    // panel.json gone or another panel's (folder deleted, a panel started after a stall of this one): the sessions no
    // longer find this panel, which closes instead of holding the port.
    if (!ownsFile()) return void close();
    const now = Date.now();
    if (liveSessions(home, now).length > 0 || pendingQuestions(home, now).length > 0) busyAt = now;
    else if (now - busyAt >= idleMs) void close();
  }, checkMs);
  return { info, closed, close };
}
