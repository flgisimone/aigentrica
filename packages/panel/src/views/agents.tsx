// Agents (F66-07): who worked, on what, with which outcome. Timeline (default), by department, map with the equivalent
// list, Claude Code subagents apart; a row opens the inspector. The sub-view is in the address (F66-IA-09).
import { useLayoutEffect, useRef } from "react";
import { brandify, DeptTag, Empty, LoadingRows, NewMark, StatusBadge } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { ViewHeader } from "@/components/shell";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t, time } from "@/lib/i18n";
import { byDepartment, chain, dept, lanes, MAX_CALLS, type Call, type PanelState } from "@/lib/model";
import { AGENT_TABS, href, navigate, pick, type AgentTab } from "@/lib/route";

const firstLine = (text: string) => {
  const line = text.split("\n")[0]!;
  return line.length > 140 ? `${line.slice(0, 139)}…` : line;
};

/** One row per call: department, name, status, time, first line of the report (F66-UX-02, F66-UI-08). A shadcn Item. */
function CallRow({ call, isNew, count }: { call: Call; isNew: boolean; count?: number }) {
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
            {count !== undefined && count > 1 && <span className="font-mono text-xs font-normal text-muted-foreground">{t.calls(count)}</span>}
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

function Departments({ calls }: { calls: Call[] }) {
  return (
    <div className="flex flex-col gap-6">
      {byDepartment(calls).map((g) => (
        <section key={g.dept} data-dept={g.dept} aria-labelledby={`dept-${g.dept}`} className="flex flex-col gap-1 border-l-2 border-dept pl-3">
          <h3 id={`dept-${g.dept}`} className="flex items-center gap-2 font-medium">
            <DeptTag code={g.dept} />
            {g.name}
          </h3>
          <ItemGroup className="gap-1">
            {g.agents.map((a) => (
              <CallRow key={a.id} call={a.last} isNew={false} count={a.calls.length} />
            ))}
          </ItemGroup>
        </section>
      ))}
    </div>
  );
}

// Map (F52-03): one lane per department, a circle per call, arrows between steps. Hidden from screen readers: the list
// under it says the same. The scroll stays at the end when a new step arrives, if the user was looking at the end.
const LANE = 44;
const STEP = 46;
const PAD = 26;
const R = 14;

function MapView({ calls }: { calls: Call[] }) {
  const scroll = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const { lanes: order, back } = lanes(calls);
  const at = (i: number): [number, number] => [PAD + i * STEP, order.indexOf(dept(calls[i]!)) * LANE + LANE / 2];
  const width = PAD * 2 + Math.max(0, calls.length - 1) * STEP;
  const height = order.length * LANE;

  useLayoutEffect(() => {
    const box = scroll.current;
    if (box && atEnd.current) box.scrollLeft = box.scrollWidth;
  }, [calls.length]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex rounded-lg border bg-background/60">
        <ol aria-hidden className="flex shrink-0 flex-col border-r">
          {order.map((d) => (
            <li key={d} className="flex h-11 items-center px-3">
              <DeptTag code={d} />
            </li>
          ))}
        </ol>
        <div
          ref={scroll}
          tabIndex={0}
          role="region"
          aria-label={t.mapLabel}
          className="overflow-x-auto"
          onScroll={(e) => {
            const box = e.currentTarget;
            atEnd.current = box.scrollLeft + box.clientWidth >= box.scrollWidth - 4;
          }}
        >
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden focusable="false" className="block">
            <defs>
              <marker id="map-arrow" viewBox="0 0 8 8" refX={7} refY={4} markerWidth={6} markerHeight={6} orient="auto">
                <path d="M0 0L8 4L0 8z" className="fill-muted-foreground" />
              </marker>
            </defs>
            {order.map((_, n) => (
              <rect key={n} x={0} y={n * LANE} width={width} height={LANE} className={n % 2 ? "fill-transparent" : "fill-muted/40"} />
            ))}
            {calls.slice(1).map((_, k) => {
              const [x1, y1] = at(k);
              const [x2, y2] = at(k + 1);
              const d = y1 === y2 ? `M${x1 + R} ${y1}H${x2 - R - 2}` : `M${x1 + R} ${y1}C${x1 + R + 14} ${y1} ${x2 - R - 16} ${y2} ${x2 - R - 2} ${y2}`;
              return <path key={k} d={d} className="fill-none stroke-muted-foreground" strokeWidth={1.5} markerEnd="url(#map-arrow)" />;
            })}
            {calls.map((c, i) => {
              const [x, y] = at(i);
              const last = i === calls.length - 1;
              return (
                <g key={`${c.id} ${c.time}`} data-dept={dept(c)}>
                  {c.director && <circle cx={x} cy={y} r={R + 4} className="fill-none stroke-dept" strokeWidth={1.5} />}
                  <circle cx={x} cy={y} r={R} className={last ? "fill-dept stroke-dept" : "fill-background stroke-dept"} strokeWidth={2} />
                  <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className={`font-mono text-[11px] ${last ? "fill-background" : "fill-foreground"}`}>
                    {i + 1}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
      {calls.length >= MAX_CALLS && <p className="text-sm text-muted-foreground">{t.mapLimit}</p>}
      <Accordion>
        <AccordionItem value="steps">
          <AccordionTrigger>{t.steps(calls.length)}</AccordionTrigger>
          <AccordionContent>
            <ol className="flex flex-col gap-1 text-sm">
              {calls.map((c, i) => {
                const marks = [c.director && t.director, back[i] && t.back, t.status[c.status]].filter(Boolean);
                return (
                  <li key={`${c.id} ${c.time}`} className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground">#{c.n}</span>
                    <strong className="font-medium">{c.codeName}</strong>
                    <span className="text-muted-foreground">— {c.role}</span>
                    <DeptTag code={dept(c)} />
                    <time dateTime={c.time} className="text-muted-foreground">
                      {time(c.time)}
                    </time>
                    <span className="text-muted-foreground">· {marks.join(" · ")}</span>
                  </li>
                );
              })}
            </ol>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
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
const hint = (tab: AgentTab) => ({ timeline: t.timelineHint, departments: t.departmentsHint, map: t.mapHint, subagents: "" })[tab];

export function Agents() {
  const { state, route } = usePanelContext();
  const tab = pick(route.sub, AGENT_TABS);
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
            {hint(k) && <p className="text-sm text-muted-foreground">{hint(k)}</p>}
            {!state ? (
              <LoadingRows rows={5} />
            ) : k === "subagents" ? (
              <Subagents state={state} />
            ) : calls.length === 0 ? (
              <Empty>{t.noActivity}</Empty>
            ) : k === "timeline" ? (
              <Timeline calls={calls} />
            ) : k === "departments" ? (
              <Departments calls={calls} />
            ) : (
              <MapView calls={calls} />
            )}
          </TabsContent>
        ))}
      </Tabs>
    </>
  );
}
