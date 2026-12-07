// Plan (F66-08, F78-04): the phase in progress with goal, its GitHub issue (F74), progress, its open findings opening in the
// inspector, backlog, criteria and the agents of the session (D4); all phases with the current one marked.
import { CheckIcon } from "lucide-react";
import { DeptTag, Empty, Inline, LoadingRows, PriorityBadge, StatusBadge } from "@/components/common";
import { PhaseFindings } from "@/components/inspector";
import { usePanelContext } from "@/components/panel-context";
import { ViewHeader } from "@/components/shell";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { t } from "@/lib/i18n";
import { chain, dept, isCompleted, isInProgress, latestByAgent, splitPriority, type PanelState } from "@/lib/model";
import { cn } from "@/lib/utils";

function OpenPhase({ state }: { state: PanelState }) {
  const { inspectHref } = usePanelContext();
  const open = state.project.openPhase;
  if (!open) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t.openPhase}</CardTitle>
        </CardHeader>
        <CardContent>
          <Empty>{state.project.notice ?? t.noOpenPhase}</Empty>
        </CardContent>
      </Card>
    );
  }
  const done = open.tasks.filter((x) => x.done).length;
  const others = state.project.phases.filter((p) => p.id !== open.id && isInProgress(p));
  return (
    <Card>
      <CardHeader>
        <CardDescription className="eyebrow">{t.openPhase}</CardDescription>
        <CardTitle className="text-xl">
          <Inline text={open.title} />
        </CardTitle>
        <p className="text-sm text-muted-foreground">{open.status}</p>
        {/* F87-01: with more phases in progress the card shows the session's one, the others are listed with a link. */}
        {others.length > 0 && (
          <p className="text-sm">
            <span className="text-muted-foreground">{t.alsoInProgress}: </span>
            {others.map((p, i) => (
              <span key={p.id}>
                {i > 0 && " · "}
                <a href={inspectHref({ kind: "phase", id: p.id })} className="font-mono">
                  {p.id}
                </a>
              </span>
            ))}
          </p>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {open.goal && (
          <section className="flex flex-col gap-1">
            <h3 className="eyebrow">{t.goal}</h3>
            <p>
              <Inline text={open.goal} />
            </p>
          </section>
        )}
        {open.issue && (
          <section className="flex flex-col gap-1">
            <h3 className="eyebrow">{t.issue}</h3>
            <p>
              {open.issue.url ? (
                // A plain <a> with the link style: Button with render would give it role="button".
                <a href={open.issue.url} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "link" }), "h-auto px-0")}>
                  {t.issueLink(open.issue.label)}
                </a>
              ) : (
                open.issue.label
              )}
            </p>
          </section>
        )}
        <PhaseFindings state={state} phase={open.id} />
        <section className="flex flex-col gap-3">
          <h3 className="font-medium">{t.backlog}</h3>
          {open.tasks.length === 0 ? (
            <Empty>{t.noBacklog}</Empty>
          ) : (
            <>
              <Progress value={(done / open.tasks.length) * 100} aria-label={t.tasksProgress(done, open.tasks.length)}>
                <span className="text-sm text-muted-foreground">{t.tasksProgress(done, open.tasks.length)}</span>
              </Progress>
              <Table>
                <TableHeader>
                  <TableRow>
                    {t.taskHead.map((h, i) => (
                      <TableHead key={h} className={i === 1 ? "w-full" : ""}>
                        {h}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {open.tasks.map((task) => {
                    const [code, why] = splitPriority(task.priority);
                    return (
                      <TableRow key={task.id}>
                        <TableHead scope="row" className="font-mono text-xs font-normal">
                          <a href={inspectHref({ kind: "task", id: task.id })}>{task.id}</a>
                        </TableHead>
                        <TableCell className="whitespace-normal">
                          <Inline text={task.task} />
                          {why && (
                            <span className="block text-xs text-muted-foreground">
                              <Inline text={why} />
                            </span>
                          )}
                        </TableCell>
                        <TableCell>{/^P[0-3]$/.test(code) ? <PriorityBadge priority={code} /> : code}</TableCell>
                        <TableCell>
                          {task.done ? (
                            <span className="inline-flex items-center gap-1 text-ok">
                              <CheckIcon aria-hidden className="size-4" />
                              {t.done}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">{t.todo}</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </>
          )}
        </section>
        {open.criteria.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="font-medium">{t.criteria}</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {open.criteria.map((c) => (
                <li key={c}>
                  <Inline text={c} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardContent>
    </Card>
  );
}

/** The agents called in the session, by department (D4): the server does not know which agents belong to a phase. */
function SessionAgents({ state }: { state: PanelState }) {
  const { inspectHref } = usePanelContext();
  const agents = latestByAgent(chain(state.activity, state.questions));
  const departments = [...new Set(agents.map(dept))].sort();
  return (
    <section aria-labelledby="session-agents" className="mt-8 flex flex-col gap-3">
      <h2 id="session-agents" className="text-lg font-semibold">
        {t.sessionAgents}
      </h2>
      <p className="text-sm text-muted-foreground">{t.sessionAgentsHint}</p>
      {agents.length === 0 ? (
        <Empty>{t.noSessionAgents}</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {departments.map((d) => (
            <section key={d} aria-labelledby={`plan-dept-${d}`} className="flex flex-col gap-2 rounded-lg border bg-card p-3">
              <h3 id={`plan-dept-${d}`}>
                <DeptTag code={d} />
              </h3>
              <ul className="flex flex-col gap-2">
                {agents
                  .filter((a) => dept(a) === d)
                  .map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <a href={inspectHref({ kind: "agent", id: a.id })}>{a.codeName}</a>
                      <StatusBadge status={a.status} />
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

function AllPhases({ state }: { state: PanelState }) {
  const { inspectHref } = usePanelContext();
  const { phases, openPhase } = state.project;
  const completed = phases.filter(isCompleted).length;
  return (
    <section aria-labelledby="all-phases" className="mt-8 flex flex-col gap-3">
      <h2 id="all-phases" className="text-lg font-semibold">
        {t.allPhases}
      </h2>
      {phases.length === 0 ? (
        <Empty>{t.noPhases}</Empty>
      ) : (
        <>
          <Progress value={(completed / phases.length) * 100} aria-label={t.phasesProgress(completed, phases.length)}>
            <span className="text-sm text-muted-foreground">{t.phasesProgress(completed, phases.length)}</span>
          </Progress>
          <Table>
            <TableHeader>
              <TableRow>
                {t.phaseHead.map((h, i) => (
                  <TableHead key={h} className={i === 1 ? "w-full" : ""}>
                    {h}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...phases].reverse().map((p) => {
                const current = openPhase?.id === p.id;
                return (
                  <TableRow key={p.id} data-state={current ? "selected" : undefined}>
                    <TableHead scope="row" className="font-mono text-xs font-normal">
                      <a href={inspectHref({ kind: "phase", id: p.id })}>{p.id}</a>
                    </TableHead>
                    <TableCell className="whitespace-normal">
                      <Inline text={p.summary} />
                      {current && (
                        <Badge variant="secondary" className="ml-2">
                          {t.current}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className={isCompleted(p) ? "text-muted-foreground" : ""}>{p.status}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </>
      )}
    </section>
  );
}

export function Plan() {
  const { state } = usePanelContext();
  return (
    <>
      <ViewHeader view="plan" />
      {!state ? (
        <LoadingRows rows={6} />
      ) : (
        <>
          <OpenPhase state={state} />
          <SessionAgents state={state} />
          <AllPhases state={state} />
        </>
      )}
    </>
  );
}
