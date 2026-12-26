// F165-05: `panel --off`/`--on` and `history --off`/`--on` for every project of the user, from the next session, and the
// state of the two as it really is (PRIV-165-04): the options of the command registered in Claude Code win over
// config.json, and without the panel the history needs the user's choice. Texts: aigentrica-state docs/f165-testi.md §4-§6.
import { canUseConfig, configPath, DEFAULTS, readConfig, updateConfig, type Config } from "./config.ts";
import { clearPreview, historyActive, MAX_DAYS, MAX_SESSIONS, shownHistoryPath } from "./history.ts";
import { fixedEntries, withoutOption } from "./setup.ts";
import { T } from "./texts/index.ts";

export interface Choices {
  /** «file»: off in config.json; «flag»: off because of --no-panel in the registration. */
  panel: "on" | "file" | "flag";
  /** «unchosen»: the panel is off and the user never chose the history without it (PRIV-165-01). */
  history: "on" | "off" | "flag" | "unchosen";
}
type Print = (line: string, error?: boolean) => unknown;
const terminal: Print = (line, error = false) => (error ? process.stderr : process.stdout).write(`${line}\n`);

/** The saved configuration, the defaults without a usable one: as the server starts. */
function saved(home: string): Config {
  const path = configPath(home);
  const read = canUseConfig(path) ? readConfig(path) : undefined;
  return read && "config" in read ? read.config : DEFAULTS;
}

/** What the next session will do. ponytail: only the registration for the user is seen, as in fixedEntries. */
export function choices(home: string): Choices {
  const fixed = fixedEntries(home);
  const { panel, history } = { ...saved(home), ...fixed };
  return {
    panel: panel ? "on" : fixed.panel === false ? "flag" : "file",
    history: historyActive({ panel, history }, home) ? "on" : fixed.history === false ? "flag" : history ? "unchosen" : "off",
  };
}

export const panelLine = ({ panel }: Choices): string => T.switches.panel[panel];
export const historyLine = ({ history }: Choices): string => (history === "on" ? T.switches.history.on(shownHistoryPath, MAX_DAYS, MAX_SESSIONS) : T.switches.history[history]);

/** Saves one entry over the file as it is; false if it could not (already said why). */
function save(home: string, change: Partial<Config>, print: Print, recordWithoutPanel = false): boolean {
  const written = updateConfig(configPath(home), (config) => ({ ...DEFAULTS, ...config, ...change }), { recordWithoutPanel });
  if (!("refused" in written)) return true;
  print(T.switches.notSaved(written.refused === "locked" ? (written.code ?? T.config.unreadable) : T.server.configRefused[written.refused]), true);
  return false;
}

/** The option of the registration that wins over the choice, and how to take it out. */
function overridden(home: string, option: string, print: Print): number {
  print(T.switches.overridden(option));
  for (const command of withoutOption(home, option)) print(`  ${command}`);
  return 0;
}

/** 0 saved or already so, 1 not saved. */
export function switchPanel(on: boolean, home: string, print: Print = terminal): number {
  const s = T.switches;
  const same = saved(home).panel === on;
  // Already so: nothing is written, the history's choice neither.
  if (!same && !save(home, { panel: on }, print)) return 1;
  const fixed = fixedEntries(home).panel;
  if (fixed !== undefined && fixed !== on) return overridden(home, on ? "--no-panel" : "--panel", print);
  if (same) return (print(s.panelSame(on)), 0);
  if (on) return (print(s.panelOn), 0);
  print(s.panelOff);
  print(choices(home).history === "on" ? s.stillSaved(shownHistoryPath, MAX_DAYS) : s.staysOff);
  print(s.panelBack);
  return 0;
}

/** 0 saved or already so, 1 not saved. */
export function switchHistory(on: boolean, home: string, print: Print = terminal): number {
  const s = T.switches;
  const before = saved(home);
  const same = on ? historyActive({ ...before, panel: choices(home).panel === "on" }, home) : !before.history;
  // `--on` always writes the choice, so the history also stays on when the panel is turned off by hand.
  if ((on || !same) && !save(home, { history: on }, print, on)) return 1;
  if (on && fixedEntries(home).history === false) return overridden(home, "--no-history", print);
  if (same) print(s.historySame(on));
  else if (on) {
    print(s.historyOn(shownHistoryPath, MAX_DAYS, MAX_SESSIONS));
    if (choices(home).panel === "on") print(s.questionsToo);
  } else print(s.historyOff);
  const left = on ? 0 : clearPreview(home).sessions;
  if (left > 0) print(s.left(left));
  return 0;
}
