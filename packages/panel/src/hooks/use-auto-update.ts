// The page's copy of /api/update: one for the sidebar, System and «Update now», so they agree.
import { useEffect, useState } from "react";
import { usePanelContext } from "@/components/panel-context";
import { getJson } from "@/lib/api";
import { updating, type AutoUpdate } from "@/lib/update";
import type { UpdateRun } from "../../../mcp/src/update-now.ts";

const ASK_MS = 1_000;
let shared: AutoUpdate | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
/** The last request sent: the answer of an earlier one is old. */
let asked = 0;
const listeners = new Set<(value: AutoUpdate | null) => void>();

/** Read again when the panel's notice changes, after the switch and, during an update, every second. */
export async function loadUpdate(): Promise<void> {
  clearTimeout(timer);
  const mine = ++asked;
  const read = await getJson<AutoUpdate>("/api/update");
  if (mine !== asked) return;
  // One answer missed during an update is not its end.
  if (read || !updating(shared)) shared = read;
  if (updating(shared)) timer = setTimeout(() => void loadUpdate(), ASK_MS);
  for (const listener of listeners) listener(shared);
}

/** The update just started, as the panel answered: a request sent before it no longer counts, or it would look finished. */
export function updateStarted(run: UpdateRun): void {
  if (shared) shared = { ...shared, run };
  for (const listener of listeners) listener(shared);
  void loadUpdate();
}

export function useAutoUpdate(): AutoUpdate | null {
  const { panel } = usePanelContext();
  const [value, setValue] = useState(shared);
  useEffect(() => {
    listeners.add(setValue);
    return () => void listeners.delete(setValue);
  }, []);
  const key = `${panel?.update ?? ""} ${panel?.restart ?? ""}`;
  useEffect(() => {
    void loadUpdate();
  }, [key]);
  return value;
}
