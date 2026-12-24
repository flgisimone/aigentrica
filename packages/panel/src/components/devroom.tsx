// F153-09, F153-14: the parts of the Dev Room around the terminals (f153-design.md §2, §3): the studio inside the view with
// the agents' questions in its right column, the full-window studio over it, and below 1024 px the strip with the questions
// and the revisions waiting. Answers go to the panel, never to the terminal: nothing here writes in a terminal (plan/153).
import { GripVerticalIcon, LayoutTemplateIcon, MessageCircleQuestionIcon } from "lucide-react";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { usePanelContext } from "@/components/panel-context";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { t } from "@/lib/i18n";
import { optionLabel, type PanelQuestion } from "@/lib/model";
import { navigate, studioHref, withoutStudio } from "@/lib/route";
import { pendingReviews } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { useDesigns, Prototypes } from "@/views/prototypes";

/**
 * The handle on the panel's left edge (F153-A11Y-03): dragged to the right the panel follows the pointer and beyond a third
 * of its width it closes, else it goes back; a click, Enter or Space closes it.
 */
function Handle({ onClose }: { onClose: () => void }) {
  const drag = useRef<{ x: number; dx: number } | null>(null);
  const dragged = useRef(false);
  const panel = (e: ReactPointerEvent<HTMLElement>) => e.currentTarget.parentElement!;
  return (
    <button
      type="button"
      aria-label={t.devroom.closeStudio}
      className="absolute top-1/2 left-0 z-30 grid h-16 w-6 -translate-y-1/2 cursor-grab touch-none place-items-center rounded-r-md border border-l-0 bg-sidebar text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, dx: 0 };
        dragged.current = false;
        panel(e).style.transition = "none";
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        drag.current.dx = Math.max(0, e.clientX - drag.current.x);
        panel(e).style.transform = `translateX(${drag.current.dx}px)`;
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        const el = panel(e);
        el.style.transition = "";
        if (!d || d.dx < 4) return; // a click: onClick closes
        dragged.current = true;
        if (d.dx > el.offsetWidth / 3) onClose();
        else el.style.transform = "";
      }}
      onPointerCancel={(e) => {
        drag.current = null;
        panel(e).style.transition = "";
        panel(e).style.transform = "";
      }}
      onClick={() => {
        if (dragged.current) dragged.current = false;
        else onClose();
      }}
    >
      <GripVerticalIcon aria-hidden className="size-4" />
    </button>
  );
}

/**
 * The Design Studio over the Dev Room (§3), open with «studio=1» in the address: so Back closes it and a copied address
 * opens it again. Modal: the Dev Room below is inert, its terminals keep running; × in the studio's bar, Esc and the handle
 * close it. A question that arrives meanwhile goes to the counter of the studio's bar.
 */
export function StudioSheet() {
  const { route } = usePanelContext();
  const open = route.view === "devroom" && route.params.get("studio") === "1";
  const close = () => navigate(withoutStudio(route));
  // F153-A11Y-04: at the close the focus goes back where the studio was opened from («Design Studio», «Open in the
  // studio»), taken when it opens; an address opened directly goes back to the view's title.
  const [wasOpen, setWasOpen] = useState(open);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpener(document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null);
  }
  const back = () => (opener?.isConnected ? opener : document.getElementById("view-title"));
  return (
    <Sheet open={open} onOpenChange={(next) => !next && close()}>
      <SheetContent
        side="right"
        showCloseButton={false}
        initialFocus={() => document.getElementById("studio-title")}
        finalFocus={back}
        aria-labelledby="studio-title"
        className="w-full! max-w-none! gap-0 border-l-0 p-0"
      >
        {open && (
          <>
            <Prototypes key={route.params.get("design") ?? ""} onClose={close} />
            <Handle onClose={close} />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}


/**
 * F153-14: the studio inside the Dev Room, above the terminals (the F152 mockup), always there, empty without prototypes.
 * Not mounted while the studio is at full window: one studio at a time, so its shortcuts are not doubled.
 */
export function EmbeddedStudio() {
  const { route } = usePanelContext();
  if (route.params.get("studio") === "1") return null;
  return <Prototypes key={route.params.get("design") ?? ""} embedded side={<QuestionsSide />} onClose={() => navigate(studioHref(Object.fromEntries(route.params)))} />;
}

/**
 * One question: a single choice of ask_user answers at once with an option; several choices, a note or a question of the
 * design tool (a review, the notice, the authorisation: approving needs the screen in view) go to the attention Sheet.
 */
function QuestionRow({ question, index, count, stacked = false }: { question: PanelQuestion; index: number; count: number; stacked?: boolean }) {
  const ctx = usePanelContext();
  const [busy, setBusy] = useState(false);
  const names = new Map([...(ctx.panel?.projects ?? []), ...(ctx.panel?.unregistered ?? []).map((u) => ({ id: u.project, name: u.name }))].map((p) => [p.id, p.name]));
  const answer = async (label: string) => {
    setBusy(true);
    const error = await ctx.sendAnswer(question, label);
    setBusy(false);
    if (error) toast(error);
  };
  return (
    <div className={cn("flex flex-wrap gap-x-3 gap-y-2 border-b border-warn/30 bg-warn/5 px-3 py-2", stacked ? "items-start" : "items-center")}>
      <MessageCircleQuestionIcon aria-hidden className="size-4 shrink-0 text-warn" />
      <div className={cn("flex min-w-0 flex-1 flex-col", !stacked && "basis-64")}>
        <span className="eyebrow text-warn [overflow-wrap:anywhere]">
          {t.devroom.asks(question.header, names.get(question.project) ?? t.ws.notRegistered)}
          {count > 1 && <span className="ml-2 font-mono tabular-nums">{t.devroom.of(index + 1, count)}</span>}
        </span>
        {/* F155-07 (#70): a long path or URL wraps anywhere, so the column never scrolls sideways. */}
        <span className={cn("text-body-sm [overflow-wrap:anywhere]", !stacked && "line-clamp-2")}>{question.question}</span>
      </div>
      <div className={cn("flex min-w-0 flex-wrap gap-1.5", stacked && "basis-full pl-7")}>
        {!question.multiple &&
          question.kind !== "design" &&
          question.options.map((o) => {
            const { text } = optionLabel(o.label);
            return (
              <Button
                key={o.label}
                size="sm"
                variant="outline"
                className={cn(stacked && "h-auto max-w-full py-1 text-left whitespace-normal [overflow-wrap:anywhere]")}
                disabled={busy || ctx.offline}
                aria-label={t.devroom.answer(text)}
                onClick={() => void answer(o.label)}
              >
                {text}
              </Button>
            );
          })}
        <Button size="sm" variant="ghost" onClick={() => ctx.setAttentionOpen(true)}>
          {t.devroom.details}
        </Button>
      </div>
    </div>
  );
}

/**
 * F153-A11Y-07: a polite live region says only what arrived (the first question, else the first revision waiting); the
 * focus does not move by itself. One for the whole Dev Room, whether the questions are in the strip or in the side column.
 */
export function DevRoomAnnouncer() {
  const { panel } = usePanelContext();
  const reviews = pendingReviews(useDesigns().data ?? []);
  const first = panel?.questions[0];
  const announce = first ? t.devroom.announceQuestion(first.question) : reviews[0] ? t.devroom.announceReview(t.devroom.review(reviews[0].n, reviews[0].name)) : "";
  return (
    <p role="status" className="sr-only">
      {announce}
    </p>
  );
}

/**
 * F153-14: the agents' questions in the right column of the studio inside the Dev Room, where the Inspector is in the
 * full-window studio: every open question, with its options and «Details».
 */
function QuestionsSide() {
  const { panel } = usePanelContext();
  const questions = panel?.questions ?? [];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="eyebrow border-b px-3 py-2">{t.devroom.questions}</p>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {questions.length === 0 ? (
          <p className="p-3 text-body-sm text-muted-foreground">{t.devroom.noQuestions}</p>
        ) : (
          questions.map((q, i) => <QuestionRow key={q.id} question={q} index={i} count={questions.length} stacked />)
        )}
      </div>
    </div>
  );
}

/**
 * The strip above the tabs (§2) below 1024 px, where the studio is not in the view, only when there is something: the
 * first open question of every project, then the revisions waiting with «Open in the studio», which opens it at full
 * window. Approving stays in the studio, where the screen is seen. §7: one row, the first item, and «N more» opens the
 * rest, so the terminal keeps its height (also at 200% zoom).
 */
export function DevRoomStrip({ className }: { className?: string }) {
  const { panel } = usePanelContext();
  const questions = panel?.questions ?? [];
  const reviews = pendingReviews(useDesigns().data ?? []);
  const [open, setOpen] = useState(false);
  const first = questions[0];
  const count = (first ? 1 : 0) + reviews.length;
  if (count === 0) return null;
  const shown = open ? reviews : first ? [] : reviews.slice(0, 1);
  return (
    <section aria-label={t.devroom.strip} className={cn("max-h-48 shrink-0 overflow-y-auto", className)}>
      {first && <QuestionRow key={first.id} question={first} index={0} count={questions.length} />}
      {shown.map((r) => (
        <div key={`${r.design}/${r.screen}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-warn/30 bg-warn/5 px-3 py-1.5">
          <LayoutTemplateIcon aria-hidden className="size-4 shrink-0 text-warn" />
          <span className="min-w-0 flex-1 text-body-sm">{t.devroom.review(r.n, r.name)}</span>
          <Button size="sm" variant="outline" onClick={() => navigate(studioHref({ design: r.design, screen: r.screen, rev: String(r.n), compare: "" }))}>
            {t.devroom.openInStudio}
          </Button>
        </div>
      ))}
      {count > 1 && (
        <Button variant="ghost" size="sm" aria-expanded={open} className="w-full justify-start rounded-none border-b border-warn/30" onClick={() => setOpen(!open)}>
          {open ? t.devroom.less : t.devroom.more(count - 1)}
        </Button>
      )}
    </section>
  );
}
