// Plan (F66-08): the phase in progress with goal, its GitHub issue (F74), progress, backlog, criteria and the link to its open findings
// (F66-IA-06); all phases with the current one marked.
import { CheckIcon } from "lucide-react";
import { Empty, Inline, LoadingRows, PriorityBadge } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { ViewHeader } from "@/components/shell";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { t } from "@/lib/i18n";
import { isCompleted, splitPriority, type PanelState } from "@/lib/model";
import { href } from "@/lib/route";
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
  const findings = state.project.findings.filter((f) => f.source === open.id).length;
  return (
    <Card>
      <CardHeader>
        <CardDescription className="eyebrow">{t.openPhase}</CardDescription>
        <CardTitle className="text-xl">
          <Inline text={open.title} />
        </CardTitle>
        <p className="text-sm text-muted-foreground">{open.status}</p>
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
        <p className="text-sm">
          {findings > 0 ? (
            <Button variant="link" className="px-0" nativeButton={false} render={<a href={href("findings", "", { source: open.id })} />}>
              {t.phaseFindings(findings)}
            </Button>
          ) : <span className="text-muted-foreground">{t.phaseFindings(0)}</span>}
        </p>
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
          <AllPhases state={state} />
        </>
      )}
    </>
  );
}
