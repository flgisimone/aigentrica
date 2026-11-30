// Agent ratings (F20): preview with a single-use code, sending to the site's endpoint, reminder. Since F23 also the
// MCP elicitation form: submitting the form counts as confirmation, and only what is in the form is sent.
// It is the only place in the server that opens a connection, and only after the user's confirmation: sending starts with
// the preview code and sends exactly the content shown. No task, files or paths: only the Rating fields.
// Everything stays in memory (no files); times and fetch are passed from outside for the tests.
import { randomBytes, randomUUID } from "node:crypto";
import { legalUrl, T } from "./texts/index.ts";

export const RATINGS_URL = "https://aigentrica.it/api/ratings";
export const MAX_COMMENT = 1000;
const CODE_TTL_MS = 10 * 60_000;
const SEND_TIMEOUT_MS = 5_000;
export const REMINDER_AFTER_MS = 30 * 60_000;

/** What is sent to AIgentrica, and nothing else. */
export interface Rating {
  usageId: string;
  agentId: string;
  rating: number;
  comment: string;
  publish: boolean;
  mcpVersion: string;
}

export interface RatingInput {
  agentId: string;
  rating: number;
  comment?: string | undefined;
  publish?: boolean | undefined;
}

export type SendResult = { ok: true; usageId: string } | { ok: false; message: string };

export interface RatingsOptions {
  version: string;
  url?: string;
  fetch?: typeof fetch;
  now?: () => number;
}

/** What is sent and what not to write, in the preview, in the form and in the panel. */
export const notice = () => T.ratings.notice(legalUrl("valutazioni"));

export function createRatings({ version, url = RATINGS_URL, fetch: doFetch = fetch, now = Date.now }: RatingsOptions) {
  // A random id per agent and session: it links neither sessions nor different agents, it only stops double sends.
  const usage = new Map<string, string>();
  const loadedAt = new Map<string, number>();
  const rated = new Set<string>();
  const reminded = new Set<string>();
  // Agents for which the server already showed the form (F23): once per agent, one refusal is enough.
  const asked = new Set<string>();
  const drafts = new Map<string, { rating: Rating; expires: number }>();

  const build = (input: RatingInput): Rating => ({
    usageId: usageId(input.agentId),
    agentId: input.agentId,
    rating: input.rating,
    comment: (input.comment ?? "").trim(),
    publish: input.publish ?? false,
    mcpVersion: version,
  });

  const usageId = (agentId: string) => {
    let id = usage.get(agentId);
    if (!id) usage.set(agentId, (id = randomUUID()));
    return id;
  };

  return {
    /** The agent was loaded: the reminder count starts from here. */
    loaded(agentId: string) {
      if (!loadedAt.has(agentId)) loadedAt.set(agentId, now());
      usageId(agentId);
    },

    isRated: (agentId: string) => rated.has(agentId),

    /** Can the form be shown for this agent? If yes, from here on it counts as shown. */
    claimAsk(agentId: string): boolean {
      if (!loadedAt.has(agentId) || rated.has(agentId) || asked.has(agentId)) return false;
      asked.add(agentId);
      return true;
    },

    /** The client did not show the form: the reminder (and another form) becomes possible again. */
    unclaimAsk: (agentId: string) => void asked.delete(agentId),

    /** The rating without a code: for the panel, where sending from the page is already the confirmation. */
    build,

    /** First step: prepares the content and returns the code to use to send it. */
    draft(input: RatingInput): { code: string; rating: Rating } {
      for (const [code, entry] of drafts) if (entry.expires <= now()) drafts.delete(code);
      const rating = build(input);
      const code = randomBytes(4).toString("hex");
      drafts.set(code, { rating, expires: now() + CODE_TTL_MS });
      return { code, rating };
    },

    /** Second step: sends the content of the code, only once. */
    async confirm(code: string, agentId: string): Promise<SendResult> {
      const entry = drafts.get(code);
      if (entry && entry.rating.agentId !== agentId) return { ok: false, message: T.ratings.wrongAgent };
      drafts.delete(code);
      if (!entry || entry.expires <= now()) return { ok: false, message: T.ratings.expired };
      return this.send(entry.rating);
    },

    /** Sending a content already confirmed by the user (from the second step or from the panel). */
    async send(rating: Rating): Promise<SendResult> {
      if (rated.has(rating.agentId)) return { ok: false, message: T.ratings.alreadyRated(rating.agentId) };
      let response: Response;
      try {
        response = await doFetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(rating),
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
      } catch {
        // Offline, endpoint down, timeout or network denied by the Node permission model (--permission without --allow-net).
        return { ok: false, message: T.ratings.unreachable };
      }
      if (response.ok || response.status === 409) {
        // 409: the same usageId is already recorded, so the rating is there.
        rated.add(rating.agentId);
        return { ok: true, usageId: rating.usageId };
      }
      if (response.status === 429) return { ok: false, message: T.ratings.tooMany };
      if (response.status === 400) return { ok: false, message: T.ratings.rejected };
      return { ok: false, message: T.ratings.serviceError(response.status) };
    },

    /** Agents loaded at least 30 minutes ago, not rated and not yet reminded: they are reminded only once. */
    due(): string[] {
      const ids = [...loadedAt].filter(([id, at]) => now() - at >= REMINDER_AFTER_MS && !rated.has(id) && !reminded.has(id) && !asked.has(id)).map(([id]) => id);
      for (const id of ids) reminded.add(id);
      return ids;
    },
  };
}

export type Ratings = ReturnType<typeof createRatings>;

/** Preview text: what is sent, the notice and the code. */
export function previewText(name: string, code: string, rating: Rating): string {
  const { comment, publish, mcpVersion: version } = rating;
  return T.ratings.preview({ name, rating: rating.rating, comment, publish, version, notice: notice(), code });
}

/** Fields of the rating form (MCP elicitation): only simple types, publication starts off. */
export const ratingForm = () => ({
  type: "object" as const,
  properties: {
    // A choice and not a number: Claude Code shows an integer as a free text field (test F23-01).
    rating: {
      type: "string" as const,
      title: T.ratings.form.rating,
      enum: ["5", "4", "3", "2", "1"],
      enumNames: T.ratings.form.ratingNames,
    },
    comment: { type: "string" as const, title: T.ratings.form.comment, description: T.ratings.form.commentHelp, maxLength: MAX_COMMENT },
    publish: { type: "boolean" as const, title: T.ratings.form.publish, default: false },
  },
  required: ["rating"],
});

/** The text at the top of the form: who is being rated and what is sent. */
export function formMessage(name: string): string {
  return T.ratings.formMessage(name, notice());
}

/** The form answer, validated like the rest: integer score 1–5, comment at most MAX_COMMENT, boolean. */
export function parseForm(agentId: string, content: Record<string, unknown> | undefined): RatingInput | undefined {
  if (!content) return undefined;
  const { comment = "", publish = false } = content;
  const rating = typeof content.rating === "string" && /^[1-5]$/.test(content.rating) ? Number(content.rating) : undefined;
  if (rating === undefined) return undefined;
  if (typeof comment !== "string" || comment.length > MAX_COMMENT || typeof publish !== "boolean") return undefined;
  return { agentId, rating, comment, publish };
}
