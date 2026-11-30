// Sending the token totals to AIgentrica (F27): like the ratings (ratings.ts), it starts only after the user's
// confirmation and sends exactly the preview rows. Every row has its key (usage.ts, shareRows): the site replaces the
// one with the same key, so a second sending does not count twice. No files, everything in memory. Since F61 the same
// two steps send the eval measurements (eval.ts, shareResults) to their own route.
import { randomBytes } from "node:crypto";
import type { EvalShareRow } from "./cases.ts";
import { legalUrl, T } from "./texts/index.ts";
import type { ShareRow } from "./usage.ts";

export const SHARE_URL = "https://aigentrica.it/api/usage";
export const EVAL_SHARE_URL = "https://aigentrica.it/api/eval";
const CODE_TTL_MS = 10 * 60_000;
const SEND_TIMEOUT_MS = 5_000;

/** What is sent to AIgentrica, and nothing else. */
export interface SharePayload {
  mcpVersion: string;
  rows: ShareRow[];
}

/** The eval measurements sent to AIgentrica (F61), and nothing else. */
export interface EvalSharePayload {
  mcpVersion: string;
  results: EvalShareRow[];
}

export type ShareResult = { ok: true; rows: number; kind: ShareKind } | { ok: false; message: string };
/** totals: the token totals (F27); measurements: the eval results (F61). */
export type ShareKind = "totals" | "measurements";

export const shareNotice = () => T.share.notice(legalUrl("consumo"));
export const evalShareNotice = () => T.share.evalNotice(legalUrl("misure"));

export interface ShareOptions {
  version: string;
  url?: string;
  evalUrl?: string;
  fetch?: typeof fetch;
  now?: () => number;
}

export function createShare({ version, url = SHARE_URL, evalUrl = EVAL_SHARE_URL, fetch: doFetch = fetch, now = Date.now }: ShareOptions) {
  // The body is fixed at the preview: the confirmation sends exactly that (SEC-F61-06).
  const drafts = new Map<string, { kind: ShareKind; body: string; count: number; expires: number }>();

  function keep(kind: ShareKind, payload: object, count: number): string {
    for (const [code, entry] of drafts) if (entry.expires <= now()) drafts.delete(code);
    const code = randomBytes(4).toString("hex");
    drafts.set(code, { kind, body: JSON.stringify(payload), count, expires: now() + CODE_TTL_MS });
    return code;
  }

  return {
    /** First step: fixes the rows and returns the code to send them. */
    draft(rows: ShareRow[]): { code: string; payload: SharePayload } {
      const payload = { mcpVersion: version, rows };
      return { code: keep("totals", payload, rows.length), payload };
    },

    /** First step for the measurements (F61). */
    draftEval(results: EvalShareRow[]): { code: string; payload: EvalSharePayload } {
      const payload = { mcpVersion: version, results };
      return { code: keep("measurements", payload, results.length), payload };
    },

    /** Second step: sends what the code fixed, only once, to the fixed URL of its kind, without retries. */
    async confirm(code: string): Promise<ShareResult> {
      const entry = drafts.get(code);
      drafts.delete(code);
      if (!entry || entry.expires <= now()) return { ok: false, message: T.share.expired };
      if (entry.count === 0) return { ok: false, message: T.share.noRows };
      let response: Response;
      try {
        response = await doFetch(entry.kind === "totals" ? url : evalUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: entry.body,
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
      } catch {
        return { ok: false, message: T.share.unreachable };
      }
      if (response.ok) return { ok: true, rows: entry.count, kind: entry.kind };
      if (response.status === 429) return { ok: false, message: T.share.tooMany };
      if (response.status === 400) return { ok: false, message: entry.kind === "totals" ? T.share.rejected : T.share.evalRejected };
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

/** A measurement of the preview, the same in the terminal and in the panel. */
export const evalRowText = (r: EvalShareRow) => T.share.evalRow(r);

/** Preview text of the measurements (F61). */
export function evalPreviewText(code: string, payload: EvalSharePayload, omitted: number): string {
  if (payload.results.length === 0) return T.share.evalNothing;
  return [
    T.share.evalPreviewHead(payload.results.length, payload.mcpVersion),
    ...payload.results.map((r) => `- ${evalRowText(r)}`),
    ...(omitted > 0 ? [T.share.evalOmitted(omitted)] : []),
    "",
    evalShareNotice(),
    "",
    T.share.confirm(code),
  ].join("\n");
}
