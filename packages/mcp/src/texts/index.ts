// Server language (F32): --lang, then «lang» in ~/.aigentrica/config.json, then the system language. Italian if it is
// it, otherwise English. A process has a single language: T is a live binding that setLang replaces at startup.
import type { Lang } from "../../../catalog/src/index.ts";
import { en } from "./en.ts";
import { it, type Texts } from "./it.ts";

export type { Lang } from "../../../catalog/src/index.ts";
export type { Texts } from "./it.ts";

export const TEXTS: Record<Lang, Texts> = { it, en };

// ponytail: before setLang Italian applies, as before F32, so the module tests do not depend on the system.
export let T: Texts = it;
export let lang: Lang = "it";

export function setLang(value: Lang): void {
  lang = value;
  T = TEXTS[value];
}

export const isLang = (value: unknown): value is Lang => value === "it" || value === "en";

// F33: the site has the legal notes in /it/note-legali and /en/legal, with translated anchors (aigentrica-site, src/i18n/config.ts).
const LEGAL_ANCHORS = { valutazioni: "ratings", consumo: "usage", misure: "measurements", progetti: "projects" } as const;

/** The site's legal notes in the server language, at the `anchor` section. */
export function legalUrl(anchor: keyof typeof LEGAL_ANCHORS): string {
  const site = "https://aigentrica.it";
  return lang === "en" ? `${site}/en/legal#${LEGAL_ANCHORS[anchor]}` : `${site}/it/note-legali#${anchor}`;
}

/**
 * The system language: LC_ALL, LC_MESSAGES and LANG (Mac, Linux), then the Intl locale (Windows too, where those
 * variables are usually missing). «it», «it_IT.UTF-8» or «it-CH» → Italian; everything else, «C» included, → English.
 */
export function systemLang(env: NodeJS.ProcessEnv = process.env, locale = Intl.DateTimeFormat().resolvedOptions().locale): Lang {
  const value = [env.LC_ALL, env.LC_MESSAGES, env.LANG].find((v) => v !== undefined && v !== "") ?? locale;
  return /^it(?:[_.@-]|$)/i.test(value) ? "it" : "en";
}

/** The chosen language: flag, then saved file (empty counts as missing), then system. */
export function chooseLang(flag: Lang | undefined, saved: string | undefined, system: () => Lang = systemLang): Lang {
  return flag ?? (isLang(saved) ? saved : system());
}
