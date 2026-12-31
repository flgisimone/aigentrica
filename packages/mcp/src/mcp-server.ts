// AIgentrica's MCP server on stdio: one prompt per agent and three read-only tools (list_agents, agent and, since F25,
// library, which gives the department library cards; the source URLs stay in sources.json, never to the model).
// With --agents (e.g. --agents aisa,aiwda-08) prompts and tools see only the team; without it, all agents.
// It reads the agents/ files at startup and records no data. Since F29 it reads and, only after the form, writes the
// configuration in ~/.aigentrica/config.json (config.ts): the choices without flags come from there; the configure
// command is a prompt and the configuration form appears at the first call if the file is missing. Since F120 the only
// connection is the version check on the npm registry at startup (update.ts, F23), off with --no-update-check: the
// rating, token totals, measurements and project sending (F20, F27, F29, F61) were removed.
// Since F29 the local panel on 127.0.0.1 is on by default (before only with --panel, F14; --no-panel turns it off) and
// adds the open_panel, ask_user and design tools; since F140-06 it is the single panel of every project
// (panel-process.ts), which this server starts and feeds with its session file, its question files and the history. Since F82 the panel's events (calls, reports,
// questions and answers) also go to the local session history (history.ts), on by default, off with --no-history; only
// the panel reads it, never a tool, and `history --clear` deletes it. Since F165 recording the session and showing the
// page are apart: with the panel off by the user's choice no panel process, browser or session file starts, calls and
// reports are recorded only if the user chose it (historyActive), and ask_user, open_panel and design say what to do.
// Since F32 the names and parameters of tools and prompts are in English (0.9.0, without aliases) and the texts are in the
// language chosen with --lang, with «lang» of the configuration file or with the system's (texts/): instructions, answers, agents, panel.
// Since F60 the eval tool (eval.ts) measures an agent on a test case of examples/: it writes only a temporary copy of the
// project and the result in ~/.aigentrica/eval/, without models and without network.
// Since F145 server.ts, the package's command, loads this file only when no other command is asked for, with the language
// already chosen.
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { checkProject, checkText, hasProblems, missingHandoff } from "./check.ts";
import { coordinateText } from "./coordinate.ts";
import { ARMS, EVAL_CASES, EvalError, judgeOrchestration, judgeRun, loadCase, ORCHESTRATION_CASE, startRun, submitRun } from "./eval.ts";
import { resolveState } from "./github.ts";
import { AGENTS_DIR, loadCatalog, subagentIds, subagentsDir, type Department, type DepartmentCode } from "./catalog.ts";
import { canUseConfig, configForm, configMessage, configPath, DEFAULTS, KEYS, parseConfigForm, readConfig, savedForm, serverFlags, shownPath, updateConfig, type Config, type ConfigKey } from "./config.ts";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { registerDesign, type ToolResult } from "./design-tool.ts";
import { canUseHistory, claimHistoryNotice, historyActive, newSessionId, openHistory, projectKey, pruneHistory, realRoot, type History } from "./history.ts";
import { agentSession, sessionPanel, type Panel } from "./panel.ts";
import { ensurePanel, otherPanel } from "./panel-process.ts";
import { startSession } from "./sessions.ts";
import { readCodeLink } from "./project.ts";
import { effective, settingsProblem, shownSettingsPath } from "./project-settings.ts";
import { INIT_ID } from "./launcher/contract.ts";
import { issueRepo } from "./projects.ts";
import { agentList, agentSummary, agentText, codeName, findAgent, libraryRead, promptName, selectSquad, today, VERSION, type Found, type SquadDepartment } from "./prompt.ts";
import { lang, T } from "./texts/index.ts";
import { fetchLatest, installKind, isNewer, launcherLatest, registryUrl, updateMessage } from "./update.ts";

// An error at startup stops the server with a single line on stderr, which the client shows in its logs. The message may
// contain arguments from the client's configuration: control characters (newline, escape) become \uXXXX.
function fail(message: string): never {
  const safe = message.replace(/\p{Cc}/gu, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  process.stderr.write(`aigentrica: ${safe}\n`);
  process.exit(1);
}
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The package's command, next to this file: the panel is started with it, and its path says how it was installed. */
const COMMAND = join(import.meta.dirname, `server${extname(import.meta.filename)}`);

// Flags fix a choice; those without a flag come from the saved file (F29, config.ts) or from the defaults.
let flags: Partial<Config> = {};
try {
  flags = serverFlags(process.argv.slice(2));
} catch (error) {
  fail(reason(error));
}
const fixed = new Set(Object.keys(flags) as ConfigKey[]);

let full: Department[];
try {
  full = loadCatalog(lang);
} catch (error) {
  // Without the complete catalogue the server does not start: no partial content.
  fail(T.server.catalogUnreadable(AGENTS_DIR, reason(error)));
}

const configFile = configPath();
const configUsable = canUseConfig(configFile);
// The saved file, if present and valid (the team too). An invalid one counts as missing: one line on stderr, without
// the content, and the form rewrites it (SEC-CFG-02).
let saved: Config | undefined;
if (configUsable) {
  const read = readConfig(configFile);
  let invalid = "invalid" in read ? read.invalid : undefined;
  if ("config" in read) {
    try {
      selectSquad(full, read.config.agents || undefined);
      saved = read.config;
    } catch {
      invalid = T.server.squadInvalid;
    }
  }
  if (invalid) process.stderr.write(`aigentrica: ${T.server.configIgnored(shownPath, invalid)}\n`);
}
// F166-04: the project's own settings come before the flags. An unusable file, or a squad this catalogue does not have,
// is left out with one line on stderr.
const settingsRefused = settingsProblem();
if (settingsRefused) process.stderr.write(`aigentrica: ${settingsRefused}\n`);
function ownSquad(agents: string): boolean {
  try {
    selectSquad(full, agents || undefined, true);
    return true;
  } catch (error) {
    process.stderr.write(`aigentrica: ${shownSettingsPath}: ${reason(error)}\n`);
    return false;
  }
}
const inEffect = effective(homedir(), flags, process.cwd(), ownSquad, saved ?? null);
const spec = inEffect.agents.from === "command" ? inEffect.agents.value : inEffect.agents.value || undefined;
const withPanel = inEffect.panel.value;
// F166-08: `panel --on` does not reach a project whose own settings turn the panel off.
const panelOn = inEffect.panel.from === "project" ? `aigentrica-mcp projects panel ${inEffect.panel.project} on` : "aigentrica-mcp panel --on";
const withUpdateCheck = inEffect.updateCheck.value;
const withHistory = inEffect.history.value;
// F172-13: read at startup, so a change applies from the next session; with it on, agent id → name of its subagent.
const subagents = inEffect.subagents.value ? new Map([...subagentIds(full, subagentsDir(lang))].map(([name, id]) => [id, name])) : undefined;

let catalog: SquadDepartment[];
try {
  catalog = selectSquad(full, spec);
} catch (error) {
  fail(reason(error));
}
const all = catalog.flatMap((department) => department.agents.map((agent) => ({ department, agent })));
const codes = catalog.map((d) => d.code) as [DepartmentCode, ...DepartmentCode[]];

// Sentences for the model queued after the answer of the next AIgentrica tool: the new version notice (once) and the
// outcome of a configuration form shown by a prompt.
const notes: string[] = [];
if (withUpdateCheck) {
  const kind = installKind(COMMAND);
  const seen = kind === "launcher" ? Promise.resolve(launcherLatest(homedir())) : fetchLatest(registryUrl());
  void seen.then((version) => {
    if (!version || !isNewer(version, VERSION)) return;
    notes.push(T.server.updateNote(updateMessage(VERSION, version, kind)));
  });
}

// The panel needs local network and git (child process). With the permission model without these permissions, unless a
// flag asked for it, it is skipped silently: the minimum-permission mode of guides/en/reference/installation.md stays as it is. With --panel an error
// stops the server as before; turned on by the file or the default, one line on stderr and the server goes on.
const permission = (process as { permission?: { has(scope: string): boolean } }).permission;
const panelAllowed = !permission || (permission.has("net") && permission.has("child"));
const started = new Date();
// F140-04: one id for the session's history and its file for the single panel, with the history off too.
const session = newSessionId(started);

// PRIV-165-02: at every start, also with the panel or the history off, if the folder can be written (PRIV-HIST-08).
let pruned = false;
try {
  if (canUseHistory()) pruneHistory(homedir(), started.getTime());
  pruned = true;
} catch {
  // Pruning failed (disk, permissions): the session goes on without history.
}

/** The history of this session if it is recorded (F82; F165: without the page only by the user's choice). */
function sessionHistory(page: boolean): History | undefined {
  try {
    return pruned && historyActive({ history: withHistory, panel: page }) ? openHistory(realRoot(process.cwd()), homedir(), started, session) : undefined;
  } catch {
    return undefined;
  }
}

let panel: Panel | undefined;
let history: History | undefined;
/** F166-04: --panel is what turned it on, not the project's own settings. */
const panelAsked = withPanel && inEffect.panel.from === "command";
if (withPanel && (panelAllowed || panelAsked)) {
  try {
    const root = realRoot(process.cwd());
    const stopSession = startSession(root, session, homedir(), started);
    history = sessionHistory(true);
    // F140-06: no page in this process any more: the single panel reads the session file, the questions and the history.
    panel = sessionPanel({ project: projectKey(root), session }, history, () => ensurePanel(COMMAND));
    ensurePanel(COMMAND).catch(() => {});
    if (stopSession) {
      // The session file goes when the session ends; a signal is sent again after it, so the process ends as before.
      process.once("exit", stopSession);
      process.stdin.once("end", stopSession);
      for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
        process.once(signal, () => {
          stopSession();
          process.kill(process.pid, signal);
        });
    }
  } catch (error) {
    if (panelAsked) fail(T.server.panelFailed(reason(error)));
    process.stderr.write(`aigentrica: ${T.server.panelSkipped(reason(error).replace(/\p{Cc}/gu, " "))}\n`);
  }
}
/** F165: off by the user's choice, not for a missing permission or an error, when the panel's tools and the history stay out as before (R10). */
const panelOff = !withPanel;
if (!panel) history = panelOff ? sessionHistory(false) : undefined;
/** #90: the launcher moved an open session to this process. */
let resumed = false;
const agents = agentSession(history, () => resumed);

/** An agent was loaded: it records it in the session (id, code name, role, department and the start of the task). */
function used({ department, agent }: Found, task: string | undefined, taskId?: string): void {
  agents.record({
    id: agent.id,
    codeName: codeName(agent),
    role: agent.role,
    department: `${department.code} · ${department.short}`,
    director: agent.number === 1,
    // The whole task (up to 20,000 characters, the TASK limit): the page shows the first line and the rest on request.
    task: (task ?? "").trim(),
    ...(taskId ? { taskId: taskId.toUpperCase() } : {}),
  });
}

const FORM_TIMEOUT_MS = 5 * 60_000;

// A client may declare forms and close them without showing them: Claude Code's VS Code extension runs in «print
// mode» and answers cancel within a few milliseconds (test F29-07, 2026-11-21). A form closed before UNSEEN_MS was seen
// by nobody: it counts as not shown, and for the rest of the session the flows without forms are used.
const UNSEEN_MS = 300;
let formsShown = true;

/** Does the client show forms (MCP elicitation)? Without them, configure explains how to edit the file. */
function canAsk(): boolean {
  return formsShown && Boolean(server.server.getClientCapabilities()?.elicitation?.form);
}

/** Shows a form. If it comes back closed too early for a person, it throws an error like a form not shown. */
async function elicit(params: Parameters<typeof server.server.elicitInput>[0]) {
  const started = Date.now();
  const result = await server.server.elicitInput(params, { timeout: FORM_TIMEOUT_MS });
  if (result.action !== "accept" && Date.now() - started < UNSEEN_MS) {
    formsShown = false;
    throw new Error("form closed by the client without showing it");
  }
  return result;
}

// The configuration form at the first call of the session: only if the file is missing (or invalid), if it can be saved
// and if at least one choice without a flag remains.
let configAsked = !configUsable || saved !== undefined || fixed.size === KEYS.length;

/** Can the team of a saved file be used with this catalogue? */
function goodSquad(config: Config): boolean {
  try {
    selectSquad(full, config.agents || undefined);
    return true;
  } catch {
    return false;
  }
}

/** The saved choices to start from: an unusable team counts as none, the rest stays (a terminal turned off too). */
const usable = (config: Config | undefined): Config => ({ ...DEFAULTS, ...config, ...(config && !goodSquad(config) ? { agents: "" } : {}) });

/** The file as it is now, not as it was when the session started (F161-ARC-02): the panel may have changed it. */
function savedNow(): Config | undefined {
  const read = readConfig(configFile);
  return "config" in read ? read.config : undefined;
}

/** F165-07 (PRIV-165-04): on in the file, but nothing is recorded, because the panel is off and the user never chose it. */
function historyUnchosen(config: Config): boolean {
  const page = flags.panel ?? config.panel;
  return !fixed.has("history") && config.history && !page && !historyActive({ history: true, panel: false });
}

/**
 * Shows the configuration form and saves the choices. At the first call (`first`) a closed form saves the proposed
 * values, so it does not appear again; from the configure command it saves nothing. Returns the sentence for the model.
 * Only the entries the user changed are written, over the file as it is at that moment (F161-ARC-02).
 */
async function askConfig(first: boolean): Promise<string | undefined> {
  configAsked = true;
  const now = savedNow();
  // The page or another session saved it meanwhile: nothing to ask.
  if (first && now && goodSquad(now)) return undefined;
  // The form proposes the history as it really is: turning it on there is the user's choice, as with `history --on`.
  const unchosen = historyUnchosen(usable(now));
  const base = { ...usable(now), ...(unchosen ? { history: false } : {}) };
  const result = await elicit({ message: configMessage(fixed), requestedSchema: configForm(base, fixed) });
  if (result.action !== "accept" && !first) return T.server.configClosed;
  const chosen = result.action === "accept" ? parseConfigForm(base, result.content) : base;
  if (!chosen) return T.server.configInvalid;
  try {
    selectSquad(full, chosen.agents || undefined, true);
  } catch (error) {
    return T.server.configBadSquad(reason(error));
  }
  // What the form proposed: with no language saved, the one in use (configForm).
  const proposed = { ...base, lang: base.lang || lang };
  const changed: Partial<Config> = Object.fromEntries(KEYS.filter((key) => chosen[key] !== proposed[key] && chosen[key] !== base[key]).map((key) => [key, chosen[key]]));
  // The panel turned on would bring the history with it: an explicit «off» in the same form counts, a missing entry does not.
  if (unchosen && changed.panel && result.content?.history === false) changed.history = false;
  const written = updateConfig(
    configFile,
    (current) => {
      const next = { ...usable(current), ...changed };
      return { ...next, lang: next.lang || chosen.lang };
    },
    { overInvalid: true, recordWithoutPanel: changed.history === true },
  );
  if ("refused" in written) return T.server.configWriteFailed(shownPath, written.refused === "locked" ? (written.code ?? T.config.unreadable) : T.server.configRefused[written.refused]);
  return result.action === "accept" ? T.server.configSaved(shownPath) : T.server.configDefaultsSaved(shownPath);
}

/** At AIgentrica's first call in the session, the configuration form if needed. */
async function firstCall(): Promise<string | undefined> {
  if (configAsked || !canAsk()) return undefined;
  configAsked = true;
  try {
    return await askConfig(true);
  } catch {
    // The client did not show the form: it is tried again at the next session.
    return undefined;
  }
}


// F65-03: in a support folder, aigentrica.json names the code folder; an unusable file only leaves the line out.
function codeAtStart(): string | undefined {
  try {
    const link = readCodeLink(realpathSync(process.cwd()));
    return link && "path" in link ? link.path : undefined;
  } catch {
    return undefined;
  }
}

// F87-06: the brand's spelling in `title`, for the clients that show it. Claude Code (2.1.337) shows instead the
// .mcp.json key from the tool ids, capitalised with the rest in lowercase, so «Aigentrica»: key and ids stay as they are.
const instructions = (codex: boolean) => T.server.instructions({
  agents: all.length,
  departments: catalog.length,
  codes: codes.join(", "),
  example: promptName(all[0]!),
  exampleId: all[0]!.agent.id,
  panel: panel ? "on" : panelOff ? "off" : "none",
  report: Boolean(history),
  code: codeAtStart(),
  subagents: !codex && subagents !== undefined,
  codex,
});
const server = new McpServer(
  { name: "aigentrica", title: "AIgentrica", version: VERSION },
  { instructions: instructions(false) },
);

// Client identity is a presentation hint only. The SDK learns it during initialize.
const isCodex = () => server.server.getClientVersion()?.name === "codex-mcp-client";
const sessionSubagents = () => isCodex() ? undefined : subagents;

const TASK = z.string().max(20_000).optional().describe(T.server.task);
const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
/** The id of a backlog task (F80-03), as `init`'s plan writes it: «F3-02». */
const TASK_ID = /^F\d{1,4}-\d{1,4}$/i;
// Allowed id: an acronym of the whole catalogue (not only of the team, so outside the team is «not found») and two digits.
const ID = new RegExp(`^(?:${full.map((d) => d.code).join("|")})-\\d{2}$`, "i");
const AGENT_ID = z.string().regex(ID, T.server.agentIdFormat).describe(T.server.agentId);

// F87-04: at the session's first AIgentrica call the panel opens in the browser, once, if on and nobody is watching it;
// open_panel and ask_user count as that opening.
let panelShown = false;
let closedNoticed = false;
let otherNoticed = false;
// F165 (PRIV-165-01): with the first answer and not at startup, or a session that never calls AIgentrica would use it up.
let historyNoticed = !panelOff || !withHistory;

/** F140-07: the notice for a panel of a version this session cannot use, null if the panel is usable or off. */
function panelMismatch(): string | null {
  const other = panel ? otherPanel() : null;
  return other && T.server.otherPanel(other, VERSION);
}

/** The same notice when an answer carries it itself: it counts as said, so `remind` does not repeat it. */
function toldMismatch(): string | null {
  const mismatch = panelMismatch();
  if (mismatch) otherNoticed = true;
  return mismatch;
}

function showPanelOnce(): void {
  if (!panelShown) showPanel();
}

/** Opens the single panel on this project if no page of it is open, starting the panel if it is not running. */
function showPanel(): void {
  panelShown = true;
  void panel?.open(true).catch(() => {});
}

/** Queued after a tool's answer: the pending sentences (new version, outcome of a form). */
function remind<T extends ToolResult>(result: T, ...extra: (string | undefined)[]): T {
  showPanelOnce();
  // F122-05: the last page was closed: once per session, the command to reopen it; the browser does not reopen.
  if (!closedNoticed && panel?.closedAfterViewing()) {
    closedNoticed = true;
    notes.push(isCodex() ? T.server.codexPanelClosed : T.server.panelClosed);
  }
  const mismatch = otherNoticed ? null : panelMismatch();
  if (mismatch) {
    otherNoticed = true;
    notes.push(mismatch);
  }
  if (!historyNoticed) {
    historyNoticed = true;
    if (claimHistoryNotice()) notes.push(T.server.historyNews);
  }
  const lines = [...extra.filter((line) => line !== undefined), ...notes.splice(0)];
  if (lines.length === 0) return result;
  return { ...result, content: [...result.content, ...lines.map((text) => ({ type: "text" as const, text }))] };
}

// F165: the report is asked for only when it is kept.
// F170 (R42): read from the registry at every call, so a change of repository applies to the session already open.
const textOptions = () => ({ report: Boolean(history), issues: issueRepo() ?? null, subagents: sessionSubagents() !== undefined, codex: isCodex() });

// F41-01: the departments for which this session already received whole common rules and library index. A stdio
// server lives as long as the session; subagents and contexts after /compact ask for them with full_rules.
const rulesSent = new Set<string>();

/** The options of an agent's text; `full` forces whole rules and index. The department stays marked as sent. */
function agentOptions({ department }: Found, full: boolean) {
  const known = !full && rulesSent.has(department.code);
  rulesSent.add(department.code);
  return { ...textOptions(), known };
}

for (const found of all) {
  const title = `${codeName(found.agent)} — ${found.agent.role}`;
  server.registerPrompt(
    promptName(found),
    { title, description: agentSummary(found), argsSchema: { task: TASK } },
    async ({ task }) => {
      // A prompt has no tool answer: the forms' outcome goes to the next one.
      const note = await firstCall();
      if (note) notes.push(note);
      used(found, task);
      return {
        description: title,
        // A prompt is invoked by hand, one at a time: always the whole text (F41).
        messages: [{ role: "user", content: { type: "text", text: agentText(found, task, agentOptions(found, true)) } }],
      };
    },
  );
}

/** The answer of the configure command: a message for the model. */
const said = (title: string, text: string) => ({ description: title, messages: [{ role: "user" as const, content: { type: "text" as const, text } }] });

// F178-03: a whole phase with one go-ahead. It only reads; the text is in coordinate.ts.
{
  const t = T.server.coordinate;
  server.registerPrompt(
    "coordinate",
    { title: t.title, description: t.description, argsSchema: { phase: z.string().optional().describe(t.phase) } },
    async ({ phase }) => {
      const note = await firstCall();
      if (note) notes.push(note);
      try {
        const root = realpathSync(process.cwd());
        if (!existsSync(join(root, "plan", "README.md"))) return said(t.title, t.noPlan);
        const state = await resolveState(root);
        const problems = checkProject(root, state).filter((issue) => hasProblems([issue])).length;
        const agents = new Set(all.map((found) => found.agent.id));
        return said(t.title, coordinateText(state, problems, { phase, subagents: sessionSubagents() !== undefined, code: codeAtStart() !== undefined, agents }));
      } catch {
        return said(t.title, t.unreadable);
      }
    },
  );
}

{
  const t = T.server.configure;
  server.registerPrompt("configure", { title: t.title, description: t.description(shownPath) }, async () => {
    if (!configUsable) return said(t.title, t.noPermission(shownPath));
    if (fixed.size === KEYS.length) return said(t.title, t.allFixed(shownPath));
    // F161-ARC-03: with the panel the user changes the entries in its page; the model writes the file only without it.
    const noForms = () => {
      const now = usable(savedNow());
      const current = JSON.stringify(savedForm(now));
      if (panel) return said(t.title, t.noFormsPanel(current, t.flagsNote));
      return said(t.title, [t.noForms(current, shownPath, t.flagsNote), ...(historyUnchosen(now) ? [T.switches.history.unchosen] : [])].join("\n"));
    };
    if (!canAsk()) return noForms();
    try {
      return said(t.title, (await askConfig(false)) ?? T.server.configClosed);
    } catch {
      return panel ? noForms() : said(t.title, t.formNotShown(shownPath, t.flagsNote));
    }
  });
}

server.registerTool(
  "list_agents",
  {
    title: T.server.listAgents.title,
    description: T.server.listAgents.description,
    inputSchema: { department: z.enum(codes).optional().describe(T.server.listAgents.department) },
    annotations: READ_ONLY,
  },
  async ({ department }) => {
    const setup = await firstCall();
    return remind({ content: [{ type: "text", text: agentList(catalog, department, sessionSubagents(), isCodex()) }] }, setup);
  },
);

server.registerTool(
  "agent",
  {
    title: T.server.agent.title,
    description: T.server.agent.description,
    inputSchema: {
      id: AGENT_ID,
      task: TASK,
      full_rules: z.boolean().optional().describe(T.server.agent.fullRules),
      // F80-03: only the format is checked; an id the plan does not have still loads the agent.
      task_id: z.string().regex(TASK_ID, T.server.agent.taskIdFormat).optional().describe(T.server.agent.taskId),
    },
    annotations: READ_ONLY,
  },
  async ({ id, task, full_rules, task_id }) => {
    const found = findAgent(catalog, id);
    if (!found) return { isError: true, content: [{ type: "text", text: T.server.agent.notFound }] };
    const setup = await firstCall();
    used(found, task, task_id);
    return remind({ content: [{ type: "text", text: agentText(found, task, agentOptions(found, full_rules ?? false)) }] }, setup);
  },
);

const CARD_ID = z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/, T.server.library.cardIdFormat);

server.registerTool(
  "library",
  {
    title: T.server.library.title,
    description: T.server.library.description,
    inputSchema: {
      id: AGENT_ID,
      cards: z.array(CARD_ID).min(1).max(10).optional().describe(T.server.library.cards),
    },
    annotations: READ_ONLY,
  },
  ({ id, cards: wanted }) => {
    const found = findAgent(catalog, id);
    if (!found) return { isError: true, content: [{ type: "text", text: T.server.agent.notFound }] };
    const read = libraryRead(found, wanted, today());
    if ("error" in read) return { isError: true, content: [{ type: "text", text: read.error }] };
    return remind({ content: [{ type: "text", text: read.text }] });
  },
);

// F42: the format of plan/ and audit/ of the project folder, without models; it only reads.
server.registerTool(
  "check",
  // F141-05: it reads GitHub when the project is configured, so the world is open.
  { title: T.server.check.title, description: T.server.check.description, annotations: { ...READ_ONLY, openWorldHint: true } },
  async () => {
    let root: string;
    try {
      root = realpathSync(process.cwd());
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: T.server.check.unreadable(reason(error)) }] };
    }
    // F141-05: the state from its source, as the check command.
    const state = await resolveState(root);
    return remind({ content: [{ type: "text", text: checkText(checkProject(root, state), state) }] });
  },
);

// F60: an agent's evaluation on a test case, in three stateless steps. It writes only the temporary copy (start) and the
// result in ~/.aigentrica/eval/ (judge); no models, no network. F62: the director measures the department's team, and
// orchestration-newsletter reads only the tool calls of a Claude Code session file.
server.registerTool(
  "eval",
  {
    title: T.eval.title,
    description: T.eval.description,
    inputSchema: {
      action: z.enum(["start", "submit", "judge"]).describe(T.eval.action),
      case: z.enum([...EVAL_CASES, ORCHESTRATION_CASE]).describe(T.eval.caseName),
      agent: AGENT_ID.optional().describe(T.eval.agent),
      session: z.string().max(4096).optional().describe(T.eval.session),
      panel: z.boolean().optional().describe(T.eval.panel),
      report: z.string().max(500_000).optional().describe(T.eval.report),
      verdicts: z.string().max(200_000).optional().describe(T.eval.verdicts),
      client: z.string().max(200).optional().describe(T.eval.client),
      model: z.string().max(200).optional().describe(T.eval.model),
      effort: z.string().max(200).optional().describe(T.eval.effort),
      tokens: z.number().int().nonnegative().optional().describe(T.eval.tokens),
      arm: z.enum(ARMS).optional().describe(T.eval.arm),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  ({ action, case: name, agent, report, verdicts, session, panel, ...who }) => {
    const text = (value: string) => remind({ content: [{ type: "text" as const, text: value }] });
    const error = (value: string) => ({ isError: true, content: [{ type: "text" as const, text: value }] });
    try {
      if (name === ORCHESTRATION_CASE) {
        if (who.arm === "without") return error(T.eval.noWithout);
        if (action === "start") return text(T.eval.orchestrationStart(VERSION));
        if (action !== "judge") return error(T.eval.usage);
        if (session === undefined) return error(T.eval.missing("session", action));
        if (panel === undefined) return error(T.eval.missing("panel", action));
        const { result, details, path } = judgeOrchestration(session, panel, who);
        return text(T.eval.orchestrationResult(result, details, path));
      }
      if (agent === undefined) return error(T.eval.missing("agent", action));
      const c = loadCase(name);
      if (action === "start") {
        const found = findAgent(selectSquad(full), agent);
        if (!found) return error(T.server.agent.notFound);
        const { dir, text: agentTextForRun } = startRun(c, found, undefined, undefined, who.arm);
        return text(`${T.eval.started(dir, c.name, found.agent.id, who.arm)}\n\n${agentTextForRun}`);
      }
      if (report === undefined) return error(T.eval.missing("report", action));
      if (action === "submit") return text(`${T.eval.submitted}\n\n${submitRun(c, agent, report, undefined, who.arm).task}`);
      if (verdicts === undefined) return error(T.eval.missing("verdicts", action));
      const { result, path } = judgeRun(c, agent, report, verdicts, who);
      return text(T.eval.result(result, path));
    } catch (e) {
      if (e instanceof EvalError) return error(e.message);
      throw e;
    }
  },
);

if (panel || panelOff) registerPanelTools(panel);

/** Without `panel` (F165: off by the user's choice) the tools stay, so the AGENTS.md of today's projects still holds. */
function registerPanelTools(panel: Panel | undefined) {
  const off = T.server.panelOff;
  const PROGRESS_MS = 30_000;
  // Claude Code interrupts a stdio tool after 30 minutes without answer or progress (plan/14-pannello.md, F14-01).
  const WAIT_WITH_PROGRESS_MS = 4 * 60 * 60_000;
  const WAIT_WITHOUT_PROGRESS_MS = 25 * 60_000;

  server.registerTool(
    "open_panel",
    {
      title: T.server.openPanel.title,
      description: T.server.openPanel.description,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      if (!panel) return remind({ content: [{ type: "text", text: off.openPanel(panelOn) }] });
      panelShown = true;
      // F151-11: the address, with a one-time code, only if the browser did not start (the user's choice, 2026-12-23).
      const opened = await panel.open();
      if (!opened) return { isError: true, content: [{ type: "text", text: panelMismatch() ?? T.server.openPanel.failed }] };
      const o = T.server.openPanel;
      const text = typeof opened === "object" ? o.notOpened(opened.address) : opened === "opened" ? o.opened : opened === "opening" ? o.opening : o.shown;
      return remind({ content: [{ type: "text", text }] });
    },
  );

  const r = T.server.report;
  server.registerTool(
    "report",
    {
      title: r.title,
      description: r.description,
      inputSchema: { id: AGENT_ID, summary: z.string().min(1).max(4000).describe(r.summary) },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ id, summary }) => {
      const found = findAgent(catalog, id);
      const kept = found ? agents.report(found.agent.id, summary.trim()) : "unknown";
      if (!found || kept === "unknown") return { isError: true, content: [{ type: "text", text: r.notLoaded }] };
      const name = codeName(found.agent);
      if (kept === "unsaved") return remind({ content: [{ type: "text", text: r.unsaved(name) }] });
      // F42: a handover without one of the three parts is saved anyway, with a warning for the model.
      const missing = missingHandoff(summary).map((part) => r.parts[part]);
      return remind({ content: [{ type: "text", text: panel ? r.saved(name) : r.savedHistory(name) }] }, missing.length ? r.missing(missing.join(", ")) : undefined);
    },
  );

  const a = T.server.askUser;
  const option = z.object({
    label: z.string().min(1).max(80).describe(a.label),
    description: z.string().max(500).describe(a.optionDescription),
  });

  server.registerTool(
    "ask_user",
    {
      title: a.title,
      description: a.description,
      inputSchema: {
        question: z.string().min(1).max(2000).describe(a.question),
        header: z.string().max(40).optional().describe(a.header),
        options: z.array(option).min(2).max(4).describe(a.options),
        multiple: z.boolean().optional().describe(a.multiple),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ question, header, options, multiple }, extra) => {
      if (!panel) return remind({ content: [{ type: "text", text: off.askUser }] });
      const labels = options.map((o) => o.label);
      if (new Set(labels).size !== labels.length) {
        return { isError: true, content: [{ type: "text", text: a.duplicate }] };
      }
      // F140-07: a panel that cannot read this session's question would never show it: the choice goes to the terminal.
      const mismatch = toldMismatch();
      if (mismatch) return { content: [{ type: "text", text: mismatch }] };
      const progressToken = extra._meta?.progressToken;
      const wait = progressToken === undefined ? WAIT_WITHOUT_PROGRESS_MS : WAIT_WITH_PROGRESS_MS;
      let progress = 0;
      const ticker =
        progressToken === undefined
          ? undefined
          : setInterval(() => {
              extra
                .sendNotification({
                  method: "notifications/progress",
                  params: { progressToken, progress: ++progress, message: a.waiting },
                })
                .catch(() => {});
            }, PROGRESS_MS);
      showPanel();
      try {
        const answer = await panel.ask(
          { question, header: header ?? "", options, multiple: multiple ?? false },
          AbortSignal.any([extra.signal, AbortSignal.timeout(wait)]),
          { kind: "ask_user", expiresAt: new Date(Date.now() + wait) },
        );
        const chosen = answer.choices.length ? a.chosen(answer.choices.join("; ")) : a.none;
        return remind({ content: [{ type: "text", text: answer.note ? `${chosen}\n${a.note(answer.note)}` : chosen }] });
      } catch {
        return {
          content: [{ type: "text", text: a.timeout(Math.round(wait / 60_000)) }],
        };
      } finally {
        clearInterval(ticker);
      }
    },
  );

  registerDesign(server, { panel, panelOn, wait: WAIT_WITHOUT_PROGRESS_MS, panelMismatch, toldMismatch, showPanel, remind });
}

const transport = new StdioServerTransport();
// The SDK takes static instructions before it knows the client. Adapt only the initialize reply.
const send = transport.send.bind(transport);
transport.send = (message) => {
  if ("result" in message && "serverInfo" in message.result && "protocolVersion" in message.result && isCodex()) {
    return send({ ...message, result: { ...message.result, instructions: instructions(true) } });
  }
  return send(message);
};
await server.connect(transport);
const receive = transport.onmessage;
transport.onmessage = (message) => {
  if ("method" in message && message.method === "initialize" && "id" in message) resumed = message.id === INIT_ID;
  receive?.(message);
};
// With the panel, an open page keeps the process alive: when the client closes stdio, the server exits.
if (panel) process.stdin.on("close", () => process.exit(0));
