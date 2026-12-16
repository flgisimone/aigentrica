import assert from "node:assert/strict";
import { test } from "node:test";
import type { Card, Source } from "../packages/catalog/src/library.ts";
import { addDays, cleanLink, cleanTitle, dueCards, githubRepo, HttpError, isRetryable, MAX_BODY, MAX_ITEMS, MAX_TITLE, newItems, parseFeed, parseReleases, redirectTarget, report, requestHeaders, sinceFor, toDay } from "./study-lib.ts";

const SOURCE: Source = { id: "test", name: "Test source", level: 1, url: "https://example.org/", domains: ["example.org", "github.com"], update: "rss", feed: "https://example.org/rss", access: "free", checked: "2026-11-01" };
const card = (id: string, verified: string, review: string): Card => ({
  id, number: 1, title: `Card ${id}`, department: "AISA", source: { id: "test", name: "Test source", level: 1 }, version: "1", verified, review, roles: ["AISA-02"], notion: "n", application: "a", path: `p/${id}`,
});

test("cleanTitle: entities, tags, Markdown, mentions, invisible characters and length", () => {
  assert.equal(cleanTitle("<![CDATA[Release <b>4.1</b> &amp; note]]>"), "Release 4.1 & note");
  assert.equal(cleanTitle("[clicca](https://x.test) @utente #12 `rm`"), "clicca https://x.test utente 12 rm");
  assert.equal(cleanTitle("&lt;script&gt;alert(1)&lt;/script&gt;"), "alert 1");
  assert.equal(cleanTitle("a‮b​c\u0007d"), "a b c d");
  assert.equal(cleanTitle("&#0; &#x110000; ok"), "ok");
  const long = cleanTitle("x".repeat(500));
  assert.equal(long.length, MAX_TITLE);
  assert.ok(long.endsWith("…"));
});

test("cleanLink: only https in the source's domains, without credentials or port", () => {
  assert.equal(cleanLink("https://blog.example.org/a?b=1", SOURCE.domains), "https://blog.example.org/a?b=1");
  // F125: github.com only inside the source's repository, case aside; never without a repository.
  assert.equal(cleanLink("https://github.com/O/R/releases/tag/v1", SOURCE.domains, "/o/r/"), "https://github.com/O/R/releases/tag/v1");
  for (const raw of ["https://github.com/other/r/releases", "https://github.com/o/r-evil/x", "https://gist.github.com/o/r/x"]) {
    assert.equal(cleanLink(raw, SOURCE.domains, "/o/r/"), undefined, raw);
  }
  assert.equal(cleanLink("https://github.com/o/r/releases", SOURCE.domains), undefined, "without a repository");
  for (const raw of ["http://example.org/", "https://example.org.evil.test/", "javascript:alert(1)", "https://u:p@example.org/", "https://example.org:444/", `https://example.org/${"a".repeat(400)}`, "", undefined]) {
    assert.equal(cleanLink(raw, SOURCE.domains), undefined, String(raw));
  }
});

test("toDay: date RSS, Atom e ISO", () => {
  assert.equal(toDay("Wed, 18 Nov 2026 01:00:00 GMT"), "2026-11-18");
  assert.equal(toDay("2026-07-28T16:47:49Z"), "2026-07-28");
  assert.equal(toDay("ieri"), undefined);
});

test("parseFeed: RSS and Atom, items without title or date skipped, links outside the domain removed", () => {
  const rss = `<rss><channel><title>Canale</title>
    <item><title>Uno &amp; due</title><link>https://example.org/1</link><pubDate>Wed, 18 Nov 2026 01:00:00 GMT</pubDate></item>
    <item><title>Fuori</title><link>https://altro.test/2</link><pubDate>Tue, 17 Nov 2026 01:00:00 GMT</pubDate></item>
    <item><title>Senza data</title><link>https://example.org/3</link></item>
  </channel></rss>`;
  assert.deepEqual(parseFeed(rss, SOURCE.domains), [
    { title: "Uno & due", link: "https://example.org/1", date: "2026-11-18" },
    { title: "Fuori", date: "2026-11-17" },
  ]);
  const atom = `<feed><entry><title type="html">Nuova versione</title><link rel="alternate" href="https://example.org/v"/><updated>2026-11-10T00:00:00Z</updated></entry></feed>`;
  assert.deepEqual(parseFeed(atom, SOURCE.domains), [{ title: "Nuova versione", link: "https://example.org/v", date: "2026-11-10" }]);
  assert.deepEqual(parseFeed("not xml", SOURCE.domains), []);
});

test("githubRepo: the repository of an API releases feed, lowercase; nothing for other feeds", () => {
  assert.equal(githubRepo("https://api.github.com/repos/microsoft/TypeScript/releases"), "/microsoft/typescript/");
  assert.equal(githubRepo("https://example.org/rss"), undefined);
  assert.equal(githubRepo(undefined), undefined);
});

test("requestHeaders (F125): the token only to https://api.github.com, never to other hosts", () => {
  const auth = (url: string, token?: string) => requestHeaders(url, token).authorization;
  assert.equal(auth("https://api.github.com/repos/o/r/releases", "t0k"), "Bearer t0k");
  for (const url of ["https://github.com/o/r", "https://example.org/rss", "https://api.github.com.evil.test/x", "https://evilapi.github.com/x", "https://uploads.github.com/x", "http://api.github.com/x", "https://api.github.com:8443/x", "https://u@api.github.com/x"]) {
    assert.equal(auth(url, "t0k"), undefined, url);
  }
  assert.equal(auth("https://api.github.com/repos/o/r/releases"), undefined, "without a token");
  assert.equal(auth("https://api.github.com/repos/o/r/releases", ""), undefined, "empty token");
  assert.match(requestHeaders("https://example.org/rss")["user-agent"]!, /aigentrica-study/);
});

test("isRetryable (F125): 5xx, 429 and timeouts; not 403, 404 or other errors", () => {
  for (const status of [429, 500, 502, 503]) assert.ok(isRetryable(new HttpError(status)), String(status));
  for (const status of [403, 404, 410]) assert.ok(!isRetryable(new HttpError(status)), String(status));
  assert.ok(isRetryable(Object.assign(new Error("timeout"), { name: "TimeoutError" })));
  assert.ok(!isRetryable(new Error("redirected outside the domains")));
  assert.ok(!isRetryable("text"));
});

test("parseReleases: published releases, without drafts and prereleases", () => {
  const data = [
    { name: "v2.0", tag_name: "v2.0", html_url: "https://github.com/o/r/releases/tag/v2.0", published_at: "2026-11-10T00:00:00Z" },
    { name: "", tag_name: "v2.1-rc", prerelease: true, published_at: "2026-11-12T00:00:00Z" },
    { name: "bozza", draft: true, published_at: "2026-11-13T00:00:00Z" },
    { tag_name: "v1.9", html_url: "https://evil.test/x", published_at: "2026-10-01T00:00:00Z" },
  ];
  assert.deepEqual(parseReleases(data, SOURCE.domains, "/o/r/"), [
    { title: "v2.0", link: "https://github.com/o/r/releases/tag/v2.0", date: "2026-11-10" },
    { title: "v1.9", date: "2026-10-01" },
  ]);
  assert.deepEqual(parseReleases({ message: "rate limit" }, SOURCE.domains), []);
  assert.deepEqual(parseReleases(data, SOURCE.domains).map((i) => i.link), [undefined, undefined], "without the repository, no github.com link");
});

test("sinceFor and newItems: after the last check, most recent first, without duplicates, at most MAX_ITEMS", () => {
  assert.equal(sinceFor(SOURCE, []), "2026-11-01");
  assert.equal(sinceFor(SOURCE, [card("a", "2026-11-05", "2027-05-05"), card("b", "2026-10-01", "2027-04-01")]), "2026-11-05");
  const items = [
    { title: "vecchia", date: "2026-11-05" },
    { title: "nuova", date: "2026-11-06" },
    { title: "nuova", date: "2026-11-06" },
    { title: "più nuova", date: "2026-11-09" },
  ];
  assert.deepEqual(newItems(items, "2026-11-05").map((i) => i.title), ["più nuova", "nuova"]);
  const many = Array.from({ length: 30 }, (_, i) => ({ title: `v${i}`, date: addDays("2026-11-06", i) }));
  assert.equal(newItems(many, "2026-11-05").length, MAX_ITEMS);
});

test("dueCards: expired and within thirty days, in order of expiry", () => {
  const cards = [card("lontana", "2026-11-01", "2027-05-01"), card("presto", "2026-06-01", "2026-12-10"), card("scaduta", "2026-01-01", "2026-11-01")];
  assert.deepEqual(dueCards(cards, "2026-11-19").map((c) => c.id), ["scaduta", "presto"]);
});

test("report (F125): one department, roles per source, nothing new, cleaned reasons, GitHub limit", () => {
  const finding = {
    department: "AISA — AI Software",
    news: [{ source: { ...SOURCE, roles: ["AISA-05", "AICA-03"] }, since: "2026-11-01", items: [{ title: "Uno", link: "https://example.org/1", date: "2026-11-18" }, { title: "Due", date: "2026-11-17" }] }],
    due: [card("scaduta", "2026-01-01", "2026-11-01")],
    failed: [{ source: SOURCE, reason: "HTTP 503 <b>@admin</b>" }],
  };
  const text = report(finding, "2026-11-19");
  assert.match(text, /^AISA — AI Software\. Updated on 2026-11-19 /);
  assert.match(text, /\n### Test source \(test\), after 2026-11-01 · roles: AISA-05, AICA-03\n\n- 2026-11-18 · Uno · https:\/\/example\.org\/1\n- 2026-11-17 · Due\n/);
  assert.match(text, /### Cards to recheck\n\n- scaduta \(Card scaduta\): expired on 2026-11-01\n/);
  assert.match(text, /### Sources not read\n\n- test: HTTP 503 admin\n/);
  assert.ok(!text.includes("Nothing new"));
  assert.match(report({ department: "AIWDA — AI Web Design", news: [], due: [], failed: [] }, "2026-11-19"), /^AIWDA — AI Web Design\. .*\n\nNothing new/s);
  assert.match(report({ ...finding, news: [{ ...finding.news[0]!, source: SOURCE }] }, "2026-11-19"), /after 2026-11-01\n/, "without roles, no roles");
  const huge = { ...finding, news: Array.from({ length: 600 }, () => finding.news[0]!) };
  assert.ok(report(huge, "2026-11-19").length < MAX_BODY + 200);
});

test("redirectTarget: follows only https in the source's domains, also with a relative Location (F30-07)", () => {
  const domains = ["example.org"];
  assert.equal(redirectTarget("https://example.org/rss", "/feed.xml", domains).href, "https://example.org/feed.xml");
  assert.equal(redirectTarget("https://example.org/rss", "https://www.example.org/rss", domains).href, "https://www.example.org/rss");
  assert.throws(() => redirectTarget("https://example.org/rss", "https://other.net/rss", domains), /outside the domains \(other\.net\)/);
  assert.throws(() => redirectTarget("https://example.org/rss", "http://example.org/rss", domains), /outside the domains/);
  assert.throws(() => redirectTarget("https://example.org/rss", "https://example.org.other.net/", domains), /outside the domains/);
  assert.throws(() => redirectTarget("https://example.org/rss", null, domains), /without Location/);
});
