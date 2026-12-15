// Quality (F66-10, F78-06): a summary (D6), the history of the eval measurements by case and agent with the last against
// the one before, and the measurements; a measurement opens in the inspector. Since F120 no ratings and no sending: the
// measurements stay on this computer. No score out of 100: the panel keeps no scores.
import { RefreshCwIcon } from "lucide-react";
import { Empty, Failed, LoadingRows, Metric } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { ViewHeader } from "@/components/shell";
import { Badge } from "@/components/ui/badge";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useResource } from "@/hooks/use-panel";
import { date, t, tokens } from "@/lib/i18n";
import { evalKey, evalSeries, evalShare, isOrchestration, type EvalResult, type EvalSeries } from "@/lib/model";

const verdict = (r: EvalResult) => (r.holds === null ? t.evalNoReference : r.holds ? t.evalHolds : t.evalFails);
const config = (r: EvalResult) => [r.client, r.model, r.effort].filter(Boolean).join(" · ") || t.evalNotDeclared;
const subject = (r: EvalResult) => (isOrchestration(r) ? r.case : `${r.case} · ${r.agent}`);
const found = (r: EvalResult) => `${r.found.length} / ${r.found.length + r.missed.length}${isOrchestration(r) ? ` ${t.evalCriteria}` : ""}`;

function VerdictBadge({ r }: { r: EvalResult }) {
  return <Badge variant={r.holds === false ? "destructive" : r.holds ? "secondary" : "outline"}>{verdict(r)}</Badge>;
}

const foundText = (r: EvalResult) => t.foundOf(r.found.length, r.found.length + r.missed.length);

/** The numbers of the summary (D6): measurements, cases, the last measurement. */
function Summary({ results }: { results: EvalResult[] | null }) {
  const series = results ? evalSeries(results) : [];
  const last = series[0]?.last;
  return (
    <section aria-labelledby="quality-summary" className="mb-4 flex flex-col gap-3">
      <h2 id="quality-summary" className="sr-only">
        {t.summary}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Metric label={t.summaryMeasures} value={results ? results.length : "—"} note={results ? t.summaryCases(series.length) : undefined} />
        <Metric
          label={t.summaryLast}
          value={last ? foundText(last) : "—"}
          note={last ? `${date(last.date)} · ${subject(last)} · ${verdict(last)}` : t.evalNone}
        />
      </div>
    </section>
  );
}

/** The share found in each measurement, oldest first, as a line: hidden from screen readers, the text beside it says it. */
function Trend({ runs }: { runs: EvalResult[] }) {
  const points = runs.map((r, i) => [runs.length === 1 ? 40 : (i / (runs.length - 1)) * 80, 22 - (evalShare(r) ?? 0) * 20] as const);
  return (
    <svg aria-hidden focusable="false" viewBox="-2 0 84 24" className="h-6 w-20 shrink-0">
      <polyline points={points.map((p) => p.join(",")).join(" ")} fill="none" strokeWidth={1.5} className="stroke-primary" />
      {points.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={2} className="fill-primary" />
      ))}
    </svg>
  );
}

function trendOf(s: EvalSeries): string {
  if (!s.previous) return t.onlyOne;
  const now = s.last.found.length;
  const before = s.previous.found.length;
  return t.trend[now > before ? "up" : now < before ? "down" : "same"]!;
}

/** D6: one row per case and agent, the last measurement against the one before, the trend; the row opens the last one. */
function History({ results }: { results: EvalResult[] }) {
  const { inspectHref } = usePanelContext();
  const series = evalSeries(results);
  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle>{t.history}</CardTitle>
        <CardDescription>{t.historyHint}</CardDescription>
      </CardHeader>
      <CardContent>
        <ItemGroup className="gap-2">
          {series.map((s) => (
            <Item key={s.key} role="listitem" variant="outline" size="sm" className="items-start">
              <ItemContent className="gap-1">
                <ItemTitle className="flex-wrap font-mono text-xs">
                  <a href={inspectHref({ kind: "eval", id: evalKey(s.last) })}>{subject(s.last)}</a>
                </ItemTitle>
                <ItemDescription>
                  {t.runs(s.runs.length)} · {date(s.last.date)}
                </ItemDescription>
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-mono tabular-nums">
                    {foundText(s.last)}
                    {isOrchestration(s.last) ? ` ${t.evalCriteria}` : ""}
                  </span>
                  {s.previous && <span className="text-muted-foreground">{t.before(foundText(s.previous))}</span>}
                  <span className="text-muted-foreground">· {trendOf(s)}</span>
                </span>
              </ItemContent>
              {s.runs.length > 1 && <Trend runs={s.runs} />}
            </Item>
          ))}
        </ItemGroup>
      </CardContent>
    </Card>
  );
}

/** F66-UI-06: a table from medium width, a list of compact rows below 640 px. */
function Measures({ evals }: { evals: ReturnType<typeof useResource<EvalResult[]>> }) {
  const { inspectHref } = usePanelContext();
  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle>{t.measures}</CardTitle>
        <CardDescription>{t.measuresHint}</CardDescription>
        <CardAction>
          <Button variant="outline" size="sm" onClick={evals.reload} disabled={evals.loading}>
            {evals.loading ? <Spinner /> : <RefreshCwIcon aria-hidden />}
            {t.refresh}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {evals.loading && !evals.data ? (
          <LoadingRows rows={3} />
        ) : evals.failed || !evals.data ? (
          <Failed text={t.evalUnreadable} onRetry={evals.reload} />
        ) : evals.data.length === 0 ? (
          <Empty>{t.evalNone}</Empty>
        ) : (
          <>
            <ItemGroup className="gap-2 sm:hidden">
              {evals.data.map((r) => (
                <Item key={`${r.date} ${r.case} ${r.agent}`} role="listitem" variant="outline" size="sm" className="items-start">
                  <ItemContent className="gap-1.5">
                  <ItemTitle className="font-mono text-xs">
                    <a href={inspectHref({ kind: "eval", id: evalKey(r) })}>{subject(r)}</a>
                  </ItemTitle>
                  <ItemDescription>
                    {date(r.date)} · {config(r)}
                  </ItemDescription>
                  <span className="flex flex-wrap gap-1.5">
                    <Badge variant="outline">
                      {t.evalHead[3]} {found(r)}
                    </Badge>
                    <Badge variant="outline">
                      {t.evalHead[4]} {r.false}
                    </Badge>
                    <VerdictBadge r={r} />
                  </span>
                  </ItemContent>
                </Item>
              ))}
            </ItemGroup>
            <div className="hidden sm:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    {t.evalHead.map((h) => (
                      <TableHead key={h}>{h}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {evals.data.map((r) => (
                    <TableRow key={`${r.date} ${r.case} ${r.agent}`}>
                      <TableCell>{date(r.date)}</TableCell>
                      <TableHead scope="row" className="font-mono text-xs font-normal">
                        <a href={inspectHref({ kind: "eval", id: evalKey(r) })}>{subject(r)}</a>
                      </TableHead>
                      <TableCell>{config(r)}</TableCell>
                      <TableCell className="tabular-nums">{found(r)}</TableCell>
                      <TableCell className="tabular-nums">{r.false}</TableCell>
                      <TableCell className="tabular-nums">{r.extra}</TableCell>
                      <TableCell>
                        <VerdictBadge r={r} />
                      </TableCell>
                      <TableCell className="tabular-nums">{r.tokens === null ? t.evalNotAvailable : tokens(r.tokens)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function Quality() {
  const { state } = usePanelContext();
  const evals = useResource<EvalResult[]>("/api/eval", true);
  return (
    <>
      <ViewHeader view="quality" />
      {!state ? (
        <LoadingRows rows={4} />
      ) : (
        <>
          <Summary results={evals.data} />
          {evals.data && evals.data.length > 0 && <History results={evals.data} />}
          <Measures evals={evals} />
        </>
      )}
    </>
  );
}
