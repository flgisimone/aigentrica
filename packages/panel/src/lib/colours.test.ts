// F177 (RQ1): the ghost button had the colour of the popovers as its hover, in both themes, so inside a menu nothing
// changed under the pointer. Checked on the source: the colour the button names, against the surfaces it lies on.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const SRC = join(import.meta.dirname, "..");
const css = readFileSync(join(SRC, "index.css"), "utf8");
const button = readFileSync(join(SRC, "components", "ui", "button.tsx"), "utf8");

/** The colours of a theme by name; the light one only redefines those that change. */
function theme(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, selector);
  const block = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/g)].map((m) => [m[1]!, m[2]!]));
}

test("a ghost button under the pointer, focused or open differs from every surface it lies on, in both themes (F177, RQ1)", () => {
  const ghost = /ghost:\s*"([^"]+)"/.exec(button)?.[1]?.split(" ") ?? [];
  const dark = theme(":root");
  const themes = { dark, light: { ...dark, ...theme(':root[data-theme="light"]') } };
  for (const state of ["hover", "focus-visible", "aria-expanded"]) {
    const name = ghost.find((c) => c.startsWith(`${state}:bg-`))?.slice(`${state}:bg-`.length) ?? "";
    for (const [id, colours] of Object.entries(themes)) {
      assert.ok(colours[name], `${state}: «${name}» is a solid colour of the ${id} theme`);
      for (const surface of ["popover", "card", "background", "sidebar"]) assert.notEqual(colours[name], colours[surface], `${state} on ${surface}, ${id}`);
    }
  }
  assert.ok(!ghost.some((c) => c.startsWith("dark:")), "no exception for the dark theme");
});

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

test("the colours of an open file are at least 4.5:1 on its surface, in both themes (F177-13)", () => {
  const dark = theme(":root");
  for (const [id, colours] of Object.entries({ dark, light: { ...dark, ...theme(':root[data-theme="light"]') } })) {
    for (const name of ["keyword", "string", "number", "comment", "function"]) {
      const [low, high] = [luminance(colours[`syn-${name}`]!), luminance(colours["card"]!)].sort((a, b) => a - b);
      assert.ok((high! + 0.05) / (low! + 0.05) >= 4.5, `${name}, ${id}`);
    }
  }
});
