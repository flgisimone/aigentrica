// The checks on a stored screen (F121-06): sample data that looks real and colours that are not in the Design Brief.
// Only warnings, never a refusal; they run on the computer, without requests and without logging the values
// (PRIV-121-05). A warning holds the type and the line of the HTML, never the value nor a part of it (PRIV-121-01);
// for colours the value found and the one expected, which are not personal data. No lists of real numbers: the checks
// are the check digits of each format, within the limits of PRIV-121-04.

export const SAMPLE_TYPES = ["iban", "card", "tax-code", "vat", "email", "phone", "colour"] as const;
export type SampleType = (typeof SAMPLE_TYPES)[number];
export interface SampleWarning {
  type: SampleType;
  line: number;
  /** Colours only: the colour of the screen and the nearest one of the Design Brief, as #rrggbb. */
  found?: string;
  expected?: string;
}
/** PRIV-121-02: beyond this, only a count. */
export const MAX_WARNINGS = 50;

/**
 * The test numbers published by Stripe (https://docs.stripe.com/testing, read on 2026-12-15): successful payments and
 * declines that pass Luhn. `ponytail:` only Stripe's list; add another gateway's when a project uses it.
 */
const TEST_CARDS = new Set([
  "4242424242424242", "4000056655665556", "5555555555554444", "2223003122003222", "5200828282828210", "5105105105105100",
  "378282246310005", "371449635398431", "6011111111111117", "6011000990139424", "6011981111111113", "3056930009020004",
  "36227206271667", "3566002020360505", "6200000000000005", "6200000000000047", "6205500000000000004", "3530111333300000",
  "5555558265554449", "4000000000000002", "4000000000009995", "4000000000009987", "4000000000009979", "4000000000000069",
  "4000000000000127", "4000000000000119", "4000000000006975",
]);
/** The card networks' prefixes of PRIV-121-04: Visa, Mastercard, American Express, Discover, JCB, Diners Club. */
const CARD_PREFIX = /^(?:4|5[1-5]|2(?:22[1-9]|2[3-9]\d|[3-6]\d\d|7[01]\d|720)|3[47]|6011|65|35|3[068])/;
const SAFE_DOMAINS = ["example.com", "example.org", "example.net"];
const SAFE_TLDS = ["test", "example", "invalid", "localhost"];
/** «logo@2x.png» is a file name, not an email. */
const FILE_TLDS = new Set(["png", "jpg", "jpeg", "gif", "svg", "webp", "avif", "ico"]);

/** ISO 13616: the first four characters at the end, letters as 10…35, the remainder modulo 97 is 1. */
export function ibanValid(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  let rest = 0;
  for (const c of iban.slice(4) + iban.slice(0, 4)) {
    const v = parseInt(c, 36);
    rest = v > 9 ? (rest * 100 + v) % 97 : (rest * 10 + v) % 97;
  }
  return rest === 1;
}

export function luhnValid(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let v = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) v = v * 2 > 9 ? v * 2 - 9 : v * 2;
    sum += v;
  }
  return sum % 10 === 0;
}

// The values of the characters in odd positions (1st, 3rd…) of a codice fiscale, digits and letters A–Z.
const CF_ODD = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
/** The check character of a codice fiscale (DM 23/12/1976), with omocodia: letters in place of digits count the same. */
export function taxCodeValid(code: string): boolean {
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    const c = code[i]!;
    const v = /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 65;
    // Digits in odd positions take the values of the letters A–J.
    sum += i % 2 === 0 ? CF_ODD[v]! : v;
  }
  return String.fromCharCode(65 + (sum % 26)) === code[15];
}

/** The check digit of a partita IVA: Luhn on the 11 digits; all zeros is not a number. */
export const vatValid = (digits: string) => /^\d{11}$/.test(digits) && !/^0+$/.test(digits) && luhnValid(digits);

/** #rgb as #rrggbb, lower case. */
const hex6 = (colour: string) => (colour.length === 4 ? `#${[...colour.slice(1)].map((c) => c + c).join("")}` : colour).toLowerCase();
const rgb = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));

/** The colour of `palette` nearest to `colour` (both #rrggbb), by distance in RGB. */
function nearest(colour: string, palette: string[]): string {
  const [r, g, b] = rgb(colour) as [number, number, number];
  let best = palette[0]!;
  let distance = Infinity;
  for (const p of palette) {
    const [pr, pg, pb] = rgb(p) as [number, number, number];
    const dd = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (dd < distance) [best, distance] = [p, dd];
  }
  return best;
}

/**
 * The HTML with scripts, styles, SVG and data: URIs (base64 looks like numbers) blanked out, newlines kept: the data
 * checks read only what the screen shows.
 */
const visible = (html: string) =>
  html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1\s*>|data:[^"')\s]*/gi, (block) => block.replace(/[^\n]/g, " "));

/**
 * The warnings on a screen's HTML, sorted by line, at most MAX_WARNINGS, and how many more. `colours`: the hexadecimal
 * colours of the Design Brief; empty, the colours are not checked. The colours read are those of Stitch's
 * `tailwind.config` script. `ponytail:` not the inline styles; add them if a screen generator writes colours there.
 */
export function sampleWarnings(html: string, colours: string[]): { warnings: SampleWarning[]; more: number } {
  const starts = [0];
  for (let i = html.indexOf("\n"); i !== -1; i = html.indexOf("\n", i + 1)) starts.push(i + 1);
  const lineAt = (index: number) => {
    let [lo, hi] = [0, starts.length - 1];
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid]! <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  const found: SampleWarning[] = [];
  const seen = new Set<string>();
  const add = (type: SampleType, index: number, extra: { found?: string; expected?: string } = {}) => {
    const line = lineAt(index);
    const key = `${type} ${line} ${extra.found ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ type, line, ...extra });
  };

  const text = visible(html);
  // IBAN: country, check digits, then the rest, also in groups of 4 with spaces; a word in capitals after it may be
  // caught too, so the shorter groupings are tried as well.
  for (const m of text.matchAll(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g)) {
    const groups = m[0].split(" ");
    for (let k = groups.length; k > 0; k--) {
      const iban = groups.slice(0, k).join("");
      if (iban.length >= 15 && iban.length <= 34 && ibanValid(iban)) {
        add("iban", m.index);
        break;
      }
    }
  }
  for (const m of text.matchAll(/(?<![\d-])\d(?:[ -]?\d){12,18}(?![\d-])/g)) {
    const digits = m[0].replace(/\D/g, "");
    if (CARD_PREFIX.test(digits) && luhnValid(digits) && !TEST_CARDS.has(digits)) add("card", m.index);
  }
  for (const m of text.matchAll(/\b[A-Z]{6}[\dLMNPQRSTUV]{2}[ABCDEHLMPRST][\dLMNPQRSTUV]{2}[A-Z][\dLMNPQRSTUV]{3}[A-Z]\b/gi)) {
    if (taxCodeValid(m[0].toUpperCase())) add("tax-code", m.index);
  }
  // 11 random digits pass the check once in ten: only after «IVA», «P.IVA» or «VAT» (PRIV-121-04).
  for (const m of text.matchAll(/(?<!\d)\d{11}(?!\d)/g)) {
    if (vatValid(m[0]) && /\b(?:P\.?\s?IVA|IVA|VAT)\b/i.test(text.slice(Math.max(0, m.index - 40), m.index))) add("vat", m.index);
  }
  for (const m of text.matchAll(/(?<![\w.%+-])[\w.%+-]{1,64}@([a-z\d-]{1,63}(?:\.[a-z\d-]{1,63}){1,8})/gi)) {
    const domain = m[1]!.toLowerCase();
    const tld = domain.slice(domain.lastIndexOf(".") + 1);
    const safe = SAFE_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`)) || SAFE_TLDS.includes(tld);
    if (!safe && !FILE_TLDS.has(tld)) add("email", m.index);
  }
  // + and 8 to 15 digits, an Italian mobile (3 and 9 or 10 digits, not a group of a longer number) or a tel: link.
  for (const m of text.matchAll(/\+\d(?:[ .-]?\d){7,14}(?![ .-]?\d)|(?<!(?:\d[ .-]?|\+))3\d(?:[ .-]?\d){7,8}(?![ .-]?\d)|tel:/gi)) add("phone", m.index);

  const palette = colours.map(hex6);
  if (palette.length) {
    for (const script of html.matchAll(/tailwind\.config\s*=[\s\S]*?(?=<\/script|$)/g)) {
      for (const m of script[0].matchAll(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
        const colour = hex6(m[0]);
        if (!palette.includes(colour) && !found.some((w) => w.found === colour)) add("colour", script.index + m.index, { found: colour, expected: nearest(colour, palette) });
      }
    }
  }
  found.sort((a, b) => a.line - b.line);
  return { warnings: found.slice(0, MAX_WARNINGS), more: Math.max(0, found.length - MAX_WARNINGS) };
}
