// Pure logic of the project's app in the Design Studio (F154-04, f154-design.md; from the Dev Room with F177): what the canvas shows, the state of the app
// from the panel's check, the address of a screen in «Compare» and the addresses saved in this browser. The rules of the
// address itself are the server's too (packages/mcp/src/app-frame.ts).
import { appAddress, type AppAddress, type AppCheck } from "../../../mcp/src/app-frame.ts";
import { DEVICES, versionFor, type Device, type Selection, type Version } from "./studio.ts";

export const CANVASES = ["prototype", "app", "compare"] as const;
export type CanvasMode = (typeof CANVASES)[number];

/** What the canvas shows: the address's choice if it can be used, else the prototypes (F177: it is the Design Studio's), else the app. */
export function canvasMode(param: string | undefined, can: { prototype: boolean; compare: boolean }): CanvasMode {
  if (param === "app" || (param === "compare" && can.compare)) return param;
  return can.prototype ? "prototype" : "app";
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

/** What the canvas shows for an address. `projects`: how many design projects, null while they are read. */
export function chooseCanvas(params: Readonly<Record<string, string>>, { versions, version }: Pick<Selection, "versions" | "version">, projects: number | null): CanvasChoice {
  const stored = versions.filter((v) => !v.toDo);
  const wanted = DEVICES.find((d) => d === params.device) ?? version?.device ?? "mobile";
  const beside = stored.find((v) => v.group.route === version?.group.route && v.device === wanted) ?? stored.find((v) => v.device === wanted);
  const reading = projects === null;
  const shows = canvasMode(params.canvas, { prototype: reading || projects > 0, compare: reading || beside !== undefined });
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

/** What the address takes for another device: the app alone shows any, the prototype needs a screen of the route; null without one. */
export function deviceChange(shows: CanvasMode, { versions, version }: Pick<Selection, "versions" | "version">, device: Device): Record<string, string> | null {
  if (shows === "app") return { device };
  const target = versionFor(version?.group, device);
  if (!target) return null;
  const stored = versions.some((v) => v.id === target.id && !v.toDo);
  return { screen: target.id, device, rev: "", compare: "", canvas: shows === "compare" && stored ? "compare" : "prototype" };
}

/** What the address takes for another view: the device chosen for the app stays if the route has it; only «Compare» may need the screen of another route. */
export function modeChange(next: CanvasMode, { wanted, beside, device }: CanvasChoice, version: Version | undefined): Record<string, string> {
  const target = { app: undefined, prototype: versionFor(version?.group, wanted) ?? version, compare: beside }[next];
  // The revision in view stays, unless the screen changes with the device.
  return { canvas: next, device: target?.device ?? device, ...(target && target.id !== version?.id ? { screen: target.id, rev: "", compare: "" } : {}) };
}

/** F177 (RQ9): the last screen looked at in a project, for «See the last view». Ids only: neither names nor content (f177-architettura.md §5). */
export interface LastView {
  /** Design project and screen; empty for the app of a project without prototypes. */
  design: string;
  screen: string;
  device: Device;
  canvas: CanvasMode;
}

/** The last views saved per project in the preferences; one edited by hand that breaks the shape is dropped. */
export function savedViews(raw: unknown): Record<string, LastView> {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([project, value]: [string, Partial<LastView> | null]) => {
      const { design, screen, device, canvas } = value ?? {};
      if (typeof design !== "string" || typeof screen !== "string") return [];
      return DEVICES.includes(device as Device) && CANVASES.includes(canvas as CanvasMode) ? [[project, { design, screen, device, canvas } as LastView]] : [];
    }),
  );
}

/** The address, or the last view, names a design project or a screen that is no longer there. */
export const viewGone = ({ project, gone }: Pick<Selection, "project" | "gone">, design: string | undefined): boolean => gone || Boolean(design && project?.id !== design);

/** What to remember of what the canvas shows; null while it shows nothing: no stored revision, no address for the app. */
export function lastView({ project, version, rev }: Pick<Selection, "project" | "version" | "rev">, { shows, device }: Pick<CanvasChoice, "shows" | "device">, connected: boolean): LastView | null {
  if (shows === "app" ? !connected : rev === undefined) return null;
  return { design: project?.id ?? "", screen: version?.id ?? "", device, canvas: shows };
}
