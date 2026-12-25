import assert from "node:assert/strict";
import { test } from "node:test";
import { commandLine } from "../../../mcp/src/new-project.ts";
import { isRepo } from "../../../mcp/src/projects.ts";
import { codeRepo, commandParts, parseForm, previewPath, repoName, requestOf, startForm, stateRepoName, stepsOf } from "./new-project.ts";

const start = startForm(null, "it");

test("new project: the form starts from the common settings, with GitHub off and the code private", () => {
  const form = startForm({ parent: "/Users/anna/Lavoro", lang: "en", owner: "anna", stateRepo: true }, "it");
  assert.deepEqual([form.folder, form.lang, form.owner, form.stateRepo], ["/Users/anna/Lavoro", "en", "anna", true]);
  assert.deepEqual([form.github, form.visibility], [false, "private"]);
  assert.equal(start.lang, "it", "without a common language, the panel's");
});

test("new project: the repositories follow the name until the user writes them", () => {
  assert.equal(repoName("Città d'Arte (2026)"), "Citta-d-Arte-2026");
  assert.ok(isRepo(`anna/${repoName("Città d'Arte (2026)")}`));
  assert.equal(repoName("日本"), "", "nothing left: the user writes it");
  const form = { ...start, name: "La palestra" };
  assert.deepEqual([codeRepo(form), stateRepoName(form)], ["La-palestra", "La-palestra-state"]);
  assert.equal(stateRepoName({ ...form, repo: "gym" }), "gym-state");
  assert.deepEqual([codeRepo({ ...form, repo: "" }), stateRepoName({ ...form, repo: "" })], ["", ""], "emptied by the user stays empty");
});

test("new project: the preview follows the system of the path written", () => {
  assert.equal(previewPath({ folder: "/Users/anna/", name: "palestra" }), "/Users/anna/palestra");
  assert.equal(previewPath({ folder: '"C:\\Users\\Anna"', name: "palestra" }), "C:\\Users\\Anna\\palestra");
  assert.equal(previewPath({ folder: "C:\\", name: "a" }), "C:\\a");
  assert.equal(previewPath({ folder: "/", name: "a" }), "/a");
  assert.equal(previewPath({ folder: "~/Lavoro", name: "a" }), "~/Lavoro/a");
  assert.equal(previewPath({ folder: "/Users/anna", name: " " }), "");
});

test("new project: GitHub is sent only when it is on, the state repository only when asked", () => {
  const form = { ...start, name: "gym", folder: "/a", owner: "anna" };
  assert.deepEqual(requestOf(form), { name: "gym", folder: "/a", lang: "it" });
  assert.deepEqual(requestOf({ ...form, github: true }).github, { owner: "anna", repo: "gym", visibility: "private" });
  assert.deepEqual(requestOf({ ...form, github: true, stateRepo: true, visibility: "public" }).github, { owner: "anna", repo: "gym", visibility: "public", state: "gym-state" });
});

test("new project: only a whole form is taken back, without anything else kept beside it", () => {
  const form = { ...start, name: "gym", folder: "/a" };
  assert.deepEqual(parseForm(JSON.stringify({ ...form, command: "rm" })), form);
  for (const bad of [null, "", "{", "3", "null", JSON.stringify({ name: "gym" }), JSON.stringify({ ...form, visibility: "open" })]) assert.equal(parseForm(bad), null);
});

test("new project: a command is split in its arguments, for every way of quoting, and joined it is the same", () => {
  const args = ["/usr/bin/node", "/Users/anna/L'Aquila  due/start.mjs", "init", "C:\\Dati\\d'arte (1)", "--lang", "it"];
  for (const shell of ["posix", "powershell", "cmd"] as const) {
    const made = commandLine(shell, args);
    assert.ok("line" in made);
    const parts = commandParts(made.line);
    assert.equal(parts.length, args.length, `${shell}: ${parts.join("|")}`);
    assert.equal(parts.join(" "), made.line);
  }
});

test("new project: the steps are those chosen in the form", () => {
  assert.deepEqual(stepsOf({ ...start, stateRepo: true }), [["create"]], "without GitHub, one");
  assert.equal(stepsOf({ ...start, github: true }).flat().length, 3 + 1);
  assert.deepEqual(stepsOf({ ...start, github: true, stateRepo: true }).flat(), ["create", "repo", "main", "develop", "state", "link"]);
});
