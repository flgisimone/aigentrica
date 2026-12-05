// The inspector (F76-03): one Sheet for an agent, a call, a phase, a backlog task or a finding, opened from the address
// (?inspect=kind:id, F76-IA-03) so it can be copied and Back closes it. It replaces the agent Sheet of F66. Its content
// reads the shared state: an SSE update re-renders it without closing it or moving the focus (F76-A11Y-03). Esc and the
// close button replace the address without the parameter, and Base UI gives the focus back to the element that opened it.
import { useRef } from "react";
import { CopyButton, DeptTag, Failed, Inline, LoadingRows, PriorityBadge, StatusBadge } from "@/components/common";
import { QuestionForm, RateForm } from "@/components/forms";
import { usePanelContext } from "@/components/panel-context";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { date, t, time, tokens } from "@/lib/i18n";
import { useCatalog, useFindingDetail, useResource } from "@/hooks/use-panel";
import {
  callsOf,
  chain,
  dept,
  evalKey,
  findFinding,
  findingKey,
  isOrchestration,
  isPhaseSource,
  splitPriority,
  type Call,
  type CatalogEntry,
  type EvalResult,
  type Finding,
  type PanelState,
} from "@/lib/model";
import { href, type Inspect } from "@/lib/route";
import { cn } from "@/lib/utils";

function Text({ text }: { text: string }) {
  return <p className="text-body-md whitespace-pre-wrap break-words">{text}</p>;
}

/** What a call delivered, or why there is nothing yet. */
function ReportOf({ call }: { call: Call }) {
  if (call.report) return <Text text={call.report} />;
  const reason = call.status === "coordinating" ? t.coordinatingText : call.status === "working" || call.status === "waiting" ? t.workingText : t.noReport;
  return <p className="text-body-md text-muted-foreground">{reason}</p>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="eyebrow">{label}</dt>
      <dd className="text-body-md">{children}</dd>
    </div>
  );
}

function OpenIn({ to, view }: { to: string; view: string }) {
  return (
    // A plain <a> with the button style: Button with render would give it role="button" (#109).
    <a href={to} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}>
      {t.openView(view)}
    </a>
  );
}

interface Shown {
  title: React.ReactNode;
  description: React.ReactNode;
  header?: React.ReactNode;
  dept?: string;
  body: React.ReactNode;
}

/** What the catalogue says of an agent (F77-04, D4): recommended model and, if a team is chosen, whether it is in it. */
function CatalogFields({ entry, catalog, status }: { entry: CatalogEntry; catalog: readonly CatalogEntry[]; status?: React.ReactNode }) {
  return (
    <dl className="flex flex-col gap-3">
      {status && <Field label={t.statusLabel}>{status}</Field>}
      <Field label={t.modelLabel}>{t.models[entry.model] ?? entry.model}</Field>
      {catalog.some((a) => !a.team) && <Field label={t.teamLabel}>{entry.team ? t.inTeam : t.notInTeam}</Field>}
    </dl>
  );
}

/**
 * An agent, or one of its calls (id «AISA-02@<time>»): that call whole, the others below, the open questions while it
 * waits, «Rate». An agent never called in the session shows what the catalogue says of it (F77-04).
 */
function agentView(state: PanelState, target: Inspect, catalog: readonly CatalogEntry[] | null): Shown | null {
  const [id, at] = target.kind === "call" ? target.id.split("@") : [target.id, undefined];
  const mine = callsOf(chain(state.activity, state.questions), id!);
  const main = (at ? mine.find((c) => c.time === at) : mine[0]) ?? null;
  const entry = catalog?.find((a) => a.id === id);
  if (!main) {
    if (!entry || target.kind === "call") return null;
    return {
      dept: dept(entry),
      title: (
        <>
          {entry.codeName}
          {entry.director && <Badge variant="outline">{t.director}</Badge>}
        </>
      ),
      description: `${entry.role} · ${t.department(entry.department)}`,
      body: <CatalogFields entry={entry} catalog={catalog!} status={<StatusBadge status="never" />} />,
    };
  }
  const others = mine.filter((c) => c !== main);
  return {
    dept: dept(main),
    title: (
      <>
        {main.codeName}
        {main.director && <Badge variant="outline">{t.director}</Badge>}
      </>
    ),
    description: `${main.role} · ${t.department(main.department)}`,
    header: (
      <div className="flex flex-wrap items-center gap-2 text-body-sm text-muted-foreground">
        <StatusBadge status={main.status} />
        <span className="font-mono">
          {t.callN(main.n)} · <time dateTime={main.time}>{time(main.time)}</time>
        </span>
      </div>
    ),
    body: (
      <>
        {main.status === "waiting" && (
          <section className="flex flex-col gap-3">
            <h3 className="eyebrow">{t.openQuestions}</h3>
            {state.questions.map((q) => (
              <QuestionForm key={q.id} question={q} />
            ))}
          </section>
        )}
        <section className="flex flex-col gap-1.5">
          <h3 className="eyebrow">{t.task}</h3>
          {main.task ? <Text text={main.task} /> : <p className="text-body-md text-muted-foreground">—</p>}
        </section>
        <section className="flex flex-col gap-1.5">
          <h3 className="eyebrow">{t.report}</h3>
          <ReportOf call={main} />
        </section>
        {others.length > 0 && (
          <Accordion>
            <AccordionItem value="earlier">
              <AccordionTrigger>{t.earlier(others.length)}</AccordionTrigger>
              <AccordionContent>
                <ol className="flex flex-col gap-4">
                  {others.map((c) => (
                    <li key={c.time} className="flex flex-col gap-1.5 border-l pl-3">
                      <p className="font-mono text-body-sm text-muted-foreground">
                        {t.callN(c.n)} · <time dateTime={c.time}>{time(c.time)}</time>
                      </p>
                      {c.task && <Text text={c.task} />}
                      <ReportOf call={c} />
                    </li>
                  ))}
                </ol>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        )}
        {entry && <CatalogFields entry={entry} catalog={catalog!} />}
        {state.rating && (
          <>
            <Separator />
            <section className="flex flex-col gap-3">
              <h3 className="text-headline-sm font-semibold">{t.rate}</h3>
              <RateForm agent={main} />
            </section>
          </>
        )}
      </>
    ),
  };
}

function phaseView(state: PanelState, id: string): Shown | null {
  const phase = state.project.phases.find((p) => p.id === id);
  if (!phase) return null;
  const open = state.project.openPhase?.id === id ? state.project.openPhase : null;
  const done = open ? open.tasks.filter((x) => x.done).length : 0;
  return {
    title: open ? <Inline text={open.title} /> : phase.id,
    description: t.inspectorKinds.phase,
    body: (
      <>
        <dl className="flex flex-col gap-3">
          <Field label={t.statusLabel}>{phase.status}</Field>
          <Field label={t.views.plan}>
            <Inline text={phase.summary} />
          </Field>
          {open?.goal && (
            <Field label={t.goal}>
              <Inline text={open.goal} />
            </Field>
          )}
          {open && open.tasks.length > 0 && <Field label={t.backlog}>{t.tasksProgress(done, open.tasks.length)}</Field>}
          {phase.file && (
            <Field label={t.file}>
              <span className="font-mono">plan/{phase.file}</span>
            </Field>
          )}
        </dl>
        <PhaseFindings state={state} phase={phase.id} />
        <OpenIn to={href("plan")} view={t.views.plan} />
      </>
    ),
  };
}

/** The open findings of a phase (F78-04, D4): up to five, each opening the finding, then a link to all of them. */
export function PhaseFindings({ state, phase, max = 5 }: { state: PanelState; phase: string; max?: number }) {
  const { inspectHref } = usePanelContext();
  const all = state.project.findings;
  const mine = all.filter((f) => f.source === phase);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="eyebrow">{t.phaseOpenFindings}</h3>
      {mine.length === 0 ? (
        <p className="text-body-md text-muted-foreground">{t.phaseFindings(0)}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {mine.slice(0, max).map((f) => (
              <li key={findingKey(f, all)} className="flex items-start gap-2 text-body-md">
                <PriorityBadge priority={f.priority} />
                <a href={inspectHref({ kind: "finding", id: findingKey(f, all) })} className="min-w-0 break-words">
                  <Inline text={f.title} />
                </a>
              </li>
            ))}
          </ul>
          {mine.length > max && (
            <a href={href("findings", "", { source: phase })} className={cn(buttonVariants({ variant: "link" }), "h-auto self-start px-0")}>
              {t.allPhaseFindings(mine.length)}
            </a>
          )}
        </>
      )}
    </section>
  );
}

function taskView(state: PanelState, id: string): Shown | null {
  const task = state.project.openPhase?.tasks.find((x) => x.id === id);
  if (!task) return null;
  const [prio, reason] = splitPriority(task.priority);
  return {
    title: <span className="font-mono">{task.id}</span>,
    description: t.inspectorKinds.task,
    body: (
      <>
        <Text text={task.task} />
        <dl className="flex flex-col gap-3">
          <Field label={t.priority}>
            <span className="flex flex-wrap items-center gap-2">
              <PriorityBadge priority={prio} />
              {reason}
            </span>
          </Field>
          <Field label={t.statusLabel}>{task.done ? t.done : t.todo}</Field>
        </dl>
        <PhaseLink id={state.project.openPhase!.id} />
        <OpenIn to={href("plan")} view={t.views.plan} />
      </>
    ),
  };
}

/** Opens the inspector on a phase, keeping the view below (F78, «without losing the starting view»). */
function PhaseLink({ id }: { id: string }) {
  const { inspectHref } = usePanelContext();
  return (
    <a href={inspectHref({ kind: "phase", id })} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}>
      {t.phaseOf(id)}
    </a>
  );
}

/** What the audit file says of a finding (F78-02, D3), read from /api/finding when the inspector opens it. */
function AuditDetail({ finding }: { finding: Finding }) {
  const { detail, loading, failed, reload } = useFindingDetail(finding.source, finding.id);
  if (loading) return <LoadingRows rows={3} />;
  if (failed) return <Failed text={t.detailFailed} onRetry={reload} />;
  if (!detail) return <p className="text-body-md text-muted-foreground">{t.detailGone}</p>;
  const block = (label: string, text: string) =>
    text && (
      <section className="flex flex-col gap-1.5">
        <h3 className="eyebrow">{label}</h3>
        <Text text={text} />
      </section>
    );
  return (
    <>
      {block(t.description, detail.description)}
      {detail.evidence.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className="eyebrow">{t.evidence}</h3>
          {detail.evidence.length === 1 ? (
            <Text text={detail.evidence[0]!} />
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-body-md break-words">
              {detail.evidence.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </section>
      )}
      {block(t.rationale, detail.rationale)}
      {block(t.recommendation, detail.recommendation)}
      {(detail.where || detail.issue) && (
        <dl className="flex flex-col gap-3">
          {detail.where && (
            <Field label={t.where}>
              <span className="font-mono break-all">{detail.where}</span>
            </Field>
          )}
          {detail.issue && (
        <Field label={t.issue}>
          {detail.issue.url ? (
            <a href={detail.issue.url} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "link" }), "h-auto px-0")}>
              {t.issueLink(detail.issue.label)}
            </a>
              ) : (
                detail.issue.label
              )}
            </Field>
          )}
        </dl>
      )}
      {detail.challenges.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="eyebrow">{t.challenges(detail.challenges.length)}</h3>
          <ol className="flex flex-col gap-3">
            {detail.challenges.map((c, i) => (
              <li key={i} className="flex flex-col gap-1 border-l pl-3 text-body-md">
                <span className="font-mono text-body-sm text-muted-foreground">{t.challengeBy(c.by, c.status)}</span>
                {c.evidence && <Text text={c.evidence} />}
                {c.decidedBy && <span className="text-body-sm">{t.decidedBy(c.decidedBy, c.reason)}</span>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

function findingView(state: PanelState, key: string): Shown | null {
  const f = findFinding(state.project.findings, key);
  if (!f) return null;
  const phase = isPhaseSource(f.source);
  return {
    title: <Inline text={f.title} />,
    description: (
      <span className="font-mono">
        {t.inspectorKinds.finding} {f.id}
      </span>
    ),
    body: (
      <>
        <dl className="flex flex-col gap-3">
          <Field label={t.priority}>{f.priority ? <PriorityBadge priority={f.priority} /> : t.priorities[""]}</Field>
          {f.department && (
            <Field label={t.departmentLabel}>
              <DeptTag code={f.department} />
            </Field>
          )}
          <Field label={t.statusLabel}>{f.status ?? t.noStatus}</Field>
          <Field label={t.source}>
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono break-all">{phase ? f.source : `audit/${f.source}`}</span>
              {!phase && <CopyButton text={`audit/${f.source}`} label={t.copyPlace} />}
            </span>
          </Field>
        </dl>
        {phase ? <p className="text-body-sm text-muted-foreground">{t.phaseFindingNote}</p> : f.id && <AuditDetail finding={f} />}
        {phase && <PhaseLink id={f.source} />}
        <OpenIn to={href("findings", "", { source: f.source })} view={t.views.findings} />
      </>
    ),
  };
}

/** A saved eval measurement (F78-06, D6): what was found, missed and false, the declared configuration, the reference. */
function EvalBody({ id }: { id: string }) {
  const evals = useResource<EvalResult[]>("/api/eval", true);
  if (evals.loading && !evals.data) return <LoadingRows rows={3} />;
  if (evals.failed || !evals.data) return <Failed text={t.evalUnreadable} onRetry={evals.reload} />;
  const r = evals.data.find((x) => evalKey(x) === id);
  if (!r) return <p className="text-body-md text-muted-foreground">{t.gone}</p>;
  const list = (items: string[]) => (items.length === 0 ? t.none : <span className="font-mono">{items.join(", ")}</span>);
  return (
    <dl className="flex flex-col gap-3">
      <Field label={t.evalHead[0]!}>{date(r.date)}</Field>
      <Field label={`${t.found}${isOrchestration(r) ? ` (${t.evalCriteria})` : ""}`}>{list(r.found)}</Field>
      <Field label={t.missed}>{list(r.missed)}</Field>
      <Field label={t.falseLabel}>{r.false}</Field>
      <Field label={t.extraLabel}>{r.extra}</Field>
      <Field label={t.evalHead[6]!}>{r.holds === null ? t.evalNoReference : r.holds ? t.evalHolds : t.evalFails}</Field>
      <Field label={t.configLabel}>{[r.client, r.model, r.effort].filter(Boolean).join(" · ") || t.evalNotDeclared}</Field>
      <Field label={t.tokensLabel}>{r.tokens === null ? t.evalNotAvailable : tokens(r.tokens)}</Field>
      {r.reference && <Field label={t.referenceLabel}>{t.reference(r.reference.opusFound, r.reference.opusFalse, r.reference.version, r.reference.date)}</Field>}
      <Field label={t.versionLabel}>{r.version}</Field>
      {r.byAgent && (
        <Field label={t.byAgentLabel}>
          <ul className="flex flex-col gap-1">
            {Object.entries(r.byAgent).map(([agent, c]) => (
              <li key={agent}>
                <span className="font-mono">{agent}</span> · {t.agentCounts(c.found.length, c.false, c.findings)}
              </li>
            ))}
          </ul>
        </Field>
      )}
    </dl>
  );
}

function evalView(id: string): Shown {
  const [, kase = "", agent = ""] = id.split("~");
  return {
    title: <span className="font-mono">{kase === "orchestration-newsletter" ? kase : `${kase} · ${agent}`}</span>,
    description: t.inspectorKinds.eval,
    body: <EvalBody id={id} />,
  };
}

function shown(state: PanelState, target: Inspect, catalog: readonly CatalogEntry[] | null): Shown | null {
  if (target.kind === "agent" || target.kind === "call") return agentView(state, target, catalog);
  if (target.kind === "phase") return phaseView(state, target.id);
  if (target.kind === "task") return taskView(state, target.id);
  if (target.kind === "eval") return evalView(target.id);
  return findingView(state, target.id);
}

export function InspectorSheet() {
  const { state, inspecting, closeInspect } = usePanelContext();
  // The title takes the focus when the Sheet opens: the first control may be the rating, at the bottom (F66-15).
  const title = useRef<HTMLHeadingElement>(null);
  const { catalog } = useCatalog();
  const view = state && inspecting ? shown(state, inspecting, catalog) : null;
  return (
    <Sheet open={inspecting !== null} onOpenChange={(open) => !open && closeInspect()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-xl" initialFocus={title}>
        <SheetHeader className="border-b" data-dept={view?.dept}>
          <SheetTitle ref={title} tabIndex={-1} className="flex flex-wrap items-center gap-2 pr-8 text-headline-md outline-none">
            {view ? view.title : inspecting ? <span className="font-mono">{inspecting.id}</span> : null}
          </SheetTitle>
          <SheetDescription>{view ? view.description : inspecting ? t.inspectorKinds[inspecting.kind] : null}</SheetDescription>
          {view?.header}
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-5 p-4">{view ? view.body : state ? <p className="text-body-md text-muted-foreground">{t.gone}</p> : <p className="text-body-md">{t.loading}</p>}</div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
