// One state for the whole page (F66-03): /api/state read at the start, at every /api/events «change», every 10 s while the
// page is in view and when it comes back into view. Components read it and keep their own form state, so an update never
// closes a Sheet, a Dialog or a half-filled form.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/toaster";
import { getJson } from "@/lib/api";
import { t } from "@/lib/i18n";
import { callKey, toRate, type PanelState } from "@/lib/model";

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
