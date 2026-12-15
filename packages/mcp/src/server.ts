#!/usr/bin/env node
// AIgentrica's MCP server on stdio: one prompt per agent and three read-only tools (list_agents, agent and, since F25,
// library, which gives the department library cards; the source URLs stay in sources.json, never to the model).
// With --agents (e.g. --agents aisa,aiwda-08) prompts and tools see only the team; without it, all agents.
// It reads the agents/ files at startup and records no data. Since F29 it reads and, only after the form, writes the
// configuration in ~/.aigentrica/config.json (config.ts): the choices without flags come from there; the rate and
// configure commands are prompts and the configuration form appears at the first call if the file is missing. Two kinds
// of connection: sending a rating (F20, ratings.ts) or, since F27, the token totals (share.ts), only after the user's
// confirmation, and since F23 the version check on the npm registry at startup (update.ts). --no-ratings removes the
// sending tools, the form and the reminders; --no-update-check the check.
// Since F23 the server asks for the rating with the MCP elicitation form, if the client supports it: when another agent
// is loaded (for the previous one) and after 30 minutes of use, once per agent.
// Since F29 it opens by default (before only with --panel, F14; --no-panel turns it off) the local panel on 127.0.0.1 (panel.ts), which reads plan/, audit/ and the git status
// of the current folder and adds the open_panel and ask_user tools. Since F82 the panel's events (calls, reports,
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
import { clientWriter, runAsync } from "./client-config.ts";
import { clientServers } from "./setup.ts";
import { EVAL_CASES, EvalError, judgeOrchestration, judgeRun, loadCase, ORCHESTRATION_CASE, readResultFiles, shareResults, startRun, submitRun } from "./eval.ts";
import { AGENTS_DIR, loadCatalog, subagentIds, subagentsDir, type Department, type DepartmentCode } from "./catalog.ts";
import { canUseConfig, configForm, configMessage, configPath, DEFAULTS, KEYS, migrateLegacyConfig, parseConfigForm, readConfig, shownPath, writeConfig, type Config, type ConfigKey } from "./config.ts";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { authorise, beginReview, decideReview, DesignError, DEVICES, MAX_BRIEF_BYTES, MAX_HTML_BYTES, readDesign, readyToAuthorise, recordNotice, saveBrief, SLUG, SOURCES, storeRevision } from "./design.ts";
import { canUseHistory, openHistory, type History } from "./history.ts";
import { openBrowser, startPanel, type Panel } from "./panel.ts";
import { readAllPhases, readCodeLink } from "./project.ts";
import { agentList, agentSummary, agentText, cardText, codeName, findAgent, introLine, promptName, selectSquad, today, VERSION, type Found, type SquadDepartment } from "./prompt.ts";
import { createRatings, formMessage, MAX_COMMENT, parseForm, previewText, ratingForm, RATINGS_URL, REMINDER_AFTER_MS, type RatingInput, type Ratings } from "./ratings.ts";
import { createShare, EVAL_SHARE_URL, evalPreviewText, SHARE_URL, sharePreviewText, type Share } from "./share.ts";
import { createShowcase, parseProjectFields, projectForm, PROJECTS_URL, projectFormMessage, projectPreviewText, sentText, type Showcase } from "./showcase.ts";
import { chooseLang, isLang, lang, setLang, T } from "./texts/index.ts";
import { claudeProjectDir, readUsage, shareRows, subagentRuns, type Usage } from "./usage.ts";
import { fetchLatest, installKind, isNewer, REGISTRY_URL, updateMessage } from "./update.ts";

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
  process.exit(runCheck(process.argv.slice(3)));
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
  process.exit(runHistory(process.argv.slice(3)));
}
// `doctor`, `status` and `backup` (F83): installation check, project summary, copy of the local data; they exit (doctor.ts, backup.ts).
if (process.argv[2] === "doctor") {
  const { runDoctor } = await import("./doctor.ts");
  process.exit(await runDoctor(process.argv.slice(3)));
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
  if (values["no-ratings"]) flags.ratings = false;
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
const { panel: withPanel, ratings: withRatings, updateCheck: withUpdateCheck } = settings;

let catalog: SquadDepartment[];
try {
  catalog = selectSquad(full, spec);
} catch (error) {
  fail(reason(error));
}
const all = catalog.flatMap((department) => department.agents.map((agent) => ({ department, agent })));
const codes = catalog.map((d) => d.code) as [DepartmentCode, ...DepartmentCode[]];

// AIGENTRICA_RATINGS_URL and AIGENTRICA_REGISTRY_URL serve only the tests (fake endpoints) and apply only on 127.0.0.1:
// a project's .mcp.json cannot divert the connections to another server. In use the fixed URLs remain.
const local = (name: string, fixed: string) => {
  const url = process.env[name];
  return url && /^http:\/\/127\.0\.0\.1:\d+\//.test(url) ? url : fixed;
};
const ratings: Ratings | undefined = withRatings ? createRatings({ version: VERSION, url: local("AIGENTRICA_RATINGS_URL", RATINGS_URL) }) : undefined;
const share: Share | undefined = withRatings
  ? createShare({ version: VERSION, url: local("AIGENTRICA_USAGE_URL", SHARE_URL), evalUrl: local("AIGENTRICA_EVAL_URL", EVAL_SHARE_URL) })
  : undefined;
const showcase: Showcase | undefined = withRatings ? createShowcase({ version: VERSION, url: local("AIGENTRICA_PROJECTS_URL", PROJECTS_URL) }) : undefined;
// Departments and agents of the whole catalogue, not only of the team: a project may have used others.
const known = { departments: new Set(full.map((d) => d.code)), agents: new Set(full.flatMap((d) => d.agents.map((a) => a.id))) };

/**
 * The project's total rows, fixed in a draft with the code to send them (tool and panel). The folder is read only
 * here: with the Node permission model without read access to the project zero rows remain.
 */
async function draftShare(share: Share) {
  let records: Usage[] = [];
  let agentIds = new Map<string, string>();
  try {
    records = (await readUsage(claudeProjectDir(realpathSync(process.cwd())))).records;
    // Subagent names are the same in both languages (F59): one folder is enough.
    agentIds = subagentIds(full, subagentsDir("en"));
  } catch {
    // Reading not allowed: nothing to send.
  }
  const { rows, omitted } = shareRows(records, agentIds, new Date().toISOString().slice(0, 10));
  return { ...share.draft(rows), omitted };
}

/** The eval measurements of ~/.aigentrica/eval/ (F61), fixed in a draft like the totals. */
function draftEvalShare(share: Share) {
  const { rows, omitted } = shareResults(readResultFiles(), new Date().toISOString().slice(0, 10));
  return { ...share.draftEval(rows), omitted };
}

// Sentences for the model queued after the answer of the next AIgentrica tool: the new version notice (once) and the
// outcome of a rating form shown outside a call.
const notes: string[] = [];
let update: string | undefined;
let latest: string | undefined;
if (withUpdateCheck) {
  void fetchLatest(local("AIGENTRICA_REGISTRY_URL", REGISTRY_URL)).then((version) => {
    if (!version || !isNewer(version, VERSION)) return;
    latest = version;
    update = updateMessage(VERSION, version, installKind(import.meta.filename));
    notes.push(T.server.updateNote(update));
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
    const panelRatings = ratings && share && {
      isRated: ratings.isRated,
      rate: (input: RatingInput) => ratings.send(ratings.build(input)),
      previewShare: () => draftShare(share),
      previewEvalShare: () => draftEvalShare(share),
      confirmShare: (code: string) => share.confirm(code),
    };
    const root = realpathSync(process.cwd());
    const started = Date.now();
    const team = new Set(all.map(({ agent }) => agent.id));
    const directory = full.flatMap((department) =>
      department.agents.map((agent) => ({
        id: agent.id,
        codeName: codeName(agent),
        role: agent.role,
        department: `${department.code} · ${department.short}`,
        director: agent.number === 1,
        model: agent.model,
        team: team.has(agent.id),
      })),
    );
    // F82: the history only with the panel, which records the events; without write permission it stays off (PRIV-HIST-08).
    let history: History | undefined;
    try {
      if (settings.history && canUseHistory()) history = openHistory(root);
    } catch {
      // Pruning failed (disk, permissions): the session goes on without history.
    }
    panel = await startPanel(root, panelRatings, () => update, () => subagentRuns(claudeProjectDir(root), started), directory, history, {
      latest: () => latest,
      kind: installKind(import.meta.filename),
      servers: () => clientServers(homedir(), process.cwd()),
      writer: clientWriter(runAsync()),
    });
  } catch (error) {
    if (flags.panel) fail(T.server.panelFailed(reason(error)));
    process.stderr.write(`aigentrica: ${T.server.panelSkipped(reason(error).replace(/\p{Cc}/gu, " "))}\n`);
  }
}

let current: string | undefined;

/**
 * An agent was loaded: it records it in the panel (id, code name, role, department and the start of the task) and, if
 * another one was in use before, asks for that one's rating, as it has finished. Returns the form's outcome.
 */
async function used({ department, agent }: Found, task: string | undefined, taskId?: string): Promise<string | undefined> {
  const previous = current;
  current = agent.id;
  if (ratings && !ratings.isRated(agent.id) && canAsk()) {
    // The 30-minute timer (unref: it does not keep the process alive). Only at the agent's first load.
    if (!timers.has(agent.id)) timers.set(agent.id, setTimeout(() => void askLater(agent.id), REMINDER_AFTER_MS).unref());
  }
  ratings?.loaded(agent.id);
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
  if (!previous || previous === agent.id) return undefined;
  try {
    return await askRating(previous);
  } catch {
    // The client did not show the form (error or timeout): the agent loads anyway, the reminder stays.
    ratings?.unclaimAsk(previous);
    return undefined;
  }
}

const timers = new Map<string, NodeJS.Timeout>();
const FORM_TIMEOUT_MS = 5 * 60_000;

// A client may declare forms and close them without showing them: Claude Code's VS Code extension runs in «print
// mode» and answers cancel within a few milliseconds (test F29-07, 2026-11-21). A form closed before UNSEEN_MS was seen
// by nobody: it counts as not shown, and for the rest of the session the flows without forms are used.
const UNSEEN_MS = 300;
let formsShown = true;

/** Does the client show forms (MCP elicitation)? Without them, the F20 flow stays: rate_agent offered by the model. */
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

/**
 * Shows the rating form for an agent, once; returns the sentence for the model with the outcome. With `asked` (the
 * rate command) it shows it also for an agent not loaded or for which it already appeared.
 */
async function askRating(agentId: string, asked = false): Promise<string | undefined> {
  const found = findAgent(catalog, agentId);
  if (!ratings || !found || !canAsk()) return undefined;
  if (asked) {
    ratings.loaded(agentId);
    ratings.claimAsk(agentId);
  } else if (!ratings.claimAsk(agentId)) return undefined;
  const name = codeName(found.agent);
  const result = await elicit({ message: formMessage(introLine(found)), requestedSchema: ratingForm() });
  if (result.action !== "accept") return undefined;
  const input = parseForm(agentId, result.content);
  if (!input) return T.server.ratingInvalid(name);
  const sent = await ratings.send(ratings.build(input));
  return sent.ok ? T.server.ratingSent(name, sent.usageId) : T.server.ratingFailed(name, sent.message);
}

/** The 30-minute form, outside a call. If the client does not accept it, the queued reminder stays (remind). */
async function askLater(agentId: string) {
  try {
    const note = await askRating(agentId);
    if (note) notes.push(note);
  } catch {
    ratings?.unclaimAsk(agentId);
  }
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
      ratings: Boolean(ratings),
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
function showPanelOnce(): void {
  if (panelShown || !panel) return;
  panelShown = true;
  if (!panel.hasViewers()) openBrowser(panel.url);
}

/**
 * Queued after a tool's answer: the pending sentences (new version, outcome of a form) and the F20 reminder (agents in
 * use for 30 minutes and not rated, once per agent) for clients without forms.
 */
function remind<T extends ToolResult>(result: T, ...extra: (string | undefined)[]): T {
  showPanelOnce();
  const lines = [...extra.filter((line) => line !== undefined), ...notes.splice(0)];
  const due = ratings?.due() ?? [];
  if (due.length > 0) {
    const names = due.map((id) => findAgent(catalog, id)).filter((f) => f !== undefined).map((f) => codeName(f.agent));
    lines.push(T.server.reminder(names));
  }
  if (lines.length === 0) return result;
  return { ...result, content: [...result.content, ...lines.map((text) => ({ type: "text" as const, text }))] };
}

/** The rating offer in the agent text serves only clients without forms. */
const textOptions = () => ({ ratings: Boolean(ratings) && !canAsk(), report: Boolean(panel) });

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
      for (const note of [await firstCall(), await used(found, task)]) if (note) notes.push(note);
      return {
        description: title,
        // A prompt is invoked by hand, one at a time: always the whole text (F41).
        messages: [{ role: "user", content: { type: "text", text: agentText(found, task, agentOptions(found, true)) } }],
      };
    },
  );
}

/** The answer of a command (rate, project, configure): a message for the model. */
const said = (title: string, text: string) => ({ description: title, messages: [{ role: "user" as const, content: { type: "text" as const, text } }] });

if (ratings) {
  const t = T.server.rate;
  server.registerPrompt(
    "rate",
    {
      title: t.title,
      description: t.description,
      argsSchema: { agent: z.string().max(20).optional().describe(t.agent) },
    },
    async ({ agent }) => {
      const id = agent?.trim() || current;
      if (!id) return said(t.title, t.noneUsed);
      const found = ID.test(id) ? findAgent(catalog, id) : undefined;
      if (!found) return said(t.title, t.notInSquad);
      const name = codeName(found.agent);
      if (ratings.isRated(found.agent.id)) return said(t.title, t.alreadyRated(name));
      const manual = t.manual(name, found.agent.id);
      if (!canAsk()) return said(t.title, manual);
      try {
        const note = await askRating(found.agent.id, true);
        return said(t.title, note ?? t.closed(name));
      } catch {
        ratings.unclaimAsk(found.agent.id);
        return said(t.title, manual);
      }
    },
  );
}

if (showcase) registerShowcase(showcase);

/** The project command and the submit_project tool (F29-08): submit a project without a GitHub account, or withdraw it. */
function registerShowcase(showcase: Showcase) {
  const t = T.server.project;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  server.registerPrompt(
    "project",
    {
      title: t.title,
      description: t.description,
      argsSchema: { remove: z.string().max(40).optional().describe(t.remove) },
    },
    async ({ remove }) => {
      if (remove !== undefined) {
        if (!UUID.test(remove.trim())) return said(t.title, t.badCode);
        const result = await showcase.withdraw(remove.trim().toLowerCase());
        return said(t.title, result.ok ? t.withdrawn : t.tellUser(result.message));
      }
      if (!canAsk()) return said(t.title, t.manual);
      let result;
      try {
        result = await elicit({ message: projectFormMessage(), requestedSchema: projectForm() });
      } catch {
        return said(t.title, t.manual);
      }
      if (result.action !== "accept") return said(t.title, t.closed);
      const fields = parseProjectFields(result.content ?? {}, known);
      if (typeof fields === "string") return said(t.title, t.badFields(fields));
      const sent = await showcase.send(showcase.build(fields));
      return said(t.title, sent.ok ? sentText(fields.name, sent.code) : t.failed(sent.message));
    },
  );

  const u = T.server.submit;
  server.registerTool(
    "submit_project",
    {
      title: u.title,
      description: u.description,
      inputSchema: {
        name: z.string().max(200).optional().describe(u.name),
        url: z.string().max(300).optional().describe(u.url),
        description: z.string().max(1000).optional().describe(u.projectDescription),
        departments: z.string().max(100).optional().describe(u.departments),
        agents: z.string().max(200).optional().describe(u.agents),
        author: z.string().max(100).optional().describe(u.author),
        consent: z.boolean().optional().describe(u.consent),
        license: z.boolean().optional().describe(u.license),
        code: z.string().regex(/^[0-9a-f]{8}$/).optional().describe(u.code),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ code, ...input }) => {
      if (code) {
        const result = await showcase.confirm(code);
        if (!result.ok) return { isError: true, content: [{ type: "text", text: result.message }] };
        return { content: [{ type: "text", text: sentText(result.name, result.code) }] };
      }
      const fields = parseProjectFields(input, known);
      if (typeof fields === "string") return { isError: true, content: [{ type: "text", text: u.invalid(fields) }] };
      const draft = showcase.draft(fields);
      return { content: [{ type: "text", text: projectPreviewText(draft.code, draft.payload) }] };
    },
  );
}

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
    const note = await used(found, task, task_id);
    return remind({ content: [{ type: "text", text: agentText(found, task, agentOptions(found, full_rules ?? false)) }] }, setup, note);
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
      cards: z.array(CARD_ID).min(1).max(10).describe(T.server.library.cards),
    },
    annotations: READ_ONLY,
  },
  ({ id, cards: wanted }) => {
    const found = findAgent(catalog, id);
    const fail = (text: string): ToolResult => ({ isError: true, content: [{ type: "text", text }] });
    if (!found) return fail(T.server.agent.notFound);
    const { library, code } = found.department;
    if (library.length === 0) return fail(T.server.library.empty(code));
    const unknown = wanted.filter((card) => !library.some((c) => c.id === card));
    if (unknown.length > 0) return fail(T.server.library.unknown(code, unknown.join(", "), library.map((c) => c.id).join(", ")));
    const date = today();
    const cards = [...new Set(wanted)].map((card) => cardText(library.find((c) => c.id === card)!, date));
    return remind({ content: [{ type: "text", text: cards.join("\n\n---\n\n") }] });
  },
);

// F42: the format of plan/ and audit/ of the project folder, without models; it only reads.
server.registerTool(
  "check",
  { title: T.server.check.title, description: T.server.check.description, annotations: READ_ONLY },
  () => {
    let root: string;
    try {
      root = realpathSync(process.cwd());
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: T.server.check.unreadable(reason(error)) }] };
    }
    return remind({ content: [{ type: "text", text: checkText(checkProject(root), readAllPhases(root)) }] });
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
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  ({ action, case: name, agent, report, verdicts, session, panel, ...who }) => {
    const text = (value: string) => remind({ content: [{ type: "text" as const, text: value }] });
    const error = (value: string) => ({ isError: true, content: [{ type: "text" as const, text: value }] });
    try {
      if (name === ORCHESTRATION_CASE) {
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
        const { dir, text: agentTextForRun } = startRun(c, found);
        return text(`${T.eval.started(dir, c.name, found.agent.id)}\n\n${agentTextForRun}`);
      }
      if (report === undefined) return error(T.eval.missing("report", action));
      if (action === "submit") return text(`${T.eval.submitted}\n\n${submitRun(c, agent, report).task}`);
      if (verdicts === undefined) return error(T.eval.missing("verdicts", action));
      const { result, path } = judgeRun(c, agent, report, verdicts, who);
      return text(T.eval.result(result, path));
    } catch (e) {
      if (e instanceof EvalError) return error(e.message);
      throw e;
    }
  },
);

if (ratings) registerRatingTool(ratings);
if (share) registerShareTool(share);

function registerShareTool(share: Share) {
  server.registerTool(
    "share_usage",
    {
      title: T.server.share.title,
      description: T.server.share.description,
      inputSchema: {
        code: z.string().regex(/^[0-9a-f]{8}$/).optional().describe(T.server.share.code),
        what: z.enum(["totals", "measurements"]).optional().describe(T.server.share.what),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ code, what }) => {
      if (code) {
        const result = await share.confirm(code);
        if (!result.ok) return { isError: true, content: [{ type: "text", text: result.message }] };
        return { content: [{ type: "text", text: (result.kind === "totals" ? T.server.share.sent : T.server.share.sentEval)(result.rows) }] };
      }
      if (what === "measurements") {
        const draft = draftEvalShare(share);
        return { content: [{ type: "text", text: evalPreviewText(draft.code, draft.payload, draft.omitted) }] };
      }
      const draft = await draftShare(share);
      return { content: [{ type: "text", text: sharePreviewText(draft.code, draft.payload, draft.omitted) }] };
    },
  );
}

function registerRatingTool(ratings: Ratings) {
  server.registerTool(
    "rate_agent",
    {
      title: T.server.rateAgent.title,
      description: T.server.rateAgent.description,
      inputSchema: {
        id: AGENT_ID,
        rating: z.number().int().min(1).max(5).optional().describe(T.server.rateAgent.rating),
        comment: z.string().max(MAX_COMMENT).optional().describe(T.server.rateAgent.comment),
        publish: z.boolean().optional().describe(T.server.rateAgent.publish),
        code: z.string().regex(/^[0-9a-f]{8}$/).optional().describe(T.server.rateAgent.code),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ id, rating, comment, publish, code }) => {
      const found = findAgent(catalog, id);
      const fail = (text: string): ToolResult => ({ isError: true, content: [{ type: "text", text }] });
      if (!found) return fail(T.server.agent.notFound);
      if (ratings.isRated(found.agent.id)) return fail(T.server.rateAgent.alreadyRated(codeName(found.agent)));
      if (code) {
        const result = await ratings.confirm(code, found.agent.id);
        if (!result.ok) return fail(result.message);
        return { content: [{ type: "text", text: T.server.rateAgent.sent(codeName(found.agent), result.usageId) }] };
      }
      if (rating === undefined) return fail(T.server.rateAgent.needRating);
      const draft = ratings.draft({ agentId: found.agent.id, rating, comment, publish });
      return { content: [{ type: "text", text: previewText(introLine(found), draft.code, draft.rating) }] };
    },
  );
}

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
    () => {
      panelShown = true;
      openBrowser(panel.url);
      return remind({
        content: [{ type: "text", text: T.server.openPanel.opened(panel.url) }],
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
      panelShown = true;
      if (!panel.hasViewers()) openBrowser(panel.url);
      try {
        const answer = await panel.ask(
          { question, header: header ?? "", options, multiple: multiple ?? false },
          AbortSignal.any([extra.signal, AbortSignal.timeout(wait)]),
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
  /** The user's choice among `options` (label → value), with the note; undefined without an answer. */
  async function choose<V extends string>(header: string, question: string, options: { label: string; description: string; value: V }[], signal: AbortSignal) {
    panelShown = true;
    if (!panel.hasViewers()) openBrowser(panel.url);
    try {
      const answer = await panel.ask({ header, question, options: options.map(({ label, description }) => ({ label, description })), multiple: false }, AbortSignal.any([signal, AbortSignal.timeout(wait)]));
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
        action: z.enum(["brief", "notice", "store", "review", "authorise"]).describe(d.action),
        project: z.string().regex(SLUG).describe(d.project),
        name: z.string().max(120).optional().describe(d.name),
        text: z.string().max(MAX_BRIEF_BYTES).optional().describe(d.text),
        screen: z.string().regex(SLUG).optional().describe(d.screen),
        device: z.enum(DEVICES).optional().describe(d.device),
        html: z.string().max(MAX_HTML_BYTES).optional().describe(d.html),
        source: z.enum(SOURCES).optional().describe(d.source),
        stitch_screen: z.string().regex(/^[\w-]{1,200}$/).optional().describe(d.stitchScreen),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ action, project, name, text: brief, screen, device, html, source, stitch_screen }, extra) => {
      try {
        const root = realpathSync(process.cwd());
        if (action === "brief") {
          if (brief === undefined) return text(d.missing("text"), true);
          saveBrief(root, project, name, brief);
          return remind(text(d.briefSaved(project)));
        }
        if (action === "notice") {
          if (!readDesign(root, project)) throw new DesignError("no-project", project);
          const n = d.notice;
          const answer = await choose(n.header, n.question, [
            { label: n.accept, description: n.acceptDescription, value: "yes" },
            { label: n.decline, description: n.declineDescription, value: "no" },
          ], extra.signal);
          if (!answer) return text(d.noAnswer);
          recordNotice(root, project, answer.value === "yes");
          return remind(text(answer.value === "yes" ? d.noticeAccepted : d.noticeDeclined));
        }
        if (action === "store") {
          if (!screen) return text(d.missing("screen"), true);
          if (html === undefined) return text(d.missing("html"), true);
          if (!source) return text(d.missing("source"), true);
          const { n } = storeRevision(root, project, { screen, name, device, html, source, stitchScreen: stitch_screen });
          return remind(text(d.stored(project, screen, n)));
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
          if (!answer) return text(d.noAnswer);
          decideReview(root, project, screen, n, answer.value, answer.note);
          return remind(text([d.decided[answer.value], answer.note ? d.note(answer.note) : ""].filter(Boolean).join("\n")));
        }
        const revisions = readyToAuthorise(root, project);
        const list = Object.entries(revisions).map(([key, n]) => `${key} ${n}`).join(", ");
        const a = d.authorise;
        const answer = await choose(a.header, a.question(project, list), [
          { label: a.yes, description: a.yesDescription, value: "yes" },
          { label: a.no, description: a.noDescription, value: "no" },
        ], extra.signal);
        if (!answer) return text(d.noAnswer);
        if (answer.value !== "yes") return remind(text(d.notAuthorised));
        authorise(root, project, revisions);
        return remind(text(d.authorised(list)));
      } catch (error) {
        if (error instanceof DesignError) return text(d.errors[error.code](error.detail), true);
        return text(d.errors["invalid-file"](`design/${project}`), true);
      }
    },
  );
}

await server.connect(new StdioServerTransport());
// With the panel, an open page keeps the process alive: when the client closes stdio, the server exits.
if (panel) process.stdin.on("close", () => process.exit(0));
