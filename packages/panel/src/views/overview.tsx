// Overview (F66-06, F66-IA-01): what is happening now and what needs you. Attention inline, then four tiles (active agent,
// phase in progress, open findings, tokens) and the department flow; each block leads to its view.
import { ArrowRightIcon } from "lucide-react";
import { DeptTag, Empty, Failed, Inline, LoadingRows, PriorityBadge, StatusBadge } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { AlertItem, QuestionList } from "@/components/sheets";
import { ViewHeader } from "@/components/shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useResource } from "@/hooks/use-panel";
import { t, time, tokens } from "@/lib/i18n";
import { alerts, chain, countByPriority, dept, recentTokens, toRate, PRIORITIES, type PanelState, type UsageReport } from "@/lib/model";
import { href } from "@/lib/route";

const FLOW_STEPS = 8;

function More({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <CardAction>
      <Button variant="link" size="sm" nativeButton={false} render={<a href={to} />}>
        {children}
        <ArrowRightIcon aria-hidden data-icon="inline-end" />
      </Button>
    </CardAction>
  );
}

function Attention({ state }: { state: PanelState }) {
  const { closed } = usePanelContext();
  const rate = toRate(state);
  const notices = alerts(state);
  if (state.questions.length === 0 && closed.length === 0 && rate.length === 0 && notices.length === 0) {
    return <p className="mb-6 text-sm text-muted-foreground">{t.attentionEmpty}</p>;
  }
  return (
    <section aria-labelledby="ov-attention" className="mb-6 flex flex-col gap-4 rounded-xl bg-secondary p-4 ring-1 ring-warn/30 md:p-5">
      <h2 id="ov-attention" className="text-lg font-semibold">
        {t.attention}
      </h2>
      <QuestionList />
      {rate.length > 0 && (
        <p className="flex flex-wrap items-center gap-3 text-sm">
          {t.moreToRate(rate.length)}
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={href("quality")} />}>
            {t.rateNow}
          </Button>
        </p>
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

function ActiveAgent({ state }: { state: PanelState }) {
  const { setAgentOpen } = usePanelContext();
  const calls = chain(state.activity, state.questions);
  const active = calls[calls.length - 1];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.activeAgent}</CardTitle>
        <More to={href("agents")}>{t.allAgents(calls.length)}</More>
      </CardHeader>
      <CardContent>
        {active ? (
          <Item variant="outline" render={<button type="button" onClick={() => setAgentOpen(active.id)} />} className="text-left hover:bg-muted">
            <ItemContent>
              <ItemTitle className="flex-wrap text-lg font-semibold">
                {active.codeName}
                <DeptTag code={dept(active)} />
              </ItemTitle>
              <ItemDescription>{active.role}</ItemDescription>
              <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <StatusBadge status={active.status} />
                <time dateTime={active.time}>{time(active.time)}</time>
              </span>
            </ItemContent>
          </Item>
        ) : (
          <Empty>{t.noActivity}</Empty>
        )}
      </CardContent>
    </Card>
  );
}

function PhaseTile({ state }: { state: PanelState }) {
  const open = state.project.openPhase;
  const done = open ? open.tasks.filter((x) => x.done).length : 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.openPhase}</CardTitle>
        <More to={href("plan")}>{t.views.plan}</More>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {open ? (
          <>
            <p className="font-medium">
              <Inline text={open.title} />
            </p>
            {open.tasks.length > 0 ? (
              <Progress value={(done / open.tasks.length) * 100} aria-label={t.tasksProgress(done, open.tasks.length)}>
                <span className="text-sm text-muted-foreground">{t.tasksProgress(done, open.tasks.length)}</span>
              </Progress>
            ) : (
              <Empty>{t.noBacklog}</Empty>
            )}
          </>
        ) : (
          <Empty>{state.project.phases.length ? t.noOpenPhase : t.noPhases}</Empty>
        )}
      </CardContent>
    </Card>
  );
}

function FindingsTile({ state }: { state: PanelState }) {
  const counts = countByPriority(state.project.findings);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.findingsOpen}</CardTitle>
        <More to={href("findings")}>{t.views.findings}</More>
      </CardHeader>
      <CardContent>
        {state.project.findings.length === 0 ? (
          <Empty>{t.noFindings}</Empty>
        ) : (
          <ItemGroup className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PRIORITIES.map((p) => (
              <div role="listitem" key={p}>
                <Item variant="outline" render={<a href={href("findings", "", { prio: p })} />} className="flex-col items-start gap-1">
                  <PriorityBadge priority={p} />
                  <span className="text-2xl font-semibold tabular-nums">{counts[p]}</span>
                  <span className="sr-only">{t.priorities[p]}</span>
                </Item>
              </div>
            ))}
          </ItemGroup>
        )}
      </CardContent>
    </Card>
  );
}

function TokensTile() {
  const usage = useResource<UsageReport>("/api/usage", true);
  const recent = usage.data ? recentTokens(usage.data.byDay) : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.tokensToday}</CardTitle>
        <More to={href("usage")}>{t.views.usage}</More>
      </CardHeader>
      <CardContent>
        {usage.loading && !usage.data ? (
          <LoadingRows rows={2} />
        ) : usage.failed || !recent ? (
          <Failed text={t.usageUnreadable} onRetry={usage.reload} />
        ) : usage.data!.total.requests === 0 ? (
          <Empty>{t.noClaudeFiles}</Empty>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="text-2xl font-semibold tabular-nums">{tokens(recent.today)}</span>
            <span className="text-sm text-muted-foreground">{t.tokensWeek(tokens(recent.week))}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** The last steps between departments, each with its acronym; the map has them all. */
function Flow({ state }: { state: PanelState }) {
  const calls = chain(state.activity, state.questions).slice(-FLOW_STEPS);
  if (calls.length === 0) return null;
  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle>{t.flow}</CardTitle>
        <CardDescription>{t.flowHint}</CardDescription>
        <More to={href("agents", "map")}>{t.openMap}</More>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-wrap items-center gap-2">
          {calls.map((c, i) => (
            <li key={`${c.id} ${c.time}`} className="flex items-center gap-2">
              {i > 0 && <ArrowRightIcon aria-hidden className="size-3.5 text-muted-foreground" />}
              <Badge variant="outline" data-dept={dept(c)} className="h-7 gap-1.5 px-2 text-sm">
                <span aria-hidden className="size-2 rounded-full bg-dept" />
                <span className="font-mono text-xs text-muted-foreground">#{c.n}</span>
                {c.codeName}
              </Badge>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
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
        <>
          <Attention state={state} />
          <div className="grid gap-4 md:grid-cols-2">
            <ActiveAgent state={state} />
            <PhaseTile state={state} />
            <FindingsTile state={state} />
            <TokensTile />
          </div>
          <Flow state={state} />
        </>
      )}
    </>
  );
}
