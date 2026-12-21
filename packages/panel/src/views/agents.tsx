// Agents (F66-07, F77): the catalog of every agent (default, F77-02), the timeline of the calls, the graph of the handoffs
// (F77-05, in place of the F52 map) and Claude Code's subagents apart. A card, a row or a node opens the inspector; the
// sub-view and the filters are in the address (F66-IA-09). Statuses come only from the calls (decision «Execution
// controls (F76)»): no control here starts, stops or retries an agent.
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { PastReportsLink } from "@/components/history";
import { brandify, DeptTag, Empty, Failed, Filter, LoadingRows, NewMark, StatusBadge } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { ViewHeader } from "@/components/shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCatalog } from "@/hooks/use-panel";
import { COL_W, layoutGraph, NODE_H, NODE_W, PAD, ROW_H } from "@/lib/graph-layout";
import { t, time } from "@/lib/i18n";
import {
  chain,
  dept,
  directory,
  DEPARTMENTS,
  DIRECTORY_SORTS,
  DIRECTORY_STATUSES,
  filterDirectory,
  graph,
  MAX_CALLS,
  star,
  type Call,
  type DirectoryFilter,
  type DirectoryRow,
  type GraphNode,
  type PanelState,
} from "@/lib/model";
import { agentTab, AGENT_TABS, href, navigate, pick, type AgentTab, type Route } from "@/lib/route";
import { cn } from "@/lib/utils";

const firstLine = (text: string) => {
  const line = text.split("\n")[0]!;
  return line.length > 140 ? `${line.slice(0, 139)}…` : line;
};

const card = "rounded-lg border bg-card text-left no-underline outline-none transition-colors hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/** One row per call: department, name, status, time, first line of the report (F66-UX-02, F66-UI-08). A shadcn Item. */
function CallRow({ call, isNew }: { call: Call; isNew: boolean }) {
  const { inspectHref } = usePanelContext();
  return (
    <div role="listitem">
      <Item
        render={<a href={inspectHref({ kind: "call", id: `${call.id}@${call.time}` })} />}
        className="grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1 text-left hover:bg-muted sm:grid-cols-[3rem_minmax(10rem,14rem)_1fr_auto]"
      >
        <span className="font-mono text-xs text-muted-foreground tabular-nums sm:pt-0.5">#{call.n}</span>
        <ItemContent>
          <ItemTitle className="flex-wrap">
            {call.codeName}
            {call.director && <Badge variant="outline">{t.director}</Badge>}
            {isNew && <NewMark />}
          </ItemTitle>
          <ItemDescription className="flex flex-wrap items-center gap-2 text-xs">
            <DeptTag code={dept(call)} />
            {call.role}
          </ItemDescription>
        </ItemContent>
        <ItemDescription className="col-start-2 sm:col-start-auto">{call.report ? firstLine(call.report) : firstLine(call.task)}</ItemDescription>
        <ItemActions className="col-start-2 text-xs text-muted-foreground sm:col-start-auto sm:justify-end">
          <StatusBadge status={call.status} />
          <time dateTime={call.time}>{time(call.time)}</time>
        </ItemActions>
      </Item>
    </div>
  );
}

function Timeline({ calls }: { calls: Call[] }) {
  const { seenUntil } = usePanelContext();
  return (
    <ItemGroup className="gap-1">
      {[...calls].reverse().map((c) => (
        <CallRow key={`${c.id} ${c.time}`} call={c} isNew={c.time > seenUntil} />
      ))}
    </ItemGroup>
  );
}

/** One agent of the catalog (F77-03, D3): a link to the inspector, the status always as text. */
function AgentCard({ row, showTeam }: { row: DirectoryRow; showTeam: boolean }) {
  const { inspectHref } = usePanelContext();
  const { agent, last, count, status } = row;
  return (
    <li data-dept={dept(agent)}>
      <a href={inspectHref({ kind: "agent", id: agent.id })} className={cn(card, "flex h-full flex-col gap-2 border-l-2 border-l-dept p-3")}>
        <span className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="font-medium">{star(agent.codeName)}</span>
          <span className="font-mono text-xs text-muted-foreground">{agent.id}</span>
        </span>
        <span className="text-body-sm text-muted-foreground">{agent.role}</span>
        <span className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={status} />
          {agent.director && <Badge variant="outline">{t.director}</Badge>}
          {status === "waiting" && <Badge variant="outline" className="border-warn/40 text-warn">{t.openQuestion}</Badge>}
          {showTeam && !agent.team && <Badge variant="outline">{t.outsideTeam}</Badge>}
        </span>
        {last && (
          <>
            <span className="text-body-sm">{firstLine(last.task) || "—"}</span>
            <span className="mt-auto font-mono text-xs text-muted-foreground">
              <time dateTime={last.time}>{time(last.time)}</time> · {t.calls(count)}
            </span>
          </>
        )}
      </a>
    </li>
  );
}

function Cards({ rows, showTeam }: { rows: DirectoryRow[]; showTeam: boolean }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((r) => (
        <AgentCard key={r.agent.id} row={r} showTeam={showTeam} />
      ))}
    </ul>
  );
}

/** F77-02 (D2): every catalogue agent, with search, department, status and sort in the address. */
function Directory({ calls, route }: { calls: Call[]; route: Route }) {
  const { catalog, failed, reload } = useCatalog();
  // «#/agents/departments» (the F66 tab) is the directory of the agents used in the session.
  const filter: DirectoryFilter = {
    q: route.params.get("q") ?? "",
    dept: route.params.get("dept") ?? "",
    status: route.params.get("status") ?? (route.sub === "departments" ? "used" : ""),
    sort: pick(route.params.get("sort"), DIRECTORY_SORTS),
  };
  const address = (patch: Partial<DirectoryFilter>) => {
    const next = { ...filter, ...patch };
    return href("agents", "directory", { ...next, sort: next.sort === "catalog" ? "" : next.sort });
  };
  // The search box keeps its own text and replaces the address, so typing leaves no history entry per letter.
  // When the address changes from outside («Reset filters», Back) the box follows it, during the render (no effect).
  const [query, setQuery] = useState(filter.q);
  const [fromAddress, setFromAddress] = useState(filter.q);
  if (fromAddress !== filter.q) {
    setFromAddress(filter.q);
    setQuery(filter.q);
  }

  if (failed) return <Failed text={t.catalogFailed} onRetry={reload} />;
  if (!catalog) return <LoadingRows rows={6} />;
  const shown = filterDirectory(directory(catalog, calls), filter);
  const showTeam = catalog.some((a) => !a.team);
  const filtered = Boolean(filter.q || filter.dept || filter.status);
  const groups = filter.sort === "catalog" ? [...new Set(shown.map((r) => dept(r.agent)))] : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="agent-search" className="w-20 text-sm font-normal text-muted-foreground">
            {t.searchAgents}
          </Label>
          <Input
            id="agent-search"
            type="search"
            value={query}
            placeholder={t.searchAgentsPlaceholder}
            className="max-w-xs"
            onChange={(e) => {
              setQuery(e.target.value);
              window.location.replace(address({ q: e.target.value }));
            }}
          />
        </div>
        <Filter label={t.departmentLabel} value={filter.dept} options={DEPARTMENTS} onChange={(v) => navigate(address({ dept: v }))} />
        <Filter label={t.statusLabel} value={filter.status} options={DIRECTORY_STATUSES.slice(1)} labels={t.dirStatus} onChange={(v) => navigate(address({ status: v }))} />
        <Filter label={t.sortLabel} value={filter.sort} options={DIRECTORY_SORTS} labels={t.sorts} all={false} onChange={(v) => navigate(address({ sort: v || "catalog" }))} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <p role="status" className="font-mono text-sm text-muted-foreground">
          {t.shownOf(shown.length, catalog.length)}
        </p>
        {filtered && (
          <Button variant="outline" size="sm" onClick={() => navigate(address({ q: "", dept: "", status: "" }))}>
            {t.resetFilters}
          </Button>
        )}
      </div>
      {shown.length === 0 ? (
        <Empty>{t.noAgentsHere}</Empty>
      ) : groups.length > 0 ? (
        groups.map((d) => {
          const rows = shown.filter((r) => dept(r.agent) === d);
          return (
            <section key={d} aria-labelledby={`dir-${d}`} className="flex flex-col gap-2">
              <h3 id={`dir-${d}`} className="flex items-center gap-2 font-medium">
                <DeptTag code={d} />
                {rows[0]!.agent.department.split(" · ").pop()}
              </h3>
              <Cards rows={rows} showTeam={showTeam} />
            </section>
          );
        })
      ) : (
        <Cards rows={shown} showTeam={showTeam} />
      )}
    </div>
  );
}

// Graph (F77-05, D5–D7): nodes are HTML links placed on a grid, so Tab reaches them and they have a name; the SVG under
// them draws only the arrows and is hidden from screen readers, which read the «Handoffs» list instead.
const ACTIVE = new Set(["working", "waiting", "coordinating"]);
const nodeStyle = (n: GraphNode) =>
  ACTIVE.has(n.last.status) ? "border-2 border-dept bg-dept/15" : n.last.status === "reported" ? "border-2 border-dept bg-card" : "border-2 border-dashed border-dept/70 bg-card";

function GraphView({ calls, route }: { calls: Call[]; route: Route }) {
  const { inspectHref } = usePanelContext();
  const hide = route.params.get("hide") === "1";
  const g = graph(calls, hide);
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const { width, height, boxes, edges } = layoutGraph(g.columns, g.nodes, g.edges, DEPARTMENTS.length);

  // Carousel (F86): the strip opens on the latest turns; the buttons move by the turns that fit, the scroll snaps to the
  // start of a turn, and the count says which turns are in view.
  const strip = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState({ first: 1, last: 1 });
  const fit = () => {
    const el = strip.current!;
    const labels = (el.firstElementChild as HTMLElement).offsetWidth;
    return { el, labels, visible: el.clientWidth - labels };
  };
  const measure = () => {
    if (!strip.current) return;
    const { el, visible } = fit();
    const first = Math.max(0, Math.round(el.scrollLeft / COL_W));
    const last = Math.min(g.columns - 1, Math.floor((el.scrollLeft + visible - PAD - NODE_W) / COL_W));
    setShown({ first: first + 1, last: Math.max(first, last) + 1 });
  };
  const turns = g.columns;
  useLayoutEffect(() => {
    if (!strip.current) return;
    const { el, labels } = fit();
    el.style.scrollPaddingLeft = `${labels}px`;
    el.scrollLeft = el.scrollWidth;
    measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- measure reads the strip, not state
  }, [turns, hide]);
  const page = (dir: 1 | -1) => {
    const { el, visible } = fit();
    const reduce = document.documentElement.dataset.motion === "reduce" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * Math.max(1, Math.floor(visible / COL_W)) * COL_W, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul aria-label={t.legend} className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {(["active", "reported", "silent"] as const).map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className={cn("size-3 rounded-sm border-2 border-foreground/70", k === "active" && "bg-foreground/30", k === "silent" && "border-dashed")}
              />
              {t.legendItems[k]}
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <Switch id="hide-finished" checked={hide} onCheckedChange={(on) => navigate(href("agents", "map", on ? { hide: "1" } : {}))} />
          <Label htmlFor="hide-finished">{t.hideFinished}</Label>
        </div>
      </div>
      {g.nodes.length === 0 ? (
        <Empty>{t.allFinished}</Empty>
      ) : (
        <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" aria-label={t.graphPrev} disabled={shown.first <= 1} onClick={() => page(-1)}>
            <ChevronLeftIcon aria-hidden />
          </Button>
          <Button variant="outline" size="icon" aria-label={t.graphNext} disabled={shown.last >= turns} onClick={() => page(1)}>
            <ChevronRightIcon aria-hidden />
          </Button>
          <p className="font-mono text-sm text-muted-foreground tabular-nums">{t.graphRange(shown.first, shown.last, turns)}</p>
        </div>
        <div ref={strip} role="region" aria-label={t.graphLabel} onScroll={measure} className="flex snap-x snap-mandatory overflow-x-auto rounded-lg border bg-background/60">
          {/* One row per department (F86): its acronym at the left, sticky while the drawing scrolls. */}
          <ul aria-hidden className="sticky left-0 z-10 shrink-0 border-r bg-background" style={{ height }}>
            {DEPARTMENTS.map((d, r) => (
              <li key={d} className="absolute flex items-center px-3" style={{ top: PAD + r * ROW_H, height: NODE_H }}>
                <DeptTag code={d} />
              </li>
            ))}
            <li aria-hidden className="invisible px-3 font-mono text-xs">AIBPD●●</li>
          </ul>
          <div className="relative shrink-0" style={{ width, height }}>
            <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden focusable="false" className="absolute inset-0">
              <defs>
                <marker id="graph-arrow" viewBox="0 0 8 8" refX={7} refY={4} markerWidth={6} markerHeight={6} orient="auto">
                  <path d="M0 0L8 4L0 8z" className="fill-muted-foreground" />
                </marker>
              </defs>
              {edges.map(({ edge: e, d }) => (
                <path
                  key={`${e.from}>${e.to}`}
                  data-slot="graph-edge"
                  d={d}
                  style={{ "--i": Math.min(byId.get(e.to)!.col, 8) } as CSSProperties}
                  className="fill-none stroke-muted-foreground"
                  strokeWidth={1.5}
                  strokeLinejoin="round"
                  markerEnd="url(#graph-arrow)"
                />
              ))}
            </svg>
            <ul>
              {g.nodes.map((n) => {
                const b = boxes.get(n.id)!;
                return (
                  <li key={n.id} data-dept={dept(n.last)} data-slot="graph-node" className="absolute snap-start" style={{ left: b.x, top: b.y, width: b.w, height: b.h, "--i": Math.min(n.col, 8) } as CSSProperties}>
                    <a
                      href={inspectHref({ kind: "call", id: `${n.last.id}@${n.last.time}` })}
                      aria-label={[n.last.codeName, n.last.role, t.status[n.last.status], n.count > 1 ? t.calls(n.count) : ""].filter(Boolean).join(", ")}
                      className={cn(card, nodeStyle(n), "flex size-full flex-col justify-center gap-0.5 px-3")}
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-medium">{star(n.last.codeName)}</span>
                        {n.count > 1 && <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">×{n.count}</span>}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">{t.status[n.last.status]}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        </div>
      )}
      {calls.length >= MAX_CALLS && <p className="text-sm text-muted-foreground">{t.mapLimit}</p>}
      <section aria-labelledby="handoffs" className="flex flex-col gap-2">
        <h3 id="handoffs" className="font-medium">
          {t.handoffs(g.handoffs.length)}
        </h3>
        {g.handoffs.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.noHandoffs}</p>
        ) : (
          <ol className="flex flex-col gap-1">
            {[...g.handoffs].reverse().map(({ from, to }) => (
              <li key={`${to.id} ${to.time}`}>
                <a
                  href={inspectHref({ kind: "call", id: `${to.id}@${to.time}` })}
                  className={cn(card, "grid gap-x-3 gap-y-1 border-transparent bg-transparent px-3 py-2 sm:grid-cols-[3rem_minmax(12rem,16rem)_1fr_auto]")}
                >
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">#{to.n}</span>
                  <span className="text-sm">
                    {star(from.codeName)} <span aria-hidden>→</span>
                    <span className="sr-only">{t.to}</span> <strong className="font-medium">{star(to.codeName)}</strong>
                  </span>
                  <span className="text-body-sm text-muted-foreground">{firstLine(to.task) || "—"}</span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <StatusBadge status={to.status} />
                    <time dateTime={to.time}>{time(to.time)}</time>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

/** Claude Code's subagents (F34-06): read from Claude Code's files, apart from the server's agents. */
function Subagents({ state }: { state: PanelState }) {
  const runs = state.subagents;
  const unknown = runs.filter((s) => !s.recognized).length;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{brandify(t.subagentsHint)}</p>
      {unknown > 0 && <p className="text-sm text-warn">{brandify(t.subagentFormat(unknown))}</p>}
      {runs.length === 0 ? (
        <Empty>{t.noSubagents}</Empty>
      ) : (
        <ItemGroup className="gap-1">
          {runs.map((s, i) => (
            <Item key={`${s.time} ${i}`} role="listitem" className="items-start">
              <ItemContent>
                <ItemTitle className="flex-wrap">
                  {s.type}
                  <Badge variant="outline">{!s.recognized ? t.subagentUnknown : s.finished ? t.subagentDone : t.subagentRunning}</Badge>
                </ItemTitle>
                {s.description && <ItemDescription>{s.description}</ItemDescription>}
              </ItemContent>
              <ItemActions>
                <time dateTime={s.time} className="font-mono text-xs text-muted-foreground">
                  {time(s.time)}
                </time>
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      )}
    </div>
  );
}

// A function, not a constant: the texts change with the language (F76-13).
const hint = (tab: AgentTab) => ({ directory: t.directoryHint, timeline: t.timelineHint, map: t.graphHint, subagents: "" })[tab];

export function Agents() {
  const { state, route } = usePanelContext();
  const tab = agentTab(route.sub);
  const calls = state ? chain(state.activity, state.questions) : [];
  return (
    <>
      <ViewHeader view="agents" />
      <Tabs value={tab} onValueChange={(value) => navigate(href("agents", String(value)))}>
        <TabsList className="mb-4 h-auto flex-wrap justify-start">
          {AGENT_TABS.map((k) => (
            <TabsTrigger key={k} value={k}>
              {t.agentTabs[k]}
              {k === "subagents" && state && state.subagents.length > 0 && <span className="font-mono text-xs text-muted-foreground">{state.subagents.length}</span>}
            </TabsTrigger>
          ))}
        </TabsList>
        {AGENT_TABS.map((k) => (
          <TabsContent key={k} value={k} className="flex flex-col gap-4">
            {hint(k) && <p className="text-sm text-muted-foreground">{brandify(hint(k))}</p>}
            {!state ? (
              <LoadingRows rows={5} />
            ) : k === "directory" ? (
              <Directory calls={calls} route={route} />
            ) : k === "subagents" ? (
              <Subagents state={state} />
            ) : calls.length === 0 ? (
              <Empty>{t.noActivity}</Empty>
            ) : k === "timeline" ? (
              <Timeline calls={calls} />
            ) : (
              <GraphView calls={calls} route={route} />
            )}
          </TabsContent>
        ))}
      </Tabs>
      {/* F148-02 (#147): the reports of a closed session are in Activity › Earlier sessions. */}
      <PastReportsLink />
    </>
  );
}
