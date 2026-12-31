// F177-10: the conversation with Claude Code above the terminals (RQ10, RQ11), read only. The panel's process reads it from
// Claude Code's files (packages/mcp/src/conversation.ts); here the texts stay in memory alone, and go when the switch goes
// off or the view changes (PRIV-177-05). Design and texts: aigentrica-state docs/f177-design.md §3, §5, §6.
import { CheckIcon, ChevronRightIcon, ChevronsUpDownIcon, EyeOffIcon, KeyRoundIcon, LaptopIcon, MessagesSquareIcon, PanelLeftOpenIcon, PuzzleIcon, SquareTerminalIcon, XIcon, type LucideIcon } from "lucide-react";
import { memo, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { DevSession, Messages } from "../../../mcp/src/conversation.ts";
import type { ConversationView } from "../../../mcp/src/devroom-api.ts";
import { Failed, LoadingRows } from "@/components/common";
import { FileLinks, ShowFiles } from "@/components/files-context";
import { Markdown, Masked } from "@/components/markdown";
import { MessageBox, type GoTo } from "@/components/message-box";
import { Reveal } from "@/components/reveal";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { usePolling } from "@/hooks/use-polling";
import { post } from "@/lib/api";
import { pathIn } from "@/lib/files";
import { itemsOf, sessionToShow, toolName, verbOf, withEarlier, withNext, type Choice, type Item, type Log } from "@/lib/devroom";
import { t, when } from "@/lib/i18n";
import { devGet } from "@/lib/terminal";
import { cn } from "@/lib/utils";

const ROWS_MS = 1_000;
const SESSIONS_MS = 2_000;

const TITLE = "devroom-conversation";
export const SHOW_FILES = "devroom-files-show";
/** After an answer in the area, whose buttons go away with it (2.4.3). */
export const focusConversation = () => document.getElementById(TITLE)?.focus();

/** The area's bar, the same in every state, so its title can take the focus. */
export function ConversationBar({ children }: { children?: ReactNode }) {
  const show = useContext(ShowFiles);
  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b px-3">
      {show && (
        <Button id={SHOW_FILES} variant="ghost" size="icon-sm" className="-ml-1.5 shrink-0" aria-label={t.devroom.files.show} title={t.devroom.files.show} onClick={show}>
          <PanelLeftOpenIcon aria-hidden />
        </Button>
      )}
      <h2 id={TITLE} tabIndex={-1} className={children ? "sr-only" : "text-title-md font-medium"}>
        {t.devroom.conversation}
      </h2>
      {children}
    </div>
  );
}

/** What the area says when it has no conversation to show. */
export function Notice({ icon: Icon, title, className, children }: { icon: LucideIcon; title: string; className?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-6">
      <div className={cn("m-auto flex max-w-md flex-col gap-3 text-body-md", className)}>
        <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <h3 className="text-headline-sm font-semibold">{title}</h3>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The rows.

/** A long text cut at twelve lines; «Show all» only when they cut it, so it is measured again when the area changes width. */
function Clamped({ text }: { text: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || open) return;
    const observer = new ResizeObserver(() => setCut(el.scrollHeight > el.clientHeight + 1));
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, text]);
  return (
    <>
      <div ref={box} className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", !open && "line-clamp-12")}>
        <Masked text={text} />
      </div>
      {(cut || open) && (
        <Button variant="link" size="sm" className="h-auto min-h-6 self-start p-0" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t.showLess : t.showAll}
        </Button>
      )}
    </>
  );
}

interface Place {
  project: string;
  session: string;
}

/** The output of one tool, asked for only when its row is opened (PRIV-177-02). */
function ToolOutput({ project, session, at, id }: Place & { at: number; id: string }) {
  const c = t.devroom.conv;
  const [got, setGot] = useState<{ json: { text: string; cut: boolean } | null } | null>(null);
  useEffect(() => {
    let live = true;
    void devGet<{ text: string; cut: boolean }>("output", { project, session, at, id }).then((reply) => live && setGot(reply));
    return () => {
      live = false;
    };
  }, [project, session, at, id]);
  if (!got)
    return (
      <p role="status" className="flex items-center gap-2 text-muted-foreground">
        <Spinner aria-hidden />
        {t.loading}
      </p>
    );
  if (!got.json) return <p className="text-muted-foreground">{c.outputGone}</p>;
  if (got.json.text.trim() === "") return <p className="text-muted-foreground">{c.noOutput}</p>;
  return (
    <>
      {/* Reachable and scrollable from the keyboard. */}
      <pre tabIndex={0} role="region" aria-label={c.output} className="max-h-80 overflow-y-auto rounded-md bg-muted p-2 font-mono text-mono-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
        <Masked text={got.json.text} />
      </pre>
      {got.json.cut && <p className="text-muted-foreground">{c.cut}</p>}
    </>
  );
}

/** Lines added or removed: a sign to see, words to hear (1.4.1). */
const Lines = ({ sign, n, text, className }: { sign: string; n: number; text: string; className: string }) =>
  n > 0 && (
    <span className={cn("shrink-0 font-mono tabular-nums", className)}>
      <span aria-hidden>
        {sign}
        {n}
      </span>
      <span className="sr-only">, {text}</span>
    </span>
  );

function ToolRow({ row, outcome, project, session }: Omit<Extract<Item, { kind: "tool" }>, "key" | "kind"> & Place) {
  const c = t.devroom.conv;
  const [open, setOpen] = useState(false);
  const id = useId();
  const verb = verbOf(row.name, outcome);
  const result = outcome?.kind === "result" ? outcome : null;
  const what = row.what || row.description;
  const files = useContext(FileLinks);
  const file = files && verb && verb !== "ran" ? pathIn(row.what, files.has) : null;
  return (
    <div className="rounded-md border text-body-sm">
      <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)} className="flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-muted/50 focus-visible:-outline-offset-2">
        <ChevronRightIcon aria-hidden className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
        <span className={cn("text-muted-foreground", what ? "max-w-1/2 shrink-0 truncate" : "min-w-0 flex-1 truncate")}>{verb ? c.verb[verb] : toolName(row.name)}</span>
        {what && (
          <span className={cn("min-w-0 flex-1 truncate", row.what && "font-mono")}>
            {/* NVDA joins the two texts without it (F177-R4). */}
            <span className="sr-only">, </span>
            <Masked text={what} />
          </span>
        )}
        {result && (
          <>
            <Lines sign="+" n={result.added} text={c.added(result.added)} className="text-ok" />
            <Lines sign="−" n={result.removed} text={c.removed(result.removed)} className="text-destructive" />
            {result.ok ? <CheckIcon aria-hidden className="size-3.5 shrink-0 text-ok" /> : <XIcon aria-hidden className="size-3.5 shrink-0 text-destructive" />}
            <span className="sr-only">, {result.ok ? c.done : c.failed}</span>
          </>
        )}
      </button>
      {open && (
        <Reveal>
          <div id={id} className="flex flex-col gap-2 border-t p-2">
            {row.what && row.description && (
              <p className="[overflow-wrap:anywhere]">
                <Masked text={row.description} />
              </p>
            )}
            {file ? (
              <button type="button" onClick={() => files!.open(file)} className="min-h-6 self-start rounded text-left font-mono text-mono-sm text-brand underline underline-offset-2 [overflow-wrap:anywhere] hover:bg-muted">
                <Masked text={what} />
              </button>
            ) : (
              what && (
                <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", row.what && "font-mono text-mono-sm")}>
                  <Masked text={what} />
                </p>
              )
            )}
            {!outcome ? <p className="text-muted-foreground">{c.running}</p> : outcome.kind === "skipped" ? <p className="text-muted-foreground">{c.tooLarge}</p> : <ToolOutput project={project} session={session} at={outcome.at} id={row.id} />}
          </div>
        </Reveal>
      )}
    </div>
  );
}

function PlainRow({ row }: { row: Extract<Item, { kind: "row" }>["row"] }) {
  const c = t.devroom.conv;
  if (row.kind === "user")
    return (
      <div className="ml-auto flex w-fit max-w-[88%] flex-col gap-1 rounded-lg bg-secondary px-3 py-2 text-body-md text-secondary-foreground">
        <span className="sr-only">{t.you}:</span>
        {row.text && <Clamped text={row.text} />}
        {row.attachments > 0 && <span className="text-body-sm opacity-80">{c.attachments(row.attachments)}</span>}
      </div>
    );
  if (row.kind === "claude")
    return (
      <>
        <span className="sr-only">{c.claude}:</span>
        <Markdown text={row.text} heading="h3" address className="[overflow-wrap:anywhere]" />
      </>
    );
  return <p className="border-y py-1.5 text-center text-body-sm text-muted-foreground">{row.kind === "compacted" ? c.compacted : c.skipped}</p>;
}

/** Drawn again only when its row or its outcome changes: a long conversation grows every second. */
const Row = memo(function Row({ item, project, session }: { item: Item } & Place) {
  return item.kind === "tool" ? <ToolRow row={item.row} outcome={item.outcome} project={project} session={session} /> : <PlainRow row={item.row} />;
}, (a, b) => a.item.row === b.item.row && a.session === b.session && (a.item.kind === "tool" ? a.item.outcome : null) === (b.item.kind === "tool" ? b.item.outcome : null));

/** This close to the end, in px, the reader is at the end and stays there as rows arrive. */
const NEAR = 24;

/** The messages of one session; mounted again for another. `refused`: the switch, the pairing or the file is gone; `keepPlaceRef`: gets what puts the reader back. */
function SessionLog({ project, session, refused, keepPlaceRef }: Place & { refused: () => void; keepPlaceRef: RefObject<() => void> }) {
  const c = t.devroom.conv;
  const [log, setLog] = useState<Log | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const latest = useRef<Log | null>(null);
  const keep = useCallback((next: Log) => {
    latest.current = next;
    setLog(next);
  }, []);

  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  /** How far the reader is from the end: kept when the area changes size and when earlier rows arrive. */
  const away = useRef(0);
  /** The area's height at that measure. */
  const tall = useRef(0);
  const firstRow = useRef<number | null>(null);
  const measure = () => {
    const el = box.current;
    // Hidden behind another tab it has no size.
    if (!el || el.clientHeight === 0) return;
    away.current = el.scrollHeight - el.scrollTop - el.clientHeight;
    tall.current = el.clientHeight;
  };
  // The terminals take their new size a frame after the window: the scroll of the first change arrives with the height of the
  // second, and its distance is not the reader's. The observer comes next and puts the reader back.
  const scrolled = () => {
    if (box.current?.clientHeight === tall.current) measure();
  };
  const hold = () => {
    const el = box.current;
    if (el && el.clientHeight > 0) el.scrollTop = el.scrollHeight - el.clientHeight - (away.current < NEAR ? 0 : away.current);
  };
  useEffect(() => {
    keepPlaceRef.current = hold;
  });
  useLayoutEffect(() => {
    if (!log) return;
    const earlier = firstRow.current !== null && log.start < firstRow.current;
    if (away.current < NEAR || earlier) hold();
    measure();
    firstRow.current = log.start;
  }, [log]);
  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      if (entries.some((e) => e.target === box.current)) hold();
      measure();
    });
    observer.observe(box.current!);
    observer.observe(content.current!);
    return () => observer.disconnect();
  }, []);

  const read = useCallback(
    async (live: () => boolean) => {
      const have = latest.current;
      const { status, json } = await devGet<Messages>("messages", { project, session, ...(have ? { after: have.end } : {}) });
      if (!live()) return;
      if (status === 403 || status === 404) refused();
      setFailed(json === null);
      if (!json) return;
      const next = withNext(latest.current, json, away.current < NEAR);
      if (next !== latest.current) keep(next);
    },
    [project, session, refused, keep],
  );
  const again = usePolling(read, ROWS_MS);

  // A new change of a file: the list and the open one are read again at once.
  const refresh = useContext(FileLinks)?.refresh;
  const edit = log ? [...log.rows].reverse().find((r) => r.kind === "result" && (r.added > 0 || r.removed > 0 || r.created))?.at : undefined;
  useEffect(() => {
    if (edit !== undefined) refresh?.();
  }, [edit, refresh]);

  const readEarlier = async () => {
    if (!log || loading) return;
    setLoading(true);
    const { json } = await devGet<Messages>("messages", { project, session, before: log.start });
    setLoading(false);
    if (!json || !latest.current) return;
    keep(withEarlier(latest.current, json));
    // The button has gone, and the focus with it.
    if (!json.earlier) box.current?.focus();
  };

  return (
    // relative: the sr-only texts inside are absolute, and without it they would make the whole page scroll (F177-R11).
    <div ref={box} tabIndex={0} role="region" aria-labelledby={TITLE} onScroll={scrolled} className="relative min-h-0 flex-1 overflow-y-auto [overflow-anchor:none] focus-visible:-outline-offset-2">
      <div ref={content} className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
        {!log && (failed ? <Failed text={c.unreadable} onRetry={again} /> : <LoadingRows rows={4} />)}
        {log?.earlier && (
          <Button variant="outline" size="sm" className="self-center" aria-disabled={loading} onClick={() => void readEarlier()}>
            {loading && <Spinner aria-hidden />}
            {c.earlier}
          </Button>
        )}
        {log && log.rows.length === 0 && !log.earlier && (log.unknown ? <p className="font-medium">{c.unknown.title}</p> : <p className="text-muted-foreground">{c.empty}</p>)}
        {log && log.rows.length === 0 && log.unknown && <p className="text-muted-foreground">{c.unknown.text}</p>}
        {log && log.rows.length > 0 && (
          <ol aria-label={t.devroom.conversation} className="flex flex-col gap-3">
            {itemsOf(log.rows).map((item) => (
              <li key={item.key} className="flex flex-col">
                <Row item={item} project={project} session={session} />
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Which session, and the area.

/** The session chosen in this tab, by project: an id and nothing of its text. */
const CHOICE = "aigentrica.panel.devroom.";
function savedChoice(project: string): Choice | null {
  try {
    const { id, open } = JSON.parse(sessionStorage.getItem(CHOICE + project) ?? "{}") as Partial<Choice>;
    return typeof id === "string" ? { id, open: open === true } : null;
  } catch {
    return null;
  }
}
function saveChoice(project: string, choice: Choice): void {
  try {
    sessionStorage.setItem(CHOICE + project, JSON.stringify(choice));
  } catch {
    // Storage closed: until the view changes.
  }
}

function SessionPicker({ sessions, shown, onChoose }: { sessions: readonly DevSession[]; shown: DevSession | null; onChoose: (s: DevSession) => void }) {
  const c = t.devroom.conv;
  const [open, setOpen] = useState(false);
  const id = useId();
  const group = (label: string, key: string, list: readonly DevSession[], hint?: string) =>
    list.length > 0 && (
      <div className="flex flex-col gap-1">
        <h3 id={`${id}-${key}`} className="eyebrow px-2">
          {label}
        </h3>
        <ul aria-labelledby={`${id}-${key}`} aria-describedby={hint ? `${id}-hint` : undefined}>
          {list.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                aria-current={s.id === shown?.id ? "true" : undefined}
                onClick={() => {
                  setOpen(false);
                  onChoose(s);
                }}
                className="flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-secondary focus-visible:-outline-offset-2"
              >
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", s.open && "bg-ok")} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body-md">{s.title ? <Masked text={s.title} /> : c.untitled}</span>
                  {s.above && <span className="font-mono text-mono-sm text-muted-foreground [overflow-wrap:anywhere]">{s.above}</span>}
                </span>
                <span className="shrink-0 text-body-sm text-muted-foreground first-letter:uppercase">{s.open ? c.open : when(s.modified)}</span>
                <CheckIcon aria-hidden className={cn("size-3.5 shrink-0", s.id !== shown?.id && "invisible")} />
              </button>
            </li>
          ))}
        </ul>
        {hint && (
          <p id={`${id}-hint`} className="px-2 text-body-sm text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="ghost" size="sm" className="-ml-2 min-w-0 shrink" />}>
        <span className="truncate">{shown ? shown.title ? <Masked text={shown.title} /> : c.untitled : c.session}</span>
        <ChevronsUpDownIcon aria-hidden className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={c.session} className="max-h-(--available-height) w-96 max-w-[calc(100vw-1rem)] gap-3 overflow-y-auto px-1.5">
        {group(c.own, "own", sessions.filter((s) => s.above === null))}
        {group(c.above, "above", sessions.filter((s) => s.above !== null), c.aboveHint)}
      </PopoverContent>
    </Popover>
  );
}

/** The project's question, before anything is read (PRIV-177-06). */
function Ask({ name, busy, answer }: { name: string; busy: boolean; answer: (on: boolean) => void }) {
  const a = t.devroom.conv.ask;
  const points: [LucideIcon, string][] = [
    [CheckIcon, a.what],
    [EyeOffIcon, a.not],
    [KeyRoundIcon, a.keys],
    [LaptopIcon, a.local],
    [PuzzleIcon, a.extensions],
  ];
  return (
    <Notice icon={MessagesSquareIcon} title={a.title}>
      <ul className="flex flex-col gap-2">
        {points.map(([Icon, text]) => (
          <li key={text} className="flex gap-2.5">
            <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            {text}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => answer(true)}>
          {a.yes}
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => answer(false)}>
          {a.no}
        </Button>
      </div>
      <p className="text-body-sm text-muted-foreground">{a.only(name)}</p>
    </Notice>
  );
}

/** One notice when Claude finishes, never one for every row (A3). */
function FinishedAnnouncer({ session }: { session: DevSession | null }) {
  const id = session?.id ?? "";
  const working = session?.working ?? false;
  const [was, setWas] = useState({ id, working, said: false });
  if (was.id !== id || was.working !== working) setWas({ id, working, said: was.id === id && was.working && !!session?.open });
  return (
    <p role="status" className="sr-only">
      {was.said ? t.devroom.conv.finished : ""}
    </p>
  );
}

const CENTRED = "items-center text-center";

/**
 * The conversation of a paired browser. `lost`: the pairing may be gone; `openTerminal`: undefined where there can be none;
 * `goTo`: gives the focus, and the box's text, to a terminal of this page, undefined for one it does not have; `show`: brings its tab in view, the
 * focus stays.
 */
export function DevConversation({ project, name, lost, openTerminal, goTo, show }: { project: string; name: string; lost: () => void; openTerminal: (() => void) | undefined; goTo: (terminal: string) => GoTo | undefined; show: (terminal: string) => void }) {
  const c = t.devroom.conv;
  const [view, setView] = useState<ConversationView | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState(() => savedChoice(project));
  const [current, setCurrent] = useState<string | null>(null);
  const keepPlaceRef = useRef(() => {});

  const read = useCallback(
    async (live: () => boolean) => {
      const { status, json } = await devGet<ConversationView>("conversation", { project });
      if (!live()) return;
      if (status === 403 || status === 409) lost();
      setFailed(json === null);
      if (json) setView(json);
    },
    [project, lost],
  );
  const again = usePolling(read, SESSIONS_MS);

  const answer = async (on: boolean) => {
    setBusy(true);
    const reply = await post("/api/projects/settings", { conversation: on });
    setBusy(false);
    if (reply.status !== 200) return toast(t.projectSettings.notSaved(reply.text || t.noResponse));
    focusConversation();
    again();
  };

  const sessions = view?.on ? view.sessions : [];
  const session = sessionToShow(sessions, choice, current);
  // The one shown stays shown: the next choice starts from it.
  if ((session?.id ?? null) !== current) setCurrent(session?.id ?? null);

  /** Asked at the click: the list read every few seconds may be old, and a shell would have the keys. */
  const still = async (id: string, terminal: string | null) => {
    const { json } = await devGet<ConversationView>("conversation", { project });
    return !!json?.on && json.sessions.some((s) => s.id === id && !s.asking && s.terminal !== null && s.terminal === terminal);
  };

  return (
    <>
      <ConversationBar>
        {sessions.length > 0 && (
          <>
            <SessionPicker
              sessions={sessions}
              shown={session}
              onChoose={(s) => {
                const next = { id: s.id, open: s.open };
                setChoice(next);
                saveChoice(project, next);
                if (s.terminal) show(s.terminal);
              }}
            />
            {session?.open && (
              <span className="ml-auto flex shrink-0 items-center gap-1.5 text-body-sm text-muted-foreground">
                {session.working && <Spinner aria-hidden className="size-3.5" />}
                {session.working ? c.working : c.yourTurn}
              </span>
            )}
          </>
        )}
      </ConversationBar>
      <FinishedAnnouncer session={session} />
      {!view ? (
        <div className="p-4">{failed ? <Failed text={c.unreadable} onRetry={again} /> : <LoadingRows rows={4} />}</div>
      ) : view.on === null ? (
        <Ask name={name} busy={busy} answer={(on) => void answer(on)} />
      ) : !view.on ? (
        <Notice icon={EyeOffIcon} title={c.off.title} className={CENTRED}>
          <p className="text-muted-foreground">{c.off.text}</p>
          <Button variant="outline" disabled={busy} onClick={() => void answer(true)}>
            {c.off.on}
          </Button>
        </Notice>
      ) : !session ? (
        <Notice icon={MessagesSquareIcon} title={c.none.title} className={CENTRED}>
          <p className="text-muted-foreground">{c.none.text}</p>
          {sessions.length > 0 && <p className="text-muted-foreground">{c.none.others}</p>}
          {openTerminal && (
            <Button onClick={openTerminal}>
              <SquareTerminalIcon aria-hidden />
              {c.none.open}
            </Button>
          )}
        </Notice>
      ) : (
        <>
          <SessionLog key={session.id} project={project} session={session.id} refused={again} keepPlaceRef={keepPlaceRef} />
          <MessageBox key={project} project={project} session={session.id} open={session.open} asking={session.asking} goTo={session.terminal && !session.asking ? goTo(session.terminal) : undefined} still={() => still(session.id, session.terminal)} onWrite={() => keepPlaceRef.current()} />
        </>
      )}
    </>
  );
}
