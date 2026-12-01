// The two Sheets of the page: attention (F66-05), reachable from every view, and the agent detail (F66-07). They stay
// open across updates: their content reads the shared state, the open flag lives in the page context.
import { BellIcon } from "lucide-react";
import { useRef } from "react";
import { brandify, CopyButton, StatusBadge } from "@/components/common";
import { AgentName, ClosedQuestions, QuestionForm, RateForm } from "@/components/forms";
import { usePanelContext } from "@/components/panel-context";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { t, time } from "@/lib/i18n";
import { alerts, attention, callsOf, chain, toRate, type Alert, type Call } from "@/lib/model";
import { href } from "@/lib/route";

/** The button that opens the attention Sheet, with the count (F66-IA-02, F66-IA-08). */
export function AttentionButton({ compact = false }: { compact?: boolean }) {
  const { state, setAttentionOpen } = usePanelContext();
  const n = state ? attention(state).total : 0;
  return (
    <Button variant={n > 0 ? "default" : "outline"} size={compact ? "icon" : "default"} onClick={() => setAttentionOpen(true)} aria-label={t.attentionButton(n)}>
      <BellIcon aria-hidden />
      {compact ? (n > 0 ? <span className="sr-only">{n}</span> : null) : <span aria-hidden>{t.attentionButton(n)}</span>}
      {compact && n > 0 && (
        <span aria-hidden className="font-mono text-xs">
          {n}
        </span>
      )}
    </Button>
  );
}

export function alertTitle(a: Alert): string {
  if (a.kind === "error") return t.alert.error(a.items!.length);
  if (a.kind === "contradiction") return t.alert.contradiction(a.items!.length);
  return t.alert[a.kind];
}

function alertText(a: Alert): string | undefined {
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
                <Button variant="link" className="self-start px-0" nativeButton={false} render={<a href={href("quality")} onClick={() => ctx.setAttentionOpen(false)} />}>
                  {t.openRatings}
                </Button>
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

function Text({ text }: { text: string }) {
  return <p className="text-sm whitespace-pre-wrap break-words">{text}</p>;
}

/** What a call delivered, or why there is nothing yet. */
function ReportOf({ call }: { call: Call }) {
  if (call.report) return <Text text={call.report} />;
  const reason = call.status === "coordinating" ? t.coordinatingText : call.status === "working" || call.status === "waiting" ? t.workingText : t.noReport;
  return <p className="text-sm text-muted-foreground">{reason}</p>;
}

/** Detail of an agent (F66-UX-02): the last call whole, the earlier ones, «Rate». */
export function AgentSheet() {
  const ctx = usePanelContext();
  // The title takes the focus when the Sheet opens: the first control is the rating, at the bottom (F66-15).
  const title = useRef<HTMLHeadingElement>(null);
  const calls = ctx.state ? chain(ctx.state.activity, ctx.state.questions) : [];
  const mine = ctx.agentOpen ? callsOf(calls, ctx.agentOpen) : [];
  const last = mine[0];
  return (
    <Sheet open={ctx.agentOpen !== null && last !== undefined} onOpenChange={(open) => !open && ctx.setAgentOpen(null)}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-xl" initialFocus={title}>
        {last && (
          <>
            <SheetHeader className="border-b" data-dept={last.id.split("-")[0]}>
              <SheetTitle ref={title} tabIndex={-1} className="flex flex-wrap items-center gap-2 outline-none">
                {last.codeName}
                {last.director && <Badge variant="outline">{t.director}</Badge>}
              </SheetTitle>
              <SheetDescription>
                {last.role} · {t.department(last.department)}
              </SheetDescription>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <StatusBadge status={last.status} />
                <span>
                  {t.callN(last.n)} · <time dateTime={last.time}>{time(last.time)}</time>
                </span>
              </div>
            </SheetHeader>
            <ScrollArea className="min-h-0 flex-1">
              <div className="flex flex-col gap-5 p-4">
                <section className="flex flex-col gap-1.5">
                  <h3 className="eyebrow">{t.task}</h3>
                  {last.task ? <Text text={last.task} /> : <p className="text-sm text-muted-foreground">—</p>}
                </section>
                <section className="flex flex-col gap-1.5">
                  <h3 className="eyebrow">{t.report}</h3>
                  <ReportOf call={last} />
                </section>
                {mine.length > 1 && (
                  <Accordion>
                    <AccordionItem value="earlier">
                      <AccordionTrigger>{t.earlier(mine.length - 1)}</AccordionTrigger>
                      <AccordionContent>
                        <ol className="flex flex-col gap-4">
                          {mine.slice(1).map((c) => (
                            <li key={c.time} className="flex flex-col gap-1.5 border-l pl-3">
                              <p className="text-xs text-muted-foreground">
                                {t.callN(c.n)} · <time dateTime={c.time}>{time(c.time)}</time>
                              </p>
                              {c.task && <Text text={c.task} />}
                              <ReportOf call={c} />
                            </li>
                          ))}
                        </ol>
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                )}
                {ctx.state?.rating && (
                  <>
                    <Separator />
                    <section className="flex flex-col gap-3">
                      <h3 className="font-medium">{t.rate}</h3>
                      <RateForm agent={last} />
                    </section>
                  </>
                )}
              </div>
            </ScrollArea>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

