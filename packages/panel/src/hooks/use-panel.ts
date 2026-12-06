// One state for the whole page (F66-03): /api/state read at the start, at every /api/events «change», every 10 s while the
// page is in view and when it comes back into view. Components read it and keep their own form state, so an update never
// closes a Sheet, a Dialog or a half-filled form.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/toaster";
import { getJson } from "@/lib/api";
import { t } from "@/lib/i18n";
import { callKey, toRate, type CatalogEntry, type FindingDetail, type PanelState, type PlanPhase, type TaskCall } from "@/lib/model";

const REFRESH_MS = 10_000;

/** «connecting» until the first answer; «lost» when the events or a read fail (F66-UX-05). */
export type Link = "connecting" | "live" | "lost";

export interface PanelData {
  state: PanelState | null;
  link: Link;
  updatedAt: Date | null;
  refresh: () => Promise<void>;
}

/** What changed between two states, as short notices: a new agent, a new question, more agents to rate. */
function announce(before: PanelState, now: PanelState) {
  const known = new Set(before.activity.map(callKey));
  const added = now.activity.filter((a) => !known.has(callKey(a)));
  if (added.length > 0) toast(t.newAgent(added[0]!.codeName), true);
  const asked = new Set(before.questions.map((q) => q.id));
  for (const q of now.questions) if (!asked.has(q.id)) toast(t.newQuestion(q.question), true);
  const rate = toRate(now).length;
  if (added.length === 0 && rate > toRate(before).length) toast(t.moreToRate(rate), true);
}

export function usePanel(): PanelData {
  const [state, setState] = useState<PanelState | null>(null);
  const [link, setLink] = useState<Link>("connecting");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const last = useRef<PanelState | null>(null);

  const refresh = useCallback(async () => {
    const next = await getJson<PanelState>("/api/state");
    if (!next) {
      if (last.current) setLink("lost");
      return;
    }
    if (last.current) announce(last.current, next);
    last.current = next;
    setState(next);
    setUpdatedAt(new Date());
    setLink("live");
  }, []);

  useEffect(() => {
    const events = new EventSource("/api/events");
    events.onopen = () => void refresh();
    events.addEventListener("change", () => void refresh());
    events.onerror = () => setLink("lost");
    const timer = setInterval(() => document.visibilityState === "visible" && void refresh(), REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      events.close();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return { state, link, updatedAt, refresh };
}

/** Data read only when a view opens it (/api/usage, /api/eval): loading, data or error, and «Refresh». */
export function useResource<T>(path: string, enabled: boolean) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const load = useCallback(async () => {
    const result = await getJson<T>(path);
    setFailed(result === null);
    if (result !== null) setData(result);
    setBusy(false);
  }, [path]);

  useEffect(() => {
    if (!enabled || started.current) return;
    started.current = true;
    void load();
  }, [enabled, load]);

  const reload = () => {
    setBusy(true);
    void load();
  };
  return { data, failed, loading: busy || (data === null && !failed), reload };
}

// F77-01: the catalogue does not change while the server runs, so the page reads it once and every view shares it.
let catalog: CatalogEntry[] | null = null;
let loading: Promise<CatalogEntry[] | null> | null = null;
const loadCatalog = () =>
  (loading ??= getJson<CatalogEntry[]>("/api/catalog").then((result) => {
    if (result) catalog = result;
    else loading = null;
    return result;
  }));

/** The whole catalogue (directory, inspector): null while loading; `failed` with «Retry» if the server did not answer. */
export function useCatalog() {
  const [data, setData] = useState(catalog);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (data) return;
    let live = true;
    void loadCatalog().then((result) => {
      if (!live) return;
      if (result) setData(result);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [data, attempt]);
  const reload = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  return { catalog: data, failed, reload };
}

/**
 * The detail of an audit finding (F78-01), read when the inspector opens it: «gone» when the server answers 404 (the
 * finding is no longer in its file), «failed» with «Retry» when the session does not answer.
 */
export function useFindingDetail(source: string, id: string) {
  const [result, setResult] = useState<{ key: string; detail: FindingDetail | null; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${source}~${id}`;
  useEffect(() => {
    let live = true;
    void fetch(`/api/finding?${new URLSearchParams({ source, id })}`)
      .then(async (r) => (r.ok ? { detail: (await r.json()) as FindingDetail, failed: false } : { detail: null, failed: r.status !== 404 }))
      .catch(() => ({ detail: null, failed: true }))
      .then((value) => live && setResult({ key: `${source}~${id}`, ...value }));
    return () => {
      live = false;
    };
  }, [source, id, attempt]);
  const current = result?.key === key ? result : null;
  const reload = () => {
    setResult(null);
    setAttempt((n) => n + 1);
  };
  return { loading: !current, detail: current?.detail ?? null, failed: current?.failed ?? false, reload };
}

// F80-02: the whole plan, shared by the Projects views and the inspector. It is read again only when plan/ changes
// (`planAt` of the state moves) or on «Retry», never at every 10-second refresh.
let planCache: { at: number; load: Promise<PlanPhase[] | null> } | null = null;
function loadPlan(at: number, force: boolean): Promise<PlanPhase[] | null> {
  if (force || planCache?.at !== at) {
    const load = getJson<PlanPhase[]>("/api/plan");
    planCache = { at, load };
    void load.then((plan) => plan === null && planCache?.load === load && (planCache = null));
  }
  return planCache!.load;
}

/** Every phase with its file; `at` is the state's planAt, undefined while the state is not there (nothing is read). */
export function usePlan(at: number | undefined) {
  const [result, setResult] = useState<{ plan: PlanPhase[] | null; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (at === undefined) return;
    let live = true;
    // A new read keeps the plan on screen until the answer: no flash of the loading rows.
    void loadPlan(at, attempt > 0).then((plan) => live && setResult((before) => ({ plan: plan ?? before?.plan ?? null, failed: plan === null })));
    return () => {
      live = false;
    };
  }, [at, attempt]);
  const reload = () => {
    setResult(null);
    setAttempt((n) => n + 1);
  };
  return { plan: result?.plan ?? null, loading: !result, failed: Boolean(result?.failed && !result.plan), reload };
}

/** The calls for a backlog task (F80-07), read when the inspector opens it and when the session's activity changes. */
export function useTaskCalls(id: string, changed: unknown) {
  const [result, setResult] = useState<{ id: string; calls: TaskCall[] | null } | null>(null);
  useEffect(() => {
    let live = true;
    void getJson<TaskCall[]>(`/api/task?${new URLSearchParams({ id })}`).then((calls) => live && setResult({ id, calls }));
    return () => {
      live = false;
    };
  }, [id, changed]);
  const current = result?.id === id ? result : null;
  return { loading: !current, calls: current?.calls ?? null };
}
