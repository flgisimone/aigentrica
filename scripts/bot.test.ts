// F179-15: one message for each event, who gets none, and what the workflow may do. GitHub is an object in memory.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { MAX_MESSAGES, onIssue, onSchedule, SINCE, TEXTS, type Api, type Issue } from "./bot.ts";

const read = (path: string) => readFileSync(join(import.meta.dirname, "..", path), "utf8").replaceAll("\r\n", "\n");
const NOW = Date.parse("2027-01-10T12:00:00Z");
const BOT = "github-actions[bot]";

const issue = (over: Partial<Issue> = {}): Issue => ({ number: 200, title: "Proposal: X", state: "open", locked: false, labels: [{ name: "proposal" }], author_association: "NONE", user: { type: "User" }, ...over });
const PLANNED = [{ name: "proposal" }, { name: "planned" }];
const pull = (number: number, over: object = {}) => ({
  number, body: "", created_at: "2027-01-09T10:00:00Z", merged_at: null as string | null, merge_commit_sha: `sha${number}`, locked: false, author_association: "FIRST_TIME_CONTRIBUTOR", user: { type: "User" }, ...over,
});
const release = (version: string, published_at: string, over: object = {}) => ({ tag_name: `v${version}`, published_at, draft: false, prerelease: false, ...over });

/** GitHub in memory: comments written by the bot stay, and every path the bot does not need is an error. */
function world(data: { open?: ReturnType<typeof pull>[]; closed?: ReturnType<typeof pull>[]; releases?: object[]; contains?: Record<string, string[]>; files?: object[] } = {}) {
  const comments = new Map<number, { body: string; user: { login: string } }[]>();
  const broken = new Set<number>();
  const paths: string[] = [];
  const api: Api = async (path, body) => {
    const [route, query = ""] = path.split("?");
    paths.push(route!);
    const comment = /^issues\/(\d+)\/comments$/.exec(route!);
    if (comment) {
      const number = Number(comment[1]);
      if (broken.has(number)) throw new Error("GitHub answered 502");
      const list = comments.get(number) ?? [];
      if (body) comments.set(number, [...list, { body: (body as { body: string }).body, user: { login: BOT } }]);
      const page = Number(new URLSearchParams(query).get("page") ?? 1);
      return list.slice((page - 1) * 100, page * 100);
    }
    assert.equal(body, undefined, `writes only comments, not ${path}`);
    if (route === "pulls") return new URLSearchParams(query).get("state") === "open" ? (data.open ?? []) : (data.closed ?? []);
    if (route === "releases") return data.releases ?? [];
    if (/^pulls\/\d+\/files$/.test(route!)) return data.files ?? [{ filename: "packages/mcp/src/a.ts", status: "modified", changes: 40 }];
    const compare = /^compare\/v(.+)\.\.\.(sha\d+)$/.exec(route!);
    assert.ok(compare, `unexpected path: ${path}`);
    return { status: data.contains?.[compare[1]!]?.includes(compare[2]!) ? "behind" : "diverged" };
  };
  const said = (number: number) => (comments.get(number) ?? []).filter(({ user }) => user.login === BOT).map(({ body }) => body);
  return { api, comments, broken, said, paths };
}

test("a proposal: received once, accepted once, whatever events arrive", async () => {
  const { api, said } = world();
  assert.equal(await onIssue(issue(), api), 1);
  assert.equal(await onIssue(issue(), api), 0);
  assert.equal(await onIssue(issue({ labels: PLANNED }), api), 1);
  assert.equal(await onIssue(issue({ labels: PLANNED }), api), 0);
  assert.equal(said(200).length, 2);
  assert.ok(said(200)[0]!.startsWith(TEXTS.received) && said(200)[1]!.startsWith(TEXTS.accepted));
  // Sent with gh, without the label; accepted before the first message: only the second.
  assert.equal(await onIssue(issue({ number: 201, title: "Proposta: Y", labels: [] }), api), 1);
  assert.equal(await onIssue(issue({ number: 202, labels: PLANNED }), api), 1);
  assert.deepEqual([said(201).length, said(202).length], [1, 1]);
});

test("no message on other issues, closed or locked ones, and those of the maintainer or of a bot", async () => {
  const { api, comments } = world();
  const silent: Partial<Issue>[] = [
    { title: "Bug", labels: [] },
    { title: "F136 — Codex", labels: [{ name: "planned" }] },
    { state: "closed" },
    { locked: true },
    ...["OWNER", "MEMBER", "COLLABORATOR"].map((author_association) => ({ author_association })),
    { user: { type: "Bot" } },
  ];
  for (const over of silent) assert.equal(await onIssue(issue(over), api), 0, JSON.stringify(over));
  assert.equal(comments.size, 0);
});

test("the mark counts only when the bot wrote it", async () => {
  const { api, comments, said } = world();
  comments.set(200, [{ body: "<!-- aigentrica-bot:received -->", user: { login: "someone" } }]);
  assert.equal(await onIssue(issue(), api), 1);
  assert.equal(said(200).length, 1);
  // Too many comments to read them all: silence, not a second message.
  comments.set(201, Array.from({ length: 1000 }, () => ({ body: "x", user: { login: "someone" } })));
  assert.equal(await onIssue(issue({ number: 201 }), api), 0);
});

test("pull requests: one message with what is missing, also when the run repeats", async () => {
  const outside = [pull(300), pull(301, { created_at: "2026-12-30T18:00:00Z" }), pull(302, { author_association: "OWNER" }), pull(303, { user: { type: "Bot" } }), pull(304, { locked: true })];
  const { api, comments, said, paths } = world({ open: outside });
  assert.deepEqual(await onSchedule(api, NOW), { sent: 1, failed: [] });
  assert.deepEqual(await onSchedule(api, NOW), { sent: 0, failed: [] });
  assert.equal(paths.filter((path) => path.endsWith("/files")).length, 1, "the files are read only for a message to write");
  assert.deepEqual([...comments.keys()], [300]);
  assert.match(said(300)[0]!, /larger than a small fix: 40 changed lines in 1 files[\s\S]*- Issue:[\s\S]*- Evidence:/);
  assert.ok(Date.parse(SINCE) > Date.parse("2026-12-30T19:21:38Z"), "#142–#145 already have their message");

  const small = world({ open: [pull(300)], files: [{ filename: "README.md", status: "modified", changes: 2 }] });
  await onSchedule(small.api, NOW);
  assert.match(small.said(300)[0]!, /This is a small fix: no issue and no evidence needed\./);
});

test("an author whose account no longer exists does not stop the others", async () => {
  const { api, comments } = world({ open: [pull(300, { user: null }), pull(301)] });
  assert.deepEqual(await onSchedule(api, NOW), { sent: 2, failed: [] });
  assert.deepEqual([...comments.keys()], [300, 301]);
  assert.equal(await onIssue(issue({ user: null }), api), 1);
});

test("at most 20 messages in a run, the others in the next; a failure does not stop them", async () => {
  const { api, broken, comments } = world({ open: Array.from({ length: 25 }, (_, i) => pull(400 + i)) });
  broken.add(400);
  assert.deepEqual(await onSchedule(api, NOW), { sent: MAX_MESSAGES, failed: [400] });
  assert.equal(comments.size, 20);
  broken.clear();
  assert.deepEqual(await onSchedule(api, NOW), { sent: 5, failed: [] });
});

test("released: the first version that contains it, once, and only if it is recent", async () => {
  const merged = (number: number, merged_at: string, over: object = {}) => pull(number, { merged_at, ...over });
  const data = {
    closed: [merged(500, "2027-01-08T10:00:00Z"), merged(501, "2027-01-01T10:00:00Z"), merged(502, "2027-01-09T23:00:00Z"), merged(503, "2027-01-08T10:00:00Z", { author_association: "OWNER" }), pull(504)],
    releases: [release("2.34.0", "2027-01-10T10:00:00Z"), release("2.33.0", "2027-01-09T10:00:00Z"), release("2.32.0", "2027-01-02T10:00:00Z"), release("9.0.0", "2027-01-09T09:00:00Z", { prerelease: true }), release("9.1.0", "2027-01-09T09:00:00Z", { draft: true })],
    contains: { "2.32.0": ["sha501"], "2.33.0": ["sha500", "sha501", "sha503"], "2.34.0": ["sha500", "sha501", "sha503"], "9.0.0": ["sha500"] },
  };
  const { api, said, comments } = world(data);
  assert.deepEqual(await onSchedule(api, NOW), { sent: 1, failed: [] });
  assert.deepEqual([...comments.keys()], [500], "501 came out in an old release, 502 is in none");
  assert.match(said(500)[0]!, /out in version 2\.33\.0/);
  assert.deepEqual(await onSchedule(api, NOW), { sent: 0, failed: [] });
  // Without a recent release it does not even read the closed pull requests.
  const later = world(data);
  assert.deepEqual(await onSchedule(later.api, NOW + 30 * 24 * 3600_000), { sent: 0, failed: [] });
});

test("nothing written from outside enters a message, and each says it is automatic", async () => {
  const evil = "Proposal: PWNED @everyone <!-- x --> $(id)";
  const { api, comments } = world({ open: [pull(300, { title: evil, body: `## Issue\n\n${evil}` })], files: [{ filename: "scripts/PWNED.ts", status: "added", changes: 40 }] });
  await onIssue(issue({ title: evil, labels: [{ name: "proposal" }, { name: "PWNED" }] }), api);
  await onSchedule(api, NOW);
  const all = [...comments.values()].flat();
  assert.equal(all.length, 2);
  for (const { body } of all) {
    assert.doesNotMatch(body, /PWNED|@everyone|\$\(/);
    assert.match(body, /\*This message is automatic\. A person reads what you write here and answers\.\*/);
  }
});

test("the workflow: minimum permissions for each job, no secret, no text from outside in a command", () => {
  const workflow = read(".github/workflows/bot.yml");
  const yaml = workflow.replace(/^\s*#.*$/gm, "");
  assert.match(yaml, /^on:\n {2}issues:\n {4}types: \[opened, labeled\]\n {2}schedule:\n {4}- cron: "[^"]+"\n {2}workflow_dispatch:\n/m);
  assert.doesNotMatch(yaml, /pull_request|workflow_run|issue_comment|secrets\.|npm |npx |ref:/);
  assert.match(yaml, /^permissions: \{\}$/m);
  const [, issueJob, pullsJob] = yaml.split(/^ {2}(?:issue|pulls):$/m);
  assert.match(issueJob!, /permissions:\n {6}contents: read\n {6}issues: write\n {4}steps:/);
  assert.match(pullsJob!, /permissions:\n {6}contents: read\n {6}pull-requests: write\n {4}steps:/);
  assert.equal(yaml.match(/persist-credentials: false/g)?.length, 2);
  assert.equal(yaml.match(/github\.repository == 'flgisimone\/aigentrica'/g)?.length, 2, "it stays still in a fork");
  assert.deepEqual([...yaml.matchAll(/\$\{\{ (.*?) \}\}/g)].map((m) => m[1]), ["github.event.issue.number", "github.token", "github.token"]);
  assert.deepEqual([...yaml.matchAll(/run: (.*)/g)].map((m) => m[1]), ["node scripts/bot.ts", "node scripts/bot.ts"]);
  const ci = read(".github/workflows/ci.yml");
  for (const [, action] of yaml.matchAll(/uses: (\S+)/g)) assert.ok(ci.includes(action!), `${action}`);
});
