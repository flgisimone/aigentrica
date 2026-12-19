// Decisions (F81-02, F81-06): cowork_decisions_topics of Stitch adapted to the plan. The «Decisioni» table of
// plan/README.md with the status as written, the proposals of the open phase still to decide and the answers given in
// the project's sessions (F140-06, §1.5, from the history), with search and a state filter in the address. A superseded decision leads to the one that replaces it.
// Read-only: no approval from here (F79).
import { useEffect, useRef, useState } from "react";
import { Empty, Failed, Filter, Inline, LoadingRows } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { ViewHeader } from "@/components/shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getJson } from "@/lib/api";
import { t, time } from "@/lib/i18n";
import { decisionRows, DECISION_STATES, filterDecisions, type AnsweredQuestion, type DecisionLog, type DecisionRow, type DecisionState } from "@/lib/model";
import { href, navigate } from "@/lib/route";

const TONE: Record<DecisionState, string> = {
  proposed: "border-warn/40 bg-warn/10 text-warn",
  accepted: "border-ok/40 bg-ok/10 text-ok",
  superseded: "text-muted-foreground",
  answered: "border-primary/40 bg-primary/10 text-primary",
  other: "text-muted-foreground",
};

/** The log with the project's answers (/api/decisions, F140-06). */
type Log = DecisionLog & { answered: AnsweredQuestion[] };

/** The log, read when the view opens and again when plan/ changes or a question of the project closes. */
function useDecisions(at: string | undefined) {
  const [result, setResult] = useState<{ log: Log | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (at === undefined) return;
    let live = true;
    void getJson<Log>("/api/decisions").then((log) => live && setResult((before) => ({ log: log ?? before?.log ?? null })));
    return () => {
      live = false;
    };
  }, [at, attempt]);
  return { log: result?.log ?? null, loading: !result, failed: Boolean(result && !result.log), reload: () => (setResult(null), setAttempt((n) => n + 1)) };
}

function StatusCell({ row, rows, onFollow }: { row: DecisionRow; rows: readonly DecisionRow[]; onFollow: (key: string) => void }) {
  const target = row.replacedBy ? rows.find((r) => r.key === row.replacedBy) : undefined;
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge variant="outline" className={TONE[row.state]}>
        {t.decisionStates[row.state]}
      </Badge>
      {target ? (
        <Button variant="link" size="xs" className="h-auto px-0 text-left whitespace-normal" onClick={() => onFollow(target.key)}>
          {t.replacedBy(target.topic)}
        </Button>
      ) : (
        row.state !== "accepted" && row.status && <span className="text-xs text-muted-foreground">{row.status}</span>
      )}
      {row.phase && <span className="text-xs text-muted-foreground">{t.proposalOf(row.phase)}</span>}
      {row.time && <span className="text-xs text-muted-foreground">{t.answeredAt(time(row.time))}</span>}
    </div>
  );
}

export function Decisions() {
  const { state, route } = usePanelContext();
  const { log, loading, failed, reload } = useDecisions(state ? `${state.planAt}:${state.questions.length}` : undefined);
  const param = (name: string) => route.params.get(name) ?? "";
  const filter = { q: param("q"), state: param("state") };
  const address = (patch: Partial<typeof filter>) => href("decisions", "", { ...filter, ...patch });
  // As in Backlog: the box keeps its text and replaces the address, no history entry per letter.
  const [query, setQuery] = useState(filter.q);
  const [fromAddress, setFromAddress] = useState(filter.q);
  if (fromAddress !== filter.q) {
    setFromAddress(filter.q);
    setQuery(filter.q);
  }
  const focus = useRef<string | null>(null);
  const rows = log ? decisionRows(log, log.answered ?? []) : [];
  const shown = filterDecisions(rows, filter);
  const filtered = Boolean(filter.q || filter.state);
  const counts = Object.fromEntries(["", ...DECISION_STATES].map((s) => [s, filterDecisions(rows, { ...filter, state: s }).length]));

  // Following a replacement clears the filters that would hide it, then moves the focus to its row.
  const moveFocus = () => {
    const el = focus.current && document.getElementById(`decision-${focus.current}`);
    if (!el) return;
    el.focus();
    el.scrollIntoView({ block: "center" });
    focus.current = null;
  };
  useEffect(moveFocus, [shown.length]);
  const follow = (key: string) => {
    focus.current = key;
    if (shown.some((r) => r.key === key)) moveFocus();
    else navigate(address({ q: "", state: "" }));
  };

  return (
    <>
      <ViewHeader view="decisions">
        <p className="max-w-3xl text-body-sm text-muted-foreground">{t.decisionsReadOnly}</p>
      </ViewHeader>
      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="decision-search" className="w-20 text-sm font-normal text-muted-foreground">
            {t.searchDecisions}
          </Label>
          <Input
            id="decision-search"
            type="search"
            value={query}
            placeholder={t.searchDecisionsHint}
            className="max-w-xs"
            onChange={(e) => {
              setQuery(e.target.value);
              window.location.replace(address({ q: e.target.value }));
            }}
          />
        </div>
        <Filter label={t.statusLabel} value={filter.state} options={DECISION_STATES} labels={t.decisionStates} counts={counts} onChange={(v) => navigate(address({ state: v }))} />
      </div>
      {log && (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <p role="status" className="font-mono text-sm text-muted-foreground">
            {t.decisionsTotal(shown.length, rows.length)}
          </p>
          {filtered && (
            <Button variant="outline" size="sm" onClick={() => navigate(address({ q: "", state: "" }))}>
              {t.clearFilters}
            </Button>
          )}
        </div>
      )}
      {failed ? (
        <Failed text={t.decisionsFailed} onRetry={reload} />
      ) : loading || !log ? (
        <LoadingRows rows={6} />
      ) : shown.length === 0 ? (
        <Empty>{filtered ? t.noDecisionsHere : t.noDecisions}</Empty>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              {t.decisionHead.map((h) => (
                <TableHead key={h}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((row) => (
              <TableRow key={row.key} id={`decision-${row.key}`} tabIndex={-1} data-state={row.state === "superseded" ? "superseded" : undefined} className="focus-visible:outline-2">
                <TableHead scope="row" className="min-w-36 align-top font-medium whitespace-normal">
                  <Inline text={row.topic} />
                </TableHead>
                <TableCell className="min-w-64 align-top whitespace-normal">{row.decision ? <Inline text={row.decision} /> : "—"}</TableCell>
                <TableCell className="min-w-40 align-top whitespace-normal text-muted-foreground">{row.reason ? <Inline text={row.reason} /> : "—"}</TableCell>
                <TableCell className="min-w-40 align-top whitespace-normal">
                  <StatusCell row={row} rows={rows} onFollow={follow} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
