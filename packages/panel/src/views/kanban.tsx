// Kanban (F80-06): the tasks by state, of the phase in progress, of one phase or of the whole project, optionally in lanes
// by phase or department (projects_kanban_board of Stitch, adapted). Read-only, as decided in F79: no dragging, no «New
// task». Since F142-05 the writes to GitHub are in the inspector, after an approval in the page. Every column is a section with a heading and a list of
// links, so keyboard and screen readers read the board as lists without a separate view.
import { Assignees, DeptTag, Empty, Failed, Filter, Inline, LoadingRows, PriorityBadge, Readiness, StateBadge } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { StateSource, ViewHeader } from "@/components/shell";
import { Card } from "@/components/ui/card";
import { usePlan } from "@/hooks/use-panel";
import { t } from "@/lib/i18n";
import { byState, citedFindings, findingKey, KANBAN_GROUPS, lanes, planTasks, splitPriority, type Finding, type PlanTask } from "@/lib/model";
import { href, navigate, pick } from "@/lib/route";

const ALL = "all";

function TaskCard({ task, findings, showPhase }: { task: PlanTask; findings: readonly Finding[]; showPhase: boolean }) {
  const { inspectHref } = usePanelContext();
  const [code] = splitPriority(task.priority);
  const cited = citedFindings(task, findings);
  return (
    <Card size="sm" className="gap-2 px-3 py-3 transition-transform duration-(--duration-state) ease-(--ease-state) hover:-translate-y-0.5">
      <a href={inspectHref({ kind: "task", id: task.id })} className="font-mono text-xs">
        {task.id}
        {showPhase && <span className="text-muted-foreground"> · {task.phase}</span>}
      </a>
      <p className="line-clamp-3 text-body-sm">
        <Inline text={task.task} />
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {/^P[0-3]$/.test(code) && <PriorityBadge priority={code} />}
        {(task.agents.length > 0 || task.departments.length > 0) && <Assignees task={task} inspectHref={inspectHref} />}
      </div>
      <Readiness task={task} inspectHref={inspectHref} />
      {cited.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-xs">
          {cited.map((f) => (
            <li key={findingKey(f, findings)}>
              <a href={inspectHref({ kind: "finding", id: findingKey(f, findings) })} className="font-mono">
                {t.cites(f.id)}
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Board({ tasks, findings, showPhase, label }: { tasks: PlanTask[]; findings: readonly Finding[]; showPhase: boolean; label: string }) {
  return (
    // The six columns wrap (one, two, three, six per row) instead of scrolling sideways: no hidden column, no page scroll.
    <div role="region" aria-label={label}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        {byState(tasks).map(({ state, items }) => {
          const id = `kanban-${label.replace(/\W+/g, "-")}-${state}`;
          return (
            <section key={state} aria-labelledby={id} className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-2">
              <h3 id={id} className="flex items-center justify-between gap-2 px-1" aria-label={t.columnCount(t.states[state]!, items.length)}>
                <StateBadge state={state} />
                <span aria-hidden className="font-mono text-xs text-muted-foreground tabular-nums">
                  {items.length}
                </span>
              </h3>
              {items.length === 0 ? (
                <p className="px-1 text-xs text-muted-foreground">{t.emptyColumn}</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {items.map((task) => (
                    <li key={`${task.phase}~${task.id}`}>
                      <TaskCard task={task} findings={findings} showPhase={showPhase} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function Kanban() {
  const { state, route, inspectHref } = usePanelContext();
  const { plan, loading, failed, reload } = usePlan(state?.planAt);
  const openId = state?.project.openPhase?.id;
  // Scope: a phase from the address, the whole project («all»), or by default the phase in progress.
  const scope = route.params.get("phase") || openId || ALL;
  const group = pick(route.params.get("group"), KANBAN_GROUPS);
  const go = (patch: { phase?: string; group?: string }) => navigate(href("kanban", "", { phase: scope, group, ...patch }));
  const all = planTasks(plan ?? []);
  const tasks = scope === ALL ? all : all.filter((x) => x.phase === scope);
  const scopes = [...new Set([openId, scope, ALL].filter((s): s is string => Boolean(s)))];
  const findings = state?.project.findings ?? [];

  return (
    <>
      <ViewHeader view="kanban">
        <StateSource />
      </ViewHeader>
      <p className="mb-4 text-sm text-muted-foreground">
        {state?.source?.kind === "github" ? t.kanbanReadOnlyGitHub : t.kanbanReadOnly}
        {state?.source?.repo && scope !== ALL && (
          <>
            {" "}
            <a href={inspectHref({ kind: "phase", id: scope })}>{t.gh.phaseLink(scope)}</a>
          </>
        )}
      </p>
      <div className="mb-6 flex flex-col gap-3">
        <Filter
          label={t.phaseFilter}
          value={scope}
          options={scopes}
          all={false}
          labels={Object.fromEntries(scopes.map((s) => [s, s === ALL ? t.allPhasesOption : s === openId ? `${s} · ${t.current}` : s]))}
          onChange={(v) => v && go({ phase: v })}
        />
        <Filter
          label={t.groupBy}
          value={group}
          options={KANBAN_GROUPS}
          all={false}
          labels={{ "": t.groupNone, phase: t.groupPhase, dept: t.groupDept }}
          onChange={(v) => go({ group: v })}
        />
      </div>
      {failed ? (
        <Failed text={t.planFailed} onRetry={reload} />
      ) : loading || !plan ? (
        <LoadingRows rows={4} />
      ) : tasks.length === 0 ? (
        <Empty>{t.noPlanTasks}</Empty>
      ) : (
        <div className="flex flex-col gap-8">
          {lanes(tasks, group).map((lane) => (
            <section key={lane.key || "all"} aria-labelledby={lane.key ? `lane-${lane.key}` : undefined} className="flex flex-col gap-3">
              {group !== "" && (
                <h2 id={`lane-${lane.key}`} className="flex items-center gap-2 text-lg font-semibold">
                  {group === "dept" ? lane.key ? <DeptTag code={lane.key} className="text-base" /> : t.noDept : lane.key}
                  <span className="font-mono text-sm font-normal text-muted-foreground">{t.tasksTotal(lane.items.length, lane.items.length)}</span>
                </h2>
              )}
              <Board tasks={lane.items} findings={findings} showPhase={scope === ALL && group !== "phase"} label={group === "" ? t.kanbanBoard : `${t.kanbanBoard} ${lane.key || t.noDept}`} />
            </section>
          ))}
        </div>
      )}
    </>
  );
}
