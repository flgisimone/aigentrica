// Roadmap (F80-04): every phase of plan/README.md with its progress from the phase file, in three sections (in progress,
// to do and on hold, completed), the phase in progress marked. The plan has no dates, so the roadmap has none
// (projects_backlog_epics of Stitch, adapted: phases in place of epics, no owners or estimates). The search (F86-04,
// IA-02) filters the three sections by phase id and title; the counts above stay those of the whole plan.
import { Empty, Failed, Inline, LoadingRows } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { SearchField, useAddressSearch } from "@/components/search";
import { StateSource, ViewHeader } from "@/components/shell";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePlan } from "@/hooks/use-panel";
import { t } from "@/lib/i18n";
import { found, isCompleted, phaseGroup, planTasks, progress, PHASE_GROUPS, type PlanPhase } from "@/lib/model";
import { href } from "@/lib/route";
import { cn } from "@/lib/utils";

const SECTION = { open: () => t.openPhases, next: () => t.nextPhases, completed: () => t.completedPhases };

function PhaseRows({ phases, openId }: { phases: PlanPhase[]; openId: string | undefined }) {
  const { inspectHref } = usePanelContext();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {[...t.phaseHead, t.backlog].map((h, i) => (
            <TableHead key={h} className={i === 1 ? "w-full" : ""}>
              {h}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {phases.map((p) => {
          const tasks = p.detail?.tasks ?? [];
          const { done, total } = progress(tasks);
          return (
            <TableRow key={p.id} data-state={p.id === openId ? "selected" : undefined}>
              <TableHead scope="row" className="font-mono text-xs font-normal">
                <a href={inspectHref({ kind: "phase", id: p.id })}>{p.id}</a>
              </TableHead>
              <TableCell className="min-w-48 whitespace-normal">
                <Inline text={p.summary} />
                {p.detail?.issue?.url && (
                  <a href={p.detail.issue.url} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "link", size: "xs" }), "ml-2 h-auto px-0 font-mono")}>
                    {t.issueLink(p.detail.issue.label)}
                  </a>
                )}
              </TableCell>
              <TableCell className={cn("min-w-32 whitespace-normal", isCompleted(p) && "text-muted-foreground")}>{p.status}</TableCell>
              <TableCell className="min-w-40">
                {p.detail ? (
                  total > 0 ? (
                    <a href={href("backlog", "", { phase: p.id })} className="flex flex-col gap-1 no-underline">
                      <Progress value={(done / total) * 100} aria-label={t.tasksProgress(done, total)} />
                      <span className="font-mono text-xs text-muted-foreground">{t.phaseTasks(done, total)}</span>
                    </a>
                  ) : (
                    <span className="text-xs text-muted-foreground">{t.phaseTasks(0, 0)}</span>
                  )
                ) : (
                  <span className="text-xs text-muted-foreground">{t.phaseNoFile}</span>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function Roadmap() {
  const { state, route } = usePanelContext();
  const { plan, loading, failed, reload } = usePlan(state?.planAt);
  const q = route.params.get("q") ?? "";
  const [query, setQuery] = useAddressSearch(q, (v) => href("roadmap", "", { q: v }));
  const shown = (plan ?? []).filter((p) => found(`${p.id} ${p.summary}`, q));
  const openId = state?.project.openPhase?.id;
  const completed = plan?.filter(isCompleted).length ?? 0;
  const tasks = progress(planTasks(plan ?? []));
  return (
    <>
      <ViewHeader view="roadmap">
        <StateSource />
      </ViewHeader>
      {failed ? (
        <Failed text={t.planFailed} onRetry={reload} />
      ) : loading || !plan ? (
        <LoadingRows rows={6} />
      ) : plan.length === 0 ? (
        <Empty>{state?.project.notice ?? t.noPhases}</Empty>
      ) : (
        <div className="flex flex-col gap-8">
          <div className="grid gap-3 sm:grid-cols-2">
            <Card>
              <CardHeader>
                <CardDescription className="eyebrow">{t.allPhases}</CardDescription>
                <CardTitle className="font-mono text-2xl tabular-nums">
                  {completed}/{plan.length}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Progress value={(completed / plan.length) * 100} aria-label={t.phasesProgress(completed, plan.length)}>
                  <span className="text-sm text-muted-foreground">{t.phasesProgress(completed, plan.length)}</span>
                </Progress>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardDescription className="eyebrow">{t.backlog}</CardDescription>
                <CardTitle className="font-mono text-2xl tabular-nums">
                  {tasks.done}/{tasks.total}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Progress value={tasks.total ? (tasks.done / tasks.total) * 100 : 0} aria-label={t.tasksProgress(tasks.done, tasks.total)}>
                  <span className="text-sm text-muted-foreground">{t.tasksProgress(tasks.done, tasks.total)}</span>
                </Progress>
              </CardContent>
            </Card>
          </div>
          <div className="flex flex-col gap-2">
            <SearchField id="phase-search" label={t.searchPhases} placeholder={t.searchPhasesPlaceholder} value={query} onChange={setQuery} />
            {q.trim() && (
              <p role="status" className="font-mono text-sm text-muted-foreground">
                {t.phasesShownOf(shown.length, plan.length)}
              </p>
            )}
          </div>
          {q.trim() && shown.length === 0 && <Empty>{t.noPhaseMatches}</Empty>}
          {PHASE_GROUPS.map((group) => {
            // The most recent first, as in Plan: the history of a long plan stays at the bottom.
            const phases = shown.filter((p) => phaseGroup(p, openId) === group).reverse();
            if (phases.length === 0) return null;
            return (
              <section key={group} aria-labelledby={`roadmap-${group}`} className="flex flex-col gap-3">
                <h2 id={`roadmap-${group}`} className="flex items-center gap-2 text-lg font-semibold">
                  {SECTION[group]()}
                  <span className="font-mono text-sm font-normal text-muted-foreground">{t.phaseCount(phases.length)}</span>
                </h2>
                <PhaseRows phases={phases} openId={openId} />
              </section>
            );
          })}
          <p className="text-sm text-muted-foreground">{t.roadmapHint}</p>
        </div>
      )}
    </>
  );
}
