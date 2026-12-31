// F153-07: the terminal's calls from the page and the logic that needs no browser. The server is packages/mcp/src/terminal.ts:
// its schemas are strict, so these calls do not go through api.ts's post(), which adds the project to every body.
import { replaceHidden } from "../../../mcp/src/secrets.ts";

/** The largest `data` the server accepts in one input request (MAX_INPUT in terminal.ts). */
export const MAX_INPUT = 4_000;
/** The server's limit of open terminals per panel (MAX_TERMINALS in terminal.ts). */
export const MAX_TERMINALS = 8;

export interface TermShell {
  id: string;
  name: string;
}

/** GET /api/terminal/status: off (404, «terminal: false» in config.json), or what the server says. */
export type TermStatus = { off: true } | { off: false; supported: boolean; paired: boolean; blocked: boolean };

export interface Reply {
  status: number;
  json: unknown;
  text: string;
}

const KEY = "aigentrica.panel.term";
let pageKey: string | null = null;
/**
 * SEC-153-18: the key of the pairing, sent with every terminal request beside the cookie, which the browser also sends to the
 * other ports of 127.0.0.1. In localStorage, which is of this origin only, so one pairing serves every tab.
 */
export function termKey(): string {
  try {
    return localStorage.getItem(KEY) ?? pageKey ?? "";
  } catch {
    return pageKey ?? "";
  }
}
export function saveTermKey(key: string): void {
  pageKey = key;
  try {
    localStorage.setItem(KEY, key);
  } catch {
    // storage closed: this page only
  }
}
export const termHeaders = (): Record<string, string> => ({ "X-AIgentrica-Terminal": termKey() });

/** POST with JSON to /api/terminal/<path>; status 0 if the panel does not answer. */
export async function termPost(path: string, body: unknown = {}): Promise<Reply> {
  const response = await fetch(`/api/terminal/${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...termHeaders() }, body: JSON.stringify(body) }).catch(() => null);
  if (!response) return { status: 0, json: null, text: "" };
  const text = await response.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // a text answer: the server's message
  }
  return { status: response.status, json, text };
}

/** GET /api/devroom/<path> (devroom-api.ts, F177-10), with the pairing's key; status 0 if the panel does not answer. */
export async function devGet<T>(path: string, params: Record<string, string | number>): Promise<{ status: number; json: T | null }> {
  const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const response = await fetch(`/api/devroom/${path}?${query}`, { headers: termHeaders(), signal: AbortSignal.timeout(10_000) }).catch(() => null);
  const json = response?.ok ? ((await response.json().catch(() => null)) as T | null) : null;
  return { status: response?.ok && json === null ? 0 : (response?.status ?? 0), json };
}

/** Null also after 5 s without an answer: with six connections of the browser taken, a request waits without an end. */
export async function termStatus(): Promise<TermStatus | null> {
  const response = await fetch("/api/terminal/status", { headers: termHeaders(), signal: AbortSignal.timeout(5_000) }).catch(() => null);
  if (!response) return null;
  if (response.status === 404) return { off: true };
  if (!response.ok) return null;
  const body = (await response.json().catch(() => null)) as { supported?: boolean; paired?: boolean; blocked?: boolean } | null;
  return body ? { off: false, supported: !!body.supported, paired: !!body.paired, blocked: !!body.blocked } : null;
}

export async function termShells(): Promise<TermShell[] | null> {
  const response = await fetch("/api/terminal/shells", { headers: termHeaders() }).catch(() => null);
  if (!response?.ok) return null;
  return ((await response.json().catch(() => null)) as { shells?: TermShell[] } | null)?.shells ?? null;
}

/**
 * Splits text into pieces of at most `max` UTF-16 units, never between the two halves of a surrogate pair, so an emoji
 * at the edge of a piece reaches the shell whole.
 */
export function chunks(text: string, max = MAX_INPUT): string[] {
  const out: string[] = [];
  let at = 0;
  while (at < text.length) {
    let end = Math.min(at + max, text.length);
    const last = text.charCodeAt(end - 1);
    if (end < text.length && last >= 0xd800 && last <= 0xdbff) end--;
    out.push(text.slice(at, end));
    at = end;
  }
  return out;
}

/**
 * The keys of one terminal, sent one request at a time so their order holds (f153-architettura.md §3): what arrives while
 * a request is on its way waits and leaves with the next one.
 */
export function inputQueue(send: (data: string) => Promise<unknown>): (data: string) => void {
  let waiting = "";
  let busy = false;
  const next = async () => {
    busy = true;
    while (waiting) {
      const [piece] = chunks(waiting);
      waiting = waiting.slice(piece!.length);
      await send(piece!).catch(() => {});
    }
    busy = false;
  };
  return (data) => {
    waiting += data;
    if (!busy) void next();
  };
}

/**
 * SEC-153-19: a paste without its control characters, tab and line breaks apart. xterm 6.0.0 does not remove them: an ESC[201~
 * in the text would end the bracketed paste, and what follows would run without the question of pasteLines.
 */
export const cleanPaste = (text: string): string => text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, "");

/**
 * SEC-177-24: what the box under the conversation copies. It may be pasted in a terminal that is not ours: no control
 * characters (an ESC[201~ would end the bracketed paste), none that hide or turn the text, no line break at the end, which
 * would run it. `cleaned`: something was taken away, and the page says so.
 */
export function toCopy(text: string): { text: string; cleaned: boolean } {
  const lines = text.replace(/\r\n?/g, "\n");
  const shown = replaceHidden(lines, () => "");
  const out = shown.trimEnd();
  return { text: out, cleaned: shown !== lines || shown.slice(out.length).includes("\n") };
}

/**
 * The lines of a paste that needs the user's confirmation, or 0. A shell runs each line as soon as it arrives, so text
 * with a line break asks first, unless the program in use has asked for bracketed paste, which receives it as one block
 * (SEC-153-14, f153-design.md §5). A final line break counts: it would run the line too.
 */
export function pasteLines(text: string, bracketed: boolean): number {
  if (bracketed) return 0;
  const normal = text.replace(/\r\n?/g, "\n");
  if (!normal.includes("\n")) return 0;
  return normal.replace(/\n$/, "").split("\n").length;
}

/** The pairing's answers (terminal.ts confirm and pair), in what the page shows. */
export type PairOutcome = { ok: true } | { ok: false; kind: "wrong"; left: number } | { ok: false; kind: "expired" | "blocked" | "wait" | "error"; text: string };

export function pairOutcome(reply: Reply): PairOutcome {
  if (reply.status === 200 || reply.status === 202) return { ok: true };
  if (reply.status === 403 && typeof (reply.json as { left?: unknown } | null)?.left === "number") return { ok: false, kind: "wrong", left: (reply.json as { left: number }).left };
  if (reply.status === 410) return { ok: false, kind: "expired", text: reply.text };
  if (reply.status === 423) return { ok: false, kind: "blocked", text: reply.text };
  if (reply.status === 429) return { ok: false, kind: "wait", text: reply.text };
  return { ok: false, kind: "error", text: reply.text };
}

/** WebGL 2, which the terminal's renderer needs: without it the page says so, never the DOM renderer (requirement 4). */
export function hasWebgl(): boolean {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

/** macOS copies and pastes with ⌘; elsewhere Ctrl+C with a selection copies and Ctrl+V pastes, as in VS Code. */
export const isMac = (): boolean => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
