// Local panel: HTTP server in the same process as the MCP server, on by default since F29 (before only with --panel), off with --no-panel.
// Whoever reaches the page answers the agent's questions, so the defences are strict: listening only on 127.0.0.1,
// on a stable port per project since F122 (random if taken); random token per session in the URL opened by the tool,
// exchanged for an HttpOnly and SameSite=Strict cookie; fixed Host against DNS rebinding; fixed Origin and mandatory
// JSON for POSTs; CSP 'self' and no external resources. The routes are a closed list: no URL path becomes a file path.
import { spawn } from "node:child_process";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, relative, sep } from "node:path";
import { aigentricaEntry, stitchScope, type ConfigResult, type clientWriter } from "./client-config.ts";
import { checkProject, formatIssue } from "./check.ts";
import { listDesigns, readRevision } from "./design.ts";
import { readResults } from "./eval.ts";
import { MAX_DAYS, MAX_SESSIONS, shownHistoryPath, type History } from "./history.ts";
import { stablePort } from "./panel-file.ts";
import { readAuditFinding, readDecisions, readFullPlan, readProject } from "./project.ts";
import { askThroughFile, parseAnswer, type QuestionKind } from "./questions.ts";
import { VERSION } from "./prompt.ts";
import type { Scope } from "./setup.ts";
import { lang, T } from "./texts/index.ts";
import type { InstallKind } from "./update.ts";
import { usageReport, type SubagentRun } from "./usage.ts";

export { parseAnswer } from "./questions.ts";

export interface Choice {
  label: string;
  description: string;
}

export interface QuestionInput {
  header: string;
  question: string;
  options: Choice[];
  multiple: boolean;
}

export interface Question extends QuestionInput {
  id: string;
  askedAt: string;
}

export interface Answer {
  choices: string[];
  note: string;
}

/** A question of this session with its answer (F81-01): resolved questions stay, with the same limit as the calls. */
export interface AnsweredQuestion extends Question {
  answer: Answer;
  answeredAt: string;
}

export interface Activity {
  time: string;
  id: string;
  codeName: string;
  role: string;
  department: string;
  /** The department director (agent 01): it is marked in the panel's chain (F34-07). */
  director: boolean;
  task: string;
  /** The backlog task given with the agent tool's task_id (F80-03), e.g. «F80-01»: absent when not given. */
  taskId?: string;
  /** The report of the work done, from the report tool (F34): absent until the model sends it. */
  report?: string;
  /** When the report arrived (F76-06): the panel's activity stream orders reports by it. */
  reportedAt?: string;
}

/**
 * One agent of the whole catalogue for the panel's directory (F77-01): only what the cards show, never the role text.
 * `team` is false for an agent outside the team chosen with --agents, which the server does not load.
 */
export interface CatalogEntry {
  id: string;
  codeName: string;
  role: string;
  department: string;
  director: boolean;
  model: string;
  team: boolean;
}

export interface Panel {
  /** URL with the token: it opens the browser session. */
  url: string;
  /**
   * Shows the question in the page and waits for the answer; with `signal` aborted the question disappears. Since F140-05
   * it is also written to a file for the single panel: the first answer, from either page, counts.
   */
  ask(question: QuestionInput, signal: AbortSignal, options?: AskOptions): Promise<Answer>;
  record(activity: Omit<Activity, "time" | "report" | "reportedAt">): void;
  /** The report of the last call to agent `id`; false if the agent was not loaded in this session. */
  report(id: string, summary: string): boolean;
  hasViewers(): boolean;
  /** F122-05: a page was connected and none is any more (the notice with the command to reopen it). */
  closedAfterViewing(): boolean;
  close(): Promise<void>;
}

/** F140-05: what the question file says besides the question; `expiresAt` is when the caller's timeout ends. */
export interface AskOptions {
  kind?: QuestionKind;
  expiresAt?: Date;
}

/** F140-05: where the session writes its question files; absent in the tests that do not use them. */
export interface QuestionFiles {
  home?: string;
  project: string;
  session: string;
}

const MAX_BODY_BYTES = 16_000;
const MAX_ACTIVITY = 100;

/**
 * The last `max` calls plus the last of every agent that dropped out of them (F30-09): every agent used in the session
 * stays in the list and can be rated. At most `max` entries plus one per catalogue agent.
 */
export function keepActivity<T extends { id: string }>(list: T[], max = MAX_ACTIVITY): T[] {
  const seen = new Set<string>();
  return list.filter((entry, i) => {
    const first = !seen.has(entry.id);
    seen.add(entry.id);
    return i < max || first;
  });
}
const KEEPALIVE_MS = 25_000;
// How often to check whether Claude Code started subagents, only with the page open (F34-06).
const SUBAGENTS_MS = 5_000;

export const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

/** F108-02: the preview of a design revision, the only page that may load something from outside (user's choice). */
export const PREVIEW_HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'unsafe-inline' https://cdn.tailwindcss.com; style-src 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src https://fonts.gstatic.com; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

// F66: the page is the bundle Vite writes into page/ (packages/panel). The routes are the files found there at startup,
// only with a known extension, so no URL path becomes a disk path; the language goes into index.html (F32).
const PAGE_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  // F122-05: the installable panel; behind the cookie like the rest (SEC-122-08).
  ".webmanifest": "application/manifest+json",
};

export function pageFiles(pageDir: string): Map<string, { body: Buffer; type: string }> {
  const routes = new Map<string, { body: Buffer; type: string }>();
  let entries;
  try {
    entries = readdirSync(pageDir, { recursive: true, withFileTypes: true });
  } catch {
    return routes;
  }
  for (const entry of entries) {
    const type = PAGE_TYPES[extname(entry.name)];
    if (!entry.isFile() || !type) continue;
    const path = join(entry.parentPath, entry.name);
    const route = `/${relative(pageDir, path).split(sep).join("/")}`;
    const body = readFileSync(path);
    if (route === "/index.html") routes.set("/", { body: Buffer.from(body.toString("utf8").replace(/<html lang="[a-z]+">/, `<html lang="${lang}">`)), type });
    else routes.set(route, { body, type });
  }
  return routes;
}

export function sameSecret(given: string | undefined, token: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function cookie(req: IncomingMessage, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return undefined;
}

export function send(res: ServerResponse, status: number, body = "", type = "text/plain; charset=utf-8") {
  res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": type });
  res.end(body);
}

/** F122-08: the agents and answered questions of an earlier session, for a new session that has none yet. */
export interface PreviousSession {
  endedAt: string;
  activity: Activity[];
  answered: AnsweredQuestion[];
}

/** The most recent earlier session with at least one call; undefined without history or if reading fails. */
export function lastSession(history: History | undefined): PreviousSession | undefined {
  try {
    const summary = history?.sessions().find((s) => s.calls > 0);
    const session = summary && history?.session(summary.id);
    if (!summary || !session) return undefined;
    const answered = session.questions.flatMap((q) => (q.answer && q.answeredAt ? [{ ...q, answer: q.answer, answeredAt: q.answeredAt }] : []));
    // CR-122-02: the same limits as this session's lists.
    return { endedAt: summary.endedAt, activity: keepActivity(session.activity), answered: answered.reverse().slice(0, MAX_ACTIVITY) };
  } catch {
    return undefined;
  }
}

/**
 * F122-05 (A11Y-122-01): a refusal as a minimal page with language and title, the one a PWA window shows; `code` in the
 * texts becomes <code>. No style and no script: the CSP stays the same. The page's fetch calls (no text/html in Accept)
 * get the text, which the page shows as it is (CR-122-01).
 */
export function refuse(req: IncomingMessage, res: ServerResponse, text: string) {
  if (!req.headers.accept?.includes("text/html")) return send(res, 403, text);
  const escaped = text.replace(/[&<>"]/g, (c) => `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot" }[c]};`);
  const body = escaped.replace(/`([^`]+)`/g, "<code>$1</code>");
  send(
    res,
    403,
    `<!doctype html>\n<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark light"><title>${T.panel.title}</title></head><body><main><h1>AIgentrica</h1><p>${body}</p></main></body></html>\n`,
    "text/html; charset=utf-8",
  );
}

export function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("corpo troppo grande"));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/**
 * Opens the URL in the default browser; if it fails (e.g. remote session) the URL stays in the tool's answer. True once
 * the opener started (F122-04: `panel` prints the URL only otherwise).
 * ponytail: a started opener counts as opened; xdg-open without a desktop fails later, unseen.
 */
export function openBrowser(url: string): Promise<boolean> {
  const [command, args] =
    process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  return new Promise((resolve) => {
    try {
      const child = spawn(command, args, { stdio: "ignore", detached: true });
      child.once("error", () => resolve(false));
      child.once("spawn", () => resolve(true));
      child.unref();
    } catch {
      // No browser: the user opens the URL by hand.
      resolve(false);
    }
  });
}

/**
 * True if a file in plan/ was changed after `since` (ms), for the «plan/ without agents» notice (F39-02). Without
 * plan/ it is false; symbolic links are not followed, as in the rest of the project reading.
 */
export function planTouchedAfter(root: string, since: number): boolean {
  return planChangedAt(root) > since;
}

/**
 * The last change of a file in a folder of the project (ms), 0 without it: the page reads /api/plan again when plan/
 * moves (F80-02), /api/design when design/ moves (F131-06).
 */
export function changedAt(root: string, folder: "plan" | "design"): number {
  try {
    return Math.max(
      0,
      ...readdirSync(join(root, folder), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => lstatSync(join(entry.parentPath, entry.name)).mtimeMs),
    );
  } catch {
    return 0;
  }
}
export const planChangedAt = (root: string): number => changedAt(root, "plan");

/** F118-04: what the panel needs to change Claude Code's configuration; absent in the tests that do not use it. */
export interface PanelClient {
  /** The registry's newer version, once known. */
  latest: () => string | undefined;
  kind: InstallKind;
  /** The `mcpServers` of each scope, read again at every request. */
  servers: () => Record<Scope, Record<string, unknown>>;
  writer: ReturnType<typeof clientWriter>;
}

/**
 * `update` gives the new version notice (F23), if any: the panel shows it in a banner. `subagents` gives the Claude
 * Code subagents started in this session (F34-06), which the page shows apart from the agents loaded by the server.
 */
export async function startPanel(
  root: string,
  update: () => string | undefined = () => undefined,
  subagents: () => Promise<SubagentRun[]> = async () => [],
  catalog: readonly CatalogEntry[] = [],
  history?: History,
  client?: PanelClient,
  files?: QuestionFiles,
): Promise<Panel> {
  const token = randomBytes(32).toString("hex");
  const pages = pageFiles(join(import.meta.dirname, "page"));
  const pending = new Map<string, { question: Question; resolve: (answer: Answer) => void }>();
  const activity: Activity[] = [];
  // F122-08: the last earlier session with calls, read once: until this session loads an agent the page shows its
  // agents and answers, and its last backlog task picks the phase. Earlier sessions do not change while this one runs.
  const previous = lastSession(history);
  // F87-01: the last backlog task of the session picks the phase shown when more than one is in progress.
  const sessionTask = () => activity.find((a) => a.taskId)?.taskId ?? previous?.activity.find((a) => a.taskId)?.taskId;
  const answered: AnsweredQuestion[] = [];
  const startedAt = Date.now();
  const viewers = new Set<ServerResponse>();
  let viewed = false;
  // F82, PRIV-HIST-06: the page always says whether the history is on, where and for how long.
  const historyState = { on: history !== undefined, path: shownHistoryPath, days: MAX_DAYS, sessions: MAX_SESSIONS };

  const changed = () => {
    for (const viewer of viewers) viewer.write("event: change\ndata: {}\n\n");
  };

  const server = createServer((req, res) => {
    // An error in a request must not stop the process, which is also the session's MCP server.
    handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 500, T.panel.error);
      else res.end();
    });
  });

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const port = (server.address() as AddressInfo).port;
    const origin = `http://127.0.0.1:${port}`;
    if (req.headers.host !== `127.0.0.1:${port}`) return send(res, 421, T.panel.badHost);
    const url = new URL(req.url ?? "/", origin);
    const cookieName = `aigentrica_panel_${port}`;

    if (req.method === "GET" && url.pathname === "/" && url.searchParams.has("t")) {
      if (!sameSecret(url.searchParams.get("t") ?? undefined, token)) return refuse(req, res, `${T.panel.badToken} ${T.panel.openFromTool}`);
      // The token leaves the address bar and the history: from here on the cookie counts.
      res.writeHead(303, { ...SECURITY_HEADERS, Location: "/", "Set-Cookie": `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/` });
      res.end();
      return;
    }
    const given = cookie(req, cookieName);
    // F122-05: a cookie of this port but not of this token is an earlier session's (bookmark, installed app).
    if (!sameSecret(given, token)) return refuse(req, res, given === undefined ? T.panel.openFromTool : T.panel.staleSession);

    const page = req.method === "GET" ? pages.get(url.pathname) : undefined;
    if (page) {
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": page.type });
      res.end(page.body);
      return;
    }
    // From the source without the bundle: the page says how to build it instead of a bare 404.
    if (req.method === "GET" && url.pathname === "/" && !pages.has("/")) return send(res, 503, T.panel.notBuilt);
    if (req.method === "GET" && url.pathname === "/api/state") {
      // F42-04: format errors and contradictions from the validator, the same as the check command and tool;
      // since F44-06 in two lists, which the page shows in two boxes.
      const issues = checkProject(root);
      const list = (kind: string) => issues.filter((i) => i.kind === kind).map(formatIssue);
      const project = { ...(await readProject(root, sessionTask())), root, problems: list("error"), contradictions: list("contradiction") };
      const questions = [...pending.values()].map((p) => p.question);
      const runs = await subagents();
      // activity keeps the last calls to agent, never emptied: empty means no agent since the server started.
      const planAt = planChangedAt(root);
      const noAgent = activity.length === 0 && planAt > startedAt;
      // F46-04: the server version, for the page header.
      const carried = activity.length === 0 ? (previous ?? null) : null;
      return send(res, 200, JSON.stringify({ project, questions, answered, activity, subagents: runs, update: update() ?? null, noAgent, version: VERSION, history: historyState, planAt, designAt: changedAt(root, "design"), previous: carried }), "application/json; charset=utf-8");
    }
    // F77-01: the catalogue for the directory, fixed while the server runs.
    if (req.method === "GET" && url.pathname === "/api/catalog") {
      return send(res, 200, JSON.stringify(catalog), "application/json; charset=utf-8");
    }
    // F78-01: the detail of one audit finding, read when the inspector opens it; source and id are only compared with
    // the files and findings the server lists, never used as a path.
    if (req.method === "GET" && url.pathname === "/api/finding") {
      const detail = await readAuditFinding(root, url.searchParams.get("source") ?? "", url.searchParams.get("id") ?? "");
      if (!detail) return send(res, 404, T.panel.notFound);
      return send(res, 200, JSON.stringify(detail), "application/json; charset=utf-8");
    }
    // F80-02: every phase of the plan with its file, read only when a Projects view opens; nothing from the request.
    // F81-02: the decision log, read when the Decisions view opens; only plan/README.md and the open phase's file.
    if (req.method === "GET" && url.pathname === "/api/decisions") {
      return send(res, 200, JSON.stringify(readDecisions(root, sessionTask())), "application/json; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/api/plan") {
      return send(res, 200, JSON.stringify(await readFullPlan(root)), "application/json; charset=utf-8");
    }
    // F80-07: the calls for one backlog task, from the history (all sessions) or, without it, from this session. The id
    // is only compared with the ones recorded.
    if (req.method === "GET" && url.pathname === "/api/task") {
      const id = (url.searchParams.get("id") ?? "").toUpperCase();
      if (!/^F\d{1,4}-\d{1,4}$/.test(id)) return send(res, 404, T.panel.notFound);
      const calls = history ? history.task(id) : activity.filter((a) => a.taskId === id).map((a) => ({ ...a, session: "", questions: [] }));
      return send(res, 200, JSON.stringify(calls), "application/json; charset=utf-8");
    }
    // F82-04: the earlier sessions of this project, from the local history; one of them by id, compared with the listed
    // files and never used as a path (PRIV-HIST-09). Without history: no sessions.
    if (req.method === "GET" && url.pathname === "/api/history") {
      return send(res, 200, JSON.stringify(history?.sessions() ?? []), "application/json; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/api/history/session") {
      const session = history?.session(url.searchParams.get("id") ?? "");
      if (!session) return send(res, 404, T.panel.notFound);
      return send(res, 200, JSON.stringify(session), "application/json; charset=utf-8");
    }
    // F108-04: the design projects of design/, read only; nothing from the request.
    if (req.method === "GET" && url.pathname === "/api/design") {
      return send(res, 200, JSON.stringify(listDesigns(root)), "application/json; charset=utf-8");
    }
    // F118-04: Stitch and the version of Claude Code's configuration; scopes only, never an entry's fields (SEC-CFG-06).
    // F118-07: with the Stitch notice of F108-03, the same text as the design tool's, in the server's language.
    if (req.method === "GET" && url.pathname === "/api/client" && client) {
      const servers = client.servers();
      const latest = client.latest();
      const found = aigentricaEntry(servers);
      const upgrade = latest ? { latest, kind: client.kind, scope: found?.scope ?? null, writable: client.kind === "npx" && found?.pinned === true } : null;
      return send(res, 200, JSON.stringify({ stitch: stitchScope(servers), upgrade, notice: T.design.notice.question }), "application/json; charset=utf-8");
    }
    // F108-02 (F108-UX-01): a revision's HTML for the preview's iframe. Its own headers: a CSP sandbox without
    // allow-same-origin (opaque origin: it cannot read the panel or its API), scripts and styles only from Tailwind's
    // CDN and Google Fonts, images only inline, nothing else; framed only by the panel. The ids are only compared with
    // design.json (design.ts), never used as a path.
    if (req.method === "GET" && url.pathname === "/design/preview") {
      const q = url.searchParams;
      const html = readRevision(root, q.get("project") ?? "", q.get("screen") ?? "", Number(q.get("n")));
      if (html === null) return send(res, 404, T.panel.notFound);
      res.writeHead(200, { ...PREVIEW_HEADERS, "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }
    // Token usage from the project's Claude Code files (F24): read only when the page opens the view.
    if (req.method === "GET" && url.pathname === "/api/usage") {
      return send(res, 200, JSON.stringify(await usageReport(root)), "application/json; charset=utf-8");
    }
    // F60-07: the saved results of the eval tool, from ~/.aigentrica/eval/ (only this user's computer).
    if (req.method === "GET" && url.pathname === "/api/eval") {
      return send(res, 200, JSON.stringify(readResults()), "application/json; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/api/events") {
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "text/event-stream; charset=utf-8", Connection: "keep-alive" });
      res.write("retry: 3000\n\n");
      viewers.add(res);
      viewed = true;
      req.on("close", () => viewers.delete(res));
      return;
    }
    // F118-04: the writes, after the confirmation in the page; same defences as the other POSTs (SEC-CFG-01). The version
    // is the registry's, never the request's; the key is the only field and is never sent back (SEC-CFG-02, SEC-CFG-06).
    if (req.method === "POST" && (url.pathname === "/api/client/upgrade" || url.pathname === "/api/client/stitch") && client) {
      if (req.headers.origin !== origin) return send(res, 403, T.panel.badOrigin);
      if (!req.headers["content-type"]?.startsWith("application/json")) return send(res, 415, T.panel.needJson);
      let body: { key?: unknown };
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        return send(res, 400, T.panel.badRequest);
      }
      let result: ConfigResult;
      if (url.pathname === "/api/client/stitch") result = await client.writer.stitch(client.servers(), body?.key);
      else {
        const latest = client.latest();
        result = latest && client.kind === "npx" ? await client.writer.upgrade(client.servers(), latest) : { ok: false, reason: "no-update" };
      }
      const status = result.ok ? 200 : result.reason === "bad-key" ? 400 : result.reason === "busy" || result.reason === "exists" ? 409 : 422;
      return send(res, status, JSON.stringify(result), "application/json; charset=utf-8");
    }
    if (req.method === "POST" && url.pathname === "/api/answer") {
      if (req.headers.origin !== origin) return send(res, 403, T.panel.badOrigin);
      if (!req.headers["content-type"]?.startsWith("application/json")) return send(res, 415, T.panel.needJson);
      let body: { id?: unknown };
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        return send(res, 400, T.panel.badRequest);
      }
      const entry = typeof body?.id === "string" ? pending.get(body.id) : undefined;
      if (!entry) return send(res, 404, T.panel.notPending);
      const answer = parseAnswer(entry.question, body);
      if (!answer) return send(res, 400, T.panel.badAnswer);
      entry.resolve(answer);
      res.writeHead(204, SECURITY_HEADERS);
      res.end();
      return;
    }
    return send(res, 404, T.panel.notFound);
  }

  // F122-03: the project's stable port, else a random one as before (SEC-122-09). Host, cookie and token follow the
  // port actually taken.
  const listen = (port: number) =>
    new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
  try {
    await listen(stablePort(root));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "EADDRINUSE" && code !== "EACCES") throw error;
    await listen(0);
  }
  const port = (server.address() as AddressInfo).port;
  const keepalive = setInterval(() => viewers.forEach((viewer) => viewer.write(": ping\n\n")), KEEPALIVE_MS);
  keepalive.unref();
  // Claude Code does not tell the server when it starts a subagent: with the page open the files are read again and,
  // if they changed, the page updates.
  let seen = "";
  const watch = setInterval(() => {
    if (viewers.size === 0) return;
    void subagents()
      .then((runs) => {
        const now = JSON.stringify(runs);
        if (now !== seen) {
          seen = now;
          changed();
        }
      })
      .catch(() => {});
  }, SUBAGENTS_MS);
  watch.unref();
  server.unref();

  return {
    url: `http://127.0.0.1:${port}/?t=${token}`,
    ask(input, signal, { kind = "ask_user", expiresAt = new Date(Date.now() + 60 * 60_000) } = {}) {
      return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason);
        const id = randomUUID();
        // Ends the wait on the file once the question is settled here, by an answer in this page or by `signal`.
        const settled = new AbortController();
        const done = () => {
          pending.delete(id);
          signal.removeEventListener("abort", abort);
          settled.abort();
          changed();
        };
        const abort = () => {
          done();
          reject(signal.reason);
        };
        signal.addEventListener("abort", abort);
        const question = { ...input, id, askedAt: new Date().toISOString() };
        history?.append({ type: "question", qid: id, header: input.header, question: input.question, options: input.options.map(({ label, description }) => ({ label, description })), multiple: input.multiple });
        const answerWith = (answer: Answer) => {
          if (!pending.has(id)) return;
          history?.append({ type: "answer", qid: id, choices: answer.choices, note: answer.note });
          answered.unshift({ ...question, answer, answeredAt: new Date().toISOString() });
          answered.splice(MAX_ACTIVITY);
          done();
          resolve(answer);
        };
        pending.set(id, { question, resolve: answerWith });
        changed();
        // ponytail: if the file cannot be written (folder not safe, disk) the question stays only in this page, as before F140-05.
        if (files) askThroughFile({ ...files, kind, expiresAt }, question, AbortSignal.any([signal, settled.signal])).then(answerWith, () => {});
      });
    },
    record(entry) {
      activity.unshift({ ...entry, time: new Date().toISOString() });
      const { id, codeName, role, department, director, task, taskId } = entry;
      history?.append({ type: "call", agent: { id, codeName, role, department, director }, task, ...(taskId ? { taskId } : {}) });
      activity.splice(0, activity.length, ...keepActivity(activity));
      changed();
    },
    report(id, summary) {
      const entry = activity.find((a) => a.id === id);
      if (!entry) return false;
      entry.report = summary;
      entry.reportedAt = new Date().toISOString();
      history?.append({ type: "report", id, report: summary });
      changed();
      return true;
    },
    hasViewers: () => viewers.size > 0,
    closedAfterViewing: () => viewed && viewers.size === 0,
    close() {
      clearInterval(keepalive);
      clearInterval(watch);
      for (const viewer of viewers) viewer.end();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
