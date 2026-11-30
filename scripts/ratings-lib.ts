// Computations of `npm run ratings` (F20-08, F21-06): from the rows of the `ratings` table to the summary per agent and
// per version, the anomalies and the moderation commands. Pure functions, without database: the script calls them on
// the rows read with the read-only role or with the moderator's.

export interface RatingRow {
  usage_id: string;
  agent_id: string;
  rating: number;
  comment: string;
  mcp_version: string;
  created_at: string;
  publish_consent: boolean;
  comment_status: "pending" | "approved" | "rejected";
  /** Anomalous rating excluded from the averages (F21): it stays in the database, it does not count. */
  excluded: boolean;
}

export interface AgentSummary {
  agentId: string;
  /** Only the ratings not excluded. */
  count: number;
  mean: number;
  excluded: number;
  /** Ratings from 1 to 5: distribution[0] counts the 1s. */
  distribution: [number, number, number, number, number];
  byVersion: { version: string; count: number; mean: number }[];
  comments: { rating: number; version: string; date: string; status: string; text: string }[];
}

const mean = (values: number[]) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0);

/** Simple semver order (x.y.z), newest versions first. */
function newerFirst(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pb[i] ?? 0) - (pa[i] ?? 0);
  return 0;
}

/** Status of a comment for the owner: private without consent, otherwise the moderation status. */
export function commentStatus(r: Pick<RatingRow, "publish_consent" | "comment_status">): string {
  if (!r.publish_consent) return "private";
  return { pending: "pending", approved: "published", rejected: "rejected" }[r.comment_status];
}

/** One summary per agent, from the lowest average: the agents to fix at the top. Excluded ratings do not count. */
export function summarize(rows: readonly RatingRow[]): AgentSummary[] {
  const byAgent = Map.groupBy(rows, (r) => r.agent_id);
  return [...byAgent]
    .map(([agentId, all]) => {
      const list = all.filter((r) => !r.excluded);
      const distribution: AgentSummary["distribution"] = [0, 0, 0, 0, 0];
      for (const r of list) distribution[r.rating - 1]!++;
      const byVersion = [...Map.groupBy(list, (r) => r.mcp_version)]
        .map(([version, v]) => ({ version, count: v.length, mean: mean(v.map((r) => r.rating)) }))
        .sort((a, b) => newerFirst(a.version, b.version));
      const comments = list
        .filter((r) => r.comment.trim() !== "")
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((r) => ({
          rating: r.rating,
          version: r.mcp_version,
          date: r.created_at.slice(0, 10),
          status: commentStatus(r),
          text: r.comment.trim(),
        }));
      return {
        agentId,
        count: list.length,
        mean: mean(list.map((r) => r.rating)),
        excluded: all.length - list.length,
        distribution,
        byVersion,
        comments,
      };
    })
    .sort((a, b) => a.mean - b.mean || b.count - a.count || a.agentId.localeCompare(b.agentId));
}

/** Text lines for the terminal: a header per agent, the versions, then the comments (most recent first). */
export function formatSummary(summaries: readonly AgentSummary[]): string[] {
  if (summaries.length === 0) return ["No ratings."];
  const total = summaries.reduce((sum, s) => sum + s.count, 0);
  const lines = [`${total} ${total === 1 ? "rating" : "ratings"} for ${summaries.length} ${summaries.length === 1 ? "agent" : "agents"}.`];
  for (const s of summaries) {
    const excluded = s.excluded ? `  excluded ${s.excluded}` : "";
    const average = s.count ? s.mean.toFixed(2) : "–";
    lines.push("", `${s.agentId}  average ${average}  of ${s.count}  [${s.distribution.map((n, i) => `${i + 1}★ ${n}`).join("  ")}]${excluded}`);
    for (const v of s.byVersion) lines.push(`  ${v.version}: average ${v.mean.toFixed(2)} of ${v.count}`);
    for (const c of s.comments) lines.push(`  - ${c.date} ${c.rating}★ (${c.version}) [${c.status}] ${c.text.replace(/\s+/g, " ")}`);
  }
  return lines;
}

// --- Anomalies (F21): to check by hand and possibly exclude with --exclude. No automatic exclusion.

/** Spike: at least SPIKE_VOTES ratings to the same agent within SPIKE_WINDOW_MS. */
export const SPIKE_VOTES = 5;
export const SPIKE_WINDOW_MS = 60 * 60 * 1000;

export interface Anomaly {
  kind: "spike" | "duplicate comment";
  detail: string;
  usageIds: string[];
}

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Rating spikes per agent and comments equal after normalization, among the ratings not yet excluded. */
export function findAnomalies(rows: readonly RatingRow[]): Anomaly[] {
  const valid = rows.filter((r) => !r.excluded);
  const anomalies: Anomaly[] = [];

  for (const [agentId, list] of Map.groupBy(valid, (r) => r.agent_id)) {
    const sorted = list.toSorted((a, b) => a.created_at.localeCompare(b.created_at));
    const time = sorted.map((r) => Date.parse(r.created_at));
    for (let i = 0; i < sorted.length; ) {
      let j = i;
      while (j + 1 < sorted.length && time[j + 1]! - time[i]! < SPIKE_WINDOW_MS) j++;
      if (j - i + 1 >= SPIKE_VOTES) {
        anomalies.push({
          kind: "spike",
          detail: `${agentId}: ${j - i + 1} ratings from ${sorted[i]!.created_at.slice(0, 16).replace("T", " ")} in less than an hour`,
          usageIds: sorted.slice(i, j + 1).map((r) => r.usage_id),
        });
        i = j + 1;
      } else i++;
    }
  }

  const withText = valid.filter((r) => normalize(r.comment) !== "");
  for (const [text, list] of Map.groupBy(withText, (r) => normalize(r.comment))) {
    if (list.length < 2) continue;
    const agents = [...new Set(list.map((r) => r.agent_id))].join(", ");
    anomalies.push({
      kind: "duplicate comment",
      detail: `${list.length} times (${agents}): «${text.slice(0, 60)}»`,
      usageIds: list.map((r) => r.usage_id),
    });
  }
  return anomalies;
}

export function formatAnomalies(anomalies: readonly Anomaly[]): string[] {
  if (anomalies.length === 0) return [];
  const lines = ["", `Anomalies to check (${anomalies.length}): to exclude a rating, npm run ratings -- --exclude <code>`];
  for (const a of anomalies) {
    lines.push(`  ${a.kind}: ${a.detail}`);
    for (const id of a.usageIds) lines.push(`    ${id}`);
  }
  return lines;
}

// --- Commands (F21): moderation with the ratings_moderator role, which can only call moderate_rating.

export type Action = "approve" | "reject" | "exclude" | "include" | "revoke" | "delete";

export type Command =
  | { kind: "summary" }
  | { kind: "moderate" }
  | { kind: "action"; action: Action; usageId: string }
  | { kind: "usage" };

const FLAGS: Record<string, Action> = {
  "--exclude": "exclude",
  "--include": "include",
  "--revoke": "revoke",
  "--delete": "delete",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseCommand(args: readonly string[]): Command {
  if (args.length === 0) return { kind: "summary" };
  if (args.length === 1 && args[0] === "--moderate") return { kind: "moderate" };
  const action = FLAGS[args[0] ?? ""];
  const usageId = args[1]?.trim().toLowerCase();
  if (args.length === 2 && action && usageId && UUID.test(usageId)) return { kind: "action", action, usageId };
  return { kind: "usage" };
}

export const USAGE = [
  "Usage:",
  "  npm run ratings                           summary and anomalies (DATABASE_URL_READONLY)",
  "  npm run ratings -- --moderate             pending comments, one at a time (DATABASE_URL_MODERATOR)",
  "  npm run ratings -- --exclude <code>       excludes an anomalous rating from the averages",
  "  npm run ratings -- --include <code>       puts it back in the averages",
  "  npm run ratings -- --revoke <code>        the user withdraws consent: the comment is not published, the rating stays",
  "  npm run ratings -- --delete <code>        the user asks to delete the rating",
];

/** Outcome of moderate_rating (aigentrica-site/db/002-reputation.sql) as a message. */
export function resultMessage(result: unknown): string {
  switch (result) {
    case "ok":
      return "Done. The site updates within an hour.";
    case "not_found":
      return "No rating with this code.";
    case "not_publishable":
      return "This rating has no comment with consent to publication.";
    default:
      return `Unexpected outcome: ${String(result)}`;
  }
}
