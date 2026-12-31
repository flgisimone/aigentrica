// The numbered list of «Add project» (F177-06): one step open at a time; which one is lib/add-steps.ts's to say.
import { CheckIcon, MinusIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Say } from "@/components/add-commands";
import { HINT } from "@/components/form-parts";
import { Button } from "@/components/ui/button";
import type { Step } from "@/lib/add-steps";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface StepView {
  key: Step;
  title: string;
  /** Under the title of a step open or still to come. */
  help: string;
  /** Under the title of a done step, in one line. */
  answer?: string;
  what: string;
  done: string;
  content: ReactNode;
  onChange?: (() => void) | undefined;
  /** Left for later: not shown as done. */
  skipped?: boolean;
}

/** Set where the user goes on or changes a step, so the focus follows; a step moved by a check is only said (A6). */
let byUser = false;
export const userGoes = (): void => void (byUser = true);

/** `readyText`: said when a check, not the user, ends the steps. */
export function AddSteps({ steps, open, ready, readyText }: { steps: StepView[]; open: Step | "ready"; ready: ReactNode; readyText: string }) {
  const root = useRef<HTMLDivElement>(null);
  const last = useRef<Element | null>(null);
  const before = useRef(open);
  const [said, setSaid] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Emptied first, so the same text is said again.
  const say = useCallback((text: string) => {
    setSaid("");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(text), 50);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const at = open === "ready" ? steps.length : steps.findIndex((step) => step.key === open);
  const title = steps[at]?.title;

  useEffect(() => {
    const gone = last.current !== null && !last.current.isConnected && document.activeElement === document.body;
    const mine = byUser;
    const moved = before.current !== open;
    if (moved) {
      before.current = open;
      byUser = false;
      if (!mine) queueMicrotask(() => say(title ? t.addSteps.moved(title) : readyText));
    }
    if ((moved && mine) || gone) {
      last.current = null;
      root.current?.querySelector<HTMLElement>("[data-step-title]")?.focus();
    }
  });

  return (
    <Say.Provider value={say}>
      <div ref={root} onFocus={(e) => (last.current = e.target)} className="flex min-w-0 flex-col gap-3">
        <p role="status" className="sr-only">
          {said}
        </p>
        <ol className="flex flex-col gap-3">
          {steps.map((step, i) => {
            const state = i < at ? "done" : i === at ? "open" : "next";
            const skipped = state === "done" && step.skipped;
            return (
              <li key={step.key} aria-current={state === "open" ? "step" : undefined} className={cn("flex gap-3 rounded-xl border p-4", state === "open" && "bg-card", state === "next" && "border-dashed")}>
                <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border font-mono text-body-sm", state === "done" && !skipped && "border-ok/50 text-ok", (state === "next" || skipped) && "text-muted-foreground")}>
                  {skipped ? <MinusIcon className="size-3.5" /> : state === "done" ? <CheckIcon className="size-3.5" /> : i + 1}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    {/* As high as the number, so the button does not move the title. */}
                    <div className="flex min-h-6 items-center gap-2">
                      <h2 data-step-title={state === "open" ? "" : undefined} tabIndex={-1} className={`min-w-0 flex-1 wrap-anywhere outline-none ${state === "open" ? "text-headline-sm" : "text-title-md"} ${state === "next" ? "font-normal text-muted-foreground" : "font-semibold"}`}>
                        {step.title}
                        {state === "done" && <span className="sr-only">, {skipped ? t.addSteps.skipped : t.steps.done}</span>}
                      </h2>
                      {state === "done" && step.onChange && (
                        <Button variant="ghost" aria-label={`${t.addSteps.change}: ${step.title}`} onClick={step.onChange} className="-my-1.5 h-9">
                          {t.addSteps.change}
                        </Button>
                      )}
                    </div>
                    {state === "done" && step.answer && <p className="text-body-sm wrap-anywhere">{step.answer}</p>}
                    {state !== "done" && <p className={HINT}>{step.help}</p>}
                  </div>
                  {state === "open" && (
                    <div className="flex flex-col gap-4 transition-opacity duration-(--duration-enter) starting:opacity-0">
                      {step.content}
                      <dl className="grid gap-x-4 gap-y-1 border-t pt-3 text-body-sm sm:grid-cols-[auto_1fr]">
                        <dt className="font-medium">{t.addSteps.what}</dt>
                        <dd className="text-muted-foreground">{step.what}</dd>
                        <dt className="font-medium">{t.addSteps.doneWhen}</dt>
                        <dd className="text-muted-foreground">{step.done}</dd>
                      </dl>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        {open === "ready" && ready}
      </div>
    </Say.Provider>
  );
}
