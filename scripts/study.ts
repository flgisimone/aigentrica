// `npm run study`: the library news detector (F25-08). It reads the RSS or Atom feeds and the GitHub releases of the
// allowed sources (agents/*/sources.json), compares them with the card dates and prints in Markdown the text of the
// «Library news to study — <acronym>» issues, one per department (F125): news with the roles of each source, cards
// expired or expiring, sources not read. No model, no key: only GET requests to addresses in sources.json, with
// timeout, one retry and size limit; the downloaded content is never executed. GITHUB_TOKEN, if set, goes only to
// api.github.com (requestHeaders). The weekly GitHub Action (.github/workflows/study.yml) publishes the texts.
// Usage: npm run study [-- --today YYYY-MM-DD] [--out DIR]   (with --out, one DIR/<ACRONYM>.md per department)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { DEPARTMENTS, findAgentsDir, loadCatalog, loadSources } from "../packages/catalog/src/index.ts";
import { isDate, type Source } from "../packages/catalog/src/library.ts";
import { dueCards, githubRepo, HttpError, isRetryable, newItems, parseFeed, parseReleases, redirectTarget, report, requestHeaders, RUN_LIMIT_MS, sinceFor, type Finding, type Item } from "./study-lib.ts";

const TIMEOUT_MS = 15_000;
const RETRY_AFTER_MS = 5_000;
// Some feeds carry the whole text of the articles (noyb, 2.5 MB in November 2026).
const MAX_BYTES = 5_000_000;

const MAX_REDIRECTS = 5;
const token = process.env.GITHUB_TOKEN || undefined;
const deadline = Date.now() + RUN_LIMIT_MS;

/** Downloads a feed: only https, answer 200 within the timeout and the limit; every redirect stays in the source's domains. */
async function download(source: Source): Promise<string> {
  // ponytail: the 10 latest GitHub releases, not the API's 30, which with their assets outgrow MAX_BYTES (opentofu:
  // 10.3 MB for 30, 3.4 MB for 10, 2026-12-16). A source with more than 10 releases a week would lose the oldest.
  let url = source.update === "github" ? `${source.feed}?per_page=10` : source.feed!;
  let response: Response;
  for (let hops = 0; ; hops++) {
    response = await fetch(url, {
      headers: requestHeaders(url, token),
      redirect: "manual",
      signal: AbortSignal.timeout(Math.max(1, Math.min(TIMEOUT_MS, deadline - Date.now()))),
    });
    if (response.status < 300 || response.status >= 400) break;
    if (hops === MAX_REDIRECTS) throw new Error("too many redirects");
    await response.body?.cancel();
    url = redirectTarget(url, response.headers.get("location"), source.domains).href;
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new HttpError(response.status);
  }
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
  return source.update === "github" ? parseReleases(JSON.parse(body), source.domains, githubRepo(source.feed)) : parseFeed(body, source.domains);
}

/** One more try after 5xx, 429 or a timeout, if the run still has time (F125). */
async function readWithRetry(source: Source): Promise<Item[]> {
  try {
    return await readSource(source);
  } catch (error) {
    if (!isRetryable(error) || Date.now() + RETRY_AFTER_MS >= deadline) throw error;
    await sleep(RETRY_AFTER_MS);
    return readSource(source);
  }
}

const { values } = parseArgs({ options: { today: { type: "string" }, out: { type: "string" } } });
const today = values.today ?? new Date().toISOString().slice(0, 10);
if (!isDate(today)) {
  console.error("Usage: npm run study [-- --today YYYY-MM-DD] [--out DIR]");
  process.exit(1);
}

const dir = findAgentsDir();
const catalog = loadCatalog(dir, "en");
const bodies: { code: string; body: string }[] = [];
const cards = catalog.flatMap((d) => d.library);
for (const info of DEPARTMENTS) {
  const department = catalog.find((d) => d.code === info.code)!;
  const sources = loadSources(dir, info).filter((s) => s.update !== "page");
  const finding: Finding = { department: `${info.code} — ${info.name}`, news: [], due: dueCards(department.library, today), failed: [] };
  // One source at a time: few requests in all, no load on the sources.
  for (const source of sources) {
    if (Date.now() >= deadline) {
      finding.failed.push({ source, reason: "not read: the run reached its 8-minute limit" });
      continue;
    }
    try {
      const since = sinceFor(source, cards); // the cards of every department that cite it (F125-04)
      const items = newItems(await readWithRetry(source), since);
      if (items.length > 0) finding.news.push({ source, since, items });
    } catch (error) {
      finding.failed.push({ source, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  bodies.push({ code: info.code, body: report(finding, today) });
}
if (values.out) {
  mkdirSync(values.out, { recursive: true });
  for (const { code, body } of bodies) writeFileSync(join(values.out, `${code}.md`), body);
} else {
  process.stdout.write(bodies.map(({ code, body }) => `# ${code}\n\n${body}`).join("\n"));
}
