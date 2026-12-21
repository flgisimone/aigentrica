// What the parts of the Prototypes studio share: the texts, the device icons and the badges of the states.
import { Badge } from "@/components/ui/badge";
import { t } from "@/lib/i18n";
import { missingReason, projectState, type DesignProject, type Device } from "@/lib/studio";
import type { RevisionState, RouteGroup } from "../../../../mcp/src/design.ts";
import { MonitorIcon, SmartphoneIcon, TabletIcon } from "lucide-react";

type StudioTexts = typeof t.design.studio;
/** The studio texts of the language in use: read from `t` at every access, so a change of language shows at the next render (#55). */
export const S = new Proxy({} as StudioTexts, { get: (_, key) => t.design.studio[key as keyof StudioTexts] });
export const ICON = { mobile: SmartphoneIcon, tablet: TabletIcon, desktop: MonitorIcon } as const;
export const deviceName = (d: Device) => t.design.devices[d];

/** Why the route has no version for a device, in words (F131-UX-01). */
export function missingText(group: RouteGroup | undefined, d: Device): string {
  const reason = missingReason(group, d);
  return reason === "all" ? S.deviceMissingAll : reason === "mobile" ? S.deviceMissingMobile : S.deviceMissing(deviceName(d).toLowerCase());
}

const TONE: Record<RevisionState, string> = {
  generated: "",
  // Opaque fills: on a selected row (bg-accent) a translucent one fell below 4.5:1 in the light theme (F131-07).
  in_review: "border-warn/40 bg-[color-mix(in_oklab,var(--warn)_10%,var(--background))] text-warn",
  approved: "border-ok/40 bg-[color-mix(in_oklab,var(--ok)_10%,var(--background))] text-ok",
  rejected: "border-destructive/40 bg-[color-mix(in_oklab,var(--destructive)_10%,var(--background))] text-destructive",
  superseded: "text-muted-foreground",
};

export function StateBadge({ state }: { state: RevisionState | "toDo" }) {
  return (
    <Badge variant="outline" className={state === "toDo" ? "" : TONE[state]}>
      {state === "toDo" ? t.design.toDo : t.design.states[state]}
    </Badge>
  );
}

/** A project's state has its own words (a project is «approved» when all its screens are). */
export function ProjectBadge({ view }: { view: DesignProject }) {
  const state = projectState(view);
  return (
    <Badge variant="outline" className={state === "draft" ? "" : TONE[state]}>
      {t.design.projectStates[state === "generated" ? "working" : state]}
    </Badge>
  );
}
