// F158: the pages of the single panel and who may open another one. The panel decides, not each session: it knows the
// pages connected to /api/events, the opening in progress and the page that is coming back (a reload, «Restart»), so
// several sessions leave one page. Contract: aigentrica-state docs/f158-architettura.md; requirements SEC-158-01..05.
import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";

/** F151-11 (S151-01): an opening code lasts a minute and opens once; a few wait at most, only in memory. */
const CODE_MS = 60_000;
const MAX_CODES = 8;
/** How long a code given counts as an opening in progress: a browser that starts from cold takes seconds. */
const OPENING_MS = 20_000;
/** How long a page that went away is still expected back. */
const RETURN_MS = 4_000;
/** How long a page may take to say that it shows the notice: one the browser has suspended never does. */
const SEEN_MS = 2_000;
/** SEC-158-05: the requests waiting for a page or its confirmation. */
const MAX_WAITING = 16;

export interface PageTimes {
  codeMs?: number | undefined;
  openingMs?: number | undefined;
  returnMs?: number | undefined;
  seenMs?: number | undefined;
}

/** What the session does: open the browser with the code, or nothing. */
export type OpenReply = { open: "browser"; code: string } | { open: "opening" | "page" | "shown" };

export const OpenSchema = z.strictObject({ project: z.string().min(1).max(200), auto: z.boolean() });
export const SeenSchema = z.strictObject({ id: z.string().regex(/^[0-9a-f]{32}$/) });

export interface Pages {
  /** Answers /api/events and keeps the connection. */
  connect(req: IncomingMessage, res: ServerResponse): void;
  /** The connections open now. Since F158-09 one browser holds one for all its pages: only zero or not says something. */
  count(): number;
  /** `viewers` of panel.json: the connections, or 1 while a page is expected back. */
  viewers(): number;
  write(text: string): void;
  /** F151-11: a new opening code, undefined with too many waiting. It counts as an opening in progress. */
  newCode(): string | undefined;
  /** True once for a code given and not expired; a code tried is gone, whatever the outcome. */
  useCode(given: string | null): boolean;
  /**
   * What to do for a session that wants `project` open: `auto` for the openings nobody asked for. Undefined with too many
   * requests waiting or when `gone` says that the session left, and then no code is made (SEC-158-04).
   */
  open(project: string, auto: boolean, gone: AbortSignal): Promise<OpenReply | undefined>;
  /** A page shows the notice `id`; false if nobody waits for it. */
  seen(id: string): boolean;
  end(): void;
}

/** The opening codes, only in memory: none survives a restart. The installer's page has its own (F161-15). */
export function openingCodes(codeMs = CODE_MS): Pick<Pages, "newCode" | "useCode"> {
  const codes = new Map<string, number>();
  return {
    newCode() {
      const now = Date.now();
      for (const [code, end] of codes) if (end <= now) codes.delete(code);
      if (codes.size >= MAX_CODES) return undefined;
      const code = randomBytes(32).toString("hex");
      codes.set(code, now + codeMs);
      return code;
    },
    useCode(given) {
      const end = given === null ? undefined : codes.get(given);
      if (given !== null) codes.delete(given);
      return end !== undefined && end > Date.now();
    },
  };
}

/**
 * `changed` runs when viewers() may have changed. `back`: this panel comes from «Restart», so a page is expected.
 */
export function panelPages(changed: () => void, back: boolean, times: PageTimes = {}): Pages {
  const { codeMs = CODE_MS, openingMs = OPENING_MS, returnMs = RETURN_MS, seenMs = SEEN_MS } = times;
  const pages = new Set<ServerResponse>();
  const codes = openingCodes(codeMs);
  const notices = new Map<string, { id: string; confirm: () => void; shown: Promise<boolean> }>();
  const arrivals = new Set<() => void>();
  let openingUntil = 0;
  let expectedUntil = 0;
  let waiting = 0;

  const expect = () => {
    expectedUntil = Date.now() + returnMs;
    // One millisecond past the end, so viewers() no longer counts the page.
    setTimeout(changed, returnMs + 1).unref();
  };
  if (back) expect();

  /** Resolves when a page connects, after `ms` or when the session leaves. */
  const arrival = (ms: number, gone: AbortSignal) =>
    new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        arrivals.delete(done);
        gone.removeEventListener("abort", done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      arrivals.add(done);
      gone.addEventListener("abort", done);
    });

  const write = (text: string) => pages.forEach((page) => page.write(text));

  /** SEC-158-03: only an id and the project's id; one notice per project waits, shared by who asks meanwhile. */
  function notify(project: string): Promise<boolean> {
    const pending = notices.get(project);
    if (pending) return pending.shown;
    const id = randomBytes(16).toString("hex");
    let confirm!: () => void;
    const shown = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), seenMs);
      confirm = () => (clearTimeout(timer), resolve(true));
    }).finally(() => notices.delete(project));
    notices.set(project, { id, confirm, shown });
    write(`event: notice\ndata: ${JSON.stringify({ id, project })}\n\n`);
    return shown;
  }

  function newCode(): string | undefined {
    const code = codes.newCode();
    if (code) openingUntil = Date.now() + openingMs;
    return code;
  }

  async function decide(project: string, auto: boolean, gone: AbortSignal): Promise<OpenReply | undefined> {
    const now = Date.now();
    // open_panel also waits for the page another session is opening: it would open on that session's project.
    const wait = Math.max(expectedUntil - now, auto ? 0 : Math.min(openingUntil - now, returnMs));
    if (pages.size === 0 && wait > 0) await arrival(wait, gone);
    if (pages.size > 0) {
      if (auto) return { open: "page" };
      if (await notify(project)) return { open: "shown" };
    }
    if (gone.aborted) return undefined;
    if (Date.now() < openingUntil) return { open: "opening" };
    // From the check above to the code nothing waits: two requests together never get two codes.
    const code = newCode();
    return code ? { open: "browser", code } : undefined;
  }

  return {
    connect(req, res) {
      res.write("retry: 1000\n\n");
      pages.add(res);
      openingUntil = 0;
      expectedUntil = 0;
      for (const arrived of [...arrivals]) arrived();
      changed();
      req.on("close", () => {
        pages.delete(res);
        if (pages.size === 0) expect();
        changed();
      });
    },
    count: () => pages.size,
    viewers: () => pages.size || (Date.now() < expectedUntil ? 1 : 0),
    write,
    newCode,
    useCode: codes.useCode,
    async open(project, auto, gone) {
      if (waiting >= MAX_WAITING) return undefined;
      waiting++;
      try {
        return await decide(project, auto, gone);
      } finally {
        waiting--;
      }
    },
    seen(id) {
      const notice = [...notices.values()].find((n) => n.id === id);
      notice?.confirm();
      return notice !== undefined;
    },
    end() {
      for (const page of pages) page.end();
    },
  };
}
