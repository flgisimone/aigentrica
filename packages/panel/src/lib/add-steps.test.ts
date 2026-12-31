import assert from "node:assert/strict";
import { test } from "node:test";
import { isCreated, openStep, stepsOf, type AddPath, type Known } from "./add-steps.ts";

const NONE: Known = { source: false, where: false, cloned: false, added: false, created: false, github: false, skipped: false };
const walk = (path: AddPath, ...facts: Partial<Known>[]) => {
  let known = NONE;
  return [openStep(path, known), ...facts.map((fact) => openStep(path, (known = { ...known, ...fact })))];
};

test("each path opens its steps in order and ends in «ready»", () => {
  assert.deepEqual(walk("computer", { source: true }, { added: true }, { github: true }), [...stepsOf("computer"), "ready"]);
  assert.deepEqual(walk("github", { source: true }, { cloned: true }, { added: true }, { github: true }), [...stepsOf("github"), "ready"]);
  assert.deepEqual(walk("local", { source: true }, { where: true }, { added: true, created: true }), [...stepsOf("local"), "ready"]);
  assert.deepEqual(walk("published", { source: true }, { where: true }, { added: true }, { created: true }, { github: true }), ["name", "where", "create", "create", "github", "ready"]);
});

test("a registered project can skip GitHub, and go back only to «where»", () => {
  assert.equal(openStep("published", { ...NONE, added: true, where: true, github: true }), "ready");
  assert.equal(openStep("published", { ...NONE, added: true }), "where");
});

test("a skipped GitHub closes its step as a finished one does", () => {
  assert.equal(openStep("computer", { ...NONE, added: true, skipped: true }), "ready");
  assert.equal(openStep("published", { ...NONE, added: true, where: true, skipped: true }), "ready");
});

test("«Check and create» is done with create and, on GitHub, the three commands", () => {
  assert.equal(isCreated("local", ["create"]), true);
  assert.equal(isCreated("published", ["create", "repo", "main"]), false);
  assert.equal(isCreated("published", ["create", "repo", "main", "develop"]), true);
});
