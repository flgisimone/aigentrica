// Conversation (F81-03, F81-04): the session as cowork_channels of Stitch, adapted to what really happens. Channels are
// «Session» and one per department used; the address carries the channel («#/conversation/AISA») and an earlier session
// of the local history (F82, «?session=<id>»), read-only like everything here: no composer, no mentions (F79). The
// count of new messages per channel is a memory of this browser, the last time each channel was shown.
import { ArrowDownIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { DeptTag, Empty, LoadingRows } from "@/components/common";
import { MessageList, messageId } from "@/components/conversation";
import { SearchField, useAddressSearch } from "@/components/search";
import { usePanelContext } from "@/components/panel-context";
import { alertText, alertTitle } from "@/components/sheets";
import { ViewHeader } from "@/components/shell";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button, buttonVariants } from "@/components/ui/button";
import { getJson } from "@/lib/api";
import { date, t, time } from "@/lib/i18n";
import { channelView, shownSession } from "@/lib/conversation";
import { alerts, conversation, sessionSource, unreadCount, type Alert, type Message, type PanelState, type PastSession, type SessionSummary } from "@/lib/model";
import { href, navigate } from "@/lib/route";
import { cn } from "@/lib/utils";

const SEEN_KEY = "aigentrica.panel.seen";

function readSeen(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}") as unknown;
    return raw && typeof raw === "object" ? (raw as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** The channel name: «Session» or the department acronym. */
const channelName = (channel: string) => channel || t.channelSession;

function ChannelLink({ channel, active, unread, session, q }: { channel: string; active: boolean; unread: number; session: string; q: string }) {
  return (
    <a
      href={href("conversation", channel, { session, q })}
      aria-current={active ? "page" : undefined}
      aria-label={t.channelName(channelName(channel), unread)}
      className={cn(buttonVariants({ variant: active ? "secondary" : "ghost", size: "sm" }), "w-full justify-between")}
    >
      {channel ? <DeptTag code={channel} className="text-foreground" /> : <span># {t.channelSession}</span>}
      {unread > 0 && (
        <span aria-hidden data-slot="badge" className="rounded-full bg-primary px-1.5 font-mono text-xs text-primary-foreground tabular-nums">
          {unread}
        </span>
      )}
    </a>
  );
}

function SystemMessages({ list }: { list: Alert[] }) {
  if (list.length === 0) return null;
  return (
    <ul aria-label={t.systemSender} className="flex flex-col gap-2">
      {list.map((a) => (
        <li key={a.kind} data-slot="message" data-kind="system" className="flex max-w-3xl flex-col gap-1 rounded-lg border border-dashed px-3 py-2 text-body-sm">
          <p className="flex flex-wrap items-center gap-x-3">
            <span className="eyebrow">{t.systemSender}</span>
            <span className="font-medium">{alertTitle(a)}</span>
          </p>
          {alertText(a) && <p className="text-muted-foreground">{alertText(a)}</p>}
        </li>
      ))}
    </ul>
  );
}

/** «At the bottom» is within 48 px of the end (UX-03). */
const AT_BOTTOM = 48;
const reducedMotion = () => document.documentElement.dataset.motion === "reduce" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The messages in their own scroll area, as a chat (F86-02): already at the bottom when the place changes (channel,
 * session, search text: a filter that changes is not a new message); a new message keeps the bottom only if the reader was there, otherwise «New messages (N)».
 * `target` is the id of the message to bring into view instead of the bottom, after «Show in conversation».
 */
function MessageArea({ place, count, target, labelledBy, children }: { place: string; count: number; target: string; labelledBy: string; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const seen = useRef({ place: "", count: 0 });
  const [unseen, setUnseen] = useState(0);

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const before = seen.current;
    seen.current = { place, count };
    if (before.place === place) {
      if (count <= before.count) return;
      if (atBottom.current) el.scrollTop = el.scrollHeight;
      else setUnseen((n) => n + count - before.count);
      return;
    }
    setUnseen(0);
    const m = target ? document.getElementById(target) : null;
    if (m) {
      m.scrollIntoView({ block: "center" });
      m.focus({ preventScroll: true });
      m.setAttribute("data-flash", "");
      setTimeout(() => m.removeAttribute("data-flash"), 400);
      atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight <= AT_BOTTOM;
      return;
    }
    el.scrollTop = el.scrollHeight;
    atBottom.current = true;
  }, [place, count, target]);

  const toBottom = () => {
    const el = area.current!;
    el.scrollTo({ top: el.scrollHeight, behavior: reducedMotion() ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
    setUnseen(0);
  };

  return (
    <div className="relative">
      <div
        ref={area}
        role="region"
        aria-labelledby={labelledBy}
        tabIndex={0}
        data-slot="message-area"
        className="flex h-[60dvh] flex-col gap-4 overflow-y-auto overscroll-contain rounded-lg border bg-background/60 p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:h-[max(20rem,calc(100dvh-20rem))]"
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight <= AT_BOTTOM;
          if (atBottom.current && unseen > 0) setUnseen(0);
        }}
      >
        {children}
      </div>
      {unseen > 0 && (
        <Button size="sm" data-slot="new-messages" className="absolute bottom-3 left-1/2 -translate-x-1/2 shadow-md" onClick={toBottom}>
          <ArrowDownIcon aria-hidden />
          {t.newMessages(unseen)}
        </Button>
      )}
      <p role="status" className="sr-only">
        {unseen > 0 ? t.newMessagesBelow(unseen) : ""}
      </p>
    </div>
  );
}

/** The sessions of the local history; null while loading. */
function useSessions(): SessionSummary[] | null {
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  useEffect(() => {
    void getJson<SessionSummary[]>("/api/history").then((list) => setSessions(list ?? []));
  }, []);
  return sessions;
}

/** One session of the history: undefined while loading or without an id, null when it cannot be read. */
function usePastSession(id: string): PastSession | null | undefined {
  const [past, setPast] = useState<{ id: string; data: PastSession | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    void getJson<PastSession>(`/api/history/session?id=${encodeURIComponent(id)}`).then((data) => live && setPast({ id, data }));
    return () => {
      live = false;
    };
  }, [id]);
  return id && past?.id === id ? past.data : undefined;
}

/**
 * How many messages of a channel of the current session are new. The channel shown is seen up to its latest message; the
 * others count from their own time. localStorage is read at each render, which an update of the state brings anyway.
 */
function useUnread(state: PanelState | null, session: string, channel: string, latest: string): (channel: string) => number {
  const seen = readSeen();
  useEffect(() => {
    const before = readSeen();
    if (session || !latest || (before[channel] ?? "") >= latest) return;
    localStorage.setItem(SEEN_KEY, JSON.stringify({ ...before, [channel]: latest }));
  }, [session, channel, latest]);
  return (c) => (session || !state || c === channel ? 0 : unreadCount(conversation(sessionSource(state), { dept: c }), seen[c] ?? ""));
}

const pastTitle = (s: SessionSummary) => t.pastSession(date(s.startedAt), time(s.startedAt), time(s.endedAt));

function PastSessions({ sessions, session, historyOff }: { sessions: SessionSummary[] | null; session: string; historyOff: boolean }) {
  if (sessions === null) return <LoadingRows rows={2} />;
  if (sessions.length === 0) return <p className="px-2 text-body-sm text-muted-foreground">{historyOff ? t.historyOffEmpty : t.noPastSessions}</p>;
  return (
    <ul className="flex flex-col gap-0.5">
      {sessions.map((s) => (
        <li key={s.id}>
          <a
            href={href("conversation", "", { session: s.id })}
            aria-current={s.id === session ? "page" : undefined}
            className={cn(buttonVariants({ variant: s.id === session ? "secondary" : "ghost", size: "sm" }), "h-auto w-full justify-start py-1 text-left whitespace-normal")}
          >
            {pastTitle(s)}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function Conversation() {
  const { state, panel, route } = usePanelContext();
  const session = shownSession(route.params.get("session"), panel?.current?.sessions ?? [], panel?.history.on === true);
  const sessions = useSessions();
  const past = usePastSession(session);
  const source = session ? (past ?? null) : state && sessionSource(state);
  const q = route.params.get("q") ?? "";
  const { channels, channel, messages, shown, searching, latest } = channelView(source, route.sub, q);
  const unread = useUnread(state, session, channel, latest);
  const [query, setQuery] = useAddressSearch(q, (v) => href("conversation", channel, { session, q: v }));
  // «Show in conversation» (F86-03, A11Y-04): leaves the search (a history entry, so Back returns to it) and the area
  // brings that message («?at=», its element id) into view with the focus on it.
  const at = route.params.get("at") ?? "";
  const show = (m: Message) => navigate(href("conversation", channel, { session, at: messageId(m) }));

  const summary = sessions?.find((s) => s.id === session);
  const title = !session ? t.currentSession : summary ? pastTitle(summary) : t.pastSessions;

  return (
    <>
      <ViewHeader view="conversation">
        <p className="max-w-3xl text-body-sm text-muted-foreground">{t.coworkNote}</p>
      </ViewHeader>
      <div className="grid gap-6 md:grid-cols-[13rem_1fr]">
        <nav aria-label={t.channels} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="eyebrow px-2">{t.channels}</h2>
            <ul className="flex flex-col gap-0.5">
              {channels.map((c) => (
                <li key={c || "session"}>
                  <ChannelLink channel={c} session={session} q={q} active={c === channel} unread={unread(c)} />
                </li>
              ))}
            </ul>
          </div>
          <Accordion defaultValue={session ? ["past"] : []}>
            <AccordionItem value="past" className="border-none">
              <AccordionTrigger className="px-2 py-1 text-body-sm">{t.pastSessions}</AccordionTrigger>
              <AccordionContent>
                <PastSessions sessions={sessions} session={session} historyOff={state?.history.on === false} />
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </nav>
        <section aria-labelledby="conv-title" className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="conv-title" className="text-headline-md font-semibold">
              {title} · {channelName(channel)}
            </h2>
            {session && (
              <a href={href("conversation", channel)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                {t.backToCurrent}
              </a>
            )}
          </div>
          {source === null ? (
            past === null ? <Empty>{t.sessionUnreadable}</Empty> : <LoadingRows rows={5} />
          ) : (
            <>
              <SearchField id="message-search" label={t.searchMessages} placeholder={t.searchTextOrAgent} value={query} onChange={setQuery} />
              {searching && (
                <p role="status" className="font-mono text-sm text-muted-foreground">
                  {t.messagesShownOf(shown.length, messages.length)}
                </p>
              )}
              <MessageArea place={`${session}|${channel}|${q.trim()}|${at}`} count={shown.length} target={at} labelledBy="conv-title">
                {searching && shown.length === 0 && messages.length > 0 ? (
                  <Empty>
                    <span className="flex flex-col items-center gap-3">
                      {t.noMessageMatches}
                      <Button variant="outline" size="sm" onClick={() => setQuery("")}>
                        {t.clearSearch}
                      </Button>
                    </span>
                  </Empty>
                ) : (
                  <MessageList
                    messages={shown}
                    live={!session}
                    label={t.messagesOf(channelName(channel))}
                    empty={channel ? t.noMessagesChannel : t.noMessages}
                    showDay={Boolean(session)}
                    q={q}
                    anchor
                    {...(searching ? { onShow: show } : {})}
                  />
                )}
                {!session && !channel && !searching && state && <SystemMessages list={alerts(state)} />}
              </MessageArea>
            </>
          )}
        </section>
      </div>
    </>
  );
}
