// Gate G-L (F141-09): the same project written in plan/ and on a fake GitHub gives the same state and the same outcome of
// `check` (statuses, ready and waiting tasks, contradictions), and without network `check` reads plan/ with a notice.
// The whole file runs with a global fetch that fails: nothing here may reach the network. Made-up repositories only.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { checkProject, checkText, formatIssue, hasProblems } from "./check.ts";
import type { Keychain } from "./credentials.ts";
import { localState, resolveState } from "./github.ts";
import { projectKey } from "./history.ts";
import { readiness, type State, type Task } from "./project.ts";
import { updateRegistry } from "./projects.ts";
import { T } from "./texts/index.ts";

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-parity-")));
const realFetch = globalThis.fetch;
let networkCalls = 0;
before(() => {
  globalThis.fetch = (async () => {
    networkCalls++;
    throw new TypeError("no network in the parity test");
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
  rmSync(temp, { recursive: true, force: true });
});

const SECRET = "github_pat_parity" + "x".repeat(40);
const REPOS = { state: "owner/state", code: "owner/code" };
const COMMIT = "a1b2c3d";
const chain: Keychain = { save: async () => true, remove: async () => true, read: async (account) => (account === "github" ? SECRET : undefined), has: async (account) => account === "github", asks: true };

// ---- The project, written once ----------------------------------------------------------------------------------------

type Written = "da fare" | "in corso" | "bloccata" | "in revisione" | "fatta" | "annullata";
interface SpecTask {
  id: string;
  title: string;
  priority: string;
  state: Written;
  departments: string[];
  dependsOn: string[];
  /** For a task done: its «Fatto» entry or issue description ends with a commit. */
  evidence?: boolean;
}
interface SpecPhase {
  id: string;
  name: string;
  file: string;
  status: "completed" | "inProgress" | "todo";
  tasks: SpecTask[];
}

const t = (id: string, title: string, priority: string, state: Written, departments: string[], dependsOn: string[] = [], evidence?: boolean): SpecTask => ({
  id,
  title,
  priority,
  state,
  departments,
  dependsOn,
  ...(evidence === undefined ? {} : { evidence }),
});

const SPEC: SpecPhase[] = [
  {
    id: "F1",
    name: "Base",
    file: "01-base.md",
    status: "completed",
    tasks: [t("F1-01", "Model", "P1", "fatta", ["AISA-04"], [], true), t("F1-02", "Reader", "P2", "fatta", ["AISA"], ["F1-01"], true)],
  },
  {
    id: "F2",
    name: "Lettura",
    file: "02-lettura.md",
    status: "inProgress",
    tasks: [
      t("F2-01", "Done with evidence, after a phase before", "P1", "fatta", ["AISA-04"], ["F1-02"], true),
      t("F2-02", "Done without evidence", "P2", "fatta", ["AISA"], [], false),
      t("F2-03", "In progress", "P1", "in corso", ["AISA-04", "AIWDA"], ["F2-01"]),
      t("F2-04", "In review", "P2", "in revisione", ["AISA"]),
      t("F2-05", "Blocked", "P3", "bloccata", []),
      t("F2-06", "Cancelled", "P3", "annullata", ["AIBPD"]),
      t("F2-07", "Ready", "P2", "da fare", ["AISA"], ["F2-01"]),
      t("F2-08", "Waits for one in progress", "P2", "da fare", ["AISA"], ["F2-03"]),
      t("F2-09", "Waits for a cancelled one", "P3", "da fare", [], ["F2-06"]),
      t("F2-10", "Started before its dependency", "P1", "in corso", ["AISA-04"], ["F2-08"]),
      t("F2-11", "Waits across phases", "P2", "da fare", ["AISA"], ["F1-01", "F2-04"]),
    ],
  },
  {
    id: "F3",
    name: "Dopo",
    file: "03-dopo.md",
    status: "todo",
    tasks: [t("F3-01", "Waits for the previous phase", "P2", "da fare", ["AISA"], ["F2-07"]), t("F3-02", "Ready in a phase to do", "P3", "da fare", ["AICA"])],
  },
];

// ---- plan/ and GitHub from the spec ------------------------------------------------------------------------------------

/** The phase document, the same in both sources; plan/ adds the backlog and «Fatto» at the end, so the lines above match. */
function document(phase: SpecPhase) {
  const checks = phase.status === "completed" ? "\n## Verifiche\n\n- `npm test`: verde\n" : "";
  return `# ${phase.id} — ${phase.name}\n\n**Obiettivo**: the goal of ${phase.id}.\n\n## Criteri di accettazione\n\n- a criterion\n${checks}`;
}

function folder(name: string, withBacklog: boolean) {
  const root = join(temp, name);
  mkdirSync(join(root, "plan"), { recursive: true });
  const rows = SPEC.map((p) => `| ${p.id} | [${p.file}](${p.file}) | ${p.name} | ${T.github.phaseStatus[p.status]} |`);
  writeFileSync(join(root, "plan", "README.md"), `# Plan\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n${rows.join("\n")}\n`);
  for (const phase of SPEC) {
    let text = document(phase);
    if (withBacklog) {
      const backlog = phase.tasks.map((x) => `| ${x.id} | ${x.title} | ${x.priority} | ${x.departments.join(", ")} | ${x.dependsOn.join(", ")} | ${x.state} |`);
      const done = phase.tasks
        .filter((x) => x.state === "fatta")
        .map((x) => (phase.status === "completed" ? `- **${x.id}**: ` : `- ${x.id}: `) + (x.evidence ? `commit \`${COMMIT}\`.` : "done."));
      text += `\n## Backlog\n\n| # | Task | Priorità | Reparto | Dipende da | Stato |\n|---|---|---|---|---|---|\n${backlog.join("\n")}\n\n## Fatto\n\n${done.join("\n")}\n`;
    }
    writeFileSync(join(root, "plan", phase.file), text);
  }
  return root;
}

const NUMBER = new Map(SPEC.flatMap((p) => p.tasks).map((x, i) => [x.id, 10 + i]));
const issueTitle = (x: SpecTask) => `${x.id} — ${x.title}`;

/** The same project as milestones and issues, per the F139 mapping; every URL called is counted. */
function fakeGitHub() {
  const routes: Record<string, unknown> = {
    "owner/state": { private: true },
    "owner/state/milestones?state=all&per_page=100&page=1": SPEC.map((p, i) => ({ number: i + 1, title: `${p.id} — ${p.name}`, state: p.status === "completed" ? "closed" : "open" })),
    "owner/state/issues?state=all&milestone=*&per_page=100&page=1": SPEC.flatMap((p, i) =>
      p.tasks.map((x) => {
        const closed = x.state === "fatta" || x.state === "annullata";
        const labels = [`prio:${x.priority}`, ...x.departments.map((d) => `rep:${d}`), ...(closed || x.state === "da fare" ? [] : [`stato:${x.state}`])];
        return {
          number: NUMBER.get(x.id),
          title: issueTitle(x),
          state: closed ? "closed" : "open",
          state_reason: x.state === "annullata" ? "not_planned" : closed ? "completed" : null,
          labels: labels.map((name) => ({ name })),
          html_url: `https://github.com/owner/state/issues/${NUMBER.get(x.id)}`,
          milestone: { number: i + 1 },
          author_association: "OWNER",
          body: x.evidence ? `What was done.\n\nEvidence: https://github.com/owner/code/commit/${COMMIT}` : "What was done.",
        };
      }),
    ),
    "owner/code/actions/runs?per_page=1": { workflow_runs: [] },
  };
  for (const x of SPEC.flatMap((p) => p.tasks)) {
    routes[`owner/state/issues/${NUMBER.get(x.id)}/dependencies/blocked_by?per_page=100`] = x.dependsOn.map((dep) => {
      const blocker = SPEC.flatMap((p) => p.tasks).find((y) => y.id === dep)!;
      return { number: NUMBER.get(dep), title: issueTitle(blocker), state: "open", author_association: "MEMBER" };
    });
  }
  let calls = 0;
  const get = (async (url: string) => {
    calls++;
    const path = url.replace("https://api.github.com/repos/", "");
    return path in routes ? new Response(JSON.stringify(routes[path]), { status: 200 }) : new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;
  return { get, calls: () => calls };
}

// ---- What `check` and the panel see, the same whatever the source -----------------------------------------------------

const tasksOf = (state: State) => state.phases.flatMap((p) => p.detail?.tasks ?? []);

/** The outcome of `check` without the places, which differ by source: each issue on a task is named by its id. */
function outcome(root: string, state: State) {
  const issues = checkProject(root, state);
  const byPlace = new Map(tasksOf(state).map((x) => [`${x.at.file}:${x.at.line ?? ""}`, x.id]));
  const named = issues.map((i) => `${i.kind} ${byPlace.get(`${i.file}:${i.line ?? ""}`) ?? formatIssue(i)}`).sort();
  return { named, failed: hasProblems(issues), issues };
}

/** The model as the views and `check` read it; dependsOn only for open tasks (GitHub reads none for a closed issue, F139 §7.4). */
const view = (state: State) => ({
  phases: state.phases.map((p) => [p.id, p.status, p.detail?.goal, p.detail?.criteria]),
  tasks: tasksOf(state).map((x: Task) => ({
    id: x.id,
    task: x.task,
    priority: x.priority,
    state: x.state,
    departments: x.departments,
    agents: x.agents,
    evidence: x.evidence,
    blockedBy: x.blockedBy,
    readiness: readiness(x),
    dependsOn: x.state === "done" || x.state === "cancelled" ? null : x.dependsOn,
  })),
});

test("F141-09 (G-L): the same project in plan/ and on GitHub gives the same state and the same outcome of check", async () => {
  const home = join(temp, "home");
  const planRoot = folder("plan-source", true);
  const githubRoot = folder("github-source", false);
  updateRegistry(() => [{ id: projectKey(githubRoot), name: "github-source", root: githubRoot, addedAt: "2026-12-20T10:00:00Z", github: REPOS }], home);
  const fake = fakeGitHub();

  const fromPlan = await resolveState(planRoot, { home, chain });
  const fromGitHub = await resolveState(githubRoot, { home, chain, get: fake.get });
  assert.deepEqual([fromPlan.source, fromGitHub.source, fromGitHub.notice], ["plan", "github", null]);
  assert.ok(fake.calls() > 0);

  // Statuses of phases and tasks, priorities, departments, evidence, dependencies, ready and blocked.
  assert.deepEqual(view(fromGitHub), view(fromPlan));
  const ready = (s: State) => tasksOf(s).filter((x) => readiness(x) === "ready").map((x) => x.id);
  const waiting = (s: State) => tasksOf(s).filter((x) => readiness(x) === "blocked").map((x) => `${x.id} ← ${x.blockedBy.join(", ")}`);
  assert.deepEqual(ready(fromPlan), ["F2-07", "F3-02"]);
  assert.deepEqual(waiting(fromPlan), ["F2-08 ← F2-03", "F2-09 ← F2-06", "F2-11 ← F2-04", "F3-01 ← F2-07"]);
  assert.deepEqual([ready(fromGitHub), waiting(fromGitHub)], [ready(fromPlan), waiting(fromPlan)]);

  // The outcome of check: errors, contradictions and warnings on the same tasks, and the same pass or fail.
  const plan = outcome(planRoot, fromPlan);
  const github = outcome(githubRoot, fromGitHub);
  assert.deepEqual(plan.named, ["contradiction F2-02", "contradiction F2-10", "warning F2-09"], plan.issues.map(formatIssue).join("\n"));
  assert.deepEqual(github.named, plan.named, github.issues.map(formatIssue).join("\n"));
  assert.equal(github.failed, plan.failed);
  // The ready and waiting lines of the text are the same (the problem lines differ only in place and evidence wording).
  assert.equal(checkText([], fromGitHub), checkText([], fromPlan));
  assert.match(checkText([], fromPlan), /F2-07, F3-02/);
  assert.equal(networkCalls, 0);
});

test("F141-09: without network check reads plan/ with the notice and no errors; the Stop hook calls nothing", async () => {
  const home = join(temp, "home-offline");
  const root = folder("offline", false);
  updateRegistry(() => [{ id: projectKey(root), name: "offline", root, addedAt: "2026-12-20T10:00:00Z", github: REPOS }], home);

  // The default fetch is the one that fails: what `check` uses when the computer is offline.
  const state = await resolveState(root, { home, chain });
  assert.ok(networkCalls > 0, "resolveState tried GitHub");
  assert.deepEqual([state.source, state.github, state.notice], ["plan", true, T.github.unavailable.network]);
  assert.deepEqual(state.phases.map((p) => p.id), ["F1", "F2", "F3"]);
  const issues = checkProject(root, state);
  assert.deepEqual(issues.filter((i) => i.kind !== "warning"), [], issues.map(formatIssue).join("\n"));
  assert.equal(checkText(issues, state).split("\n")[0], T.github.unavailable.network);

  const before = networkCalls;
  const local = localState(root, home);
  assert.deepEqual([local.source, local.github, local.notice], ["plan", true, null]);
  assert.deepEqual(checkProject(root, local).filter((i) => i.kind !== "warning"), []);
  assert.equal(networkCalls, before, "the Stop hook reads no network");
});
