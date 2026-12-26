// The panel's shared pieces: the types of questions and agent calls, the HTTP helpers and defences of the single panel
// (panel-process.ts), and since F140-06 the session's side of the panel (sessionPanel): the MCP server no longer serves a
// page of its own; it writes its questions in files (questions.ts) and its calls in the history, which the single panel
// reads. The single panel's defences: listening only on 127.0.0.1; random token in the URL exchanged for an HttpOnly and
// SameSite=Strict cookie; fixed Host against DNS rebinding; fixed Origin and mandatory JSON for POSTs; CSP 'self' and no
// external resources. The routes are a closed list: no URL path becomes a file path.
import { spawn } from "node:child_process";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, relative, sep } from "node:path";
import type { History } from "./history.ts";
import { askToOpen, openingAddress } from "./panel-open.ts";
import { panelViewers, type PanelInfo } from "./panel-process.ts";
import { askThroughFile, type QuestionKind } from "./questions.ts";
import { lang, T } from "./texts/index.ts";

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

/** A question with its answer (F81-01): the page's decisions show the answered ones, from the history since F140-06. */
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
  /** Absent with «inherit» (F144). */
  effort?: string;
  team: boolean;
}

/**
 * F158: what became of an opening: the browser started, or the address to show because it did not; a page is already open
 * and nothing was asked of it («page») or it shows the notice («shown»); another session is opening the panel; null if
 * the panel does not start.
 */
export type Opened = "opened" | { address: string } | "page" | "shown" | "opening" | null;

/** F165: the agents of this session, with the panel or without: calls and reports go to the history, if it is on. */
export interface Session {
  record(activity: Omit<Activity, "time" | "report" | "reportedAt">): void;
  /** The report of the last call to agent `id`; «unknown» if the agent was not loaded in this session. */
  report(id: string, summary: string): "saved" | "unsaved" | "unknown";
}

/** F140-06: the session's side of the page: its questions go to files, and to the same history. */
export interface Panel {
  /**
   * F151-11, F158: asks the single panel to open on this project, starting it if it is not running; the panel decides
   * whether the browser opens. `auto` for the openings nobody asked for, which show no notice in an open page.
   */
  open(auto?: boolean): Promise<Opened>;
  /** Writes the question for the single panel and waits for its answer; with `signal` aborted the question goes. */
  ask(question: QuestionInput, signal: AbortSignal, options?: AskOptions): Promise<Answer>;
  /** A page of the single panel is open (panel.json `viewers`). */
  hasViewers(): boolean;
  /** F122-05: a page was open and none is any more (the notice with the command to reopen it). */
  closedAfterViewing(): boolean;
}

/** F140-05: what the question file says besides the question; `expiresAt` is when the caller's timeout ends. */
export interface AskOptions {
  kind?: QuestionKind;
  expiresAt?: Date;
}

/** F140-05: where the session writes its question files. */
export interface QuestionFiles {
  home?: string;
  project: string;
  session: string;
}

const MAX_BODY_BYTES = 16_000;
// F154-04 (SEC-154-02): the project's app in the Dev Room is the only frame of another origin. ponytail: any port of
// localhost, because it changes with the project without loading the page again; app-frame.ts decides which (SEC-154-01).
export const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'self'; frame-src 'self' http://localhost:* https://localhost:*; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

/** F108-02: the preview of a design revision, the only page that may load something from outside (user's choice). */
/**
 * F155-08 (#70): in «Interact» the prototype takes the pointer and the keys, and Ctrl/⌘ + wheel or + − 0 would zoom the
 * page. This script, first in the preview, stops them and sends them to the panel, which accepts them only from its own
 * frames (canvas.tsx). The parent's origin cannot be named from the sandbox's opaque origin, hence «*»: the messages
 * carry only a number or a key. The CSP of PREVIEW_HEADERS already allows inline scripts, the prototype's own.
 */
export const PREVIEW_FORWARD =
  "<script>(()=>{const send=(m)=>parent.postMessage(Object.assign({aigentrica:1},m),\"*\");" +
  "addEventListener(\"wheel\",(e)=>{if(e.ctrlKey||e.metaKey){e.preventDefault();send({zoom:e.deltaY})}},{passive:false,capture:true});" +
  "addEventListener(\"keydown\",(e)=>{if((e.ctrlKey||e.metaKey)&&!e.altKey&&[\"+\",\"=\",\"-\",\"_\",\"0\"].includes(e.key)){e.preventDefault();send({key:e.key})}},true);" +
  "addEventListener(\"gesturestart\",(e)=>e.preventDefault());addEventListener(\"gesturechange\",(e)=>e.preventDefault())})()</script>";

/** The revision with PREVIEW_FORWARD first in its <head> (or after <html>, or after the doctype), never before the doctype: that would be quirks mode. */
export function withForward(html: string): string {
  const at = /<head(\s[^>]*)?>/i.exec(html) ?? /<html(\s[^>]*)?>/i.exec(html) ?? /^\s*<!doctype[^>]*>/i.exec(html);
  const end = at ? at.index + at[0].length : 0;
  return html.slice(0, end) + PREVIEW_FORWARD + html.slice(end);
}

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

/** `index` is the page served at «/»; the folder's other one is left out (F161-15: the panel and the installer's page). */
export function pageFiles(pageDir: string, index = "index.html"): Map<string, { body: Buffer; type: string }> {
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
    if (type === PAGE_TYPES[".html"] && route !== `/${index}`) continue;
    if (route === `/${index}`) routes.set("/", { body: Buffer.from(body.toString("utf8").replace(/<html lang="[a-z]+">/, `<html lang="${lang}">`)), type });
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

export type Headers = Record<keyof typeof SECURITY_HEADERS, string>;

export function send(res: ServerResponse, status: number, body = "", type = "text/plain; charset=utf-8", headers: Headers = SECURITY_HEADERS) {
  res.writeHead(status, { ...headers, "Content-Type": type });
  res.end(body);
}

/**
 * F122-05 (A11Y-122-01): a refusal as a minimal page with language and title, the one a PWA window shows; `code` in the
 * texts becomes <code>. No style and no script: the CSP stays the same. The page's fetch calls (no text/html in Accept)
 * get the text, which the page shows as it is (CR-122-01).
 */
export function refuse(req: IncomingMessage, res: ServerResponse, text: string, headers: Headers = SECURITY_HEADERS, title = T.panel.title) {
  if (!req.headers.accept?.includes("text/html")) return send(res, 403, text, undefined, headers);
  const escaped = text.replace(/[&<>"]/g, (c) => `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot" }[c]};`);
  const body = escaped.replace(/`([^`]+)`/g, "<code>$1</code>");
  send(
    res,
    403,
    `<!doctype html>\n<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark light"><title>${title}</title></head><body><main><h1>AIgentrica</h1><p>${body}</p></main></body></html>\n`,
    "text/html; charset=utf-8",
    headers,
  );
}

/** What `admit` needs to know of the page it guards: the panel's or, since F161-15, the installer's. */
export interface Gate {
  port: number;
  cookieName: string;
  token: string;
  /** True once for an opening code given and not expired. */
  useCode(given: string | null): boolean;
  /** The token itself in the address (`?t=`), only for the panel: the sessions of older versions open panel.json's url. */
  tokenInAddress?: boolean;
  headers?: Headers;
  title?: string;
  texts: { usedCode: string; badToken: string; noCookie: string; stale: string };
}

/**
 * The defences of this file's header, in one place before every route: Host, the code or the token exchanged for the
 * cookie, the cookie and, for the writes, Origin and JSON (SEC-161-29: one function, not a copy, for both pages). The
 * address of a request that passed them, undefined if answered here.
 */
export function admit(req: IncomingMessage, res: ServerResponse, gate: Gate): URL | undefined {
  const { port, cookieName, token, texts, headers = SECURITY_HEADERS, title } = gate;
  const origin = `http://127.0.0.1:${port}`;
  const no = (status: number, text: string) => void send(res, status, text, undefined, headers);
  const refused = (text: string) => void refuse(req, res, text, headers, title);
  const enter = () => {
    res.writeHead(303, { ...headers, Location: "/", "Set-Cookie": `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/` });
    return void res.end();
  };
  if (req.headers.host !== `127.0.0.1:${port}`) return no(421, T.panel.badHost);
  const url = new URL(req.url ?? "/", origin);
  if (req.method === "GET" && url.pathname === "/") {
    // F151-11: the one-time code of the openings.
    if (url.searchParams.has("c")) return gate.useCode(url.searchParams.get("c")) ? enter() : refused(texts.usedCode);
    if (gate.tokenInAddress && url.searchParams.has("t")) return sameSecret(url.searchParams.get("t") ?? undefined, token) ? enter() : refused(texts.badToken);
  }
  const given = cookie(req, cookieName);
  if (!sameSecret(given, token)) return refused(given === undefined ? texts.noCookie : texts.stale);
  // The writes: fixed Origin and JSON (SEC-CFG-01).
  if (req.method === "POST") {
    if (req.headers.origin !== origin) return no(403, T.panel.badOrigin);
    if (!req.headers["content-type"]?.startsWith("application/json")) return no(415, T.panel.needJson);
  }
  return url;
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
 * F151-11 (S151-01): opens the panel on a project with a one-time code: true once the browser started, else the address
 * with the code, still unused, to show; null if the panel gives no code.
 */
export async function openOn(info: PanelInfo, project: string, open: (url: string) => Promise<boolean> = openBrowser): Promise<true | string | null> {
  const address = await openingAddress(info, project);
  if (!address) return null;
  return (await open(address)) || address;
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
/** F165: what the session records. Without `history` nothing is written, but report still accepts only loaded agents. */
export function agentSession(history: History | undefined): Session {
  const loaded = new Set<string>();
  return {
    record({ id, codeName, role, department, director, task, taskId }) {
      loaded.add(id);
      history?.append({ type: "call", agent: { id, codeName, role, department, director }, task, ...(taskId ? { taskId } : {}) });
    },
    report(id, summary) {
      if (!loaded.has(id)) return "unknown";
      history?.append({ type: "report", id, report: summary });
      return history ? "saved" : "unsaved";
    },
  };
}

/**
 * F140-06: the session's side of the panel. `history` is undefined with the history off: then the single panel shows the
 * session and its questions only (the user's choice, 2026-12-19). `panel` gives the live panel, starting it if needed.
 */
export function sessionPanel(
  files: QuestionFiles,
  history: History | undefined,
  panel: () => Promise<PanelInfo | null>,
  viewers: () => number = () => panelViewers(files.home),
  browser: (url: string) => Promise<boolean> = openBrowser,
): Panel {
  let viewed = false;
  return {
    async open(auto = false) {
      const info = await panel();
      if (!info) return null;
      let reply = await askToOpen(info, files.project, auto);
      // F158 §7: a panel older than this session does not know the request: the session decides, as before F158.
      if (reply === undefined) {
        if (auto && viewers() > 0) return "page";
        const address = await openingAddress(info, files.project);
        reply = address ? { address } : null;
      }
      if (reply === null || typeof reply === "string") return reply;
      return (await browser(reply.address)) ? "opened" : reply;
    },
    ask(input, signal, { kind = "ask_user", expiresAt = new Date(Date.now() + 60 * 60_000) } = {}) {
      const question = { ...input, id: randomUUID(), askedAt: new Date().toISOString() };
      const { id, header, question: text, options, multiple } = question;
      history?.append({ type: "question", qid: id, header, question: text, options: options.map(({ label, description }) => ({ label, description })), multiple });
      return askThroughFile({ ...files, kind, expiresAt }, question, signal).then((answer) => {
        history?.append({ type: "answer", qid: id, choices: answer.choices, note: answer.note });
        return answer;
      });
    },
    hasViewers: () => viewers() > 0,
    closedAfterViewing() {
      const open = viewers() > 0;
      viewed ||= open;
      return viewed && !open;
    },
  };
}
