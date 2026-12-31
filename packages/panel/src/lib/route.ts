// The address of the page (F66-IA-09): view, sub-view and filters in the hash, «#/agents/map» or «#/findings?prio=P1».
// The browser's back and forward work without the server, and an address can be copied. Since F76 the inspector is a
// parameter of the view below it (F76-IA-03): «#/findings?prio=P1&inspect=finding:F66-IA-01».
import type { PanelQuestion } from "./model.ts";

export const VIEWS = ["workspace", "overview", "activity", "agents", "conversation", "decisions", "plan", "roadmap", "backlog", "kanban", "findings", "prototypes", "devroom", "usage", "quality", "system"] as const;
export type View = (typeof VIEWS)[number];

/**
 * Groups of the sidebar (F76-IA-01, F76-UXW-01): Cowork (F81) between Session and Project, with the conversation and the
 * decision log. Since F80 Roadmap, Backlog and Kanban are views of their own in Project, and the groups open and close
 * as an accordion. Since F118 System is a button of the top bar, outside the groups.
 */
// F153-09: the Dev Room takes the Design Studio's place; the studio opens from it, in a panel over the window.
export const PROJECT_VIEWS = ["plan", "roadmap", "backlog", "kanban", "findings", "devroom"] as const satisfies readonly View[];
export const GROUPS = [
  { id: "session", views: ["overview", "activity", "agents"] },
  { id: "cowork", views: ["conversation", "decisions"] },
  { id: "project", views: PROJECT_VIEWS },
] as const satisfies readonly { id: string; views: readonly View[] }[];
/** F145-17: buttons of the top bar, beside System; on a phone, where the bar has no room, they stay in the menu. */
export const TOP_VIEWS = ["usage", "quality"] as const satisfies readonly View[];
export type Group = (typeof GROUPS)[number]["id"];

/** The sidebar group of a view; null for the views of the top bar: System (F118), Usage and Measurements. */
export const groupOf = (view: View): Group | null => GROUPS.find((g) => (g.views as readonly View[]).includes(view))?.id ?? null;

// F145-16: the graph first, so it is what «#/agents» opens; «map» is the graph since F77, the address of F52 stays.
// «#/agents/departments» (until 1.13) leads to the directory with the «used in session» filter.
export const AGENT_TABS = ["map", "directory", "timeline", "subagents"] as const;
export type AgentTab = (typeof AGENT_TABS)[number];

export const USAGE_GROUPS = ["byDay", "byAgent", "byModel", "bySession"] as const;
export type UsageGroup = (typeof USAGE_GROUPS)[number];

// F140-06: the Workspace (the selector's «All projects») has its own pages, as sub-views of «#/workspace»; F161-23: «settings»,
// the common settings of every project; F177: «add», «Add project». F168 (R64): the old «activity» and «usage» of every
// project lead to the first.
export const WORKSPACE_TABS = ["", "add", "settings"] as const;
export type WorkspaceTab = (typeof WORKSPACE_TABS)[number];
export const workspaceTab = (sub: string): WorkspaceTab => pick(sub, WORKSPACE_TABS);

/** The sections of «Common settings» (F177, RQ6), in the order of the page. */
export const SETTINGS_SECTIONS = ["browser", "update", "panel", "config", "projects", "rules"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];
/** Where a link into «Common settings» leads: a section, or «What's new», opened. */
export type SettingsTarget = SettingsSection | "news";
export const settingsHref = (section: SettingsTarget): string => href("workspace", "settings", { section });

export const EVENT_KINDS = ["", "call", "report", "question"] as const;

// F148-02 (#147): Activity has two tabs, the live stream («#/activity») and the earlier sessions («#/activity/past»).
export const ACTIVITY_TABS = ["", "past"] as const;
export type ActivityTab = (typeof ACTIVITY_TABS)[number];
/** The tab of a sub-view; a project whose folder is gone has no live stream, so it opens on the earlier sessions (§1.7). */
export const activityTab = (sub: string, missing = false): ActivityTab => (missing ? "past" : pick(sub, ACTIVITY_TABS));

/** F148-02 (#147): where the sidebar's Workspace item leads back to: the last project chosen, if still in the registry,
 *  else the only one; null when there is none to choose for the user. */
export function backProject<P extends { id: string }>(projects: readonly P[], last: string): P | null {
  return projects.find((p) => p.id === last) ?? (projects.length === 1 ? projects[0]! : null);
}

export interface Route {
  view: View;
  sub: string;
  params: URLSearchParams;
}

// The paths of 1.12 stay valid: «#/» is Operations (the old Overview), the others are unchanged.
const PATHS: Record<View, string> = {
  workspace: "workspace",
  overview: "",
  activity: "activity",
  agents: "agents",
  conversation: "conversation",
  decisions: "decisions",
  plan: "plan",
  roadmap: "roadmap",
  backlog: "backlog",
  kanban: "kanban",
  findings: "findings",
  prototypes: "prototypes",
  devroom: "devroom",
  usage: "usage",
  quality: "quality",
  system: "system",
};

/** «#/agents/map?x=1» → agents, map, x=1. Unknown views lead to Operations; the old «#session» too. */
export function parseHash(hash: string): Route {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  const [name = "", sub = ""] = path.split("/");
  const view = (Object.keys(PATHS) as View[]).find((v) => PATHS[v] === name && name !== "") ?? "overview";
  return { view, sub, params: new URLSearchParams(query) };
}

// F140-IA-03: the project of the address, set by the page at every render, so every internal link keeps it in one point.
let project = "";
export const setProject = (id: string): void => {
  project = id;
};
export const currentProject = (): string => project;

/** The address of a view; it keeps the current project unless `params.project` changes it. The Workspace ignores it. */
export function href(view: View, sub = "", params: Record<string, string> = {}): string {
  const all = view === "workspace" ? params : { project, ...params };
  const query = new URLSearchParams(Object.entries(all).filter(([, v]) => v !== "")).toString();
  return `#/${[PATHS[view], sub].filter(Boolean).join("/")}${query ? `?${query}` : ""}`;
}

/** «New project», a tab of «Add project» (F177). */
export const newProjectHref = (): string => href("workspace", "add", { tab: "new" });

/** The address of the Design Studio over the Dev Room, at full window («studio=1»), with its selection. */
export const studioHref = (params: Record<string, string> = {}): string => href("devroom", "", { studio: "1", ...params, preview: "" });

/** The studio on a request: its tab, its form and, for a review, its screen, always on the prototype. */
export function requestHref({ id, design: d }: PanelQuestion): string {
  return studioHref({ tab: "approve", ask: id, ...(d && { design: d.project }), ...(d?.action === "review" && { screen: d.screen, rev: String(d.revision) }) });
}

/** The last view over the Dev Room (F177, RQ9; the address is the full-view preview's of F169); never together with the studio. */
export const previewHref = (route: Route): string => href("devroom", "", { ...Object.fromEntries(route.params), studio: "", preview: "1" });
export const withoutPreview = (route: Route): string => href("devroom", route.sub, { ...Object.fromEntries(route.params), preview: "" });
export const studioOpen = ({ view, params }: Route): boolean => view === "devroom" && params.get("studio") === "1";
export const previewOpen = (route: Route): boolean => route.view === "devroom" && route.params.get("preview") === "1" && !studioOpen(route);

/**
 * F153-14: a link of the studio's selection (design, screen, rev…) keeps the studio open, and does not open it by itself.
 */
export const studioLink = (params: Record<string, string> = {}): string =>
  href("devroom", "", { studio: new URLSearchParams(location.hash.split("?")[1] ?? "").get("studio") === "1" ? "1" : "", ...params });

/** The Dev Room's address with the full-window studio closed: the selection stays, for the next opening. */
export function withoutStudio(route: Route): string {
  const params = Object.fromEntries(route.params);
  delete params.studio;
  return href("devroom", route.sub, params);
}

/** F153-09 (F152-IA-04): «#/prototypes?…» (the studio's address until F153) is the studio over the Dev Room, for ever; null for any other address. */
export function studioAlias(hash: string): string | null {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  if (path.split("/")[0] !== "prototypes") return null;
  const params = new URLSearchParams(query);
  params.delete("studio");
  const rest = params.toString();
  return `#/devroom?studio=1${rest ? `&${rest}` : ""}`;
}

/** F177 (RQ6): what System had for every project is in «Common settings»: its old addresses, without a project or on
 *  «What's new», lead there; null for any other address. */
export function systemAlias(hash: string): string | null {
  const { view, params } = parseHash(hash);
  if (view !== "system") return null;
  if (params.get("news") === "1") return settingsHref("news");
  return params.get("project") ? null : href("workspace", "settings");
}

/** F177: the «New project» Dev Room of F161 is the «Add project» page now; null for any other address. */
export function newProjectAlias(hash: string): string | null {
  const { view, params } = parseHash(hash);
  return view === "devroom" && params.get("new") === "1" && !params.get("project") ? newProjectHref() : null;
}

/** The page of an address: a view, and in the Workspace each of its pages. The title takes the focus when it changes. */
export const pageOf = ({ view, sub }: Pick<Route, "view" | "sub">): string => (view === "workspace" ? `workspace/${workspaceTab(sub)}` : view);

/** The views offered by the search: the Workspace never leads to the settings of one project (F177, RQ6). */
export const searchViews = (from: View): readonly View[] => (from === "workspace" ? VIEWS.filter((v) => v !== "system") : VIEWS);

/** One of the allowed values, or the first. */
export function pick<T extends string>(value: string | null, allowed: readonly T[]): T {
  return allowed.includes(value as T) ? (value as T) : allowed[0]!;
}

/** A filter's value from the address: one of its options, or "" («All») for any other, such as the «base-ui-…» ids saved before F167 (R3). */
export const pickOrAll = (value: string | null, options: readonly string[]): string => pick(value, ["", ...options]);

/** The tab of the Agents page for a sub-view: the graph without one, the directory for the old «departments». */
export const agentTab = (sub: string): AgentTab => pick(sub === "departments" ? "directory" : sub, AGENT_TABS);

/** Goes to an address of the page: the hashchange updates the route. */
export function navigate(hash: string): void {
  window.location.hash = hash;
}

/**
 * What the inspector shows (F76-03): an agent, one call («AISA-02@<time>»), a phase, a backlog task, a finding
 * («source~id», F78) or a measurement of eval («date~case~agent», F78-06).
 */
export const INSPECT_KINDS = ["agent", "call", "phase", "task", "finding", "eval"] as const;
export type InspectKind = (typeof INSPECT_KINDS)[number];
export interface Inspect {
  kind: InspectKind;
  id: string;
}

export function parseInspect(value: string | null): Inspect | null {
  const match = /^([a-z]+):(.+)$/.exec(value ?? "");
  if (!match || !INSPECT_KINDS.includes(match[1] as InspectKind)) return null;
  return { kind: match[1] as InspectKind, id: match[2]! };
}

/** The current address with the inspector open on `target`, or closed with null; the view and its filters stay. */
export function withInspect(route: Route, target: Inspect | null): string {
  const params = Object.fromEntries(route.params);
  if (target) params.inspect = `${target.kind}:${target.id}`;
  else delete params.inspect;
  return href(route.view, route.sub, params);
}
