// The page's shared state (F66-03): server data, address, the open Sheets and dialogs and the drafts of the forms. Drafts live here,
// not in the forms, so the same question in the Overview and in the attention Sheet shows the same choice, and an update
// of the data never erases it.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { dropOwnToasts, toast } from "@/components/toaster";
import { usePanel, type PanelData } from "@/hooks/use-panel";
import { post } from "@/lib/api";
import { t } from "@/lib/i18n";
import { type PanelQuestion } from "@/lib/model";
import { reviewKey } from "@/lib/studio";
import { motionReduced } from "@/lib/prefs";
import { holdLeaving } from "@/lib/settings-store";
import { usePreparing } from "@/lib/add-draft";
import { currentProject, href, newProjectAlias, pageOf, parseHash, parseInspect, setProject, studioAlias, systemAlias, withInspect, type Inspect, type Route } from "@/lib/route";

export interface AnswerDraft {
  choices: string[];
  note: string;
}

/** A question no longer pending: answered (with the text sent) or withdrawn by the session (with the note written). */
export interface Closed {
  question: PanelQuestion;
  kind: "answered" | "withdrawn";
  text: string;
  /** The project shown when it closed: its line stays there (F168). */
  scope: string | null;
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
  /** F176-07: an answer written and not sent, in any project: a reload of the page would lose it. */
  halfWritten: boolean;
  sendAnswer: (question: PanelQuestion) => Promise<string | null>;
  /** The project of the address (F140-06): "" in the Workspace and before the default one is chosen. */
  project: string;
  /** «Add project» (F177): no project in the address, and terminals of its own place. */
  adding: boolean;
  /** The project shown, or the folder of «New project»; "" in the Workspace. */
  own: string;
  closed: Closed[];
  /** F169-03: the revisions answered in this page (reviewKey), which design.json still says «in_review» for a moment. */
  decided: string[];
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

// The last project chosen in this browser (§1.3): only an id of the registry, never a path.
const LAST_KEY = "aigentrica.panel.project";
export const lastProject = () => {
  try {
    return localStorage.getItem(LAST_KEY) ?? "";
  } catch {
    return "";
  }
};

/** The address of the page, with an old one of the studio (F153-09), of System or of «New project» (F177) replaced, so Back does not return to it. */
function currentHash(): string {
  const alias = studioAlias(location.hash) ?? systemAlias(location.hash) ?? newProjectAlias(location.hash);
  if (alias === null) return location.hash;
  location.replace(alias);
  return alias;
}

export function PanelProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState(() => parseHash(currentHash()));
  const project = route.view === "workspace" ? "" : (route.params.get("project") ?? "");
  // F140-IA-03: href() and the API read it, so it is set before any child renders a link.
  setProject(project);
  const adding = route.view === "workspace" && route.sub === "add";
  const folder = usePreparing();
  // F168 (R65): until the server says the folder's id, one that no folder has: never the questions of another.
  const preparing = adding ? folder || "-" : "";
  const data = usePanel(project, preparing);
  const [seenUntil, setSeenUntil] = useState(() => new Date().toISOString());
  const [attentionOpen, setAttentionOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [answers, setAnswers] = useState<Record<string, AnswerDraft>>({});
  const [settled, setSettled] = useState<ReadonlySet<string>>(new Set());
  const [closed, setClosed] = useState<Closed[]>([]);
  const [decided, setDecided] = useState<{ scope: string | null; key: string }[]>([]);
  const [known, setKnown] = useState<{ scope: string | null; questions: PanelQuestion[] }>({ scope: null, questions: [] });

  useEffect(() => {
    let page = pageOf(parseHash(location.hash));
    let studio = false;
    const onHash = () => {
      const next = parseHash(currentHash());
      // F161-23: with changes not saved in «Common settings» the view stays until the user answers (unsaved.tsx).
      if (holdLeaving(next.view === "workspace" && next.sub === "settings")) return;
      // F169 (UX-02): the studio opens in place of the attention sheet, not under it.
      const opened = next.view === "devroom" && next.params.get("studio") === "1";
      if (opened && !studio) setAttentionOpen(false);
      studio = opened;
      // F153-12: the address when the change applies, not when it arrived. A view transition applies it later, after the
      // hashchange of a location.replace (the studio's alias, the default project) that a stale address would undo.
      const update = () =>
        setRoute((before) => {
          const now = parseHash(location.hash);
          // Leaving the timeline: what was there has been seen.
          if (before.view === "agents" && (before.sub === "" || before.sub === "timeline") && now.view !== before.view) setSeenUntil(new Date().toISOString());
          return now;
        });
      // F85-03: a new page enters with the view transition of index.css; a sub-view, a filter or the inspector does not.
      const changed = pageOf(next) !== page;
      page = pageOf(next);
      // F153-10: a second change of view skips the first one's animation, whose «ready» then rejects: nothing to handle.
      if (changed && document.startViewTransition && !motionReduced()) document.startViewTransition(() => flushSync(update)).ready.catch(() => {});
      else update();
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // §1.3: without a project in the address, the only project of the registry, else the last one chosen here, else the
  // Workspace. The address is replaced, so Back does not return to the address without a project.
  const projects = data.panel?.projects;
  useEffect(() => {
    if (!projects || route.view === "workspace" || route.params.get("project")) return;
    const known = (id: string) => projects.some((p) => p.id === id);
    const pick = projects.length === 1 ? projects[0]!.id : known(lastProject()) ? lastProject() : "";
    const params = Object.fromEntries(route.params);
    location.replace(pick ? href(route.view, route.sub, { ...params, project: pick }) : href("workspace"));
  }, [projects, route]);
  // F140-IA-05: an id not in the registry leads to the Workspace's Overview, which says so; the address is replaced.
  const unknown = data.panel?.unknown === true;
  useEffect(() => {
    if (unknown) location.replace(href("workspace", "", { unknown: "1" }));
  }, [unknown]);
  useEffect(() => {
    if (!project || !projects?.some((p) => p.id === project)) return;
    try {
      localStorage.setItem(LAST_KEY, project);
    } catch {
      // ponytail: without storage (private mode) the next visit opens the Workspace.
    }
  }, [project, projects]);

  useEffect(() => dropOwnToasts, [project, preparing]);

  // F66-UX-06: a question that disappears without an answer from this page was withdrawn by the session (the agent's
  // call ended): a line says so, with the note written so far. Derived from the data during render. Only between two
  // reads of the same project (F168): the questions of the one left are not withdrawn.
  const { scope } = data;
  const questions = data.panel?.questions ?? [];
  if (scope !== null && data.panel && (questions !== known.questions || scope !== known.scope)) {
    setKnown({ scope, questions });
    if (known.scope === scope) {
      const ids = new Set(questions.map((q) => q.id));
      const answered = new Set(closed.map((c) => c.question.id));
      const gone = known.questions.filter((q) => !ids.has(q.id) && !answered.has(q.id));
      if (gone.length > 0) setSettled((before) => new Set([...before, ...gone.map((q) => q.id)]));
      if (gone.length > 0) setClosed((list) => [...list, ...gone.map((q) => ({ question: q, kind: "withdrawn" as const, text: answers[q.id]?.note.trim() ?? "", scope }))]);
    }
  }

  // The lines of closed questions stay a few seconds, then go.
  useEffect(() => {
    if (closed.length === 0) return;
    const timer = setTimeout(() => setClosed((list) => list.slice(1)), 8000);
    return () => clearTimeout(timer);
  }, [closed]);

  const sendAnswer = async (question: PanelQuestion): Promise<string | null> => {
    const draft = answers[question.id] ?? EMPTY_ANSWER;
    if (draft.choices.length === 0 && draft.note.trim() === "") return t.pickOrNote;
    // F169-UX-01: a design request records the option; the server refuses a note alone.
    if (question.kind === "design" && draft.choices.length === 0) return t.pickOption;
    // The question's own project and session (F140-05): in the Workspace each folder has its own.
    const reply = await post("/api/answer", { project: question.project, session: question.session, id: question.id, choices: draft.choices, note: draft.note });
    if (reply.status === 0) return t.noResponse;
    if (reply.status !== 204) return reply.text || t.noResponse;
    setSettled((before) => new Set([...before, question.id]));
    const text = [...draft.choices, draft.note.trim()].filter(Boolean).join(", ");
    setClosed((list) => [...list, { question, kind: "answered", text, scope }]);
    const target = question.design;
    if (target?.action === "review") setDecided((list) => [...list, { scope, key: reviewKey({ design: target.project, screen: target.screen, n: target.revision }) }]);
    // Not in another project, opened while the answer was on its way.
    if (currentProject() === project) toast(t.answerSent(text), false, true);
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
    halfWritten: Object.entries(answers).some(([id, d]) => !settled.has(id) && (d.choices.length > 0 || d.note.trim() !== "")),
    setAnswer: (id, draft) => setAnswers((a) => ({ ...a, [id]: draft })),
    sendAnswer,
    closed: closed.filter((c) => c.scope === scope),
    decided: decided.filter((d) => d.scope === scope).map((d) => d.key),
    project,
    adding,
    own: project || preparing,
    offline: data.link !== "live",
  };
  return <PanelContext.Provider value={value}>{children}</PanelContext.Provider>;
}
