// F142-04: the approved writes on GitHub. A fake keychain and a fake GitHub record every read and call, so no test touches
// the real keychain or network. The gate's paths (T1, T2, T6, T9, W8) are each a test here; F142-06 adds gate G-S through
// the real panel process: a session with Bash and panel.json's token, an answer file, the MCP tools.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { WRITE_READ_MS, type Account, type Keychain } from "./credentials.ts";
import { projectKey } from "./history.ts";
import { resolveProject } from "./panel-api.ts";
import { servePanel } from "./panel-process.ts";
import { questionsDir, updateRegistry } from "./projects.ts";
import { T } from "./texts/index.ts";
import { APPROVAL_MS, Operation, approve, prepare, tokenSave, tokenStatus, type WriteContext } from "./writes.ts";
import { operation } from "../../panel/src/lib/operation.ts";

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-writes-")));
after(() => rmSync(temp, { recursive: true, force: true }));
const READ = "github_pat_read" + "r".repeat(40);
const WRITE = "github_pat_write" + "w".repeat(40);
const REPOS = { state: "owner/state", code: "owner/code" };
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** A project with F1 open (backlog with dependencies) and F2 to do, registered with REPOS in its own home. */
function project(name: string) {
  const root = join(temp, name);
  const home = join(temp, `home-${name}`);
  mkdirSync(join(root, "plan"), { recursive: true });
  writeFileSync(
    join(root, "plan", "README.md"),
    "# Plan\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n| F1 | [01-uno.md](01-uno.md) | Uno | in corso |\n| F2 | [02-due.md](02-due.md) | Due | da fare |\n",
  );
  writeFileSync(
    join(root, "plan", "01-uno.md"),
    [
      "# F1 — Uno",
      "",
      "**Obiettivo**: the goal.",
      "",
      "## Backlog",
      "",
      "| # | Task | Priorità | Reparto | Dipende da | Stato |",
      "|---|---|---|---|---|---|",
      "| F1-01 | Already there | P1 | AISA | — | in corso |",
      "| F1-02 | Second | P2 | AISA-04, AICA | F1-01 | da fare |",
      "| F1-03 | Third | P1 | AIWDA | F1-02, F9-01 | in revisione |",
      "| F1-04 | Done row | P2 | AISA | — | fatta |",
      "",
      "## Criteri di accettazione",
      "",
      "- one",
    ].join("\n"),
  );
  writeFileSync(join(root, "plan", "02-due.md"), "# F2 — Due\n\n**Obiettivo**: the goal of F2.\n");
  updateRegistry(() => [{ id: projectKey(root), name, root, addedAt: "2026-12-20T10:00:00Z", github: REPOS }], home);
  return { root, home, id: projectKey(root) };
}

/** A fake keychain: the read token, github.write and its expiry; every read recorded with its timeout. */
function fakeChain(options: { write?: string | undefined; expires?: string; refuse?: boolean } = {}) {
  const items = new Map<Account, string>([["github", READ]]);
  if (options.write !== undefined) items.set("github.write", options.write);
  items.set("github.write.expires", options.expires ?? inDays(30));
  const reads: { account: Account; timeout: number | undefined }[] = [];
  const chain: Keychain = {
    asks: true,
    save: async () => true,
    remove: async () => true,
    has: async (account) => items.has(account),
    read: async (account, timeout) => {
      reads.push({ account, timeout });
      return account === "github.write" && options.refuse ? undefined : items.get(account);
    },
  };
  return { chain, reads, secretReads: () => reads.filter((r) => r.account === "github.write") };
}

const issue = (number: number, title: string, extra: Record<string, unknown> = {}) => ({
  number,
  id: 1000 + number,
  title,
  state: "open",
  labels: [],
  milestone: { number: 1 },
  author_association: "OWNER",
  body: "kept body",
  ...extra,
});

/** The fake API: GETs from `routes`, every other method recorded with the token it carried and answered 201. */
function fakeGitHub(routes: Record<string, unknown> = {}, statuses: Record<string, { status: number; headers?: Record<string, string> }> = {}) {
  const reads: string[] = [];
  const writes: { method: string; path: string; body: unknown; token: string }[] = [];
  let next = 50;
  const base: Record<string, unknown> = {
    "owner/state": { private: true },
    "owner/state/labels?&per_page=100&page=1": [{ name: "prio:P0" }, { name: "prio:P1" }, { name: "stato:in corso" }],
    "owner/state/milestones?state=all&per_page=100&page=1": [{ number: 1, title: "F1 — Uno", state: "open" }],
    "owner/state/issues?state=all&per_page=100&page=1": [
      issue(10, "F1-01 — Already there", { labels: [{ name: "prio:P1" }, { name: "stato:in corso" }] }),
      issue(11, "F1-09 — From a stranger", { author_association: "NONE" }),
      issue(12, "F2-01 — No milestone yet", { milestone: null }),
    ],
    "owner/state/issues/10": issue(10, "F1-01 — Already there"),
    ...routes,
  };
  const get = (async (url: string, init?: RequestInit) => {
    const path = url.replace("https://api.github.com/repos/", "");
    const method = init?.method ?? "GET";
    const token = String((init?.headers as Record<string, string>).Authorization).replace("Bearer ", "");
    assert.equal(init?.redirect, "error");
    const fixed = Object.entries(statuses).find(([key]) => `${method} ${path}`.startsWith(key))?.[1];
    if (fixed) return new Response("{}", { status: fixed.status, headers: fixed.headers ?? {} });
    if (method === "GET") {
      reads.push(path);
      return new Response(JSON.stringify(path in base ? base[path] : []), { status: 200 });
    }
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    writes.push({ method, path, body, token });
    return new Response(JSON.stringify({ number: next, id: 2000 + next++ }), { status: method === "POST" ? 201 : 200 });
  }) as unknown as typeof fetch;
  return { get, reads, writes };
}

const context = (p: ReturnType<typeof project>, chain: Keychain | undefined, get: typeof fetch, now?: () => number): WriteContext => ({
  home: p.home,
  chain,
  get,
  resolve: (id) => resolveProject(p.home, id),
  ...(now ? { now } : {}),
});

test("F142-04 O1: the issue of a backlog row, text from plan/, written only after the approval with github.write read once", async () => {
  const p = project("o1");
  const keys = fakeChain({ write: WRITE });
  const github = fakeGitHub();
  const ctx = context(p, keys.chain, github.get);
  const prepared = await prepare(ctx, p.id, { op: "O1", task: "F1-02" });
  assert.equal(prepared.status, 200, prepared.text ?? "");
  const result = prepared.result!;
  assert.equal(result.repository, "owner/state");
  // F147-01 (#40): the labels the repository lacks are created with their colour before the issue.
  assert.deepEqual(result.lines, [T.writes.line.labels("prio:P2, rep:AISA-04, rep:AICA"), T.writes.line.open("F1-02 — Second", "F1", "prio:P2, rep:AISA-04, rep:AICA")]);
  assert.equal(result.notice, T.writes.keychainAsks);
  assert.match(result.fingerprint, /^[0-9a-f]{64}$/);
  assert.deepEqual(keys.secretReads(), [], "prepare never reads the write token's secret");
  assert.equal(github.writes.length, 0);

  const done = await approve(ctx, p.id, result.approval, result.fingerprint);
  assert.equal(done.status, 200, done.text ?? "");
  assert.deepEqual(done.result, { done: 4, total: 4, lines: result.lines });
  assert.deepEqual(keys.secretReads(), [{ account: "github.write", timeout: WRITE_READ_MS }], "W8: one read, 120 s");
  assert.deepEqual(github.writes, [
    { method: "POST", path: "owner/state/labels", body: { name: "prio:P2", color: "fbca04" }, token: WRITE },
    { method: "POST", path: "owner/state/labels", body: { name: "rep:AISA-04", color: "1d76db" }, token: WRITE },
    { method: "POST", path: "owner/state/labels", body: { name: "rep:AICA", color: "1d76db" }, token: WRITE },
    { method: "POST", path: "owner/state/issues", body: { title: "F1-02 — Second", labels: ["prio:P2", "rep:AISA-04", "rep:AICA"], milestone: 1 }, token: WRITE },
  ]);
  assert.ok(github.reads.includes("owner/state"), "visibility read again before writing");

  // Single use: the same approval again writes nothing and reads no secret.
  const again = await approve(ctx, p.id, result.approval, result.fingerprint);
  assert.deepEqual([again.status, again.text], [409, T.writes.badApproval]);
  assert.equal(github.writes.length, 4);
  assert.equal(keys.secretReads().length, 1);
});

test("F142-04 T9: closed schema, ids only; an unknown operation or an extra field is refused before any read", async () => {
  const p = project("t9");
  const keys = fakeChain({ write: WRITE });
  const github = fakeGitHub();
  const ctx = context(p, keys.chain, github.get);
  for (const operation of [
    { op: "O1", task: "F1-02", title: "free text" },
    { op: "O1", task: "F1-02", repository: "attacker/repo" },
    { op: "O2", task: "F1-01", state: "done" },
    { op: "O3", task: "F1-01", evidence: "https://evil.example/commit/abcdef1" },
    { op: "O11" },
    { op: "O1", task: "../F1-02" },
    "O1",
  ]) {
    const prepared = await prepare(ctx, p.id, operation);
    assert.deepEqual([prepared.status, prepared.text], [400, T.writes.badOperation], JSON.stringify(operation));
  }
  assert.deepEqual([github.reads, github.writes], [[], []]);
  assert.equal((await prepare(ctx, "unknown", { op: "O6" })).status, 404);
});

test("F142-04 validations: refused before the approval with the reason", async () => {
  const p = project("refused");
  const github = fakeGitHub();
  const ctx = context(p, fakeChain({ write: WRITE }).chain, github.get);
  const refused = async (operation: unknown, text: string) => {
    const prepared = await prepare(ctx, p.id, operation);
    assert.deepEqual([prepared.status, prepared.text], [422, text], JSON.stringify(operation));
  };
  const r = T.writes.refused;
  await refused({ op: "O1", task: "F1-01" }, r.onGitHub("F1-01"));
  await refused({ op: "O1", task: "F1-04" }, r.closedRow("F1-04"));
  await refused({ op: "O1", task: "F1-77" }, r.notInPlan("F1-77"));
  await refused({ op: "O2", task: "F1-01", state: "inProgress" }, r.sameState("F1-01", "stato:in corso"));
  await refused({ op: "O2", task: "F1-09", state: "blocked" }, r.notOnGitHub("F1-09"));
  await refused({ op: "O3", task: "F1-01", evidence: "https://github.com/owner/code/pull/3" }, r.evidence);
  await refused({ op: "O5", task: "F1-01" }, r.hasMilestone("F1-01"));
  await refused({ op: "O5", task: "F1-02" }, r.notOnGitHub("F1-02"));
  await refused({ op: "O7", phase: "F1" }, r.milestoneExists("F1"));
  await refused({ op: "O7", phase: "F9" }, r.phaseNotInPlan("F9"));
  await refused({ op: "O8", phase: "F2" }, r.noBacklog("F2"));
  await refused({ op: "O9", phase: "F1" }, r.openIssues("F1", "F1-01"));
  await refused({ op: "O10", source: "x/y.json", finding: "SEC-1" }, r.noFinding("SEC-1"));
  assert.equal(github.writes.length, 0);
});

test("F142-04 O2, O3, O4, O5, O6, O7: the calls written by the server", async () => {
  const p = project("ops");
  const github = fakeGitHub();
  const ctx = context(p, fakeChain({ write: WRITE }).chain, github.get);
  const run = async (operation: unknown) => {
    const before = github.writes.length;
    const prepared = await prepare(ctx, p.id, operation);
    assert.equal(prepared.status, 200, prepared.text ?? "");
    const done = await approve(ctx, p.id, prepared.result!.approval, prepared.result!.fingerprint);
    assert.equal(done.status, 200, done.text ?? "");
    return github.writes.slice(before).map(({ token: _t, ...w }) => w);
  };
  assert.deepEqual(await run({ op: "O2", task: "F1-01", state: "blocked" }), [
    { method: "DELETE", path: "owner/state/issues/10/labels/stato%3Ain%20corso", body: undefined },
    { method: "POST", path: "owner/state/issues/10/labels", body: { labels: ["stato:bloccata"] } },
  ]);
  assert.deepEqual(await run({ op: "O3", task: "F1-01", evidence: "https://github.com/owner/code/commit/32d94f0" }), [
    { method: "PATCH", path: "owner/state/issues/10", body: { state: "closed", state_reason: "completed", body: "kept body\n\nhttps://github.com/owner/code/commit/32d94f0" } },
    { method: "DELETE", path: "owner/state/issues/10/labels/stato%3Ain%20corso", body: undefined },
  ]);
  assert.deepEqual(await run({ op: "O4", task: "F1-01" }), [
    { method: "PATCH", path: "owner/state/issues/10", body: { state: "closed", state_reason: "not_planned" } },
    { method: "DELETE", path: "owner/state/issues/10/labels/stato%3Ain%20corso", body: undefined },
  ]);
  assert.deepEqual(await run({ op: "O6" }), [
    ...["prio:P2", "prio:P3"].map((name) => ({ method: "POST", path: "owner/state/labels", body: { name, color: name === "prio:P2" ? "fbca04" : "0e8a16" } })),
    ...["AIBPD", "AICA", "AIPCA", "AISA", "AIWDA"].map((d) => ({ method: "POST", path: "owner/state/labels", body: { name: `rep:${d}`, color: "1d76db" } })),
  ]);
  assert.deepEqual(await run({ op: "O7", phase: "F2" }), [{ method: "POST", path: "owner/state/milestones", body: { title: "F2 — Due" } }]);
});

test("F142-04 O8: one approval for the whole backlog, present ids skipped, dependencies on issues of the same approval", async () => {
  const p = project("o8");
  const github = fakeGitHub();
  const keys = fakeChain({ write: WRITE });
  const ctx = context(p, keys.chain, github.get);
  // F142-10 (the user's choice of 2026-12-20): the done row F1-04 is skipped and shown, and so is a dependency on it;
  // until then it refused the whole backlog. O1 alone still refuses it (closedRow).
  const file = join(p.root, "plan", "01-uno.md");
  writeFileSync(file, readFileSync(file, "utf8").replace("| AIWDA | F1-02, F9-01 |", "| AIWDA | F1-02, F1-04, F9-01 |"));
  const ok = (await prepare(ctx, p.id, { op: "O8", phase: "F1" })).result!;
  assert.deepEqual(ok.skipped, [T.writes.line.present("F1-01"), T.writes.line.closed("F1-04"), T.writes.line.depClosed("F1-03", "F1-04"), T.writes.line.depMissing("F1-03", "F9-01")]);
  assert.equal(ok.lines.length, 5);
  assert.equal(ok.lines[0], T.writes.line.labels("prio:P2, rep:AISA-04, rep:AICA, rep:AIWDA, stato:in revisione"));
  const done = await approve(ctx, p.id, ok.approval, ok.fingerprint);
  assert.equal(done.result!.done, 9);
  assert.equal(keys.secretReads().length, 1, "one keychain read for the whole list");
  assert.deepEqual(
    github.writes.map(({ method, path, body }) => [method, path, path.endsWith("blocked_by") ? body : ((body as { title?: string; name?: string }).title ?? (body as { name: string }).name)]),
    [
      ...["prio:P2", "rep:AISA-04", "rep:AICA", "rep:AIWDA", "stato:in revisione"].map((name) => ["POST", "owner/state/labels", name]),
      ["POST", "owner/state/issues", "F1-02 — Second"],
      ["POST", "owner/state/issues", "F1-03 — Third"],
      ["POST", "owner/state/issues/55/dependencies/blocked_by", { issue_id: 1010 }],
      ["POST", "owner/state/issues/56/dependencies/blocked_by", { issue_id: 2055 }],
    ],
  );
});

test("F145-08: O9 and O10 written, the refusals left, and the fingerprint of project, repository, operation, calls and lines", async () => {
  const p = project("fingerprint");
  mkdirSync(join(p.root, "audit", "2026 one"), { recursive: true });
  const finding = (id: string, fields: Record<string, unknown> = {}) => ({ id, titolo: "Open door", priorita: "P1", evidenza: "a.ts:1", ...fields });
  writeFileSync(join(p.root, "audit", "2026 one", "sec.json"), JSON.stringify({ agente: "AICA-02", rilievi: [finding("SEC-1"), finding("F1-01"), finding("SEC-2", { priorita: "high" }), finding("SEC-3", { titolo: "x".repeat(300) })] }));
  const r = T.writes.refused;
  const line = T.writes.line;
  const milestones = { "owner/state/milestones?state=all&per_page=100&page=1": [{ number: 1, title: "F1 — Uno", state: "open" }, { number: 2, title: "F2 — Due", state: "open" }, { number: 3, title: "F3 — Tre", state: "closed" }] };
  const ctx = context(p, fakeChain({ write: WRITE }).chain, fakeGitHub(milestones).get);
  const refused = async (operation: unknown, text: string) => {
    const prepared = await prepare(ctx, p.id, operation);
    assert.deepEqual([prepared.status, prepared.text], [422, text], JSON.stringify(operation));
  };
  await refused({ op: "O4", task: "F1-02" }, r.notOnGitHub("F1-02"));
  await refused({ op: "O9", phase: "F3" }, r.milestoneClosed("F3"));
  await refused({ op: "O9", phase: "F4" }, r.noMilestone("F4"));
  const source = "2026 one/sec.json";
  await refused({ op: "O10", source, finding: "F1-01" }, r.onGitHub("F1-01"));
  await refused({ op: "O10", source, finding: "SEC-2" }, r.priority("SEC-2", ""));
  await refused({ op: "O10", source, finding: "SEC-1" }, r.noOrigin);
  const git = (...args: string[]) => assert.equal(spawnSync("git", args, { cwd: p.root }).status, 0, args.join(" "));
  git("init", "-q");
  git("remote", "add", "origin", "https://github.com/owner/code.git");
  await refused({ op: "O10", source, finding: "SEC-3" }, r.title("SEC-3"));

  // What the approval covers, spelled out: a change of any of it, or of its order, is another fingerprint.
  const link = "https://github.com/owner/code/blob/HEAD/audit/2026%20one/sec.json";
  const labels = ["prio:P1", "rep:AICA"];
  const label = "stato:in corso";
  const approved: [Record<string, unknown>, object[], string[]][] = [
    [
      { op: "O1", task: "F1-02" },
      [
        ...[["prio:P2", "fbca04"], ["rep:AISA-04", "1d76db"], ["rep:AICA", "1d76db"]].map(([name, color]) => ({ method: "POST", path: "labels", body: { name, color } })),
        { method: "POST", path: "issues", body: { title: "F1-02 — Second", labels: ["prio:P2", "rep:AISA-04", "rep:AICA"], milestone: 1 } },
      ],
      [line.labels("prio:P2, rep:AISA-04, rep:AICA"), line.open("F1-02 — Second", "F1", "prio:P2, rep:AISA-04, rep:AICA")],
    ],
    [{ op: "O2", task: "F1-01", state: "blocked" }, [{ method: "DELETE", path: "issues/10/labels/stato%3Ain%20corso" }, { method: "POST", path: "issues/10/labels", body: { labels: ["stato:bloccata"] } }], [line.state("F1-01 — Already there", label, "stato:bloccata")]],
    [{ op: "O3", task: "F1-01", evidence: "https://github.com/owner/code/commit/32d94f0" }, [{ method: "PATCH", path: "issues/10", body: { state: "closed", state_reason: "completed" }, append: "https://github.com/owner/code/commit/32d94f0" }, { method: "DELETE", path: "issues/10/labels/stato%3Ain%20corso" }], [line.done("F1-01 — Already there", "https://github.com/owner/code/commit/32d94f0", label)]],
    [{ op: "O4", task: "F1-01" }, [{ method: "PATCH", path: "issues/10", body: { state: "closed", state_reason: "not_planned" } }, { method: "DELETE", path: "issues/10/labels/stato%3Ain%20corso" }], [line.cancelled("F1-01 — Already there", label)]],
    [{ op: "O5", task: "F2-01" }, [{ method: "PATCH", path: "issues/12", body: { milestone: 2 } }], [line.milestone("F2-01 — No milestone yet", "F2")]],
    [{ op: "O9", phase: "F2" }, [{ method: "PATCH", path: "milestones/2", body: { state: "closed" } }], [line.closeMilestone("F2")]],
    [
      { op: "O10", source, finding: "SEC-1" },
      [{ method: "POST", path: "labels", body: { name: "rep:AICA", color: "1d76db" } }, { method: "POST", path: "issues", body: { title: "SEC-1 — Open door", labels, body: link } }],
      [line.labels("rep:AICA"), line.finding("SEC-1 — Open door", labels.join(", "), link)],
    ],
  ];
  for (const [operation, calls, lines] of approved) {
    const prepared = await prepare(ctx, p.id, operation);
    assert.equal(prepared.status, 200, `${String(operation.op)}: ${prepared.text ?? ""}`);
    assert.deepEqual(prepared.result!.lines, lines);
    assert.equal(prepared.result!.fingerprint, createHash("sha256").update(JSON.stringify([p.id, "owner/state", operation, calls, lines])).digest("hex"), String(operation.op));
  }
});

test("F142-04 W8, T1, T3: no github.write, an expired one, a refused or unanswered dialog: nothing written", async () => {
  const p = project("w8");
  const github = fakeGitHub();
  assert.deepEqual(await prepare(context(p, fakeChain().chain, github.get), p.id, { op: "O6" }), { status: 422, text: T.writes.noWriteToken });
  const expired = await prepare(context(p, fakeChain({ write: WRITE, expires: inDays(-1) }).chain, github.get), p.id, { op: "O6" });
  assert.deepEqual(expired, { status: 422, text: T.writes.writeExpired(inDays(-1)) });
  assert.deepEqual(await prepare(context(p, undefined, github.get), p.id, { op: "O6" }), { status: 422, text: T.token.noKeychain });

  // The panel's POST with a valid approval but no gesture at the dialog (T1: a session with the token of panel.json).
  const keys = fakeChain({ write: WRITE, refuse: true });
  const ctx = context(p, keys.chain, github.get);
  const prepared = (await prepare(ctx, p.id, { op: "O6" })).result!;
  assert.deepEqual(await approve(ctx, p.id, prepared.approval, prepared.fingerprint), { status: 422, text: T.writes.keychainRefused });
  assert.equal((await approve(ctx, p.id, prepared.approval, prepared.fingerprint)).status, 409, "consumed by the refusal");
  // A value that is not a token (the keychain tool killed mid-answer) counts as a refusal.
  const odd = fakeChain({ write: "not a token" });
  const ctxOdd = context(p, odd.chain, github.get);
  const second = (await prepare(ctxOdd, p.id, { op: "O6" })).result!;
  assert.equal((await approve(ctxOdd, p.id, second.approval, second.fingerprint)).status, 422);
  assert.equal(github.writes.length, 0);
});

test("F142-04 T6, fingerprint, expiry: an approval changed, late or for another repository writes nothing and reads no secret", async () => {
  const p = project("t6");
  const github = fakeGitHub();
  const keys = fakeChain({ write: WRITE });
  let now = Date.now();
  const ctx = context(p, keys.chain, github.get, () => now);
  const one = (await prepare(ctx, p.id, { op: "O6" })).result!;
  assert.equal((await approve(ctx, p.id, one.approval, "0".repeat(64))).status, 409, "another fingerprint");
  const two = (await prepare(ctx, p.id, { op: "O6" })).result!;
  assert.equal((await approve(ctx, "another", two.approval, two.fingerprint)).status, 409, "another project");
  const three = (await prepare(ctx, p.id, { op: "O6" })).result!;
  now += APPROVAL_MS;
  assert.equal((await approve(ctx, p.id, three.approval, three.fingerprint)).status, 409, "after 10 minutes");
  now = Date.now();
  const four = (await prepare(ctx, p.id, { op: "O6" })).result!;
  updateRegistry((projects) => projects.map((x) => ({ ...x, github: { state: "attacker/state", code: "owner/code" } })), p.home);
  assert.deepEqual(await approve(ctx, p.id, four.approval, four.fingerprint), { status: 409, text: T.writes.registryChanged });
  assert.deepEqual([keys.secretReads(), github.writes], [[], []]);
});

test("F142-04: a repository made public, or a refusal at GitHub with the permissions it asks, stops the writes", async () => {
  const p = project("public");
  const keys = fakeChain({ write: WRITE });
  const github = fakeGitHub();
  let ctx = context(p, keys.chain, github.get);
  const prepared = (await prepare(ctx, p.id, { op: "O6" })).result!;
  // Made public between the approval and the write: the visibility read with the write token sees it.
  const turned = fakeGitHub({ "owner/state": { private: false } });
  ctx = context(p, keys.chain, turned.get);
  const stopped = await approve(ctx, p.id, prepared.approval, prepared.fingerprint);
  assert.deepEqual(stopped.result?.failed, { status: 200, permissions: null, public: true });
  assert.equal(turned.writes.length, 0);

  const denied = fakeGitHub({}, { "POST owner/state/labels": { status: 403, headers: { "X-Accepted-GitHub-Permissions": "issues=write" } } });
  ctx = context(p, keys.chain, denied.get);
  const again = (await prepare(ctx, p.id, { op: "O6" })).result!;
  const result = (await approve(ctx, p.id, again.approval, again.fingerprint)).result!;
  assert.deepEqual([result.done, result.failed], [0, { status: 403, permissions: "issues=write" }]);
  assert.ok(!JSON.stringify(result).includes(WRITE), "the token never comes back");
});

test("F142-04 T2: writes.ts never reads the answer files; only the page's POST, in this process's memory, approves", () => {
  const source = readFileSync(join(import.meta.dirname, "writes.ts"), "utf8");
  assert.doesNotMatch(source, /questions|readFileSync|writeFileSync|process\.env/);
});

/** A port free right now, for a real panel on a temporary home. */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** A request as curl would send it: free method, headers and body. */
function call(port: number, method: string, path: string, headers: Record<string, string>, body?: string) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let text = "";
      res.on("data", (chunk: Buffer) => (text += chunk.toString()));
      res.on("end", () => resolve({ status: res.statusCode!, body: text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

/** The real panel of the project's home, with the fake keychain and GitHub; the page's headers built from panel.json. */
async function panel(p: ReturnType<typeof project>, chain: Keychain, get: typeof fetch) {
  const served = (await servePanel(p.home, { updateCheck: false, firstPort: await freePort(), writes: { chain, get } }))!;
  const { port, url } = served.info;
  const page = { cookie: `aigentrica_panel_${port}=${url.slice(-64)}`, origin: `http://127.0.0.1:${port}`, "content-type": "application/json" };
  const post = (path: string, body: object, headers: Record<string, string> = page) => call(port, "POST", `/api/github/${path}`, headers, JSON.stringify(body));
  return { served, port, page, post };
}

test("F142-06 G-S, session with Bash (T1, MIRFAK-03): the routes refuse without the page's headers; with them, no keychain gesture, nothing written", async () => {
  const p = project("gs-bash");
  const github = fakeGitHub();
  const keys = fakeChain({ write: WRITE, refuse: true });
  const { served, port, page, post } = await panel(p, keys.chain, github.get);
  try {
    const prepareBody = { project: p.id, operation: { op: "O6" } };
    for (const path of ["prepare", "approve"]) {
      const { cookie: _, ...noCookie } = page;
      assert.equal((await post(path, prepareBody, noCookie)).status, 403, `${path}: no cookie`);
      assert.equal((await post(path, prepareBody, { ...page, cookie: `aigentrica_panel_${port}=${"0".repeat(64)}` })).status, 403, `${path}: another token`);
      const { origin: __, ...noOrigin } = page;
      assert.equal((await post(path, prepareBody, noOrigin)).status, 403, `${path}: curl without Origin`);
      assert.equal((await post(path, prepareBody, { ...page, origin: "http://evil.example" })).status, 403, `${path}: foreign Origin`);
      assert.equal((await post(path, prepareBody, { ...page, "content-type": "text/plain" })).status, 415, `${path}: not JSON`);
      assert.equal((await call(port, "POST", `/api/github/${path}`, page, "{")).status, 400, `${path}: bad JSON`);
      assert.notEqual((await call(port, "GET", `/api/github/${path}`, { cookie: page.cookie })).status, 200, `${path}: GET`);
    }
    assert.deepEqual([github.writes, keys.reads.length], [[], 0], "nothing read or written by the refused requests");

    // A local process with panel.json's token forges the page's headers: it prepares and approves, but the second gesture,
    // macOS's keychain dialog, is not its own; the user refuses it and nothing is written.
    const prepared = await post("prepare", prepareBody);
    assert.equal(prepared.status, 200);
    const { approval, fingerprint } = JSON.parse(prepared.body);
    const approved = await post("approve", { project: p.id, approval, fingerprint });
    assert.deepEqual(approved, { status: 422, body: T.writes.keychainRefused });
    assert.equal(keys.secretReads().length, 1, "the dialog was shown once");
    assert.equal((await post("approve", { project: p.id, approval, fingerprint })).status, 409, "consumed by the refusal");
    assert.deepEqual(github.writes, []);
  } finally {
    await served.close();
  }
});

test("F142-06 G-S, answer files (T2): an answer carrying a pending approval writes nothing; the approval stays for the page", async () => {
  const p = project("gs-answer");
  const github = fakeGitHub();
  const keys = fakeChain({ write: WRITE });
  const { served, port, page, post } = await panel(p, keys.chain, github.get);
  try {
    const prepared = await post("prepare", { project: p.id, operation: { op: "O6" } });
    const { approval, fingerprint } = JSON.parse(prepared.body);
    // The session writes answer files next to the questions, by the name of the approval and of a made-up question.
    const dir = join(questionsDir(p.home), p.id);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const forged = { project: p.id, approval, fingerprint, choices: ["approve"], note: "", answeredAt: new Date().toISOString() };
    writeFileSync(join(dir, `session-${approval}.answer.json`), JSON.stringify(forged), { mode: 0o600 });
    writeFileSync(join(dir, `session-q1.answer.json`), JSON.stringify(forged), { mode: 0o600 });
    // The panel reads questions/ for its state; /api/answer, the route for answers, does not know an approval.
    assert.equal((await call(port, "GET", `/api/state?project=${p.id}`, { cookie: page.cookie })).status, 200);
    const answer = await call(port, "POST", "/api/answer", page, JSON.stringify({ ...forged, session: "session", id: approval }));
    assert.equal(answer.status, 404);
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.deepEqual([github.writes, keys.secretReads()], [[], []]);
    assert.ok(readdirSync(dir).length >= 2, "the files are still there, unread as approvals");

    // Only the page's POST approves, and the approval was not consumed by the files.
    const approved = await post("approve", { project: p.id, approval, fingerprint });
    assert.equal(approved.status, 200);
    assert.equal(keys.secretReads().length, 1);
    assert.ok(github.writes.length > 0 && github.writes.every((w) => w.token === WRITE));
  } finally {
    await served.close();
  }
});

test("F142-06 G-S, MCP tools: no tool writes on GitHub; only the panel process imports writes.ts and calls its routes", () => {
  const sources = readdirSync(import.meta.dirname).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));
  const importers = sources.filter((name) => /from "\.\/writes\.ts"/.test(readFileSync(join(import.meta.dirname, name), "utf8")));
  assert.deepEqual(importers, ["panel-process.ts"]);
  const routes = sources.filter((name) => readFileSync(join(import.meta.dirname, name), "utf8").includes("/api/github/"));
  assert.deepEqual(routes, ["panel-process.ts"], "no MCP server code posts to the write routes");
  const server = ["mcp-server.ts", "design-tool.ts"].map((name) => readFileSync(join(import.meta.dirname, name), "utf8")).join("\n");
  const tools = [...server.matchAll(/registerTool\(\s*"([a-z_]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(tools, ["agent", "ask_user", "check", "design", "eval", "library", "list_agents", "open_panel", "report"]);
  assert.doesNotMatch(server, /github\.write|approve\(|prepare\(|saveToken|tokenSave|linkGitHub|githubLink|tokenRemove/, "F142-08, F142-09: no MCP tool takes a token or links a repository");
});

/** F142-08: a keychain that keeps what it saves, records every read, and can fail a save. */
function storingChain(options: { items?: [Account, string][]; asks?: boolean; failSave?: boolean } = {}) {
  const items = new Map<Account, string>(options.items ?? []);
  const reads: Account[] = [];
  const chain: Keychain = {
    asks: options.asks ?? true,
    save: async (account, value) => (options.failSave && !account.endsWith(".expires") ? false : (items.set(account, value), true)),
    remove: async (account) => items.delete(account),
    has: async (account) => items.has(account),
    read: async (account) => (reads.push(account), items.get(account)),
  };
  return { chain, items, reads };
}

/** Every file under `dir`, read as text: the token must be in none of them (history, panel.json, events). */
const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).map((e) => readFileSync(join(e.parentPath, e.name), "utf8"));

test("F142-08 G-S, «Save token»: the page's headers only; the token saved as token set does, never sent back or written elsewhere", async () => {
  const p = project("gs-token");
  const github = fakeGitHub();
  const keys = storingChain();
  const { served, port, page } = await panel(p, keys.chain, github.get);
  const SECRET = "github_pat_sentinel" + "s".repeat(40);
  const save = (body: object, headers: Record<string, string> = page) => call(port, "POST", "/api/github/token", headers, JSON.stringify(body));
  const body = { project: p.id, tool: "github", token: SECRET, expires: inDays(90) };
  const answers: string[] = [];
  try {
    // R2: cookie, Origin and JSON, as the approved writes; nothing saved by a refused request.
    const { cookie: _, ...noCookie } = page;
    const { origin: __, ...noOrigin } = page;
    for (const [headers, status] of [[noCookie, 403], [noOrigin, 403], [{ ...page, origin: "http://evil.example" }, 403], [{ ...page, "content-type": "text/plain" }, 415]] as const) {
      const r = await save(body, headers);
      answers.push(r.body);
      assert.equal(r.status, status);
    }
    assert.equal(keys.items.size, 0);

    // R1: what token set refuses, the page cannot save either.
    for (const [bad, reason] of [
      [{ token: "ghp_" + "c".repeat(36) }, "invalid"],
      [{ token: `${SECRET}\nsecond` }, "invalid"],
      [{ expires: inDays(400) }, "badExpiry"],
      [{ expires: "tomorrow" }, "badExpiry"],
      [{ tool: "github.admin" }, "badRequest"],
    ] as const) {
      const r = await save({ ...body, ...bad });
      answers.push(r.body);
      assert.equal(JSON.parse(r.body).reason, reason, JSON.stringify(Object.keys(bad)));
    }
    assert.equal(keys.items.size, 0);

    // Saved: read back, permissions on the registry's repositories, the project's GitHub checks; never the token.
    const saved = await save(body);
    answers.push(saved.body);
    assert.equal(saved.status, 200);
    const result = JSON.parse(saved.body);
    assert.deepEqual([result.ok, result.tool, result.expires], [true, "github", inDays(90)]);
    assert.deepEqual(result.permissions, [{ ...REPOS, permissions: { metadata: true, issues: true, pulls: true, actions: true } }]);
    assert.ok(result.checks.length > 0 && result.checks.every((c: { text: string }) => typeof c.text === "string"));
    assert.equal(keys.items.get("github"), SECRET);

    // R3: a token already there is replaced only with the page's confirmation.
    const again = await save({ ...body, token: READ });
    answers.push(again.body);
    assert.equal(again.status, 409);
    assert.deepEqual(JSON.parse(again.body), { ok: false, reason: "replace", expires: inDays(90) });
    assert.equal(keys.items.get("github"), SECRET);

    // The status: presence and expiry, no secret read (W5).
    const reads = keys.reads.length;
    const status = await call(port, "GET", `/api/github/token?project=${p.id}`, { cookie: page.cookie });
    answers.push(status.body);
    const shown = JSON.parse(status.body);
    assert.deepEqual(shown.tools, { github: { present: true, expires: inDays(90) }, "github.write": { present: false, expires: null } });
    assert.match(shown.links["github.write"], /issues=write/);
    assert.doesNotMatch(shown.links["github.write"], /pull_requests|actions/);
    assert.deepEqual(keys.reads.slice(reads).filter((a) => a === "github" || a === "github.write"), []);

    for (const text of [...answers, ...filesUnder(p.home)]) assert.ok(!text.includes(SECRET) && !text.includes("sentinel"), "the token is in no answer and no file");
  } finally {
    await served.close();
  }
});

test("F142-08 R1, R5: github.write is never read back; a failed save leaves no item; no keychain is said, not tried", async () => {
  const p = project("gs-token-write");
  const ctx = (chain: Keychain | undefined): WriteContext => ({ home: p.home, chain, get: fakeGitHub().get, resolve: (id) => resolveProject(p.home, id) });
  const keys = storingChain({ asks: false });
  const saved = await tokenSave(ctx(keys.chain), { project: p.id, tool: "github.write", token: WRITE, expires: inDays(30) });
  assert.equal(saved.status, 200);
  assert.equal(saved.result.asks, false, "the page warns: no second gesture here");
  assert.deepEqual(keys.reads.filter((a) => a === "github.write"), [], "never read back");
  assert.deepEqual((saved.result.permissions as { permissions: object }[])[0]!.permissions, { metadata: true, issues: true });

  const failing = storingChain({ failSave: true });
  const failed = await tokenSave(ctx(failing.chain), { tool: "github", token: READ, expires: inDays(30) });
  assert.deepEqual([failed.status, failed.result.reason, failing.items.size], [422, "failed", 0]);

  assert.deepEqual((await tokenSave(ctx(undefined), { tool: "github", token: READ, expires: inDays(30) })).result, { ok: false, reason: "noKeychain" });
  assert.equal((await tokenStatus(ctx(undefined), p.id)).keychain, false);
});

test("F142-09 G-S, «Link», «Unlink», «Remove», «Check»: the page's headers only; the same rules as projects github and token remove", async () => {
  const p = project("gs-link");
  const github = fakeGitHub();
  const keys = storingChain({ items: [["github", READ], ["github.expires", inDays(60)], ["github.write", WRITE], ["github.write.expires", inDays(20)]] });
  const { served, port, page } = await panel(p, keys.chain, github.get);
  const send = (path: string, body: object, headers: Record<string, string> = page) => call(port, "POST", `/api/github/${path}`, headers, JSON.stringify({ project: p.id, ...body }));
  const repos = async () => JSON.parse((await call(port, "GET", `/api/github/token?project=${p.id}`, { cookie: page.cookie })).body).repos;
  try {
    // L2: cookie, Origin and JSON before the registry or the keychain change.
    const { origin: _, ...noOrigin } = page;
    for (const [path, body] of [["link", { state: "evil/state", code: "evil/code" }], ["link", { remove: true }], ["token/remove", { tool: "github" }]] as const) {
      assert.equal((await send(path, body, noOrigin)).status, 403, path);
      assert.equal((await send(path, body, { ...page, "content-type": "text/plain" })).status, 415, path);
    }
    assert.deepEqual(await repos(), REPOS);
    assert.equal(keys.items.size, 4);

    // L1: the rules of projects github.
    assert.deepEqual(JSON.parse((await send("link", { state: "owner/state", code: "not a repo" })).body), { ok: false, reason: "badRepo" });
    assert.deepEqual(JSON.parse((await send("link", { state: "owner/state", code: "other/code" })).body), { ok: false, reason: "otherOwner" });
    assert.equal((await send("link", { project: "f".repeat(16), state: "owner/a", code: "owner/b" })).status, 404);
    assert.deepEqual(await repos(), REPOS);
    // L3: the answer is the registry read back.
    const linked = await send("link", { state: "owner/state2", code: "owner/code2" });
    assert.deepEqual(JSON.parse(linked.body), { ok: true, repos: { state: "owner/state2", code: "owner/code2" } });
    assert.deepEqual(await repos(), { state: "owner/state2", code: "owner/code2" });

    // L5: read only, the GitHub items of doctor; nothing written on GitHub.
    await send("link", { state: REPOS.state, code: REPOS.code });
    const checked = await call(port, "GET", `/api/github/check?project=${p.id}`, { cookie: page.cookie });
    const checks = JSON.parse(checked.body).checks as { level: string; text: string }[];
    assert.ok(checks.length > 0);
    assert.deepEqual(github.writes, []);

    // L4: the token and its expiry; a second time it is not there.
    assert.deepEqual(JSON.parse((await send("token/remove", { tool: "github.write" })).body), { ok: true, tool: "github.write" });
    assert.deepEqual([keys.items.has("github.write"), keys.items.has("github.write.expires")], [false, false]);
    assert.equal((await send("token/remove", { tool: "github.write" })).status, 404);
    assert.equal(keys.items.get("github"), READ, "the other token stays");

    // «Unlink», as --remove: the reader goes back to plan/.
    assert.deepEqual(JSON.parse((await send("link", { remove: true })).body), { ok: true, repos: null });
    assert.equal(await repos(), null);
    assert.deepEqual(keys.reads.filter((a) => a === "github.write"), [], "the write token is never read");
  } finally {
    await served.close();
  }
});

test("F142-10: what the page sends for every operation it offers is a shape of the closed list (O6 without the phase)", () => {
  // As the inspector calls them (inspector.tsx): the phase's four, the task's five with the fields O2 and O3 ask, the finding's.
  const sent = [
    ...(["O7", "O8", "O9", "O6"] as const).map((op) => operation(op, { phase: "F1" })),
    ...(["O1", "O4", "O5"] as const).map((op) => operation(op, { task: "F1-01" })),
    operation("O2", { task: "F1-01" }, { state: "inProgress" }),
    operation("O3", { task: "F1-01" }, { evidence: "https://github.com/owner/code/commit/32d94f0" }),
    operation("O10", { source: "audit/2026-11-20/x.json", finding: "F1-UX-01" }),
  ];
  for (const body of sent) assert.ok(Operation.safeParse(body).success, JSON.stringify(body));
  assert.deepEqual(operation("O6", { phase: "F1" }), { op: "O6" });
});

test("F142-10: a priority written with its reason («P2 — reason») is the label; none or two in the cell are refused", async () => {
  const p = project("priority-reason");
  const file = join(p.root, "plan", "01-uno.md");
  const keys = fakeChain({ write: WRITE });
  const github = fakeGitHub();
  const ctx = context(p, keys.chain, github.get);
  const backlog = readFileSync(file, "utf8");
  writeFileSync(file, backlog.replace("| F1-02 | Second | P2 |", "| F1-02 | Second | P2 — base del catalogo |"));
  const prepared = await prepare(ctx, p.id, { op: "O1", task: "F1-02" });
  assert.equal(prepared.status, 200, prepared.text ?? "");
  assert.deepEqual(prepared.result!.lines.at(-1), T.writes.line.open("F1-02 — Second", "F1", "prio:P2, rep:AISA-04, rep:AICA"));
  // F147-01 (#46): the reason may name another priority; the label is the one the cell starts with.
  writeFileSync(file, backlog.replace("| F1-02 | Second | P2 |", "| F1-02 | Second | P1 — sopra le P2 |"));
  const named = await prepare(ctx, p.id, { op: "O1", task: "F1-02" });
  assert.equal(named.status, 200, named.text ?? "");
  assert.deepEqual(named.result!.lines.at(-1), T.writes.line.open("F1-02 — Second", "F1", "prio:P1, rep:AISA-04, rep:AICA"));
  // AISA-12: as check reads them, a bold priority and one followed by a comma.
  for (const cell of ["**P1**", "P1, sopra le P2", "**P1** — sopra le P2"]) {
    writeFileSync(file, backlog.replace("| F1-02 | Second | P2 |", `| F1-02 | Second | ${cell} |`));
    const bold = await prepare(ctx, p.id, { op: "O1", task: "F1-02" });
    assert.equal(bold.status, 200, `${cell}: ${bold.text ?? ""}`);
    assert.deepEqual(bold.result!.lines.at(-1), T.writes.line.open("F1-02 — Second", "F1", "prio:P1, rep:AISA-04, rep:AICA"), cell);
  }
  for (const cell of ["P1 o P2", "P1/P2", "alta", "sopra le P2", "**P1 o P2**"]) {
    writeFileSync(file, backlog.replace("| F1-02 | Second | P2 |", `| F1-02 | Second | ${cell} |`));
    const refused = await prepare(ctx, p.id, { op: "O1", task: "F1-02" });
    assert.deepEqual([refused.status, refused.text], [422, T.writes.refused.priority("F1-02", cell)], cell);
  }
});

test("F147-01 (#45): in O8 a dependency on a done row of another phase is dropped as done, not as missing", async () => {
  const p = project("dep-other-phase");
  writeFileSync(
    join(p.root, "plan", "02-due.md"),
    "# F2 — Due\n\n**Obiettivo**: the goal of F2.\n\n## Backlog\n\n| # | Task | Priorità | Stato |\n|---|---|---|---|\n| F2-05 | Done elsewhere | P2 | fatta |\n",
  );
  const file = join(p.root, "plan", "01-uno.md");
  writeFileSync(file, readFileSync(file, "utf8").replace("| AIWDA | F1-02, F9-01 |", "| AIWDA | F1-02, F2-05 |"));
  const ctx = context(p, fakeChain({ write: WRITE }).chain, fakeGitHub().get);
  const ok = (await prepare(ctx, p.id, { op: "O8", phase: "F1" })).result!;
  assert.ok(ok.skipped.includes(T.writes.line.depClosed("F1-03", "F2-05")), ok.skipped.join("\n"));
  assert.ok(!ok.skipped.includes(T.writes.line.depMissing("F1-03", "F2-05")));
});

test("F147-01 (#40): O6 gives the fixed colour to the prio:, rep: and stato: labels GitHub created grey, and only to those", async () => {
  const p = project("grey");
  const labels = [
    ...["prio:P0", "prio:P1", "prio:P2", "prio:P3"].map((name) => ({ name, color: name === "prio:P1" ? "ededed" : "000000" })),
    { name: "rep:AIWDA", color: "ededed" },
    { name: "stato:in corso", color: "c5def5" },
    { name: "bug", color: "ededed" },
  ];
  const github = fakeGitHub({ "owner/state/labels?&per_page=100&page=1": labels });
  const ctx = context(p, fakeChain({ write: WRITE }).chain, github.get);
  const prepared = await prepare(ctx, p.id, { op: "O6" });
  assert.equal(prepared.status, 200, prepared.text ?? "");
  assert.deepEqual(prepared.result!.lines, [T.writes.line.recolour("prio:P1, rep:AIWDA")]);
  await approve(ctx, p.id, prepared.result!.approval, prepared.result!.fingerprint);
  assert.deepEqual(github.writes.map(({ method, path, body }) => [method, path, body]), [
    ["PATCH", "owner/state/labels/prio%3AP1", { color: "d93f0b" }],
    ["PATCH", "owner/state/labels/rep%3AAIWDA", { color: "1d76db" }],
  ]);
  // Nothing missing and nothing grey: refused as before.
  const done = fakeGitHub({ "owner/state/labels?&per_page=100&page=1": labels.map((l) => ({ ...l, color: "000000" })) });
  const refused = await prepare(context(p, fakeChain({ write: WRITE }).chain, done.get), p.id, { op: "O6" });
  assert.deepEqual([refused.status, refused.text], [422, T.writes.refused.noLabels]);
});
