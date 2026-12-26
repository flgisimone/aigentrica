// `aigentrica-mcp installer` (F161-15): the page of the two files people download to install without a terminal. The file
// starts this process from the package it has just checked, and talks to it through ~/.aigentrica/installer
// (installer/README.md). Its defences are the panel's (`admit` in panel.ts): 127.0.0.1 only, a one-time code exchanged for
// a cookie, Host, Origin and JSON (SEC-161-29). The page asks for three things from a closed list, install, open and close;
// what to run is decided here (installer-steps.ts). The panel does not import this file and still runs no command (R-161-20).
import { fork } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { check, install, openPanel, realSteps, STEPS, type Checked, type Job, type Step } from "./installer-steps.ts";
import { admit, openBrowser, pageFiles, readBody, refuse, SECURITY_HEADERS, send, type Gate, type Headers } from "./panel.ts";
import { openingCodes } from "./panel-pages.ts";
import { isLang, lang, T, type Lang } from "./texts/index.ts";

/** Without an open page the process ends after this time; an open one never expires (A11Y-161-31). */
const IDLE_MS = 10 * 60_000;
const WATCH_MS = 300;
const KEEPALIVE_MS = 25_000;
/** The panel's headers, without frames: this page shows none. */
export const INSTALLER_HEADERS: Headers = { ...SECURITY_HEADERS, "Content-Security-Policy": "default-src 'self'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" };

/** What the page shows, sent at every change. */
export interface InstallerView {
  /** «already»: everything was in place at the start. «failed»: one of the first two steps, unless an older version stays in use; the others do not stop. */
  phase: "checking" | "ready" | "running" | "failed" | "done" | "already";
  system: "mac" | "windows" | "other";
  lang: Lang;
  node: Checked["node"] & { updated: boolean };
  claude: Checked["claude"];
  panel: Checked["panel"];
  path: boolean;
  command: string;
  steps: Step[];
  /** The line for the user's shell, when its file was not touched (SEC-161-27). */
  line: string | null;
}

export type Work = { do: "check" } | ({ do: "install" } & Job) | { do: "open"; lang: Lang };
/** `entry` stays in this process and in its child: the page never gets the registered command. */
export type Said = { step: Step } | { checked: Checked; entry: unknown } | { ended: string | null } | { opened: string | null };

const InstallSchema = z.strictObject({ lang: z.enum(["it", "en"]), panel: z.boolean(), addToPath: z.boolean() });
const EmptySchema = z.strictObject({});

export interface InstallerOptions {
  home?: string;
  nodeUpdated?: boolean;
  /** Does a piece of work elsewhere, telling what happens; resolves when it is over, whatever the outcome. */
  work?: (work: Work, said: (said: Said) => void) => Promise<void>;
  browser?: (url: string) => Promise<boolean>;
  idleMs?: number;
  watchMs?: number;
}

/** The work in a child of this process: it waits for other programs, and the page must go on being served. */
function inChild(work: Work, said: (said: Said) => void): Promise<void> {
  return new Promise((resolve) => {
    // The same options as spawn, which @types/node leaves out here: on Windows no console window appears.
    const options = { stdio: ["ignore", "ignore", "ignore", "ipc"], windowsHide: true } as Parameters<typeof fork>[2];
    const child = fork(process.argv[1]!, ["installer", "--lang", "lang" in work ? work.lang : lang, "--work"], options);
    child.on("message", (message) => said(message as Said));
    child.once("error", () => resolve());
    child.once("exit", () => resolve());
    child.send(work, () => {});
  });
}

/** The child's side: one piece of work, then it ends. The installation goes on even if the page's process is gone. */
async function runWork(home: string): Promise<number> {
  const work = await new Promise<Work>((resolve) => process.once("message", (message) => resolve(message as Work)));
  const say = (said: Said) => new Promise<void>((resolve) => (process.connected ? process.send!(said, undefined, undefined, () => resolve()) : resolve()));
  const steps = realSteps(home);
  if (work.do === "check") await say({ checked: check(steps), entry: steps.entry() });
  else if (work.do === "open") await say({ opened: openPanel(steps, work.lang) ?? null });
  else await say({ ended: (await install(steps, work, (step) => void say({ step }))) ?? null });
  return 0;
}

const EMPTY: Checked = { node: { version: process.versions.node, own: false }, claude: null, lang: null, panel: null, path: false, command: "aigentrica-mcp", steps: STEPS.map((id) => ({ id, state: "waiting" })) };

export async function serveInstaller(options: InstallerOptions = {}): Promise<{ port: number; closed: Promise<void>; close(): void }> {
  const { home = homedir(), work = inChild, browser = openBrowser, idleMs = IDLE_MS, watchMs = WATCH_MS } = options;
  const root = join(home, ".aigentrica");
  const dir = join(root, "installer");
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  } catch {
    // The first step says that the folder cannot be written.
  }
  const token = randomBytes(32).toString("hex");
  const codes = openingCodes();
  const files = pageFiles(join(import.meta.dirname, "page"), "installer.html");
  const system = process.platform === "darwin" ? "mac" : process.platform === "win32" ? "windows" : "other";
  const pages = new Set<ServerResponse>();
  let port = 0;
  let view: InstallerView = { ...EMPTY, node: { ...EMPTY.node, updated: options.nodeUpdated === true }, phase: "checking", system, lang, line: null };
  let entry: unknown;
  let busy = false;

  const event = () => `event: state\ndata: ${JSON.stringify(view)}\n\n`;
  const show = (change: Partial<InstallerView>) => {
    view = { ...view, ...change };
    for (const page of pages) page.write(event());
  };

  let checking: Promise<void> | undefined;
  /** What is there now; two requests together wait for the same check. */
  const look = () =>
    (checking ??= work({ do: "check" }, (said) => {
      // An installation started meanwhile: what this check saw is already old (F161-QA-08).
      if (busy || !("checked" in said)) return;
      const { lang: known, node, ...checked } = said.checked;
      entry ??= said.entry;
      const failed = checked.steps.some((step) => step.state === "failed");
      const there = checked.steps.every((step) => step.state === "there" || step.state === "skipped");
      show({ ...checked, node: { ...node, updated: view.node.updated }, lang: known ?? view.lang, phase: failed ? "failed" : there ? "already" : "ready" });
    }).finally(() => {
      checking = undefined;
      // A check that said nothing: the page still offers to install, and the steps say what is wrong.
      if (view.phase === "checking") show({ phase: "ready" });
    }));

  async function run(asked: Omit<Job, "entry">): Promise<void> {
    busy = true;
    // The page chooses only at the first installation, and «Try again» keeps that choice.
    const job = { ...asked, panel: view.panel ?? asked.panel };
    const before = new Map(view.steps.map((step) => [step.id, step.state]));
    const steps = view.steps.map(({ id, state }): Step => ({ id, state: id === "icon" && !job.panel ? "skipped" : state === "done" || state === "there" ? state : "waiting" }));
    // An unticked box stays so for «Try again», also after the page is loaded again.
    show({ phase: "running", lang: job.lang, steps, line: null, panel: job.panel, path: view.path && job.addToPath });
    let line: string | null | undefined;
    await work({ do: "install", ...job, entry }, (said) => {
      if ("ended" in said) line = said.ended;
      if (!("step" in said)) return;
      // A step this page has already done stays «Done» when «Try again» finds it in place.
      const step: Step = said.step.state === "there" && before.get(said.step.id) === "done" ? { ...said.step, state: "done" } : said.step;
      show({ steps: view.steps.map((old) => (old.id === step.id ? step : old)) });
    });
    busy = false;
    // Without its last word the child died: the step it was at has failed.
    const ended = view.steps.map((step): Step => (step.state === "running" || (line === undefined && step.id === "package" && step.state === "waiting") ? { id: step.id, state: "failed", error: "other" } : step));
    const stopped = ended.some((step) => (step.id === "package" || step.id === "claude") && step.state !== "done" && step.state !== "there" && !step.kept);
    show({ steps: ended, line: line ?? null, phase: stopped ? "failed" : "done" });
  }

  const json = (res: ServerResponse, status: number, value: unknown) => send(res, status, JSON.stringify(value), "application/json; charset=utf-8", INSTALLER_HEADERS);
  const text = (res: ServerResponse, status: number, message: string) => send(res, status, message, undefined, INSTALLER_HEADERS);
  const lost = () => T.installer.pageLost;
  const gate = (): Gate => ({
    port,
    cookieName: `aigentrica_installer_${port}`,
    token,
    useCode(given) {
      const good = codes.useCode(given);
      if (good) signal();
      return good;
    },
    headers: INSTALLER_HEADERS,
    title: T.installer.pageTitle,
    texts: { usedCode: lost(), badToken: lost(), noCookie: lost(), stale: lost() },
  });

  /** Tells the file that a browser opened the page: it closes its window and ends. */
  function signal(): void {
    try {
      writeFileSync(join(dir, "connected"), "");
    } catch {
      // The file then says that the page did not open; the page works all the same.
    }
  }

  const openPage = () => {
    const code = codes.newCode();
    // The code only in the browser's address, never in a file (SEC-161-29).
    if (code) void browser(`http://127.0.0.1:${port}/?c=${code}`);
  };

  async function post(url: URL, req: IncomingMessage, res: ServerResponse): Promise<void> {
    let body: unknown;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      return text(res, 400, T.panel.badRequest);
    }
    const action = /^\/api\/installer\/(install|open|close)$/.exec(url.pathname)?.[1];
    if (!action) return text(res, 404, T.panel.notFound);
    const job = InstallSchema.safeParse(body);
    if (action === "install" ? !job.success : !EmptySchema.safeParse(body).success) return text(res, 400, T.panel.badRequest);
    // One at a time, and nothing closes in the middle.
    if (busy || (job.success && (!view.claude || view.phase === "checking"))) return text(res, 409, T.panel.error);
    if (job.success) {
      void run(job.data);
      return json(res, 202, view);
    }
    if (action === "open") {
      busy = true;
      let problem: string | null = "";
      await work({ do: "open", lang: view.lang }, (said) => {
        if ("opened" in said) problem = said.opened;
      });
      busy = false;
      if (problem !== null) return json(res, 502, { detail: problem });
    }
    res.once("close", close);
    json(res, 200, {});
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = admit(req, res, gate());
    if (!url) return;
    if (req.method === "POST") return post(url, req, res);
    if (req.method !== "GET") return text(res, 404, T.panel.notFound);
    if (url.pathname === "/api/installer/state") {
      // «Check again»: it reads what is there again, nothing changes.
      if (url.searchParams.get("check") === "1" && !busy && view.phase !== "done" && view.phase !== "failed") await look();
      return json(res, 200, view);
    }
    if (url.pathname === "/api/installer/events") {
      res.writeHead(200, { ...INSTALLER_HEADERS, "Content-Type": "text/event-stream; charset=utf-8", Connection: "keep-alive" });
      res.write(`retry: 1000\n\n${event()}`);
      pages.add(res);
      req.once("close", () => pages.delete(res));
      return;
    }
    const file = files.get(url.pathname);
    if (!file) return url.pathname === "/" ? text(res, 503, T.panel.notBuilt) : text(res, 404, T.panel.notFound);
    res.writeHead(200, { ...INSTALLER_HEADERS, "Content-Type": file.type });
    res.end(file.body);
  }

  const server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) refuse(req, res, T.panel.error, INSTALLER_HEADERS, T.installer.pageTitle);
      else res.end();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  port = (server.address() as { port: number }).port;

  let usedAt = Date.now();
  // UX-161-17: the file opened again asks for the page with an empty file, which goes away before the browser opens.
  const watch = setInterval(() => {
    if (pages.size > 0 || busy) usedAt = Date.now();
    else if (Date.now() - usedAt >= idleMs) return close();
    try {
      rmSync(join(dir, "open"));
    } catch {
      return; // Nobody asked.
    }
    usedAt = Date.now();
    openPage();
  }, watchMs);
  const keepalive = setInterval(() => pages.forEach((page) => page.write(": ping\n\n")), KEEPALIVE_MS);

  let finish!: () => void;
  const closed = new Promise<void>((resolve) => (finish = resolve));
  let closing = false;
  function close(): void {
    if (closing) return;
    closing = true;
    clearInterval(watch);
    clearInterval(keepalive);
    server.close(() => {
      clearFolder(dir);
      finish();
    });
    server.closeAllConnections();
  }

  void look();
  openPage();
  return { port, closed, close };
}

/** Removes the shared folder, unless another installer has taken its lock meanwhile, and ~/.aigentrica if it stays empty. */
function clearFolder(dir: string): void {
  let owner: string | undefined;
  try {
    owner = readFileSync(join(dir, "lock"), "utf8").split("\n")[0];
  } catch {
    // Without a lock the folder is this process's.
  }
  if (owner !== undefined && owner !== String(process.pid)) return;
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    rmdirSync(dirname(dir));
  } catch {
    // Not empty: AIgentrica is installed. A folder an antivirus holds is removed by the next installer.
  }
}

/** The command: `--lang` and `--node-updated` come from the file, `--work` from this process for its child. */
export async function runInstaller(args: string[], home = homedir()): Promise<number> {
  let values: { lang?: string | undefined; "node-updated"?: boolean | undefined; work?: boolean | undefined };
  try {
    ({ values } = parseArgs({ args, options: { lang: { type: "string" }, "node-updated": { type: "boolean" }, work: { type: "boolean" } } }));
    if (values.lang !== undefined && !isLang(values.lang)) throw new Error(T.server.langInvalid(values.lang));
  } catch (error) {
    process.stderr.write(`aigentrica installer: ${String((error as Error).message).replace(/\p{Cc}/gu, " ")}\n`);
    return 2;
  }
  if (values.work) return process.send ? runWork(home) : 2;
  const served = await serveInstaller({ home, nodeUpdated: values["node-updated"] === true });
  for (const name of ["SIGINT", "SIGTERM"] as const) process.once(name, served.close);
  await served.closed;
  return 0;
}
