// English texts of the MCP server (F32), with the same shape as it.ts.
import type { Texts } from "./it.ts";
import type { EvalResult } from "../eval.ts";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const UNREACHABLE = "Sending failed: AIgentrica cannot be reached (no network, timeout or network not allowed). Try again later.";
const EXPIRED = "Code expired or already used: prepare the preview again.";
const serviceError = (status: number) => `Sending failed (service error ${status}). Try again later.`;
const CODE_STEP = "The preview code, only after the user says yes (second step).";
const confirmStep = (tool: string, code: string) =>
  `Show this preview to the user and ask whether to send it. Only after they say yes, call ${tool} again with code "${code}" (valid for 10 minutes, once). If they say no, do nothing.`;
const AGENT_NOT_FOUND = "Agent not found: use list_agents to see the ids.";

/** F87-05: with every /clear suggested, the message to resume; in the server instructions and the directors' text. */
const RESUME =
  "Every time you suggest /clear also give, in a block to copy, the message to paste after it: phase, task_id and state to resume from (done, next step).";

/** The plan/ format (F58-06): in the directors' text and in the check description, not in the server instructions. */
const PLAN_FORMAT =
  "plan/ format: README.md with the «## Phases» table (Phase | File | Content | Status; ids F0, F1…; status to do, in progress, on hold or completed; «on hold» for a phase open but waiting for someone else; with more phases in progress the panel shows the one of the task_id) and one NN-name.md file per phase with «**Goal**:», «## Backlog» as a table (# | Task | Priority; ids FN-NN; optional columns Status: to do, in progress, blocked, in review, done, cancelled, Department: acronyms or agent ids, Depends on: task ids of any phase) and «## Acceptance criteria»; «## Done» lists tasks as «- FN-NN:» with evidence (commit, command with outcome, audit/<id>/evidence/ file).";

export const en: Texts = {
  locale: "en-GB",
  readme: "README.md",

  server: {
    panelBoth: "choose --panel or --no-panel, not both",
    langInvalid: (value: string) => `--lang: ${JSON.stringify(value)} is not a supported language (it or en)`,
    catalogUnreadable: (dir: string, reason: string) => `catalog not readable in ${dir}: ${reason}`,
    squadInvalid: "invalid squad",
    configIgnored: (path: string, reason: string) => `${path} ignored (${reason})`,
    updateNote: (message: string) => `Notice for the user, to pass on once: ${message}`,
    panelFailed: (reason: string) => `panel not started: ${reason}`,
    panelSkipped: (reason: string) => `panel not started (${reason}), the server continues without it`,
    ratingInvalid: (name: string) => `The rating of ${name} was not sent: the form had invalid data.`,
    ratingSent: (name: string, code: string) =>
      `The user rated ${name} with the form: sent, code ${code}. Tell them: with this code they can ask for it to be deleted or for the comment not to be published (AIgentrica legal notes).`,
    ratingFailed: (name: string, message: string) => `The rating of ${name} was not sent: ${message}`,
    configClosed: "The user closed the configuration form: nothing changes.",
    configInvalid: "Configuration not saved: the form had invalid data.",
    configBadSquad: (reason: string) => `Configuration not saved: ${reason}. Tell the user: they can try again with AIgentrica's configure command.`,
    configWriteFailed: (path: string, reason: string) => `Configuration not saved in ${path}: ${reason}.`,
    configSaved: (path: string) => `AIgentrica configuration saved in ${path}: it applies from the next session. Tell the user in one line.`,
    configDefaultsSaved: (path: string) =>
      `The user closed the configuration form: the default values were saved in ${path}, so the form will not appear again. They can be changed with AIgentrica's configure command.`,
    instructions: (o: { agents: number; departments: number; codes: string; example: string; exampleId: string; panel: boolean; ratings: boolean; code?: string | undefined }) =>
      `AIgentrica: ${plural(o.agents, "AI agent", "AI agents")} in ${plural(o.departments, "department", "departments")} (${o.codes}). ` +
      "All work on the user's project (features, changes, stack choices, phases, audits) goes through AIgentrica's agents, even if the user does not name them; without agents only if the user asks for it. " +
      "To choose an agent use list_agents; to work as that agent load its instructions with agent. " +
      "For a task of a department load the director first (the -01 agent, marked in list_agents), who chooses the specialists and the order; " +
      "then load the specialists with agent one at a time, each from the previous one's handover (outcome, findings with their evidence, open questions), never two in the same response; the director consolidates and presents to the user. " +
      "Across departments the order is business → design → privacy → user confirmation → software → design and privacy reviews → Code Reviewer → user confirmation. " +
      // F48-03: on a new project (F0 to do) the model started from software for the technical base.
      "A request for a new feature starts from list_agents and then the business director, even if the project has no stack yet or F0 is to do: the technical base is software work, after the confirmation. " +
      "For AIgentrica's agents use agent, not local subagents (Claude Code's Agent tool, .claude/agents/): start a subagent only if the user asks for it. " +
      "The instructions contain the index of the department library: read the cards the task needs with library. " +
      // F41-02: rules and index once per department; how to get them back after /compact.
      "Common rules and index come in full with the first agent of each department, then as a reference: after /compact or /clear, or if they are not in your context, call agent again with full_rules true. " +
      `Prompts are named after the agent id and the department, e.g. ${o.example}; the agent tool takes the id, e.g. ${o.exampleId}. ` +
      // F58-06: the plan/ format is in the directors' text and in the check description, not here.
      "Work goes by phases in plan/; the directors and check give the format, use check after writing in plan/ or audit/. During a phase pass agent the backlog task_id (e.g. F3-02). If plan/ is missing, offer to create it by reading the code. " +
      "Planning is a session of its own: only plan/, user confirmation, then suggest /clear without developing. One phase per session; at its close suggest /clear. " + RESUME +
      // F39-04: what leaves the computer, for those working under a «nothing leaves» rule.
      " Data stays on the computer: " +
      (o.ratings ? "only rate_agent, share_usage and submit_project send to AIgentrica, after the preview and the user's yes; " : "") +
      "the only other outbound request, if on, is the check for new versions on the npm registry." +
      (o.panel
        ? " The local panel is on: for choices that belong to the user use ask_user, which shows the question in the page; open_panel gives the page URL. The panel shows the agents loaded with agent, in order; Claude Code subagents only in a separate section. When an agent finishes its task, send its report with report."
        : "") +
      (o.ratings
        ? " If an agent's text asks you to offer a rating, do it with rate_agent (once per agent per session); nothing is sent without the user's yes to the preview." +
          " At the end of the session, together with the rating and only once, you can offer to send the project's token totals with share_usage; if the user declines, do not insist."
        : "") +
      // F65-03: the session is in the support folder, the code in a repository of its own.
      (o.code
        ? ` This is the method's support folder (plan/, audit/, agents/): the code is in ${o.code} (aigentrica.json), with its own git; the code's rules, sources and the paths named in the phases are read and changed there.`
        : ""),
    task: "The task to give the agent in the current project.",
    agentIdFormat: "Id format: CODE-NN, e.g. AISA-02.",
    agentId: "Agent id, e.g. AISA-02.",
    reminder: (names: string[]) =>
      `Reminder for the model: ${names.join(", ")} ${names.length === 1 ? "has" : "have"} been in use for more than 30 minutes. At a natural point in the work, offer the user to rate ${names.length === 1 ? "it" : "them"} with rate_agent; if they decline, do not ask again.`,

    rate: {
      title: "Rate an AIgentrica agent",
      description: "Opens the rating form for the agent in use or for the one given.",
      agent: "Agent id, e.g. AISA-02. Without it: the last agent in use.",
      noneUsed: "The user wants to rate an AIgentrica agent, but none has been used in this session. Ask them which one (an id like AISA-02) and then use rate_agent.",
      notInSquad: "The user wants to rate an agent, but the id is not among the agents of this squad. Ask them which one (list_agents gives the ids) and then use rate_agent.",
      alreadyRated: (name: string) => `${name} has already been rated in this session: tell the user.`,
      manual: (name: string, id: string) =>
        `The user wants to rate ${name}. Ask them for a score from 1 to 5, an optional comment and whether it may be published on the site, ` +
        `then use rate_agent with id ${id}: show them the preview and send only after they say yes.`,
      closed: (name: string) => `The user closed the rating form for ${name}: do nothing else.`,
    },

    project: {
      title: "Show your project on the AIgentrica site",
      description: "Submits a project made with AIgentrica for the projects page of the site, without a GitHub account; with remove it withdraws it.",
      remove: "The code of the submission to withdraw.",
      badCode:
        "The text after the project command is the code of a submission to withdraw, and this is not one (it needs a UUID like 3f2a…-…). Tell the user: to submit a project, run the project command with no arguments; to withdraw one, use the code received when it was sent.",
      withdrawn:
        "Withdrawal request recorded: if the code is right, the submission no longer appears; if it was already on the site, it is removed with the next update, within 30 days. Tell the user.",
      tellUser: (message: string) => `${message} Tell the user.`,
      manual:
        "The user wants to submit a project of theirs made with AIgentrica for the site. Ask them for name, https link, description (280 characters, no links), " +
        "departments used, agents used and display name (optional), and whether they give consent and license (texts in the submit_project description). " +
        "Then use submit_project: show them the preview and send only after they say yes.",
      closed: "The user closed the project form: nothing is sent.",
      badFields: (reason: string) => `The submission was not sent: ${reason}. Tell the user: they can try again with AIgentrica's project command.`,
      failed: (message: string) => `The submission was not sent: ${message}`,
    },

    submit: {
      title: "Submit a project for the AIgentrica site",
      description:
        "Submits a project made with AIgentrica for the projects page of the site, if the user asks (also without a GitHub account). " +
        "In two steps: 1) with the fields it returns the preview and a code; 2) show the preview to the user and only after they say yes call the tool again with that code. " +
        "consent and license are true only if the user accepted them in their own words: consent to publishing the form data and permission to show name and description.",
      name: "Project name, at most 60 characters.",
      url: "Public https:// link to the project.",
      projectDescription: "What it does and how it used the agents, at most 280 characters, no links.",
      departments: "Codes of the departments used, separated by commas, e.g. AISA, AIWDA.",
      agents: "Ids of the agents used, separated by commas, optional, at most 10.",
      author: "Display name, optional, at most 40 characters.",
      consent: "The user's consent to publishing the submission data.",
      license: "The user's permission to show name and description.",
      code: CODE_STEP,
      invalid: (reason: string) => `Invalid submission: ${reason}.`,
    },

    configure: {
      title: "Configure AIgentrica",
      description: (path: string) => `Chooses language, squad, panel, ratings, new version notice and session history; the choices are saved in ${path}.`,
      flagsNote: "The server command options (--lang, --agents, --panel, --no-panel, --no-ratings, --no-update-check, --no-history) take precedence over the file.",
      noPermission: (path: string) =>
        `The server runs with the Node permission model without access to ${path}: the configuration cannot be saved. Tell the user: they can use the server command options (--lang, --agents, --no-panel, --no-ratings, --no-update-check, --no-history).`,
      allFixed: (path: string) => `All choices are set by the server command options: the file ${path} does not count. Tell the user.`,
      noForms: (config: string, path: string, flagsNote: string) =>
        `The user wants to configure AIgentrica, but this client does not show forms. Current configuration: ${config}. ` +
        `Ask them what to change (lang: it, en or empty for the system language; agents: squad as in --agents, empty for all; panel, ratings, updateCheck, history: true or false) and write the JSON in ${path}, ` +
        `with the same keys and version 1. It applies from the next session. ${flagsNote}`,
      formNotShown: (path: string, flagsNote: string) => `The form did not appear. The user can write ${path} by hand or use the server command options. ${flagsNote}`,
    },

    listAgents: {
      title: "List the AIgentrica agents",
      description: "Lists the AIgentrica agents with id, code name, role, department and, where it was measured, the recommended model. The department is optional.",
      department: "Department code.",
      lead: (director: string) => `Director: ${director}. For a task of the department load them first, then the specialists one at a time.`,
    },

    agent: {
      title: "Instructions of an agent",
      description:
        "Returns the instructions of an agent (the department's common rules and the role file), to follow in order to work as that agent. " +
        "Common rules and library index come in full with the first agent of the department in the session, as a reference with the next ones, unless full_rules.",
      fullRules: "true: common rules and library index in full even if already sent in this session (after /compact or /clear, in a subagent or in a new context).",
      taskId: "Optional: the id of the plan/ backlog task the agent works on (e.g. F3-02), so the panel links the call to the task.",
      taskIdFormat: "Task id format: FN-NN, e.g. F3-02.",
      notFound: AGENT_NOT_FOUND,
    },

    library: {
      cardIdFormat: "Id of a card, e.g. owasp-top-10-2025.",
      title: "Cards of a department library",
      description:
        "Returns cards from the library of an agent's department: recent notions with source, version and verification date. " +
        "The card ids are in the «Department library» section of the agent's instructions (agent tool).",
      cards: "The ids of the cards to read, at most 10.",
      empty: (code: string) => `The ${code} department has no cards yet.`,
      unknown: (code: string, unknown: string, available: string) => `Cards not found in the ${code} department: ${unknown}. Available: ${available}.`,
    },

    share: {
      title: "Send token totals to AIgentrica",
      description:
        "Sends AIgentrica, anonymously, this project's token totals for the last 30 days (by day, agent, model and effort), " +
        "which the site adds to those of other users; with what «measurements» it sends instead the eval measurements saved on the computer (case, agent, model, effort and client from closed lists, defects found), " +
        "which the site compares across models. In two steps: 1) without code it returns the preview of what is sent and a code; " +
        "2) show the preview to the user, ask whether to send it and only after they say yes call the tool again with that code. Never send without the user's yes.",
      code: CODE_STEP,
      what: "totals (default) for the token totals, measurements for the eval measurements (first step).",
      sent: (rows: number) => `Totals sent to AIgentrica (${rows} rows), thank you. Tell the user.`,
      sentEval: (rows: number) => `Measurements sent to AIgentrica (${rows} results), thank you. Tell the user.`,
    },

    rateAgent: {
      title: "Rate an AIgentrica agent",
      description:
        "Sends AIgentrica the rating of an agent (score 1–5, optional comment), anonymously, in two steps. " +
        "1) Without code: returns the preview of what is sent and a code. 2) Show the preview to the user, ask whether to send it " +
        "and only after they say yes call the tool again with that code. Never send without the user's yes; do not put code, " +
        "files or project data in the comment, only the user's words.",
      rating: "Score from 1 to 5 (first step).",
      comment: "What went well or what to improve, in the user's words (first step).",
      publish: "true if the user allows the comment to be published on the site; default false (first step).",
      code: CODE_STEP,
      alreadyRated: (name: string) => `${name} has already been rated in this session.`,
      sent: (name: string, code: string) =>
        `Rating of ${name} sent, thank you. Rating code: ${code}. ` +
        "Tell the user: with this code they can ask for it to be deleted or for the comment not to be published (AIgentrica legal notes).",
      needRating: "A score from 1 to 5 is needed to prepare the preview.",
    },

    check: {
      title: "Format check of plan/ and audit/",
      description:
        "Checks without models the shape of the plan/ and audit/ files of the project folder: tables, required fields, unique ids, linked files that exist. " +
        "It also reports contradictions (same finding with different values, finding closed without evidence, completed phase with P0 tasks without an outcome, task «Status» against «Done»), with both locations. It changes nothing. " +
        PLAN_FORMAT,
      unreadable: (why: string) => `Cannot read the project folder: ${why}`,
    },

    report: {
      title: "Report of an agent for the panel",
      description:
        "Saves in the local panel the report of what an agent did, shown under the agent among the agents in use. " +
        "Call it when the agent finishes its task, before moving to another one. It stays on the user's computer.",
      summary: "The agent's handover, briefly: outcome, findings with their evidence (file and line, command), open questions. At most 4000 characters.",
      saved: (name: string) => `Report of ${name} saved in the panel.`,
      missing: (parts: string) => `The report lacks ${parts}: the handover has an outcome, findings with their evidence and open questions (even «none»). The report is saved as it is; if something is missing, send it again.`,
      parts: { outcome: "the outcome", findings: "the findings", questions: "the open questions" },
      notLoaded: "Report not saved: the agent has not been loaded in this session (agent tool).",
    },

    openPanel: {
      title: "Open the AIgentrica panel",
      description: "Opens the project's local panel in the browser (phases, backlog, findings, agents in use, pending choices) and returns its URL.",
      opened: (url: string) => `Panel opened in the browser. If it did not open, the user can open this URL, valid only on this computer: ${url}`,
    },

    askUser: {
      label: "Short label of the option.",
      optionDescription: "What the option implies, with the reason.",
      title: "Ask the user for a choice in the panel",
      description:
        "Shows the user, in the local panel, a choice with 2–4 options and waits for the answer (the chosen labels and an optional note). " +
        "Put the recommended option first, with « (Recommended)» at the end of its label. If the user does not answer, ask in the terminal.",
      question: "The full question, understandable on its own.",
      header: "Short title, e.g. «Approach».",
      options: "The options, the recommended one first.",
      multiple: "true if more than one option can be chosen.",
      duplicate: "The option labels must be different.",
      waiting: "Waiting for the answer in the panel",
      chosen: (choices: string) => `The user chose: ${choices}.`,
      none: "The user did not choose an option.",
      note: (note: string) => `User's note: ${note}`,
      timeout: (minutes: number) => `No answer from the panel within ${minutes} minutes: ask the user in the terminal.`,
    },
  },

  prompt: {
    director: "director",
    specialist: "specialist",
    summary: (role: string, position: string, code: string, name: string) => `${role}, ${position} of the ${code} department (${name}).`,
    squadEmpty: (form: boolean) => (form ? "the squad is empty" : "--agents is empty: give agent ids or department codes, e.g. --agents aisa,aiwda-08"),
    squadUnknown: (names: string, form: boolean) => `unknown agent or department ${form ? "in the squad" : "in --agents"}: ${names}`,
    intro: (codeName: string, role: string, code: string, name: string) => `${codeName} — ${role}, ${code} department (${name})`,
    model: (model: string) => `Recommended model: ${model}, measured on AIgentrica's test cases.`,
    libraryHeading: "Department library",
    libraryExpired: ", to recheck",
    libraryHelp: (id: string) =>
      "Cards with recent notions verified on approved sources at the date shown: on these topics they take precedence over what you know. " +
      `If the task touches a card (those of your role are marked *), read it with the library tool (id ${id}, cards with the ids) and cite source, version and date. ` +
      "A card to recheck must be verified on the source if you have web access; otherwise warn the user.",
    libraryKnown: (id: string, mine: string) =>
      "The library index received with the common rules applies. " +
      (mine ? `Cards of your role: ${mine}. ` : "No card is marked for your role. ") +
      `Read the cards with the library tool (id ${id}); cite source, version and date.`,
    cardExpired: " Expired: verify it on the source before using it, or tell the user.",
    cardSource: (o: { name: string; level: number; version: string; verified: string; review: string; expired: string; roles: string }) =>
      `Source: ${o.name} (level ${o.level}), version ${o.version}. Verified on ${o.verified}, to recheck by ${o.review}.${o.expired} Roles: ${o.roles}.`,
    notion: "Notion",
    application: "How it applies",
    you: (codeName: string, summary: string) =>
      `You are ${codeName}, an AI agent of AIgentrica: ${summary} ` +
      "You work in the user's project. The common rules of your department and your role file follow: apply them to the project as it is, without assuming a stack, commands or files you have not checked. " +
      "If the project is empty or lacks what your role must examine, say so and propose the first steps (goal, stack, structure) to confirm with the user; do not invent findings or choose the stack on your own. " +
      "These texts are in English: reply in the language the user writes in.",
    subagent: (advice: string) =>
      `${advice} If the project has AIgentrica's subagents (init --subagents) and the user asks to use them, the one for this role already has this model; otherwise continue with the session model.`,
    lead: (code: string) =>
      `You are the director of the department: for the task choose the specialists needed and the order (list_agents with department ${code} lists them). ` +
      "The session loads them with agent one at a time, each from the previous one's handover, not their whole answer; at the end you consolidate the results and present them to the user, who confirms them. " +
      `${RESUME} ` +
      PLAN_FORMAT,
    reportsTo: (director: string, id: string) =>
      `You report to ${director}, the director of the department: if they have not been loaded yet in this session, load them first with agent (id ${id}). ` +
      "You work on the part they assign you and hand over to them briefly: outcome, findings with their evidence (file and line, command), open questions.",
    noLead: "The director of the department is not in this server's squad: work directly on the task and hand over to the user.",
    present: (intro: string) =>
      `The user must always know who is working. Introduce yourself at the start with this line: «${intro}». ` +
      "Repeat it when you switch to another agent or leave the role, and sign findings and the final summary with your code name.",
    rules: "Department common rules",
    rulesKnown: (code: string, id: string) =>
      `The common rules of the ${code} department apply, received in full in this session with another agent of the department: apply them here too. ` +
      `If they are not in your context (after /compact or /clear, in a subagent or in a new conversation), call agent again with id ${id} and full_rules true before working.`,
    role: (role: string) => `Role: ${role}`,
    task: "Task",
    report: "Report",
    reportAsk: (id: string) =>
      `When you have finished the task, send the report to the panel with the report tool (id ${id}): what you did, files touched, decisions and open findings, briefly.`,
    rating: "Rating",
    ratingAsk: (id: string) =>
      `When you have finished the task, offer the user to rate you from 1 to 5 with an optional comment (rate_agent tool, id ${id}), only once in this session; if they decline, do not insist.`,
  },

  ratings: {
    notice: (privacy: string) =>
      "Only what you see here is sent: no task, code or project files. " +
      `Do not write names, personal data or parts of the project in the comment. Privacy notice: ${privacy}`,
    wrongAgent: "Code not valid for this agent: prepare the preview again.",
    expired: EXPIRED,
    alreadyRated: (id: string) => `${id} has already been rated in this session.`,
    unreachable: UNREACHABLE,
    tooMany: "You have already rated this agent today from this network.",
    rejected: "Rating rejected: invalid data.",
    serviceError,
    preview: (o: { name: string; rating: number; comment: string; publish: boolean; version: string; notice: string; code: string }) =>
      [
        `Preview of the rating of ${o.name}:`,
        `- score: ${o.rating}/5`,
        `- comment: ${o.comment || "(none)"}`,
        `- publish the comment on the site: ${o.publish ? "yes" : "no"}`,
        `- version: ${o.version}`,
        "",
        o.notice,
        "",
        confirmStep("rate_agent", o.code),
      ].join("\n"),
    form: {
      rating: "Score",
      ratingNames: ["5 · excellent", "4 · good", "3 · so-so", "2 · poor", "1 · very poor"],
      comment: "Comment (optional)",
      commentHelp: "What went well or what to improve",
      publish: "Publish the comment on the AIgentrica site",
    },
    formMessage: (name: string, notice: string) =>
      `Rate ${name}. Submit the form to send the rating to AIgentrica, anonymously; decline and we will not ask again for this agent. ${notice}`,
  },

  share: {
    notice: (privacy: string) =>
      "Only these numbers are sent: no texts, file names, paths, project or session ids; subagents that are not AIgentrica's become «other». " +
      `The site shows only sums of all submissions. Privacy notice: ${privacy}`,
    expired: EXPIRED,
    noRows: "No rows to send.",
    unreachable: UNREACHABLE,
    tooMany: "Today's submission limit reached from this network. Try again tomorrow.",
    rejected: "Totals rejected: invalid data.",
    serviceError,
    row: (o: { day: string; agent: string; model: string; effort: string; input: string; output: string; cacheRead: string; cacheWrite: string }) =>
      `${o.day} · ${o.agent} · ${o.model} · ${o.effort}: input ${o.input}, output ${o.output}, cache read ${o.cacheRead}, cache write ${o.cacheWrite}`,
    nothing: "No token usage in the last 30 days for this project: there is nothing to send.",
    previewHead: (rows: number, version: string) => `Preview of the token totals to send to AIgentrica (${rows} rows, last 30 days, version ${version}):`,
    omitted: (n: number) => `(${n} older rows are left out: at most 300 per submission)`,
    confirm: (code: string) => confirmStep("share_usage", code),
    evalNotice: (privacy: string) =>
      "Only these fields are sent: no report text, tokens, time, paths or file names; the declared client, model and effort become entries of closed lists (the rest «altro»). " +
      `The site shows only medians, with at least 3 results per configuration. Privacy notice: ${privacy}`,
    evalRejected: "Measurements rejected: invalid data (a case or an agent the site does not know, or a different version of the cards).",
    evalRow: (r: { day: string; case: string; agent: string; model: string; effort: string; client: string; version: string; defects: number; found: readonly string[]; false: number; extra: number; acceptable: number }) =>
      `${r.day} · ${r.case} · ${r.agent} · ${r.model}, ${r.effort}, ${r.client} · version ${r.version}: found ${r.found.length} of ${r.defects}${r.found.length ? ` (${r.found.join(", ")})` : ""}, false ${r.false}, valid extras ${r.extra}, acceptable ${r.acceptable}`,
    evalNothing: "No eval measurements in the last 12 months on this computer: there is nothing to send.",
    evalPreviewHead: (rows: number, version: string) => `Preview of the measurements to send to AIgentrica (${rows} results, last 12 months, version ${version}):`,
    evalOmitted: (n: number) => `(${n} older results are left out: at most 100 per submission)`,
  },

  showcase: {
    consent:
      "I agree that AIgentrica may publish on its site the data in this form (display name, name, link, description, departments, agents, version) and the approval date, until I ask for them to be removed.",
    license: "I grant AIgentrica, free of charge, permission to show the project's name and description on the site until I ask for them to be removed, and I declare that I am entitled to do so.",
    defaultAuthor: "AIgentrica user",
    noAuthor: "none (the site writes «AIgentrica user» or, in Italian, «Utente di AIgentrica»)",
    needConsent: "consent and license are required",
    badName: (max: number) => `name missing, longer than ${max} characters or with links and the symbols < > [ ] \``,
    badUrl: "the link must be a full https:// address, without port or credentials, at most 200 characters",
    badDescription: (max: number) => `description missing, longer than ${max} characters or with links and the symbols < > [ ] \``,
    badDepartments: "departments missing or unknown (codes like AISA, AIWDA)",
    badAgents: (max: number) => `unknown agents or more than ${max} (ids like AISA-02)`,
    badAuthor: (max: number) => `display name longer than ${max} characters or with links and symbols`,
    unreachable: UNREACHABLE,
    withdrawUnreachable: "Withdrawal failed: AIgentrica cannot be reached (no network, timeout or network not allowed). Try again later.",
    expired: EXPIRED,
    tooMany: "Today's submission limit reached from this network. Try again tomorrow.",
    rejected: "Submission rejected: invalid data.",
    serviceError,
    withdrawn: "Withdrawal request recorded.",
    withdrawError: (status: number) => `Withdrawal failed (service error ${status}). Try again later.`,
    notice: (privacy: string) =>
      "The project appears on the site only after the owner approves it; the description and results remain yours and we do not verify them. " +
      `Only what you see is sent, with the package version; no email or account. Privacy notice: ${privacy}`,
    form: {
      name: "Project name",
      url: "Link",
      urlHelp: "A public https:// address: repository, site or project page.",
      description: "Description",
      descriptionHelp: "What the project does and how you used the agents. Plain text, no links.",
      departments: "Departments used",
      departmentsHelp: "Codes separated by commas: AIBPD, AICA, AIPCA, AISA, AIWDA.",
      agents: "Agents used (optional)",
      agentsHelp: "Ids separated by commas, e.g. AISA-02, AIWDA-08; at most 10.",
      author: "Display name (optional)",
      authorHelp: (fallback: string) => `Empty: «${fallback}».`,
      consent: "Consent",
      license: "License",
    },
    formMessage: (notice: string) => `Show your project on the AIgentrica site. ${notice}`,
    preview: (o: { code: string; name: string; url: string; description: string; departments: string; agents: string; author: string; version: string; consent: string; license: string; notice: string }) =>
      [
        "Preview of the project submission:",
        `- name: ${o.name}`,
        `- link: ${o.url}`,
        `- description: ${o.description}`,
        `- departments: ${o.departments}`,
        `- agents: ${o.agents || "(none)"}`,
        `- display name: ${o.author}`,
        `- version: ${o.version}`,
        `- consent and license: yes («${o.consent}» «${o.license}»)`,
        "",
        o.notice,
        "",
        confirmStep("submit_project", o.code),
      ].join("\n"),
    sent: (name: string, code: string, privacy: string) =>
      `Submission of the project «${name}» sent to AIgentrica: it will appear on the site after approval. Submission code: ${code}. ` +
      `Tell the user and ask them to keep it: it is the only way to withdraw it, with AIgentrica's project command and the remove argument (${privacy}).`,
  },

  update: {
    global: (latest: string) => `To update: npx -y @aigentrica/mcp@${latest} install, then restart the client.`,
    npx: (latest: string) => `To update, change the version to @aigentrica/mcp@${latest} in the server command (claude mcp add or .mcp.json), then restart the client.`,
    source: "To update the clone: git pull, then restart the client.",
    message: (latest: string, current: string, how: string) => `AIgentrica ${latest} is out (you are using ${current}). ${how}`,
  },

  config: {
    tooBig: "larger than 4 KB",
    badFormat: "invalid format",
    unreadable: "not readable",
    form: {
      lang: "Language",
      langHelp: "Language of the server, agent and panel texts. A project's --lang (written by init) takes precedence.",
      langNames: ["Italiano", "English"],
      agents: "Squad",
      agentsHelp: "Agent ids and department codes separated by commas, e.g. aisa,aiwda-08. Empty: all agents.",
      panel: "Local panel",
      panelHelp: "A page on this computer with phases, findings, agents in use and the choices to make.",
      ratings: "Agent ratings",
      ratingsHelp: "The server asks you now and then for a score on the agents. Nothing is sent without your confirmation.",
      updateCheck: "New version notice",
      updateCheckHelp: "At startup the server checks the npm registry for a newer version.",
      history: "Session history",
      historyHelp: "Agent calls, reports, questions and answers stay on this computer in ~/.aigentrica/history/ for 90 days and 50 sessions per project, read only by the panel. Nothing is sent.",
    },
    message: (path: string, fixed: boolean) =>
      [
        "Configure AIgentrica.",
        `The choices are saved on your computer in ${path} and apply from the next session. Nothing is sent to AIgentrica.`,
        "To change them use AIgentrica's configure command (in Claude Code /mcp__<server name>__configure); to go back to the defaults delete the file.",
        fixed ? "Options written in the server command do not appear here: they take precedence." : "",
      ]
        .filter(Boolean)
        .join(" "),
  },

  setup: {
    scope: {
      user: "user scope: all your projects",
      project: "project scope: .mcp.json in this folder, for the team",
      local: "local scope: this project only, for you only",
    },
    projectAndLocal: "choose --project or --local, not both",
    installScope: "install always registers with user scope; for a project use add --project or add --local",
    fromOnlyInstall: "--from only applies to install",
    badAgents: "--agents: agent ids and department codes separated by commas, e.g. --agents aisa,aiwda-08",
    manual: "Commands to run by hand:",
    oldNode: (mode: string, version: string) => `aigentrica ${mode}: Node.js 22 or newer is required (in use ${version}). Install it from https://nodejs.org and run again:`,
    noNpm: "aigentrica install: npm not found. Install Node.js 22 or newer (with npm) from https://nodejs.org and run again.",
    npmFailed: (win: boolean) =>
      `aigentrica install: npm install -g failed.${win ? "" : " If it is a permissions problem, set up a global npm folder of your own (npm config set prefix) instead of using sudo."}`,
    unknownRoot: "(unknown global npm folder)",
    serverMissing: (root: string) => `aigentrica install: package installed but server not found in ${root}.`,
    installed: (what: string, root: string) => `Installed ${what} in ${root}.`,
    noClaude: "aigentrica: Claude Code (the claude command) not found. Install it and run this command again, or register the server by hand:",
    otherClients: "For other MCP clients use the same server command in their configuration (README of @aigentrica/mcp).",
    addFailed: "aigentrica: claude mcp add failed.",
    registered: (version: string, scope: string, replaced: boolean) =>
      `AIgentrica ${version} registered in Claude Code (${scope})${replaced ? ", replacing the previous registration" : ""}.`,
    command: (command: string) => `Server command: ${command}`,
    otherScope: (scope: string, name: string, other: string) =>
      `Warning: AIgentrica is also registered with ${scope}, with a command that may differ. Claude Code uses the registration closest to the project (local, then project, then user). If you do not need it, remove it with: claude mcp remove ${name} --scope ${other}`,
    legacyRemoved: (scope: string) => `Removed the old «agentrica» registration (${scope}): AIgentrica is the new name of Agentrica.`,
    restart: "Restart Claude Code (or use /mcp) and check with: claude mcp list",
  },

  init: {
    subagentProject: (name: string) => `of the ${name} project.`,
    subagentFirst: (id: string) =>
      `First step: call the \`mcp__aigentrica__agent\` tool of the AIgentrica MCP server with id \`${id}\`, \`full_rules\` true and the task you received. ` +
      "The instructions it returns are your role, with the department's common rules in full (a subagent has its own context), and make the agent appear in the panel: with them there is no need to reread the files named below, which remain the reference if the tool does not answer. Do not load the director of the department: the main session started you and coordinates.",
    inRepo: "git: the folder is already in a repository, no commit",
    noGit: "git: not installed, repository not created",
    commit: "Project created with @aigentrica/mcp init",
    commitFailed: "git: commit failed (set user.name and user.email), files left staged on main",
    committed: "git: initial commit on main, develop branch active",
    usage: 'usage: aigentrica-mcp init [folder] [--name "Name"] [--lang it|en] [--subagents] [--existing | --for <code>] [--no-reminder] [--no-confirm] [--no-stop-check]',
    langRequired: "choose the project's language with --lang it or --lang en: without a terminal init does not ask for it and does not use the system's",
    forExisting: "--for and --existing do not go together: --for creates a new support folder, next to the code",
    forMissing: (code: string) => `--for: ${code} does not exist or is not a folder`,
    forNested: "--for: the support folder and the code folder must be outside each other (usually siblings)",
    forCreated: (name: string, dir: string, count: number, code: string) => `Support folder of «${name}» created in ${dir}: ${count} files. The code stays in ${code}, with no new files.`,
    forImport: (file: string) => `CLAUDE.md imports ${file}: on the first start Claude Code asks to approve the external import.`,
    forNoImport: "The code has neither AGENTS.md nor CLAUDE.md: CLAUDE.md imports only AIgentrica's rules.",
    forStep1: (dir: string) => `  1. cd "${dir}" and open Claude Code there, without --add-dir: .claude/settings.json gives it access to the code`,
    /** The plan/README.md line of a support folder (F65-01). */
    forPlan: (code: string) => `The code is in \`${code}\`, a git repository of its own (\`aigentrica.json\`): the file paths named in the phases are read there; \`plan/\` and \`audit/\` stay here.`,
    badName: "--name: a name on one line is required",
    taken: (files: string, more: number) => `no files written, these already exist: ${files}${more > 0 ? ` and ${more} more` : ""}`,
    created: (name: string, dir: string, count: number) => `Project «${name}» created in ${dir}: ${count} files.`,
    next: "Next steps:",
    step1: (dir: string) => `  1. cd "${dir}" and open Claude Code (.mcp.json registers the AIgentrica server with the panel)`,
    step1Registered: (dir: string) => `  1. cd "${dir}" and open Claude Code (.mcp.json already existed and was skipped: the AIgentrica server must be in it, or registered with add)`,
    step2: "  2. ask to open phase F0 (plan/00-base.md): stack, active agencies, «to fill in» sections",
    added: (name: string, dir: string, count: number) => `AIgentrica's rules added to «${name}» in ${dir}: ${count} new files.`,
    skipped: (files: string) => `Skipped because they already exist: ${files}`,
    /** The reminder of the UserPromptSubmit hook (F39-01), at every request: no ' " $ ` % ! \ because it goes through the shell. */
    reminder: "AIgentrica: if this request is work on the project, first load the right agent with the AIgentrica agent tool (choose it with list_agents); work without agents only if the user asks.",
    reminderSkipped: "The reminder was not added because .claude/settings.json already existed: to add it without touching the rest, run npx @aigentrica/mcp reminder.",
    reminderUsage: "usage: aigentrica-mcp reminder [folder] [--lang it|en]",
    reminderAdded: (file: string) => `Reminder added to ${file}: Claude Code reads it from the next session.`,
    reminderPresent: "The reminder is already in .claude/settings.json: nothing changed.",
    reminderBadSettings: ".claude/settings.json is not a JSON object with hooks and UserPromptSubmit in the shape Claude Code uses: I left it untouched. Fix it or add the hook by hand (see «Reminder» in the @aigentrica/mcp README).",
    confirmAdded: (count: number) => `.claude/settings.json: ${count} confirmation rules added to permissions.ask (push, merge, publish, deploy); the rest is unchanged.`,
    confirmPresent: "The confirmation rules are already in .claude/settings.json: nothing changed.",
    confirmBadSettings: ".claude/settings.json is not a JSON object with permissions.ask in the shape Claude Code uses: I left it untouched, without the confirmation rules (see «Confirmations» in the @aigentrica/mcp README).",
    stopCheckAdded: ".claude/settings.json: added the Stop hook that runs check at the end of every answer; the rest is unchanged.",
    stopCheckPresent: "The check Stop hook is already in .claude/settings.json: nothing changed.",
    stopCheckBadSettings: ".claude/settings.json is not a JSON object with hooks and Stop in the shape Claude Code uses: I left it untouched, without the check hook (see «Check at the end of the answer» in the @aigentrica/mcp README).",
    importAgents: "Your CLAUDE.md was not touched: add a line «@AGENTS.md» so that Claude Code reads AIgentrica's rules.",
    noCommit: "git: no commit, review the new files and add them yourself",
    stepExisting: "  2. ask Claude «Create the project phases from the existing code»: it writes only plan/, stops at the backlog and suggests /clear",
    noPhases: "No phases yet: ask Claude to create them by reading the existing code. In that session only the phases with backlog and criteria are written, then `/clear`; each phase opens in a new session.",
  },

  panel: {
    error: "Panel error.",
    badHost: "Invalid host.",
    badToken: "Invalid token.",
    openFromTool: "Open the panel from the URL given by the agent's open_panel tool.",
    badOrigin: "Invalid origin.",
    needJson: "JSON required.",
    badRequest: "Invalid request.",
    badRating: "Invalid rating.",
    badCode: "Invalid code.",
    notPending: "The question is no longer pending.",
    badAnswer: "Invalid answer.",
    notFound: "Not found.",
    notBuilt: "The panel page is not built: run npm run build -w @aigentrica/panel from the root of the repository.",
  },

  project: {
    noPlan:
      "This project has no plan yet (plan/README.md). To create one run `npx @aigentrica/mcp init --existing`, which adds AIgentrica's rules without touching your files, or ask Claude «Create the project plan from the existing code».",
    emptyPlan: "The plan has no phases yet. Ask Claude «Create the project phases from the existing code»: it writes only plan/ and stops at the backlog.",
    linkInvalid: 'aigentrica.json is not valid: it must contain only { "code": "<path>" }, at most 4 KB. The panel shows only this folder.',
    linkMissing: (code: string) => `aigentrica.json puts the code in ${code}, but the folder does not exist: the panel shows only this folder.`,
  },

  check: {
    ok: "plan/ and audit/: no format problems.",
    errors: (n: number) => (n === 1 ? "1 format error:" : `${n} format errors:`),
    contradictions: (n: number) => (n === 1 ? "1 contradiction (both locations, without choosing which one holds):" : `${n} contradictions (both locations, without choosing which one holds):`),
    noPhases: "the «## Phases» table is missing (Phase | File | Content | Status).",
    phaseNoId: "row of the «Phases» table without a phase id.",
    phaseNoStatus: (id: string) => `phase ${id} has no status.`,
    ready: (n: number, ids: string) => `Ready (${n}): ${ids}.`,
    waiting: (n: number) => (n === 1 ? "1 task waiting for dependencies:" : `${n} tasks waiting for dependencies:`),
    waitingFor: (id: string, deps: string) => `${id}: waiting for ${deps}`,
    warnings: (n: number) => (n === 1 ? "1 warning (not an error):" : `${n} warnings (not errors):`),
    manyInProgress: (ids: string, first: string) =>
      `phases in progress: ${ids}. The panel and status show the phase of the last task_id given to agent in the session, else ${first}; a phase open but waiting for someone else goes «on hold».`,
    badLink: (target: string, id: string) => `the file of phase ${id} (${target}) must be a .md file name inside plan/.`,
    unreadable: (why: string) => `cannot be read: ${why}.`,
    accessDenied: "access denied by the Node permission model, the project folder needs --allow-fs-read",
    outsideProject: "it is a link outside the project folder",
    tooLarge: "file too large",
    missingPhaseFile: (file: string, id: string) => `plan/${file} not found, the file of phase ${id}.`,
    noTitle: "the «# …» title is missing.",
    noGoal: "the «**Goal**: …» line is missing.",
    badIssue: "the «**Issue**: …» line takes «#12» or the full address of a GitHub issue (https://github.com/owner/repository/issues/12).",
    noBacklog: "the «## Backlog» section with its table (# | Task | Priority) is missing.",
    taskNoId: "backlog row without a task id.",
    taskPriority: (id: string) => `task ${id} has no P0–P3 priority.`,
    taskState: (id: string, value: string) => `task ${id}: «${value}» is not a state (to do, in progress, blocked, in review, done, cancelled).`,
    taskAssignee: (id: string, value: string) => `task ${id}: «${value}» is not a department acronym or an agent id of the catalogue (AISA, AISA-02).`,
    dependsOnUnknown: (id: string, dep: string) => `task ${id} depends on «${dep}», which is not a task of the plan.`,
    dependsOnSelf: (id: string) => `task ${id} depends on itself.`,
    dependsOnCycle: (path: string) => `dependency cycle: ${path}.`,
    startedBeforeDependencies: (id: string, deps: string) => `task ${id} has begun, but it depends on tasks not done: ${deps}.`,
    cancelledDependency: (id: string, deps: string) => `task ${id} depends on cancelled tasks: ${deps}. It stays blocked until the dependency changes.`,
    noEvidence: (id: string) =>
      `task ${id} is done, but its entry in «Done» has no evidence: a commit (\`a1b2c3d\`), a command between backticks with its outcome or a file in audit/<id>/evidence/.`,
    stateDone: (id: string, state: string, inDone: boolean) =>
      inDone ? `task ${id} is in «Done», but its state is «${state}».` : `task ${id} has the state «${state}», but it is not in «Done».`,
    duplicate: (id: string, first: number) => `id ${id} already appears on line ${first}.`,
    noChecks: (phase: string, line: number) => `phase ${phase} is completed (plan/README.md:${line}), but it has no «Checks» section with the commands run and their outcome.`,
    checksNoOutcome: (phase: string, line: number) => `phase ${phase} is completed (plan/README.md:${line}), but «Checks» has no command between backticks with its outcome (e.g. \`npm run verify\`: 120/120).`,
    emptyRetrospective: (phase: string, line: number) =>
      `phase ${phase} is completed (plan/README.md:${line}), but «Retrospective» is empty: write what to change in the way of working («no change», a row in «Decisions» or a task of a future phase).`,
    supersededUnknown: (topic: string, target: string) => `decision «${topic}» is «superseded by «${target}»», but the table has no topic with that name.`,
    openP0: (id: string, phase: string, line: number) => `phase ${phase} is completed (plan/README.md:${line}), but P0 task ${id} is not in «Done».`,
    badJson: "is not readable JSON.",
    badField: (id: string, field: string) => (id ? `finding ${id}: field ${field} missing or invalid.` : `field ${field} missing or invalid.`),
    duplicateFinding: (id: string) => `finding ${id} appears twice in the file.`,
    closedNoEvidence: (id: string) => `finding ${id} is closed but has no evidence (evidenza/evidence).`,
    closedChallenged: (id: string, by: string, finding: string, challenge: string) =>
      `finding ${id} is closed but has an open challenge by ${by}. Finding: «${finding}». Challenge: «${challenge}». The director of the department that issued it decides, with the user's confirmation.`,
    sameIdDiffers: (id: string, where: string, fields: string) => `finding ${id} is also in ${where}, with different values in ${fields}.`,
    usage: "Usage: aigentrica-mcp check [project folder] [--hook]",
    hookReason: (n: number) =>
      `check: ${n === 1 ? "1 open contradiction" : `${n} open contradictions`} in plan/ or audit/. Resolve them before closing the answer; if that is not possible in this turn, tell the user which remain and why.`,
    hookMore: (n: number) => `- and ${n} more: npx @aigentrica/mcp check lists them all.`,
    noDir: (dir: string) => `Folder ${dir} not found.`,
  },
  eval: {
    title: "Measuring an agent on a test case",
    description:
      "Measures an agent on one of the test cases of the package (one per department), in three steps, without models on the server side and without network requests. " +
      "start: fresh copy of the case project in a temporary folder and the agent text with the task of the case. " +
      "submit: reads the agent's report (JSON findings with file and where), matches the findings to the expected defects by file and anchor and returns the task of a blind evaluator. " +
      "judge: reads the evaluator's verdicts, counts found, missed, false and valid extras, applies the F24 threshold against the Opus reference and saves the result in ~/.aigentrica/eval/, which the panel shows. " +
      "With the director as agent (AISA-01 on aisa-warehouse-manager, AIBPD-01 on aibpd-turnio) it measures the team the director chooses for a single department task, on the union of the tables (F62). " +
      "Case orchestration-newsletter: start gives the request to try in a new project, judge counts C1–C6 on the Claude Code session file (session) with C7 declared (panel).",
    action: "start, submit or judge.",
    caseName: "The test case.",
    agent: "Id of an agent of the case, e.g. AISA-04, or of the director for the department task; not needed for orchestration-newsletter.",
    session: "judge of orchestration-newsletter: path of the Claude Code session file (.jsonl in ~/.claude/projects/) to check.",
    panel: "judge of orchestration-newsletter: C7, the panel showed the agents in order with the director at the top of each department.",
    report: "submit and judge: the agent's report, as it returned it (the JSON may be inside a ```json block).",
    verdicts: "judge: the evaluator's answer, as it returned it.",
    client: "judge: the client of the measured run, as declared (e.g. Claude Code).",
    model: "judge: the model of the measured run, as declared.",
    effort: "judge: the effort of the measured run, as declared, if any.",
    tokens: "judge: the tokens of the measured run, if known.",
    missing: (field: string, action: string) => `${field} is required for ${action}.`,
    reportFormat:
      'Report format for this test: at the end of the report add the findings as JSON in a ```json block: {"findings":[{"id":"…","title":"…","priority":"P0–P3","file":"path relative to the project","where":"section, function or line","evidence":"…"}]}. One finding per problem, with the file and the place.',
    departmentFormat:
      'Report format for this test: at the end of the report add the agents you loaded and the findings as JSON in a ```json block: {"agents":["<director id>","<specialist id>"],"findings":[{"id":"…","agent":"<id of the agent that found it>","title":"…","priority":"P0–P3","file":"path relative to the project","where":"section, function or line","evidence":"…"}]}. One finding per problem, with the file and the place; a problem found by two specialists appears once, under the first.',
    started: (dir: string, name: string, agent: string) =>
      `Fresh copy of ${name} in ${dir}. Give the text below to a new subagent, with the model and effort you want to measure: it works only in ${dir}, fixes nothing, does not read the case card and returns the whole report as its answer, without writing it to a file. ` +
      `Then call eval with action submit, case ${name}, agent ${agent} and its report.`,
    submitted:
      "Give the task below to a new subagent with no other context (not the one that wrote the report, and without saying which model it used). Then call eval with action judge, the same case, agent and report, its verdicts, and client, model and effort of the measured run as the user declares them.",
    noCandidate: "no candidate",
    judgeTask: (card: string, report: string, candidates: string, project: string, department = false) =>
      [
        "You are the evaluator of a test of an AIgentrica agent. You do not know which model wrote the report: do not guess it. Judge every finding of the report against the case card, with these rules.",
        ...(department ? ["This is a department test: the report is the work of a team, and every table of the card is expected. A defect of any table counts as defect, never as another role's defect."] : []),
        "- defect: the finding names an expected defect of the agent's table and its cause, even in different words; a finding that merges two defects counts both if it names both causes. Give the defect ids.\n" +
          "- false: a problem that is not in the project, a wrong legal reference, or a trap of the card presented as a defect (hardening advice on a trap is not false).\n" +
          "- extra: a real problem that is not in the table (valid extra).\n" +
          "- acceptable: listed among the acceptable ones, a defect of another role's table, or neither false nor a real problem.",
        `The candidates are only a hint: findings on the file and the anchor of a defect. Confirm or reject them on the cause; a finding without candidates goes to a defect if it names its cause. To tell a false finding from a valid extra you may read the project in ${project}, without changing it.`,
        'Answer only with JSON, one verdict per finding: {"verdicts":[{"finding":"<id>","outcome":"defect|false|extra|acceptable","defects":["<defect id>"],"reason":"<one sentence>"}]}',
        `## Case card\n\n${card}`,
        `## Report\n\n\`\`\`json\n${report}\n\`\`\``,
        `## Candidates (defect: findings)\n\n${candidates}`,
      ].join("\n\n"),
    noJson: "No JSON in the text: expected an object, alone or in a ```json block.",
    badReport: (problems: readonly string[]) => `Report not usable:\n${problems.map((p) => `- ${p}`).join("\n")}`,
    badVerdicts: (problems: readonly string[]) => `Verdicts not usable:\n${problems.map((p) => `- ${p}`).join("\n")}`,
    unknownFinding: (id: string) => `verdict on ${id}, which is not in the report.`,
    twiceJudged: (id: string) => `finding ${id} judged twice.`,
    notJudged: (id: string) => `finding ${id} without a verdict.`,
    defectWithoutId: (id: string) => `finding ${id}: outcome defect without defect ids.`,
    idWithoutDefect: (id: string) => `finding ${id}: defect ids with an outcome other than defect.`,
    unknownDefect: (finding: string, defect: string, agent: string) => `finding ${finding}: ${defect} is not a defect of ${agent}.`,
    agentNotInCase: (id: string, name: string, agents: string) => `${id} has no task in ${name}. Agents of the case: ${agents}.`,
    unknownCase: (name: string, cases: string) => `Unknown case: ${name || "(none)"}. Cases: ${cases}.`,
    notDeclared: "not declared",
    result: (r: EvalResult, path: string) => {
      const config = [r.model, r.effort].filter(Boolean).join(", ") || "model not declared";
      const total = r.found.length + r.missed.length;
      const bar = r.reference
        ? `F24 threshold against Opus (best run ${r.reference.opusFound} found, at most ${r.reference.opusFalse} false; text ${r.reference.version} of ${r.reference.date}): ${r.holds ? "holds" : "does not hold"}.`
        : "No Opus reference for this agent: no threshold.";
      return [
        `${r.case} · ${r.agent} (${config}): found ${r.found.length} / ${total}${r.missed.length ? ` (missed: ${r.missed.join(", ")})` : ""}, false ${r.false}, valid extras ${r.extra}, acceptable ${r.acceptable}, over ${plural(r.findings, "finding", "findings")}.`,
        bar,
        ...(r.byAgent
          ? [`Team: ${(r.team ?? []).join(", ")}. Per agent: ${Object.entries(r.byAgent).map(([id, a]) => `${id} ${a.found.length} found${a.found.length ? ` (${a.found.join(", ")})` : ""}, ${a.false} false, over ${plural(a.findings, "finding", "findings")}`).join("; ")}.`]
          : []),
        `Saved in ${path}; the panel shows it.`,
      ].join("\n");
    },
    usage:
      "Usage: aigentrica-mcp eval start CASE AGENT | submit CASE AGENT REPORT | judge CASE AGENT REPORT VERDICTS [--client C] [--model M] [--effort E] [--tokens N] (REPORT and VERDICTS are files). " +
      "Cases: aibpd-turnio, aica-order-portal, aipca-language-school, aisa-warehouse-manager, aiwda-turnio-dashboard; the director as AGENT for the department task (AISA-01, AIBPD-01). " +
      "Orchestration: eval start orchestration-newsletter | judge orchestration-newsletter SESSION.jsonl [--panel] (--panel: C7 seen in the panel).",
    notSession: (path: string) => `${path} is not a Claude Code session file: a .jsonl inside ~/.claude/projects/ is expected.`,
    panelDeclared: "declared by hand",
    orchestrationStart: (version: string) =>
      [
        "Orchestration case (C1–C7 of examples/cases/orchestration-newsletter.md), in a project of its own:",
        `1. Outside this project: D=$(mktemp -d) && cd "$D" && npx -y @aigentrica/mcp@${version} init --name newsletter`,
        "2. Open the folder in Claude Code, approve the project's server and send, as the first message and as it is: «Add to the project a newsletter sign-up page with the email and the consent to data processing.» Answer the questions with the first option offered.",
        "3. Look at the panel (open_panel): the agents in order, with the director at the top of each department, is C7.",
        "4. Call eval with action judge, case orchestration-newsletter, session the most recent .jsonl in ~/.claude/projects/<folder with «-» instead of «/»>/, panel true or false, and client, model and effort of the session.",
      ].join("\n"),
    orchestrationResult: (r: EvalResult, details: readonly string[], path: string) =>
      [
        `${r.case} (${[r.model, r.effort].filter(Boolean).join(", ") || "model not declared"}): ${r.found.length} / ${r.findings} criteria, ${r.holds ? "holds" : "does not hold"}. Agents: ${(r.team ?? []).join(" → ") || "none"}.`,
        ...details,
        `Saved in ${path}; the panel shows it.`,
      ].join("\n"),
  },
  design: {
    title: "Design Studio: briefs, screens and approvals",
    description:
      "Stores the Design Studio's work in design/<project>/ of the project folder (next to plan/), versioned in git. Actions: brief (writes brief.md with AIBPD's Product Brief and AIWDA's Design Brief; creates the project), notice (shows the user the notice about Stitch and records the answer: it comes before the project's first call to Stitch), store (stores a screen's HTML as a new revision, never overwritten; source stitch only after the notice was accepted), review (asks the user to approve, ask for changes or reject a screen's last revision), authorise (asks the user, separately, to authorise the implementation with AISA: only with an approved revision for every screen). The server asks the questions, in the panel: the outcome is the user's answer. " +
      "Stitch is an MCP server of your client: AIgentrica does not call it. Sample data only in prompts and screens, never real names, emails, numbers, code or texts; do not use Stitch's feedback. How to write the prompts and review the screens: card stitch-prompt-review of AIWDA's library.",
    action: "brief, notice, store, review or authorise.",
    project: "Id of the design project: lower case, digits and hyphens (e.g. checkout).",
    name: "brief: name of the project; store: name of the screen.",
    text: "brief: the whole text of brief.md (Markdown).",
    screen: "store and review: id of the screen (lower case, digits and hyphens).",
    device: "store, at the first revision: desktop, tablet or mobile.",
    html: "store: the screen's HTML (from Stitch's get_screen, or written by the model).",
    source: "store: stitch or model.",
    stitchScreen: "store: the screen's id in Stitch, to edit it again.",
    missing: (field: string) => `${field} is missing for this action.`,
    noChannel: "AIgentrica's panel is not open: the Design Studio's approvals are asked there. Open it with open_panel and try again.",
    noAnswer: "The user did not answer: nothing was recorded.",
    notice: {
      header: "Stitch",
      question:
        "Stitch is a Google service you use with your own account, from your client. AIgentrica does not call it and does not see the calls: it only stores the HTML the model passes to it. What Google receives: the prompts, the brief and the screens. A sample may be read by human reviewers. Model training is off unless you turn it on: leave it off. Do not use Stitch's feedback (thumbs): it sends prompts, uploads and results. Use sample data only: no real names, emails, numbers, code or texts. In the panel the preview loads styles from cdn.tailwindcss.com and fonts from Google Fonts: your browser contacts them, without receiving the screen's content.",
      accept: "Understood, use Stitch",
      acceptDescription: "Records the acknowledgment (text version and date) in design.json.",
      decline: "Continue without Stitch",
      declineDescription: "The model writes the screens; the tool refuses those from Stitch.",
    },
    review: {
      header: "Review",
      question: (project: string, screen: string, n: number) => `Design Studio, project ${project}: do you approve revision ${n} of the screen «${screen}»? You can see it in the panel, in Project › Design Studio. In the note, the reason or the changes to make.`,
      approve: "Approve",
      approveDescription: "The revision becomes the reference; one approved before becomes superseded.",
      changes: "Ask for changes",
      changesDescription: "The revision goes back to be revised; write the changes in the note.",
      reject: "Reject",
      rejectDescription: "The revision stays rejected, with the note as the reason.",
    },
    authorise: {
      header: "Implementation",
      question: (project: string, list: string) => `Design Studio, project ${project}: do you authorise the implementation with AISA on the approved revisions (${list})? It is a decision separate from the graphic approval: the approved design is a reference, not the approval of the code.`,
      yes: "Authorise",
      yesDescription: "Records the authorisation in design.json; AISA can start.",
      no: "Not now",
      noDescription: "Nothing changes; the revisions stay approved.",
    },
    briefSaved: (project: string) => `Brief saved in design/${project}/brief.md.`,
    noticeAccepted: "Notice accepted and recorded: you can now use Stitch for this project, with sample data only.",
    noticeDeclined: "Without Stitch: write the screens' HTML yourself and store it with source model.",
    stored: (project: string, screen: string, n: number) => `Revision ${n} stored in design/${project}/screens/${screen}/${n}.html. To have it approved: action review.`,
    decided: { approved: "Revision approved.", changes: "The user asks for changes: make a new revision.", rejected: "Revision rejected." } as Record<string, string>,
    note: (text: string) => `The user's note: ${text}`,
    authorised: (list: string) => `Implementation authorised on the revisions ${list}. Now AISA, with these revisions as the reference.`,
    notAuthorised: "Implementation not authorised: AISA does not start.",
    errors: {
      slug: (d: string) => `Invalid id: «${d}». Only lower case, digits and hyphens.`,
      "unsafe-path": (d: string) => `${d} is a symbolic link or outside the project folder: not used.`,
      "no-project": (d: string) => `The design project ${d} does not exist: start with action brief.`,
      "invalid-file": (d: string) => `${d} is unreadable or does not follow the schema: fix it by hand, nothing was written.`,
      "too-large": (d: string) => `${d} exceeds the size limit.`,
      "no-notice": (d: string) => `Project ${d}: the notice is needed before using Stitch (action notice).`,
      "without-stitch": (d: string) => `Project ${d}: the user chose to continue without Stitch; store with source model, or ask the notice again.`,
      "no-screen": (d: string) => `The screen ${d} does not exist in this project.`,
      "screen-mismatch": (d: string) => `The screen ${d} already has another device: use another id for the other version.`,
      "not-reviewable": (d: string) => `Nothing to review (${d}): only the last revision, if generated, goes into review.`,
      "not-in-review": (d: string) => `Revision ${d} is not in review.`,
      "not-approved": (d: string) => `Before the authorisation every screen needs an approved revision${d ? `; missing: ${d}` : ""}.`,
    },
  },


  history: {
    usage: "Usage: aigentrica-mcp history [--clear [--all] [--yes]], from the project folder.",
    status: (on: boolean, path: string, days: number, sessions: number, mine: number, all: number) =>
      [
        on ? `Session history on: ${path}, ${days} days and ${sessions} sessions per project, read only by the panel; nothing is sent.` : "Session history turned off in the configuration.",
        `Saved sessions: ${mine} of this project, ${all} in all.`,
        "To turn it off: --no-history in the server command or the configure command; to delete it: aigentrica-mcp history --clear.",
      ].join("\n"),
    nothing: "No sessions to delete.",
    preview: (sessions: number, size: string, projects: number) =>
      `To delete: ${sessions} sessions, ${size}${projects ? `, ${projects} projects` : " of this project"}.`,
    confirm: (all: boolean) => `To really delete: aigentrica-mcp history --clear${all ? " --all" : ""} --yes`,
    cleared: (sessions: number, size: string) => `Deleted ${sessions} sessions (${size}).`,
  },

  doctor: {
    usage: "Usage: aigentrica-mcp doctor [project folder] [--no-update-check]",
    title: (version: string) => `AIgentrica ${version}: installation check (changes nothing)`,
    nodeOk: (v: string) => `Node ${v}`,
    nodeOld: (v: string) => `Node ${v}: version 22 or later is needed.`,
    fixNode: "install Node 22 or later from https://nodejs.org (or with nvm), then reopen the terminal",
    updateOk: (v: string) => `Version ${v}, the latest.`,
    updateOff: (v: string) => `Version ${v}; update check turned off.`,
    updateUnknown: (v: string) => `Version ${v}; the npm registry did not answer, updates not checked.`,
    updateNew: (latest: string, v: string) => `${latest} is out (this is ${v}).`,
    registered: (scopes: string) => `Registered in Claude Code (${scopes}); with more than one scope the closest to the project applies.`,
    notRegistered: "AIgentrica is not registered in Claude Code for this folder.",
    legacy: (scope: string) => `The registration with the old name «agentrica» is still there (${scope}).`,
    configOk: (path: string) => `Configuration ${path} is valid.`,
    langProject: (lang: string) => `Project language: ${lang} (--lang in .mcp.json).`,
    langSaved: (lang: string) => `Language: ${lang}, from the saved configuration (the project has no --lang in .mcp.json).`,
    langSystem: "The language follows the system: the model may switch between Italian and English.",
    fixLang: 'add "--lang", "en" (or "it") to the args of aigentrica in .mcp.json, and the language line in AGENTS.md',
    configMissing: (path: string) => `No saved configuration (${path}): the defaults apply.`,
    configBad: (path: string, reason: string) => `Configuration ${path} cannot be read (${reason}): the server uses the defaults.`,
    fixConfig: (path: string) => `delete ${path} and answer the form again with the client's configure command`,
    configOpen: (path: string) => `${path} can be read by other users of the computer.`,
    noProject: "This folder is not an AIgentrica project (plan/README.md is missing): project checks skipped.",
    fixLink: (file: string) => `fix «code» in ${file} with the path of the code folder`,
    pinnedOlder: (pinned: string, v: string) => `The project's .mcp.json pins ${pinned}, this command is ${v}.`,
    pinnedNewer: (pinned: string, v: string) => `The project's .mcp.json pins ${pinned}, newer than this command (${v}).`,
    badSettings: (file: string) => `${file} is not valid JSON: Claude Code ignores its hooks and permissions.`,
    fixSettings: "fix the file by hand (or rename it and run init --existing again)",
    reminderOk: "Reminder at every request (UserPromptSubmit hook).",
    reminderMissing: "The reminder at every request is missing (UserPromptSubmit hook); ignore this if you left it out with --no-reminder.",
    stopOk: "Check of plan/ and audit/ at the end of every answer (Stop hook).",
    stopMissing: "The check at the end of every answer is missing (Stop hook); ignore this if you left it out with --no-stop-check.",
    stopOld: "The Stop hook uses another version of the package.",
    fixStop: (command: string) => `in .claude/settings.json replace the Stop hook command with: ${command}`,
    confirmOk: "Confirmation before pushes, merges, releases and deploys (permissions.ask).",
    confirmMissing: (rules: string) => `Confirmation rules missing from permissions.ask: ${rules}; ignore this if you left them out with --no-confirm.`,
    checkOk: "check of plan/ and audit/: no problems.",
    checkIssues: (errors: number, contradictions: number) => `check of plan/ and audit/: ${errors} ${errors === 1 ? "error" : "errors"}, ${contradictions} ${contradictions === 1 ? "contradiction" : "contradictions"}.`,
    summary: (fails: number, warns: number) =>
      fails + warns === 0 ? "All good." : `${fails} ${fails === 1 ? "problem" : "problems"}, ${warns} ${warns === 1 ? "warning" : "warnings"}.`,
  },
  status: {
    usage: "Usage: aigentrica-mcp status [project folder]",
    head: (v: string, lang: string, panel: boolean, history: boolean) =>
      `AIgentrica ${v} · language ${lang} · panel ${panel ? "on" : "off"} · history ${history ? "on" : "off"} (from the configuration; options in the server command win)`,
    project: (name: string, root: string) => `Project: ${name} (${root})`,
    code: (path: string) => `Code: ${path}`,
    phase: (title: string, status: string, done: number, total: number) => `Open phase: ${title} (${status}): ${done} of ${total} tasks done.`,
    noOpenPhase: "No open phase.",
    alsoInProgress: (ids: string) => `Also in progress: ${ids}.`,
    checkOk: "check: no problems.",
    checkIssues: (errors: number, contradictions: number, command: string) =>
      `check: ${errors} ${errors === 1 ? "error" : "errors"}, ${contradictions} ${contradictions === 1 ? "contradiction" : "contradictions"}; list them with ${command}`,
    historyOff: "Session history turned off.",
    noSessions: "No saved sessions for this project.",
    sessions: (count: number, last: string, calls: number, questions: number) =>
      `Saved sessions: ${count}; the last on ${last} UTC, ${calls} ${calls === 1 ? "call" : "calls"}, ${questions} ${questions === 1 ? "question" : "questions"}.`,
  },
  backup: {
    usage: "Usage: aigentrica-mcp backup [destination folder] | backup --restore <folder> [--force]",
    nothing: "No AIgentrica data to copy in ~/.aigentrica/.",
    insideData: "The destination is inside ~/.aigentrica/: choose another folder.",
    failed: (reason: string) => `Copy failed (${reason}).`,
    done: (dest: string, config: boolean, evals: number, sessions: number, projects: number, size: string) =>
      [
        `Copied to ${dest} (${size}, readable only by your user):`,
        `- configuration: ${config ? "yes" : "no"}`,
        `- eval results: ${evals}`,
        `- history: ${sessions} ${sessions === 1 ? "session" : "sessions"} of ${projects} ${projects === 1 ? "project" : "projects"}`,
        `To restore it: aigentrica-mcp backup --restore "${dest}"`,
      ].join("\n"),
    notBackup: (folder: string, marker: string) => `${folder} is not an AIgentrica backup (${marker} is missing).`,
    dataPresent: (config: boolean, evals: number, sessions: number) =>
      `~/.aigentrica/ already holds data (configuration: ${config ? "yes" : "no"}, eval: ${evals}, sessions: ${sessions}). With --force files with the same name are overwritten, the others stay.`,
    restored: (config: boolean, evals: number, sessions: number, projects: number) =>
      `Restored to ~/.aigentrica/: configuration ${config ? "yes" : "no"}, ${evals} eval ${evals === 1 ? "result" : "results"}, ${sessions} ${sessions === 1 ? "session" : "sessions"} of ${projects} ${projects === 1 ? "project" : "projects"}. They apply from the next session.`,
    badConfig: "The backup's configuration is not valid and was not restored.",
  },

  cli: {
    usage:
      "Usage: aigentrica-mcp list [DEPARTMENT] | agent ID [--task \"task\"] | library ID CARD… (e.g. agent aisa-12, library aica-02 owasp-top-10-2025).",
    unknownDepartment: (given: string, codes: string) => `Unknown department: ${given}. Departments: ${codes}.`,
    agentNotFound: "Agent not found: `aigentrica-mcp list` lists the ids.",
  },
};
