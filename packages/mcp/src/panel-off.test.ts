// F165: the panel off by the user's choice. Full rounds with a real MCP client: no panel process, no browser, no session
// file; the tools of the panel say what to do; calls and reports are kept only if the user chose it (PRIV-165-01..05).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { configLockPath, configPath, DEFAULTS, readConfig, updateConfig, writeConfig, type Config } from "./config.ts";
import { CHOICE_FILE, parseChoice, readChoice, writeChoice } from "./history-choice.ts";
import { claimHistoryNotice, historyActive, historyDir, projectHistory, projectKey } from "./history.ts";
import { en } from "./texts/en.ts";

const homes: string[] = [];
const newHome = () => {
  // native: long names on Windows, as the server computes the project's id (realRoot).
  const home = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-panel-off-")));
  homes.push(home);
  return home;
};
after(() => homes.forEach((home) => rmSync(home, { recursive: true, force: true })));
const data = (home: string) => join(home, ".aigentrica");
/** config.json written by a version before 2.21.0, which knew nothing of the choice. */
const before = (home: string, config: Partial<Config>) => writeConfig(configPath(home), { ...DEFAULTS, lang: "en", updateCheck: false, ...config });

/** A session on `home`, also the project's folder and the PATH, whose fake openers write down what they are asked to open. */
async function session(home: string, ...args: string[]) {
  for (const name of ["open", "xdg-open"]) writeFileSync(join(home, name), `#!/bin/sh\necho "$1" >> "${join(home, "opened.log")}"\n`, { mode: 0o755 });
  const client = new Client({ name: "test", version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dirname, "server.ts"), "--lang", "en", "--agents", "aisa,aiwda", "--no-update-check", ...args],
      cwd: home,
      env: { PATH: home, HOME: home, USERPROFILE: home },
      stderr: "pipe",
    }),
  );
  const call = async (name: string, args: Record<string, unknown> = {}) => ((await client.callTool({ name, arguments: args })).content as { text: string }[]).map((c) => c.text);
  return { client, call };
}

/** PRIV-165-02, R3: what a session with the panel off must leave out of ~/.aigentrica. */
function nothingOfThePanel(home: string): void {
  for (const name of ["panel.json", "panel.lock", "sessions", "questions"]) assert.equal(existsSync(join(data(home), name)), false, name);
  assert.equal(existsSync(join(home, "opened.log")), false, "no browser");
}

const question = { question: "Which way?", options: [{ label: "A (Recommended)", description: "First." }, { label: "B", description: "Second." }] };

test("panel off before 2.21.0: the tools answer at once, nothing is kept, the notice comes once (PRIV-165-01)", async () => {
  const home = newHome();
  before(home, { panel: false });
  const { client, call } = await session(home);
  try {
    assert.equal(readChoice(data(home)), undefined, "a session that has not called AIgentrica does not use the notice up");
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ["agent", "ask_user", "check", "design", "eval", "library", "list_agents", "open_panel", "report"]);
    const instructions = client.getInstructions() ?? "";
    assert.match(instructions, /The panel is off by the user's choice: .+ask the question yourself in the chat/);
    assert.doesNotMatch(instructions, /use ask_user|send its report/);

    const [agent, news] = await call("agent", { id: "AISA-02", task: "Look." });
    assert.doesNotMatch(agent!, /report tool/, "a report that would not be kept is not asked for");
    assert.equal(news, en.server.historyNews);
    assert.equal(readChoice(data(home)), "told");

    assert.deepEqual(await call("ask_user", question), [en.server.panelOff.askUser]);
    assert.deepEqual(await call("open_panel"), [en.server.panelOff.openPanel]);
    assert.deepEqual(await call("design", { action: "brief", project: "shop", text: "x" }), [en.design.panelOff]);
    assert.equal(existsSync(join(home, "design")), false, "design did nothing");
    assert.deepEqual(await call("report", { id: "AISA-02", summary: "Done." }), [en.server.report.unsaved("AISA-02 · ALTAIR")]);
    assert.equal((await client.callTool({ name: "report", arguments: { id: "AISA-03", summary: "Done." } })).isError, true, "not loaded");
  } finally {
    await client.close();
  }
  const again = await session(home);
  try {
    assert.equal((await again.call("list_agents")).length, 1, "the notice only once per user");
  } finally {
    await again.client.close();
  }
  assert.equal(existsSync(historyDir(home)), false);
  nothingOfThePanel(home);
});

test("panel turned off with the history on: calls and reports are kept and the panel finds them again, questions are not (PRIV-165-05)", async () => {
  const home = newHome();
  before(home, {});
  assert.ok("config" in updateConfig(configPath(home), (saved) => ({ ...DEFAULTS, ...saved, panel: false })));
  const { client, call } = await session(home);
  try {
    assert.match(client.getInstructions() ?? "", /send its report with report/);
    const loaded = await call("agent", { id: "AISA-02", task: "Look.", task_id: "F9-01" });
    assert.equal(loaded.length, 1, "chosen: no notice");
    assert.match(loaded[0]!, /report tool/);
    assert.deepEqual(await call("ask_user", question), [en.server.panelOff.askUser]);
    const report = "Outcome: done. Findings: none. Open questions: none.";
    assert.deepEqual(await call("report", { id: "AISA-02", summary: report }), [en.server.report.savedHistory("AISA-02 · ALTAIR")]);
    const past = projectHistory(projectKey(home), home);
    // Written in the background.
    for (let i = 0; i < 100 && !past.task("F9-01")[0]?.report; i++) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(past.task("F9-01").map((c) => [c.id, c.task, c.report]), [["AISA-02", "Look.", report]]);
    assert.equal(past.sessions()[0]!.questions, 0);
  } finally {
    await client.close();
  }
  nothingOfThePanel(home);
});

test("F165-REV-01: panel on without Node's permissions for it: no history even if chosen, and no report asked for (R10)", async () => {
  const home = newHome();
  before(home, {});
  writeChoice(data(home), "on");
  const client = new Client({ name: "test", version: "0" });
  const args = ["--permission", "--allow-fs-read=*", `--allow-fs-write=${data(home)}`, join(import.meta.dirname, "server.ts"), "--lang", "en"];
  await client.connect(new StdioClientTransport({ command: process.execPath, args, cwd: home, env: { PATH: home, HOME: home, USERPROFILE: home }, stderr: "pipe" }));
  try {
    const names = (await client.listTools()).tools.map((t) => t.name);
    assert.equal(names.includes("report"), false);
    assert.doesNotMatch(client.getInstructions() ?? "", /send its report/);
    const [agent] = (await client.callTool({ name: "agent", arguments: { id: "AISA-02", task: "Look." } })).content as { text: string }[];
    assert.doesNotMatch(agent!.text, /report tool/);
  } finally {
    await client.close();
  }
  assert.equal(existsSync(historyDir(home)), false);
});

test("PRIV-165-02: sessions over 90 days go at every start, with the panel and the history off", async () => {
  const home = newHome();
  before(home, { panel: false, history: false });
  const dir = join(historyDir(home), projectKey(home));
  mkdirSync(dir, { recursive: true });
  const [old, recent] = ["20260101T100000Z-aaaaaaaa.jsonl", "20261201T100000Z-bbbbbbbb.jsonl"].map((name) => join(dir, name));
  for (const path of [old!, recent!]) writeFileSync(path, "");
  const past = new Date(Date.now() - 91 * 86_400_000);
  utimesSync(old!, past, past);
  const { client, call } = await session(home);
  try {
    assert.equal((await call("list_agents")).length, 1, "history off by choice: no notice");
  } finally {
    await client.close();
  }
  assert.deepEqual([existsSync(old!), existsSync(recent!)], [false, true]);
  assert.equal(readChoice(data(home)), undefined);
});

test("updateConfig: the choice is written only by a save that turns the panel off or the history on (PRIV-165-01)", () => {
  const saves: [Partial<Config>, Partial<Config>, "on" | undefined][] = [
    [{}, { panel: false }, "on"],
    [{ panel: false, history: false }, { history: true }, "on"],
    [{ panel: false }, { lang: "it" }, undefined],
    [{}, { panel: false, history: false }, undefined],
    [{ history: false }, { history: true }, undefined],
  ];
  for (const [from, change, choice] of saves) {
    const home = newHome();
    before(home, from);
    updateConfig(configPath(home), (saved) => ({ ...DEFAULTS, ...saved, ...change }));
    assert.equal(readChoice(data(home)), choice, JSON.stringify([from, change]));
  }
  // The choice cannot be written (a folder in its place): config.json stays as it was, with the panel on.
  const home = newHome();
  before(home, {});
  mkdirSync(join(data(home), CHOICE_FILE));
  assert.ok("refused" in updateConfig(configPath(home), (saved) => ({ ...DEFAULTS, ...saved, panel: false })));
  const read = readConfig(configPath(home));
  assert.ok("config" in read && read.config.panel);
});

test("history-choice.json: strict reading, 0600, the notice claimed once and never over the user's choice", () => {
  assert.equal(parseChoice('{"version":1,"withoutPanel":"on"}'), "on");
  for (const raw of ["", "null", "[]", '{"withoutPanel":"on"}', '{"version":2,"withoutPanel":"on"}', '{"version":1,"withoutPanel":true}', '{"version":1,"withoutPanel":"on","x":1}']) assert.equal(parseChoice(raw), undefined, raw);

  const home = newHome();
  const active = (history: boolean, panel: boolean) => historyActive({ history, panel }, home);
  assert.deepEqual([active(true, true), active(true, false), active(false, true)], [true, false, false]);
  assert.equal(claimHistoryNotice(home), true);
  assert.equal(claimHistoryNotice(home), false);
  assert.equal(active(true, false), false, "told is not a choice");
  writeChoice(data(home), "on");
  assert.deepEqual([active(true, false), active(false, false), claimHistoryNotice(home)], [true, false, false]);
  if (process.platform !== "win32") assert.equal(statSync(join(data(home), CHOICE_FILE)).mode & 0o777, 0o600);
  assert.deepEqual(readdirSync(data(home)), [CHOICE_FILE], "no lock or temporary file left");

  // Someone else is saving: no notice now, and it stays to be given.
  const busy = newHome();
  mkdirSync(data(busy));
  writeFileSync(configLockPath(configPath(busy)), String(process.ppid));
  assert.equal(claimHistoryNotice(busy), false);
  assert.equal(readChoice(data(busy)), undefined);
  assert.equal(readFileSync(configLockPath(configPath(busy)), "utf8"), String(process.ppid));
});
