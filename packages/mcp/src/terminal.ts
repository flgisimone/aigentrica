// F153-05: the terminal in the panel, server side. The panel opens the user's own shell in a registered project's folder
// and carries keys and text between it and the page; it starts no command and never writes in the terminal. Decisions in
// aigentrica-state plan/153-terminale-nel-pannello.md («Decisioni di F153-04») and docs/f153-architettura.md:
// - a second credential (SEC-152-02, SEC-153-02): a 6-digit code shown only in a window of the system, typed by the user
//   in the page, gives a cookie and a key of the page; their secret lives only in memory (and on the stdin of a restarted panel);
// - every route but status and pairing needs both, the output stream included (SEC-153-01): the browser sends the cookie to
//   every port of 127.0.0.1, the key stays in the storage of this page's origin (SEC-153-18);
// - the shell comes from a list built here with absolute paths, the folder from the registry or, for «New project», the
//   user's home (F161-05): the page sends ids only;
// - node-pty is imported at the first terminal, never before (SEC-152-10).
import { spawn } from "node:child_process";
import { createHmac, randomBytes, randomInt } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { posix, win32 } from "node:path";
import { z } from "zod";
import { cookie, readBody, sameSecret, SECURITY_HEADERS, send } from "./panel.ts";
import { LAUNCHER_ENV } from "./launcher/contract.ts";
import { GIT_PLACE } from "./plan-git.ts";
import { resolveProject } from "./panel-api.ts";
import { hostOf, processes, type Process } from "./terminal-host.ts";
import { T } from "./texts/index.ts";

/** A shell the page can choose, by id. */
export interface Shell {
  id: string;
  name: string;
  path: string;
  args: string[];
}

/** The part of node-pty this module uses. */
export interface Pty {
  pid: number;
  onData(listener: (data: string) => void): unknown;
  onExit(listener: (event: { exitCode: number; signal?: number }) => void): unknown;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(signal?: string): void;
  pause(): void;
  resume(): void;
  /** Windows only, private in node-pty 1.1.0: the pipe the keys go to. */
  _agent?: { inSocket?: { on(event: "error", listener: () => void): unknown } };
}
export interface PtyModule {
  spawn(file: string, args: string[], options: { name: string; cols: number; rows: number; cwd: string; env: Record<string, string>; useConptyDll?: boolean }): Pty;
}

const CODE_MS = 60_000;
const PAIR_EVERY_MS = 30_000;
const CODE_TRIES = 3;
const MAX_FAILED_PAIRINGS = 3;
const MAX_TERMINALS = 8;
/** A page that goes away: its terminals close after this, so a stream that drops for a moment does not kill them. */
const ORPHAN_MS = 5_000;
/** F153-08: a shell that SIGHUP has not ended gets SIGKILL after this (f153-architettura.md §4). */
const KILL_MS = 3_000;
/** Text sent at once; the page splits longer pastes (the panel reads at most 16 000 bytes a request). */
const MAX_INPUT = 4_000;
/** The page's key (SEC-153-18), given once by the pairing. */
const KEY_HEADER = "x-aigentrica-terminal";

/**
 * The shells found on this computer, by absolute path only: never the current folder nor a relative PATH entry
 * (SEC-152-12). The first is the default. None on Linux: node-pty 1.1.0 has no compiled files for it (SEC-152-11).
 */
export function findShells(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, exists: (path: string) => boolean = existsSync, etcShells = () => readFileSync("/etc/shells", "utf8")): Shell[] {
  const shells: Shell[] = [];
  const add = (id: string, name: string, path: string | undefined, args: string[]) => {
    if (path && !shells.some((s) => s.id === id || s.path === path) && exists(path)) shells.push({ id, name, path, args });
  };
  if (platform === "darwin") {
    let listed: string[] = [];
    try {
      listed = etcShells().split("\n").map((line) => line.trim()).filter((line) => line.startsWith("/"));
    } catch {
      // no /etc/shells: only the fixed ones
    }
    const own = env.SHELL;
    // macOS shells start as login shells, as in Terminal and VS Code, so they read ~/.zprofile and find claude.
    if (own && posix.isAbsolute(own) && listed.includes(own)) add(posix.basename(own), posix.basename(own), own, ["-l"]);
    add("zsh", "zsh", "/bin/zsh", ["-l"]);
    add("bash", "bash", "/bin/bash", ["-l"]);
  } else if (platform === "win32") {
    // On Windows process.env ignores the case of the names: SystemRoot and PATH cover every spelling.
    const root = env.SystemRoot ?? "C:\\Windows";
    add("powershell", "Windows PowerShell", win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoLogo"]);
    const dirs = (env.PATH ?? "").split(";").filter((dir) => win32.isAbsolute(dir));
    add("pwsh", "PowerShell 7", dirs.map((dir) => win32.join(dir, "pwsh.exe")).find((path) => exists(path)), ["-NoLogo"]);
    add("cmd", T.terminal.cmd, win32.join(root, "System32", "cmd.exe"), []);
    const gitBash = env.CLAUDE_CODE_GIT_BASH_PATH;
    add("gitbash", "Git Bash", gitBash && win32.isAbsolute(gitBash) ? gitBash : win32.join(env.ProgramFiles ?? "C:\\Program Files", "Git", "bin", "bash.exe"), ["--login", "-i"]);
  }
  return shells;
}

/**
 * The variables of the Claude Code session that started the panel (ids, messaging socket and token, SEC-152-14) and of
 * npm, removed from the shell's environment. The access ones (ANTHROPIC_*, CLAUDE_CODE_OAUTH_TOKEN, CLAUDE_CODE_USE_*)
 * and the user's configuration stay (VEND-153-01). ponytail: the names were read in a Claude Code 2.1 session on
 * 2026-12-23; a new session variable passes until it is added here.
 */
const SESSION_VARIABLE = /^(?:CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_AGENT_SDK_VERSION|CLAUDE_CODE_(?:SESSION|MESSAGING|CHILD|ENTRYPOINT|EXECPATH|HOST|STARTER|STARTUP|SSE|EMIT|ENABLE_SDK|ENABLE_TASKS|QUESTION|IDE)\w*|npm_\w+)$/i;
const UTF8 = /utf-?8/i;

/**
 * The shell's environment: the panel's, without the session, npm and git place variables, with a terminal type and UTF-8
 * text. F161-ARC-01: without the launcher's mark too, or `aigentrica-mcp` typed there would run npm's global version
 * instead of handing over to the one in use (via-launcher.ts).
 */
export function childEnv(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) if (value !== undefined && !SESSION_VARIABLE.test(name) && !GIT_PLACE.test(name) && name.toUpperCase() !== LAUNCHER_ENV) out[name] = value;
  out.TERM = "xterm-256color";
  out.COLORTERM = "truecolor";
  // F152-06: a panel started by launchd (the icon) has no LANG, and pbcopy then reads UTF-8 as Mac Roman.
  if (platform === "darwin" && !UTF8.test(out.LC_ALL || out.LC_CTYPE || out.LANG || "")) {
    delete out.LC_ALL;
    out.LC_CTYPE = "UTF-8";
  }
  return out;
}

/**
 * The window of the system with the pairing code: the code is the only variable, checked here, and the text is the
 * package's (SEC-153-11). Interpreters by absolute path; the window closes by itself after the code expires.
 * F153-10, on Windows: a window of the process itself (icon 0x40, foreground 0x10000, topmost 0x40000), never MessageBox with
 * DefaultDesktopOnly or ServiceNotification: Windows shows those itself, writes their text, the code, in the System event
 * log that every signed-in user reads, and leaves them on the screen when the process ends.
 */
export function showCodeWindow(code: string, platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): void {
  if (!/^[0-9]{6}$/.test(code)) return;
  const text = T.terminal.window(`${code.slice(0, 3)} ${code.slice(3)}`);
  let child;
  if (platform === "darwin") {
    const script = `on run argv\ndisplay dialog (item 1 of argv) with title "AIgentrica" buttons {"${T.terminal.windowClose}"} default button 1 with icon note giving up after ${CODE_MS / 1000}\nend run`;
    child = spawn("/usr/bin/osascript", ["-", text], { stdio: ["pipe", "ignore", "ignore"] });
    child.stdin?.end(script);
  } else if (platform === "win32") {
    const root = env.SystemRoot ?? "C:\\Windows";
    const script = `[void](New-Object -ComObject WScript.Shell).Popup($env:AIGENTRICA_TERMINAL_TEXT, ${CODE_MS / 1000}, 'AIgentrica', 0x50040)\n`;
    child = spawn(win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", "-"], {
      stdio: ["pipe", "ignore", "ignore"],
      env: { SystemRoot: root, AIGENTRICA_TERMINAL_TEXT: text },
      windowsHide: true,
    });
    child.stdin?.end(script);
  } else return;
  child.on("error", () => {});
  child.stdin?.on("error", () => {});
  child.unref();
}

const Confirm = z.strictObject({ code: z.string().regex(/^[0-9]{6}$/) });
const Id = z.string().regex(/^[0-9a-f]{32}$/);
const Cols = z.number().int().min(2).max(500);
const Rows = z.number().int().min(1).max(200);
const OPEN = { stream: Id, shell: z.string().min(1).max(40), cols: Cols, rows: Rows };
// F161-05 (SEC-161-04): a registered project by id, or «New project» in the user's home; both at once, neither or a folder is a 400.
const Open = z.union([z.strictObject({ ...OPEN, project: z.string().min(1).max(200) }), z.strictObject({ ...OPEN, newProject: z.literal(true) })]);
const Input = z.strictObject({ id: Id, data: z.string().min(1).max(MAX_INPUT) });
const Resize = z.strictObject({ id: Id, cols: Cols, rows: Rows });
const Close = z.strictObject({ id: Id });

export interface TerminalOptions {
  home: string;
  /** The panel's port, known once it listens: it names the cookie. */
  port: () => number;
  /** F147-05: the secret of the panel that restarted into this one, so a paired page stays paired. */
  secret?: string | undefined;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  shells?: Shell[];
  showCode?: (code: string) => void;
  loadPty?: () => Promise<PtyModule>;
  processes?: () => Promise<Map<number, Process>>;
  now?: () => number;
  orphanMs?: number;
  killMs?: number;
}

export interface TerminalService {
  /** Answers a request under /api/terminal/, already admitted by the panel (Host, panel cookie, Origin and JSON). */
  route(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void>;
  /** The secret to hand to a restarted panel (F147-05), never written anywhere. */
  readonly secret: string;
  /** What a restarted panel receives on stdin for the terminal (F147-05): its secret, or nothing when it is off. */
  handover(): { terminal?: string };
  /** True for a request with the terminal's cookie and the page's key: only a paired page forces «Restart» over open terminals (SEC-153-08). */
  paired(req: IncomingMessage): boolean;
  /** The terminal is on and this computer has a shell for it, so a page can be paired (SEC-176-06). */
  available(): boolean;
  count(): number;
  /** F177-15: of these processes of Claude Code, those that run in one of the terminals and have its keys, with its id. */
  hosting(pids: readonly number[]): Promise<Map<number, string>>;
  /** F153-08: closes every terminal and resolves once each has ended or, after SIGHUP, has had SIGKILL. */
  closeAll(): Promise<void>;
}

/** SEC-153-06: a request from another port of 127.0.0.1 carries the cookies too; the browsers that say so are refused. */
export function otherSite(req: IncomingMessage): boolean {
  const site = req.headers["sec-fetch-site"];
  return site !== undefined && site !== "same-origin";
}

interface Pairing {
  code: string;
  end: number;
  tries: number;
  at: number;
}
interface Stream {
  res: ServerResponse;
  terminals: Set<string>;
  orphan?: NodeJS.Timeout;
}
interface Terminal {
  pty: Pty;
  stream: string;
  /** Resolves when the shell has ended. */
  ended: Promise<void>;
  gone: boolean;
}

const json = (res: ServerResponse, body: unknown, status = 200) => send(res, status, JSON.stringify(body), "application/json; charset=utf-8");

/** The terminal's routes and state, created by servePanel only when config.json's «terminal» is not false. */
export function terminalService(options: TerminalOptions): TerminalService {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const showCode = options.showCode ?? ((code: string) => showCodeWindow(code, platform, env));
  // node-pty is CommonJS: its exports arrive as the default of the import.
  const loadPty = options.loadPty ?? (async () => ((await import("node-pty")) as unknown as { default: PtyModule }).default);
  const readProcesses = options.processes ?? (() => processes(platform, env));
  /** Windows takes about a second to list them: read again only for other sessions or terminals, whose parents never change. */
  let listed: { of: string; table: Promise<Map<number, Process>> } | undefined;
  const secret = options.secret ?? randomBytes(32).toString("hex");
  let shells: Shell[] | undefined = options.shells;
  const shellList = () => (shells ??= findShells(platform, env));
  let pairing: Pairing | undefined;
  let failures = 0;
  const streams = new Map<string, Stream>();
  const terminals = new Map<string, Terminal>();

  const cookieName = () => `aigentrica_term_${options.port()}`;
  // SEC-153-18: neither value leads to the other nor to the secret, so who receives the cookie on another port has no key.
  const derived = (use: "cookie" | "page") => createHmac("sha256", secret).update(use).digest("hex");
  const cookieValue = derived("cookie");
  const pageKey = derived("page");
  /** The key comes in a header; in the address only for the stream, because EventSource sends no headers. */
  const paired = (req: IncomingMessage, key = req.headers[KEY_HEADER]) => sameSecret(cookie(req, cookieName()), cookieValue) && typeof key === "string" && sameSecret(key, pageKey);
  /** A pairing that ends without the right code counts towards the block (SEC-153-02, SEC-153-07). */
  const fail = () => {
    pairing = undefined;
    failures++;
  };

  function pair(res: ServerResponse) {
    const at = now();
    if (pairing && at < pairing.at + PAIR_EVERY_MS) return send(res, 429, T.terminal.wait);
    if (pairing) fail();
    if (failures >= MAX_FAILED_PAIRINGS) return send(res, 423, T.terminal.blocked);
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    pairing = { code, end: at + CODE_MS, tries: CODE_TRIES, at };
    showCode(code);
    json(res, { expiresIn: CODE_MS / 1000 }, 202);
  }

  function confirm(res: ServerResponse, body: unknown) {
    const parsed = Confirm.safeParse(body);
    if (!parsed.success) return send(res, 400, T.panel.badRequest);
    if (failures >= MAX_FAILED_PAIRINGS) return send(res, 423, T.terminal.blocked);
    if (!pairing || now() >= pairing.end) {
      if (pairing) fail();
      return send(res, 410, T.terminal.expired);
    }
    if (!sameSecret(parsed.data.code, pairing.code)) {
      pairing.tries--;
      if (pairing.tries > 0) return json(res, { left: pairing.tries }, 403);
      fail();
      return send(res, failures >= MAX_FAILED_PAIRINGS ? 423 : 410, failures >= MAX_FAILED_PAIRINGS ? T.terminal.blocked : T.terminal.expired);
    }
    pairing = undefined;
    failures = 0;
    res.setHeader("Set-Cookie", `${cookieName()}=${cookieValue}; HttpOnly; SameSite=Strict; Path=/`);
    json(res, { key: pageKey });
  }

  function stream(req: IncomingMessage, res: ServerResponse) {
    const id = randomBytes(16).toString("hex");
    const entry: Stream = { res, terminals: new Set() };
    streams.set(id, entry);
    res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "text/event-stream; charset=utf-8", Connection: "keep-alive" });
    res.write(`event: hello\ndata: ${JSON.stringify({ stream: id })}\n\n`);
    req.on("close", () => {
      entry.orphan = setTimeout(() => {
        for (const terminal of entry.terminals) void kill(terminal);
        streams.delete(id);
      }, options.orphanMs ?? ORPHAN_MS);
      entry.orphan.unref();
    });
  }

  function emit(entry: Stream | undefined, event: string, data: unknown, pty?: Pty) {
    if (!entry || entry.res.writableEnded) return;
    // Back-pressure: a terminal that writes faster than the page reads waits for the socket to drain.
    if (!entry.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`) && pty) {
      pty.pause();
      entry.res.once("drain", () => pty.resume());
    }
  }

  /**
   * F153-08: SIGHUP (macOS) or the pseudo-console closed (Windows, where ConPTY ends the tree); a shell still there after
   * KILL_MS gets SIGKILL. The timer is not unref'd, so a panel that is closing waits for it before exiting. Resolves when
   * the shell has ended or has had SIGKILL.
   */
  function kill(id: string): Promise<void> {
    const terminal = terminals.get(id);
    if (!terminal) return Promise.resolve();
    terminals.delete(id);
    streams.get(terminal.stream)?.terminals.delete(id);
    const signal = (name?: string) => {
      try {
        terminal.pty.kill(name);
      } catch {
        // already gone
      }
    };
    signal();
    if (terminal.gone) return Promise.resolve();
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        if (!terminal.gone && platform !== "win32") signal("SIGKILL");
        resolve();
      }, options.killMs ?? KILL_MS);
    });
    return Promise.race([terminal.ended, late]).finally(() => clearTimeout(timer));
  }

  async function open(res: ServerResponse, body: unknown) {
    const parsed = Open.safeParse(body);
    if (!parsed.success) return send(res, 400, T.panel.badRequest);
    const { stream: streamId, shell: shellId, cols, rows } = parsed.data;
    // Loaded before the checks: nothing waits between them and spawn, so two first openings cannot pass the limit together.
    const module = await loadPty().catch(() => null);
    if (!module) return send(res, 500, T.terminal.notStarted);
    const entry = streams.get(streamId);
    // An unknown project never falls back to the home (R-161-04).
    const target = "project" in parsed.data ? resolveProject(options.home, parsed.data.project) : { root: options.home, missing: false };
    const shell = shellList().find((s) => s.id === shellId);
    if (!entry || entry.res.writableEnded || !target || target.missing || !shell) return send(res, 404, T.panel.notFound);
    if (terminals.size >= MAX_TERMINALS) return send(res, 409, T.terminal.tooMany);
    let pty: Pty;
    try {
      pty = module.spawn(shell.path, shell.args, { name: "xterm-256color", cols, rows, cwd: target.root, env: childEnv(env, platform), ...(platform === "win32" ? { useConptyDll: true } : {}) });
    } catch {
      return send(res, 500, T.terminal.notStarted);
    }
    // SEC-153-20: on Windows a key that reaches a shell while it ends makes this pipe emit «write EAGAIN», and node-pty does not
    // listen: unheard, it would end the panel with every terminal in it. The shell's exit arrives by itself.
    // ponytail: a private field of node-pty, pinned to 1.1.0; read it again when the version changes.
    pty._agent?.inSocket?.on("error", () => {});
    const id = randomBytes(16).toString("hex");
    let end!: () => void;
    const terminal: Terminal = { pty, stream: streamId, ended: new Promise((resolve) => (end = resolve)), gone: false };
    terminals.set(id, terminal);
    entry.terminals.add(id);
    pty.onData((data) => emit(streams.get(streamId), "term", { id, data }, pty));
    pty.onExit(({ exitCode }) => {
      terminal.gone = true;
      end();
      terminals.delete(id);
      streams.get(streamId)?.terminals.delete(id);
      emit(streams.get(streamId), "exit", { id, code: exitCode });
    });
    json(res, { id }, 201);
  }

  function act(res: ServerResponse, path: string, body: unknown) {
    const schema = path === "input" ? Input : path === "resize" ? Resize : Close;
    const parsed = schema.safeParse(body);
    if (!parsed.success) return send(res, 400, T.panel.badRequest);
    const data = parsed.data as { id: string; data?: string; cols?: number; rows?: number };
    const terminal = terminals.get(data.id);
    if (!terminal) return send(res, 404, T.panel.notFound);
    if (path === "input") terminal.pty.write(data.data!);
    else if (path === "resize") terminal.pty.resize(data.cols!, data.rows!);
    else void kill(data.id);
    res.writeHead(204, SECURITY_HEADERS);
    res.end();
  }

  async function answer(req: IncomingMessage, res: ServerResponse, path: string, url: URL): Promise<void> {
    if (otherSite(req)) return send(res, 403, T.panel.badOrigin);
    if (req.method === "GET" && path === "status") return json(res, { supported: shellList().length > 0, paired: paired(req), blocked: failures >= MAX_FAILED_PAIRINGS });
    let body: unknown;
    if (req.method === "POST") {
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        return send(res, 400, T.panel.badRequest);
      }
    }
    if (req.method === "POST" && path === "pair") return pair(res);
    if (req.method === "POST" && path === "pair/confirm") return confirm(res, body);
    const streaming = req.method === "GET" && path === "stream";
    if (!(streaming ? paired(req, url.searchParams.get("key") ?? undefined) : paired(req))) return send(res, 403, T.terminal.notPaired);
    if (req.method === "GET" && path === "shells") return json(res, { shells: shellList().map(({ id, name }) => ({ id, name })) });
    if (streaming) return stream(req, res);
    if (req.method === "POST" && path === "open") return open(res, body);
    if (req.method === "POST" && (path === "input" || path === "resize" || path === "close")) return act(res, path, body);
    send(res, 404, T.panel.notFound);
  }

  return {
    route: (req, res, url) => answer(req, res, url.pathname.slice("/api/terminal/".length), url),
    secret,
    handover: () => ({ terminal: secret }),
    paired: (req) => paired(req),
    available: () => shellList().length > 0,
    count: () => terminals.size,
    async hosting(pids) {
      const shellPids = new Map([...terminals].map(([id, { pty }]) => [pty.pid, id]));
      const out = new Map<number, string>();
      if (shellPids.size === 0 || pids.length === 0) return out;
      const of = [...pids, "in", ...shellPids.keys()].join(" ");
      // Elsewhere always: a session can be suspended at any time, and ps answers in a few milliseconds.
      if (platform !== "win32" || listed?.of !== of) listed = { of, table: readProcesses() };
      const table = await listed.table;
      // Not read, for an error or the time limit: asked again at the next call (F177-R2).
      if (table.size === 0) listed = undefined;
      const sessions = new Set(pids);
      for (const pid of pids) {
        const id = hostOf(pid, sessions, shellPids, table);
        if (id) out.set(pid, id);
      }
      return out;
    },
    async closeAll() {
      const ending = [...terminals.keys()].map(kill);
      for (const entry of streams.values()) {
        clearTimeout(entry.orphan);
        entry.res.end();
      }
      streams.clear();
      await Promise.all(ending);
    },
  };
}

/**
 * The panel's terminal: the real one, or with config.json's «terminal» off one that answers 404 to every route, like an
 * unknown one, and never loads node-pty.
 */
export function panelTerminal(on: boolean, options: TerminalOptions): TerminalService {
  if (on) return terminalService(options);
  return { route: async (_req, res) => send(res, 404, T.panel.notFound), secret: "", handover: () => ({}), paired: () => false, available: () => false, count: () => 0, hosting: async () => new Map(), closeAll: async () => {} };
}
