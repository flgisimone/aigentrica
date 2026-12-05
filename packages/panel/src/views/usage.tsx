// Usage (F66-11, F78-05): the last 7 days against the 7 before (D5), a chart of the 14 days in SVG, the breakdown by day,
// agent, model and session in tables (F66-UI-07: value in its own column, bar beside it), and the sharing of the totals.
// Only measured tokens: no money, since Claude Code's files carry no reliable prices (decision of the F78 opening).
import { RefreshCwIcon } from "lucide-react";
import { brandify, Empty, Failed } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { ShareDialog } from "@/components/share-dialog";
import { ViewHeader } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useResource } from "@/hooks/use-panel";
import { num, pct, signedPct, t, tokens } from "@/lib/i18n";
import { change, shortSession, spent, weeks, type Totals, type UsageReport } from "@/lib/model";
import { href, navigate, pick, USAGE_GROUPS, type UsageGroup } from "@/lib/route";

type Row = { key: string; totals: Totals };

const label = (group: UsageGroup, key: string) =>
  group === "bySession" ? shortSession(key) : group === "byAgent" && key === "sessione" ? t.mainConversation : group === "byDay" ? key.slice(5) : key;

/** A number of the last 7 days with its change on the 7 before, as text with sign and period (D5, D8). */
function Tile({ title, now, before }: { title: string; now: number; before: number }) {
  const delta = change(now, before);
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <p className="text-2xl font-semibold tabular-nums">{tokens(now)}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-0.5 text-xs text-muted-foreground">
        {delta === null ? <span>{t.noPrevious}</span> : <span className="font-medium text-foreground">{t.vsPrevious(signedPct(delta))}</span>}
        {delta !== null && <span>{t.previousValue(tokens(before))}</span>}
      </CardContent>
    </Card>
  );
}

/**
 * The 14 days as bars, the 7 before faded: hidden from screen readers, which read the same values in the list under it.
 * SVG attributes, not inline styles (CSP).
 */
function WeeksChart({ days }: { days: ReturnType<typeof weeks>["days"] }) {
  const max = Math.max(...days.map((d) => d.total), 1);
  const H = 120;
  const W = 24;
  const GAP = 8;
  const width = days.length * (W + GAP);
  // The SVG scales with its box: 14 bars fit from 360 px without a scrolling region.
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-medium">{t.weeksTitle}</figcaption>
      <div className="max-w-xl">
        <svg viewBox={`0 0 ${width} ${H + 20}`} aria-hidden focusable="false" className="block h-auto w-full">
          {days.map((d, i) => {
            const h = d.total > 0 ? Math.max(2, (d.total / max) * H) : 1;
            return (
              <g key={d.key}>
                <title>{`${d.key}: ${tokens(d.total)}`}</title>
                <rect x={i * (W + GAP)} y={H - h} width={W} height={h} rx={3} className={d.current ? "fill-primary/80" : "fill-muted-foreground/35"} />
                <text x={i * (W + GAP) + W / 2} y={H + 14} textAnchor="middle" className="fill-muted-foreground font-mono text-[9px]">
                  {d.key.slice(8)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <p className="flex flex-wrap gap-4 text-xs text-muted-foreground" aria-hidden>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-primary/80" />
          {t.weeksLegend.current}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-muted-foreground/35" />
          {t.weeksLegend.previous}
        </span>
      </p>
      <ul className="sr-only">
        {days.map((d) => (
          <li key={d.key}>{`${d.key} (${d.current ? t.weeksLegend.current : t.weeksLegend.previous}): ${tokens(d.total)}`}</li>
        ))}
      </ul>
    </figure>
  );
}

/** A bar in the table: width set as an SVG attribute, since the CSP blocks style attributes. */
function Bar({ share }: { share: number }) {
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 100 8" preserveAspectRatio="none" className="h-2 w-full min-w-16">
      <rect x={0} y={0} width={100} height={8} rx={2} className="fill-muted" />
      <rect x={0} y={0} width={Math.max(1, share * 100)} height={8} rx={2} className="fill-primary/80" />
    </svg>
  );
}

function Breakdown({ report, group }: { report: UsageReport; group: UsageGroup }) {
  const rows: Row[] = group === "bySession" ? report.bySession.slice(0, 15) : report[group];
  if (rows.length === 0) return <Empty>{t.noData}</Empty>;
  const max = Math.max(...rows.map((r) => spent(r.totals)), 1);
  return (
    <div className="flex flex-col gap-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t.groupKey[group]}</TableHead>
            <TableHead className="text-right">{t.usageHead[0]}</TableHead>
            <TableHead className="w-1/3">
              <span className="sr-only">{t.usageHead[0]}</span>
            </TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t.usageHead[1]}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t.usageHead[2]}</TableHead>
            <TableHead className="text-right">{t.usageHead[3]}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key}>
              <TableHead scope="row" className="font-mono text-xs font-normal">
                {group === "byDay" ? r.key : label(group, r.key)}
              </TableHead>
              <TableCell className="text-right tabular-nums">{tokens(spent(r.totals))}</TableCell>
              <TableCell>
                <Bar share={spent(r.totals) / max} />
              </TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">{tokens(r.totals.totalInput)}</TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">{tokens(r.totals.output)}</TableCell>
              <TableCell className="text-right tabular-nums">{pct(r.totals.cacheShare)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function Usage() {
  const { state, route } = usePanelContext();
  const usage = useResource<UsageReport>("/api/usage", true);
  const group = pick(route.params.get("group"), USAGE_GROUPS);
  const report = usage.data;
  const total = report?.total;
  const period = report ? weeks(report.byDay) : null;

  return (
    <>
      <ViewHeader
        view="usage"
        actions={
          <Button variant="outline" onClick={usage.reload} disabled={usage.loading}>
            {usage.loading ? <Spinner /> : <RefreshCwIcon aria-hidden />}
            {t.refresh}
          </Button>
        }
      >
        <p className="max-w-prose text-xs text-muted-foreground">{t.usageSource}</p>
      </ViewHeader>
      {usage.loading && !report ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
          <span className="sr-only">{t.loading}</span>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
          <Skeleton className="h-64 sm:col-span-2 lg:col-span-4" />
        </div>
      ) : usage.failed || !report || !total || !period ? (
        <Failed text={t.usageUnreadable} onRetry={usage.reload} />
      ) : total.requests === 0 ? (
        <Empty>{t.noClaudeFiles}</Empty>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Tile title={t.tileTotal} now={period.current.total} before={period.previous.total} />
            <Tile title={t.tileInput} now={period.current.input} before={period.previous.input} />
            <Tile title={t.tileOutput} now={period.current.output} before={period.previous.output} />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{t.allTime(tokens(spent(total)), num(total.requests))}</p>
          <p className="text-xs text-muted-foreground">{t.noMoney}</p>
          <Card className="mt-6">
            <CardContent>
              <WeeksChart days={period.days} />
            </CardContent>
          </Card>
          {report.skipped > 0 && <p className="text-xs text-muted-foreground">{t.skipped(report.skipped)}</p>}
          <Card className="mt-6">
            <CardHeader>
              <CardTitle>{t.detail}</CardTitle>
              {state?.rating && (
                <CardAction>
                  <ShareDialog what="totals" />
                </CardAction>
              )}
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <Tabs value={group} onValueChange={(value) => navigate(href("usage", "", { group: String(value) }))}>
                <TabsList className="h-auto flex-wrap justify-start">
                  {USAGE_GROUPS.map((g) => (
                    <TabsTrigger key={g} value={g}>
                      {t.groups[g]}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <Breakdown report={report} group={group} />
              {state?.rating && <p className="text-xs text-muted-foreground">{brandify(t.shareTotalsHint)}</p>}
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}
