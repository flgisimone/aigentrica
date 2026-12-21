// The attention Sheet (F66-05), reachable from every view with the button and its count. Since F140-06 it holds the
// questions of every project, grouped by project with its name above (F140-IA-01), and the notices of the chosen one. It stays open across updates:
// its content reads the shared state, the open flag lives in the page context. The agent detail is the inspector (F76-03).
import { BellIcon } from "lucide-react";
import { brandify, CopyButton } from "@/components/common";
import { ClosedQuestions, QuestionForm } from "@/components/forms";
import { usePanelContext } from "@/components/panel-context";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { t } from "@/lib/i18n";
import { alerts, type Alert, type PanelQuestion } from "@/lib/model";

/** The button that opens the attention Sheet, with the count (F66-IA-02, F66-IA-08). Compact, it is a 32 px icon at
 * zero and grows with the count, «99+» beyond 99 (F86-05, UI-08); the aria-label always says the real count. */
export function AttentionButton({ compact = false }: { compact?: boolean }) {
  const { state, panel, setAttentionOpen } = usePanelContext();
  const n = (panel?.questions.length ?? 0) + (state ? alerts(state).length : 0);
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

/** Questions in order of arrival, with the closed ones; used in the Sheet and in the Overview's session cards. */
export function QuestionList({ questions, closed = true }: { questions: readonly PanelQuestion[]; closed?: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      {closed && <ClosedQuestions />}
      {questions.map((q) => (
        <div key={q.id} className="rounded-xl border border-warn/40 bg-warn/5 p-4">
          <QuestionForm question={q} />
        </div>
      ))}
    </div>
  );
}

/** F140-IA-01: one group per project, the chosen one first, each under its name; a folder not registered by its name too. */
function ByProject({ questions }: { questions: readonly PanelQuestion[] }) {
  const { panel, project } = usePanelContext();
  const names = new Map([...(panel?.projects ?? []), ...(panel?.unregistered ?? []).map((u) => ({ id: u.project, name: u.name }))].map((p) => [p.id, p.name]));
  const ids = [...new Set(questions.map((q) => q.project))].sort((a, b) => (a === project ? -1 : b === project ? 1 : (names.get(a) ?? a).localeCompare(names.get(b) ?? b)));
  return (
    <div className="flex flex-col gap-5">
      <ClosedQuestions />
      {ids.map((id) => {
        const list = questions.filter((q) => q.project === id);
        return (
          <section key={id} aria-labelledby={`att-p-${id}`} className="flex flex-col gap-2">
            <h4 id={`att-p-${id}`} className="eyebrow">
              {t.ws.questionsOf(names.get(id) ?? t.ws.notRegistered, list.length)}
            </h4>
            <QuestionList questions={list} closed={false} />
          </section>
        );
      })}
    </div>
  );
}

export function AttentionSheet() {
  const ctx = usePanelContext();
  const { state, panel } = ctx;
  const questions = panel?.questions ?? [];
  const notices = state ? alerts(state) : [];
  const nothing = panel && questions.length === 0 && notices.length === 0 && ctx.closed.length === 0;
  return (
    <Sheet open={ctx.attentionOpen} onOpenChange={ctx.setAttentionOpen}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b">
          <SheetTitle>{t.attention}</SheetTitle>
          <SheetDescription>{panel ? t.attentionButton(questions.length + notices.length) : t.loading}</SheetDescription>
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-6 p-4">
            {nothing && <p className="text-sm text-muted-foreground">{t.attentionEmpty}</p>}
            {(questions.length > 0 || ctx.closed.length > 0) && (
              <section className="flex flex-col gap-3" aria-labelledby="att-q">
                <h3 id="att-q" className="font-medium">
                  {t.questionsHead(questions.length)}
                </h3>
                <ByProject questions={questions} />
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
