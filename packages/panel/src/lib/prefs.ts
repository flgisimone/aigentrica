// Preferences of this browser (F76-09, F76-13): language, theme, collapsed sidebar, reduced motion. They live in
// localStorage, never on the server; the theme and the motion are attributes of <html> that index.css reads.
import { useSyncExternalStore } from "react";
import { currentLang, setLang, type Lang } from "@/lib/i18n";
import type { AppAddress } from "../../../mcp/src/app-frame.ts";
import { savedApps, savedViews, type LastView } from "@/lib/app";
import { NO_WIDTHS, studioWidths, type ColumnWidths, type StudioView } from "@/lib/studio";

export type Theme = "dark" | "light" | "system";
export const THEMES: readonly Theme[] = ["dark", "light", "system"];

export interface Prefs {
  lang: Lang;
  theme: Theme;
  collapsed: boolean;
  /** F154: the sidebar in the Dev Room, collapsed unless the user opens it there (the user's choice, 2026-12-24). */
  devroomSidebar: boolean;
  reduceMotion: boolean;
  /** Sidebar groups the user closed (F80): the accordion keeps the others open. */
  closedGroups: string[];
  /** Widths of the studio's columns in px (F131-05), null for the default; clamped by the studio. F155-07: one pair per view. */
  studioWidths: Record<StudioView, ColumnWidths>;
  /** F155-06 (#69): projects whose GitHub link the user keeps on this computer without a keychain: a quiet line instead of the notice. */
  keptLinks: string[];
  /** F153-07 (F153-A11Y-02): xterm's screen reader mode in the terminals. */
  screenReader: boolean;
  /** F153-09: the notice of the first terminal has been read in this browser (f153-design.md §4). */
  termWarned: boolean;
  /** F153-14: height of the terminals in the Dev Room, in px (null for the default); maximised, in the place of the conversation (F177-10). */
  termHeight: number | null;
  termMax: boolean;
  /** F177-10: width of the questions beside the conversation, in px (null for the default). */
  devroomColumn: number | null;
  /** F177-13: width of the files beside the conversation and whether they are closed, from 1280 px. */
  devroomFiles: number | null;
  devroomFilesClosed: boolean;
  /** F154-04: where each project's app runs, by project id; only here, never read from the project's files (SEC-154-01). */
  apps: Record<string, AppAddress>;
  /** F177 (RQ9): what the Design Studio last showed, by project id. */
  lastViews: Record<string, LastView>;
}

const KEY = "aigentrica.panel.prefs";
/** The port of this page, which the project's app may never use (SEC-154-01); the server checks its own again. */
export const PANEL_PORT = Number(location.port);

const width = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
function read(): Omit<Prefs, "lang"> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
    return {
      theme: THEMES.includes(raw.theme as Theme) ? (raw.theme as Theme) : "system",
      collapsed: raw.collapsed === true,
      devroomSidebar: raw.devroomSidebar === true,
      reduceMotion: raw.reduceMotion === true,
      closedGroups: Array.isArray(raw.closedGroups) ? raw.closedGroups.filter((g): g is string => typeof g === "string") : [],
      studioWidths: studioWidths(raw.studioWidths),
      keptLinks: Array.isArray(raw.keptLinks) ? raw.keptLinks.filter((id): id is string => typeof id === "string") : [],
      screenReader: raw.screenReader === true,
      termWarned: raw.termWarned === true,
      termHeight: width(raw.termHeight),
      termMax: raw.termMax === true,
      devroomColumn: width(raw.devroomColumn),
      devroomFiles: width(raw.devroomFiles),
      devroomFilesClosed: raw.devroomFilesClosed === true,
      apps: savedApps(raw.apps, PANEL_PORT),
      lastViews: savedViews(raw.lastViews),
    };
  } catch {
    return { theme: "system", collapsed: false, devroomSidebar: false, reduceMotion: false, closedGroups: [], studioWidths: NO_WIDTHS, keptLinks: [], screenReader: false, termWarned: false, termHeight: null, termMax: false, devroomColumn: null, devroomFiles: null, devroomFilesClosed: false, apps: {}, lastViews: {} };
  }
}

let prefs: Prefs = { ...read(), lang: currentLang() };
const listeners = new Set<() => void>();
const light = window.matchMedia("(prefers-color-scheme: light)");
const reducedSystem = window.matchMedia("(prefers-reduced-motion: reduce)");

/** Motion off (F85): the system's choice or the panel's preference. CSS covers transitions; this is for script motion. */
export const motionReduced = (): boolean => prefs.reduceMotion || reducedSystem.matches;

/** «system» follows the operating system; dark when the system says nothing (the brand's theme). */
export const resolvedTheme = (theme: Theme): "dark" | "light" => (theme === "system" ? (light.matches ? "light" : "dark") : theme);

function apply(): void {
  const root = document.documentElement;
  root.dataset.theme = resolvedTheme(prefs.theme);
  root.style.colorScheme = root.dataset.theme;
  if (prefs.reduceMotion) root.dataset.motion = "reduce";
  else delete root.dataset.motion;
}

// ponytail: the theme is applied when the bundle runs, so a light-theme user can see the dark background for an instant;
// the CSP 'self' forbids the inline script that would avoid it. Revisit if the flash is reported.
apply();
light.addEventListener("change", () => {
  apply();
  for (const l of listeners) l();
});

export function setPrefs(change: Partial<Prefs>): void {
  if (change.lang && change.lang !== prefs.lang) setLang(change.lang);
  prefs = { ...prefs, ...change };
  const { lang: _lang, ...rest } = prefs;
  try {
    localStorage.setItem(KEY, JSON.stringify(rest));
  } catch {
    // ponytail: without storage (private mode) the preferences last until the page is reloaded.
  }
  apply();
  for (const l of listeners) l();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const usePrefs = (): Prefs => useSyncExternalStore(subscribe, () => prefs);
/** The preferences outside React (F153-07: a terminal created by the store). */
export const currentPrefs = (): Prefs => prefs;
