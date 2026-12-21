// The address of the page (F66-IA-09): view, sub-view and filters in the hash, «#/agents/map» or «#/findings?prio=P1».
// The browser's back and forward work without the server, and an address can be copied. Since F76 the inspector is a
// parameter of the view below it (F76-IA-03): «#/findings?prio=P1&inspect=finding:F66-IA-01».

export const VIEWS = ["workspace", "overview", "activity", "agents", "conversation", "decisions", "plan", "roadmap", "backlog", "kanban", "findings", "prototypes", "usage", "quality", "system"] as const;
export type View = (typeof VIEWS)[number];

/**
 * Groups of the sidebar (F76-IA-01, F76-UXW-01): Cowork (F81) between Session and Project, with the conversation and the
 * decision log. Since F80 Roadmap, Backlog and Kanban are views of their own in Project, and the groups open and close
 * as an accordion. Since F118 System is a button of the top bar, outside the groups.
 */
export const PROJECT_VIEWS = ["plan", "roadmap", "backlog", "kanban", "findings", "prototypes"] as const satisfies readonly View[];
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

// F140-06: the Workspace (the selector's «All projects») has its own three views, as sub-views of «#/workspace».
export const WORKSPACE_TABS = ["", "activity", "usage"] as const;

export const EVENT_KINDS = ["", "call", "report", "question"] as const;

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

/** One of the allowed values, or the first. */
export function pick<T extends string>(value: string | null, allowed: readonly T[]): T {
  return allowed.includes(value as T) ? (value as T) : allowed[0]!;
}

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
