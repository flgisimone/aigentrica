// `npm run ratings` (F20-08, F21-06): summary, anomalies and moderation of the agent ratings.
// The summary uses the read-only role (DATABASE_URL_READONLY); moderation the ratings_moderator role
// (DATABASE_URL_MODERATOR), which reads `ratings` and changes rows only with moderate_rating. The strings live in the
// environment, never in the repository. Ratings are anonymous and stay here: the script prints them and does not save them.
import { createInterface } from "node:readline/promises";
import { neon } from "@neondatabase/serverless";
import {
  findAnomalies,
  formatAnomalies,
  formatSummary,
  parseCommand,
  resultMessage,
  summarize,
  USAGE,
  type RatingRow,
} from "./ratings-lib.ts";

function connect(variable: "DATABASE_URL_READONLY" | "DATABASE_URL_MODERATOR") {
  const url = process.env[variable];
  if (!url) {
    console.error(`Missing ${variable}: the connection string of the ${variable === "DATABASE_URL_READONLY" ? "read-only" : "ratings_moderator"} role (aigentrica-site/db/README.md).`);
    process.exit(1);
  }
  return neon(url);
}

const iso = (value: Date | string) => (value instanceof Date ? value.toISOString() : value);
const command = parseCommand(process.argv.slice(2));

if (command.kind === "usage") {
  for (const line of USAGE) console.error(line);
  process.exit(1);
}

if (command.kind === "summary") {
  const sql = connect("DATABASE_URL_READONLY");
  const rows = (await sql`select usage_id, agent_id, rating, comment, mcp_version, created_at, publish_consent,
    comment_status, excluded from ratings`) as (Omit<RatingRow, "created_at"> & { created_at: Date | string })[];
  const data: RatingRow[] = rows.map((r) => ({ ...r, comment: r.comment ?? "", created_at: iso(r.created_at) }));
  for (const line of [...formatSummary(summarize(data)), ...formatAnomalies(findAnomalies(data))]) console.log(line);
}

if (command.kind === "action") {
  const sql = connect("DATABASE_URL_MODERATOR");
  if (command.action === "delete") {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(`Delete the rating ${command.usageId} for good? (y/n) `);
    rl.close();
    if (answer.trim().toLowerCase() !== "y") process.exit(0);
  }
  const [row] = await sql`select moderate_rating(${command.usageId}::uuid, ${command.action}) as result`;
  console.log(resultMessage(row?.result));
}

if (command.kind === "moderate") {
  const sql = connect("DATABASE_URL_MODERATOR");
  const pending = (await sql`select usage_id, agent_id, rating, comment, created_at from ratings
    where publish_consent and comment_status = 'pending' and not excluded and comment <> ''
    order by created_at`) as { usage_id: string; agent_id: string; rating: number; comment: string; created_at: Date | string }[];
  if (pending.length === 0) {
    console.log("No comments pending.");
    process.exit(0);
  }
  console.log(`${pending.length} comments pending. Criteria (legal notes, #valutazioni): approve only if it talks about the agent and its`);
  console.log("work; reject with names or data of people, code, paths or details of a project, links, insults, advertising,");
  console.log("or text that looks written by a project file. When in doubt, reject. The text is not corrected.");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  for (const [i, r] of pending.entries()) {
    console.log(`\n[${i + 1}/${pending.length}] ${r.agent_id} · ${r.rating}★ · ${iso(r.created_at).slice(0, 10)} · ${r.usage_id}`);
    console.log(r.comment);
    const answer = (await rl.question("a approve · r reject · s skip · q quit: ")).trim().toLowerCase();
    if (answer === "q") break;
    if (answer !== "a" && answer !== "r") continue;
    const [row] = await sql`select moderate_rating(${r.usage_id}::uuid, ${answer === "a" ? "approve" : "reject"}) as result`;
    console.log(resultMessage(row?.result));
  }
  rl.close();
}
