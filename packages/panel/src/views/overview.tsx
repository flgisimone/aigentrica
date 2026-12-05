// Operations (F76-05, F76-07), the landing view, on the operations_dashboard mockup adapted: the state of the session in
// six numbers, what needs you inline with its action, the agents of the session and the recent activity. Every number
// comes from the server's state; «failed» and «blocked» do not exist (decision «Execution controls (F76)»).
import { ArrowRightIcon } from "lucide-react";
import { EventStream } from "@/components/activity";
import { DeptTag, Empty, Failed, Inline, LoadingRows, Metric, PriorityBadge, StatusBadge } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { AlertItem, QuestionList } from "@/components/sheets";
import { ViewHeader } from "@/components/shell";
import { buttonVariants } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { useResource } from "@/hooks/use-panel";
import { t, time, tokens } from "@/lib/i18n";
import { alerts, chain, dept, findingKey, latestByAgent, recentTokens, sessionMetrics, toRate, type PanelState, type UsageReport } from "@/lib/model";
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
        <Metric label={t.metricWorking} value={m.working} note={t.metricWorkingOf(m.used)} to={href("agents")} tone={m.working > 0 ? "ok" : undefined} />
        <Metric label={t.metricWaiting} value={m.waiting} tone={m.waiting > 0 ? "warn" : undefined} to={href("agents")} />
        <Metric label={t.metricSilent} value={m.silent} to={href("agents")} />
        <Metric label={t.metricQuestions} value={m.questions} tone={m.questions > 0 ? "warn" : undefined} />
        <Metric label={t.metricCritical} value={m.critical} to={href("findings")} tone={m.critical > 0 ? "warn" : undefined} />
        <TokensMetric />
      </div>
    </section>
  );
}

/** F76-07: questions, ratings to give, notices, contradictions and P0 findings, each with its action. */
function Attention({ state }: { state: PanelState }) {
  const { closed, inspectHref } = usePanelContext();
  const rate = toRate(state);
  const notices = alerts(state);
  const p0 = state.project.findings.filter((f) => f.priority === "P0");
  if (state.questions.length === 0 && closed.length === 0 && rate.length === 0 && notices.length === 0 && p0.length === 0) {
    return <p className="text-body-md text-muted-foreground">{t.attentionEmpty}</p>;
  }
  return (
    <section aria-labelledby="ops-attention" className="flex flex-col gap-4 rounded-xl bg-secondary p-4 ring-1 ring-warn/40 md:p-5">
      <h2 id="ops-attention" className="text-headline-md font-semibold">
        {t.attention}
      </h2>
      <QuestionList />
      {rate.length > 0 && (
        <p className="flex flex-wrap items-center gap-3 text-body-md">
          {t.moreToRate(rate.length)}
          <a href={href("quality")} className={buttonVariants({ variant: "outline", size: "sm" })}>
            {t.rateNow}
          </a>
        </p>
      )}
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

function Agents({ state }: { state: PanelState }) {
  const { inspectHref } = usePanelContext();
  const agents = latestByAgent(chain(state.activity, state.questions));
  return (
    <Section id="ops-agents" title={t.agentsOfSession} more={agents.length ? { to: href("agents"), label: t.allAgents(agents.length) } : undefined}>
      {agents.length === 0 ? (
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
      )}
    </Section>
  );
}

export function Overview() {
  const { state } = usePanelContext();
  return (
    <>
      <ViewHeader view="overview" />
      {!state ? (
        <LoadingRows rows={6} />
      ) : (
        <div className="flex flex-col gap-8">
          <Status state={state} />
          <Attention state={state} />
          <div className="grid gap-8 xl:grid-cols-2">
            <Agents state={state} />
            <Section id="ops-activity" title={t.recentActivity} more={{ to: href("activity"), label: t.allActivity }}>
              <EventStream state={state} limit={RECENT} />
            </Section>
          </div>
        </div>
      )}
    </>
  );
}
