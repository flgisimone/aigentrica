// Findings (F66-09, F78-03): search and filters for department, priority, status and source in the address, each option
// with its count (D1); one table per priority, P0 first (D2). The title opens the finding in the inspector, the source
// opens its phase or copies the audit file (F66-IA-06, F66-UX-09).
import { useState } from "react";
import { XIcon } from "lucide-react";
import { CopyButton, DeptTag, Empty, Filter, Inline, LoadingRows, PriorityBadge } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { ViewHeader } from "@/components/shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { t } from "@/lib/i18n";
import { DEPARTMENTS, filterFindings, findingKey, findingStatuses, groupFindings, isPhaseSource, NO_STATUS, optionCounts, PRIORITIES, type FindingFilter } from "@/lib/model";
import { href, navigate } from "@/lib/route";
import { cn } from "@/lib/utils";

export function Findings() {
  const { state, route, inspectHref } = usePanelContext();
  const param = (name: string) => route.params.get(name) ?? "";
  const filter: FindingFilter = { q: param("q"), dept: param("dept"), prio: param("prio"), status: param("status"), source: param("source") };
  const address = (patch: Partial<FindingFilter>) => href("findings", "", { ...filter, ...patch });
  const go = (patch: Partial<FindingFilter>) => navigate(address(patch));
  // The search box keeps its own text and replaces the address (no history entry per letter), as in the agent directory.
  const [query, setQuery] = useState(filter.q);
  const [fromAddress, setFromAddress] = useState(filter.q);
  if (fromAddress !== filter.q) {
    setFromAddress(filter.q);
    setQuery(filter.q);
  }
  const all = state?.project.findings ?? [];
  const shown = filterFindings(all, filter);
  const statuses = findingStatuses(all);
  const filtered = Boolean(filter.q || filter.dept || filter.prio || filter.status || filter.source);

  return (
    <>
      <ViewHeader view="findings" />
      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="finding-search" className="w-20 text-sm font-normal text-muted-foreground">
            {t.searchFindings}
          </Label>
          <Input
            id="finding-search"
            type="search"
            value={query}
            placeholder={t.searchFindingsPlaceholder}
            className="max-w-xs"
            onChange={(e) => {
              setQuery(e.target.value);
              window.location.replace(address({ q: e.target.value }));
            }}
          />
        </div>
        <Filter label={t.byDepartment} value={filter.dept} options={DEPARTMENTS} counts={optionCounts(all, filter, "dept", DEPARTMENTS)} onChange={(v) => go({ dept: v })} />
        <Filter label={t.byPriority} value={filter.prio} options={PRIORITIES} counts={optionCounts(all, filter, "prio", PRIORITIES)} onChange={(v) => go({ prio: v })} />
        {statuses.length > 0 && (
          <Filter
            label={t.statusLabel}
            value={filter.status}
            options={statuses}
            labels={{ "": t.all, [NO_STATUS]: t.noStatus, ...Object.fromEntries(statuses.filter((s) => s !== NO_STATUS).map((s) => [s, s])) }}
            counts={optionCounts(all, filter, "status", statuses)}
            onChange={(v) => go({ status: v })}
          />
        )}
        {filter.source && (
          <Button variant="outline" size="sm" className="self-start" onClick={() => go({ source: "" })}>
            <XIcon aria-hidden />
            {t.clearSource(filter.source)}
          </Button>
        )}
      </div>
      {state && (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <p role="status" className="font-mono text-sm text-muted-foreground">
            {t.findingsShownOf(shown.length, all.length)}
          </p>
          {filtered && (
            <Button variant="outline" size="sm" onClick={() => go({ q: "", dept: "", prio: "", status: "", source: "" })}>
              {t.resetFilters}
            </Button>
          )}
        </div>
      )}
      {!state ? (
        <LoadingRows rows={5} />
      ) : shown.length === 0 ? (
        <Empty>{filtered ? t.noFindingsHere : t.noFindings}</Empty>
      ) : (
        <div className="flex flex-col gap-8">
          {groupFindings(shown).map((g) => (
            <section key={g.priority || "none"} aria-labelledby={`prio-${g.priority || "none"}`} className="flex flex-col gap-2">
              <h2 id={`prio-${g.priority || "none"}`} className="flex items-center gap-2 text-lg font-semibold">
                {t.priorities[g.priority]}
                <span className="font-mono text-sm font-normal text-muted-foreground">{g.items.length}</span>
              </h2>
              <Table>
                <TableHeader>
                  <TableRow>
                    {t.findingHead.map((h, i) => (
                      <TableHead key={h} className={i === 1 ? "w-full" : ""}>
                        {h}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {g.items.map((f) => {
                    const key = findingKey(f, all);
                    return (
                      <TableRow key={key}>
                        <TableCell className="font-mono text-xs">{f.id || "—"}</TableCell>
                        <TableHead scope="row" className="min-w-48 font-normal whitespace-normal">
                          <a href={inspectHref({ kind: "finding", id: key })}>
                            <Inline text={f.title} />
                          </a>
                        </TableHead>
                        <TableCell>{f.department ? <DeptTag code={f.department} /> : "—"}</TableCell>
                        {/* UX-155-10: a hand-written status wraps between 28ch and 40ch, so «Source» stays in view; the whole text, as F153-13 keeps it. */}
                        <TableCell className="max-w-[40ch] min-w-[28ch] whitespace-normal text-muted-foreground [overflow-wrap:anywhere]">{f.status ?? "—"}</TableCell>
                        <TableCell>
                          {isPhaseSource(f.source) ? (
                            // A plain <a> with the link style: Button with render would give it role="button" (#109).
                            <a href={inspectHref({ kind: "phase", id: f.source })} className={cn(buttonVariants({ variant: "link", size: "xs" }), "px-0 font-mono")}>
                              {f.source}
                            </a>
                          ) : (
                            <span className="flex items-center gap-2">
                              <span className="max-w-56 truncate font-mono text-xs" title={f.source}>
                                {f.source}
                              </span>
                              <CopyButton text={`audit/${f.source}`} />
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </section>
          ))}
        </div>
      )}
      <p className="mt-6 text-sm text-muted-foreground">{t.findingsHint}</p>
      <PriorityLegend />
    </>
  );
}

/** Kept small: the priorities read as text next to the badges. */
function PriorityLegend() {
  return (
    <p className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
      {PRIORITIES.map((p) => (
        <span key={p} className="flex items-center gap-1">
          <PriorityBadge priority={p} />
          {t.priorities[p]!.split(" · ")[1]}
        </span>
      ))}
    </p>
  );
}
