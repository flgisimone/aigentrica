// Backlog (F80-05): every task of every phase in one table, with search and filters for phase, state, department and
// priority in the address, each option with its count. The id opens the task in the inspector, the phase filters by it.
import { useState } from "react";
import { XIcon } from "lucide-react";
import { Assignees, Empty, Failed, Filter, Inline, LoadingRows, PriorityBadge, Readiness, StateBadge } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { StateSource, ViewHeader } from "@/components/shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePlan } from "@/hooks/use-panel";
import { t } from "@/lib/i18n";
import { DEPARTMENTS, filterTasks, planTasks, PRIORITIES, splitPriority, TASK_STATES, type PlanTask, type TaskFilter } from "@/lib/model";
import { href, navigate } from "@/lib/route";
import { cn } from "@/lib/utils";

const counts = (tasks: readonly PlanTask[], f: TaskFilter, key: keyof TaskFilter, options: readonly string[]) =>
  Object.fromEntries(["", ...options].map((o) => [o, filterTasks(tasks, { ...f, [key]: o }).length]));

export function Backlog() {
  const { state, route, inspectHref } = usePanelContext();
  const { plan, loading, failed, reload } = usePlan(state?.planAt);
  const param = (name: string) => route.params.get(name) ?? "";
  const filter: TaskFilter = { q: param("q"), phase: param("phase"), state: param("state"), dept: param("dept"), prio: param("prio") };
  const address = (patch: Partial<TaskFilter>) => href("backlog", "", { ...filter, ...patch });
  const go = (patch: Partial<TaskFilter>) => navigate(address(patch));
  // The search box keeps its own text and replaces the address (no history entry per letter), as in Findings.
  const [query, setQuery] = useState(filter.q);
  const [fromAddress, setFromAddress] = useState(filter.q);
  if (fromAddress !== filter.q) {
    setFromAddress(filter.q);
    setQuery(filter.q);
  }
  const all = planTasks(plan ?? []);
  const shown = filterTasks(all, filter);
  const filtered = Boolean(filter.q || filter.phase || filter.state || filter.dept || filter.prio);
  const stateLabels = { "": t.all, ...t.states };
  const order = new Map((plan ?? []).map((p, i) => [p.id, i]));

  return (
    <>
      <ViewHeader view="backlog">
        <StateSource />
      </ViewHeader>
      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="task-search" className="w-20 text-sm font-normal text-muted-foreground">
            {t.searchTasks}
          </Label>
          <Input
            id="task-search"
            type="search"
            value={query}
            placeholder={t.searchTasksHint}
            className="max-w-xs"
            onChange={(e) => {
              setQuery(e.target.value);
              window.location.replace(address({ q: e.target.value }));
            }}
          />
        </div>
        <Filter label={t.stateFilter} value={filter.state} options={TASK_STATES} labels={stateLabels} counts={counts(all, filter, "state", TASK_STATES)} onChange={(v) => go({ state: v })} />
        <Filter label={t.byDepartment} value={filter.dept} options={DEPARTMENTS} counts={counts(all, filter, "dept", DEPARTMENTS)} onChange={(v) => go({ dept: v })} />
        <Filter label={t.byPriority} value={filter.prio} options={PRIORITIES} counts={counts(all, filter, "prio", PRIORITIES)} onChange={(v) => go({ prio: v })} />
        {filter.phase && (
          <Button variant="outline" size="sm" className="self-start" onClick={() => go({ phase: "" })}>
            <XIcon aria-hidden />
            {t.clearPhase(filter.phase)}
          </Button>
        )}
      </div>
      {plan && (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <p role="status" className="font-mono text-sm text-muted-foreground">
            {t.tasksTotal(shown.length, all.length)}
          </p>
          {filtered && (
            <Button variant="outline" size="sm" onClick={() => go({ q: "", phase: "", state: "", dept: "", prio: "" })}>
              {t.clearFilters}
            </Button>
          )}
        </div>
      )}
      {failed ? (
        <Failed text={t.planFailed} onRetry={reload} />
      ) : loading || !plan ? (
        <LoadingRows rows={6} />
      ) : shown.length === 0 ? (
        <Empty>{filtered ? t.noTasks : t.noPlanTasks}</Empty>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              {t.backlogHead.map((h, i) => (
                <TableHead key={h} className={i === 1 ? "w-full" : ""}>
                  {h}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* The most recent phases first, tasks in plan order inside each (the sort is stable). */}
            {[...shown].sort((a, b) => order.get(b.phase)! - order.get(a.phase)!).map((task) => {
              const [code, why] = splitPriority(task.priority);
              return (
                <TableRow key={`${task.phase}~${task.id}`}>
                  <TableHead scope="row" className="font-mono text-xs font-normal">
                    <a href={inspectHref({ kind: "task", id: task.id })}>{task.id}</a>
                  </TableHead>
                  <TableCell className="min-w-64 whitespace-normal">
                    <Inline text={task.task} />
                    {why && (
                      <span className="block text-xs text-muted-foreground">
                        <Inline text={why} />
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <a href={address({ phase: task.phase })} className={cn(buttonVariants({ variant: "link", size: "xs" }), "px-0 font-mono")}>
                      {task.phase}
                    </a>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <StateBadge state={task.state} />
                      <Readiness task={task} inspectHref={inspectHref} />
                    </div>
                  </TableCell>
                  <TableCell>
                    <Assignees task={task} inspectHref={inspectHref} />
                  </TableCell>
                  <TableCell>{/^P[0-3]$/.test(code) ? <PriorityBadge priority={code} /> : code || "—"}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </>
  );
}
