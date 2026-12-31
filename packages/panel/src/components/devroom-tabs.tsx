// F169-04 (f169-design.md §1): the tabs of the Dev Room, in its right column at full height since F154: the agents'
// questions, answered here, and the essentials of Decisions, with a link to the whole page. Below 1024 px they fill the view,
// after the conversation with Claude (F177-10).
// It opens on the questions and a new one never changes tab: the number says it, and the live region (DevRoomAnnouncer).
import type { ReactNode } from "react";
import { Failed, Inline, LoadingRows } from "@/components/common";
import { QuestionRow, QUESTIONS_TAB } from "@/components/devroom";
import { usePanelContext } from "@/components/panel-context";
import { DesignRequestRow, useDesignRequests } from "@/components/design-request";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t, time } from "@/lib/i18n";
import { decisionRows } from "@/lib/model";
import { href } from "@/lib/route";
import { cn } from "@/lib/utils";
import { useDecisions } from "@/views/decisions";

const LATEST_ANSWERS = 5;

const Nothing = ({ children }: { children: ReactNode }) => <p className="p-3 text-body-sm text-muted-foreground">{children}</p>;

/** A tab's content scrolls; the link to the whole page stays at its bottom. */
function Panel({ value, link, children }: { value: string; link?: { href: string; text: string }; children: ReactNode }) {
  return (
    <TabsContent value={value} className="flex min-h-0 flex-col overflow-y-auto focus-visible:ring-inset">
      <div className="flex-1">{children}</div>
      {link && (
        <p className="sticky bottom-0 border-t bg-sidebar px-3 py-1">
          <a href={link.href} className={cn(buttonVariants({ variant: "link", size: "sm" }), "px-0")}>
            {link.text}
          </a>
        </p>
      )}
    </TabsContent>
  );
}

function DecisionsTab({ decisions }: { decisions: ReturnType<typeof useDecisions> }) {
  const { log, failed, reload } = decisions;
  if (failed)
    return (
      <div className="p-3">
        <Failed text={t.decisionsFailed} onRetry={reload} />
      </div>
    );
  if (!log) return <LoadingRows rows={4} className="p-3" />;
  const rows = decisionRows(log, log.answered);
  const proposed = rows.filter((r) => r.state === "proposed");
  const answers = rows.filter((r) => r.state === "answered").slice(0, LATEST_ANSWERS);
  if (proposed.length + answers.length === 0) return <Nothing>{t.devroom.noDecisions}</Nothing>;
  return (
    <>
      {proposed.length > 0 && (
        <section aria-labelledby="devroom-proposed">
          <h2 id="devroom-proposed" className="eyebrow px-3 pt-3 pb-1">
            {t.devroom.toDecide(proposed.length)}
          </h2>
          <ul>
            {proposed.map((r) => (
              <li key={r.key} className="flex flex-col gap-0.5 border-b px-3 py-2 text-body-sm [overflow-wrap:anywhere]">
                <span>
                  <Inline text={r.topic} />
                </span>
                {r.phase && <span className="text-muted-foreground">{t.proposalOf(r.phase)}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {answers.length > 0 && (
        <section aria-labelledby="devroom-answers">
          <h2 id="devroom-answers" className="eyebrow px-3 pt-3 pb-1">
            {t.devroom.latestAnswers}
          </h2>
          <ul>
            {answers.map((r) => (
              <li key={r.key} className="flex flex-col gap-0.5 border-b px-3 py-2 text-body-sm [overflow-wrap:anywhere]">
                <span className="flex items-baseline gap-2">
                  {/* A question without a title is named by its text, on one line. */}
                  <span className="min-w-0 truncate font-medium">{r.topic || r.reason}</span>
                  <time dateTime={r.time} className="ml-auto font-mono text-mono-sm text-muted-foreground tabular-nums">
                    {time(r.time!)}
                  </time>
                </span>
                <span>{r.decision}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** `files` and `conversation`: two first tabs, below 1024 px, where the areas show one at a time; they stay mounted behind the others. */
export function DevRoomTabs({ conversation, files }: { conversation?: ReactNode; files?: ReactNode }) {
  const { panel, state } = usePanelContext();
  const decisions = useDecisions(state ? `${state.planAt}:${state.questions.length}` : undefined);
  const requests = useDesignRequests();
  // The number counts what is answered here (R33): the design requests have theirs, on «Design Studio».
  const asked = (panel?.questions ?? []).filter((q) => q.kind !== "design");
  const tab = "gap-1 px-1 text-body-sm";
  return (
    <Tabs defaultValue={conversation ? "conversation" : "questions"} className="@container flex min-h-0 min-w-0 flex-1 flex-col gap-0">
      <div className="border-b p-1.5">
        <TabsList className="w-full">
          {files && (
            <TabsTrigger value="files" className={tab}>
              {t.devroom.files.title}
            </TabsTrigger>
          )}
          {conversation && (
            <TabsTrigger value="conversation" className={tab}>
              {t.devroom.conversation}
            </TabsTrigger>
          )}
          <TabsTrigger value="questions" id={QUESTIONS_TAB} className={tab} aria-label={asked.length > 0 ? t.devroom.questionsOpen(asked.length) : undefined}>
            {conversation ? (
              t.devroom.questionsShort
            ) : (
              <>
                <span className="@max-[21.25rem]:hidden">{t.devroom.questions}</span>
                <span className="@min-[21.25rem]:hidden">{t.devroom.questionsShort}</span>
              </>
            )}
            {/* The space keeps the words apart, as in the tab's name (2.5.3). A new key: the number enters again when it changes (R36). */}{" "}
            {asked.length > 0 && (
              <Badge key={asked.length} className="h-4.5 min-w-4.5 bg-warn px-1 text-background tabular-nums animate-in zoom-in-50">
                {asked.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="decisions" className={tab}>
            {t.devroom.decisions}
          </TabsTrigger>
        </TabsList>
      </div>
      {files && (
        <TabsContent value="files" keepMounted className="flex min-h-0 flex-col data-hidden:hidden">
          {files}
        </TabsContent>
      )}
      {conversation && (
        <TabsContent value="conversation" keepMounted tabIndex={-1} className="flex min-h-0 flex-col data-hidden:hidden">
          {conversation}
        </TabsContent>
      )}
      <Panel value="questions">
        {requests.map((q) => (
          <DesignRequestRow key={q.id} question={q} />
        ))}
        {asked.map((q, i) => (
          <QuestionRow key={q.id} question={q} index={i} count={asked.length} stacked />
        ))}
        {asked.length + requests.length === 0 && <Nothing>{t.devroom.noQuestions}</Nothing>}
      </Panel>
      <Panel value="decisions" link={{ href: href("decisions"), text: t.devroom.allDecisions }}>
        <DecisionsTab decisions={decisions} />
      </Panel>
    </Tabs>
  );
}
