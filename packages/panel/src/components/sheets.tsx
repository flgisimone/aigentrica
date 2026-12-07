// The attention Sheet (F66-05), reachable from every view with the button and its count. It stays open across updates:
// its content reads the shared state, the open flag lives in the page context. The agent detail is the inspector (F76-03).
import { BellIcon } from "lucide-react";
import { brandify, CopyButton } from "@/components/common";
import { AgentName, ClosedQuestions, QuestionForm, RateForm } from "@/components/forms";
import { usePanelContext } from "@/components/panel-context";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { t } from "@/lib/i18n";
import { alerts, attention, toRate, type Alert, type Call } from "@/lib/model";
import { href } from "@/lib/route";

/** The button that opens the attention Sheet, with the count (F66-IA-02, F66-IA-08). Compact, it is a 32 px icon at
 * zero and grows with the count, «99+» beyond 99 (F86-05, UI-08); the aria-label always says the real count. */
export function AttentionButton({ compact = false }: { compact?: boolean }) {
  const { state, setAttentionOpen } = usePanelContext();
  const n = state ? attention(state).total : 0;
  return (
    <Button
      variant={n > 0 ? "default" : "outline"}
      size={compact && n === 0 ? "icon" : "default"}
      className={cn(compact && n > 0 && "gap-1 px-2")}
      onClick={() => setAttentionOpen(true)}
      aria-label={t.attentionButton(n)}
    >
      <BellIcon aria-hidden />
      <span aria-hidden className={cn(compact && "font-mono text-xs tabular-nums")}>
        {compact ? (n > 0 ? (n > 99 ? "99+" : n) : null) : t.attentionButton(n)}
      </span>
    </Button>
  );
}

export function alertTitle(a: Alert): string {
  if (a.kind === "error") return t.alert.error(a.items!.length);
  if (a.kind === "contradiction") return t.alert.contradiction(a.items!.length);
  return t.alert[a.kind];
}

export function alertText(a: Alert): string | undefined {
  if (a.kind === "agent") return t.alert.agentText;
  if (a.kind === "error") return t.alert.errorText;
  if (a.kind === "contradiction") return t.alert.contradictionText;
  return a.text;
}

/** One notice: title, what to do and, for errors and contradictions, the file:line places to copy. */
export function AlertItem({ alert }: { alert: Alert }) {
  return (
    <Item role="listitem" variant="outline" className="items-start">
      <ItemContent>
        <ItemTitle>{brandify(alertTitle(alert))}</ItemTitle>
        {alertText(alert) && <ItemDescription className="line-clamp-none">{brandify(alertText(alert))}</ItemDescription>}
        {alert.items && (
          <Accordion>
            <AccordionItem value="where">
              <AccordionTrigger>{t.alert.where(alert.items.length)}</AccordionTrigger>
              <AccordionContent>
                <ul className="flex flex-col gap-1 font-mono text-xs break-all">
                  {alert.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <div className="mt-2">
                  <CopyButton text={alert.items.join("\n")} label={t.alert.copyPlaces} />
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        )}
      </ItemContent>
    </Item>
  );
}

/** The questions, in order of arrival, with the closed ones; used in the Sheet and in the Overview. */
export function QuestionList() {
  const { state } = usePanelContext();
  return (
    <div className="flex flex-col gap-4">
      <ClosedQuestions />
      {state?.questions.map((q) => (
        <div key={q.id} className="rounded-xl border border-warn/40 bg-warn/5 p-4">
          <QuestionForm question={q} />
        </div>
      ))}
    </div>
  );
}

export function AttentionSheet() {
  const ctx = usePanelContext();
  const { state } = ctx;
  const rate = state ? toRate(state) : [];
  const notices = state ? alerts(state) : [];
  const nothing = state && state.questions.length === 0 && rate.length === 0 && notices.length === 0 && ctx.closed.length === 0;
  return (
    <Sheet open={ctx.attentionOpen} onOpenChange={ctx.setAttentionOpen}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b">
          <SheetTitle>{t.attention}</SheetTitle>
          <SheetDescription>{state ? t.attentionButton(attention(state).total) : t.loading}</SheetDescription>
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-6 p-4">
            {nothing && <p className="text-sm text-muted-foreground">{t.attentionEmpty}</p>}
            {state && (state.questions.length > 0 || ctx.closed.length > 0) && (
              <section className="flex flex-col gap-3" aria-labelledby="att-q">
                <h3 id="att-q" className="font-medium">
                  {t.questionsHead(state.questions.length)}
                </h3>
                <QuestionList />
              </section>
            )}
            {rate.length > 0 && (
              <section className="flex flex-col gap-3" aria-labelledby="att-r">
                <h3 id="att-r" className="font-medium">
                  {t.ratingsHead(rate.length)}
                </h3>
                <RateList calls={rate} />
                {/* A plain <a> with the link style: Button with render would give it role="button" (#109). */}
                <a href={href("quality")} onClick={() => ctx.setAttentionOpen(false)} className={cn(buttonVariants({ variant: "link" }), "self-start px-0")}>
                  {t.openRatings}
                </a>
              </section>
            )}
            {notices.length > 0 && (
              <section className="flex flex-col gap-3" aria-labelledby="att-a">
                <h3 id="att-a" className="font-medium">
                  {t.alertsHead(notices.length)}
                </h3>
                <ItemGroup className="gap-2">
                  {notices.map((a) => (
                    <AlertItem key={a.kind} alert={a} />
                  ))}
                </ItemGroup>
              </section>
            )}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}

/** Agents to rate, one collapsible form each. */
export function RateList({ calls }: { calls: Call[] }) {
  return (
    <Accordion className="rounded-lg border px-3">
      {calls.map((c) => (
        <AccordionItem key={c.id} value={c.id}>
          <AccordionTrigger>
            <AgentName agent={c} />
          </AccordionTrigger>
          <AccordionContent>
            <RateForm agent={c} />
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
