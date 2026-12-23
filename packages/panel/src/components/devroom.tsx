// F153-09: the parts of the Dev Room around the terminals (f153-design.md §2, §3): the «Design Studio» button, the studio
// in a panel that covers the window, and the strip with the agents' questions and the revisions waiting. The strip answers
// the panel, never the terminal: nothing here writes in a terminal (requirements of plan/153).
import { CloudIcon, GripVerticalIcon, LayoutTemplateIcon, MessageCircleQuestionIcon } from "lucide-react";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { usePanelContext } from "@/components/panel-context";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { t } from "@/lib/i18n";
import { optionLabel, type PanelQuestion } from "@/lib/model";
import { navigate, studioHref, withoutStudio } from "@/lib/route";
import { pendingReviews } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { useDesigns, Prototypes } from "@/views/prototypes";

/** The header's button: secondary, with the cloud of F118-07 because the studio can use Stitch (1.4.1: said in words too). */
export function StudioButton() {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="outline" onClick={() => navigate(studioHref())} />}>
        <LayoutTemplateIcon aria-hidden data-icon="inline-start" />
        {t.devroom.studio}
        <span className="sr-only">, {t.studio.external}</span>
        <CloudIcon aria-hidden className="size-3! text-studio" />
      </TooltipTrigger>
      <TooltipContent>{t.studio.external}</TooltipContent>
    </Tooltip>
  );
}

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
 * One question: a single choice of ask_user answers at once with an option; several choices, a note or a question of the
 * design tool (a review, the notice, the authorisation: approving needs the screen in view) go to the attention Sheet.
 */
function QuestionRow({ question, index, count }: { question: PanelQuestion; index: number; count: number }) {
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
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-warn/30 bg-warn/5 px-3 py-2">
      <MessageCircleQuestionIcon aria-hidden className="size-4 shrink-0 text-warn" />
      <div className="flex min-w-0 flex-1 basis-64 flex-col">
        <span className="eyebrow text-warn">
          {t.devroom.asks(question.header, names.get(question.project) ?? t.ws.notRegistered)}
          {count > 1 && <span className="ml-2 font-mono tabular-nums">{t.devroom.of(index + 1, count)}</span>}
        </span>
        <span className="line-clamp-2 text-body-sm">{question.question}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {!question.multiple &&
          question.kind !== "design" &&
          question.options.map((o) => {
            const { text } = optionLabel(o.label);
            return (
              <Button key={o.label} size="sm" variant="outline" disabled={busy || ctx.offline} aria-label={t.devroom.answer(text)} onClick={() => void answer(o.label)}>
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
 * The strip above the tabs (§2, F153-A11Y-07), only when there is something: the first open question of every project,
 * then the revisions waiting with «Open in the studio». Approving stays in the studio, where the screen is seen. The focus
 * does not move by itself; a polite live region says only what arrived.
 * `ponytail:` every revision is a row, also from 768 to 1023 px (§7 asks for one row and «N more»); shorten it if a project
 * shows more than a few at once.
 */
export function DevRoomStrip({ className }: { className?: string }) {
  const { panel } = usePanelContext();
  const questions = panel?.questions ?? [];
  const reviews = pendingReviews(useDesigns().data ?? []);
  const first = questions[0];
  const announce = first ? t.devroom.announceQuestion(first.question) : reviews[0] ? t.devroom.announceReview(t.devroom.review(reviews[0].n, reviews[0].name)) : "";
  return (
    <>
      <p role="status" className="sr-only">
        {announce}
      </p>
      {(first || reviews.length > 0) && (
        <section aria-label={t.devroom.strip} className={cn("max-h-48 shrink-0 overflow-y-auto", className)}>
          {first && <QuestionRow key={first.id} question={first} index={0} count={questions.length} />}
          {reviews.map((r) => (
            <div key={`${r.design}/${r.screen}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-warn/30 bg-warn/5 px-3 py-1.5">
              <LayoutTemplateIcon aria-hidden className="size-4 shrink-0 text-warn" />
              <span className="min-w-0 flex-1 text-body-sm">{t.devroom.review(r.n, r.name)}</span>
              <Button size="sm" variant="outline" onClick={() => navigate(studioHref({ design: r.design, screen: r.screen, rev: String(r.n) }))}>
                {t.devroom.openInStudio}
              </Button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
