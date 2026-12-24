// Pure logic of the project's app in the Dev Room (F154-04, f154-design.md): what the canvas shows, the state of the app
// from the panel's check, the address of a screen in «Compare» and the addresses saved in this browser. The rules of the
// address itself are the server's too (packages/mcp/src/app-frame.ts).
import { appAddress, type AppAddress, type AppCheck } from "../../../mcp/src/app-frame.ts";
import { DEVICES, type Device, type Selection, type Version } from "./studio.ts";

export const CANVASES = ["prototype", "app", "compare"] as const;
export type CanvasMode = (typeof CANVASES)[number];

/** What the canvas shows (§1): the address's choice if it can be used, else the app with a saved port, else the prototypes. */
export function canvasMode(param: string | undefined, can: { app: boolean; prototype: boolean; compare: boolean }): CanvasMode {
  if (param === "app" || (param === "prototype" && can.prototype) || (param === "compare" && can.compare)) return param;
  return can.app || !can.prototype ? "app" : "prototype";
}

export interface CanvasChoice {
  shows: CanvasMode;
  /** The one device of the whole canvas: any for the app alone, else the prototype's. */
  device: Device;
  /** The screen for a prototype beside the app on that device: the route's, else the first; none if none is stored. */
  beside: Version | undefined;
  /** Why a view cannot be used; nothing until the prototypes are read. */
  blocked: Partial<Record<CanvasMode, "noPrototypes" | "noScreen">>;
  /** The device the address asks, which `blocked` is about. */
  wanted: Device;
}

/** What the Dev Room's canvas shows for an address. `projects`: how many design projects, null while they are read. */
export function chooseCanvas(params: Readonly<Record<string, string>>, { versions, version }: Pick<Selection, "versions" | "version">, projects: number | null, hasApp: boolean): CanvasChoice {
  const stored = versions.filter((v) => !v.toDo);
  const wanted = DEVICES.find((d) => d === params.device) ?? version?.device ?? "mobile";
  const beside = stored.find((v) => v.group.route === version?.group.route && v.device === wanted) ?? stored.find((v) => v.device === wanted);
  const reading = projects === null;
  const shows = canvasMode(params.canvas, { app: hasApp, prototype: reading || projects > 0, compare: reading || beside !== undefined });
  return {
    shows,
    device: shows === "app" ? wanted : (version?.device ?? "mobile"),
    beside,
    blocked: { ...(projects === 0 && { prototype: "noPrototypes" }), ...(!reading && !beside && { compare: stored.length === 0 ? "noPrototypes" : "noScreen" }) },
    wanted,
  };
}

/** The states of §3; «checking» is only what the badge says meanwhile, so it is not one of a finished check. */
export type AppState = "none" | "unreachable" | "forbidden" | "redirect" | "signin" | "ready";

/** The state of the app from the last check: none without an address, undefined before the first answer. */
export function appState(address: AppAddress | undefined, check: AppCheck | undefined): AppState | undefined {
  if (!address) return "none";
  if (!check) return undefined;
  if (!check.reachable) return "unreachable";
  if (check.frame === "no") return "forbidden";
  if (check.status >= 300 && check.status < 400) return "redirect";
  return check.status === 401 || check.status === 403 ? "signin" : "ready";
}

/** The states in which the frame is loaded; in the others the browser would show an error of its own. */
export const appShown = (state: AppState | undefined): boolean => state === "ready" || state === "redirect" || state === "signin";

/**
 * The app on the route of a prototype's screen: the address written plus the route. A route with a variable part («[id]»,
 * «:id», «*») has no address, so the app stays on the one written.
 */
export function onRoute(address: AppAddress, route: string | null | undefined, panelPort: number): AppAddress {
  if (!route || route === "/" || !route.startsWith("/") || /[[\]{}*]|\/:/.test(route)) return address;
  const base = address.path.split(/[?#]/, 1)[0]!.replace(/\/$/, "");
  return appAddress(address.port, base + route, address.https, panelPort) ?? address;
}

/** «localhost:3000/app», as the labels write it. */
export const appLabel = ({ port, path }: AppAddress): string => `localhost:${port}${path === "/" ? "" : path}`;

/** The addresses saved per project in the preferences; one edited by hand that breaks the rules (SEC-154-01) is dropped. */
export function savedApps(raw: unknown, panelPort: number): Record<string, AppAddress> {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([project, value]: [string, Partial<AppAddress> | null]) => {
      const address = appAddress(value?.port, value?.path, value?.https, panelPort);
      return address ? [[project, address]] : [];
    }),
  );
}
