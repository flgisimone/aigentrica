// «To approve» in the Design Studio (F169-03, f169-design.md §3): the design requests of the agents, answered beside the
// canvas. In the right column a list, oldest first, one open at a time; below 1024 px a bar under the canvas that opens the
// form from the bottom. The open request is in the address (?ask=), so a link can lead to it.
import { LayoutTemplateIcon } from "lucide-react";
import { useEffect } from "react";
import type { DesignView } from "../../../../mcp/src/design.ts";
import { CopyButton, Empty } from "@/components/common";
import { useDesignRequests } from "@/components/design-request";
import { ClosedQuestions, QuestionForm } from "@/components/forms";
import { usePanelContext } from "@/components/panel-context";
import { S } from "@/components/studio/common";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { requestTitle } from "@/lib/design-requests";
import { t, time } from "@/lib/i18n";
import { asker, type PanelQuestion } from "@/lib/model";
import { expiredReviews, openRequest, reviewOf, type Review, type Selection } from "@/lib/studio";

export const APPROVE_TAB = "studio-approve";
const ANSWER = "studio-answer";
const rowId = (id: string) => `request-${id}`;

// The request the focus goes to once the address names it: choosing one of another design project mounts the studio again.
let focusOn = "";
const focusNext = (id: string) => {
  focusOn = id;
};
function useFocusOn(ask: string | undefined, elementId: string) {
  useEffect(() => {
    if (!focusOn || focusOn !== ask) return;
    const target = document.getElementById(elementId);
    if (!target) return;
    focusNext("");
    target.focus();
  }, [ask, elementId]);
}

export type StudioRequests = ReturnType<typeof useStudioRequests>;

/** The open requests of the project, the one in the form and what choosing or answering does; `go` changes the address. */
export function useStudioRequests(designs: readonly DesignView[], ask: string | undefined, go: (changes: Record<string, string>) => void) {
  const { decided } = usePanelContext();
  const list = useDesignRequests();
  /** Its screen comes on the canvas, not the app. `answering`: below 1024 px, with its form open from the bottom. In the address too, so it stays open on another design project. */
  const choose = (question: PanelQuestion, answering = false) => {
    const review = reviewOf(designs, question);
    focusNext(question.id);
    go({ tab: "approve", ask: question.id, answer: answering ? question.id : "", ...(review && { design: review.design, screen: review.screen, rev: String(review.n), device: review.device, compare: "", canvas: "", zoom: "" }) });
  };
  return {
    designs,
    list,
    open: openRequest(list, ask),
    ask,
    choose,
    close: () => go({ ask: "none" }),
    dismiss: () => go({ answer: "" }),
    /** The next one opens; after the last the focus goes to the tab, if it is there (A3). */
    sent: (question: PanelQuestion) => {
      const i = list.findIndex((q) => q.id === question.id);
      const next = list[i + 1] ?? (i > 0 ? list[0] : undefined);
      if (next) {
        // Before the form goes: with the focus on nothing the sheet would take it for itself.
        document.getElementById(rowId(next.id))?.focus();
        choose(next);
      } else {
        go({ answer: "" });
        document.getElementById(APPROVE_TAB)?.focus();
      }
    },
    expired: expiredReviews(designs, list, decided),
  };
}

/** The review asked for, when the canvas shows something else (F169-UX-03). */
const elsewhere = (review: Review | null, { view, version, rev }: Selection) => review !== null && (view?.id !== review.design || version?.id !== review.screen || rev !== review.n);

/** The form of a request, with the note that another screen is in view: it does not stop the answer. */
function RequestForm({ requests, question, selection, answering = false }: { requests: StudioRequests; question: PanelQuestion; selection: Selection; answering?: boolean }) {
  const review = reviewOf(requests.designs, question);
  const { screen, rev } = selection;
  return (
    <div className="flex flex-col gap-3">
      {review && elsewhere(review, selection) && (
        <Alert>
          <AlertDescription className="flex flex-col items-start gap-2">
            {screen && rev !== undefined ? S.looking(rev, screen.name) : S.lookingElsewhere}
            <Button variant="outline" size="sm" className="h-auto min-h-7 max-w-full whitespace-normal text-left" onClick={() => requests.choose(question, answering)}>
              {S.showRequested(review.n, review.name)}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {/* A review's question is its title above: heard, not read twice. */}
      <QuestionForm question={question} titled={question.design?.action === "review"} sent={() => requests.sent(question)} />
    </div>
  );
}

function useAskedBy(question: PanelQuestion | undefined) {
  const { panel } = usePanelContext();
  return question ? asker(question, panel?.current?.sessions ?? []) || t.ws.anAgent : "";
}

function RequestRow({ requests, question, selection }: { requests: StudioRequests; question: PanelQuestion; selection: Selection }) {
  const agent = useAskedBy(question);
  return (
    <AccordionItem value={question.id} render={<li />} className="data-open:bg-studio/5">
      <AccordionTrigger id={rowId(question.id)} className="gap-2 rounded-none px-3">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="[overflow-wrap:anywhere]">{requestTitle(requests.designs, question)}</span>
          <span className="text-body-sm font-normal text-muted-foreground">
            {agent} · {t.ws.asksAt(time(question.askedAt))}
          </span>
        </span>
      </AccordionTrigger>
      <AccordionContent className="px-3">
        <RequestForm requests={requests} question={question} selection={selection} />
      </AccordionContent>
    </AccordionItem>
  );
}

/** The tab of the right column. */
export function Requests({ requests, selection }: { requests: StudioRequests; selection: Selection }) {
  const { list, open, expired } = requests;
  useFocusOn(requests.ask, rowId(requests.ask ?? ""));
  return (
    <div className="flex flex-col pt-3">
      <div className="px-3 empty:hidden">
        <ClosedQuestions withdrawnDesign />
      </div>
      {list.length === 0 ? (
        <div className="px-3 pb-3">
          <Empty>{S.noRequests}</Empty>
        </div>
      ) : (
        <Accordion
          render={<ol />}
          className="border-y"
          value={open ? [open.id] : []}
          onValueChange={([id]) => {
            const chosen = list.find((q) => q.id === id);
            if (chosen) requests.choose(chosen);
            else requests.close();
          }}
        >
          {list.map((q) => (
            <RequestRow key={q.id} requests={requests} question={q} selection={selection} />
          ))}
        </Accordion>
      )}
      {expired.length > 0 && (
        <section aria-labelledby="studio-expired" className="flex flex-col gap-3 p-3">
          <h2 id="studio-expired" className="eyebrow">
            {S.expired(expired.length)}
          </h2>
          <p className="text-body-sm text-muted-foreground">{S.expiredText}</p>
          <ul className="flex flex-col gap-3">
            {expired.map((r) => (
              <li key={`${r.design}/${r.screen}`} className="flex flex-col items-start gap-2">
                <span className="font-medium">{S.requests.review(r.n, r.name)}</span>
                <q className="text-body-sm italic">{S.askAgain(r.name, r.design)}</q>
                <CopyButton text={S.askAgain(r.name, r.design)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** A polite status: the choice of a request brought its screen on the canvas (A4). */
export function RequestStatus({ requests, selection }: { requests: StudioRequests; selection: Selection }) {
  const review = requests.open ? reviewOf(requests.designs, requests.open) : null;
  return (
    <p role="status" className="sr-only">
      {review && !elsewhere(review, selection) ? S.onCanvas(review.n, review.name) : ""}
    </p>
  );
}

/**
 * Below 1024 px: the request under the canvas and «Answer», which opens its form from the bottom with the screen in view
 * above. After an answer the sheet closes on the next request, whose screen is then on the canvas.
 */
export function RequestDock({ requests, selection, answer }: { requests: StudioRequests; selection: Selection; answer: string | undefined }) {
  const question = requests.open ?? requests.list[0];
  const agent = useAskedBy(question);
  // One withdrawn meanwhile closes the sheet: its place does not go to another.
  const open = question !== undefined && answer === question.id;
  useFocusOn(requests.ask, open ? "" : ANSWER);
  const place = question ? S.toApprove(requests.list.indexOf(question) + 1, requests.list.length) : "";
  return (
    <>
      {question && (
        // The room of the sheet stays free under the canvas, so the screen fits above it.
        <div className={open ? "h-[55dvh] shrink-0" : "shrink-0"}>
          <div className="flex items-center gap-3 border-t bg-sidebar px-3 py-2">
            <LayoutTemplateIcon aria-hidden className="size-4 shrink-0 text-studio" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-body-sm font-medium">{requestTitle(requests.designs, question)}</span>
              <span className="text-body-sm text-muted-foreground">{place}</span>
            </div>
            <Button
              id={ANSWER}
              // The answer is given with the screen in view.
              onClick={() => requests.choose(question, true)}
            >
              {S.answer}
            </Button>
          </div>
        </div>
      )}
      <Sheet open={open} onOpenChange={(next) => !next && requests.dismiss()}>
        <SheetContent side="bottom" className="max-h-[55dvh] gap-0 p-0" overlayClassName="bg-transparent supports-backdrop-filter:backdrop-blur-none" finalFocus={() => document.getElementById(ANSWER) ?? document.getElementById("studio-title")}>
          {question && (
            <>
              <SheetHeader className="border-b pr-12">
                <SheetTitle>{requestTitle(requests.designs, question)}</SheetTitle>
                <SheetDescription>
                  {agent} · {place}
                </SheetDescription>
              </SheetHeader>
              <div className="min-h-0 overflow-y-auto p-4">
                <RequestForm requests={requests} question={question} selection={selection} answering />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
