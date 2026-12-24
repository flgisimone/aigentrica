// F153-09, F153-14, F154: the parts of the Dev Room around the terminals (f153-design.md §2, §3): the studio inside the view,
// the agents' questions in a full-height column beside it, the full-window studio over them, and below 1024 px the strip with the questions
// and the revisions waiting. Answers go to the panel, never to the terminal: nothing here writes in a terminal (plan/153).
import { GripVerticalIcon, LayoutTemplateIcon, MessageCircleQuestionIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { CONTROL } from "@/components/forms";
import { answerOf, usePanelContext } from "@/components/panel-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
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
export function EmbeddedStudio({ barSlot }: { barSlot: HTMLElement | null }) {
  const { route } = usePanelContext();
  if (route.params.get("studio") === "1") return null;
  return <Prototypes key={route.params.get("design") ?? ""} embedded barSlot={barSlot} onClose={() => navigate(studioHref(Object.fromEntries(route.params)))} />;
}

const OTHER = "\u0000other";

/**
 * One question (F154-08, the user's choice 2026-12-24): the options one under the other, as in Claude Code's list, then
 * «Other» with a field always in view, then «Details» on the left and «Send» on the right. Choosing does not send. The
 * draft is the attention Sheet's: «Other» is its note, alone (its radio clears the options) or as a note on the chosen
 * option. A question of the design tool (a review, the notice, the authorisation: approving needs the screen in view)
 * keeps only «Details». The descriptions only in the column (`stacked`): the strip keeps the terminals' height.
 */
function QuestionRow({ question, index, count, stacked = false }: { question: PanelQuestion; index: number; count: number; stacked?: boolean }) {
  const ctx = usePanelContext();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [otherPicked, setOtherPicked] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  // A11Y-154-15 (2.4.3): sending disables the fields, which drops the focus; after a failure it goes back where it was.
  const sentFrom = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (error) sentFrom.current?.focus();
    sentFrom.current = null;
  }, [error]);
  const id = useId();
  const draft = answerOf(ctx, question.id);
  const set = (patch: Partial<typeof draft>) => {
    setError(null);
    ctx.setAnswer(question.id, { ...draft, ...patch });
  };
  const names = new Map([...(ctx.panel?.projects ?? []), ...(ctx.panel?.unregistered ?? []).map((u) => ({ id: u.project, name: u.name }))].map((p) => [p.id, p.name]));
  const list = question.kind !== "design";
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft.choices.length === 0 && draft.note.trim() === "") return setError(t.devroom.pickOrOther);
    const form = event.currentTarget;
    const from = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setError(null);
    setBusy(true);
    const failed = await ctx.sendAnswer(question);
    setBusy(false);
    sentFrom.current = failed ? from : null;
    setError(failed);
    if (failed) return;
    // F154-08 (2.4.3): the question goes, so the focus moves to the next one, else to the column's title or the terminal.
    const next = form.nextElementSibling?.querySelector<HTMLElement>("input:not([type=hidden]), button");
    (next ?? (stacked ? document.getElementById(QUESTIONS_TITLE) : document.querySelector<HTMLElement>("[role=tabpanel]:not([hidden]) textarea")))?.focus();
  };
  const choice = (o: PanelQuestion["options"][number], control: ReactNode) => {
    const { text, recommended } = optionLabel(o.label);
    return (
      <label key={o.label} className="flex min-h-7 cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 hover:bg-muted/50">
        <span className="mt-0.5 flex">{control}</span>
        <span className="flex min-w-0 flex-col">
          <span className="text-body-sm [overflow-wrap:anywhere]">
            {text}
            {recommended && (
              <Badge variant="secondary" className="ml-2">
                {t.recommended}
              </Badge>
            )}
          </span>
          {stacked && o.description && <span className="text-body-sm text-muted-foreground [overflow-wrap:anywhere]">{o.description}</span>}
        </span>
      </label>
    );
  };
  const other = (
    <div className="flex items-center gap-2 px-1.5 py-1">
      {!question.multiple && <RadioGroupItem value={OTHER} aria-label={t.devroom.other} className={CONTROL} onClick={() => requestAnimationFrame(() => field.current?.focus())} />}
      <Input
        ref={field}
        aria-label={t.devroom.other}
        aria-describedby={`${id}-hint`}
        placeholder={t.devroom.other}
        value={draft.note}
        maxLength={2000}
        className="h-7 min-w-0 flex-1 text-body-sm"
        onChange={(e) => set({ note: e.target.value })}
        // UX-154-01: the arrows move the caret; at the end of the text the radio group took them and chose another option.
        onKeyDown={(e) => e.key.startsWith("Arrow") && e.stopPropagation()}
      />
      <span id={`${id}-hint`} className="sr-only">
        {t.devroom.otherHint}
      </span>
    </div>
  );
  return (
    <form onSubmit={(e) => void send(e)} className="flex flex-col gap-2 border-b border-warn/30 bg-warn/5 px-3 py-2">
      <fieldset disabled={busy || ctx.offline} aria-labelledby={`${id}-q`} aria-describedby={`${id}-asks`} className="flex min-w-0 flex-col gap-1">
        <div className="flex items-start gap-3">
          <MessageCircleQuestionIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span id={`${id}-asks`} className="eyebrow text-warn [overflow-wrap:anywhere]">
              {t.devroom.asks(question.header, names.get(question.project) ?? t.ws.notRegistered)}
              {count > 1 && <span className="ml-2 font-mono tabular-nums">{t.devroom.of(index + 1, count)}</span>}
            </span>
            {/* F155-07 (#70): a long path or URL wraps anywhere, so the column never scrolls sideways. */}
            <span id={`${id}-q`} className={cn("text-body-sm [overflow-wrap:anywhere]", !stacked && "line-clamp-2")}>
              {question.question}
            </span>
          </div>
        </div>
        {list && (
          <div className={cn("flex flex-col pl-5", !stacked && "max-h-28 overflow-y-auto")}>
            {question.multiple ? (
              <>
                {question.options.map((o) =>
                  choice(
                    o,
                    <Checkbox
                      className={CONTROL}
                      checked={draft.choices.includes(o.label)}
                      onCheckedChange={(checked) => set({ choices: checked ? [...draft.choices, o.label] : draft.choices.filter((c) => c !== o.label) })}
                    />,
                  ),
                )}
                {other}
              </>
            ) : (
              <RadioGroup
                className="gap-0"
                value={draft.choices[0] ?? (otherPicked || draft.note.trim() !== "" ? OTHER : "")}
                onValueChange={(value) => {
                  setOtherPicked(value === OTHER);
                  set({ choices: value === OTHER || !value ? [] : [String(value)] });
                }}
              >
                {question.options.map((o) => choice(o, <RadioGroupItem value={o.label} className={CONTROL} />))}
                {other}
              </RadioGroup>
            )}
          </div>
        )}
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-2 pl-5">
        <Button type="button" size="sm" variant="ghost" onClick={() => ctx.setAttentionOpen(true)}>
          {t.devroom.details}
        </Button>
        {list && (
          <Button type="submit" size="sm" disabled={busy || ctx.offline} aria-describedby={error ? `${id}-error` : undefined}>
            {busy && <Spinner aria-hidden />}
            {t.devroom.send}
          </Button>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="pl-5 text-body-sm text-destructive">
          {error}
        </p>
      )}
    </form>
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

const QUESTIONS_TITLE = "devroom-questions";

/**
 * The agents' questions in the Dev Room's right column, 1/3 of the width at full height (F154, the user's choice
 * 2026-12-24): every open question, with its list and «Details».
 */
export function QuestionsColumn() {
  const { panel } = usePanelContext();
  const questions = panel?.questions ?? [];
  return (
    <aside aria-labelledby={QUESTIONS_TITLE} className="flex min-h-0 min-w-0 flex-1 flex-col border-l bg-sidebar">
      <h2 id={QUESTIONS_TITLE} tabIndex={-1} className="eyebrow border-b px-3 py-2 outline-none">
        {t.devroom.questions}
      </h2>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {questions.length === 0 ? (
          <p className="p-3 text-body-sm text-muted-foreground">{t.devroom.noQuestions}</p>
        ) : (
          questions.map((q, i) => <QuestionRow key={q.id} question={q} index={i} count={questions.length} stacked />)
        )}
      </div>
    </aside>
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
    <section aria-label={t.devroom.strip} className={cn("max-h-60 shrink-0 overflow-y-auto", className)}>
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
