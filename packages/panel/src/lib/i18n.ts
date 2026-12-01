// The language is the one the server writes in <html lang> (F32): one process, one language.
import { en } from "@/texts/en";
import { it } from "@/texts/it";

export const t = document.documentElement.lang === "it" ? it : en;

const nf = new Intl.NumberFormat(t.locale);
export const num = (n: number) => nf.format(n);
export const time = (iso: string | Date) => new Date(iso).toLocaleTimeString(t.locale, { hour: "2-digit", minute: "2-digit" });
export const date = (iso: string) => new Date(iso).toLocaleDateString(t.locale);
export const tokens = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toLocaleString(t.locale, { maximumFractionDigits: 1 })} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : nf.format(n);
export const usd = (n: number) => n.toLocaleString(t.locale, { style: "currency", currency: "USD", maximumFractionDigits: n < 1 ? 3 : 2 });
export const pct = (n: number) => `${Math.round(n * 100)}%`;
