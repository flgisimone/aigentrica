import assert from "node:assert/strict";
import { test } from "node:test";
import { commandLine } from "../../../mcp/src/new-project.ts";
import { isRepo } from "../../../mcp/src/projects.ts";
import { codeRepo, commandParts, fileGroups, parseWritten, previewPath, pushActions, repoName, requestOf, startForm } from "./new-project.ts";

const start = startForm(null, "it");

test("new project: the form starts from the common settings, with GitHub off and the code private", () => {
  const form = startForm({ parent: "/Users/anna/Lavoro", lang: "en", owner: "anna", stateRepo: true }, "it");
  assert.deepEqual([form.folder, form.lang, form.owner], ["/Users/anna/Lavoro", "en", "anna"]);
  assert.deepEqual([form.github, form.visibility], [false, "private"]);
  assert.equal(start.lang, "it", "without a common language, the panel's");
});

test("new project: the repository follows the name until the user writes it", () => {
  assert.equal(repoName("Città d'Arte (2026)"), "Citta-d-Arte-2026");
  assert.ok(isRepo(`anna/${repoName("Città d'Arte (2026)")}`));
  assert.equal(repoName("日本"), "", "nothing left: the user writes it");
  const form = { ...start, name: "La palestra" };
  assert.equal(codeRepo(form), "La-palestra");
  assert.equal(codeRepo({ ...form, repo: "" }), "", "emptied by the user stays empty");
});

test("new project: the preview follows the system of the path written", () => {
  assert.equal(previewPath({ folder: "/Users/anna/", name: "palestra" }), "/Users/anna/palestra");
  assert.equal(previewPath({ folder: '"C:\\Users\\Anna"', name: "palestra" }), "C:\\Users\\Anna\\palestra");
  assert.equal(previewPath({ folder: "C:\\", name: "a" }), "C:\\a");
  assert.equal(previewPath({ folder: "/", name: "a" }), "/a");
  assert.equal(previewPath({ folder: "~/Lavoro", name: "a" }), "~/Lavoro/a");
  assert.equal(previewPath({ folder: "/Users/anna", name: " " }), "");
});

test("new project: GitHub is sent only when it is on, «already there» only when said", () => {
  const form = { ...start, name: "gym", folder: "/a", owner: "anna" };
  assert.deepEqual(requestOf(form), { name: "gym", folder: "/a", lang: "it" });
  assert.deepEqual(requestOf({ ...form, github: true }).github, { owner: "anna", repo: "gym", visibility: "private" });
  assert.deepEqual(requestOf({ ...form, github: true, exists: true, visibility: "public" }).github, { owner: "anna", repo: "gym", visibility: "public", exists: true });
});

test("new project: only fields of the form are taken back", () => {
  const form = { ...start, name: "gym", folder: "/a" };
  assert.deepEqual(parseWritten(form), form);
  assert.deepEqual(parseWritten({ name: "gym" }), { name: "gym" });
  for (const bad of [null, "", 3, [], { command: "rm" }, { visibility: "open" }, { exists: "yes" }]) assert.equal(parseWritten(bad), null);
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

test("F177-07: the files to send are grouped by their first folder, none left out", () => {
  const files = ["AGENTS.md", "plan/README.md", ".github/workflows/ci.yml", "README.md", "plan/00-base.md"];
  assert.deepEqual(fileGroups(files), { top: ["AGENTS.md", "README.md"], folders: [{ name: ".github", paths: [".github/workflows/ci.yml"] }, { name: "plan", paths: ["plan/00-base.md", "plan/README.md"] }] });
  assert.deepEqual(fileGroups([]), { top: [], folders: [] });
});

test("F177-07: the step offers to send only what the server says can be sent, and never the computer alone twice", () => {
  const view = { stopped: null, sendable: true, approval: "a", done: [] } as const;
  const offer = (more: object, github = true) => {
    const { main, here, skip, existing } = pushActions({ ...view, done: [...view.done], ...more }, github);
    return [main, here && "here", skip && "skip", existing && "existing"].filter(Boolean).join(" ");
  };
  assert.equal(offer({}), "send here");
  assert.equal(offer({ stopped: "network", sendable: false }), "recheck here", "stopped before the creation");
  assert.equal(offer({ stopped: "auth", done: ["files", "commit"] }), "send skip", "stopped after it");
  assert.equal(offer({ stopped: "changed", sendable: false, approval: null, done: ["files", "commit"] }), "recheck skip");
  assert.equal(offer({ stopped: "taken", sendable: false, approval: null }), "recheck existing");
  assert.equal(offer({ sendable: false }, false), "create");
  assert.equal(offer({ stopped: "noCommit", sendable: false, approval: null, done: ["files"] }, false), "recheck");
  assert.deepEqual(pushActions(null, true), { main: "recheck", here: false, skip: false, existing: false });
});
