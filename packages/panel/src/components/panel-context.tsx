// The page's shared state (F66-03): server data, address, the open Sheets and dialogs and the drafts of the forms. Drafts live here,
// not in the forms, so the same question in the Overview and in the attention Sheet shows the same choice, and an update
// of the data never erases it.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { toast } from "@/components/toaster";
import { usePanel, type PanelData } from "@/hooks/use-panel";
import { post } from "@/lib/api";
import { t } from "@/lib/i18n";
import { type Question } from "@/lib/model";
import { motionReduced } from "@/lib/prefs";
import { parseHash, parseInspect, withInspect, type Inspect, type Route } from "@/lib/route";

export interface AnswerDraft {
  choices: string[];
  note: string;
}

/** A question no longer pending: answered (with the text sent) or withdrawn by the session (with the note written). */
export interface Closed {
  question: Question;
  kind: "answered" | "withdrawn";
  text: string;
}

interface Ctx extends PanelData {
  route: Route;
  /** Calls after this time are marked «new» (F66-UX-08): the opening of the page, then the last visit to the timeline. */
  seenUntil: string;
  attentionOpen: boolean;
  setAttentionOpen: (open: boolean) => void;
  /** What the inspector shows (F76-03): from the address, so it can be copied and Back closes it. */
  inspecting: Inspect | null;
  /** The address of the current view with the inspector open on `target`. */
  inspectHref: (target: Inspect) => string;
  /** Closes the inspector, replacing the address: Back then goes to before it was opened. */
  closeInspect: () => void;
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  answers: Record<string, AnswerDraft>;
  setAnswer: (id: string, draft: AnswerDraft) => void;
  sendAnswer: (question: Question) => Promise<string | null>;
  closed: Closed[];
  /** Forms are disabled while the session is not connected (F66-UX-05). */
  offline: boolean;
}

const PanelContext = createContext<Ctx | null>(null);

export function usePanelContext(): Ctx {
  const ctx = useContext(PanelContext);
  if (!ctx) throw new Error("PanelContext missing");
  return ctx;
}

const EMPTY_ANSWER: AnswerDraft = { choices: [], note: "" };
export const answerOf = (ctx: Ctx, id: string) => ctx.answers[id] ?? EMPTY_ANSWER;

export function PanelProvider({ children }: { children: ReactNode }) {
  const data = usePanel();
  const [route, setRoute] = useState(() => parseHash(location.hash));
  const [seenUntil, setSeenUntil] = useState(() => new Date().toISOString());
  const [attentionOpen, setAttentionOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [answers, setAnswers] = useState<Record<string, AnswerDraft>>({});
  const [closed, setClosed] = useState<Closed[]>([]);
  const [known, setKnown] = useState<Question[] | null>(null);

  useEffect(() => {
    let view = parseHash(location.hash).view;
    const onHash = () => {
      const next = parseHash(location.hash);
      const update = () =>
        setRoute((before) => {
          // Leaving the timeline: what was there has been seen.
          if (before.view === "agents" && (before.sub === "" || before.sub === "timeline") && next.view !== before.view) setSeenUntil(new Date().toISOString());
          return next;
        });
      // F85-03: a new view enters with the view transition of index.css; a sub-view, a filter or the inspector does not.
      const changed = next.view !== view;
      view = next.view;
      if (changed && document.startViewTransition && !motionReduced()) document.startViewTransition(() => flushSync(update));
      else update();
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // F66-UX-06: a question that disappears without an answer from this page was withdrawn by the session (the agent's
  // call ended): a line says so, with the note written so far. Derived from the data during render.
  const questions = data.state?.questions ?? null;
  if (questions !== known) {
    setKnown(questions);
    if (known && questions) {
      const ids = new Set(questions.map((q) => q.id));
      const answered = new Set(closed.map((c) => c.question.id));
      const gone = known.filter((q) => !ids.has(q.id) && !answered.has(q.id));
      if (gone.length > 0) setClosed((list) => [...list, ...gone.map((q) => ({ question: q, kind: "withdrawn" as const, text: answers[q.id]?.note.trim() ?? "" }))]);
    }
  }

  // The lines of closed questions stay a few seconds, then go.
  useEffect(() => {
    if (closed.length === 0) return;
    const timer = setTimeout(() => setClosed((list) => list.slice(1)), 8000);
    return () => clearTimeout(timer);
  }, [closed]);

  const sendAnswer = async (question: Question): Promise<string | null> => {
    const draft = answers[question.id] ?? EMPTY_ANSWER;
    if (draft.choices.length === 0 && draft.note.trim() === "") return t.pickOrNote;
    const reply = await post("/api/answer", { id: question.id, choices: draft.choices, note: draft.note });
    if (reply.status === 0) return t.noResponse;
    if (reply.status !== 204) return reply.text || t.noResponse;
    const text = [...draft.choices, draft.note.trim()].filter(Boolean).join(", ");
    setClosed((list) => [...list, { question, kind: "answered", text }]);
    toast(t.answerSent(text));
    void data.refresh();
    return null;
  };

  const value: Ctx = {
    ...data,
    route,
    seenUntil,
    attentionOpen,
    setAttentionOpen,
    inspecting: parseInspect(route.params.get("inspect")),
    inspectHref: (target) => withInspect(route, target),
    closeInspect: () => location.replace(withInspect(route, null)),
    paletteOpen,
    setPaletteOpen,
    answers,
    setAnswer: (id, draft) => setAnswers((a) => ({ ...a, [id]: draft })),
    sendAnswer,
    closed,
    offline: data.link !== "live",
  };
  return <PanelContext.Provider value={value}>{children}</PanelContext.Provider>;
}
