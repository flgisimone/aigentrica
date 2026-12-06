// The messages of a conversation (F81-03): the task of a call, its report, a question of ask_user and the user's answer,
// distinct at sight (sender, side, label) and for the screen reader (the kind is the first words of each message). Used
// by Conversation and by the agent's tab in the inspector (F81-05). Oldest first, new ones at the bottom: nothing moves
// under the reader, so the list needs no pause (unlike the activity stream) and is not a live region.
import { useState } from "react";
import { DeptTag, Empty } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { Button, buttonVariants } from "@/components/ui/button";
import { date, t, time } from "@/lib/i18n";
import { dept, type Message } from "@/lib/model";
import { cn } from "@/lib/utils";

function Body({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.includes("\n") || text.length > 280;
  return (
    <>
      <div className={cn("text-body-md break-words whitespace-pre-wrap", !open && long && "line-clamp-4")}>{text}</div>
      {long && (
        <Button variant="link" size="sm" className="h-auto self-start p-0" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t.showLess : t.showAll}
        </Button>
      )}
    </>
  );
}

// min-h-6: every link of a message is a 24 px target, also when the header wraps on a small screen (WCAG 2.5.8).
const link = cn(buttonVariants({ variant: "link", size: "xs" }), "h-auto min-h-6 px-0 font-mono");

/** Links of a message (F81-07): the agent in the inspector, the backlog task given with task_id and its phase. */
function Links({ m, live, sender }: { m: Message; live: boolean; sender: boolean }) {
  const { inspectHref } = usePanelContext();
  const c = m.call!;
  // A past session's call is not in the state: its agent opens from the catalogue.
  const agent = live ? inspectHref({ kind: "call", id: `${c.id}@${c.time}` }) : inspectHref({ kind: "agent", id: c.id });
  return (
    <span className="flex flex-wrap items-center gap-x-3">
      {sender && (
        <>
          <a href={agent} className="inline-flex min-h-6 items-center font-medium">
            {c.codeName}
          </a>
          <span className="text-body-sm text-muted-foreground">{c.role}</span>
          <DeptTag code={dept(c)} />
        </>
      )}
      {c.taskId && (
        <>
          <a href={inspectHref({ kind: "task", id: c.taskId })} className={link}>
            {t.taskLink(c.taskId)}
          </a>
          <a href={inspectHref({ kind: "phase", id: c.taskId.split("-")[0]! })} className={link}>
            {t.phaseOf(c.taskId.split("-")[0]!)}
          </a>
        </>
      )}
    </span>
  );
}

/** `sender` false in one agent's conversation, where the sender is always the same (F81-05). */
export function MessageItem({ m, live, showDay = false, sender = true }: { m: Message; live: boolean; showDay?: boolean; sender?: boolean }) {
  const { setAttentionOpen } = usePanelContext();
  const user = m.kind === "answer";
  const q = m.question;
  const text =
    m.kind === "task" ? m.call!.task : m.kind === "report" ? m.call!.report! : m.kind === "question" ? q!.question : [q!.answer!.choices.join("; "), q!.answer!.note].filter(Boolean).join(" — ");
  const open = m.kind === "question" && !q!.answer;
  return (
    <li
      data-kind={m.kind}
      data-dept={m.call && !user ? dept(m.call) : undefined}
      data-slot="message"
      className={cn(
        "flex max-w-3xl flex-col gap-1 rounded-lg border px-3 py-2",
        user ? "ml-auto w-fit min-w-48 border-primary/40 bg-primary/10" : m.kind === "question" ? "border-warn/40 bg-warn/5" : "bg-card",
      )}
    >
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm">
        <span className="eyebrow">{t.msgKind[m.kind]}</span>
        {user ? <span className="font-medium">{t.you}</span> : m.call ? <Links m={m} live={live} sender={sender} /> : null}
        <time dateTime={m.time} className="ml-auto font-mono text-mono-sm text-muted-foreground tabular-nums">
          {showDay ? `${date(m.time)} ` : ""}
          {time(m.time)}
        </time>
      </p>
      {text ? <Body text={text} /> : <p className="text-body-md text-muted-foreground">—</p>}
      {open &&
        (live ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={() => setAttentionOpen(true)}>
              {t.answerButton}
            </Button>
            <span className="text-body-sm text-warn">{t.waitingAnswer}</span>
          </div>
        ) : (
          <p className="text-body-sm text-muted-foreground">{t.noAnswer}</p>
        ))}
    </li>
  );
}

export function MessageList({
  messages,
  live,
  label,
  empty,
  showDay,
  sender,
}: {
  messages: readonly Message[];
  live: boolean;
  label: string;
  empty: string;
  showDay?: boolean;
  sender?: boolean;
}) {
  if (messages.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ol aria-label={label} className="flex flex-col gap-3">
      {messages.map((m) => (
        <MessageItem key={m.key} m={m} live={live} showDay={showDay ?? false} sender={sender ?? true} />
      ))}
    </ol>
  );
}
