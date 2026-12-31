// Pure logic of the Prototypes studio (F145-09): what the address selects, the revision that stays in view when a new
// one arrives, and the geometry of the canvas. No React and no browser, so `node --test` checks it; the view
// (views/prototypes.tsx) only draws what this returns.
import type { Design, DesignView, RevisionState, RouteGroup } from "../../../mcp/src/design.ts";
import type { PanelQuestion } from "./model.ts";

export type DesignProject = Extract<DesignView, { design: Design }>;
export type Screen = Design["screens"][string];
export type Device = Screen["device"];
export type Version = RouteGroup["versions"][number] & { group: RouteGroup };
export type CompareMode = "side" | "stack";
export type Column = "layers" | "inspector";
export interface Point {
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}

/** Mobile first (F131-02): the order of the selector and of the versions in Layers. */
export const DEVICES: readonly Device[] = ["mobile", "tablet", "desktop"];
/** The frame of each device at its real size (F131-05 structure): width, height, corner radius in px. */
export const FRAME: Record<Device, Size & { r: number }> = { mobile: { w: 390, h: 844, r: 24 }, tablet: { w: 820, h: 1180, r: 16 }, desktop: { w: 1440, h: 900, r: 8 } };
export const TABS = ["approve", "revisions", "compare", "brief"] as const;
type Tab = (typeof TABS)[number];
export const LABEL = 24; // the label above a frame, in screen px
export const GAP = 48; // between the two frames of a comparison
export const CANVAS_MIN = 360;
/** F155-07: the Dev Room and the Design Studio keep their own column widths. The Dev Room has no column since F177-08; F177-13 gives it the files. */
export type StudioView = "devroom" | "studio";
export interface ColumnWidths {
  layers: number | null;
  inspector: number | null;
}
type Range = { def: number; min: number; max: number };
/** F155-07 (#70), F154-04 (CR-154-03, f154-design.md §1): the Dev Room has a left column only. */
const COLUMNS: Record<StudioView, { layers: Range; inspector?: Range }> = {
  devroom: { layers: { def: 280, min: 240, max: 360 } },
  studio: { layers: { def: 320, min: 200, max: 400 }, inspector: { def: 320, min: 260, max: 480 } },
};
/** A column the view does not have takes no room. */
const rangeOf = (view: StudioView, column: Column): Range => COLUMNS[view][column] ?? { def: 0, min: 0, max: 0 };
const LEVELS = [25, 50, 75, 100, 150, 200];
/** F155-08: the zoom's range, of the buttons, the wheel and the address; «Fit» may go below. */
export const ZOOM_MIN = 25;
export const ZOOM_MAX = 200;
const MARGIN = 32; // around the stage when it fits

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/* ---------------------------------------------------------------- States */

/** The project's state from its screens: draft without any stored, approved when every screen, plan's included, has an approved revision. */
export function projectState(view: DesignProject): "draft" | "generated" | "in_review" | "approved" {
  const stored = Object.values(view.design.screens);
  if (stored.length === 0) return "draft";
  if (stored.some((s) => s.revisions.some((r) => r.state === "in_review"))) return "in_review";
  const all = view.routes.flatMap((g) => g.versions);
  if (all.every((v) => view.design.screens[v.id]?.revisions.some((r) => r.state === "approved"))) return "approved";
  return "generated";
}

/** The revision a screen shows first: the approved one, else the last. */
export const currentRevision = (screen: Screen) => screen.revisions.find((r) => r.state === "approved") ?? screen.revisions.at(-1);

export function stateOf(view: DesignProject, id: string): RevisionState | "toDo" {
  const screen = view.design.screens[id];
  return (screen && currentRevision(screen)?.state) ?? "toDo";
}

/** F153-09: a screen whose last revision waits for the user's review, for the Dev Room's strip. */
export interface Review {
  design: string;
  screen: string;
  name: string;
  n: number;
}

/** The screens of every readable design project whose last revision is «in_review», in the order of design.json. */
export function pendingReviews(list: readonly DesignView[]): Review[] {
  return list.flatMap((v) =>
    "design" in v
      ? Object.entries(v.design.screens).flatMap(([screen, s]) => {
          const last = s.revisions.at(-1);
          return last?.state === "in_review" ? [{ design: v.id, screen, name: s.name, n: last.n }] : [];
        })
      : [],
  );
}

/* ---------------------------------------------------------------- Requests (F169-03) */

type Request = Pick<PanelQuestion, "id" | "design">;

/** The request open in «To approve»: the one of the address (?ask=), else the oldest; «none» when the user closed it. */
export const openRequest = <Q extends Request>(requests: readonly Q[], ask: string | undefined): Q | undefined => (ask === "none" ? undefined : (requests.find((q) => q.id === ask) ?? requests[0]));

/** The screen and revision a request asks to approve; null for the others and for one no longer in design/. */
export function reviewOf(list: readonly DesignView[], { design }: Request): (Review & { device: Device }) | null {
  if (design?.action !== "review") return null;
  const view = list.find((v) => v.id === design.project);
  // Its own screens only: «constructor» is a valid id too (SEC-169-01).
  const screen = view && "design" in view && Object.hasOwn(view.design.screens, design.screen) ? view.design.screens[design.screen] : undefined;
  if (!screen?.revisions.some((r) => r.n === design.revision)) return null;
  return { design: design.project, screen: design.screen, name: screen.name, n: design.revision, device: screen.device };
}

export const reviewKey = (r: Pick<Review, "design" | "screen" | "n">): string => `${r.design}/${r.screen}/${r.n}`;

/**
 * The revisions «in_review» that no agent is waiting for: the request expired or its session ended. `decided` are those
 * answered in this page, until their session writes design.json.
 * `ponytail:` with a request of a session older than 2.25.0, which does not say its screen, none is called expired.
 */
export function expiredReviews(list: readonly DesignView[], requests: readonly Request[], decided: readonly string[]): Review[] {
  if (requests.some((q) => !q.design)) return [];
  const waiting = new Set([...decided, ...requests.flatMap(({ design: d }) => (d?.action === "review" ? [reviewKey({ design: d.project, screen: d.screen, n: d.revision })] : []))]);
  return pendingReviews(list).filter((r) => !waiting.has(reviewKey(r)));
}

/* ---------------------------------------------------------------- Selection */

/** The revision in view of a screen, with the latest one known when it was chosen. */
export interface Held {
  id: string;
  latest: number;
  rev: number;
}

export interface Selection {
  project: DesignView | undefined;
  /** The project when its design.json is readable. */
  view: DesignProject | undefined;
  versions: Version[];
  version: Version | undefined;
  /** The stored screen of the version; none when it is still to do. */
  screen: Screen | undefined;
  rev: number | undefined;
  /** The other revisions, and the one to compare with: the address's, else the one before, else the first. */
  others: number[];
  compare: number | undefined;
  tab: Tab;
  comparing: boolean;
  /** The address names a screen that is no longer there. */
  gone: boolean;
}

/** The one of `numbers` the address names, if any. */
const named = (numbers: number[], param: string | undefined) => numbers.find((n) => n === Number(param));

/**
 * What the address shows: project → route → version (device) → revision. What it does not name, or names wrongly, falls
 * back to the first; the revision in view stays `held` when a new one arrives (F131-01 flows). `design` names the design
 * project, `project` is the registry's (F140-09).
 */
export function select(list: DesignView[], params: Readonly<Record<string, string>>, held: Held | null): Selection {
  const project = list.find((v) => v.id === params.design) ?? list[0];
  const view = project && "design" in project ? project : undefined;
  const versions = view ? view.routes.flatMap((group) => group.versions.map((v) => ({ ...v, group }))) : [];
  const chosen = versions.find((v) => v.id === params.screen);
  const version = chosen ?? (params.device ? versions.find((v) => v.device === params.device) : undefined) ?? versions[0];
  const screen = view && version ? view.design.screens[version.id] : undefined;
  const numbers = screen?.revisions.map((r) => r.n) ?? [];
  const kept = held && held.id === version?.id ? numbers.find((n) => n === held.rev) : undefined;
  const rev = named(numbers, params.rev) ?? kept ?? (screen && currentRevision(screen)?.n);
  const others = numbers.filter((n) => n !== rev);
  const compare = named(others, params.compare) ?? others.filter((n) => n < (rev ?? 0)).at(-1) ?? others[0];
  const tab = TABS.find((k) => k === (params.tab ?? (view && versions.length === 0 ? "brief" : ""))) ?? "revisions";
  return { project, view, versions, version, screen, rev, others, compare, tab, comparing: tab === "compare" && rev !== undefined && compare !== undefined, gone: Boolean(view && params.screen && !chosen) };
}

/**
 * The revision to hold after a render, null when nothing changed. `arrived` is the new revision of the screen already
 * in view: a notice says it is there, and the one shown stays until «Show» or another choice.
 */
export function hold(held: Held | null, { version, screen, rev }: Pick<Selection, "version" | "screen" | "rev">): { held: Held; arrived: { id: string; name: string; n: number } | null } | null {
  const latest = screen?.revisions.at(-1)?.n;
  if (!version || !screen || latest === undefined || rev === undefined) return null;
  const same = held?.id === version.id;
  if (same && held.latest === latest) return null;
  return { held: { id: version.id, latest, rev }, arrived: same && latest > held.latest ? { id: version.id, name: screen.name, n: latest } : null };
}

/** The version of a route for a device. */
export const versionFor = (group: RouteGroup | undefined, device: Device) => group?.versions.find((v) => v.device === device);

/** Why a route has no version for a device (F131-UX-01): nothing generated yet, the mobile one missing, or this one. */
export function missingReason(group: RouteGroup | undefined, device: Device): "all" | "mobile" | "device" {
  if (!group || group.versions.every((v) => v.toDo)) return "all";
  return device === "mobile" ? "mobile" : "device";
}

/* ---------------------------------------------------------------- Canvas */

/** The size of what the canvas shows at 100%: one frame, or the two of a comparison. */
export function stageSize(device: Device, comparison: CompareMode | null): Size {
  const { w, h } = FRAME[device];
  if (comparison === "side") return { w: w * 2 + GAP, h };
  if (comparison === "stack") return { w, h: h * 2 + GAP };
  return { w, h };
}

/** The scale that fits the stage in the canvas, never above 100%; 1 until the canvas is measured. */
export function fitScale(canvas: Size, device: Device, comparison: CompareMode | null): number {
  if (!canvas.w) return 1;
  const stage = stageSize(device, comparison);
  // The labels stay LABEL px on screen: in a stack the gap leaves room for the second one at any zoom.
  const labels = LABEL * (comparison === "stack" ? 2 : 1);
  return clamp(Math.min((canvas.w - MARGIN * 2) / stage.w, (canvas.h - MARGIN * 2 - labels) / stage.h), 0.05, 1);
}

/** The scale of the address (?zoom=, a percentage from ZOOM_MIN to ZOOM_MAX), else the fitted one. */
export function scaleOf(zoom: string | undefined, fit: number): number {
  const manual = Number(zoom);
  return zoom && manual >= ZOOM_MIN && manual <= ZOOM_MAX ? manual / 100 : fit;
}

/** The next zoom level above or below a percentage; undefined at the end of the range. */
export const levelAbove = (percent: number) => LEVELS.find((l) => l > percent);
export const levelBelow = (percent: number) => LEVELS.findLast((l) => l < percent);

/** Ctrl/⌘ + wheel: proportional to the movement, within the levels' range. */
export const wheelZoom = (percent: number, deltaY: number) => clamp(percent * Math.exp(-deltaY * 0.002), ZOOM_MIN, ZOOM_MAX);

/** How far an arrow key moves the view, ×4 with Shift; undefined for the other keys. */
export function arrowPan(key: string, shift: boolean): Point | undefined {
  const step = shift ? 128 : 32;
  if (key === "ArrowLeft") return { x: step, y: 0 };
  if (key === "ArrowRight") return { x: -step, y: 0 };
  if (key === "ArrowUp") return { x: 0, y: step };
  if (key === "ArrowDown") return { x: 0, y: -step };
  return undefined;
}

/* ---------------------------------------------------------------- Columns */

/** The stored width of a column, clamped to its range: a hand-edited value cannot break the layout. */
export const columnWidth = (view: StudioView, column: Column, stored: number | null) => {
  const { def, min, max } = rangeOf(view, column);
  return clamp(stored ?? def, min, max);
};

/** The range of a column that leaves the canvas its minimum width next to the other column. */
export const columnRange = (view: StudioView, column: Column, other: number, page: number) => {
  const range = rangeOf(view, column);
  return { ...range, max: Math.min(range.max, page - other - CANVAS_MIN) };
};

/**
 * F155-09: the widths shown in a room of `room` px (the view, not the window): the saved ones, narrowed when the canvas
 * would get less than CANVAS_MIN, the right column first, never below their minimum. A wider room gives them back.
 */
export function fitColumns(view: StudioView, widths: { layers: number; inspector: number }, room: number) {
  const over = (layers: number, inspector: number) => Math.max(0, layers + inspector + CANVAS_MIN - room);
  const inspector = Math.max(rangeOf(view, "inspector").min, widths.inspector - over(widths.layers, widths.inspector));
  return { layers: Math.max(rangeOf(view, "layers").min, widths.layers - over(widths.layers, inspector)), inspector };
}

const width = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const pair = (value: Partial<ColumnWidths> | undefined): ColumnWidths => ({ layers: width(value?.layers), inspector: width(value?.inspector) });
export const NO_WIDTHS: Record<StudioView, ColumnWidths> = { devroom: { layers: null, inspector: null }, studio: { layers: null, inspector: null } };

/** F155-07: the saved widths; the pair saved by 2.15.0 ({ layers, inspector }) stays the full-window studio's, the Dev Room starts from its defaults. */
export function studioWidths(raw: unknown): Record<StudioView, ColumnWidths> {
  if (!raw || typeof raw !== "object") return NO_WIDTHS;
  const r = raw as Partial<Record<StudioView, Partial<ColumnWidths>>> & Partial<ColumnWidths>;
  if ("studio" in r || "devroom" in r) return { devroom: pair(r.devroom), studio: pair(r.studio) };
  return { devroom: NO_WIDTHS.devroom, studio: pair(r) };
}
