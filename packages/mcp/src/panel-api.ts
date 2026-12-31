// The single panel's API (F140-06): the page's reads and writes for every project of the registry, served by the panel
// process (panel-process.ts). A project is named only by its id (projectKey) in `?project=`, resolved through the
// registry: no path ever comes from a request, and every read of a project's files goes through readInside
// (project.ts), as F138-S3 wants. A live session in a folder not in the registry shows its questions only, and the page
// can propose to register it (§2.6). The live state of the sessions comes from the history (§2.9): with the history off,
// sessions and questions only (user's choice, 2026-12-19). Contract: aigentrica-state docs/f140-pannello-per-progetto.md.
import { statSync, type Stats } from "node:fs";
import { request as httpRequest, type ServerResponse } from "node:http";
import { request as httpsRequest } from "node:https";
import { join, posix, win32 } from "node:path";
import { appAddress, appUrl, frameAllowed, type AppAddress, type AppCheck } from "./app-frame.ts";
import { checkProject, formatIssue } from "./check.ts";
import { commonStitch, stitchScope, type clientWriter, type ConfigResult, type Run } from "./client-config.ts";
import type { Department } from "./catalog.ts";
import { listDesigns, readRevision } from "./design.ts";
import { configured, localState, resolveState } from "./github.ts";
import { planFreshness } from "./plan-git.ts";
import { historyDir, lastTaskId, projectKey, MAX_DAYS, MAX_SESSIONS, projectHistory, shownHistoryPath, type PastQuestion } from "./history.ts";
import { changedAt, PREVIEW_HEADERS, send, withForward, type Activity, type CatalogEntry } from "./panel.ts";
import { readAuditFinding, readDecisions, readFullPlan, readPlan, readProject, type State } from "./project.ts";
import { addProject, defaultName, doubles, readRegistry, registryProblem, rootProblem, setProjectLang, type Project } from "./projects.ts";
import { codeName, VERSION } from "./prompt.ts";
import { pendingQuestions, type QuestionFile } from "./questions.ts";
import { liveSessions, otherSessions, type SessionFile } from "./sessions.ts";
import { clientServers, repositoryRoot } from "./setup.ts";
import type { ApplyResult, Item } from "./migrate.ts";
import { T, type Lang } from "./texts/index.ts";
import type { InstallKind } from "./update.ts";
import { claudeProjectDir, subagentRuns, usageReport } from "./usage.ts";

/** When this process started: «Common settings» shows since when the panel is on (F177). */
const STARTED_AT = new Date(Date.now() - process.uptime() * 1000).toISOString();

export interface ApiContext {
  home: string;
  catalog: readonly CatalogEntry[];
  /** Whether sessions are recorded, in one project (F166-07: its own panel counts) or as the common values say: if not, there are no agents or activity to show (§2.9). */
  historyOn: (root?: string) => boolean;
  /** The registry's newer version, once known (the panel's own check, with updateCheck on). */
  latest: () => string | undefined;
  update: () => string | undefined;
  /** F147-05: the installed version, when newer than this panel's process: the page offers «Restart with vX.Y.Z». */
  installed?: () => string | undefined;
  kind: InstallKind;
  /** The writer of Claude Code's configuration for a project folder, one per folder (SEC-CFG-08). */
  writer: (root: string) => ReturnType<typeof clientWriter>;
  /** F150-08: Claude Code's command started in a project folder, for migrate's local entry. */
  claude: (root: string) => Run;
}

/** The catalogue for the directory (F77-01). `team`: the agents of --agents; the single panel shows them all (ponytail). */
export function directory(departments: readonly Department[], team?: ReadonlySet<string>): CatalogEntry[] {
  return departments.flatMap((department) =>
    department.agents.map((agent) => ({
      id: agent.id,
      codeName: codeName(agent),
      role: agent.role,
      department: `${department.code} · ${department.short}`,
      director: agent.number === 1,
      model: agent.model,
      ...(agent.effort && { effort: agent.effort }),
      team: team?.has(agent.id) ?? true,
    })),
  );
}

/** The folder is not there, or macOS refused the permission for protected folders (S151-08: said as such, not as missing). */
const folderState = (root: string): "ok" | "gone" | "denied" => {
  try {
    return statSync(root).isDirectory() ? "ok" : "gone";
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "EPERM" || code === "EACCES" ? "denied" : "gone";
  }
};
const folderMissing = (root: string) => folderState(root) !== "ok";

export interface Resolved {
  id: string;
  name: string;
  root: string;
  /** The folder is no longer there (§1.7): history and usage stay readable, the project's files do not. */
  missing: boolean;
  /** Missing because macOS refused the permission for protected folders (S151-08). */
  denied: boolean;
}

/** The registry's entry with this id; null for an unknown id or a registry that cannot be read. */
export function resolveProject(home: string, id: string | null): Resolved | null {
  if (!id) return null;
  const read = readRegistry(home);
  const found = "projects" in read ? read.projects.find((p) => p.id === id) : undefined;
  if (!found) return null;
  const state = folderState(found.root);
  return { id: found.id, name: found.name, root: found.root, missing: state !== "ok", denied: state === "denied" };
}

/** F141-06: a GitHub state is read again after STATE_TTL_MS, or on «Refresh» and plan/ changes past REFRESH_MIN_MS. */
export const STATE_TTL_MS = 5 * 60_000;
export const REFRESH_MIN_MS = 15_000;
interface CachedState {
  planAt: number;
  readAt: number;
  github: boolean;
  /** The repositories it was read from, empty without GitHub: a state read from others is never served (SEC-170-04). */
  repos: string;
  /** Shared by the readers: /api/plan and readProject add the «#12» links to it, the same every time. */
  state: Promise<State>;
  done?: boolean;
  /** An approved write changed GitHub after this read: the next «Refresh» does not wait for REFRESH_MIN_MS. */
  written?: true;
  /** F172 (contract §5): the findings' issues of this read, for the Workspace, which reads no network. */
  findings?: State["findings"];
  /** The read served while this one runs: a GitHub read past the TTL that nobody asked for (AISA-09). */
  previous?: CachedState;
}
// ponytail: one entry per project read since the panel started, never evicted; a registry has a handful of projects.
const states = new Map<string, CachedState>();

/**
 * The project's state for the panel (F141-06), from one cache in the panel process: /api/state, /api/plan and check read
 * the same model. Without GitHub in the registry it is plan/ (resolveState reads no network), read again when plan/
 * changes. With GitHub, at most one read every REFRESH_MIN_MS, every STATE_TTL_MS without a reason, and then the
 * previous state is served until the new one arrives.
 */
export function cachedState(home: string, root: string, refresh = false, now = Date.now(), read = (at: string) => resolveState(at, { home })): CachedState {
  const planAt = changedAt(root, "plan");
  const linked = configured(root, home);
  const github = linked !== undefined;
  const repos = linked ? `${linked.state} ${linked.code}`.toLowerCase() : "";
  const hit = states.get(root);
  const age = hit ? now - hit.readAt : Infinity;
  const stale = !hit || hit.repos !== repos || (github ? age >= STATE_TTL_MS || ((refresh || hit.planAt !== planAt) && (hit.written || age >= REFRESH_MIN_MS)) : hit.planAt !== planAt);
  if (!stale) return hit.done ? hit : (hit.previous ?? hit);
  // AISA-09 (F141-06): past the TTL, with nothing asked and plan/ unchanged, the page is not kept waiting for GitHub.
  const background = github && !refresh && hit?.done === true && hit.repos === repos && hit.planAt === planAt;
  const entry: CachedState = { planAt, readAt: now, github, repos, state: read(root), ...(background ? { previous: hit } : {}) };
  states.set(root, entry);
  entry.state.then(
    (state) => {
      entry.done = true;
      entry.findings = state.findings;
      delete entry.previous;
    },
    // A read that throws is not kept: the next request tries again.
    () => states.get(root) === entry && states.delete(root),
  );
  return entry.previous ?? entry;
}

/** After an approved write (F172-07): without it, one made within 15 seconds of a read stayed unseen for 5 minutes. */
export function stateWritten(home: string, id: unknown): void {
  const hit = states.get((typeof id === "string" && resolveProject(home, id)?.root) || "");
  if (hit) hit.written = true;
}

/** The findings' issues of the last read of the project's own repositories, if this panel has one. */
function knownFindings(home: string, root: string): State["findings"] {
  const linked = configured(root, home);
  const hit = states.get(root);
  const last = hit?.done ? hit : hit?.previous;
  return linked && last?.repos === `${linked.state} ${linked.code}`.toLowerCase() ? last.findings : undefined;
}

/** A question as the page shows it: the file's fields, with `id` for its qid. */
export const pageQuestion = ({ qid, version: _v, packageVersion: _p, ...rest }: QuestionFile) => ({ id: qid, ...rest });

/** The size of each live session's history file: it grows with every call, report, question and answer. */
function historySize(home: string, s: SessionFile): number {
  let stat: Stats | undefined;
  try {
    stat = statSync(join(historyDir(home), s.project, `${s.session}.jsonl`));
  } catch {
    return 0;
  }
  return stat.size;
}

/** What makes the page read again (/api/events): live sessions, pending questions and the live sessions' history. */
export function signature(home: string, now = Date.now()): string {
  const sessions = liveSessions(home, now).map((s) => `${s.project}-${s.session}:${historySize(home, s)}`);
  const questions = pendingQuestions(home, now).map((q) => q.qid);
  return JSON.stringify([sessions.sort(), questions.sort(), readRegistry(home)]);
}

/**
 * F168 (R66): the questions the page may show, the oldest first. Those of the project asked for; without one, of the folder
 * being prepared («New project», also before it is in the registry), else of the folders not registered, which the
 * Workspace answers. Of any other project the page gets the number alone.
 */
function questionsFor(questions: readonly QuestionFile[], registered: ReadonlySet<string>, id: string | null, preparing: string | null) {
  const mine = id ? (q: QuestionFile) => registered.has(id) && q.project === id : preparing ? (q: QuestionFile) => q.project === preparing : (q: QuestionFile) => !registered.has(q.project);
  return questions.filter(mine).sort((a, b) => Date.parse(a.askedAt) - Date.parse(b.askedAt)).map(pageQuestion);
}

/**
 * /api/state: the selector's projects with their signals (§1.2), the live sessions in folders not registered (§2.6), the
 * questions of the project of `?project=` (or of `?new=`, F168) and that project's plan, live sessions and notices.
 */
export async function panelState(ctx: ApiContext, id: string | null, refresh = false, preparing: string | null = null) {
  const { home } = ctx;
  const now = Date.now();
  const read = readRegistry(home);
  const projects: Project[] = "projects" in read ? read.projects : [];
  const sessions = liveSessions(home, now);
  const questions = pendingQuestions(home, now);
  const ids = new Set(projects.map((p) => p.id));
  const count = <T extends { project: string }>(list: readonly T[], project: string) => list.filter((x) => x.project === project).length;
  // One entry per folder. Without a root (the project left the registry while its session was on) the folder cannot be
  // added from here, but it stays in the page: its questions have no other place (F168).
  const loose = sessions.filter((s) => !ids.has(s.project));
  const unregistered = [...new Set(loose.map((s) => s.project))].map((project) => {
    const s = loose.find((x) => x.project === project && x.root) ?? loose.find((x) => x.project === project)!;
    return { project, name: s.name, root: s.root ?? null, session: s.session, questions: count(questions, project), sessions: count(loose, project) };
  });
  const current = resolveProject(home, id);
  return {
    version: VERSION,
    startedAt: STARTED_AT,
    update: ctx.update() ?? null,
    restart: ctx.installed?.() ?? null,
    // F82, PRIV-HIST-06: the page always says whether the history is on, where and for how long.
    history: { on: ctx.historyOn(current?.root), path: shownHistoryPath, days: MAX_DAYS, sessions: MAX_SESSIONS },
    registry: "error" in read ? read.error : "ok",
    // F140-07: live sessions whose files this panel cannot read, by their package version.
    otherSessions: otherSessions(home, now),
    projects: projects
      .map((p) => ({ id: p.id, name: p.name, missing: folderMissing(p.root), questions: count(questions, p.id), sessions: count(sessions, p.id), lang: p.lang ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    unregistered,
    questions: questionsFor(questions, ids, id, preparing),
    unknown: id !== null && id !== "" && current === null,
    current: current ? await projectState(ctx, current, sessions.filter((s) => s.project === current.id), refresh) : null,
  };
}

/**
 * F155-05 (#69): GitHub configured on a computer without a keychain, with how fresh plan/ is, so the page offers
 * «Update plan/» and the choice on the link instead of asking for a token.
 */
// ponytail: three local git reads at every /api/state of such a project, about 10 ms; a cache if a project ever has many.
const keychainless = async (root: string, state: State) => (state.keychain === false ? { noKeychain: true, fresh: await planFreshness(root) } : { noKeychain: false, fresh: null });

async function projectState(ctx: ApiContext, p: Resolved, live: SessionFile[], refresh: boolean) {
  const history = projectHistory(p.id, ctx.home);
  const recorded = ctx.historyOn(p.root);
  const sessions = live
    .map((s) => ({ session: s.session, startedAt: s.startedAt, packageVersion: s.packageVersion, activity: recorded ? (history.session(s.session)?.activity ?? []) : ([] as Activity[]) }))
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const firstStart = Math.min(...live.map((s) => Date.parse(s.startedAt)));
  // Claude Code's subagents since the oldest live session (F34-06): the project's folder of Claude Code is one for all.
  const subagents = live.length ? await subagentRuns(claudeProjectDir(p.root), firstStart).catch(() => []) : [];
  const base = { id: p.id, name: p.name, missing: p.missing, denied: p.denied, sessions, subagents };
  if (p.missing) return { ...base, project: null, source: null, planAt: 0, designAt: 0, noAgent: false };
  const cached = cachedState(ctx.home, p.root, refresh);
  const state = await cached.state;
  // F42-04, F44-06: format errors and contradictions from the validator, the same as the check command and tool.
  const issues = checkProject(p.root, state);
  const list = (kind: string) => issues.filter((i) => i.kind === kind).map(formatIssue);
  // F141-06: where the state comes from, shown in the Project views; the notice is the reason for a GitHub fallback.
  const linked = configured(p.root, ctx.home);
  const source = { kind: state.source, repo: linked?.state ?? null, code: linked?.code ?? null, notice: state.github ? state.notice : null, findingsNotice: state.findings && "notice" in state.findings ? state.findings.notice : null, run: state.run ?? null, readAt: cached.readAt, ...(await keychainless(p.root, state)) };
  // The Projects views read /api/plan again when plan/ changes or GitHub is read again (F80-02, F141-06).
  const planAt = Math.max(cached.planAt, cached.github ? cached.readAt : 0);
  // F39-02: plan/ changed while sessions run and none of them loaded an agent.
  const noAgent = live.length > 0 && recorded && sessions.every((s) => s.activity.length === 0) && planAt > firstStart;
  const project = { ...(await readProject(p.root, lastTaskId(p.root, ctx.home), state)), root: p.root, problems: list("error"), contradictions: list("contradiction") };
  return { ...base, project, source, planAt, designAt: changedAt(p.root, "design"), noAgent };
}

/**
 * /api/workspace: one card per registered project for the Overview (§1.4); plan, findings and check without git. F141-06:
 * from plan/ only (localState), never the network for every project of the registry.
 */
export function workspace(home: string) {
  const now = Date.now();
  const read = readRegistry(home);
  const sessions = liveSessions(home, now);
  const questions = pendingQuestions(home, now);
  const projects = "projects" in read ? read.projects : [];
  const twice = new Map(doubles(projects).map(({ plan, code }) => [plan.id, { plan: plan.root, code: code.root, id: code.id }]));
  return projects.map((p) => {
    // F170 (R46): registered twice, the plan here and its code as another project; the page says how to keep one.
    const base = { id: p.id, name: p.name, double: twice.get(p.id) ?? null, questions: questions.filter((q) => q.project === p.id).length, sessions: sessions.filter((s) => s.project === p.id).length };
    if (folderMissing(p.root)) return { ...base, missing: true, planned: false, phase: null, findings: {}, problems: 0 };
    // ponytail: the findings as GitHub gave them when the project was last open in this panel, else as the files say.
    const findingIssues = knownFindings(home, p.root);
    const state: State = { ...localState(p.root, home), ...(findingIssues ? { findings: findingIssues } : {}) };
    const plan = readPlan(p.root, lastTaskId(p.root, home), state);
    const findings: Record<string, number> = {};
    for (const f of plan.findings) if (f.priority && f.state === "open") findings[f.priority] = (findings[f.priority] ?? 0) + 1;
    const problems = checkProject(p.root, state).filter((i) => i.kind === "error").length;
    // F140-UXW-04: «no plan» and «between two phases» read differently on the card.
    return { ...base, missing: false, planned: plan.phases.length > 0, phase: plan.openPhase ? { id: plan.openPhase.id, title: plan.openPhase.title } : null, findings, problems };
  });
}

/** The answers given in the project (§1.5), from the history, each with its session; the most recent first. */
export function projectAnswers(home: string, id: string, max = 100): (PastQuestion & { session: string })[] {
  const history = projectHistory(id, home);
  const answered: (PastQuestion & { session: string })[] = [];
  for (const summary of history.sessions()) {
    if (answered.length >= max) break;
    if (summary.questions === 0) continue;
    for (const q of history.session(summary.id)?.questions ?? []) if (q.answer) answered.push({ ...q, session: summary.id });
  }
  return answered.sort((a, b) => ((a.answeredAt ?? "") < (b.answeredAt ?? "") ? 1 : -1)).slice(0, max);
}

const json = (res: ServerResponse, value: unknown, status = 200) => send(res, status, JSON.stringify(value), "application/json; charset=utf-8");

/**
 * The GET routes of one project; false if the path is not one of them. The project must be in the registry; one whose
 * folder is missing answers only from the history and Claude Code's files (§1.7), the rest with 409.
 */
export async function projectRoute(ctx: ApiContext, path: string, q: URLSearchParams, res: ServerResponse): Promise<boolean> {
  const routes = ["/api/finding", "/api/decisions", "/api/plan", "/api/task", "/api/history", "/api/history/session", "/api/design", "/design/preview", "/api/usage", "/api/client"];
  if (!routes.includes(path)) return false;
  const p = resolveProject(ctx.home, q.get("project"));
  if (!p) return send(res, 404, T.panel.unknownProject), true;
  const history = projectHistory(p.id, ctx.home);
  // F80-07: the calls for one backlog task, from the history; the id is only compared with the ones recorded.
  if (path === "/api/task") {
    const id = (q.get("id") ?? "").toUpperCase();
    return /^F\d{1,4}-\d{1,4}$/.test(id) ? json(res, history.task(id)) : send(res, 404, T.panel.notFound), true;
  }
  // F82-04: the saved sessions, live ones included; one of them by id, compared with the files (PRIV-HIST-09).
  if (path === "/api/history") return json(res, history.sessions()), true;
  if (path === "/api/history/session") {
    const session = history.session(q.get("id") ?? "");
    return session ? json(res, session) : send(res, 404, T.panel.notFound), true;
  }
  // F24: token usage from the project's Claude Code files, also for a folder that is gone.
  if (path === "/api/usage") return json(res, await usageReport(p.root)), true;
  if (p.missing) return send(res, 409, T.panel.folderMissing), true;
  // F78-01: source and id are only compared with the files and findings listed, never used as a path.
  if (path === "/api/finding") {
    const detail = await readAuditFinding(p.root, q.get("source") ?? "", q.get("id") ?? "");
    return detail ? json(res, detail) : send(res, 404, T.panel.notFound), true;
  }
  // F81-02: the decision log, with the answers given in the project instead of this session's (§1.5).
  if (path === "/api/decisions") return json(res, { ...readDecisions(p.root, lastTaskId(p.root, ctx.home)), answered: projectAnswers(ctx.home, p.id) }), true;
  if (path === "/api/plan") return json(res, await readFullPlan(p.root, await cachedState(ctx.home, p.root).state)), true;
  if (path === "/api/design") return json(res, listDesigns(p.root)), true;
  // F108-02: a revision's HTML with its own sandbox headers; the ids are only compared with design.json.
  if (path === "/design/preview") {
    const html = readRevision(p.root, q.get("design") ?? "", q.get("screen") ?? "", Number(q.get("n")));
    if (html === null) return send(res, 404, T.panel.notFound), true;
    res.writeHead(200, { ...PREVIEW_HEADERS, "Content-Type": "text/html; charset=utf-8" });
    res.end(withForward(html));
    return true;
  }
  // F118-04: Stitch in Claude Code's configuration for this folder; scopes only (SEC-CFG-06). F150-09: no more version.
  const servers = clientServers(ctx.home, p.root);
  // F166-06: `common`, the scope without the project's own key; `repository`, the folder its own key is for (K10), null outside git.
  return json(res, { stitch: stitchScope(servers), common: commonStitch(servers), repository: repositoryRoot(p.root), notice: T.design.notice.question }), true;
}

/**
 * F118-04: Stitch in the configuration after the confirmation in the page, for the folder of a registered project. Without
 * `scope` the common key, as before F166-06; with `local` the project's own: added, changed with `replace`, or `remove`d.
 */
export async function clientWrite(ctx: ApiContext, { project: id, key, scope = "user", replace, remove }: { project?: unknown; key?: unknown; scope?: unknown; replace?: unknown; remove?: unknown }): Promise<{ status: number; result?: ConfigResult; text?: string }> {
  const p = typeof id === "string" ? resolveProject(ctx.home, id) : null;
  if (!p) return { status: 404, text: T.panel.unknownProject };
  if (p.missing) return { status: 409, text: T.panel.folderMissing };
  if ((scope !== "user" && scope !== "local") || (remove === true && scope !== "local")) return { status: 400, text: T.panel.badRequest };
  const writer = ctx.writer(p.root);
  const servers = clientServers(ctx.home, p.root);
  const result = await (scope === "user" ? writer.stitch(servers, key) : remove === true ? writer.dropStitch(servers) : writer.ownStitch(servers, key, replace === true));
  const status = result.ok ? 200 : result.reason === "bad-key" ? 400 : ["busy", "exists", "ambiguous"].includes(result.reason) ? 409 : result.reason === "not-there" ? 404 : 422;
  return { status, result };
}

/**
 * F150-09: the language of a registered project from System (as `projects lang`): it, en or null to follow the server's.
 * Only the id is read as a project; the server started in that folder takes it at the next session (project-lang.ts).
 */
export function projectLang(home: string, id: unknown, lang: unknown): { status: number; result?: { lang: Lang | null }; text?: string } {
  if (typeof id !== "string" || !(lang === null || lang === "it" || lang === "en")) return { status: 400, text: T.panel.badRequest };
  if (!resolveProject(home, id)) return { status: 404, text: T.panel.unknownProject };
  let set: ReturnType<typeof setProjectLang>;
  try {
    set = setProjectLang(home, id, lang ?? undefined);
  } catch (error) {
    const problem = registryProblem(error);
    if (problem === undefined) throw error;
    return { status: 409, text: problem };
  }
  if (set === undefined || set === "ambiguous") return { status: 404, text: T.panel.unknownProject };
  return { status: 200, result: { lang } };
}

/** F150-08: one registered project with per-project installations, for System › Migrate. */
export interface MigrationView {
  id: string;
  name: string;
  items: Item[];
  lang?: Lang;
  register: boolean;
  fingerprint: string;
}

/**
 * F150-08: the registered projects that still have installations of versions before F150 (migrate.ts), read only. Only
 * the registry's folders: a folder with a local entry alone is for `migrate --all` in the terminal (F138-S3). `user`:
 * AIgentrica has a user-scope entry, without which the page does not offer to migrate.
 */
export async function migrations(home: string, tracked?: (root: string, file: string) => boolean): Promise<{ user: boolean; projects: MigrationView[] }> {
  // Loaded on request: migrate.ts brings init.ts, which the server does not need otherwise.
  const { planFor, userEntry } = await import("./migrate.ts");
  const read = readRegistry(home);
  const projects: MigrationView[] = [];
  let user = false;
  for (const p of "projects" in read ? read.projects : []) {
    if (folderMissing(p.root)) continue;
    user ||= userEntry(home, p.root) !== undefined;
    const plan = planFor(p.root, { home, ...(tracked ? { tracked } : {}) });
    if (plan.items.length > 0) projects.push({ id: p.id, name: p.name, items: plan.items, ...(plan.lang ? { lang: plan.lang } : {}), register: plan.register, fingerprint: plan.fingerprint });
  }
  return { user, projects };
}

let migrating = false;

/**
 * F150-08: migrate of one registered project after the confirmation in the page. The fingerprint is the preview's: if the
 * files changed since, nothing is written (409). `tracked` true is the second ok for the files tracked by git.
 */
export async function migrateProject(
  ctx: Pick<ApiContext, "home" | "claude">,
  id: unknown,
  fingerprint: unknown,
  tracked: unknown,
  isTracked?: (root: string, file: string) => boolean,
): Promise<{ status: number; result?: ApplyResult; text?: string }> {
  const p = typeof id === "string" ? resolveProject(ctx.home, id) : null;
  if (!p) return { status: 404, text: T.panel.unknownProject };
  if (p.missing) return { status: 409, text: T.panel.folderMissing };
  if (migrating) return { status: 409, text: T.panel.migrateBusy };
  const { applyPlan, planFor, userEntry } = await import("./migrate.ts");
  const plan = planFor(p.root, { home: ctx.home, ...(isTracked ? { tracked: isTracked } : {}) });
  if (plan.items.length === 0 || plan.fingerprint !== fingerprint) return { status: 409, text: T.panel.migrateChanged };
  if (userEntry(ctx.home, p.root) === undefined) return { status: 409, text: T.migrate.noUser };
  migrating = true;
  try {
    return { status: 200, result: await applyPlan(plan, { home: ctx.home, run: ctx.claude(p.root), tracked: tracked === true }) };
  } finally {
    migrating = false;
  }
}

/**
 * «Add to the registry» (§1.7, §2.6): the folder of a live session not registered, after the confirmation in the page that
 * shows its full path. The path comes from the session file, which is not trusted: it goes through the command's
 * refusals (rootProblem) and must be the folder of that session's project key.
 */
export function registerSession(home: string, project: unknown, session: unknown): { status: number; text?: string; id?: string } {
  const found = liveSessions(home).find((s) => s.project === project && s.session === session && s.root);
  if (!found?.root) return { status: 404, text: T.panel.notLive };
  const checked = rootProblem(found.root, home);
  if ("problem" in checked) return { status: 422, text: T.projects.refused[checked.problem] };
  // A file that names a folder other than its project's is not this session's folder: nothing is written.
  if (projectKey(checked.real) !== found.project) return { status: 422, text: T.panel.notLive };
  try {
    const added = addProject(checked.real, undefined, home);
    if ("problem" in added) return { status: 422, text: T.projects.refused[added.problem] };
    return { status: 200, id: "added" in added ? added.added.id : added.exists.id };
  } catch {
    return { status: 500, text: T.panel.registryFailed };
  }
}


type PathProblem = "empty" | "relative" | "network" | "notDir";
export const NETWORK = /^[\\/]{2}/;

/**
 * F151-06 (S151-02, S151-03, S151-04): the folder path written in the page, before any disk access. Spaces and one pair
 * of quotes around it go (Explorer's «Copy as path»); `~` alone or followed by / or \ is the home, `~user` is not.
 * Refused: a path that is not complete (on Windows drive and root: `\site` and `D:site` are not), a network path
 * (\\…, //…, so \\?\ and \\.\ too), one longer than 4096 characters or with control characters.
 */
export function writtenPath(written: unknown, home: string, platform: NodeJS.Platform = process.platform): { path: string } | { problem: PathProblem } {
  if (typeof written !== "string") return { problem: "empty" };
  let path = written.trim();
  const quoted = /^(["'])(.*)\1$/s.exec(path);
  if (quoted) path = quoted[2]!.trim();
  if (!path) return { problem: "empty" };
  if (path.length > 4096 || /\p{Cc}/u.test(path)) return { problem: "notDir" };
  if (NETWORK.test(path)) return { problem: "network" };
  const windows = platform === "win32";
  if (path === "~" || /^~[\\/]/.test(path)) path = (windows ? win32 : posix).join(home, path.slice(2));
  return (windows ? /^[A-Za-z]:[\\/]/.test(path) : path.startsWith("/")) ? { path } : { problem: "relative" };
}

interface CheckedFolder {
  id: string;
  name: string;
  root: string;
  /** Already in the registry, with this name: not an error (F151-01 §1). */
  exists: boolean;
}

/**
 * F151-06, first step of «Add project»: the project the folder would be, with its real path, refused as `projects add`
 * refuses it (rootProblem) and with a real path on the network refused too (S151-03). A folder that is missing, a file or
 * unreadable get one text, and nothing about the folder's content is read (S151-04). Writes nothing; the path goes in
 * no log (PRIV-01).
 */
export function checkFolder(home: string, written: unknown, platform: NodeJS.Platform = process.platform): { status: number; result?: CheckedFolder; text?: string } {
  const cleaned = writtenPath(written, home, platform);
  if ("problem" in cleaned) return { status: 422, text: T.panel.addPath[cleaned.problem] };
  const checked = rootProblem(cleaned.path, home);
  if ("problem" in checked) return { status: 422, text: checked.problem === "notDir" ? T.panel.addPath.notDir : T.projects.refused[checked.problem] };
  if (NETWORK.test(checked.real)) return { status: 422, text: T.panel.addPath.network };
  const read = readRegistry(home);
  if ("error" in read) return { status: 500, text: T.panel.registryFailed };
  const id = projectKey(checked.real);
  const found = read.projects.find((p) => p.id === id);
  return { status: 200, result: { id, name: found?.name ?? defaultName(checked.real, id), root: checked.real, exists: Boolean(found) } };
}

/**
 * F151-06, second step (S151-05): registers only the real path the page showed. Every check runs again from the start;
 * if the real path is no longer the one confirmed, nothing is written (409). Only from the page, never from a tool
 * (F138-S3).
 */
export function registerFolder(home: string, root: unknown, platform: NodeJS.Platform = process.platform): { status: number; text?: string; id?: string } {
  if (typeof root !== "string") return { status: 400, text: T.panel.addPath.empty };
  const again = checkFolder(home, root, platform);
  if (!again.result) return { status: again.status, text: again.text ?? T.panel.error };
  if (again.result.root !== root) return { status: 409, text: T.panel.addPath.changed };
  try {
    const added = addProject(root, undefined, home);
    if ("problem" in added) return { status: 422, text: T.projects.refused[added.problem] };
    return { status: 200, id: "added" in added ? added.added.id : added.exists.id };
  } catch {
    return { status: 500, text: T.panel.registryFailed };
  }
}

/** SEC-154-05: how long each of the two local addresses has to answer. */
const APP_CHECK_MS = 2_000;

/** One GET of the app's address on a loopback address: status and the two headers read, the body dropped, no redirect followed. */
function askApp(address: AppAddress, host: "127.0.0.1" | "::1", panelPort: number): Promise<AppCheck> {
  const url = new URL(appUrl(address));
  return new Promise((resolve) => {
    const options = { host, port: address.port, path: url.pathname + url.search, headers: { host: url.host, accept: "text/html" }, agent: false, signal: AbortSignal.timeout(APP_CHECK_MS) } as const;
    // A development certificate is self-signed: only loopback is reached, nothing is sent and nothing is trusted from it.
    const req = address.https ? httpsRequest({ ...options, servername: "localhost", rejectUnauthorized: false }) : httpRequest(options);
    req.on("response", (res) => {
      const status = res.statusCode ?? 0;
      const xfo = res.headers["x-frame-options"];
      resolve({ reachable: true, status, frame: frameAllowed(status, String(res.headers["content-security-policy"] ?? ""), String(xfo ?? ""), panelPort) });
      res.destroy();
    });
    req.on("error", () => resolve({ reachable: false }));
    // SEC-154-09: a «101 Switching Protocols» gives neither a response nor an error, only the close; without it the next checks wait for ever.
    req.on("close", () => resolve({ reachable: false }));
    req.end();
  });
}

let appChecks: Promise<unknown> = Promise.resolve();

/**
 * F154-04 (SEC-154-05): whether the app the user started answers on its port and lets the panel frame it, which the browser
 * does not tell the page. The page sends port and path, never an address, checked again here (SEC-154-01); one check at a
 * time. Node listens on 127.0.0.1 or on ::1 depending on the server, so the second is tried when the first does not answer.
 */
export function checkApp(body: { port?: unknown; path?: unknown; https?: unknown }, panelPort: number): Promise<{ status: number; result?: AppCheck; text?: string }> {
  const address = appAddress(body.port, body.path, body.https, panelPort);
  if (!address) return Promise.resolve({ status: 400, text: T.panel.badRequest });
  const check = appChecks.then(async () => {
    const first = await askApp(address, "127.0.0.1", panelPort);
    return { status: 200, result: first.reachable ? first : await askApp(address, "::1", panelPort) };
  });
  appChecks = check;
  return check;
}
