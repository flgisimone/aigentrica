// The project's app in the Dev Room (F154-04): the address saved for the project and what the panel's check says of it.
// The check runs when the address changes and at «Check again», then every 5 s only while the app does not answer and the
// page is in view: started in the terminal below, the app appears by itself (f154-design.md §3).
import { useCallback, useEffect, useRef, useState } from "react";
import { appUrl, type AppCheck } from "../../../mcp/src/app-frame.ts";
import { post } from "@/lib/api";
import { appLabel, appShown, appState, onRoute } from "@/lib/app";
import { PANEL_PORT, usePrefs } from "@/lib/prefs";

const RETRY_MS = 5_000;
/** A check shorter than this shows no «Checking…». */
const SLOW_MS = 300;
/** «Check again» shows «Checking…» at least this long, or an answer equal to the last looks like nothing happened (UX-154-03). */
const SEEN_MS = 500;

export type App = ReturnType<typeof useApp>;

/** `route`: in «Compare», the route of the screen beside the app. */
export function useApp(project: string, route?: string | null) {
  const saved = usePrefs().apps[project];
  const address = saved && onRoute(saved, route, PANEL_PORT);
  const { port, path, https } = address ?? { port: 0, path: "/", https: false };
  const [last, setLast] = useState<{ project: string; port: number; https: boolean; check: AppCheck } | null>(null);
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loads, setLoads] = useState(0);
  const askedAt = useRef(0);

  useEffect(() => {
    if (!port) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let seen: ReturnType<typeof setTimeout> | undefined;
    // ponytail: hidden, the page only waits for the next turn; the first check after it comes back is within 5 s.
    const again = () => {
      timer = setTimeout(() => (document.visibilityState === "visible" ? void run() : again()), RETRY_MS);
    };
    const run = async () => {
      const { status, json } = await post("/api/app/check", { port, path, https });
      if (!live) return;
      clearTimeout(waiting);
      seen = setTimeout(() => setSlow(false), Math.max(0, askedAt.current + SEEN_MS - Date.now()));
      const check = status === 200 ? (json as AppCheck) : null;
      if (check) setLast({ project, port, https, check });
      if (!check?.reachable) again();
    };
    const waiting = setTimeout(() => setSlow(true), SLOW_MS);
    void run();
    return () => {
      live = false;
      clearTimeout(timer);
      clearTimeout(waiting);
      clearTimeout(seen);
    };
  }, [project, port, path, https, attempt]);

  // Another path of the same app keeps the last answer until the new one: the canvas does not go blank.
  const check = last && last.project === project && last.port === port && last.https === https ? last.check : undefined;
  const state = appState(address, check);
  return {
    project,
    address,
    url: address ? appUrl(address) : "",
    label: address ? appLabel(address) : "",
    state,
    status: check?.reachable ? check.status : undefined,
    shown: appShown(state),
    checking: slow && address !== undefined,
    recheck: useCallback(() => {
      askedAt.current = Date.now();
      setSlow(true);
      setAttempt((n) => n + 1);
    }, []),
    /** How many times the frame was loaded again with «Reload». */
    loads,
    reload: useCallback(() => setLoads((n) => n + 1), []),
  };
}
