// Earlier sessions (F82-04): the local history of this project, read only when the view opens and a session only when it
// is expanded. The note always says whether the history is on, where, for how long and how to turn it off or delete it
// (PRIV-HIST-06). Rows are read-only: no inspector link, which belongs to the calls of the current session.
import { ArrowRightIcon, CircleDotIcon, FileCheckIcon, MessageCircleQuestionIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { DeptTag, Empty, LoadingRows } from "@/components/common";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button, buttonVariants } from "@/components/ui/button";
import { getJson } from "@/lib/api";
import { date, t, time } from "@/lib/i18n";
import { href } from "@/lib/route";
import { cn } from "@/lib/utils";
import { dept, events, type EventKind, type HistoryState, type PanelEvent, type PastQuestion, type PastSession, type SessionSummary } from "@/lib/model";

const KIND_ICON: Record<EventKind, typeof CircleDotIcon> = { call: CircleDotIcon, report: FileCheckIcon, question: MessageCircleQuestionIcon };

/** F148-02 (#147): the way to the reports of closed sessions, from Agents and from an empty live stream. */
export function PastReportsLink() {
  return (
    <a href={href("activity", "past")} className={cn(buttonVariants({ variant: "link", size: "sm" }), "self-start px-0")}>
      {t.pastReports}
      <ArrowRightIcon aria-hidden />
    </a>
  );
}

export function HistoryNote({ history }: { history: HistoryState }) {
  return (
    <div className="flex flex-col gap-1 text-body-sm text-muted-foreground">
      <p>{history.on ? t.historyOn(history.path, history.days, history.sessions) : t.historyOff}</p>
      {history.on && <p>{t.historyHow}</p>}
    </div>
  );
}

function PastRow({ event }: { event: PanelEvent }) {
  const [open, setOpen] = useState(false);
  const Icon = KIND_ICON[event.kind];
  const c = event.call;
  const q = event.question as PastQuestion | undefined;
  const answer = q?.answer ? [q.answer.choices.join("; "), q.answer.note].filter(Boolean).join(" — ") : "";
  const what = event.kind === "question" ? [q!.question, answer && t.historyAnswer(answer)].filter(Boolean).join("\n") : event.kind === "report" ? c!.report! : c!.task;
  const long = what.includes("\n") || what.length > 160;
  return (
    <div role="listitem" className="grid grid-cols-[3.25rem_1fr] items-start gap-3 py-2">
      <time dateTime={event.time} className="pt-0.5 font-mono text-mono-sm text-muted-foreground tabular-nums">
        {time(event.time)}
      </time>
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2 text-body-md font-medium">
          <Icon aria-hidden className="size-3.5 text-muted-foreground" />
          {event.kind === "question" ? (
            <span>{t.eventQuestion}</span>
          ) : (
            <>
              <span>{c!.codeName}</span>
              <span className="font-normal text-muted-foreground">{event.kind === "call" ? t.eventCall : t.eventReport}</span>
            </>
          )}
          {c && event.kind !== "question" && <DeptTag code={dept(c)} />}
        </div>
        {/* div, not p: AccordionContent spaces its paragraphs. */}
        {what && <div className={`text-body-sm break-words whitespace-pre-wrap text-muted-foreground ${open ? "" : "line-clamp-1"}`}>{what}</div>}
        {long && (
          <Button variant="link" size="sm" className="h-auto self-start p-0" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? t.showLess : t.showAll}
          </Button>
        )}
      </div>
    </div>
  );
}

function SessionDetail({ id }: { id: string }) {
  const [session, setSession] = useState<PastSession | null | undefined>(undefined);
  useEffect(() => {
    void getJson<PastSession>(`/api/history/session?id=${encodeURIComponent(id)}`).then(setSession);
  }, [id]);
  if (session === undefined) return <LoadingRows rows={3} />;
  if (session === null) return <Empty>{t.sessionUnreadable}</Empty>;
  const list = events(session);
  return list.length === 0 ? (
    <Empty>{t.noEvents}</Empty>
  ) : (
    <div role="list" className="flex flex-col divide-y">
      {list.map((e) => (
        <PastRow key={e.key} event={e} />
      ))}
    </div>
  );
}

/** The list of earlier sessions, the most recent first; a session's events load when it opens. */
export function PastSessions({ history }: { history: HistoryState }) {
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [open, setOpen] = useState<string[]>([]);
  useEffect(() => {
    void getJson<SessionSummary[]>("/api/history").then((list) => setSessions(list ?? []));
  }, []);
  return (
    <div className="flex flex-col gap-3">
      <HistoryNote history={history} />
      {sessions === null ? (
        <LoadingRows rows={3} />
      ) : sessions.length === 0 ? (
        <Empty>{history.on ? t.noPastSessions : t.historyOffEmpty}</Empty>
      ) : (
        <Accordion value={open} onValueChange={(v) => setOpen(v as string[])} multiple>
          {sessions.map((s) => (
            <AccordionItem key={s.id} value={s.id}>
              <AccordionTrigger>
                <span className="flex flex-wrap items-baseline gap-x-3">
                  <span className="font-medium">
                    {date(s.startedAt)} · {time(s.startedAt)}–{time(s.endedAt)}
                  </span>
                  <span className="text-body-sm text-muted-foreground">{t.sessionCounts(s.calls, s.questions)}</span>
                </span>
              </AccordionTrigger>
              <AccordionContent>{open.includes(s.id) && <SessionDetail id={s.id} />}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  );
}
