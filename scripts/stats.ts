// `npm run stats`: npm downloads of @aigentrica/mcp and repository stars, from public APIs without keys.
// ponytail: npm downloads also count CI, mirrors and bots, and `npx -y` downloads again at every new version:
// they are a trend, not people. A more precise number needs a remote MCP (F15).
import { formatWeekly, lastMonthsRange, toWeekly, type DailyDownloads } from "./stats-lib.ts";

const PACKAGE = "@aigentrica/mcp";
const REPOSITORY = "flgisimone/aigentrica";
const MONTHS = 3;

async function getJson(url: string): Promise<{ status: number; body: unknown }> {
  const response = await fetch(url, { headers: { "user-agent": "aigentrica-stats" } });
  return { status: response.status, body: await response.json() };
}

function isDailyList(value: unknown): value is DailyDownloads[] {
  return (
    Array.isArray(value) &&
    value.every((d) => typeof d?.day === "string" && typeof d?.downloads === "number")
  );
}

async function printDownloads(): Promise<void> {
  const { start, end } = lastMonthsRange(new Date(), MONTHS);
  const { status, body } = await getJson(`https://api.npmjs.org/downloads/range/${start}:${end}/${PACKAGE}`);
  const downloads = (body as { downloads?: unknown } | null)?.downloads;

  console.log(`npm downloads of ${PACKAGE}, ${start} → ${end}`);
  if (status === 404) {
    // npm has no data yet for a package published less than a day or two ago.
    console.log("  No data from npm for now (the package is recent).");
    return;
  }
  if (status !== 200 || !isDailyList(downloads)) {
    throw new Error(`Unexpected answer from npm (HTTP ${status}).`);
  }

  const weeks = toWeekly(downloads);
  const total = weeks.reduce((sum, w) => sum + w.downloads, 0);
  console.log(`  Totale: ${total}`);
  console.log("  Week (from Monday):");
  for (const line of formatWeekly(weeks)) console.log(`  ${line}`);
}

async function printRepository(): Promise<void> {
  const { status, body } = await getJson(`https://api.github.com/repos/${REPOSITORY}`);
  const repo = body as { stargazers_count?: unknown; forks_count?: unknown } | null;
  if (status !== 200 || typeof repo?.stargazers_count !== "number" || typeof repo.forks_count !== "number") {
    // Without a token GitHub allows 60 requests an hour: an exceeded limit must not make the downloads fail.
    console.log(`GitHub not available (HTTP ${status}).`);
    return;
  }
  console.log(`GitHub ${REPOSITORY}: ${repo.stargazers_count} stelle, ${repo.forks_count} fork`);
}

await printDownloads();
console.log();
await printRepository();
