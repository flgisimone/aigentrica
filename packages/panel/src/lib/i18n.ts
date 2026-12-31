// The language of the panel's texts (F76-13): the browser's choice if there is one, otherwise the server's, which it
// writes in <html lang> (F32). Changing it changes only the panel's texts: the server stays in its language, and roles,
// tasks, reports, plan and findings stay in the language they are written in.
import { en } from "@/texts/en";
import { it } from "@/texts/it";

export type Lang = "it" | "en";
export const LANGS: readonly Lang[] = ["it", "en"];

/** The language of the server, read once before the browser's choice changes <html lang>. */
export const serverLang: Lang = document.documentElement.lang === "it" ? "it" : "en";

const LANG_KEY = "aigentrica.panel.lang";
const stored = (() => {
  try {
    return localStorage.getItem(LANG_KEY);
  } catch {
    return null;
  }
})();

/** A live ES binding: modules that import `t` read the new texts after setLang, at their next render. */
export let t = stored === "it" ? it : stored === "en" ? en : serverLang === "it" ? it : en;
document.documentElement.lang = t === it ? "it" : "en";

export const currentLang = (): Lang => (t === it ? "it" : "en");

/** Sets the language of the texts and remembers it in this browser; the caller re-renders the page. */
export function setLang(lang: Lang): void {
  t = lang === "it" ? it : en;
  document.documentElement.lang = lang;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // ponytail: without storage (private mode) the choice lasts until the page is reloaded.
  }
}

export const num = (n: number) => n.toLocaleString(t.locale);
export const time = (iso: string | Date) => new Date(iso).toLocaleTimeString(t.locale, { hour: "2-digit", minute: "2-digit" });
export const date = (iso: string) => new Date(iso).toLocaleDateString(t.locale);
/** A moment in a list (F177-10): the time today, then «yesterday», the weekday within a week, the date. */
export function when(iso: string, now = new Date()): string {
  const midnight = (d: Date) => new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(new Date(iso))) / 86_400_000);
  if (days <= 0) return time(iso);
  if (days === 1) return new Intl.RelativeTimeFormat(t.locale, { numeric: "auto" }).format(-1, "day");
  return days < 7 ? new Date(iso).toLocaleDateString(t.locale, { weekday: "long" }) : date(iso);
}
/** A calendar day YYYY-MM-DD (a token's expiry, UTC as the server counts it): «20 marzo 2027» (CANOPUS-03). */
export const day = (ymd: string) => new Date(ymd).toLocaleDateString(t.locale, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
/** «shop, blog and docs», in the language of the texts. */
export const list = (names: readonly string[]) => new Intl.ListFormat(t.locale).format(names);
export const tokens = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toLocaleString(t.locale, { maximumFractionDigits: 1 })} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : num(n);
export const pct = (n: number) => `${Math.round(n * 100)}%`;
/** A change with its sign, «+12%» or «−5%» (F78, D5, D8). */
export const signedPct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(Math.round(n * 100))}%`;
