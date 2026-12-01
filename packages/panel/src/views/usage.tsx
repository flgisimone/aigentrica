// Usage (F66-11): tiles, breakdown by day, agent, model and session with a chart in SVG and the table with the same values
// (F66-UI-07: value in its own column, bar beside it), and the sharing of the totals. Tokens are measured; dollars are
// equivalent to the API list prices; the model saving is an estimate.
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
import { num, pct, t, tokens, usd } from "@/lib/i18n";
import { shortSession, spent, type Totals, type UsageReport } from "@/lib/model";
import { href, navigate, pick, USAGE_GROUPS, type UsageGroup } from "@/lib/route";

type Row = { key: string; totals: Totals };

const label = (group: UsageGroup, key: string) =>
  group === "bySession" ? shortSession(key) : group === "byAgent" && key === "sessione" ? t.mainConversation : group === "byDay" ? key.slice(5) : key;

function Tile({ title, value, note }: { title: string; value: string; note: string }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">{note}</CardContent>
    </Card>
  );
}

/** Vertical bars, one per row, hidden from screen readers: the table under it has the same values. SVG attributes, not inline styles (CSP). */
function Histogram({ rows, group }: { rows: Row[]; group: UsageGroup }) {
  const max = Math.max(...rows.map((r) => spent(r.totals)), 1);
  const H = 120;
  const W = 28;
  const GAP = 8;
  const width = rows.length * (W + GAP);
  return (
    <figure className="flex flex-col gap-2">
      <div className="overflow-x-auto" role="img" aria-label={t.chartLabel(t.groups[group])}>
        <svg width={width} height={H + 20} viewBox={`0 0 ${width} ${H + 20}`} aria-hidden focusable="false" className="block">
          {rows.map((r, i) => {
            const h = Math.max(2, (spent(r.totals) / max) * H);
            return (
              <g key={r.key}>
                <title>{`${label(group, r.key)}: ${tokens(spent(r.totals))}`}</title>
                <rect x={i * (W + GAP)} y={H - h} width={W} height={h} rx={3} className="fill-primary/80" />
                <text x={i * (W + GAP) + W / 2} y={H + 14} textAnchor="middle" className="fill-muted-foreground font-mono text-[9px]">
                  {label(group, r.key).slice(0, 6)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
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
  const model = rows.some((r) => r.totals.modelSavingUsd > 0);
  return (
    <div className="flex flex-col gap-4">
      {group === "byDay" && <Histogram rows={rows} group={group} />}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t.groupKey[group]}</TableHead>
            <TableHead className="text-right">{t.usageHead[0]}</TableHead>
            <TableHead className="w-1/3">
              <span className="sr-only">{t.usageHead[0]}</span>
            </TableHead>
            <TableHead className="text-right">{t.usageHead[1]}</TableHead>
            <TableHead className="text-right">{t.usageHead[2]}</TableHead>
            <TableHead className="hidden text-right md:table-cell">{t.usageHead[3]}</TableHead>
            {model && <TableHead className="hidden text-right md:table-cell">{t.usageHead[4]}</TableHead>}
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
              <TableCell className="text-right tabular-nums">{pct(r.totals.cacheShare)}</TableCell>
              <TableCell className="text-right tabular-nums">{usd(r.totals.costUsd)}</TableCell>
              <TableCell className="hidden text-right tabular-nums md:table-cell">{usd(r.totals.cacheSavingUsd)}</TableCell>
              {model && <TableCell className="hidden text-right tabular-nums md:table-cell">{r.totals.modelSavingUsd > 0 ? usd(r.totals.modelSavingUsd) : "—"}</TableCell>}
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
      ) : usage.failed || !report || !total ? (
        <Failed text={t.usageUnreadable} onRetry={usage.reload} />
      ) : total.requests === 0 ? (
        <Empty>{t.noClaudeFiles}</Empty>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile title={t.tileSpent} value={tokens(spent(total))} note={t.tileSpentNote(num(total.requests))} />
            <Tile title={t.tileCache} value={pct(total.cacheShare)} note={t.tileCacheNote} />
            <Tile title={t.tileCacheSaving} value={usd(total.cacheSavingUsd)} note={t.tileCacheSavingNote} />
            {total.modelSavingUsd > 0 && <Tile title={t.tileModelSaving} value={usd(total.modelSavingUsd)} note={t.tileModelSavingNote} />}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{t.pricesHint(report.prices.date)}</p>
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
