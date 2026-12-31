// F176-07: what «Common settings» shows about «Update now», from /api/update; no browser needed, so it is tested on its own.
import type { AutoUpdateView } from "../../../mcp/src/auto-update.ts";
import type { UpdateRun } from "../../../mcp/src/update-now.ts";
import { newer } from "./news.ts";

/** GET /api/update (panel-process.ts). */
export interface AutoUpdate extends AutoUpdateView {
  /** «Update now» can install here; otherwise the command stays, with why (F176-RQ8). */
  canUpdate: boolean;
  run: UpdateRun | null;
  /** The version installed and waiting for the panel's restart. */
  restart: string | null;
  /** The open terminals, which a restart closes. */
  terminals: number;
}

export type UpdateBox =
  /** `version`: null while the check has not found it yet. */
  | { kind: "running"; step: "download" | "verify" | "start" | null; version: string | null }
  | { kind: "installed" | "refused"; version: string }
  | { kind: "busy" | "offline" | "failed" | "current" | "none" }
  /** `hours` since the release, null if the launcher did not write when; `waits`: the automatic update would still wait. */
  | { kind: "out"; version: string; hours: number | null; waits: boolean };

export function updateBox(update: AutoUpdate, now = Date.now()): UpdateBox {
  const { run, launcher, version } = update;
  const seen = launcher?.latestSeen && newer(launcher.latestSeen, version) ? launcher.latestSeen : null;
  if (run?.state === "running") return { kind: "running", step: run.step, version: seen };
  if (update.restart) return { kind: "installed", version: update.restart };
  if (run?.state === "refused") return { kind: "refused", version: run.version };
  if (run && run.state !== "installed") return { kind: run.state };
  if (!seen) return { kind: "none" };
  if (launcher!.refused.some((r) => r.version === seen)) return { kind: "refused", version: seen };
  const at = launcher!.latestPublishedAt;
  const hours = at ? Math.max(0, Math.floor((now - Date.parse(at)) / 3_600_000)) : null;
  return { kind: "out", version: seen, hours, waits: hours === null || hours < launcher!.waitHours };
}

/** Asked again every second until it ends. */
export const updating = (update: AutoUpdate | null) => update?.run?.state === "running" || update?.run?.state === "busy";
