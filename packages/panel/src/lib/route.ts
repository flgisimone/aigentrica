// The address of the page (F66-IA-09): view, sub-view and filters in the hash, «#/agents/map» or «#/findings?prio=P1».
// The browser's back and forward work without the server, and an address can be copied.

export const VIEWS = ["overview", "agents", "plan", "findings", "quality", "usage"] as const;
export type View = (typeof VIEWS)[number];

export const AGENT_TABS = ["timeline", "departments", "map", "subagents"] as const;
export type AgentTab = (typeof AGENT_TABS)[number];

export const USAGE_GROUPS = ["byDay", "byAgent", "byModel", "bySession"] as const;
export type UsageGroup = (typeof USAGE_GROUPS)[number];

export interface Route {
  view: View;
  sub: string;
  params: URLSearchParams;
}

const PATHS: Record<View, string> = { overview: "", agents: "agents", plan: "plan", findings: "findings", quality: "quality", usage: "usage" };

/** «#/agents/map?x=1» → agents, map, x=1. Unknown views lead to the overview; the old «#session» too. */
export function parseHash(hash: string): Route {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  const [name = "", sub = ""] = path.split("/");
  const view = (Object.keys(PATHS) as View[]).find((v) => PATHS[v] === name && name !== "") ?? "overview";
  return { view, sub, params: new URLSearchParams(query) };
}

export function href(view: View, sub = "", params: Record<string, string> = {}): string {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString();
  return `#/${[PATHS[view], sub].filter(Boolean).join("/")}${query ? `?${query}` : ""}`;
}

/** One of the allowed values, or the first. */
export function pick<T extends string>(value: string | null, allowed: readonly T[]): T {
  return allowed.includes(value as T) ? (value as T) : allowed[0]!;
}

/** Goes to an address of the page: the hashchange updates the route. */
export function navigate(hash: string): void {
  window.location.hash = hash;
}
