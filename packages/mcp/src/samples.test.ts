import assert from "node:assert/strict";
import { test } from "node:test";
import { ibanValid, luhnValid, MAX_WARNINGS, sampleWarnings, taxCodeValid, vatValid } from "./samples.ts";

// PRIV-121-05: only numbers built here, with check digits computed by a second implementation, or Stripe's test numbers.
const ibanWith = (country: string, bban: string) => {
  const numeric = [...`${bban}${country}00`].map((c) => parseInt(c, 36)).join("");
  const check = String(98n - (BigInt(numeric) % 97n)).padStart(2, "0");
  return `${country}${check}${bban}`;
};
const luhnWith = (body: string) => {
  for (let d = 0; d < 10; d++) if (luhnValid(body + d)) return body + d;
  throw new Error("no digit");
};
const taxCodeWith = (body: string) => {
  // A second table: value of the character in odd positions, by its index 0–25 (digits as A–J).
  const odd = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
  let sum = 0;
  [...body].forEach((c, i) => {
    const k = /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 65;
    sum += i % 2 === 0 ? odd[k]! : k;
  });
  return body + String.fromCharCode(65 + (sum % 26));
};
const wrongLast = (s: string) => s.slice(0, -1) + (s.at(-1) === "A" ? "B" : s.at(-1) === "0" ? "1" : s.at(-1) === "9" ? "8" : "A");

const IBAN = ibanWith("IT", "X0000000000000000000123");
const CARD = luhnWith("400000123400000");
const TAX = taxCodeWith("XXXYYY00A01Z000");
const VAT = luhnWith("0000000012");
const types = (html: string, colours: string[] = []) => sampleWarnings(html, colours).warnings.map((w) => `${w.type}@${w.line}`);

test("the check digits: IBAN mod 97, Luhn, codice fiscale, partita IVA", () => {
  assert.equal(ibanValid(IBAN), true);
  assert.equal(ibanValid(wrongLast(IBAN)), false);
  assert.equal(luhnValid(CARD), true);
  assert.equal(luhnValid(wrongLast(CARD)), false);
  assert.equal(taxCodeValid(TAX), true);
  assert.equal(taxCodeValid(wrongLast(TAX)), false);
  assert.equal(vatValid(VAT), true);
  assert.equal(vatValid("00000000000"), false);
});

test("valid sample data gives one warning each, with type and line only", () => {
  const groups = IBAN.match(/.{1,4}/g)!.join(" ");
  const html = [
    "<p>IBAN " + IBAN + "</p>",
    "<p>" + groups + " IBAN</p>",
    "<p>" + CARD.match(/.{1,4}/g)!.join(" ") + "</p>",
    "<p>" + TAX.toLowerCase() + "</p>",
    "<p>P.IVA " + VAT + "</p>",
    "<p>mario@posta.it</p>",
    '<a href="tel:+390000000000">+39 000 000 0000</a>',
    "<p>333 0000000</p>",
  ].join("\n");
  assert.deepEqual(types(html), ["iban@1", "iban@2", "card@3", "tax-code@4", "vat@5", "email@6", "phone@7", "phone@8"]);
  const { warnings } = sampleWarnings(html, []);
  // PRIV-121-01: nothing of the value in the warning.
  assert.ok(warnings.every((w) => Object.keys(w).join() === "type,line"));
});

test("test data gives no warnings", () => {
  const html = [
    "<p>IBAN " + wrongLast(IBAN) + "</p>",
    "<p>4242 4242 4242 4242 · 5555-5555-5555-4444 · 378282246310005</p>",
    "<p>" + wrongLast(TAX) + "</p>",
    // A valid partita IVA without «IVA» or «VAT» before it: an order number.
    "<p>Order " + VAT + "</p>",
    "<p>anna@example.com, team@mail.example.org, a@shop.test, logo@2x.png</p>",
    '<script>const x = "mario@posta.it";</script>',
    '<svg><path d="M 4000 0012 3400 0009"/></svg>',
    "<p>Order 12345678</p>",
  ].join("\n");
  assert.deepEqual(types(html), []);
});

test("colours of tailwind.config outside the Design Brief, with the nearest one; none without brief colours", () => {
  const html = '<head>\n<script id="tailwind-config">\ntailwind.config = { theme: { colors: {\nprimary: "#1058CA",\nsurface: "#fff",\nink: "#1f5fd1" } } }\n</script>\n</head><body style="color:#123456">x</body>';
  const { warnings } = sampleWarnings(html, ["#1f5fd1", "#ffffff"]);
  assert.deepEqual(warnings, [{ type: "colour", line: 4, found: "#1058ca", expected: "#1f5fd1" }]);
  assert.deepEqual(sampleWarnings(html, []).warnings, []);
});

test("at most MAX_WARNINGS warnings, then a count", () => {
  const html = Array.from({ length: MAX_WARNINGS + 3 }, (_, i) => `<p>u${i}@posta.it</p>`).join("\n");
  const { warnings, more } = sampleWarnings(html, []);
  assert.equal(warnings.length, MAX_WARNINGS);
  assert.equal(more, 3);
});

test("a 1 MB page without matches is read in linear time; base64 in data: URIs is not data", () => {
  const start = performance.now();
  assert.deepEqual(sampleWarnings(`<p>${"a".repeat(1_000_000)}</p>`, ["#ffffff"]).warnings, []);
  assert.ok(performance.now() - start < 2000);
  assert.deepEqual(types('<img src="data:image/png;base64,AAAA+390000000000/x+12345678==">'), []);
});
