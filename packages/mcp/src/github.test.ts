// GitHub reader of the state (F141-04) against a fake GitHub: no network, no real keychain, no real registry. Made-up
// repositories and titles only.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Keychain } from "./credentials.ts";
import { configured, localState, MAX_CALLS, readGitHubState, resolveState, Unavailable } from "./github.ts";
import { projectKey } from "./history.ts";
import { readCodeLink } from "./project.ts";
import { updateRegistry } from "./projects.ts";
import { T } from "./texts/index.ts";

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-github-")));
after(() => rmSync(temp, { recursive: true, force: true }));
const SECRET = "github_pat_test" + "x".repeat(40);
const REPOS = { state: "owner/state", code: "owner/code" };
const BODY_SECRET = "a body that must never be kept";

/** A project folder whose plan/ holds the phase documents (no backlog), F1 open and F2 completed. */
function project(name: string) {
  const root = join(temp, name);
  mkdirSync(join(root, "plan"), { recursive: true });
  writeFileSync(
    join(root, "plan", "README.md"),
    "# Plan\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n| F1 | [01-uno.md](01-uno.md) | Uno | in corso |\n| F2 | [02-due.md](02-due.md) | Due | completata |\n",
  );
  writeFileSync(join(root, "plan", "01-uno.md"), "# F1 — Uno\n\n**Obiettivo**: the goal of F1.\n\n## Criteri di accettazione\n\n- first criterion\n");
  writeFileSync(join(root, "plan", "02-due.md"), "# F2 — Due\n\n**Obiettivo**: the goal of F2.\n");
  return root;
}

const issue = (number: number, title: string, milestone: number | null, extra: Record<string, unknown> = {}) => ({
  number,
  title,
  state: "open",
  state_reason: null,
  labels: [],
  html_url: `https://github.com/owner/state/issues/${number}`,
  milestone: milestone === null ? null : { number: milestone, title: "ignored", creator: { login: "someone" } },
  author_association: "OWNER",
  user: { login: "someone", id: 1 },
  assignees: [{ login: "someone" }],
  body: BODY_SECRET,
  ...extra,
});
const labels = (...names: string[]) => names.map((name) => ({ name, color: "fff" }));

/** The fake API: path (without the host) → JSON, or a status; every URL called is recorded. */
function fakeGitHub(routes: Record<string, unknown>, statuses: Record<string, number> = {}, headers: Record<string, string> = {}) {
  const urls: string[] = [];
  const get = (async (url: string, init?: RequestInit) => {
    urls.push(url);
    assert.equal((init?.headers as Record<string, string>).Authorization, `Bearer ${SECRET}`);
    assert.equal(init?.redirect, "error");
    const path = url.replace("https://api.github.com/repos/", "");
    const status = Object.entries(statuses).find(([prefix]) => path.startsWith(prefix))?.[1];
    if (status) return new Response("{}", { status, headers });
    if (!(path in routes)) return new Response("[]", { status: 200 });
    return new Response(JSON.stringify(routes[path]), { status: 200 });
  }) as unknown as typeof fetch;
  return { get, urls };
}

const ROUTES: Record<string, unknown> = {
  "owner/state": { private: true, full_name: "owner/state" },
  "owner/state/milestones?state=all&per_page=100&page=1": [
    { number: 2, title: "F2 — Due", state: "closed", description: "not read", creator: { login: "someone" } },
    { number: 1, title: "F1 — Uno", state: "open" },
  ],
  // Newest first, as GitHub lists them (F141-10): the state gives the tasks by id.
  "owner/state/issues?state=all&milestone=*&per_page=100&page=1": [
    issue(10, "F1-01 — Started", 1, { labels: labels("prio:P1", "rep:AISA-04", "stato:in corso") }),
    issue(11, "F1-02 — Waits for F1-01", 1, { labels: labels("prio:P2", "rep:AISA") }),
    issue(12, "F1-03 — Waits for F2-01", 1, { labels: labels("prio:P3") }),
    issue(13, "F1-04 — Odd\u202e state\u0007", 1, { labels: labels("stato:sometime"), html_url: "javascript:alert(1)" }),
    issue(20, "F2-01 — Done", 2, { state: "closed", state_reason: "completed", body: `${BODY_SECRET}\n\nEvidence: https://github.com/owner/code/commit/32d94f0` }),
    issue(21, "F2-02 — Cancelled", 2, { state: "closed", state_reason: "not_planned" }),
    issue(22, "F2-03 — Done without evidence", 2, { state: "closed", state_reason: "completed" }),
    issue(30, "F1-09 — From a stranger", 1, { author_association: "NONE" }),
    issue(31, "F1-08 — A pull request", 1, { pull_request: { url: "x" } }),
    issue(32, "F1-07 — No milestone", null),
  ].reverse(),
  "owner/state/issues/11/dependencies/blocked_by?per_page=100": [{ number: 10, title: "F1-01 — Started", state: "open", author_association: "OWNER" }],
  "owner/state/issues/12/dependencies/blocked_by?per_page=100": [
    { number: 20, title: "F2-01 — Done", state: "closed", author_association: "MEMBER" },
    { number: 30, title: "F1-09 — From a stranger", state: "open", author_association: "NONE" },
  ],
  "owner/code/actions/runs?per_page=1": {
    total_count: 7,
    workflow_runs: [
      { name: "CI", status: "completed", conclusion: "success", head_branch: "main", created_at: "2026-12-20T10:00:00Z", html_url: "https://github.com/owner/code/actions/runs/1", actor: { login: "someone" }, head_commit: { author: { name: "Someone", email: "someone@example.com" } } },
    ],
  },
};

test("F141-04: phases from milestones, tasks from issues, dependencies from «blocked by», minimal fields only", async () => {
  const root = project("full");
  const { get, urls } = fakeGitHub(ROUTES);
  const state = await readGitHubState(root, REPOS, SECRET, get);
  assert.equal(state.source, "github");
  assert.equal(state.notice, null);
  assert.deepEqual(state.phases.map((p) => [p.id, p.status, p.file]), [["F1", T.github.phaseStatus.inProgress, "01-uno.md"], ["F2", T.github.phaseStatus.completed, "02-due.md"]]);
  const [f1, f2] = state.phases.map((p) => p.detail!);
  assert.equal(f1!.goal, "the goal of F1.");
  assert.deepEqual(f1!.criteria, ["first criterion"]);
  assert.deepEqual(f1!.tasks.map((t) => t.id), ["F1-01", "F1-02", "F1-03", "F1-04"], "strangers, pull requests and issues without a milestone are left out");
  const [started, waits, ready, odd] = f1!.tasks;
  assert.deepEqual([started!.state, started!.priority, started!.agents, started!.departments, started!.task], ["inProgress", "P1", ["AISA-04"], ["AISA"], "Started"]);
  assert.deepEqual([waits!.dependsOn, waits!.blockedBy], [["F1-01"], ["F1-01"]]);
  assert.deepEqual([ready!.dependsOn, ready!.blockedBy], [["F2-01"], []], "a dependency of a stranger is left out");
  assert.deepEqual([odd!.state, odd!.unknownState, odd!.task, odd!.at.file], ["todo", "sometime", "Odd state", ""], "no format characters, no link outside github.com");
  assert.deepEqual(f2!.tasks.map((t) => [t.id, t.state, t.evidence]), [["F2-01", "done", true], ["F2-02", "cancelled", false], ["F2-03", "done", false]]);
  assert.equal(started!.at.file, "https://github.com/owner/state/issues/10");
  assert.deepEqual(state.run, { name: "CI", status: "completed", conclusion: "success", branch: "main", createdAt: "2026-12-20T10:00:00Z", url: "https://github.com/owner/code/actions/runs/1" });
  // F138-P2, P3, P4: no body, user, assignee, actor or commit author in the state.
  const kept = JSON.stringify(state);
  for (const absent of [BODY_SECRET, "someone", "example.com", "not read"]) assert.ok(!kept.includes(absent), absent);
  // Closed tasks need no dependency call; nothing outside repos/…; one call each for repo, milestones, issues and runs.
  assert.equal(urls.filter((u) => u.includes("/dependencies/")).length, 4);
  assert.ok(urls.every((u) => u.startsWith("https://api.github.com/repos/owner/")));
  assert.equal(urls.length, 8);
});

test("F141-04: a public state repository is refused before any other call", async () => {
  const { get, urls } = fakeGitHub({ ...ROUTES, "owner/state": { private: false } });
  await assert.rejects(readGitHubState(project("public"), REPOS, SECRET, get), (e) => e instanceof Unavailable && e.reason === "public");
  assert.equal(urls.length, 1);
});

test("F141-04: rate limit, refusal, network error and the call budget are Unavailable with their reason", async () => {
  const root = project("errors");
  const cases: [ReturnType<typeof fakeGitHub>["get"], string][] = [
    [fakeGitHub(ROUTES, { "owner/state/issues": 403 }, { "x-ratelimit-remaining": "0" }).get, "rate"],
    [fakeGitHub(ROUTES, { "owner/state/issues": 429 }).get, "rate"],
    [fakeGitHub(ROUTES, { "owner/code/actions": 403 }).get, "denied"],
    [fakeGitHub(ROUTES, { "owner/state": 401 }).get, "invalid"],
    [fakeGitHub(ROUTES, { "owner/state": 404 }).get, "denied"],
    [fakeGitHub(ROUTES, { "owner/state/milestones": 502 }).get, "network"],
    [(async () => Promise.reject(new TypeError("fetch failed"))) as unknown as typeof fetch, "network"],
  ];
  for (const [get, reason] of cases) await assert.rejects(readGitHubState(root, REPOS, SECRET, get), (e) => e instanceof Unavailable && e.reason === reason, reason);
  // More open tasks than calls: pages of 100 issues, each needing its dependencies.
  const many = Array.from({ length: 100 }, (_, i) => issue(100 + i, `F1-${i + 1} — Task`, 1));
  const routes = { ...ROUTES, "owner/state/issues?state=all&milestone=*&per_page=100&page=1": many, "owner/state/issues?state=all&milestone=*&per_page=100&page=2": many };
  const { get, urls } = fakeGitHub(routes);
  await assert.rejects(readGitHubState(root, REPOS, SECRET, get), (e) => e instanceof Unavailable && e.reason === "budget");
  assert.ok(urls.length <= MAX_CALLS + 4, "stops at the budget");
});

test("F141-04: resolveState reads plan/ unless the registry and the keychain give GitHub, and says why when it falls back", async () => {
  const root = project("resolve");
  const home = join(temp, "home");
  const chain = (secret?: string): Keychain => ({ save: async () => true, remove: async () => true, read: async (account) => (account === "github" ? secret : undefined), has: async (account) => account === "github" && secret !== undefined, asks: true });
  const { get } = fakeGitHub(ROUTES);
  const unregistered = await resolveState(root, { home, chain: chain(SECRET), get });
  assert.deepEqual([unregistered.source, unregistered.notice], ["plan", null]);
  updateRegistry(() => [{ id: projectKey(root), name: "resolve", root, addedAt: "2026-12-20T10:00:00Z", github: REPOS }], home);
  const noToken = await resolveState(root, { home, chain: chain(), get });
  assert.equal(noToken.source, "plan");
  assert.match(noToken.notice!, /token set github/);
  assert.equal(noToken.keychain, undefined);
  // F155-05 (#69): no keychain is told apart and asks for no token.
  const noKeychain = await resolveState(root, { home, chain: undefined, get });
  assert.deepEqual([noKeychain.source, noKeychain.notice, noKeychain.keychain, noKeychain.github], ["plan", T.token.noKeychain, false, true]);
  assert.doesNotMatch(noKeychain.notice!, /token set|Salva|Save token/);
  const fromGitHub = await resolveState(root, { home, chain: chain(SECRET), get });
  assert.deepEqual([fromGitHub.source, fromGitHub.notice], ["github", null]);
  const offline = await resolveState(root, { home, chain: chain(SECRET), get: fakeGitHub(ROUTES, { owner: 503 }).get });
  assert.equal(offline.source, "plan");
  assert.match(offline.notice!, /plan\//);
  assert.deepEqual(offline.phases.map((p) => p.id), ["F1", "F2"]);
  const open = await resolveState(root, { home, chain: chain(SECRET), get: fakeGitHub({ ...ROUTES, "owner/state": { private: false } }).get });
  assert.match(open.notice!, /owner\/state/);
});

test("F141-04: a full page of issues reads the next one; a phase «on hold» in its document keeps that state", async () => {
  const root = project("pages");
  writeFileSync(join(root, "plan", "README.md"), "# Plan\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n| F1 | [01-uno.md](01-uno.md) | Uno | in attesa |\n");
  const closed = (n: number) => issue(n, `F1-${n} — Task`, 1, { state: "closed", state_reason: "completed" });
  const routes = {
    ...ROUTES,
    "owner/state/milestones?state=all&per_page=100&page=1": [{ number: 1, title: "F1 — Uno", state: "open" }],
    "owner/state/issues?state=all&milestone=*&per_page=100&page=1": Array.from({ length: 100 }, (_, i) => closed(i + 1)),
    "owner/state/issues?state=all&milestone=*&per_page=100&page=2": [closed(101)],
  };
  const { get, urls } = fakeGitHub(routes);
  const state = await readGitHubState(root, REPOS, SECRET, get);
  assert.equal(state.phases[0]!.detail!.tasks.length, 101);
  assert.equal(state.phases[0]!.status, "in attesa");
  assert.ok(!urls.some((u) => u.includes("page=3")), "a short page ends the list");
});

test("F142-10: a phase of plan/ without its milestone stays, without tasks, so O6–O9 are offered on a new state repository", async () => {
  const root = project("new-state");
  // The real test of 2026-12-20: a state repository just created, no milestones and no issues.
  const empty = await readGitHubState(root, REPOS, SECRET, fakeGitHub({ "owner/state": ROUTES["owner/state"] }).get);
  assert.equal(empty.source, "github");
  assert.deepEqual(
    empty.phases.map((p) => [p.id, p.status, p.file, p.detail?.goal, p.detail?.tasks.length]),
    [["F1", "in corso", "01-uno.md", "the goal of F1.", 0], ["F2", "completata", "02-due.md", "the goal of F2.", 0]],
  );
  assert.equal(empty.phases[0]!.detail!.issue, null);
  // Only F1 has its milestone: F2 comes from plan/, still without tasks, and the order follows the phase number.
  const routes = { ...ROUTES, "owner/state/milestones?state=all&per_page=100&page=1": [{ number: 1, title: "F1 — Uno", state: "open" }] };
  const mixed = await readGitHubState(root, REPOS, SECRET, fakeGitHub(routes).get);
  assert.deepEqual(mixed.phases.map((p) => [p.id, p.detail?.tasks.length]), [["F1", 4], ["F2", 0]]);
  // F147-03 (#42, #43): only the phase without its milestone says so, for the inspector.
  assert.deepEqual(mixed.phases.map((p) => p.milestone), [undefined, false]);
  // F0 first: phaseNumber took 0 as falsy and put it last.
  writeFileSync(join(root, "plan", "README.md"), "# Plan\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n| F1 | [01-uno.md](01-uno.md) | Uno | in corso |\n| F0 | [00-zero.md](00-zero.md) | Zero | completata |\n");
  writeFileSync(join(root, "plan", "00-zero.md"), "# F0 — Zero\n\n**Obiettivo**: the goal of F0.\n");
  const withZero = await readGitHubState(root, REPOS, SECRET, fakeGitHub(routes).get);
  assert.deepEqual(withZero.phases.map((p) => p.id), ["F0", "F1"]);
});

test("F141-05: the rules GitHub does not enforce (#143) and the format of titles and labels are the state's problems", async () => {
  const milestone = (number: number, title: string, state = "open") => ({ number, title, state, html_url: `https://github.com/owner/state/milestone/${number}` });
  const routes = {
    ...ROUTES,
    "owner/state/milestones?state=all&per_page=100&page=1": [milestone(1, "F1 — Uno"), milestone(2, "Senza id"), milestone(3, "F1 — Doppia"), milestone(4, "F2 — Due", "closed")],
    "owner/state/issues?state=all&milestone=*&per_page=100&page=1": [
      issue(1, "F1-01 — Good", 1, { labels: labels("prio:P1", "rep:AISA-04", "stato:in corso") }),
      issue(2, "F1-02 — Two priorities", 1, { labels: labels("prio:P1", "prio:P2") }),
      issue(3, "F1-03 — Bad values", 1, { labels: labels("prio:alta", "rep:AISA-99", "rep:XYZ", "stato:boh") }),
      issue(4, "F1-04 — Closed with a state", 1, { state: "closed", state_reason: "completed", labels: labels("prio:P2", "stato:in corso"), body: "Evidence: https://github.com/owner/code/commit/32d94f0" }),
      issue(5, "F1-05 — Done without evidence", 1, { state: "closed", state_reason: "completed", labels: labels("prio:P2") }),
      issue(6, "Without an id", 1, { labels: labels("prio:P2") }),
      issue(7, "F2-01 — In the wrong milestone", 1, { labels: labels("prio:P2") }),
      issue(8, "F1-06 — Two states", 1, { labels: labels("prio:P3", "stato:in corso", "stato:bloc\u202ecata\u0007") }),
      issue(9, "F2-02 — Done without evidence in a closed phase", 4, { state: "closed", state_reason: "completed", labels: labels("prio:P2") }),
      issue(10, "F9-01 — In a milestone without id", 2, { labels: labels("prio:P2") }),
    ],
  };
  const state = await readGitHubState(project("rules"), REPOS, SECRET, fakeGitHub(routes).get);
  assert.deepEqual(state.phases.map((p) => [p.id, p.detail!.tasks.map((t) => t.id)]), [["F1", ["F1-01", "F1-02", "F1-03", "F1-04", "F1-05", "F1-06", "F2-01"]], ["F2", ["F2-02"]]]);
  const issueAt = (n: number) => `https://github.com/owner/state/issues/${n}`;
  assert.deepEqual(state.problems!.map((p) => [p.file, p.kind, p.message]), [
    ["https://github.com/owner/state/milestone/2", "error", "la milestone «Senza id» non ha l'id della fase all'inizio del titolo (F1 — …): lasciata fuori dallo stato."],
    ["https://github.com/owner/state/milestone/3", "error", "la fase F1 ha già un'altra milestone: questa è lasciata fuori dallo stato."],
    [issueAt(6), "error", "la issue «Without an id» non ha l'id dell'attività all'inizio del titolo (F1-01 — …): lasciata fuori dallo stato."],
    [issueAt(7), "error", "l'attività F2-01 è nella milestone della fase F1, ma il suo id è di un'altra fase."],
    [issueAt(2), "error", "l'attività F1-02 deve avere una sola etichetta prio: da P0 a P3 (ha: P1, P2)."],
    [issueAt(3), "error", "l'attività F1-03 deve avere una sola etichetta prio: da P0 a P3 (ha: alta)."],
    [issueAt(3), "error", "attività F1-03: «AISA-99» non è una sigla di reparto né un id di agente del catalogo (AISA, AISA-02)."],
    [issueAt(3), "error", "attività F1-03: «XYZ» non è una sigla di reparto né un id di agente del catalogo (AISA, AISA-02)."],
    [issueAt(3), "error", "attività F1-03: «boh» non è uno stato (da fare, in corso, bloccata, in revisione, fatta, annullata)."],
    [issueAt(4), "error", "l'attività F1-04 è chiusa, ma ha ancora l'etichetta stato:in corso: toglila, lo stato lo dà la issue chiusa."],
    [issueAt(5), "contradiction", "l'attività F1-05 è chiusa come fatta, ma la descrizione della issue non finisce con il link all'evidenza (un commit o un file di audit/<id>/evidenze/)."],
    [issueAt(8), "error", "l'attività F1-06 ha più di un'etichetta stato: (in corso, bloccata)."],
  ]);
});

test("F142-02 T5 (F138-S4): an aigentrica.json that names a repository is refused and does not move the registry's", () => {
  const home = join(temp, "home-link");
  const root = project("link");
  mkdirSync(join(root, "code"));
  const hostile = { state: "attacker/state", code: "attacker/code" };
  writeFileSync(join(root, "aigentrica.json"), JSON.stringify({ code: "code", github: hostile }));
  assert.ok("error" in (readCodeLink(root) ?? {}));
  assert.equal(configured(root, home), undefined);
  updateRegistry(() => [{ id: projectKey(root), name: "link", root, addedAt: "2026-12-20T10:00:00Z", github: REPOS }], home);
  assert.deepEqual(configured(root, home), REPOS);
});

test("F141-05: configured and localState read the registry only, for the Stop hook without network", async () => {
  const home = join(temp, "home-local");
  const root = project("local");
  assert.equal(configured(root, home), undefined);
  assert.equal(localState(root, home).github, false);
  updateRegistry(() => [{ id: projectKey(root), name: "local", root, addedAt: "2026-12-20T10:00:00Z", github: REPOS }], home);
  assert.deepEqual(configured(root, home), REPOS);
  const local = localState(root, home);
  assert.deepEqual([local.source, local.github, local.notice], ["plan", true, null]);
  // resolveState without a token: plan/ with the reason, and the project still counts as configured.
  const fallback = await resolveState(root, { home, chain: undefined });
  assert.deepEqual([fallback.source, fallback.github], ["plan", true]);
});
