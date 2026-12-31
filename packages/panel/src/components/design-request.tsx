// The design requests outside the studio (F169, R49): they are answered only there, with the screen in view.
import { LayoutTemplateIcon } from "lucide-react";
import { goTo, QuestionForm, titleOf, type InPage } from "@/components/forms";
import { usePanelContext } from "@/components/panel-context";
import { buttonVariants } from "@/components/ui/button";
import { useDesigns } from "@/hooks/use-designs";
import { requestTitle } from "@/lib/design-requests";
import { requestHref } from "@/lib/route";
import { t, time } from "@/lib/i18n";
import { asker, type PanelQuestion } from "@/lib/model";
import { cn } from "@/lib/utils";

/** Answered in the studio: a design request of the project shown. A folder not registered has no studio, so its form stays. */
export const inStudio = (question: PanelQuestion, project: string): boolean => question.kind === "design" && question.project === project;

/** The project's open design requests, oldest first, everywhere the same (F169): one answered here goes at once, before its session does. */
export function useDesignRequests(): PanelQuestion[] {
  const { panel, closed, project } = usePanelContext();
  const answered = new Set(closed.filter((c) => c.kind === "answered").map((c) => c.question.id));
  return (panel?.questions ?? []).filter((q) => inStudio(q, project) && !answered.has(q.id));
}

/** One row with who asks, what and the link; `className` for its edge, in a list or as a card. */
export function DesignRequestRow({ question, className = "border-b" }: { question: PanelQuestion; className?: string }) {
  const { panel } = usePanelContext();
  const title = requestTitle(useDesigns().data ?? [], question);
  return (
    <div className={cn("@container border-studio/30 bg-studio/5 px-3 py-2", className)}>
      <div className="flex items-start gap-3 @max-[21.25rem]:flex-col @max-[21.25rem]:gap-1">
        <span className="flex min-w-0 flex-1 items-start gap-3">
          <LayoutTemplateIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-studio" />
          <span className="flex min-w-0 flex-col">
            <span className="text-body-sm font-medium [overflow-wrap:anywhere]">{title}</span>
            <span className="text-body-sm text-muted-foreground">
              {asker(question, panel?.current?.sessions ?? []) || t.ws.anAgent} · {t.ws.asksAt(time(question.askedAt))}
            </span>
          </span>
        </span>
        <a href={requestHref(question)} aria-label={`${t.devroom.openRequest}: ${title}`} className={cn(buttonVariants({ variant: "link", size: "sm" }), "shrink-0 px-0 @max-[21.25rem]:pl-7")}>
          {t.devroom.openRequest}
        </a>
      </div>
    </div>
  );
}

/** A question where it is answered: its form, or the row that leads to the studio. */
export function QuestionOrRequest({ question }: { question: PanelQuestion }) {
  const { project } = usePanelContext();
  if (inStudio(question, project)) return <DesignRequestRow question={question} className="rounded-xl border p-4" />;
  return (
    <div className="rounded-xl border border-warn/40 bg-warn/5 p-4">
      <QuestionForm question={question} />
    </div>
  );
}

/**
 * The questions to answer in the page, oldest first: in Operations those of the project, in the Workspace those of a folder
 * not registered. A design request of the project is a row that leads to the studio (F169). After an answer the focus goes to the next one, or to the view's title when none is left (F168, A3).
 */
export function PageQuestions({ questions, title = "h3" }: { questions: readonly PanelQuestion[]; title?: InPage["Title"] }) {
  const { project } = usePanelContext();
  const forms = questions.filter((q) => !inStudio(q, project));
  const after = (id: string) => {
    const i = forms.findIndex((q) => q.id === id);
    const next = forms[i + 1] ?? (i > 0 ? forms[0] : undefined);
    goTo(next ? titleOf(next) : "view-title");
  };
  return (
    <ol className="flex flex-col gap-4">
      {questions.map((q) =>
        inStudio(q, project) ? (
          <li key={q.id}>
            <DesignRequestRow question={q} className="rounded-xl border p-4" />
          </li>
        ) : (
          <li key={q.id} className="rounded-xl border border-warn/40 bg-warn/5 p-4">
            <QuestionForm question={q} page={{ titleId: titleOf(q), Title: title, sent: () => after(q.id) }} />
          </li>
        ),
      )}
    </ol>
  );
}
