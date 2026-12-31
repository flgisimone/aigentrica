// One state for the whole page (F66-03): /api/state read at the start, when the project of the address changes, at every
// «change» of the shared connection (F158-09, lib/hub.ts), every 10 s while the page is in view and when it comes back
// into view. Components read it and keep their own form state, so an update never closes a Sheet, a Dialog or a
// half-filled form.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DesignView } from "../../../mcp/src/design.ts";
import { toast } from "@/components/toaster";
import { saidByNotice } from "@/lib/announce";
import { getJson, withProject } from "@/lib/api";
import { onHub } from "@/lib/hub-client";
import { t } from "@/lib/i18n";
import { requestNotice, requestTitle } from "@/lib/design-requests";
import { asker, callKey, projectState, type CatalogEntry, type FindingDetail, type PanelGlobal, type PanelQuestion, type PanelState, type PlanPhase, type TaskCall } from "@/lib/model";
import { currentProject, parseHash, requestHref } from "@/lib/route";

const REFRESH_MS = 10_000;

/** «connecting» until the first answer; «lost» when the events or a read fail (F66-UX-05). */
type Link = "connecting" | "live" | "lost";

export interface PanelData {
  /** The chosen project as the views read it; null while loading, in the Workspace or when its folder is missing. */
  state: PanelState | null;
  /** /api/state as the panel process writes it (F140-06): every project's signals, the questions of this one (F168). */
  panel: PanelGlobal | null;
  /** What `panel` was read for: the project, or the folder of «New project»; null until the first read of the one shown. */
  scope: string | null;
  link: Link;
  updatedAt: Date | null;
  /** `github`: read the state from GitHub again (F141-06), which the server allows at most every 15 seconds. */
  refresh: (github?: boolean) => Promise<void>;
}

/** What changed between two reads of the same project (F168), as short notices: a new agent, a new question. */
function announce(before: PanelGlobal, now: PanelGlobal) {
  const was = projectState(before);
  const is = projectState(now);
  if (was && is && before.current?.id === now.current?.id) {
    const known = new Set(was.activity.map(callKey));
    const added = is.activity.filter((a) => !known.has(callKey(a)));
    if (added.length > 0) toast(t.newAgent(added[0]!.codeName), true);
  }
  const asked = new Set(before.questions.map((q) => q.id));
  const added = now.questions.filter((q) => !asked.has(q.id));
  for (const q of added) saidByNotice.add(q.id);
  const requests = added.filter((q) => q.kind === "design" && q.project === now.current?.id);
  for (const q of added) if (!requests.includes(q)) toast(t.newQuestion(q.question), true);
  if (requests.length > 0) void announceRequests(requests, now);
}

/** A design request (F169, R52): who asks, what and the way to the studio, unless it is already open. */
async function announceRequests(requests: readonly PanelQuestion[], now: PanelGlobal) {
  const project = currentProject();
  const designs = (await getJson<DesignView[]>("/api/design")) ?? [];
  if (currentProject() !== project) return;
  const open = parseHash(location.hash).params.get("studio") === "1";
  for (const q of requests) {
    const agent = asker(q, now.current?.sessions ?? []) || t.ws.anAgent;
    toast(requestNotice(designs, q, agent), true, true, open ? undefined : { text: t.devroom.openRequest, label: `${t.devroom.openRequest}: ${requestTitle(designs, q)}`, href: requestHref(q) });
  }
}

/**
 * `project`: the id of the address; the state is read again when it changes, and the old one is not shown meanwhile.
 * `preparing`: without a project, the folder of «New project», whose questions are read before it is registered (R65).
 */
export function usePanel(project: string, preparing: string): PanelData {
  const scope = `${project} ${preparing}`;
  const [read, setRead] = useState<{ scope: string; panel: PanelGlobal } | null>(null);
  const [link, setLink] = useState<Link>("connecting");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const last = useRef<{ scope: string; panel: PanelGlobal } | null>(null);
  // The project asked last: a read of the project left behind that answers late is dropped.
  const wanted = useRef(scope);
  useEffect(() => {
    wanted.current = scope;
  }, [scope]);

  const refresh = useCallback(async (github = false) => {
    const next = await getJson<PanelGlobal>(`/api/state?${new URLSearchParams({ project, ...(preparing ? { new: preparing } : {}), ...(github ? { refresh: "1" } : {}) })}`);
    if (scope !== wanted.current) return;
    if (!next) {
      if (last.current) setLink("lost");
      return;
    }
    // F168: the questions of the project just opened were there before: only a second read of it can say what is new.
    if (last.current?.scope === scope) announce(last.current.panel, next);
    last.current = { scope, panel: next };
    setRead(last.current);
    setUpdatedAt(new Date());
    setLink("live");
  }, [project, preparing, scope]);

  // A new project makes a new callback and reads its state; the connection does not depend on the project (F158).
  useEffect(() => {
    queueMicrotask(() => void refresh());
    const stop = [onHub("change", () => void refresh()), onHub("link", ({ up }) => (up ? void refresh() : setLink("lost")))];
    const timer = setInterval(() => document.visibilityState === "visible" && void refresh(), REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      for (const off of stop) off();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  // The signals of the other projects stay while the chosen one is read; its own data and questions do not.
  const fresh = read?.scope === scope;
  const panel = useMemo(() => read && (fresh ? read.panel : { ...read.panel, current: null, unknown: false, questions: [] }), [read, fresh]);
  const state = useMemo(() => (panel ? projectState(panel) : null), [panel]);
  return { state, panel, scope: fresh ? scope : null, link, updatedAt, refresh };
}

export interface Resource<T> {
  data: T | null;
  failed: boolean;
  loading: boolean;
  reload: () => void;
}

/** Data read only when a view opens it (/api/usage, /api/eval): loading, data or error, and «Refresh». */
export function useResource<T>(path: string, enabled: boolean): Resource<T> {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  // F140-09: the project is part of the resource. An address without one gets it on the next render (the default
  // project), so a read started before must not be the last: another project reads again, without the old data.
  const target = withProject(path);
  const started = useRef("");

  const load = useCallback(async () => {
    const result = await getJson<T>(target);
    if (started.current !== target) return; // a late answer for the project left
    setFailed(result === null);
    if (result !== null) setData(result);
    setBusy(false);
  }, [target]);

  useEffect(() => {
    if (!enabled || started.current === target) return;
    if (started.current) setData(null);
    started.current = target;
    void load();
  }, [enabled, load, target]);

  // Stable, so a view can read again from an effect (F131-06).
  const reload = useCallback(() => {
    setBusy(true);
    void load();
  }, [load]);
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
    void fetch(withProject(`/api/finding?${new URLSearchParams({ source, id })}`))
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
let planCache: { at: string; load: Promise<PlanPhase[] | null> } | null = null;
function loadPlan(changed: number, force: boolean): Promise<PlanPhase[] | null> {
  // F140-06: one cache for the page, so the project is part of the key.
  const at = `${currentProject()}:${changed}`;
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
