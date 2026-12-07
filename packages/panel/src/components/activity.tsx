// The activity stream (F76-06): calls, reports and open questions, the latest first, with time, agent, kind and a link to
// the inspector. Used whole in Activity and as its last rows in Operations (F76-IA-02). It is not a live region
// (F76-A11Y-01), and it can be paused (F76-A11Y-02, WCAG 2.2 2.2.2): while paused, new rows are counted, not added, so
// nothing moves under the reader or the focus.
import { CircleDotIcon, FileCheckIcon, MessageCircleQuestionIcon, PauseIcon, PlayIcon } from "lucide-react";
import { useState } from "react";
import { DeptTag, Empty } from "@/components/common";
import { Highlight } from "@/components/search";
import { usePanelContext } from "@/components/panel-context";
import { Button } from "@/components/ui/button";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { t, time } from "@/lib/i18n";
import { dept, events, found, type EventKind, type PanelEvent, type PanelState } from "@/lib/model";

const KIND_ICON: Record<EventKind, typeof CircleDotIcon> = { call: CircleDotIcon, report: FileCheckIcon, question: MessageCircleQuestionIcon };

const firstLine = (text: string) => {
  const line = text.split("\n")[0]!;
  return line.length > 160 ? `${line.slice(0, 159)}…` : line;
};

const eventText = (e: PanelEvent) => (e.kind === "question" ? e.question!.question : e.kind === "report" ? e.call!.report! : e.call!.task);

/** Search in the stream (F86-04, IA-01): the whole text, the agent's code name, role, id and department. */
const eventMatches = (e: PanelEvent, q: string) => found(`${eventText(e)} ${e.call ? `${e.call.codeName} ${e.call.role} ${e.call.id} ${dept(e.call)}` : ""}`, q);

function EventRow({ event, q }: { event: PanelEvent; q: string }) {
  const { inspectHref, setAttentionOpen } = usePanelContext();
  const Icon = KIND_ICON[event.kind];
  const c = event.call;
  const what = eventText(event);
  const verb = event.kind === "call" ? t.eventCall : event.kind === "report" ? t.eventReport : t.eventQuestion;
  const body = (
    <>
      <time dateTime={event.time} className="pt-0.5 font-mono text-mono-sm text-muted-foreground tabular-nums">
        {time(event.time)}
      </time>
      <ItemContent className="min-w-0 gap-0.5">
        <ItemTitle className="flex-wrap text-body-md">
          <Icon aria-hidden className="size-3.5 text-muted-foreground" />
          {event.kind === "question" ? (
            <span>{verb}</span>
          ) : (
            <>
              <span>
                <Highlight text={c!.codeName} q={q} />
              </span>
              <span className="font-normal text-muted-foreground">{verb}</span>
            </>
          )}
          {c && <DeptTag code={dept(c)} />}
        </ItemTitle>
        {what && <ItemDescription className="text-body-sm"><Highlight text={firstLine(what)} q={q} /></ItemDescription>}
      </ItemContent>
    </>
  );
  const row = "grid grid-cols-[3.25rem_1fr] items-start gap-3 py-2 text-left hover:bg-muted";
  return (
    <div role="listitem">
      {event.kind === "question" ? (
        <Item render={<button type="button" onClick={() => setAttentionOpen(true)} />} className={row}>
          {body}
        </Item>
      ) : (
        <Item render={<a href={inspectHref({ kind: "call", id: `${c!.id}@${c!.time}` })} />} className={row}>
          {body}
        </Item>
      )}
    </div>
  );
}

/** The stream with its pause; `limit` keeps the latest rows (Operations), `kind` and `q` filter them (Activity). */
export function EventStream({ state, limit, kind = "", q = "" }: { state: PanelState; limit?: number; kind?: EventKind | ""; q?: string }) {
  const [pausedAt, setPausedAt] = useState<string | null>(null);
  const every = events(state);
  const all = every.filter((e) => (!kind || e.kind === kind) && eventMatches(e, q));
  const shown = pausedAt === null ? all : all.filter((e) => e.time <= pausedAt);
  const waiting = all.length - shown.length;
  const rows = limit ? shown.slice(0, limit) : shown;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" aria-pressed={pausedAt !== null} onClick={() => setPausedAt(pausedAt === null ? (all[0]?.time ?? new Date().toISOString()) : null)}>
          {pausedAt === null ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
          {pausedAt === null ? t.pause : t.resume(waiting)}
        </Button>
        {pausedAt !== null && <span className="text-body-sm text-muted-foreground">{t.pausedNote}</span>}
        {q.trim() && (
          <p role="status" className="font-mono text-sm text-muted-foreground">
            {t.eventsShownOf(all.length, every.length)}
          </p>
        )}
      </div>
      {rows.length === 0 ? (
        <Empty>{q.trim() && every.length > 0 ? t.noEventMatches : kind && every.length > 0 ? t.noEventsHere : t.noEvents}</Empty>
      ) : (
        <ItemGroup className="gap-0 divide-y">
          {rows.map((e) => (
            <EventRow key={e.key} event={e} q={q} />
          ))}
        </ItemGroup>
      )}
    </div>
  );
}
