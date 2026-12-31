// F177-10: polling for the Dev Room's conversation and, since F177-13, for its files.
import { useCallback, useEffect, useRef } from "react";

/** Runs `read` now and `ms` after each answer, only while the page is in view; gives back the way to run it at once. */
export function usePolling(read: (live: () => boolean) => Promise<void>, ms: number): () => void {
  const now = useRef(() => {});
  useEffect(() => {
    let on = true;
    let busy = false;
    let asked = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const turn = async () => {
      // An answer on its way may be older than what asks now.
      if (busy) return void (asked = true);
      clearTimeout(timer);
      if (!on || document.visibilityState !== "visible") return;
      busy = true;
      await read(() => on);
      busy = false;
      if (asked) {
        asked = false;
        void turn();
      } else if (on) timer = setTimeout(() => void turn(), ms);
    };
    now.current = () => void turn();
    const start = now.current;
    start();
    document.addEventListener("visibilitychange", start);
    return () => {
      on = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", start);
    };
  }, [read, ms]);
  return useCallback(() => now.current(), []);
}
