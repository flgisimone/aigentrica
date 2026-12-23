// Operations (F76-05, F76-07), the landing view, on the operations_dashboard mockup adapted: the state of the project in
// six numbers, what needs you inline with its action, one card per live session with its questions and its agents
// (F140-06, §1.4), and the recent activity. Every number
// comes from the server's state; «failed» and «blocked» do not exist (decision «Execution controls (F76)»).
import { ArrowRightIcon, HistoryIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { EventStream } from "@/components/activity";
import { DeptTag, Empty, Failed, Inline, LoadingRows, Metric, PriorityBadge, StatusBadge } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { ClosedQuestions } from "@/components/forms";
import { NewSession } from "@/components/new-session";
import { AlertItem, QuestionList } from "@/components/sheets";
import { ViewHeader } from "@/components/shell";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { useResource } from "@/hooks/use-panel";
import { getJson } from "@/lib/api";
import { date, t, time, tokens } from "@/lib/i18n";
import { alerts, chain, dept, findingKey, latestByAgent, recentTokens, sessionMetrics, type LiveSession, type PanelState, type SessionSummary, type UsageReport } from "@/lib/model";
import { href } from "@/lib/route";

const RECENT = 8;

function Section({ id, title, more, children }: { id: string; title: string; more?: { to: string; label: string } | undefined; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-headline-md font-semibold">
          {title}
        </h2>
        {more && (
          // Plain <a> with the button style, not Button with render, which adds role="button" (#109).
          <a href={more.to} className={buttonVariants({ variant: "link", size: "sm" })}>
            {more.label}
            <ArrowRightIcon aria-hidden data-icon="inline-end" />
          </a>
        )}
      </div>
      {children}
    </section>
  );
}

function TokensMetric() {
  const usage = useResource<UsageReport>("/api/usage", true);
  const recent = usage.data ? recentTokens(usage.data.byDay) : null;
  if (usage.loading && !usage.data) return <LoadingRows rows={1} className="min-h-24 [&>*]:h-24" />;
  if (usage.failed || !recent) return <Failed text={t.usageUnreadable} onRetry={usage.reload} />;
  if (usage.data!.total.requests === 0) return <Metric label={t.metricTokens} value="—" note={t.noClaudeFiles} to={href("usage")} />;
  return <Metric label={t.metricTokens} value={tokens(recent.today)} note={t.metricTokensWeek(tokens(recent.week))} to={href("usage")} />;
}

function Status({ state }: { state: PanelState }) {
  const { updatedAt } = usePanelContext();
  const m = sessionMetrics(state);
  return (
    <section aria-labelledby="ops-status" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ops-status" className="text-headline-md font-semibold">
          {t.sessionStatus}
        </h2>
        {updatedAt && <span className="text-body-sm text-muted-foreground">{t.updatedAt(time(updatedAt))}</span>}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Metric label={t.metricWorking} value={m.working} note={t.metricWorkingOf(m.used)} to={href("agents", "directory")} tone={m.working > 0 ? "ok" : undefined} />
        <Metric label={t.metricWaiting} value={m.waiting} tone={m.waiting > 0 ? "warn" : undefined} to={href("agents", "directory")} />
        <Metric label={t.metricSilent} value={m.silent} to={href("agents", "directory")} />
        <Metric label={t.metricQuestions} value={m.questions} tone={m.questions > 0 ? "warn" : undefined} />
        <Metric label={t.metricCritical} value={m.critical} to={href("findings")} tone={m.critical > 0 ? "warn" : undefined} />
        <TokensMetric />
      </div>
    </section>
  );
}

/** F76-07: questions, notices, contradictions and P0 findings, each with its action. */
function Attention({ state }: { state: PanelState }) {
  const { closed, inspectHref } = usePanelContext();
  const notices = alerts(state);
  const p0 = state.project.findings.filter((f) => f.priority === "P0");
  if (closed.length === 0 && notices.length === 0 && p0.length === 0) {
    // The questions are in their session's card below (F140-06): «nothing to decide» only when there are none.
    return state.questions.length > 0 ? null : <p className="text-body-md text-muted-foreground">{t.attentionEmpty}</p>;
  }
  return (
    <section aria-labelledby="ops-attention" className="flex flex-col gap-4 rounded-xl bg-secondary p-4 ring-1 ring-warn/40 md:p-5">
      <h2 id="ops-attention" className="text-headline-md font-semibold">
        {t.attention}
      </h2>
      <ClosedQuestions />
      {p0.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-headline-sm font-semibold">{t.p0Head(p0.length)}</h3>
          <ItemGroup className="gap-2">
            {p0.map((f) => (
              <div role="listitem" key={`${f.source} ${f.id}`}>
                <Item variant="outline" className="bg-card">
                  <ItemContent>
                    <ItemTitle className="flex-wrap">
                      <PriorityBadge priority={f.priority} />
                      <span className="font-mono text-body-sm text-muted-foreground">{f.id}</span>
                      <Inline text={f.title} />
                    </ItemTitle>
                  </ItemContent>
                  <ItemActions>
                    <a href={inspectHref({ kind: "finding", id: findingKey(f, state.project.findings) })} className={buttonVariants({ variant: "outline", size: "sm" })}>
                      {t.open}
                    </a>
                  </ItemActions>
                </Item>
              </div>
            ))}
          </ItemGroup>
        </div>
      )}
      {notices.length > 0 && (
        <ItemGroup className="gap-2">
          {notices.map((a) => (
            <AlertItem key={a.kind} alert={a} />
          ))}
        </ItemGroup>
      )}
    </section>
  );
}

const firstLine = (text: string) => text.split("\n")[0]!;

/** The agents of one live session, the latest call of each. */
function Agents({ activity, questions }: { activity: PanelState["activity"]; questions: PanelState["questions"] }) {
  const { inspectHref } = usePanelContext();
  const agents = latestByAgent(chain(activity, questions));
  return agents.length === 0 ? (
        <Empty>{t.noActivity}</Empty>
      ) : (
        <ItemGroup className="gap-2">
          {agents.map((a) => (
            <div role="listitem" key={a.id}>
              <Item variant="outline" render={<a href={inspectHref({ kind: "agent", id: a.id })} />} className="items-start bg-card hover:bg-secondary">
                <ItemContent className="min-w-0">
                  <ItemTitle className="flex-wrap text-body-md">
                    {a.codeName}
                    <DeptTag code={dept(a)} />
                  </ItemTitle>
                  <ItemDescription className="text-body-sm">{a.role}</ItemDescription>
                  {a.task && <ItemDescription className="line-clamp-1 text-body-sm text-foreground">{firstLine(a.task)}</ItemDescription>}
                </ItemContent>
                <ItemActions className="flex-col items-end gap-1">
                  <StatusBadge status={a.status} />
                  <time dateTime={a.time} className="font-mono text-mono-sm text-muted-foreground">
                    {time(a.time)}
                  </time>
                </ItemActions>
              </Item>
            </div>
          ))}
        </ItemGroup>
      );
}

/** One live session (§1.4): when it started, its questions with their action, its agents at work. */
function SessionCard({ live, state }: { live: LiveSession; state: PanelState }) {
  const id = `ops-s-${live.session}`;
  const questions = state.questions.filter((q) => q.session === live.session);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:p-5">
      <h3 id={id} className="text-headline-sm font-semibold">
        {t.ws.session(time(live.startedAt))}
      </h3>
      {live.packageVersion !== state.version && <p className="text-body-sm text-muted-foreground">{t.ws.otherVersion(live.packageVersion, state.version)}</p>}
      {questions.length > 0 && <QuestionList questions={questions} closed={false} />}
      {state.history.on && <Agents activity={live.activity} questions={questions} />}
    </section>
  );
}

/** §1.7: no live session: when the last one ended and the link to its conversation. */
function NoLiveSession() {
  const [last, setLast] = useState<SessionSummary | null | undefined>(undefined);
  useEffect(() => {
    void getJson<SessionSummary[]>("/api/history").then((list) => setLast(list?.[0] ?? null));
  }, []);
  return (
    <Empty>
      <span className="flex flex-col items-center gap-2">
        <span>{t.ws.noLive}</span>
        {last && (
          <>
            <span className="text-body-sm text-muted-foreground">{t.ws.lastSession(date(last.endedAt), time(last.endedAt))}</span>
            <a href={href("conversation", "", { session: last.id })} className={buttonVariants({ variant: "link", size: "sm" })}>
              {t.ws.openConversation}
            </a>
          </>
        )}
      </span>
    </Empty>
  );
}

function Sessions({ state }: { state: PanelState }) {
  const { panel } = usePanelContext();
  const live = panel?.current?.sessions ?? [];
  const used = latestByAgent(chain(state.activity, state.questions)).length;
  return (
    <Section id="ops-agents" title={t.agentsOfSession} more={used ? { to: href("agents", "directory"), label: t.allAgents(used) } : undefined}>
      {!state.history.on && (
        <Alert>
          <HistoryIcon aria-hidden />
          <AlertDescription>{t.ws.historyOff}</AlertDescription>
        </Alert>
      )}
      {live.length === 0 ? (
        <NoLiveSession />
      ) : (
        <div className="flex flex-col gap-4">
          {live.map((s) => (
            <SessionCard key={s.session} live={s} state={state} />
          ))}
        </div>
      )}
    </Section>
  );
}

export function Overview() {
  const { state } = usePanelContext();
  return (
    <>
      <ViewHeader view="overview" actions={state && <NewSession state={state} />} />
      {!state ? (
        <LoadingRows rows={6} />
      ) : (
        <div className="flex flex-col gap-8">
          <Status state={state} />
          <Attention state={state} />
          <div className="grid gap-8 xl:grid-cols-2">
            <Sessions state={state} />
            <Section id="ops-activity" title={t.recentActivity} more={{ to: href("activity"), label: t.allActivity }}>
              <EventStream state={state} limit={RECENT} />
            </Section>
          </div>
        </div>
      )}
    </>
  );
}
