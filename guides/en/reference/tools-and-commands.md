# Tools and commands

This page lists the commands you run and the tools the model uses. To understand how the agents work, start from [How the agent orchestrator works](../agent-orchestrator.md).

[Italiano](../../it/reference/tools-and-commands.md)

## Calling an agent

Each agent is a prompt named after its lowercase id and its department (`aisa-02-software`, `aica-01-cybersecurity`, `aibpd-01-business`, `aipca-02-privacy`, `aiwda-08-design`) with one optional argument, `task`. In Claude Code prompts become commands, and the menu shows the department:

```
/mcp__aigentrica__aisa-02-software "Review the boundaries between the modules in src/"
```

Put the task in quotes: Claude Code splits arguments on spaces.

## Using only a squad

With `--agents` the server loads only the agents you list: agent ids and department codes, comma-separated, case-insensitive. For example the whole software department plus the accessibility agent:

```sh
npx -y @aigentrica/mcp@2.32.0 install --agents aisa,aiwda-08
```

The command menu shows only the squad's prompts, and `list_agents` and `agent` see only those agents too. Without `--agents` all the agents are available. An unknown id or code stops the server with a message naming it, in the client's logs. In Claude Code prompts do not enter the model's context (we checked with `/context`): a squad makes the menu shorter, it does not save tokens.

## Tools for the model

They are for clients that do not show prompts, or for when you want the model to pick the agent:

| Tool | Input | Returns |
|---|---|---|
| `list_agents` | optional `department` (`AIBPD`, `AICA`, `AIPCA`, `AISA`, `AIWDA`) | id, code name, role and department of each agent, with the recommended model where it was measured |
| `agent` | `id` (e.g. `AISA-02`), optional `task`, `full_rules` and `task_id` (the backlog task, e.g. `F3-02`, which links the call to the task in the panel) | the agent's instructions, with the department's common rules and library index (see [Common rules](#common-rules-once-per-department)) |
| `library` | the agent's `id`, optional `cards` (card ids, at most 10) | with `cards`, those cards of the [library](#library), with source, version and dates; without the index of all the cards the agent can read, its role's marked * |
| `check` | none | the format errors and contradictions of `plan/` and `audit/` in the project folder, with file and line (see [Format check](plan-format.md#format-check)) |
| `eval` | `action` (`start`, `submit`, `judge`), `case`, `agent` (the director for the department task; none for `orchestration-newsletter`, which takes `session` and `panel` in `judge`); `report` for `submit` and `judge`; `verdicts` and optional `client`, `model`, `effort`, `tokens` for `judge`; optional `arm` (`with`, `without`) in all three | the copy and the agent's text, the evaluator's task, the counts and the threshold (see [Measuring an agent](models-and-measurements.md#measuring-an-agent)) |

For example: “Use list_agents, pick the right AIgentrica agent and check the accessibility of the login form”.

The order in which the model loads director and specialists is explained in [How the agent orchestrator works](../agent-orchestrator.md).

### Panel tools

With the [panel](../local-panel.md) on the model also has these:

| Tool | Input | What it does |
|---|---|---|
| `open_panel` | none | opens the page in the browser; if it is already open, shows a notice there |
| `ask_user` | `question`, 2 to 4 `options` (`label`, `description`), optional `header` and `multiple` | shows the question in the page and returns your answer |
| `report` | the agent's `id`, `summary` (at most 4000 characters) | saves the agent's report; if outcome, findings or open questions are missing, it tells the model |
| `design` | `action` (`brief`, `screens`, `store`), `project` and the fields of the action | saves briefs and screens of the [Design Studio](#design-studio-the-actions) |
| `ask_user_design` | `action` (`notice`, `import`, `review`, `authorise`), `project`, `screen` or `screens` | asks you for the notice about Stitch, imports, reviews and authorisation, and returns your answer |

`ask_user` waits up to 4 hours, 25 minutes with a client that does not request progress notifications; then the agent asks the question in the chat. With the panel off `ask_user` tells the model to ask in the chat, `report` still saves in the [history](privacy-and-network.md#session-history), `design` and `ask_user_design` do nothing and say so.

### Design Studio: the actions

The path as seen by the person who approves is in [Design Studio](../design-studio.md). These are the actions the model uses:

- **`screens`** reads the «## Screens» tables of the plan (route, phase, optional device), writes them in `design.json` and prepares one prompt per screen in `brief.md`.
- **`store`** archives a revision. It refuses a screen that is not in the plan, unless `extra` gives the reason, and a tablet or desktop version before the mobile one. `route` joins an off-plan screen to the other versions of its route. With `path` it takes the HTML from a file, so it does not pass through the model's context.
- **`brief`** saves the brief; with `section` it changes only one section.
- **`import`** asks you where each Stitch screen not yet archived goes: a screen of the plan, off plan with a reason, or discarded.
- **`review`** and **`authorise`** are two separate questions: approving a revision and authorising development.

`check` warns about screens of the plan without revisions and screens off plan without a reason.

## The coordinate and configure commands

Besides the agents' prompts there are two:

- `/mcp__aigentrica__coordinate`, with an optional phase, runs [a whole phase with one go-ahead](../agent-orchestrator.md#a-whole-phase-with-one-go-ahead);
- `/mcp__aigentrica__configure` opens the [configuration](configuration.md#configuration) form.

## Language

The agents' files, the server's texts and the panel exist in Italian and in English. The server uses the system's language (Italian if it is Italian, otherwise English), or the one you choose with `--lang it` or `--lang en` or in the [configuration](configuration.md). A project can have a language of its own, which comes first: it is in the registry of projects, chosen by [`init`](projects.md#new-project), by `aigentrica-mcp projects lang` or by System in the [panel](../local-panel.md). Whatever language the texts are in, the agent answers in the language you write to it.

While working, the agent says who it is, for example “AISA-02 · ALTAIR — Senior Software Architect, AISA department (AI Software)”: at the start, when it hands the work over to another agent and in the final summary.

## Common rules once per department

A department's common rules are more than half of the text of each of its agents and are the same for all of them. The server remembers, for the length of the session, the departments whose rules and library index it has already sent: the first agent of the department receives them in full, the next ones a two-line reference that says which rules apply and how to get them back, plus the cards marked for their role. The role file and the task always come in full.

- With `full_rules` true, `agent` returns everything in full: after `/compact` or `/clear` (in Claude Code `/clear` starts a new conversation but the server stays the same), or when the model no longer has the rules in its context. The server's instructions and the reference itself say so.
- The subagents of `init --subagents` have their own context: their first step calls `agent` with `full_rules` true. In projects created with an earlier version the reference tells the subagent to call `agent` again with `full_rules` if it lacks the rules; to get the new first step, delete `.claude/agents/` and run `init --existing --subagents`, which writes only the missing files.
- The agents' prompts (`/mcp__aigentrica__aisa-04-software`…) stay in full: they are invoked by hand, one at a time.

The measurement is summarised in [`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#f41-compact-context-2026-11-25): the saving is the repeated part, that is 4 to 5.7 KB of rules and index for each specialist of a department already loaded.

## From the terminal

The same texts as `list_agents`, `agent` and `library` are also commands, for use outside an MCP client: in a script, or piped into another assistant's command line. They print to stdout and exit, without starting the server or sending anything:

```sh
aigentrica-mcp list [DEPARTMENT]
aigentrica-mcp agent AISA-12 [--task "Review the diff"]
aigentrica-mcp library AICA-02 owasp-top-10-2025
aigentrica-mcp agent aisa-12 --task "Review the diff" | claude -p
```

`agent` always prints the common rules and the library index in full, since each command is a session of its own; there is no report, which only the server handles. The exit code is 0 on success, 1 for an unknown agent, department or card, 2 for wrong arguments.

They do not save context compared with the server: the agent's text is the same, and it is what weighs. The server's fixed part is its instructions, about 2.5 KB, while in Claude Code the tools are deferred and the prompts stay out of the context.

## Diagnostics and backup

These commands help with the installation and the local data, without using models. Run them from the project folder:

```sh
aigentrica-mcp doctor [--no-update-check]
aigentrica-mcp panel [--off | --on]
aigentrica-mcp history [--off | --on]
aigentrica-mcp projects list | add [folder] [--name <name>] | remove <name or id> [--history] | lang <name or id> <it|en|common> | panel <name or id> <on|off|common> | agents <name or id> <squad|all|common> | subagents <name or id> <on|off|common> | github <name or id> --code <owner/repo> [--state <owner/repo>]
aigentrica-mcp migrate [folder] | --all
aigentrica-mcp update
aigentrica-mcp status
aigentrica-mcp backup [destination folder]
aigentrica-mcp backup --restore <folder> [--force]
```

### doctor

`doctor` checks the installation and, for each problem, prints the cause and the command that fixes it. It writes and fixes nothing. It looks at:

- **Node** (22 or later) and, if it is missing or no longer works, the [panel icon](../local-panel.md#opening-it);
- **the version**: whether a new one is out and how the [automatic update](installation.md#automatic-update) is doing, with the last error and the refused versions. `--no-update-check` skips the request;
- **the registration** in Claude Code and the [configuration](configuration.md);
- **the project**: language, squad and panel in use, and where each value comes from; whether the panel is running and on which port; what [earlier versions](installation.md#projects-of-earlier-versions) left behind; [reminder](projects.md#reminder), [check at the end of the answer](projects.md#check-at-the-end-of-the-answer) and [confirmations](projects.md#confirmations); the [format](plan-format.md#format-check) of `plan/` and `audit/`;
- **[tokensave](installation.md#tokensave)**: whether it is there, its version and whether it appears connected. If it is missing, that is not a problem;
- **the repository's `.mcp.json`**: it warns if it registers AIgentrica with options, or Stitch, because there they take precedence over your settings.

It exits with 1 if it finds a problem, so you can use it in automatic checks (CI): old Node, server not registered, unreadable configuration, `check` errors or contradictions. A warning does not change the exit code.

### The other commands

- **`status`** prints version, language, squad, panel and history (with where language, squad and panel come from: see [Settings of one project](configuration.md#settings-of-one-project)), the open phase with tasks done out of the total (the phase of the last `task_id` of the saved sessions, and the other phases in progress), the `check` result and the last saved session of the [session history](privacy-and-network.md#session-history). It writes nothing and makes no request.
- **`panel`** opens the panel in the browser, on the project of the folder you are in. In Claude Code, `!aigentrica-mcp panel` opens it without going through the model; `panel --icon` makes an icon that opens it with a double click, and `panel --no-icon` removes it: see [Opening the panel](../local-panel.md#opening-it). `panel --off` and `panel --on` choose whether to use it: see [Local panel](../local-panel.md).
- **`history`** shows whether the [session history](privacy-and-network.md#session-history) is on; `--off` and `--on` change it, `--clear` deletes it.
- **`projects`** manages the registry of the [single panel](../local-panel.md#several-projects):
  - `list` shows name, id and folder of each project (and marks a folder no longer there);
  - `add` registers the folder you are in or the one you give, with `--name` for the name shown;
  - `remove` takes a project out of the registry by name or id; with `--history` it also deletes its [session history](privacy-and-network.md#session-history) and its questions;
  - `github <project> --code <owner/repo>` makes the project read its state from GitHub: tasks from the issues of the repository, which must be private, and its last Actions run. With `--state <owner/repo>` too, the tasks are in a second private repository and only the Actions run comes from the code one (see [State on GitHub](plan-format.md#state-on-github)); `github <project> --remove` goes back to `plan/` only;
  - `lang` sets a project's language, `agents` its squad, `panel` whether it uses the panel and `subagents` whether the agents work as subagents; `common` goes back to the common value: see [Settings of one project](configuration.md#settings-of-one-project).
- **`migrate`** removes from a project what earlier versions left there, after a preview and your confirmation: see [Projects of earlier versions](installation.md#projects-of-earlier-versions).
- **`update`** checks and installs a new version at once, with the same checks as the [automatic update](installation.md#automatic-update), without the wait after publication. `update --help` only explains it, and an option it does not know is an error. When the package is a dependency of a project, the other commands run the project's version, not the one in use on the computer.
- **`token`** keeps the GitHub tokens the state is read with, one for each owner with `--owner <owner>` (see [One token for each owner](github.md#one-token-for-each-owner)):
  - `token set github --expires <YYYY-MM-DD>` asks for a fine-grained token (`github_pat_…`) with read-only permissions (Metadata, Issues, Pull requests and Actions), on the project's repository or on both if they are separate, checks them on the repositories in the registry and saves it in the system keychain (macOS, Linux) with the expiry you chose on GitHub;
  - `token status` shows whether it is there and when it expires, `token remove github` deletes it;
  - `token set github.write --expires <YYYY-MM-DD>` saves a second token, for the panel's [approved writes](github.md#approved-writes-on-github): no command reads it back, `token status` shows only whether it is there and its expiry, `token remove github.write` deletes it.

  Without the token, or without the network, the state is read from `plan/` with a notice. On Windows and on Linux without `secret-tool`, where no keychain can keep the token, the notice says how up to date `plan/` is (from your local git) and offers «Update plan/», a `git pull --ff-only` in that folder after your confirmation, or to remove the GitHub link on this computer.
- **`backup`** copies AIgentrica's data, `~/.aigentrica/` (configuration, the registry of projects, `eval` results, session history), into `aigentrica-backup-<date>-<time>/` in the folder you give, by default your home folder, readable only by your user (0700, files 0600); it lists what it copied.
  - Only AIgentrica's own files move, never links, and the destination may not be inside `~/.aigentrica/`.
  - `backup --restore <folder>` puts them back; it refuses if `~/.aigentrica/` already holds data, unless `--force`, which overwrites files with the same name and keeps the others; a configuration or a registry that is not valid is left out, and it says so.
  - The backup holds what you wrote in tasks and notes, and the registry holds the paths of your project folders: keep it as you keep the history.
  - The open sessions, the questions and the panel's address are not copied: they last only while a session is open.

## Library

A model's knowledge stops at its training date. Each department has a library of cards with recent knowledge (standards, laws, releases), each one checked against an allowed source of level 1 (standards bodies, authorities, legal texts) or 2 (official vendor documentation), with version, verification date and a date by which to recheck it. For example OWASP Top 10:2025, TypeScript 7, the AI Act dates after the AI Omnibus, WCAG 2.2. Cards exist in English and in Italian, like the agent files.

- Every agent's text contains, after the role file, the index of its role's cards, followed by «N other cards»; the model reads the ones the task needs with `library` and cites source and date, and `library` without cards lists them all. A card past its date is flagged for rechecking.
- A card stays in the department that owns it, but its roles may include agents of other departments: they receive it as «linked», with the owner in brackets (for example a privacy card on a law, linked to the design and business agents who apply it).
- Cards ship in the package (`agents/<department>/it/library/`, in English in `agents/<department>/en/library/`) and follow the same rules as role files: no links, HTML or commands. Source addresses live in `agents/<department>/sources.json` and never reach the model. The server stays offline: the library opens no connection.
- It is updated with package versions: a weekly detector, with no model, reads the feeds of the sources and opens one list of news per department, with the roles that follow each source; new cards go in only after the owner's review, at most two a week. The rules are in [LIBRARY.md](https://github.com/flgisimone/aigentrica/blob/main/LIBRARY.md).

## From code

The agents' catalog can also be read from code, without starting the server: `import { loadCatalog } from "@aigentrica/mcp/catalog"` returns departments and agents (with the `Department` and `Agent` types) from the package's `agents/`. The AIgentrica site uses it. Likewise `import { loadLessons, loadGlossary } from "@aigentrica/mcp/learn"` returns the lessons and glossary of the site's «Learn» course, in Italian or English, from the package's `learn/`.

---

The other reference pages are listed in the [README](../../../README.md#documentation).
