// Findings (F66-09): filters for department, priority and source in the address; one table per priority with the source
// copyable, or a link to the phase (F66-IA-06, F66-UX-09).
import { XIcon } from "lucide-react";
import { CopyButton, DeptTag, Empty, Inline, LoadingRows, PriorityBadge } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { ViewHeader } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { t } from "@/lib/i18n";
import { DEPARTMENTS, filterFindings, groupFindings, isPhaseSource, PRIORITIES, type FindingFilter } from "@/lib/model";
import { href, navigate } from "@/lib/route";

function Filter({ label, value, options, onChange }: { label: string; value: string; options: readonly string[]; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-20 text-sm text-muted-foreground" aria-hidden>
        {label}
      </span>
      <ToggleGroup aria-label={label} variant="outline" size="sm" value={[value]} onValueChange={(v) => onChange(String(v[0] ?? ""))} className="flex-wrap">
        {["", ...options].map((o) => (
          <ToggleGroupItem key={o || "all"} value={o} className="font-mono">
            {o || t.all}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

export function Findings() {
  const { state, route, inspectHref } = usePanelContext();
  const filter: FindingFilter = { dept: route.params.get("dept") ?? "", prio: route.params.get("prio") ?? "", source: route.params.get("source") ?? "" };
  const go = (patch: Partial<FindingFilter>) => navigate(href("findings", "", { ...filter, ...patch }));
  const all = state?.project.findings ?? [];
  const shown = filterFindings(all, filter);
  const filtered = Boolean(filter.dept || filter.prio || filter.source);

  return (
    <>
      <ViewHeader view="findings" />
      <div className="mb-6 flex flex-col gap-3">
        <Filter label={t.byDepartment} value={filter.dept} options={DEPARTMENTS} onChange={(v) => go({ dept: v })} />
        <Filter label={t.byPriority} value={filter.prio} options={PRIORITIES} onChange={(v) => go({ prio: v })} />
        {filter.source && (
          <Button variant="outline" size="sm" className="self-start" onClick={() => go({ source: "" })}>
            <XIcon aria-hidden />
            {t.clearSource(filter.source)}
          </Button>
        )}
      </div>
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
                  {g.items.map((f, i) => (
                    <TableRow key={`${f.source} ${f.id} ${i}`}>
                      <TableHead scope="row" className="font-mono text-xs font-normal">
                        {f.id ? <a href={inspectHref({ kind: "finding", id: f.id })}>{f.id}</a> : "—"}
                      </TableHead>
                      <TableCell className="min-w-48 whitespace-normal">
                        <Inline text={f.title} />
                      </TableCell>
                      <TableCell>{f.department ? <DeptTag code={f.department} /> : "—"}</TableCell>
                      <TableCell className="text-muted-foreground">{f.status ?? "—"}</TableCell>
                      <TableCell>
                        {isPhaseSource(f.source) ? (
                          <Button variant="link" size="xs" nativeButton={false} render={<a href={href("plan")} />} className="px-0 font-mono">
                            {f.source}
                          </Button>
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
                  ))}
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
