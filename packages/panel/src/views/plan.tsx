// Plan (F66-08, F78-04): the phase in progress with goal, its GitHub issue (F74), progress, its open findings opening in the
// inspector, backlog, criteria and the agents of the session (D4); all phases with the current one marked.
import { CopyButton, DeptTag, Empty, Inline, LoadingRows, PriorityBadge, Readiness, StateBadge, StatusBadge } from "@/components/common";
import { PhaseFindings } from "@/components/inspector";
import { usePanelContext } from "@/components/panel-context";
import { StateSource, ViewHeader } from "@/components/shell";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { t } from "@/lib/i18n";
import { chain, dept, isCompleted, isInProgress, latestByAgent, splitPriority, type PanelState } from "@/lib/model";
import { composeResume } from "@/lib/resume";
import { cn } from "@/lib/utils";
import { TerminalIcon } from "lucide-react";
import { useState } from "react";

/**
 * F128-03: resume the phase in a new Claude Code session. The link carries the served root and the message composed from
 * the plan, both shown before opening (SEC-127-05); Claude Code asks to confirm the folder and waits for Enter (F127-03).
 */
function ResumePhase({ state }: { state: PanelState }) {
  const [open, setOpen] = useState(false);
  const resume = composeResume(state.project, state.project.root, t.resumeLink);
  if (!resume) return null;
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <TerminalIcon aria-hidden />
        {t.resumeLink.button}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.resumeLink.title}</DialogTitle>
            <DialogDescription>{t.resumeLink.description}</DialogDescription>
          </DialogHeader>
          <dl className="flex flex-col gap-1 text-sm">
            <dt className="eyebrow">{t.resumeLink.folder}</dt>
            <dd className="font-mono break-all">{resume.folder}</dd>
          </dl>
          <label className="flex flex-col gap-1 text-sm">
            <span className="eyebrow">{t.resumeLink.message}</span>
            <Textarea readOnly value={resume.message} className="font-mono text-xs" />
          </label>
          {!resume.terminal && (
            <Alert>
              <AlertDescription>{t.resumeLink.tooLong}</AlertDescription>
            </Alert>
          )}
          <p className="text-xs text-muted-foreground">{t.resumeLink.hint}</p>
          <DialogFooter>
            <CopyButton text={resume.message} label={t.resumeLink.copy} />
            {/* ponytail: claude://code/new (resume.desktop) stays hidden until F128-04 tries it in Claude's desktop app. */}
            {resume.terminal && (
              // A plain <a> with the button style, as the issue link: it opens a URL, it is not a page action.
              <a href={resume.terminal} className={buttonVariants({ size: "sm" })}>
                {t.resumeLink.terminal}
              </a>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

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
        <CardAction>
          <ResumePhase state={state} />
        </CardAction>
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
                          <div className="flex flex-col items-start gap-1">
                            {/* F96-05: the written state, as in Backlog and Kanban, so «Blocked» is not read as «To do». */}
                            <StateBadge state={task.state} />
                            <Readiness task={task} inspectHref={inspectHref} />
                          </div>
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
      <ViewHeader view="plan">
        <StateSource />
      </ViewHeader>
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
