#!/usr/bin/env node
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
// the panel reads it, never a tool, and `history --clear` deletes it.
// Since F32 the names and parameters of tools and prompts are in English (0.9.0, without aliases) and the texts are in the
// language chosen with --lang, with «lang» of the configuration file or with the system's (texts/): instructions, answers, agents, panel.
// Since F60 the eval tool (eval.ts) measures an agent on a test case of examples/: it writes only a temporary copy of the
// project and the result in ~/.aigentrica/eval/, without models and without network.
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { parseArgs } from "node:util";
import { checkProject, checkText, missingHandoff } from "./check.ts";
import { ARMS, EVAL_CASES, EvalError, judgeOrchestration, judgeRun, loadCase, ORCHESTRATION_CASE, startRun, submitRun } from "./eval.ts";
import { resolveState } from "./github.ts";
import { AGENTS_DIR, loadCatalog, type Department, type DepartmentCode } from "./catalog.ts";
import { canUseConfig, configForm, configMessage, configPath, DEFAULTS, KEYS, migrateLegacyConfig, parseConfigForm, readConfig, shownPath, writeConfig, type Config, type ConfigKey } from "./config.ts";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { authorise, beginReview, ignoreStitch, importable, importOptions, IMPORT_DISCARD, IMPORT_OFF, IMPORT_PLAN, noticeAccepted, planScreenFromNote, offPlanId, STITCH_ID, briefColours, decideReview, DesignError, DEVICES, MAX_BRIEF_BYTES, MAX_HTML_BYTES, readBrief, readDesign, readPlanScreens, readyToAuthorise, recordNotice, replaceSection, routes, saveBrief, saveBriefSection, savePlanned, SLUG, SOURCES, storeRevision } from "./design.ts";
import { canUseHistory, newSessionId, openHistory, projectKey, realRoot, type History } from "./history.ts";
import { openBrowser, sessionPanel, type Panel } from "./panel.ts";
import { ensurePanel, otherPanel } from "./panel-process.ts";
import { startSession } from "./sessions.ts";
import { readCodeLink } from "./project.ts";
import { agentList, agentSummary, agentText, codeName, findAgent, libraryRead, promptName, selectSquad, today, VERSION, type Found, type SquadDepartment } from "./prompt.ts";
import { chooseLang, isLang, lang, setLang, T } from "./texts/index.ts";
import { fetchLatest, installKind, isNewer, registryUrl, updateMessage } from "./update.ts";

// An error at startup stops the server with a single line on stderr, which the client shows in its logs. The message may
// contain arguments from the client's configuration: control characters (newline, escape) become \uXXXX.
function fail(message: string): never {
  const safe = message.replace(/\p{Cc}/gu, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  process.stderr.write(`aigentrica: ${safe}\n`);
  process.exit(1);
}
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

// The language (F32) is chosen before anything else, for init, add and install too: --lang, then the saved file, then the
// system. Here --lang is looked up by hand among the arguments; the commands' parseArgs then check its value.
{
  const args = process.argv.slice(2);
  const at = args.findIndex((arg) => arg === "--lang" || arg.startsWith("--lang="));
  const flag = at === -1 ? undefined : args[at]!.includes("=") ? args[at]!.slice("--lang=".length) : args[at + 1];
  migrateLegacyConfig();
  const file = configPath();
  const read = canUseConfig(file) ? readConfig(file) : undefined;
  setLang(chooseLang(isLang(flag) ? flag : undefined, read && "config" in read ? read.config.lang : undefined));
}

// `init` (F18) creates a project and exits, without starting the server: it writes the project files (init.ts).
// `add` and `install` (F23) register the server in Claude Code and exit (setup.ts).
if (process.argv[2] === "init") {
  const { runInit } = await import("./init.ts");
  process.exit(await runInit(process.argv.slice(3)));
}
// `check` (F42) checks the format of plan/ and audit/ and exits: 1 if it finds problems, for CI (check.ts).
if (process.argv[2] === "check") {
  const { runCheck } = await import("./check.ts");
  process.exit(await runCheck(process.argv.slice(3)));
}
// `eval` (F60) runs a step of an agent's evaluation on a test case and exits (eval.ts).
if (process.argv[2] === "eval") {
  const { runEval } = await import("./eval.ts");
  process.exit(runEval(process.argv.slice(3)));
}
// `reminder` (F44-08) adds the reminder to .claude/settings.json of an existing project and exits (init.ts).
if (process.argv[2] === "reminder") {
  const { runReminder } = await import("./init.ts");
  process.exit(runReminder(process.argv.slice(3)));
}
// `list`, `agent` and `library` (F58-07): the read-only CLI of the catalogue, prints and exits (cli.ts).
if (process.argv[2] === "list" || process.argv[2] === "agent" || process.argv[2] === "library") {
  const { runCli } = await import("./cli.ts");
  process.exit(runCli(process.argv[2], process.argv.slice(3)));
}
// `history` (F82-05) shows the local session history of the current folder or, with --clear, deletes it, and exits.
if (process.argv[2] === "history") {
  const { runHistory } = await import("./history.ts");
  process.exit(await runHistory(process.argv.slice(3)));
}
// `projects` (F140-03) lists, adds and removes the folders of the registry the single panel reads, and exits (projects.ts).
if (process.argv[2] === "projects") {
  const { runProjects } = await import("./projects.ts");
  process.exit(await runProjects(process.argv.slice(3)));
}
// `token` (F141-03) saves, shows and removes the GitHub read token in the system keychain, and exits (credentials.ts).
if (process.argv[2] === "token") {
  const { runToken } = await import("./credentials.ts");
  process.exit(await runToken(process.argv.slice(3)));
}
// `doctor`, `status` and `backup` (F83): installation check, project summary, copy of the local data; they exit (doctor.ts, backup.ts).
if (process.argv[2] === "doctor") {
  const { runDoctor } = await import("./doctor.ts");
  process.exit(await runDoctor(process.argv.slice(3)));
}
// `panel` (F122-04) reopens the project's panel in the browser from the terminal, without the model, and exits.
if (process.argv[2] === "panel") {
  const { runPanel } = await import("./doctor.ts");
  process.exit(await runPanel(process.argv.slice(3)));
}
if (process.argv[2] === "status") {
  const { runStatus } = await import("./doctor.ts");
  process.exit(runStatus(process.argv.slice(3)));
}
if (process.argv[2] === "backup") {
  const { runBackup } = await import("./backup.ts");
  process.exit(runBackup(process.argv.slice(3)));
}
if (process.argv[2] === "add" || process.argv[2] === "install") {
  const { runSetup } = await import("./setup.ts");
  process.exit(runSetup(process.argv[2], process.argv.slice(3)));
}
// Flags fix a choice; those without a flag come from the saved file (F29, config.ts) or from the defaults.
const flags: Partial<Config> = {};
try {
  const { values } = parseArgs({
    options: {
      lang: { type: "string" },
      agents: { type: "string" },
      panel: { type: "boolean" },
      "no-panel": { type: "boolean" },
      // ponytail: accepted and ignored since F120 (2.2.0), so a client configuration written before still starts; to remove at 3.0.
      "no-ratings": { type: "boolean" },
      "no-update-check": { type: "boolean" },
      "no-history": { type: "boolean" },
    },
  });
  if (values.panel && values["no-panel"]) throw new Error(T.server.panelBoth);
  if (values.lang !== undefined) {
    if (!isLang(values.lang)) throw new Error(T.server.langInvalid(values.lang));
    flags.lang = values.lang;
  }
  if (values.agents !== undefined) flags.agents = values.agents;
  if (values.panel) flags.panel = true;
  if (values["no-panel"]) flags.panel = false;
  if (values["no-update-check"]) flags.updateCheck = false;
  if (values["no-history"]) flags.history = false;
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
const settings: Config = { ...DEFAULTS, ...saved, ...flags };
const spec = flags.agents ?? (settings.agents || undefined);
const { panel: withPanel, updateCheck: withUpdateCheck } = settings;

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
  void fetchLatest(registryUrl()).then((version) => {
    if (!version || !isNewer(version, VERSION)) return;
    notes.push(T.server.updateNote(updateMessage(VERSION, version, installKind(import.meta.filename))));
  });
}

// The panel needs local network and git (child process). With the permission model without these permissions, unless a
// flag asked for it, it is skipped silently: the README's minimum-permission mode stays as it is. With --panel an error
// stops the server as before; turned on by the file or the default, one line on stderr and the server goes on.
const permission = (process as { permission?: { has(scope: string): boolean } }).permission;
const panelAllowed = !permission || (permission.has("net") && permission.has("child"));
let panel: Panel | undefined;
if (withPanel && (panelAllowed || flags.panel)) {
  try {
    const root = realRoot(process.cwd());
    const started = Date.now();
    // F82: the history only with the panel, which shows it; without write permission it stays off (PRIV-HIST-08).
    // F140-04: one id for the session's history and its file for the single panel, with the history off too.
    const session = newSessionId(new Date(started));
    let history: History | undefined;
    try {
      if (settings.history && canUseHistory()) history = openHistory(root, homedir(), new Date(started), session);
    } catch {
      // Pruning failed (disk, permissions): the session goes on without history.
    }
    // F140-06: no page in this process any more: the single panel reads the session file, the questions and the history.
    panel = sessionPanel({ project: projectKey(root), session }, history, () => ensurePanel(import.meta.filename));
    const stopSession = startSession(root, session, homedir(), new Date(started));
    ensurePanel(import.meta.filename).catch(() => {});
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
    if (flags.panel) fail(T.server.panelFailed(reason(error)));
    process.stderr.write(`aigentrica: ${T.server.panelSkipped(reason(error).replace(/\p{Cc}/gu, " "))}\n`);
  }
}


/** An agent was loaded: it records it in the panel (id, code name, role, department and the start of the task). */
function used({ department, agent }: Found, task: string | undefined, taskId?: string): void {
  panel?.record({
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

/**
 * Shows the configuration form and saves the choices. At the first call (`first`) a closed form saves the proposed
 * values, so it does not appear again; from the configure command it saves nothing. Returns the sentence for the model.
 */
async function askConfig(first: boolean): Promise<string> {
  configAsked = true;
  const base = { ...DEFAULTS, ...saved };
  const result = await elicit({ message: configMessage(fixed), requestedSchema: configForm(base, fixed) });
  if (result.action !== "accept" && !first) return T.server.configClosed;
  const chosen = result.action === "accept" ? parseConfigForm(base, result.content) : base;
  if (!chosen) return T.server.configInvalid;
  try {
    selectSquad(full, chosen.agents || undefined, true);
  } catch (error) {
    return T.server.configBadSquad(reason(error));
  }
  try {
    writeConfig(configFile, chosen);
  } catch (error) {
    return T.server.configWriteFailed(shownPath, (error as NodeJS.ErrnoException).code ?? reason(error));
  }
  saved = chosen;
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
const server = new McpServer(
  { name: "aigentrica", title: "AIgentrica", version: VERSION },
  {
    instructions: T.server.instructions({
      agents: all.length,
      departments: catalog.length,
      codes: codes.join(", "),
      example: promptName(all[0]!),
      exampleId: all[0]!.agent.id,
      panel: Boolean(panel),
      code: codeAtStart(),
    }),
  },
);

const TASK = z.string().max(20_000).optional().describe(T.server.task);
const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
/** The id of a backlog task (F80-03), as `init`'s plan writes it: «F3-02». */
const TASK_ID = /^F\d{1,4}-\d{1,4}$/i;
// Allowed id: an acronym of the whole catalogue (not only of the team, so outside the team is «not found») and two digits.
const ID = new RegExp(`^(?:${full.map((d) => d.code).join("|")})-\\d{2}$`, "i");
const AGENT_ID = z.string().regex(ID, T.server.agentIdFormat).describe(T.server.agentId);
type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

// F87-04: at the session's first AIgentrica call the panel opens in the browser, once, if on and nobody is watching it;
// open_panel and ask_user count as that opening.
let panelShown = false;
let closedNoticed = false;
let otherNoticed = false;

/** F140-07: the notice for a panel of a version this session cannot use, null if the panel is usable or off. */
function panelMismatch(): string | null {
  const other = panel ? otherPanel() : null;
  return other && T.server.otherPanel(other, VERSION);
}
function showPanelOnce(): void {
  if (!panelShown) showPanel();
}

/** Opens the single panel on this project if no page of it is open, starting the panel if it is not running. */
function showPanel(): void {
  panelShown = true;
  void panel
    ?.url()
    .then((url) => {
      if (url && !panel?.hasViewers()) void openBrowser(url);
    })
    .catch(() => {});
}

/** Queued after a tool's answer: the pending sentences (new version, outcome of a form). */
function remind<T extends ToolResult>(result: T, ...extra: (string | undefined)[]): T {
  showPanelOnce();
  // F122-05: the last page was closed: once per session, the command to reopen it; the browser does not reopen.
  if (!closedNoticed && panel?.closedAfterViewing()) {
    closedNoticed = true;
    notes.push(T.server.panelClosed);
  }
  const mismatch = otherNoticed ? null : panelMismatch();
  if (mismatch) {
    otherNoticed = true;
    notes.push(mismatch);
  }
  const lines = [...extra.filter((line) => line !== undefined), ...notes.splice(0)];
  if (lines.length === 0) return result;
  return { ...result, content: [...result.content, ...lines.map((text) => ({ type: "text" as const, text }))] };
}

const textOptions = () => ({ report: Boolean(panel) });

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

{
  const t = T.server.configure;
  server.registerPrompt("configure", { title: t.title, description: t.description(shownPath) }, async () => {
    if (!configUsable) return said(t.title, t.noPermission(shownPath));
    if (fixed.size === KEYS.length) return said(t.title, t.allFixed(shownPath));
    if (!canAsk()) return said(t.title, t.noForms(JSON.stringify({ version: 1, ...DEFAULTS, ...saved }), shownPath, t.flagsNote));
    try {
      return said(t.title, await askConfig(false));
    } catch {
      return said(t.title, t.formNotShown(shownPath, t.flagsNote));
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
    return remind({ content: [{ type: "text", text: agentList(catalog, department) }] }, setup);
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

if (panel) registerPanelTools(panel);

function registerPanelTools(panel: Panel) {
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
      panelShown = true;
      const url = await panel.url();
      if (!url) return { isError: true, content: [{ type: "text", text: panelMismatch() ?? T.server.openPanel.failed }] };
      void openBrowser(url);
      return remind({
        content: [{ type: "text", text: T.server.openPanel.opened(url) }],
      });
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
      if (!found || !panel.report(found.agent.id, summary.trim())) return { isError: true, content: [{ type: "text", text: r.notLoaded }] };
      // F42: a handover without one of the three parts is saved anyway, with a warning for the model.
      const missing = missingHandoff(summary).map((part) => r.parts[part]);
      return remind({ content: [{ type: "text", text: r.saved(codeName(found.agent)) }] }, missing.length ? r.missing(missing.join(", ")) : undefined);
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
      const labels = options.map((o) => o.label);
      if (new Set(labels).size !== labels.length) {
        return { isError: true, content: [{ type: "text", text: a.duplicate }] };
      }
      // F140-07: a panel that cannot read this session's question would never show it: the choice goes to the terminal.
      const mismatch = panelMismatch();
      if (mismatch) {
        otherNoticed = true;
        return { content: [{ type: "text", text: mismatch }] };
      }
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

  registerDesign(panel, WAIT_WITHOUT_PROGRESS_MS);
}

/**
 * F108-04: the Design Studio's tool (design.ts). Only with the panel: the server asks the notice, the reviews and the
 * authorisation there itself, so what is recorded is the user's answer, never the model's word (ADR-04).
 * `ponytail:` without the panel there is no tool; the client's forms can be added if a client needs them.
 */
function registerDesign(panel: Panel, wait: number) {
  const d = T.design;
  const text = (value: string, isError = false): ToolResult => ({ ...(isError ? { isError } : {}), content: [{ type: "text", text: value }] });
  /** No answer; with a panel of another version (F140-07) the notice says why, every time, as ask_user does. */
  function noAnswer(): ToolResult {
    const mismatch = panelMismatch();
    if (mismatch) otherNoticed = true;
    return remind(text(d.noAnswer), mismatch ?? undefined);
  }
  /** The user's choice among `options` (label → value), with the note; undefined without an answer. */
  async function choose<V extends string>(header: string, question: string, options: { label: string; description: string; value: V }[], signal: AbortSignal) {
    if (panelMismatch()) return undefined;
    showPanel();
    try {
      const answer = await panel.ask({ header, question, options: options.map(({ label, description }) => ({ label, description })), multiple: false }, AbortSignal.any([signal, AbortSignal.timeout(wait)]), { kind: "design", expiresAt: new Date(Date.now() + wait) });
      const picked = options.find((o) => o.label === answer.choices[0]);
      return picked ? { value: picked.value, note: answer.note } : undefined;
    } catch {
      return undefined;
    }
  }

  server.registerTool(
    "design",
    {
      title: d.title,
      description: d.description,
      inputSchema: {
        action: z.enum(["brief", "screens", "notice", "store", "review", "authorise", "import"]).describe(d.action),
        project: z.string().regex(SLUG).describe(d.project),
        name: z.string().max(120).optional().describe(d.name),
        text: z.string().max(MAX_BRIEF_BYTES).optional().describe(d.text),
        section: z.string().min(1).max(120).regex(/^[^\n#]+$/).optional().describe(d.section),
        screen: z.string().regex(SLUG).optional().describe(d.screen),
        device: z.enum(DEVICES).optional().describe(d.device),
        html: z.string().max(MAX_HTML_BYTES).optional().describe(d.html),
        path: z.string().min(1).max(1000).optional().describe(d.path),
        extra: z.string().max(500).optional().describe(d.extra),
        route: z.string().max(200).regex(/^\/\S*$/).optional().describe(d.route),
        source: z.enum(SOURCES).optional().describe(d.source),
        stitch_screen: z.string().regex(STITCH_ID).optional().describe(d.stitchScreen),
        screens: z
          .array(z.strictObject({ id: z.string().regex(STITCH_ID), title: z.string().max(200) }))
          .max(200)
          .optional()
          .describe(d.importScreens),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ action, project, name, text: brief, section, screen, device, html, path, extra: reason, route, source, stitch_screen, screens: stitchScreens }, extra) => {
      try {
        const root = realpathSync(process.cwd());
        if (action === "brief") {
          if (brief === undefined) return text(d.missing("text"), true);
          if (section) {
            saveBriefSection(root, project, section, brief);
            return remind(text(d.sectionSaved(project, section.trim())));
          }
          saveBrief(root, project, name, brief);
          return remind(text(d.briefSaved(project)));
        }
        if (action === "screens") {
          if (!readDesign(root, project)) throw new DesignError("no-project", project);
          const found = readPlanScreens(root);
          const { design, first, added, removed } = savePlanned(root, project, found.planned);
          const lines = found.skipped.map((s) => d.skippedLine(s.file, s.line, d.skipped[s.reason]!));
          if (!found.planned) return remind(text([d.noPlan, ...lines].join("\n")));
          // The colours of the Design Brief, not those of the previous prompts.
          const colours = briefColours(replaceSection(readBrief(root, project), d.screensSection, "")).join(", ");
          // F131-03: the prompts by route, the mobile one first in each, so the mobile version is generated first.
          const order = routes(design).flatMap((g) => g.versions.map((v) => v.id));
          const prompts = [...found.planned].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
          saveBriefSection(root, project, d.screensSection, prompts.map((p) => d.screenPrompt(p, design.name, colours)).join("\n\n"));
          // A stored screen keeps its device: the plan saying another one is reported, not applied.
          const mismatches = found.planned.flatMap((p) => {
            const stored = design.screens[p.id]?.device;
            return stored && stored !== p.device ? [d.deviceMismatch(p.id, stored, p.device)] : [];
          });
          return remind(
            text(
              [
                d.screensRead(found.planned.length, found.files.join(", ")),
                ...prompts.map((p) => d.screenLine(p.id, p.route, p.device, p.phase)),
                ...mismatches,
                !first && added.length ? d.added(added.join(", ")) : "",
                removed.length ? d.removed(removed.join(", ")) : "",
                ...lines,
              ]
                .filter(Boolean)
                .join("\n"),
            ),
          );
        }
        if (action === "notice") {
          if (!readDesign(root, project)) throw new DesignError("no-project", project);
          const n = d.notice;
          const answer = await choose(n.header, n.question, [
            { label: n.accept, description: n.acceptDescription, value: "yes" },
            { label: n.decline, description: n.declineDescription, value: "no" },
          ], extra.signal);
          if (!answer) return noAnswer();
          recordNotice(root, project, answer.value === "yes");
          return remind(text(answer.value === "yes" ? d.noticeAccepted : d.noticeDeclined));
        }
        if (action === "store") {
          if (!screen) return text(d.missing("screen"), true);
          if (html === undefined && path === undefined) return text(d.missing("path, html"), true);
          if (!source) return text(d.missing("source"), true);
          const stored = storeRevision(root, project, { screen, name, device, html, path, source, stitchScreen: stitch_screen, extra: reason, route });
          const off = stored.design.screens[screen]?.extra;
          const lines = [d.stored(project, screen, stored.n, stored.bytes, stored.sha256), stored.design.planned ? (off ? d.offPlan(off) : "") : d.noPlan];
          return remind(text(lines.filter(Boolean).join("\n")));
        }
        if (action === "review") {
          if (!screen) return text(d.missing("screen"), true);
          const n = beginReview(root, project, screen);
          const r = d.review;
          const answer = await choose(r.header, r.question(project, screen, n), [
            { label: r.approve, description: r.approveDescription, value: "approved" },
            { label: r.changes, description: r.changesDescription, value: "changes" },
            { label: r.reject, description: r.rejectDescription, value: "rejected" },
          ], extra.signal);
          // Without an answer the revision stays «in_review»: a later review asks again.
          if (!answer) return noAnswer();
          decideReview(root, project, screen, n, answer.value, answer.note);
          return remind(text([d.decided[answer.value], answer.note ? d.note(answer.note) : ""].filter(Boolean).join("\n")));
        }
        if (action === "import") {
          if (!stitchScreens) return text(d.missing("screens"), true);
          const design = readDesign(root, project);
          if (!design) throw new DesignError("no-project", project);
          if (design.stitch === false) throw new DesignError("without-stitch", project);
          if (!noticeAccepted(design)) throw new DesignError("no-notice", project);
          const todo = importable(design, stitchScreens);
          const i = d.import;
          if (!todo.length) return remind(text(i.nothing));
          // The plan's screens still without a revision; one picked in this sequence is not offered again.
          // `ponytail:` without tables in the plan the only choices are off plan and discard; a plain «import» if asked.
          const free = (design.planned ?? []).filter((p) => !design.screens[p.id]?.revisions.length);
          const taken = new Set([...(design.planned ?? []).map((p) => p.id), ...Object.keys(design.screens)]);
          const chosen: { stitch: string; screen: string; reason?: string }[] = [];
          const discarded: string[] = [];
          const pending: string[] = [];
          let stopped = false;
          for (const [k, s] of todo.entries()) {
            const left = free.filter((p) => !chosen.some((c) => c.screen === p.id));
            const options = importOptions(left, i);
            const header = i.header(k + 1, todo.length);
            const question = i.question(s.title, s.id);
            let answer = await choose(header, question, options, extra.signal);
            // Off plan without a reason, or «Plan screen» without a free id in the note: asked once more, then left pending.
            if (answer?.value === IMPORT_OFF && !answer.note) answer = await choose(header, `${question}\n\n${i.noteNeeded}`, options, extra.signal);
            else if (answer?.value === IMPORT_PLAN && !planScreenFromNote(answer.note, left)) answer = await choose(header, `${question}\n\n${i.planIdNeeded}`, options, extra.signal);
            if (!answer) {
              stopped = true;
              break;
            }
            const planned = answer.value === IMPORT_PLAN ? planScreenFromNote(answer.note, left) : undefined;
            if (answer.value === IMPORT_DISCARD) discarded.push(s.id);
            else if (answer.value === IMPORT_PLAN) {
              if (planned) chosen.push({ stitch: s.id, screen: planned });
              else pending.push(s.id);
            } else if (answer.value !== IMPORT_OFF) chosen.push({ stitch: s.id, screen: answer.value });
            else if (!answer.note) pending.push(s.id);
            else {
              const id = offPlanId(s.title, taken);
              taken.add(id);
              chosen.push({ stitch: s.id, screen: id, reason: answer.note.slice(0, 500) });
            }
          }
          if (discarded.length) ignoreStitch(root, project, discarded);
          const lines = [
            chosen.length ? i.steps(chosen.map((c) => i.line(c.stitch, c.screen, c.reason)).join("\n")) : "",
            discarded.length ? i.discarded(discarded.length) : "",
            pending.length ? i.pending(pending.join(", ")) : "",
            stopped ? i.stopped : "",
          ];
          return remind(text(lines.filter(Boolean).join("\n")));
        }
        const revisions = readyToAuthorise(root, project);
        const list = Object.entries(revisions).map(([key, n]) => `${key} ${n}`).join(", ");
        const a = d.authorise;
        const answer = await choose(a.header, a.question(project, list), [
          { label: a.yes, description: a.yesDescription, value: "yes" },
          { label: a.no, description: a.noDescription, value: "no" },
        ], extra.signal);
        if (!answer) return noAnswer();
        if (answer.value !== "yes") return remind(text(d.notAuthorised));
        authorise(root, project, revisions);
        return remind(text(d.authorised(list)));
      } catch (error) {
        if (error instanceof DesignError) return text(d.errors[error.code](error.detail, error.list.join(", ")), true);
        return text(d.errors["invalid-file"](`design/${project}`), true);
      }
    },
  );
}

await server.connect(new StdioServerTransport());
// With the panel, an open page keeps the process alive: when the client closes stdio, the server exits.
if (panel) process.stdin.on("close", () => process.exit(0));
