// Server language (F32): chosen from flag, file and system; Italian and English texts with the same shape.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { chooseLang, systemLang, TEXTS } from "./texts/index.ts";

test("systemLang: LC_ALL, then LC_MESSAGES, then LANG, then Intl; Italian only for it", () => {
  assert.equal(systemLang({ LANG: "it_IT.UTF-8" }, "en-US"), "it");
  assert.equal(systemLang({ LC_ALL: "en_US.UTF-8", LANG: "it_IT.UTF-8" }, "it-IT"), "en");
  assert.equal(systemLang({ LC_ALL: "", LC_MESSAGES: "it_CH", LANG: "en_GB" }, "en-US"), "it");
  assert.equal(systemLang({}, "it-IT"), "it", "Windows: niente variabili, vale Intl");
  assert.equal(systemLang({}, "en-US"), "en");
  assert.equal(systemLang({ LANG: "C" }, "it-IT"), "en", "C is a language: English");
  assert.equal(systemLang({ LANG: "item" }, "en-US"), "en");
  assert.equal(systemLang({ LANG: "it" }, "en-US"), "it");
});

test("chooseLang: flag, then saved file (empty or invalid does not count), then system", () => {
  const system = () => "it" as const;
  assert.equal(chooseLang("en", "it", system), "en");
  assert.equal(chooseLang(undefined, "en", system), "en");
  assert.equal(chooseLang(undefined, "", system), "it");
  assert.equal(chooseLang(undefined, "fr", system), "it");
  assert.equal(chooseLang(undefined, undefined, () => "en"), "en");
});

/** The nested keys of a texts object, with the type of each value. */
function shape(value: unknown, path = ""): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [`${path}:${Array.isArray(value) ? `array${value.length}` : typeof value}`];
  return Object.entries(value).flatMap(([key, v]) => shape(v, path ? `${path}.${key}` : key));
}

test("server texts: Italian and English with the same keys and the same types", () => {
  assert.deepEqual(shape(TEXTS.en), shape(TEXTS.it));
});

test("panel page texts: same keys in texts.it.js and texts.en.js", () => {
  const load = (lang: string) => runInNewContext(`${readFileSync(join(import.meta.dirname, "page", `texts.${lang}.js`), "utf8")}\nTEXTS`);
  assert.deepEqual(shape(load("en")), shape(load("it")));
});

test("panel page: same ids in index.it.html and index.en.html, language declared", () => {
  const ids = (lang: string) => {
    const html = readFileSync(join(import.meta.dirname, "page", `index.${lang}.html`), "utf8");
    assert.match(html, new RegExp(`<html lang="${lang}">`));
    return [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  };
  assert.deepEqual(ids("en"), ids("it"));
});
