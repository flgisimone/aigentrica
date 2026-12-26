// F150-09: the automatic update as the panel shows it, its switch and the project's language from System. On a temporary
// home: no test touches the real ~/.aigentrica.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { autoUpdateView, inactiveCode, installCommand, setAutoUpdate } from "./auto-update.ts";
import { configPath, readConfig } from "./config.ts";
import { oldNpmReason } from "./launcher/contract.ts";
import { launcherPaths, writeState, type UpdateState } from "./launcher/files.ts";
import { projectLang } from "./panel-api.ts";
import { VERSION } from "./prompt.ts";
import { addProject, readRegistry } from "./projects.ts";
import { nodeWarning } from "./safe-node.ts";

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-auto-update-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;
function home(): string {
  const dir = join(temp, `home${++n}`);
  mkdirSync(join(dir, ".aigentrica"), { recursive: true, mode: 0o700 });
  return dir;
}
const state = (dir: string, fields: Partial<UpdateState>) => writeState(launcherPaths(dir), { invalid: {}, installed: {}, ...fields });

test("without the launcher: no state of update.json, only the install command (no write in the client's configuration)", () => {
  const h = home();
  assert.deepEqual(autoUpdateView(h, "npx", "9.0.0", undefined, null), { kind: "npx", version: VERSION, latest: "9.0.0", node: null, install: "npx -y @aigentrica/mcp@9.0.0 install", oldNpm: null, problem: false, launcher: null });
  assert.equal(autoUpdateView(h, "global", undefined).install, installCommand());
  assert.equal(autoUpdateView(h, "source", "9.0.0").install, null);
});

test("with the launcher: update.json and config.json; refused newer versions and the reasons it cannot run are a problem, an unreachable registry is not", () => {
  const h = home();
  state(h, {
    current: "2.13.0",
    previous: "2.12.5",
    lastCheck: "2026-12-22T10:00:00.000Z",
    lastCheckOk: "2026-12-22T10:00:00.000Z",
    lastUpdate: { version: "2.13.0", at: "2026-12-21T09:00:00.000Z" },
    lastError: { at: "2026-12-22T10:00:00.000Z", message: "registry not reachable" },
    invalid: { "2.12.0": "old", "2.14.0": "does not start", "2.15.0": "provenance missing" },
  });
  const view = autoUpdateView(h, "launcher", undefined);
  assert.equal(view.launcher?.autoUpdate, true);
  assert.equal(view.launcher?.configLocked, false);
  assert.deepEqual(view.launcher?.refused, [{ version: "2.15.0", reason: "provenance missing" }, { version: "2.14.0", reason: "does not start" }]);
  assert.equal(view.problem, true);

  state(h, { current: "2.13.0", lastError: { at: "2026-12-22T10:00:00.000Z", message: "registry not reachable" } });
  assert.equal(autoUpdateView(h, "launcher", undefined).problem, false);

  state(h, { current: "2.13.0", lastError: { at: "2026-12-22T10:00:00.000Z", message: "2.13.0 is deprecated on the registry" } });
  assert.equal(autoUpdateView(h, "launcher", undefined).launcher?.deprecated, true);

  state(h, { current: "2.13.0", inactive: "npm not found next to Node" });
  assert.equal(autoUpdateView(h, "launcher", undefined).problem, true);
  // Turned off by the user: shown, not signalled.
  writeFileSync(configPath(h), JSON.stringify({ version: 1, autoUpdate: false }));
  state(h, { current: "2.13.0", inactive: "turned off (autoUpdate false or --no-auto-update)" });
  const off = autoUpdateView(h, "launcher", undefined);
  assert.equal(off.launcher?.autoUpdate, false);
  assert.equal(off.launcher?.inactive, "off");
  assert.equal(off.problem, false);
});

test("SEC-150-13: with an npm too old to verify, the view says so and gives the command to update by hand", () => {
  const h = home();
  assert.equal(autoUpdateView(h, "global", "9.0.0", "10.9.9").oldNpm, "10.9.9");
  assert.equal(autoUpdateView(h, "source", "9.0.0", "10.9.9").oldNpm, null);
  state(h, { current: "2.13.0", latestSeen: "2.14.0", inactive: oldNpmReason("10.9.9") });
  const view = autoUpdateView(h, "launcher", undefined);
  assert.equal(view.launcher?.inactive, "old-npm");
  assert.equal(view.install, "npx -y @aigentrica/mcp@2.14.0 install");
  assert.equal(view.problem, true);
});

test("inactiveCode: the launcher's English reasons become codes, never shown as they are", () => {
  assert.equal(inactiveCode(undefined), null);
  assert.equal(inactiveCode("turned off (autoUpdate false or --no-auto-update)"), "off");
  assert.equal(inactiveCode("running as root: the automatic update never downloads as root"), "root");
  assert.equal(inactiveCode("npm not found next to Node"), "npm");
  assert.equal(inactiveCode("something new"), "other");
});

test("setAutoUpdate: only a boolean; keeps the other keys; never over an invalid file", () => {
  const h = home();
  assert.equal(setAutoUpdate(h, "false").status, 400);
  assert.deepEqual(setAutoUpdate(h, false), { status: 200, result: { autoUpdate: false } });
  let read = readConfig(configPath(h));
  assert.ok("config" in read && read.config.autoUpdate === false);

  writeFileSync(configPath(h), JSON.stringify({ version: 1, history: false, autoUpdate: false }));
  assert.equal(setAutoUpdate(h, true).status, 200);
  read = readConfig(configPath(h));
  assert.ok("config" in read && read.config.autoUpdate === true && read.config.history === false);

  const invalid = JSON.stringify({ version: 1, unknown: 1 });
  writeFileSync(configPath(h), invalid);
  assert.equal(setAutoUpdate(h, true).status, 409);
  assert.equal(readFileSync(configPath(h), "utf8"), invalid);
  assert.equal(autoUpdateView(h, "launcher", undefined).launcher?.configLocked, true);
});

test("projectLang: only a registered id and it, en or null", () => {
  const h = home();
  const root = join(temp, `project${n}`);
  mkdirSync(root);
  const added = addProject(root, "demo", h);
  assert.ok("added" in added);
  const id = added.added.id;
  const lang = () => {
    const read = readRegistry(h);
    return "projects" in read ? read.projects[0]?.lang : "error";
  };
  assert.equal(projectLang(h, id, "fr").status, 400);
  assert.equal(projectLang(h, root, "en").status, 404, "a path is never a project");
  assert.equal(projectLang(h, "0".repeat(16), "en").status, 404);
  assert.deepEqual(projectLang(h, id, "en"), { status: 200, result: { lang: "en" } });
  assert.equal(lang(), "en");
  assert.deepEqual(projectLang(h, id, null), { status: 200, result: { lang: null } });
  assert.equal(lang(), undefined);
});

test("the launcher reads config.json again at every cycle and tick (the switch counts from the next check)", () => {
  const source = readFileSync(join(import.meta.dirname, "launcher", "main.ts"), "utf8");
  assert.match(source, /const cycle = \(force: boolean, byHand = false\) => \{\n {4}const now = settingsNow\(\);/);
  assert.match(source, /const tick = async \(\) => \{\n {4}const settings = settingsNow\(\);/);
});

test("SEC-161-23: a Node with known vulnerabilities is in the view of every kind of installation, apart from the update's problems", () => {
  const h = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-node-")));
  after(() => rmSync(h, { recursive: true, force: true }));
  const node = nodeWarning(h, "24.1.0", process.execPath);
  for (const kind of ["launcher", "global", "npx", "source"] as const) {
    const view = autoUpdateView(h, kind, undefined, undefined, node);
    assert.deepEqual([view.node?.version, view.node?.own, view.problem], ["24.1.0", false, false], kind);
  }
});
