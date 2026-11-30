// `npm run study`: the library news detector (F25-08). It reads the RSS or Atom feeds and the GitHub releases of the
// allowed sources (agents/*/sources.json), compares them with the card dates and prints in Markdown the text of the
// «Library news to study» issue: news, cards expired or expiring, sources not read. No model, no key: only GET requests
// to addresses in sources.json, with timeout and size limit; the downloaded content is never executed. The weekly
// GitHub Action (.github/workflows/study.yml) publishes this text in the issue.
// Usage: npm run study [-- --today YYYY-MM-DD]
import { parseArgs } from "node:util";
import { DEPARTMENTS, findAgentsDir, loadCatalog, loadSources } from "../packages/catalog/src/index.ts";
import { isDate, type Source } from "../packages/catalog/src/library.ts";
import { dueCards, newItems, parseFeed, parseReleases, redirectTarget, report, sinceFor, type Finding, type Item } from "./study-lib.ts";

const TIMEOUT_MS = 15_000;
// Some feeds carry the whole text of the articles (noyb, 2.5 MB in November 2026).
const MAX_BYTES = 5_000_000;

const MAX_REDIRECTS = 5;

/** Downloads a feed: only https, answer 200 within the timeout and the limit; every redirect stays in the source's domains. */
async function download(source: Source): Promise<string> {
  let url = source.feed!;
  let response: Response;
  for (let hops = 0; ; hops++) {
    response = await fetch(url, {
      headers: { "user-agent": "aigentrica-study", accept: "application/rss+xml, application/atom+xml, application/xml, application/json;q=0.9, */*;q=0.5" },
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status < 300 || response.status >= 400) break;
    if (hops === MAX_REDIRECTS) throw new Error("troppi reindirizzamenti");
    await response.body?.cancel();
    url = redirectTarget(url, response.headers.get("location"), source.domains).href;
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("answer over the limit");
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error("answer over the limit");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readSource(source: Source): Promise<Item[]> {
  const body = await download(source);
  return source.update === "github" ? parseReleases(JSON.parse(body), source.domains) : parseFeed(body, source.domains);
}

const { values } = parseArgs({ options: { today: { type: "string" } } });
const today = values.today ?? new Date().toISOString().slice(0, 10);
if (!isDate(today)) {
  console.error("Usage: npm run study [-- --today YYYY-MM-DD]");
  process.exit(1);
}

const dir = findAgentsDir();
const catalog = loadCatalog(dir, "en");
const findings: Finding[] = [];
for (const info of DEPARTMENTS) {
  const department = catalog.find((d) => d.code === info.code)!;
  const sources = loadSources(dir, info).filter((s) => s.update !== "page");
  const finding: Finding = { department: `${info.code} — ${info.name}`, news: [], due: dueCards(department.library, today), failed: [] };
  // One source at a time: few requests in all, no load on the sources.
  findings.push(finding);
  for (const source of sources) {
    try {
      const since = sinceFor(source, department.library);
      const items = newItems(await readSource(source), since);
      if (items.length > 0) finding.news.push({ source, since, items });
    } catch (error) {
      finding.failed.push({ source, reason: error instanceof Error ? error.message : String(error) });
    }
  }
}
process.stdout.write(report(findings, today));
