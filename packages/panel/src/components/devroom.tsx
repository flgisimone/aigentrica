// F153-09, F154: the parts of the Dev Room around the terminals (f153-design.md §2, §3): the agents' questions in a full-height
// column beside them, the full-window studio over them, and below 1024 px the strip with the questions
// and the revisions waiting. Answers go to the panel, never to the terminal: nothing here writes in a terminal (plan/153).
import { MessageCircleQuestionIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CONTROL } from "@/components/forms";
import { answerOf, usePanelContext } from "@/components/panel-context";
import { SheetHandle, useOpener } from "@/components/sheet-edge";
import { dropLinkToasts } from "@/components/toaster";
import { DesignRequestRow, useDesignRequests } from "@/components/design-request";
import { announcement, type Announced } from "@/lib/announce";
import { requestTitle } from "@/lib/design-requests";
import { focusViewTitle } from "@/lib/focus";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { t, time } from "@/lib/i18n";
import { asker, optionLabel, sessionStart, type PanelQuestion } from "@/lib/model";
import { navigate, studioOpen, withoutStudio } from "@/lib/route";
import { cn } from "@/lib/utils";
import { useDesigns } from "@/hooks/use-designs";
import { Prototypes } from "@/views/prototypes";

/**
 * The Design Studio over the Dev Room (§3), open with «studio=1» in the address: so Back closes it and a copied address
 * opens it again. Modal: the Dev Room below is inert, its terminals keep running; the arrow in the studio's bar, Esc and the
 * handle close it. A question that arrives meanwhile goes to the counter of the studio's bar.
 */
export function StudioSheet() {
  const { route } = usePanelContext();
  const open = studioOpen(route);
  const close = () => navigate(withoutStudio(route));
  const back = useOpener(open);
  // F168 (A8): another project chosen in the studio's bar takes the whole Dev Room away, and this sheet with it, before
  // it can give the focus back: it goes to the title of the new one.
  const shown = useRef(open);
  useEffect(() => {
    shown.current = open;
    if (open) dropLinkToasts();
  }, [open]);
  useEffect(
    () => () => {
      if (shown.current) setTimeout(focusViewTitle);
    },
    [],
  );
  return (
    <Sheet open={open} onOpenChange={(next) => !next && close()}>
      <SheetContent
        side="right"
        showCloseButton={false}
        initialFocus={() => document.getElementById("studio-title")}
        finalFocus={back}
        aria-labelledby="studio-title"
        // F169-UX-05: the notices clear of the bar with «Answer» below 1024 px, and of the form in the right column above it.
        className="w-full! max-w-none! gap-0 border-l-0 p-0 [--toast-bottom:6rem] lg:[--toast-bottom:1rem] lg:[--toast-left:1rem] lg:[--toast-right:auto]"
      >
        {open && (
          <>
            <Prototypes key={route.params.get("design") ?? ""} onClose={close} />
            <SheetHandle label={t.devroom.closeStudio} onClose={close} />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}


const OTHER = "\u0000other";

/** The tab of the questions in the right column (devroom-tabs.tsx). */
export const QUESTIONS_TAB = "devroom-questions";

/**
 * One question (F154-08, the user's choice 2026-12-24): the options one under the other, as in Claude Code's list, then
 * «Other» with a field always in view, then «Details» on the left and «Send» on the right. Choosing does not send. The
 * draft is the attention Sheet's: «Other» is its note, alone (its radio clears the options) or as a note on the chosen
 * option. The requests of the design tool are not here: they are answered in the studio (F169). The descriptions only in the column (`stacked`): the strip keeps the terminals' height.
 */
export function QuestionRow({ question, index, count, stacked = false }: { question: PanelQuestion; index: number; count: number; stacked?: boolean }) {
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
    // F154-08 (2.4.3): the question goes, so the focus moves to the next one, else to the column's tab or the terminal.
    const next = form.nextElementSibling?.querySelector<HTMLElement>("input:not([type=hidden]), button");
    (next ?? (stacked ? document.getElementById(QUESTIONS_TAB) : document.querySelector<HTMLElement>("[role=tabpanel]:not([hidden]) textarea")))?.focus();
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
              {t.devroom.asks(asker(question, ctx.panel?.current?.sessions ?? []), time(sessionStart(question.session)))}
              {count > 1 && <span className="ml-2 font-mono tabular-nums">{t.devroom.of(index + 1, count)}</span>}
            </span>
            {/* F155-07 (#70): a long path or URL wraps anywhere, so the column never scrolls sideways. */}
            <span id={`${id}-q`} className={cn("text-body-sm [overflow-wrap:anywhere]", !stacked && "line-clamp-2")}>
              {question.question}
            </span>
          </div>
        </div>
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
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-2 pl-5">
        <Button type="button" size="sm" variant="ghost" onClick={() => ctx.setAttentionOpen(true)}>
          {t.devroom.details}
        </Button>
        <Button type="submit" size="sm" disabled={busy || ctx.offline} aria-describedby={error ? `${id}-error` : undefined}>
          {busy && <Spinner aria-hidden />}
          {t.devroom.send}
        </Button>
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
 * F153-A11Y-07: a polite live region says the first question, else the first design request, when no notice says it (#115); the
 * focus does not move by itself. One for the whole Dev Room, whether the questions are in the strip or in the side column.
 */
export function DevRoomAnnouncer() {
  const { panel } = usePanelContext();
  const designs = useDesigns();
  const requests = useDesignRequests();
  const [said, setSaid] = useState<Announced>({ ids: [], text: "" });
  const items = [
    ...(panel?.questions ?? []).filter((q) => q.kind !== "design").map((q) => ({ id: q.id, text: t.devroom.announceQuestion(q.question) })),
    // Their titles are in the designs: before them a request would be said twice.
    ...(designs.data || designs.failed ? requests : []).map((q) => ({ id: q.id, text: t.devroom.announceRequest(requestTitle(designs.data ?? [], q)) })),
  ];
  const now = announcement(said, items);
  if (now.text !== said.text || now.ids.join() !== said.ids.join()) setSaid(now);
  return (
    <p role="status" className="sr-only">
      {now.text}
    </p>
  );
}

/**
 * The strip above the tabs (§2) below 1024 px, where the studio is not in the view, only when there is something: the
 * first open question of the project, then the revisions waiting with «Open in the studio», which opens it at full
 * window. Approving stays in the studio, where the screen is seen. §7: one row, the first item, and «N more» opens the
 * rest, so the terminal keeps its height (also at 200% zoom).
 */
export function DevRoomStrip({ className }: { className?: string }) {
  const { panel } = usePanelContext();
  const questions = (panel?.questions ?? []).filter((q) => q.kind !== "design");
  const requests = useDesignRequests();
  const [open, setOpen] = useState(false);
  const first = questions[0];
  const count = (first ? 1 : 0) + requests.length;
  if (count === 0) return null;
  const shown = open ? requests : first ? [] : requests.slice(0, 1);
  return (
    <section aria-label={t.devroom.strip} className={cn("max-h-60 shrink-0 overflow-y-auto", className)}>
      {first && <QuestionRow key={first.id} question={first} index={0} count={questions.length} />}
      {shown.map((q) => (
        <DesignRequestRow key={q.id} question={q} />
      ))}
      {count > 1 && (
        <Button variant="ghost" size="sm" aria-expanded={open} className="w-full justify-start rounded-none border-b border-warn/30" onClick={() => setOpen(!open)}>
          {open ? t.devroom.less : t.devroom.more(count - 1)}
        </Button>
      )}
    </section>
  );
}
