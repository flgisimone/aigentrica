// Sending the token totals to AIgentrica (F27): like the ratings (ratings.ts), it starts only after the user's
// confirmation and sends exactly the preview rows. Every row has its key (usage.ts, shareRows): the site replaces the
// one with the same key, so a second sending does not count twice. No files, everything in memory.
import { randomBytes } from "node:crypto";
import { legalUrl, T } from "./texts/index.ts";
import type { ShareRow } from "./usage.ts";

export const SHARE_URL = "https://aigentrica.it/api/usage";
const CODE_TTL_MS = 10 * 60_000;
const SEND_TIMEOUT_MS = 5_000;

/** What is sent to AIgentrica, and nothing else. */
export interface SharePayload {
  mcpVersion: string;
  rows: ShareRow[];
}

export type ShareResult = { ok: true; rows: number } | { ok: false; message: string };

export const shareNotice = () => T.share.notice(legalUrl("consumo"));

export interface ShareOptions {
  version: string;
  url?: string;
  fetch?: typeof fetch;
  now?: () => number;
}

export function createShare({ version, url = SHARE_URL, fetch: doFetch = fetch, now = Date.now }: ShareOptions) {
  const drafts = new Map<string, { payload: SharePayload; expires: number }>();

  return {
    /** First step: fixes the rows and returns the code to send them. */
    draft(rows: ShareRow[]): { code: string; payload: SharePayload } {
      for (const [code, entry] of drafts) if (entry.expires <= now()) drafts.delete(code);
      const payload = { mcpVersion: version, rows };
      const code = randomBytes(4).toString("hex");
      drafts.set(code, { payload, expires: now() + CODE_TTL_MS });
      return { code, payload };
    },

    /** Second step: sends the rows of the code, only once. */
    async confirm(code: string): Promise<ShareResult> {
      const entry = drafts.get(code);
      drafts.delete(code);
      if (!entry || entry.expires <= now()) return { ok: false, message: T.share.expired };
      if (entry.payload.rows.length === 0) return { ok: false, message: T.share.noRows };
      let response: Response;
      try {
        response = await doFetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(entry.payload),
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
      } catch {
        return { ok: false, message: T.share.unreachable };
      }
      if (response.ok) return { ok: true, rows: entry.payload.rows.length };
      if (response.status === 429) return { ok: false, message: T.share.tooMany };
      if (response.status === 400) return { ok: false, message: T.share.rejected };
      return { ok: false, message: T.share.serviceError(response.status) };
    },
  };
}

export type Share = ReturnType<typeof createShare>;

const n = (v: number) => v.toLocaleString(T.locale);

/** A preview row, the same in the terminal and in the panel. */
export function rowText(r: ShareRow): string {
  return T.share.row({ ...r, input: n(r.input), output: n(r.output), cacheRead: n(r.cacheRead), cacheWrite: n(r.cacheWrite) });
}

/** Preview text: what is sent, the notice and the code. */
export function sharePreviewText(code: string, payload: SharePayload, omitted: number): string {
  if (payload.rows.length === 0) return T.share.nothing;
  return [
    T.share.previewHead(payload.rows.length, payload.mcpVersion),
    ...payload.rows.map((r) => `- ${rowText(r)}`),
    ...(omitted > 0 ? [T.share.omitted(omitted)] : []),
    "",
    shareNotice(),
    "",
    T.share.confirm(code),
  ].join("\n");
}
