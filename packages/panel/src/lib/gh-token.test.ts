// F147-03: the texts of «Save token» that depend on what the server answered (#39, #41).
import assert from "node:assert/strict";
import { test } from "node:test";
import { en } from "../texts/en.ts";
import { it } from "../texts/it.ts";

test("#41: state and code in the same repository are named once", () => {
  for (const { ghToken: g } of [en, it]) {
    assert.equal(g.pick(["o/r", "o/r"]), g.pick(["o/r"]));
    assert.ok(!g.pick(["o/r", "o/r"]).includes("o/r and o/r") && !g.pick(["o/r", "o/r"]).includes("o/r e o/r"));
    assert.match(g.pick(["o/s", "o/c"]), /o\/s (and|e) o\/c/);
    assert.equal(g.on("o/r", "o/r").split("o/r").length, 2);
  }
});

test("#39: «Token saved» introduces only the lists that follow", () => {
  for (const { ghToken: g } of [en, it]) {
    const bare = g.savedText("1 Jan", false, false);
    assert.ok(bare.endsWith("1 Jan."), bare);
    assert.notEqual(g.savedText("1 Jan", true, false), g.savedText("1 Jan", false, true));
    assert.ok(g.savedText("1 Jan", true, true).length > g.savedText("1 Jan", true, false).length);
  }
});
