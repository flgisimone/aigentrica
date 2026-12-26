// F165-05: `panel` and `history` with --off and --on, the option of the registration that wins over them, and the state
// the commands show (PRIV-165-03, PRIV-165-04).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { configPath, DEFAULTS, readConfig, writeConfig, type Config } from "./config.ts";
import { runPanel } from "./doctor.ts";
import { readChoice } from "./history-choice.ts";
import { historyDir, projectKey, runHistory } from "./history.ts";
import { choices, historyLine, panelLine, switchHistory, switchPanel } from "./switches.ts";
import { en } from "./texts/en.ts";
import { T } from "./texts/index.ts";

const homes: string[] = [];
/** A home with the configuration given and AIgentrica registered in Claude Code with `flags`. */
function newHome(config?: Partial<Config>, flags: string[] = []): string {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-switches-")));
  homes.push(home);
  if (config) writeConfig(configPath(home), { ...DEFAULTS, ...config });
  const entry = { command: "/n/node", args: [join(home, ".aigentrica", "launcher", "start.mjs"), ...flags] };
  writeFileSync(join(home, ".claude.json"), JSON.stringify({ mcpServers: { aigentrica: entry } }));
  return home;
}
after(() => homes.forEach((home) => rmSync(home, { recursive: true, force: true })));

const s = T.switches;
const path = "~/.aigentrica/history/";
const config = (home: string) => {
  const read = readConfig(configPath(home));
  return "config" in read ? read.config : undefined;
};
const said = (run: (print: (line: string) => void) => number) => {
  const lines: string[] = [];
  return { code: run((line) => lines.push(line)), lines };
};
const panel = (on: boolean, home: string) => said((print) => switchPanel(on, home, print));
const history = (on: boolean, home: string) => said((print) => switchHistory(on, home, print));
const choice = (home: string) => readChoice(join(home, ".aigentrica"));

test("panel --off and --on: only that entry changes, the history goes on and the command says so", () => {
  const home = newHome({ lang: "it", agents: "aisa" });
  assert.deepEqual(panel(false, home), { code: 0, lines: [s.panelOff, s.stillSaved(path, 90), s.panelBack] });
  assert.deepEqual(config(home), { ...DEFAULTS, lang: "it", agents: "aisa", panel: false });
  assert.deepEqual(choices(home), { panel: "file", history: "on" });
  assert.deepEqual(panel(false, home).lines, [s.panelSame(false)]);
  assert.deepEqual(panel(true, home), { code: 0, lines: [s.panelOn] });
  assert.deepEqual(choices(home), { panel: "on", history: "on" });
  // Already on without a file: nothing is written.
  const fresh = newHome();
  assert.deepEqual(panel(true, fresh).lines, [s.panelSame(true)]);
  assert.equal(existsSync(configPath(fresh)), false);
});

test("panel --off with the history off keeps it off; with the panel already off it does not turn the history on (PRIV-165-01)", () => {
  const off = newHome({ history: false });
  assert.deepEqual(panel(false, off).lines, [s.panelOff, s.staysOff, s.panelBack]);
  assert.deepEqual([choice(off), choices(off).history], [undefined, "off"]);
  const before = newHome({ panel: false });
  assert.deepEqual(panel(false, before).lines, [s.panelSame(false)]);
  assert.deepEqual([choice(before), choices(before).history], [undefined, "unchosen"]);
  // PRIV-165-07: off only in the registration, on in the file: already off all the same.
  const flag = newHome({}, ["--no-panel"]);
  assert.deepEqual(panel(false, flag), { code: 0, lines: [s.panelSame(false)] });
  assert.deepEqual([config(flag)?.panel, choice(flag), choices(flag)], [true, undefined, { panel: "flag", history: "unchosen" }]);
  // F165-REV-02: the panel turned on brings the history with it, and the command says so.
  assert.deepEqual(panel(true, before), { code: 0, lines: [s.panelOn, s.historyOn(path, 90, 50), s.questionsToo] });
  assert.equal(choices(before).history, "on");
});

test("history --off and --on (PRIV-165-03): the saved sessions counted, the choice without the panel, the questions with it", () => {
  const home = newHome({ panel: false });
  const on = s.historyOn(path, 90, 50);
  assert.deepEqual(history(true, home), { code: 0, lines: [on] });
  assert.deepEqual([choice(home), choices(home).history], ["on", "on"]);
  assert.deepEqual(history(true, home).lines, [s.historySame(true)]);

  const dir = join(historyDir(home), projectKey(home));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "20261201T100000Z-cccccccc.jsonl"), "");
  assert.deepEqual(history(false, home).lines, [s.historyOff, s.left(1)]);
  assert.deepEqual([config(home)?.history, choices(home).history], [false, "off"]);
  assert.deepEqual(history(false, home).lines, [s.historySame(false), s.left(1)]);
  assert.match(en.switches.left(1), /^1 saved session remains, .+To delete it:/);
  assert.match(en.switches.left(2), /^2 saved sessions remain, .+To delete them:/);

  const withPanel = newHome({ history: false });
  assert.deepEqual(history(true, withPanel).lines, [on, s.questionsToo]);
  assert.equal(choice(withPanel), "on", "it also holds if the panel is turned off by hand later");
  // The panel is off only in the registration: the file alone would say the history is already on.
  const flag = newHome({}, ["--no-panel"]);
  assert.equal(choices(flag).history, "unchosen");
  assert.deepEqual(history(true, flag).lines, [on]);
  assert.equal(choices(flag).history, "on");
});

test("an option of the registration wins: the choice is saved and the two commands that take it out keep the others (R1)", () => {
  const home = newHome({ panel: false }, ["--lang", "it", "--no-panel", "--agents", "aisa,aiwda-08", "--no-history"]);
  assert.deepEqual(choices(home), { panel: "flag", history: "flag" });
  assert.match(panelLine(choices(home)), /aigentrica-mcp install --drop no-panel$/);
  assert.match(historyLine(choices(home)), /aigentrica-mcp install --drop no-history$/);
  assert.deepEqual(panel(true, home), { code: 0, lines: [s.overridden("--no-panel")] });
  assert.match(s.overridden("--no-panel"), /aigentrica-mcp install --drop no-panel$/);
  assert.equal(config(home)?.panel, true);
  assert.deepEqual(history(true, home).lines, [s.overridden("--no-history")]);
  const forced = newHome({}, ["--panel"]);
  assert.deepEqual(panel(false, forced).lines, [s.overridden("--panel")]);
  assert.equal(choices(forced).panel, "on");
});

test("a file that cannot be used is left as it is, and the command says nothing changed", () => {
  const home = newHome({});
  writeFileSync(configPath(home), "{broken");
  assert.deepEqual(panel(false, home), { code: 1, lines: [s.notSaved(T.server.configRefused.invalid)] });
  assert.deepEqual(history(false, home), { code: 1, lines: [s.notSaved(T.server.configRefused.invalid)] });
  assert.equal(readFileSync(configPath(home), "utf8"), "{broken");
  assert.equal(choice(home), undefined);
});

test("the commands: one switch at a time, and the state in the history command", async () => {
  const home = newHome({});
  const lines: string[] = [];
  const run = (...args: string[]) => runPanel(args, home, async () => assert.fail("no browser"), (line) => lines.push(line), async () => assert.fail("no panel"));
  assert.equal(await run("--off"), 0);
  assert.equal(lines[0], s.panelOff);
  for (const args of [["--off", "--on"], ["--off", "--icon"], ["--on", "--serve"], ["--off", "x"]]) assert.equal(await run(...args), 2, args.join(" "));
  const write = process.stdout.write;
  const error = process.stderr.write;
  let out = "";
  process.stdout.write = ((text: string) => ((out += text), true)) as typeof write;
  process.stderr.write = (() => true) as typeof error;
  try {
    for (const args of [["--off", "--on"], ["--off", "--clear"], ["--on", "--yes"]]) assert.equal(await runHistory(args, home, home), 2, args.join(" "));
    assert.equal(await runHistory(["--off"], home, home), 0);
    assert.equal(await runHistory([], home, home), 0);
  } finally {
    process.stdout.write = write;
    process.stderr.write = error;
  }
  assert.equal(out, `${s.historyOff}\n${s.history.off}\n${T.history.saved(0, 0)}\n`);
  assert.equal(panelLine(choices(home)), s.panel.file);
  assert.equal(historyLine(choices(home)), s.history.off);
});
