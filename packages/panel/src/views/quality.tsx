// Ratings (F66-10, F66-IA-03): agents to rate, those already rated with the code, and the eval measurements with their
// sending. With --no-ratings only the measurements, without forms or sending.
import { RefreshCwIcon } from "lucide-react";
import { brandify, DeptTag, Empty, Failed, LoadingRows } from "@/components/common";
import { RatedCode } from "@/components/forms";
import { usePanelContext } from "@/components/panel-context";
import { ShareDialog } from "@/components/share-dialog";
import { RateList } from "@/components/sheets";
import { ViewHeader } from "@/components/shell";
import { Badge } from "@/components/ui/badge";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useResource } from "@/hooks/use-panel";
import { date, t, tokens } from "@/lib/i18n";
import { chain, dept, isOrchestration, toRate, type EvalResult, type PanelState } from "@/lib/model";

function Ratings({ state }: { state: PanelState }) {
  const { codes } = usePanelContext();
  const rate = toRate(state);
  const latest = new Map(chain(state.activity).map((c) => [c.id, c]));
  const rated = [...latest.values()].filter((c) => state.rating!.rated.includes(c.id));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t.toRate}</CardTitle>
          <CardDescription>{brandify(t.toRateHint)}</CardDescription>
        </CardHeader>
        <CardContent>{rate.length === 0 ? <Empty>{t.noneToRate}</Empty> : <RateList calls={rate} />}</CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t.rated}</CardTitle>
        </CardHeader>
        <CardContent>
          {rated.length === 0 ? (
            <Empty>{t.noneRated}</Empty>
          ) : (
            <ItemGroup className="gap-2">
              {rated.map((c) => (
                <Item key={c.id} role="listitem" variant="outline" className="items-start">
                  <ItemContent className="gap-2">
                    <ItemTitle className="flex-wrap">
                      {c.codeName}
                      <DeptTag code={dept(c)} />
                    </ItemTitle>
                    {codes[c.id] ? <RatedCode code={codes[c.id]!} /> : <ItemDescription>{t.ratedHere}</ItemDescription>}
                  </ItemContent>
                </Item>
              ))}
            </ItemGroup>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

const verdict = (r: EvalResult) => (r.holds === null ? t.evalNoReference : r.holds ? t.evalHolds : t.evalFails);
const config = (r: EvalResult) => [r.client, r.model, r.effort].filter(Boolean).join(" · ") || t.evalNotDeclared;
const subject = (r: EvalResult) => (isOrchestration(r) ? r.case : `${r.case} · ${r.agent}`);
const found = (r: EvalResult) => `${r.found.length} / ${r.found.length + r.missed.length}${isOrchestration(r) ? ` ${t.evalCriteria}` : ""}`;

function VerdictBadge({ r }: { r: EvalResult }) {
  return <Badge variant={r.holds === false ? "destructive" : r.holds ? "secondary" : "outline"}>{verdict(r)}</Badge>;
}

/** F66-UI-06: a table from medium width, a list of compact rows below 640 px. */
function Measures({ ratings }: { ratings: boolean }) {
  const evals = useResource<EvalResult[]>("/api/eval", true);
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
                  <ItemTitle className="font-mono text-xs">{subject(r)}</ItemTitle>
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
                        {subject(r)}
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
        {ratings && (
          <>
            <Separator />
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-muted-foreground">{brandify(t.sendMeasuresHint)}</p>
              <ShareDialog what="measurements" />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function Quality() {
  const { state } = usePanelContext();
  return (
    <>
      <ViewHeader view="quality" />
      {!state ? (
        <LoadingRows rows={4} />
      ) : (
        <>
          {state.rating ? <Ratings state={state} /> : <p className="text-sm text-muted-foreground">{t.ratingsOff}</p>}
          <Measures ratings={Boolean(state.rating)} />
        </>
      )}
    </>
  );
}
