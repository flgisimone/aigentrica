# AIgentrica MCP

[![AIgentrica MCP on mcprush](https://mcprush.com/badge/aigentrica-mcp/compact.svg)](https://mcprush.com/to/aigentrica-mcp?ref=badge)

[Italiano](README.it.md)

The AIgentrica MCP server: the AI agents of the departments (AIBPD, AICA, AIPCA, AISA, AIWDA), usable in your project from Claude Code or any MCP client.

Each agent is a role with a declared method and limits, for example `AISA-02 · ALTAIR`, Senior Software Architect, or `AIPCA-03 · DUBHE`, Senior Privacy Legal Specialist. The server gives the model the department's common rules and the agent's role file, taken from [`agents/`](https://github.com/flgisimone/aigentrica/tree/main/agents), and the model works in your project with those instructions.

The agent files, the server's texts and the panel exist in English and in Italian. The server uses your system's language (Italian if it is Italian, otherwise English), or the one you choose with `--lang en` or `--lang it` or in the [configuration](#configuration); from 1.21.0 a project created with [`init`](#new-project) has its own `--lang` in `.mcp.json`, which comes first. Whatever the language of the texts, the agent answers in the language you write in.

## What it does and does not do

- The server runs only locally: the client starts it on your computer and the two talk over stdio. The server has no remote part.
- The only content it reads is the `agents/` files included in the package, once, at startup. The text that reaches the model is the text of those files: you can read it before using it.
- The server writes your [configuration](#configuration) in `~/.aigentrica/config.json`, only after you answer the form, and from 1.16.0, with the panel on, the [session history](#session-history) in `~/.aigentrica/history/`, which never leaves your computer; other files are written only by the [`init`](#new-project) command, when you run it. It logs nothing and has no telemetry. It connects to the internet in two cases:
  - to AIgentrica, when you confirm an [agent rating](#ratings), and it sends only the score, the comment and the version, or when you confirm sending your [token totals](#token-totals), and it sends only token counts per day, agent, model and effort, or when you confirm proposing [a project of yours](#show-your-project), and it sends only the form's fields; `--no-ratings` turns all three off;
  - to the npm registry, at startup, to find out whether there is a [new version](#updating-and-uninstalling): a request with no data, npm only sees your IP address and program, as when npx downloads the package; `--no-update-check` turns it off.

  With `--no-ratings --no-update-check` it never connects. By default it also opens a page on your computer only: see [Local panel](#local-panel); `--no-panel` turns it off.
- It runs nothing in your project. It only gives instructions to the model: what the model does in the project depends on the client and on the permissions you grant it.
- **Where the data goes.** The agent's text, the task and the files the model reads in your project go to the model provider through your client, under that provider's terms. AIgentrica does not receive them. Leave personal data, secrets and customer data out of the task unless they are needed.
- The agents are AI: their conclusions are proposals to check. The privacy and security agents do not replace a DPO, a lawyer or a security officer, and their findings are not a compliance certification.

### What the server does and what the model does

The server calls no models, uses no API keys and pays for no inference. It composes the agents' texts from the catalog, keeps the session state (agents in use, reports, panel questions) and runs the checks that need no model. The reasoning, that is reading the project, deciding and writing, stays with your client and the model you use, on your subscription or your key. An optional integration comes in only if it costs nothing and does not become a mandatory dependency.

In the terms of «agent = model + harness», AIgentrica is not a harness: the loop of reasoning, action and observation, the tools, the sandbox, the permissions and the context compaction belong to the client (Claude Code). AIgentrica is the method and governance layer on top of that harness: the roles, the order in which they work, the plan with its phases, the checks without models and the confirmations the user gives. Where the client allows it, the confirmations are not only text: `init` writes [confirmation rules](#confirmations) that Claude Code enforces.

How much text the server returns, per agent and per component (common rules, role, library…): `npm run -s agent-text -- --sizes` in a clone of the repository. Bytes are measured, tokens estimated (bytes / 4).

### What stays on your computer

For each tool, command and page: whether it stays on your computer or what leaves it, to whom and when. The text the model reads and writes still goes to the model provider through your client (see above).

| Tool, command or page | What leaves your computer, and when |
|---|---|
| `list_agents`, `agent`, `library` and the agent prompts | nothing: they read the package's `agents/` |
| `check`, tool and command | nothing: they read `plan/` and `audit/` of the project folder |
| `eval`, tool and command | nothing: they copy a test case of the package into a temporary folder and write the result in `~/.aigentrica/eval/` |
| `report`, `ask_user`, `open_panel` and the [panel](#local-panel) | nothing: server memory and a page on `127.0.0.1`, which reads `plan/`, `audit/`, `git status` and Claude Code's token counts; from 1.16.0 calls, reports, questions and answers also go to the [session history](#session-history) in `~/.aigentrica/history/` |
| `design` (with the panel) | nothing: it writes `design/<project>/` of the project folder (brief, screens' HTML, `design.json`) and asks your approvals in the panel. Stitch is an MCP server of your client: AIgentrica never calls it. In the panel the preview of a screen loads Tailwind's CDN and Google Fonts, which the screens of Stitch use (see [Design Studio](#design-studio)) |
| `history` | nothing: it shows or deletes the [session history](#session-history) |
| `doctor`, `status` | nothing: they read the installation, `~/.aigentrica/`, `plan/` and `audit/`; `doctor` also makes the version check below, unless `--no-update-check` |
| `backup` | nothing: it copies `~/.aigentrica/` into a folder on your computer, or back with `--restore` |
| `/mcp__aigentrica__configure` | nothing: it writes only `~/.aigentrica/config.json` |
| `rate_agent`, `/mcp__aigentrica__rate`, «Rate» in the panel | score, comment and version, to AIgentrica, after the preview and your yes |
| `share_usage`, «Share the totals» in the panel | token totals per day, agent, model and effort, to AIgentrica, after the preview and the confirmation code |
| `share_usage` with `what: "measurements"`, «Send the measurements» in the panel | the `eval` results: case, agent, model, effort and client from closed lists, defects found and counts, to AIgentrica, after the preview and the confirmation code |
| `submit_project`, `/mcp__aigentrica__project` | the form's fields, to AIgentrica, after your confirmation |
| version check | at startup a request with no data to the npm registry; `--no-update-check` turns it off |
| `init`, `reminder` and the [reminder](#reminder) hook they write | nothing: it writes the project files; the hook prints a line locally |
| `add`, `install` | `install` downloads the package from npm (`npm install -g`), like `npx`; then they register the server with `claude mcp add` |

`--no-ratings` removes the rows that send to AIgentrica: with `--no-ratings --no-update-check` nothing leaves.

## Installation

You need Node 22 or later, with npm. The commands are the same on Mac, Windows (PowerShell or cmd) and Linux.

**On the whole computer (recommended)**, for Claude Code:

```sh
npx -y @aigentrica/mcp@2.0.0 install
```

It installs the package with `npm install -g` and registers it in Claude Code with `user` scope: every project you open already has AIgentrica. The server starts with `node` from npm's global folder: it starts fast and also works offline. Restart Claude Code and check with `claude mcp list`.

**Without installing anything**, for Claude Code:

```sh
npx -y @aigentrica/mcp@2.0.0 add
```

It registers the server started with npx (on Windows `cmd /c npx`), which downloads the package to its cache on first start. The scope is `user`, all your projects; with `--project` it writes `.mcp.json` in the current folder, to share with your team (it works on the system it was created on), with `--local` it applies to the current project and to you only. For your team, from the project folder:

```sh
npx -y @aigentrica/mcp@2.0.0 add --project
```

The server options (`--lang`, `--agents`, `--no-panel`, `--no-ratings`, `--no-update-check`) go at the end of `install` and `add`, which pass them to the server. Run again, they replace AIgentrica's registration in the same scope. If Node 22, npm or the `claude` command are missing, they say so and print the commands to run by hand.

The version stays the one you set until you change it: role updates do not arrive unless you choose them. See [Updating and uninstalling](#updating-and-uninstalling).

**By hand in Claude Code**, without `install` or `add`:

```sh
claude mcp add --scope user aigentrica -- npx -y @aigentrica/mcp@2.0.0
```

On Windows: `claude mcp add --scope user aigentrica -- cmd /c npx -y @aigentrica/mcp@2.0.0`.

**Other MCP clients**: add the server to the client configuration, usually a JSON file like this:

```json
{
  "mcpServers": {
    "aigentrica": {
      "command": "npx",
      "args": ["-y", "@aigentrica/mcp@2.0.0"]
    }
  }
}
```

On Windows:

```json
{
  "mcpServers": {
    "aigentrica": {
      "command": "cmd",
      "args": ["/c", "npx", "-y", "@aigentrica/mcp@2.0.0"]
    }
  }
}
```

**Least privilege (recommended).** Install the package in its own folder and start it with Node's permission model: the server can only read that folder, and Node blocks file writes, network connections and child processes. The server needs none of them, so it works the same; the permissions limit the damage of any future defect. With these permissions, sending a [rating](#ratings) fails with a clear message and the version check does not run: to rate agents add `--allow-net`, otherwise add `--no-ratings --no-update-check` at the end of the command. The [panel](#local-panel) does not start with these permissions. The `check` tool cannot read `plan/` and `audit/` and says so, instead of answering «no format problems»: to use it add another `--allow-fs-read` with the project folder.

```sh
npm install -g --ignore-scripts @aigentrica/mcp@2.0.0
npm root -g
```

With the folder printed by `npm root -g` in place of `/global/folder`:

```sh
claude mcp add --scope user aigentrica -- node --permission --allow-fs-read=/global/folder/@aigentrica/mcp /global/folder/@aigentrica/mcp/dist/mcp/src/server.js
```

On Windows the folder is usually `C:\Users\<name>\AppData\Roaming\npm\node_modules`; if it contains spaces, quote the path and the whole option:

```sh
claude mcp add --scope user aigentrica -- node --permission "--allow-fs-read=C:\Users\<name>\AppData\Roaming\npm\node_modules\@aigentrica\mcp" "C:\Users\<name>\AppData\Roaming\npm\node_modules\@aigentrica\mcp\dist\mcp\src\server.js"
```

**Provenance.** The package is published by the repository CI with provenance: npm shows which commit it was built from, and `npm audit signatures` in your project verifies its signature.

**From a clone**, to work on AIgentrica: `npm ci` at the repository root, then instead of the npx command `node --permission --allow-fs-read=/path/to/aigentrica /path/to/aigentrica/packages/mcp/src/server.ts` (Node 26, as in `.nvmrc`).

## Usage

**Prompts.** Each agent is a prompt named after its lowercase id and its department (`aisa-02-software`, `aica-01-cybersecurity`, `aibpd-01-business`, `aipca-02-privacy`, `aiwda-08-design`) with one optional argument, `task`. In Claude Code prompts become commands, and the menu shows the department:

```
/mcp__aigentrica__aisa-02-software "Review the boundaries between the modules in src/"
```

Up to 0.5.0 the name was the id alone (`aisa-02`).

Put the task in quotes: Claude Code splits arguments on spaces.

**Squad.** With `--agents` the server loads only the agents you list: agent ids and department codes, comma-separated, case-insensitive. For example the whole software department plus the accessibility agent:

```sh
npx -y @aigentrica/mcp@2.0.0 install --agents aisa,aiwda-08
```

The command menu shows only the squad's prompts, and `list_agents` and `agent` see only those agents too. Without `--agents` all the agents are available. An unknown id or code stops the server with a message naming it, in the client's logs. In Claude Code prompts do not enter the model's context (we checked with `/context`): a squad makes the menu shorter, it does not save tokens.

**Tools**, for clients that do not show prompts, or when you want the model to pick the agent:

| Tool | Input | Returns |
|---|---|---|
| `list_agents` | optional `department` (`AIBPD`, `AICA`, `AIPCA`, `AISA`, `AIWDA`) | id, code name, role and department of each agent, with the recommended model where it was measured |
| `agent` | `id` (e.g. `AISA-02`), optional `task`, `full_rules` and, from 1.18.0, `task_id` (the backlog task, e.g. `F3-02`, which links the call to the task in the panel) | the agent's instructions, with the department's common rules and library index (see [Common rules](#common-rules-once-per-department)) |
| `library` | the agent's `id`, `cards` (card ids, at most 10) | the cards of the agent's department [library](#library), with source, version and dates |
| `check` | none | the format errors and contradictions of `plan/` and `audit/` in the project folder, with file and line (see [Format check](#format-check)) |
| `eval` | `action` (`start`, `submit`, `judge`), `case`, `agent` (the director for the department task; none for `orchestration-newsletter`, which takes `session` and `panel` in `judge`); `report` for `submit` and `judge`; `verdicts` and optional `client`, `model`, `effort`, `tokens` for `judge` | the copy and the agent's text, the evaluator's task, the counts and the F24 threshold (see [Measuring an agent](#measuring-an-agent)) |
| `rate_agent` | `id`, `rating` from 1 to 5, optional `comment` and `publish`; then `code` | a preview of the rating and a code; with the code, the sending (see [Ratings](#ratings)) |
| `share_usage` | optional `what` (`totals`, the default, or `measurements`); then `code` | a preview of the project's token totals, or of the `eval` measurements, and a code; with the code, the sending (see [Token totals](#token-totals) and [Sending the measurements](#sending-the-measurements)) |
| `submit_project` | `name`, `url`, `description`, `departments`, optional `agents` and `author`, `consent`, `license`; then `code` | a preview of a project proposal and a code; with the code, the sending (see [Show your project](#show-your-project)) |

For example: "Use list_agents, pick the right AIgentrica agent and check the accessibility of the login form".

**Orchestration.** Number 01 in each department is the director, and `list_agents` marks it: for a task of the department the model loads it first, then loads with `agent` the specialists the director chooses, one at a time, each from the previous one's handover (outcome, findings with the reference to the evidence, open questions) instead of their whole answer; at the end the director consolidates the results and presents them to you. Across departments the order is business → design → privacy → your confirmation → software → design and privacy reviews → Code Reviewer → your confirmation. The server's instructions ask the model to use `agent` and not local subagents, unless you ask for them; the [panel](#local-panel) shows the chain of agents.

#### Common rules once per department

A department's common rules are more than half of the text of each of its agents and are the same for all of them. From 0.14.0 the server remembers, for the length of the session, the departments whose rules and library index it has already sent: the first agent of the department receives them in full, the next ones a two-line reference that says which rules apply and how to get them back, plus the cards marked for their role. The role file and the task always come in full.

- With `full_rules` true, `agent` returns everything in full: after `/compact` or `/clear` (in Claude Code `/clear` starts a new conversation but the server stays the same), or when the model no longer has the rules in its context. The server's instructions and the reference itself say so.
- The subagents of `init --subagents` have their own context: their first step calls `agent` with `full_rules` true. In projects created with an earlier version the reference tells the subagent to call `agent` again with `full_rules` if it lacks the rules; to get the new first step, delete `.claude/agents/` and run `init --existing --subagents`, which writes only the missing files.
- The agents' prompts (`/mcp__aigentrica__aisa-04-software`…) stay in full: they are invoked by hand, one at a time.

The measurement is summarised in [`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#f41-compact-context-2026-11-25): the saving is the repeated part, that is 4 to 5.7 KB of rules and index for each specialist of a department already loaded.

**Commands.** Besides the agents' prompts there are `/mcp__aigentrica__rate`, which opens the [rating](#ratings) form for the last agent used (or the one you name, e.g. `/mcp__aigentrica__rate AISA-02`), `/mcp__aigentrica__project`, which proposes a project of yours for the site without a GitHub account (see [Show your project](#show-your-project)), and `/mcp__aigentrica__configure`, which opens the [configuration](#configuration) form.

**Renamed in 0.9.0.** Tools, prompts and arguments now have English names, without aliases: update any instructions or scripts that use the old ones.

| Up to 0.8.1 | From 0.9.0 |
|---|---|
| tool `elenca_agenti`, argument `reparto` | `list_agents`, `department` |
| tool `agente`, argument `compito` | `agent`, `task` |
| argument `compito` of the agents' prompts | `task` |
| command `valuta`, argument `agente` | `rate`, `agent` |
| command `progetto`, argument `rimuovi` | `project`, `remove` |
| command `configura` | `configure` |

The agents' prompt names (`aisa-02-software`) do not change.

While working, the agent says who it is, for example "AISA-02 · ALTAIR — Senior Software Architect, AISA department (AI Software)": at the start, when it hands over to another agent and in the final summary.

## From the terminal

The same texts as `list_agents`, `agent` and `library` are also commands, for use outside an MCP client: in a script, or piped into another assistant's command line. They print to stdout and exit, without starting the server or sending anything:

```sh
npx -y @aigentrica/mcp@2.0.0 list [DEPARTMENT]
npx -y @aigentrica/mcp@2.0.0 agent AISA-12 [--task "Review the diff"]
npx -y @aigentrica/mcp@2.0.0 library AICA-02 owasp-top-10-2025
npx -y @aigentrica/mcp@2.0.0 agent aisa-12 --task "Review the diff" | claude -p
```

`agent` always prints the common rules and the library index in full, since each command is a session of its own; there is no rating or report, which only the server handles. The exit code is 0 on success, 1 for an unknown agent, department or card, 2 for wrong arguments.

They do not save context compared with the server: the agent's text is the same, and it is what weighs. The server's fixed part is its instructions, about 2.5 KB, while in Claude Code the tools are deferred and the prompts stay out of the context.

### Diagnostics and backup

From 1.20.0 three commands help with the installation and the local data, without models; run them from the project folder (or give it as the first argument):

```sh
npx -y @aigentrica/mcp@2.0.0 doctor [--no-update-check]
npx -y @aigentrica/mcp@2.0.0 status
npx -y @aigentrica/mcp@2.0.0 backup [destination folder]
npx -y @aigentrica/mcp@2.0.0 backup --restore <folder> [--force]
```

- **`doctor`** checks Node (22 or later), whether a newer version is out (the same request as the [version check](#updating-and-uninstalling), off with `--no-update-check` or in the [configuration](#configuration)), the registration in Claude Code, the [configuration](#configuration) and, in a project folder, `aigentrica.json`, the project's language (from 1.21.0: `--lang` in `.mcp.json`, else the saved one; a warning when it follows the system), the version pinned in `.mcp.json`, the [reminder](#reminder), [check at the end of the answer](#check-at-the-end-of-the-answer) and [confirmation](#confirmations) entries in `.claude/settings.json` and the [format check](#format-check) of `plan/` and `audit/`. For each item it prints the cause and the command or change that fixes it; it writes and fixes nothing. A problem (old Node, server not registered, unreadable configuration or settings, `check` errors or contradictions) gives exit code 1, for CI; a warning (an entry `init` writes but you may have left out, an older pinned version, a newer release) does not.
- **`status`** prints version, language, panel and history, the open phase with tasks done out of the total (from 1.21.0 the phase of the last `task_id` of the saved sessions, and the other phases in progress), the `check` result and the last saved session of the [session history](#session-history). It writes nothing and makes no request.
- **`backup`** copies AIgentrica's data, `~/.aigentrica/` (configuration, `eval` results, session history), into `aigentrica-backup-<date>-<time>/` in the folder you give, by default your home folder, readable only by your user (0700, files 0600); it lists what it copied. Only AIgentrica's own files move, never links, and the destination may not be inside `~/.aigentrica/`. `backup --restore <folder>` puts them back; it refuses if `~/.aigentrica/` already holds data, unless `--force`, which overwrites files with the same name and keeps the others. The backup holds what you wrote in tasks and notes: keep it as you keep the history.

## Configuration

Language, squad, panel, ratings, the new-version notice and, from 1.16.0, the [session history](#session-history) can be chosen with a form, without running `add` or `install` again.

- **When.** If the client shows forms (MCP elicitation, like Claude Code), the form appears at the first call to AIgentrica in a session, until a configuration is saved. After that, reopen it with `/mcp__aigentrica__configure`. If you close the first form without choosing, the defaults are saved and it does not come back.
- **Where.** Your choices are saved on your computer in `~/.aigentrica/config.json` (on Windows `C:\Users\<name>\.aigentrica\config.json`), readable only by your user, and apply from the next session in every project. It holds only the six choices, for example `{"version": 1, "lang": "en", "agents": "aisa,aiwda-08", "panel": false, "ratings": true, "updateCheck": true, "history": true}` (`lang` empty: the system language, kept only from configurations saved before 1.21.0; the form offers Italian or English); no paths, projects or dates. Nothing reaches AIgentrica.
- **Precedence.** Options written in the server command (`--lang`, `--agents`, `--panel`, `--no-panel`, `--no-ratings`, `--no-update-check`, `--no-history`) win over the file, one by one, and are not shown in the form.
- **Ratings on** only means the server may ask you for a score: every sending still needs your confirmation.
- **Without forms** (including the Claude Code VS Code extension, which declares forms but closes them without showing them: the server notices and saves nothing) `/mcp__aigentrica__configure` shows the configuration to the model, which can write the file for you with your permission; or write it by hand, or use the options.
- An invalid file (wrong format, keys or squad) is ignored, with a line in the client's logs, and the form rewrites it. To go back to the defaults, delete the file.
- With Node's [least privilege](#installation) permissions the server neither reads nor writes the file: use the command options.

## Recommended models

The server does not choose the model: your client does. For some agents, though, we recommend a model smaller than Opus, because on the same test cases it finds the same defects with no more false positives and costs less (of your subscription limits, or in dollars with the API).

| Agent | Recommended model | Cost on the task compared with Opus |
|---|---|---|
| AISA-08 · DENEB, QA | Haiku | −96% |
| AISA-09 · REGULUS, Application Security | Sonnet | −52% |
| AICA-04 · ALNILAM, Cloud Security | Sonnet | −52% |
| AIPCA-02 · ALIOTH, GDPR | Sonnet | −52% |
| AIBPD-05 · ALGIEBA, Business Analyst | Sonnet | −52% |
| AIBPD-02 · PROCYON, Market Research | Sonnet | −55% |
| AIBPD-03 · ALPHARD, Product Innovation | Sonnet | −64% |
| AIBPD-04 · HAMAL, Product Manager | Sonnet | −56% |
| AIBPD-06 · DIPHDA, Business & Financial Analyst | Sonnet | −30% |
| AIBPD-07 · MENKENT, Growth & Monetization | Sonnet | −61% |
| AIBPD-08 · MIRACH, Product Marketing | Sonnet | −53% |
| AIBPD-09 · ALPHERATZ, Sales & Revenue | Sonnet | −51% |
| AIBPD-10 · RASALHAGUE, Business Development | Sonnet | −31% |
| AIBPD-11 · KOCHAB, Customer Success & Retention | Sonnet | −56% |
| AIBPD-12 · DENEBOLA, Product Portfolio & Roadmap | Sonnet | −27% |
| AICA-09 · WEZEN, Vulnerability Management | Haiku | −95% |
| AICA-03 · BETELGEUSE, Application Security | Sonnet | −62% |
| AICA-05 · ALNITAK, Network Security | Sonnet | −54% |
| AICA-07 · SAIPH, SOC & Threat Detection | Sonnet | −52% |
| AIPCA-05 · MIZAR, Privacy Security | Sonnet | −58% |
| AIPCA-06 · MERAK, Data Governance & Retention | Sonnet | −49% |
| AIPCA-07 · ALCOR, Third-Party & Vendor Compliance | Sonnet | −61% |
| AIPCA-08 · PHECDA, Data Subject Rights | Sonnet | −54% |
| AISA-05 · SPICA, Frontend | Sonnet | −66% |
| AISA-07 · FOMALHAUT, Database | Sonnet | −56% |
| AISA-10 · CASTOR, DevOps | Sonnet | −62% |
| AISA-11 · BELLATRIX, Performance | Sonnet | −54% |
| AIWDA-04 · ACRUX, Information Architect | Sonnet | −52% |
| AIWDA-05 · MIMOSA, UI Designer | Sonnet | −31% |
| AIWDA-06 · ADHARA, Design System | Sonnet | −51% |
| AIWDA-07 · SHAULA, Dashboard & Data Visualization | Sonnet | −61% |
| AIWDA-08 · GACRUX, Accessibility | Sonnet | −59% |
| AIWDA-10 · AVIOR, UX Writer | Sonnet | −63% |
| AICA-06 · MINTAKA, Identity & Access Management | Sonnet | −56% |
| AICA-08 · ELNATH, Incident Response & Forensics | Sonnet | −64% |
| AICA-12 · NUNKI, Security Awareness | Haiku | −97% |
| AIPCA-03 · DUBHE, Privacy Legal | Sonnet | −62% |
| AISA-03 · ALDEBARAN, Functional Analyst | Sonnet | −52% |
| AISA-06 · POLLUX, Full Stack | Sonnet | −53% |

The other 17 agents work with your session's model: by choice, because a mistake there costs a lot, the five department directors, the judgment roles (Architect, Security Architect, Code Reviewer, DPIA, Pentest) and the two auditors (AICA-10, AIPCA-10); by measurement, because on Sonnet they had one more false finding, AIWDA-02, 03, 09, AIPCA-09 and AISA-04. The cost is the average over each agent's test cases (API prices of 2026-11-03); the measurements are summarised in [`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#results).

- **Where you see it.** In `list_agents` and at the top of the agent's text ("Recommended model: Sonnet…"). You choose the session model; the subagents of `init --subagents` already have it.
- **Subagents.** The subagents copied by [`init --subagents`](#new-project) into `.claude/agents/` already have `model:` set to the recommended model (the others `inherit`). To change it, edit that line (`opus`, `sonnet`, `haiku` or `inherit`).
- **Session.** In Claude Code you change the session's model with `/model`.
- **Review.** The departments' rules ask an agent on a smaller model to propose a review on Opus when it finds a P0 or P1 finding or is unsure.

## Measuring an agent

The recommended models come from our measurements. With `eval` you can repeat them in your environment (client, model, effort) on five test cases in the package, one per department: `aibpd-turnio`, `aica-order-portal`, `aipca-language-school`, `aisa-warehouse-manager` and `aiwda-turnio-dashboard`. The method is the one of our measurements ([`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#measuring-with-eval)), in three steps. Ask the model, for example: "Measure AISA-04 with AIgentrica's eval tool, on Sonnet".

1. `start` makes a fresh copy of the case's project in a temporary folder, whose name says nothing about the model, and returns the agent's text with the task of the case, for a new subagent with the model and effort to measure.
2. `submit` reads the subagent's report (findings in JSON with `file` and `where`), matches the findings to the expected defects by file and anchor, without a model, and returns the task of a blind evaluator: the anonymous report, the case card and the candidates.
3. `judge` reads the evaluator's verdicts and counts found, missed, false findings and valid extras, with our threshold: at least Opus's defects minus one and no more false findings than Opus, on the counts in `examples/cases/references.json`. The result is saved in `~/.aigentrica/eval/`, one JSON per run, and the [panel](#local-panel) shows it under «Ratings».

The evaluator runs on your client's model: the server calls no model and sends nothing. Client, model, effort and tokens are the ones you declare. The same report with the same verdicts always gives the same counts. From the terminal the steps take files:

```sh
npx -y @aigentrica/mcp@2.0.0 eval start aisa-warehouse-manager AISA-04
npx -y @aigentrica/mcp@2.0.0 eval submit aisa-warehouse-manager AISA-04 report.md
npx -y @aigentrica/mcp@2.0.0 eval judge aisa-warehouse-manager AISA-04 report.md verdicts.json --model sonnet
```

The exit code is 1 if the report or the verdicts cannot be used, 2 for wrong arguments.

Two more measurements since 1.5.0:

- **A department's team.** With the director as `agent` (`AISA-01` on `aisa-warehouse-manager`, `AIBPD-01` on `aibpd-turnio`) the subagent gets a single department task and works as the director: it chooses the specialists and loads them with `agent`. The report lists the agents loaded and, on every finding, the agent that found it; the evaluator judges it against all the tables of the card, and the result adds the team and, for each agent, the defects it found and its false findings. These results are not sent with `share_usage`.
- **Orchestration.** `eval start orchestration-newsletter` gives the request to try in a new project; `judge` with `session` (the Claude Code session file, a `.jsonl` in `~/.claude/projects/`) counts criteria C1–C6 from the tool calls alone, without reading the texts, and takes C7, the panel, as you declare it (`panel`). It holds if all seven pass. From the terminal: `eval judge orchestration-newsletter session.jsonl --panel`.

The cases are public and may end up in a model's training data: a result is an indication, not a certification.

### Sending the measurements

You can send your results to AIgentrica: the site compares them across models, efforts and clients on the [measurements page](https://aigentrica.it/en/measurements) and in each measured agent's page, next to ours.

- **How.** Ask the agent ("send my eval measurements to AIgentrica"): `share_usage` with `what: "measurements"` shows the preview, result by result, and a code valid for 10 minutes; the model sends only with the code, exactly those results. In the [panel](#local-panel) the «Send the measurements» button under «Agent measurements», in the Ratings view, does the same: confirming in its window counts as your yes.
- **What is sent.** The results of the last 12 months, at most 100, the most recent: day, case, agent, model family, effort and client, package version, number of expected defects, ids of the defects found, counts of false findings, valid extras and acceptable ones. Model, effort and client are mapped on your computer to closed lists (model `opus`, `sonnet`, `haiku`, `fable`, `gpt`, `gemini`; client `claude-code`, `claude-desktop`, `cursor`, `codex`, `copilot`); anything else becomes `altro` (other) and the text you declared is not sent. Each result has a key, the SHA-256 of its file name (without the folder): sending it again replaces it. No report text, tokens, time, paths or file names.
- **On the site** only medians appear, per agent and configuration, labelled as declared by users, from 10 submissions in 12 months and 3 results per configuration; the site recomputes whether a result holds the threshold. At most 5 submissions a day from the same network. `--no-ratings` removes this sending too.

How the measurements are handled: [legal notes](https://aigentrica.it/en/legal#measurements).

## Ratings

You can give an agent a score from 1 to 5 and a comment on what to improve: ratings are used to fix the role files.

- **The form.** If the client shows forms (MCP elicitation, like Claude Code), the server asks you itself, with a form: score, comment and whether to publish it. It asks when you load another agent, for the previous one, which has finished, and after 30 minutes of use. Once per agent per session: if you decline, it does not ask again for that agent. Submitting the form is the confirmation, and only what is in the form is sent.
- **Without forms.** With clients that do not show forms, the agent suggests a rating when it has finished the task, once per session; if it has been working for more than 30 minutes, the server reminds the model once. `rate_agent` first shows a preview of what will be sent and a code valid for 10 minutes; the model shows it to you and sends only with the code, exactly that content.
- You can also ask yourself, with the `/mcp__aigentrica__rate` command (the last agent used, or the one you name) or in words ("rate AISA-02"), or rate from the [panel](#local-panel), in the «Ratings» view or in the detail of the agent.
- **What is sent.** The agent id, the score, the comment, whether you allow the comment to be published on the site (off by default), the package version and a random rating code. No task, files, paths or project name, no account. Do not write names, personal data or parts of your project in the comment.
- **On the site.** Every agent with at least 5 ratings shows the average, the number of ratings and their distribution, and a ranking appears once at least 5 agents pass that threshold. A comment appears only if you allowed it to be published and after it is approved (criteria in the [legal notes](https://aigentrica.it/note-legali#valutazioni), in Italian), with the score and the month.
- **After sending** you get the rating code: with it you can ask for the rating to be deleted or for the comment not to be published. An agent can be rated once per session and once a day from the same network.
- **If sending fails** (offline, service down) the tool says so and the work goes on; the rating is not stored anywhere.
- **To drop the tool**, the form and the suggestions, add `--no-ratings` to the command: the server no longer connects to AIgentrica.

How ratings are handled: [legal notes](https://aigentrica.it/note-legali#valutazioni) (in Italian).

## Token totals

You can send AIgentrica your project's token totals: the site adds them to other users' totals on the [token usage page](https://aigentrica.it/consumo) (in Italian), next to the results measured in our trials.

- **How.** Ask the agent ("send the token totals to AIgentrica"): `share_usage` first shows the preview, row by row, and a code valid for 10 minutes; the model shows it to you and sends only with the code, exactly those rows. At the end of a session the agent may suggest it once, together with the rating. In the [panel](#local-panel) there is also the «Share the totals» button in the Usage view: confirming in its window counts as your yes.
- **What is sent.** The last 30 days, at most 300 rows: for each Claude Code session, day, agent, model and effort, the input, output, cache-read and cache-write tokens, plus the package version. The agent is the AIgentrica id (e.g. `AISA-02`), `sessione` for the main conversation or `altro` (other) for your own subagents, whose names are not sent; the model is `opus`, `sonnet`, `haiku` or `altro`. Each row has a key, a SHA-256 fingerprint computed on your computer: the site uses it to replace a row already sent instead of counting it twice. No text, files, paths, project name or session id.
- **On the site** only sums by month, model and agent appear, once there are at least 10 submissions, labelled as declared by users. At most 5 submissions a day from the same network.
- **If sending fails** the tool says so and the work goes on; nothing is stored. `--no-ratings` removes this tool too.

How the totals are handled: [legal notes](https://aigentrica.it/note-legali#consumo) (in Italian).

## Library

A model's knowledge stops at its training date. Each department has a library of cards with recent knowledge (standards, laws, releases), each one checked against an allowed source of level 1 (standards bodies, authorities, legal texts) or 2 (official vendor documentation), with version, verification date and a date by which to recheck it. For example OWASP Top 10:2025, TypeScript 7.0, the AI Act dates after the AI Omnibus, WCAG 2.2. Cards exist in English and in Italian, like the agent files.

- Every agent's text contains, after the role file, the index of its department's cards; the model reads the ones the task needs with `library` and cites source and date. A card past its date is flagged for rechecking.
- Cards ship in the package (`agents/<department>/biblioteca/`, in English in `agents/<department>/en/biblioteca/`) and follow the same rules as role files: no links, HTML or commands. Source addresses live in `agents/<department>/sources.json` and never reach the model. The server stays offline: the library opens no connection.
- It is updated with package versions: a weekly detector, with no model, reads the sources' feeds and lists what is new; new cards go in only after the owner's review.

## Local panel

The server also opens a page on your computer where you follow the project and make the choices the agent asks you for, instead of answering in the terminal. From 0.8.0 it is on by default: ask "open the AIgentrica panel". From 1.21.0 the page opens in the browser at AIgentrica's first call of the session, once, if nobody is watching it; before, at the first choice to make. To turn it off, choose so in the [configuration](#configuration) form or add `--no-panel`:

```sh
npx -y @aigentrica/mcp@2.0.0 install --no-panel
```

Then ask the agent to open the panel (`open_panel` tool): the page opens in your browser. From 1.8.0 it is built with React and has the look of the site. On the left a sidebar (on a phone a menu at the top) with the views in five groups, Session, Cowork (from 1.19.0), Project, Insights and System, that open and close (from 1.18.0, remembered in the browser) and collapse to icons; a badge only where something needs you (questions, agents to rate, P0–P1 findings); at the bottom the phase in progress, the folders the panel reads with the branch and changed files of each (plan and code, when they are in two folders), and the connection state with the time of the last update. A top bar on every view (from 1.13.0) has where you are, the connection state, **Search** (⌘K or Ctrl K: views, conversation channels, agents, phases, findings and the actions that work in the session), the language (Italian or English), the theme (dark or light), «Share the totals» and attention. Language and theme are preferences of the browser, kept in its storage and never sent to the server. A row of an agent, a call, a phase, a task or a finding opens the **inspector**, a side panel kept in the address that closes with Esc or Back. The **Needs you** button, on every view, opens a side panel with the pending choices, with options and reasons, whose answer, with an optional note, goes back to the agent; then the agents to rate and the notices (new version, `plan/` changed without agents, plan to create, format errors and contradictions, with the `file:line` places to copy). The views:

- **Operations**: the state of the session in six numbers (working out of the agents used, waiting for you, no report, open questions, open P0 and P1 findings, tokens of today and of the last 7 days), what needs you with its action, the agents of the session and the latest activity; the panel shows state and does not start or stop agents;
- **Activity**: every call, report and question of the session, the latest first, with a filter and, from 1.22.0, a search by text and agent kept in the address, and «Pause», which counts the new rows and lets them in when you resume; below, from 1.16.0, **Earlier sessions** of the project from the [session history](#session-history), each opening with its calls, reports, questions and answers, and a note saying whether the history is on, where and how to turn it off;
- **Agents**: the state of every agent comes only from the calls of the session (at work, coordinates, report sent, no report, waits for you, never called), in four sub-views: **Catalog** (every AIgentrica agent as a card, with search, filters by department and state and sort in the address; with `--agents` it marks who is outside the team), **Timeline** (one row per call, the latest first), **Graph** (from 1.14.0 in place of the lane map: an arrow between two consecutive calls, «Hide the finished» and the list of handoffs below; from 1.22.0 a timeline: one row per department and one node per turn of an agent, an agent called again comes back further right, so the arrows always go forward; a carousel that opens on the latest turns) and **Claude Code subagents** (type, description and state). A row opens the detail: the whole task, the report the agent sent with the `report` tool, the earlier calls and «Rate»;
- **Conversation** (from 1.19.0): the session as a conversation, oldest first: the task of every call, its report, the questions with your answers and note, and the panel's notices, each with its kind, agent, role, time and links to the agent, to the backlog task given with `task_id` and to its phase. Channels: «Session» and one per department used, with the new messages since you last looked (counted in the browser); an open question has «Answer». The earlier sessions of the [session history](#session-history) open in the same view. Read-only: nothing is written from here but the answer to a question, and the page says that agents are run by the client's model, so there is no «online». From 1.22.0 the messages scroll in their own area that opens on the latest, like a chat: a new message keeps you at the bottom only if you were there, otherwise «New messages» takes you down; a search by text and agent filters them, with the count, and «Show in conversation» brings a result back into its context. An agent's inspector has the same conversation, its own, in the «Conversation» tab;
- **Decisions** (from 1.19.0): the «Decisions» table of `plan/README.md` with the status as written (accepted, superseded with a link to the decision that replaced it, or none), the «Proposals to confirm» of the phase in progress and the answers given in the session, with search and a status filter; read only when the view opens or the plan changes, through a read-only route; nothing is approved from here;
- **Plan**: the phase in progress with goal, tasks done out of the total, its open findings (each opens in the inspector), backlog with the outcome of each task and acceptance criteria; the agents called in the session, by department; all phases with the current one marked;
- **Roadmap** (from 1.18.0): every phase of the plan with its status, the tasks done out of the total (cancelled ones left out), the issue and the phase in progress marked, in three sections (in progress, to do and on hold, completed), with a search by phase id and title from 1.22.0; no dates, the plan has none;
- **Backlog** (from 1.18.0): every task of every phase in one table, with phase, state, department and priority, a search and filters kept in the address; a task opens in the inspector with its state, the phase's criteria and findings, the findings it cites by id and the calls made for it with `task_id`, from every session of the [session history](#session-history) (with the history off, from this session), each with its report and the questions asked meanwhile;
- **Kanban** (from 1.18.0): the tasks by state, of the phase in progress, of one phase or of the whole project, in lanes by phase or department if you want; read-only, like the whole panel: the state changes in the plan file;
- **Findings**: open findings from phases and audits, one table per priority, with search and filters for department, priority and status kept in the address, each option with its count; the source opens its phase or gives the audit path to copy. From 1.15.0 a finding opens in the inspector with what its audit file says (description, evidence, rationale, recommendation, where, issue, challenges), read only when it opens through a read-only route that accepts only the files and ids the server lists itself;
- **Ratings**: a summary (saved measurements, the last one, agents rated in the session; no score out of 100 and no average, the panel keeps no scores), the agents to rate (with a report or no longer active), those already rated with the rating code to copy (see [Ratings](#ratings)), the history of the `eval` measurements by case and agent with the last against the one before, and the measurements with «Send the measurements»; a measurement opens in the inspector; with `--no-ratings` no ratings;
- **Usage**: the tokens spent in the project with Claude Code: total, input and output of the last 7 days against the 7 before, a chart of the 14 days, and the breakdown by day, agent (subagent), model and session with input, output and the share read from cache; every chart is also a table or a list. From 1.15.0 no money: Claude Code's files carry no reliable prices, so the panel shows only measured tokens. «Share the totals» opens the preview. With a client other than Claude Code usage is not available: the server does not estimate it;
- **System**: the preferences of the browser (language, theme dark, light or match system, collapsed sidebar, reduced motion) and the state of the panel, read only (address, version, server language, ratings on or off, session history on or off, folders).

Every sending opens a window with the exact rows that leave, «Confirm sending» and the outcome, with «Retry» if it fails. When the session ends a banner says from what time the data is and the forms are disabled. When a new agent starts working, a new question arrives or there is one more agent to rate, the page says so with a short notice, and the timeline marks the new calls. With «Turn on notifications» it also shows a system notification when the panel tab is not in view; it needs the browser's permission, and the browser shows it, without external services. The page and its fonts (Inter and JetBrains Mono, under the SIL Open Font License, included) come from the package: no external resources.

With the panel the model has four more tools:

| Tool | Input | What it does |
|---|---|---|
| `open_panel` | none | opens the page in the browser and returns its URL |
| `ask_user` | `question`, 2–4 `options` (`label`, `description`), optional `header` and `multiple` | shows the choice in the page and returns the answer |
| `report` | agent `id`, `summary` (at most 4000 characters) | saves in the panel the report of what the agent did; each agent's text asks to send it at the end of the task. From 0.15.0, if the handover lacks an outcome, findings or open questions, it saves it anyway and tells the model |
| `design` | `action` (`brief`, `notice`, `store`, `review`, `authorise`), `project` and the fields of the action | the [Design Studio](#design-studio): saves briefs and screens in `design/`, asks the notice, the reviews and the authorisation in the page |

If the page is not open, `ask_user` opens it. The client waits for the answer as long as the server sends progress notifications (up to 4 hours; 25 minutes with a client that does not request them), then the agent asks in the terminal. The client's own questions, such as tool permissions, stay in the client.

**What the panel does.** The server opens a random port on `127.0.0.1` only, reads `plan/`, `audit/` and the git status (`git status`) of the project folder and, with the page open, every 5 seconds the transcripts of the subagents started after the server, in the folder where Claude Code saves the project (`~/.claude/projects/<project>/<session>/subagents/agent-<id>.jsonl`, reading only the time of the first line), and their `.meta.json` files, taking only type, description and state. Claude Code does not document the content of the `.meta.json` files: if it changes, the subagent still appears, with «format not recognised». It keeps the last 100 agent calls in memory, with the task and the report, and looks at the modification time of the files in `plan/` for the [notice](#reminder) when they change without agents. The only files it writes are those of the [session history](#session-history), outside the project; it sends no data off your computer, except the ratings and token totals you send from the page. The page opens only with the random token in the URL, valid for that session; requests from other sites or with another `Host` are refused. The panel needs the local network and `git`: with the Node permission model recommended above it does not start, and the server works without it (with an explicit `--panel`, instead, it stops with a message).

#### Design Studio

From 1.30.0 AIBPD and AIWDA design the screens of a feature before AISA implements it, in `design/<project>/` of the project folder, next to `plan/`, versioned in git: `brief.md` (Product Brief and Design Brief), `screens/<screen>/<n>.html` (one file per revision, never overwritten) and `design.json` (closed schema: states, notice, approvals). The screens can come from [Google Stitch](https://stitch.google.com/), configured as an MCP server of your client next to AIgentrica, or be written by the model: Stitch is optional.

- Before the first screen from Stitch of a project the `design` tool shows a notice in the panel: prompts and screens go to Google, a sample may be read by human reviewers, training stays off unless you turn it on, the feedback sends the content. Only sample data, never real data. `design.json` records the text's version and the date, nothing about you.
- Approving a revision and authorising the implementation are two separate questions, asked in the panel by the server: what is recorded is your answer.
- Project › Prototypes in the panel shows projects, screens and revisions, read only, with the preview and the comparison of two revisions. The preview runs in a sandboxed frame that cannot read the panel; it loads styles from `cdn.tailwindcss.com` and fonts from Google Fonts, as the HTML of Stitch requires: your browser contacts them, without the screen's content and without referrer.

#### Session history

From 1.16.0 the calls to agents (with the whole task), the reports, the questions of `ask_user` and your answers (with the note) stay on your computer after the client closes, so the panel shows the earlier sessions of the project under Activity. It is on by default and the panel always says so.

- **Where.** In `~/.aigentrica/history/<project>/` (on Windows `C:\Users\<name>\.aigentrica\history\`), one JSON Lines file per session, folders readable only by your user (0700, files 0600). `<project>` is a hash of the project folder's path: the path is not written. Nothing is written in the project, so nothing ends up in git. With a [support folder](#support-folder) the project is the folder the server runs in, where `plan/` is.
- **What.** Only what the panel shows: time, agent (id, code name, role, department), task, report, question with its options, chosen options and note. No paths, environment variables, tokens or client data.
- **How long.** 90 days and 50 sessions per project, whichever comes first, plus a size limit; older files are deleted when the server starts, also for projects you no longer open.
- **Who reads it.** Only the panel, through read-only routes with the same protections as the rest of the page. No tool reads it: it never goes back to the model, and nothing sends it to AIgentrica or anyone else.
- **Turning it off.** `--no-history` in the server command or «Session history» in the [configuration](#configuration); with Node's [least privilege](#installation) permissions it stays off. Without the panel there is no history.
- **Deleting it.** From the project folder: `history` shows its state, `history --clear` lists what it would delete and `history --clear --yes` deletes it; `--all` acts on every project.

```sh
npx -y @aigentrica/mcp@2.0.0 history --clear
```

Whatever you write in a task or a note is kept as it is: if you paste a secret by mistake, `history --clear --yes` removes it.

**Format of `plan/` and `audit/`.** The panel reads the plan format created by `init`, in English or in Italian (shown here in English, with the Italian names in brackets), the same as the [`plan/`](https://github.com/flgisimone/aigentrica/tree/main/starter/en/plan) and [`audit/`](https://github.com/flgisimone/aigentrica/tree/main/starter/en/audit) of the `init` template; if something is missing, the page says what. If the plan is missing or has no phases yet, the page says so as information, with the ways to create it ([existing project](#existing-project)).

- `plan/README.md` with a `## Phases` (`## Fasi`) section and a `| Phase | File | Content | Status |` table, the file as a link (`[00-base.md](00-base.md)`). Status: `to do`, `in progress`, `on hold` or `completed` (`da fare`, `in corso`, `sospesa`, `completata`); `on hold` is for a phase that is open but waiting for someone else (since 1.21.0), and `suspended` is accepted too. The start of the status counts, so `completed (0.10.0)` is completed. The open phase is the one of the last `task_id` given to `agent` in the session, if it is not completed or on hold; else the first in progress, else the first not completed or on hold. More phases in progress are allowed: `check` gives a warning that names the one shown, not an error.
- Optional, in `plan/README.md`: a `## Decisions` (`## Decisioni`) table with a `Status` (`Stato`) column, where a replaced decision says `superseded by «Topic»` (`sostituita da «Tema»`) and keeps its row.
- In the phase file: `# Title`, a `**Goal**: …` (`**Obiettivo**`) line, `## Backlog` with the `| # | Task | Priority |` table, `## Acceptance criteria` (`## Criteri di accettazione`) and `## Done` (`## Fatto`) as lists; a task is done when its id appears in bold under «Done» (`- **F0-01** …`). `## Open findings` (`## Rilievi aperti`) is a list, with the priority (`P0`–`P3`) in the text; an item that says «resolved» or «closed» («risolto», «chiuso») stays in the plan but the panel does not show it. Optional, under the goal, an `**Issue**: #12` line or one with the full address of the GitHub issue (from 1.12.0): the panel shows it as a link, built from the `origin` remote of the code repository without calling GitHub; `check` reports a value in another form. `## Retrospective` (`## Retrospettiva`), from 1.10.0 in the template, says what to change in the way of working: «no change», a row in «Decisions» or a task of a future phase.
- Optional in the backlog, from 1.18.0, the `Status` (`Stato`) and `Department` (`Reparto`) columns, found by their header in any position: the state is one of `to do`, `in progress`, `blocked`, `in review`, `done`, `cancelled` (`da fare`, `in corso`, `bloccata`, `in revisione`, `fatta`, `annullata`), the department one or more acronyms or agent ids separated by commas (`AISA, AIWDA-03`). With the column the panel shows its state; without it, «done» or «to do» from «Done». A backlog without them reads as before. Example: `| # | Task | Status | Department | Priority |`.
- Optional in the backlog, from 1.24.0, the `Depends on` (`Dipende da`) column: task ids `FN-NN` separated by commas, also of other phases; `—` or an empty cell is none. A task in «Done» is the line that names it in bold (`**F3-02**`) or starts with `- F3-02:`; in a phase not completed with the `Status` column, a task done has evidence in its entry: a commit between backticks (`` `a1b2c3d` ``), a command between backticks with its outcome, or a file in `audit/<id>/evidence/`.
- `audit/<folder>/<file>.json` with `agent` (`agente`, e.g. `"AICA-02 · …"`, which gives the department) and a `findings` (`rilievi`, or `observations` in the design department's format) list of objects with `id`, `title`, `priority` and optional `status` (`titolo`, `priorita`, `stato`); a finding whose status says «resolved» or «closed» is not shown.

#### Format check

From 0.15.0 the server checks, without models, the shape of the `plan/` and `audit/` files: tables and sections of the format above, required fields, unique ids, phase files that exist, `P0`–`P3` priorities where the backlog has the «Priority» column and, for a closed finding, the evidence (`evidence`, `evidenza`). From 1.18.0 it checks the values of the optional `Status` and `Department` columns (a state of the list, an acronym or an agent id of the catalogue) and reports a seventh contradiction: a task whose `Status` says done when it is not in «Done», or the other way round, compared only when «Done» names tasks by id in bold. It also reports six contradictions, with both locations and without choosing which one holds: the same finding id in two files with a different title, priority or status; a closed finding without evidence; a closed finding with an open challenge, with the evidence of both; a `completed` phase with `P0` tasks that do not appear in «Done»; from 1.9.0, a `completed` phase whose checks are missing, empty or without a command between backticks with its outcome on the same line (`## Checks`, `## Verifiche`, or the older `## Outcome`, `## Esito`, `## Verifica`; e.g. `` - `npm run verify`: 120/120 ``); from 1.10.0, a `completed` phase whose «Retrospective» section is there but empty, or holds only the template comment (a phase without the section is not reported). Whether the command really ran is not knowable from the file. From 1.10.0 a decision `superseded by` a topic that is not in the «Decisions» table is a format error. A challenge (from 1.6.0) lives in the challenged finding: `challenges` (`contestazioni`), a list of `{ by, evidence, status, decided_by, reason }` with status `open`, `accepted` or `rejected` (`aperta`, `accolta`, `respinta`); a decided challenge without `decided_by`, or a challenge without evidence, is a format error. It checks the structure, not the content, and changes nothing. The same check works in three ways: the `check` tool, which the server instructions ask to use after writing in `plan/` or `audit/`; the panel, which shows errors and contradictions in the notices area, with the count, what to do and the `file:line` locations; the command, for CI, which prints `file:line: cause` and exits with 1 if it finds something. From 1.21.0 it also gives warnings, which are not errors and do not make it exit with 1: more phases in progress, with the one the panel shows:

```sh
npx -y @aigentrica/mcp@2.0.0 check [project folder]
```

From 1.11.0 `check --hook` is the Claude Code `Stop` hook that `init` writes: it blocks the end of an answer only on contradictions ([Check at the end of the answer](#check-at-the-end-of-the-answer)).

From 1.24.0 it checks the dependencies and the evidence of the tasks. Format errors: a `Depends on` id that is not a task of the plan, a task that depends on itself, a cycle. Contradictions: a task in progress, in review or done whose dependencies are not done; in a phase not completed with the `Status` column, a task done without evidence in its «Done» entry, and `Status` always compared with «Done» there. A cancelled dependency of a task not begun is a warning. A completed phase keeps the outcome it had. A task to do in a backlog with the column is *ready* when its dependencies are done, *waiting* otherwise: the output of `check` lists both and the panel shows them, from the same reading, in Plan, Backlog, Kanban and the inspector. The evidence is *declared*: `check` reads its form, not whether the command ran.

#### What blocks and what advises

Each control says who enforces it and whether it is a technical block (from 1.24.0, also in the panel's System view):

| Control | Who enforces it | Kind |
|---|---|---|
| `check` in CI, when the `main` ruleset requires it | GitHub, through exit code 1 | technical block: it blocks the merge |
| Confirmation of push, merge, releases and deploys (`permissions.ask` written by `init`) | Claude Code; the user can change `.claude/settings.json` | revocable block: the client asks |
| Stop hook `check --hook` | Claude Code; it stops once, and does not block if it fails | strong advice: a reminder at the end of the answer |
| `check` by hand, the panel, the dependency and evidence rules outside CI | nobody: they report | advice |
| A question with `ask_user` | nobody: the model writes the text, which does not bind the operation | advice: not an approval |

## New project

`init` creates a project with AIgentrica's way of working, ready for Claude Code:

```sh
npx -y @aigentrica/mcp@2.0.0 init my-project --name "My project" --lang en
```

Without a folder it uses the current one; without `--name` the name is the folder's. It writes in the project's language: from 1.21.0 `init` asks for it (Italian or English) in a terminal; without one, as when Claude Code runs it, `--lang en` or `--lang it` is required, and the system's language is never used implicitly. The language goes in `.mcp.json` (`--lang` among the server's arguments, so the server, the agents and the panel stay in it) and in a line of `AGENTS.md` that asks the model to answer in it. It writes:

- `AGENTS.md` and `CLAUDE.md` (rules for agents: tokensave, the Ponytail ladder, efficiency, checks, agencies) and `CONVENTIONS.md` (code, tests, phases, closing and release), with the stack-specific parts marked «to fill in»;
- `plan/` with `README.md` (decisions, glossary, phases) and `00-base.md`, the F0 phase to start from; `audit/` and `docs/`;
- `agents/`: the 56 roles of this version, in both languages (English in each agency's `en/` folder), which the model loads from the server with `agent`;
- only with `--subagents`, `.claude/agents/`: one Claude Code subagent per role in the chosen language, with the project name, which as its first step loads its agent from the server (so it appears in the panel). Since 0.10.0 they are not copied without the flag: the agents are consulted from the server one at a time, and subagents start only if you ask for them or for a parallel audit;
- `.github/workflows/ci.yml` (`npm run verify` and `verify:e2e`, skipped until F0 creates them), `.gitignore`, `.nvmrc`, `.env.example`;
- `.mcp.json` with this server at an exact version and the project's `--lang` (the panel is on by default and reads the plan right away) (on Windows with `cmd /c npx`);
- `.claude/settings.json` with the [reminder](#reminder) on every request, unless `--no-reminder`, the [confirmation rules](#confirmations) for pushes, merges, releases and deploys, unless `--no-confirm`, and the [check at the end of the answer](#check-at-the-end-of-the-answer), unless `--no-stop-check`.

If even one file already exists, `init` writes nothing and lists them. Outside a git repository it makes the first commit on `main` and leaves `develop` checked out; inside one it does not commit. Then open Claude Code in the folder and ask it to open phase F0. `init` and [`reminder`](#reminder) are the only commands that write files in the project: the server writes only its [configuration](#configuration) and the [measurements](#measuring-an-agent). It replaces agentic-starter, which is no longer updated.

### Reminder

The server instructions reach the model once, when the session starts. So that it remembers to load an agent for each new request, `init` (also with `--existing`) writes `.claude/settings.json` with a Claude Code `UserPromptSubmit` hook: on every request it prints one line, which Claude Code adds to the context (about forty tokens). The command uses `node`, which is already there because it starts the server, and is the same on Mac, Windows and Linux. It sends nothing off your computer.

- `--no-reminder` leaves the hook out (with `--no-confirm` too, the file is not written); to remove it later, delete the hook from `.claude/settings.json`.
- If `.claude/settings.json` already exists, `init --existing` does not add the hook (it adds only the [confirmation rules](#confirmations)) and says so. With [`add`](#installation) or `install`, without `init`, there is no reminder. In both cases `reminder` adds it, from the project folder:

```sh
npx -y @aigentrica/mcp@2.0.0 reminder [project folder]
```

  It creates `.claude/settings.json` if missing; if it exists, it adds the hook to `hooks.UserPromptSubmit` and leaves everything else as it is, indentation and line endings included. If the reminder is already there (in Italian or English) it does not repeat it; if the file is not JSON in the shape Claude Code uses, it leaves it untouched and says so. The language is the server's (`--lang`). By hand, the `hooks` part is this (the Italian line is in the Italian README):

```json
{
  "hooks": {
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node -e \"console.log('AIgentrica: if this request is work on the project, first load the right agent with the AIgentrica agent tool (choose it with list_agents); work without agents only if the user asks.')\""
          }
        ]
      }
    ]
  }
}
```

With the [panel](#local-panel) open, if a file in `plan/` changes after the server started and no agent has been loaded in the session, the Session page says so at the top; the notice goes away when the first agent is loaded.

### Confirmations

The rules say that pushes, merges, releases and deploys wait for the user's yes. From 1.9.0 `init` also writes it where the model cannot forget it: Claude Code `permissions.ask` rules in `.claude/settings.json`, so Claude Code asks you before running these commands, even when a broader `allow` rule covers them:

```json
{
  "permissions": {
    "ask": ["Bash(git push:*)", "Bash(git merge:*)", "Bash(gh pr merge:*)", "Bash(npm publish:*)", "Bash(vercel:*)"]
  }
}
```

- `--no-confirm` leaves them out; to remove them later, delete them from `permissions.ask`.
- With `--existing` and a `.claude/settings.json` already there, `init` adds only the missing rules at the end of `permissions.ask` and leaves everything else as it is, indentation and line endings included; if the file is not JSON in the shape Claude Code uses, it leaves it untouched and says so.
- They are Claude Code rules: other clients do not read them, and a mode that skips permission prompts may skip these too.

### Check at the end of the answer

The rules ask to run [`check`](#local-panel) after writing in `plan/` or `audit/`; the model may forget. From 1.11.0 `init` also writes a Claude Code `Stop` hook in `.claude/settings.json`, which runs `check --hook` each time an answer is about to end:

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [{ "type": "command", "command": "npx -y --prefer-offline @aigentrica/mcp@2.0.0 check --hook", "timeout": 30 }]
      }
    ]
  }
}
```

- With a contradiction in `plan/` or `audit/` (for example a `completed` phase without checks) the answer does not end: the model receives the contradictions with `file:line` (at most ten) and must resolve them or tell you which remain and why. It blocks only once per answer: if the model goes on and the contradiction is still there, the answer ends. Format errors never block: `check` by hand and CI report them.
- It calls no models and sends nothing: `npx` takes the package from its cache (about 0.6 s per answer, measured on a plan with 70 phases; about 3.5 s the first time, when it downloads it). A failure (folder or input not readable) never blocks the answer.
- `--no-stop-check` leaves it out; to remove it later, delete it from `hooks.Stop`. With `--existing` or `--for` and a `.claude/settings.json` already there, `init` adds it to `hooks.Stop`, keeping your hooks and the rest of the file; it does not repeat it if it is already there, at any version.
- Claude Code marks the blocked answer with a «stop hook problem» notice: it is the block working, not a failure.
- It is a Claude Code hook: other clients do not run it.

### Existing project

In a project that already exists (for example one installed with [`add`](#installation)) `init --existing` adds AIgentrica's rules without touching your files:

```sh
npx -y @aigentrica/mcp@2.0.0 init --existing
```

It writes only the missing files and skips those already there, listing them in the output: your own `AGENTS.md` or `CLAUDE.md` stays as it is (if you already have `CLAUDE.md`, add a line `@AGENTS.md`). It does not commit and does not copy the technical base of a new project: no F0 «technical base», CI, `.nvmrc` or `.env.example`. The `plan/README.md` starts without phases: ask Claude «Create the project phases from the existing code». Even without `init --existing` the server instructions describe the `plan/` format and, if the plan is missing, Claude offers to create it.

**Sessions per phase.** Planning is a session of its own: Claude writes only `plan/` (phases with backlog and criteria), has you confirm it and suggests `/clear` without starting development. Then one phase per session, each in a new session, and `/clear` again at its close. The rule is in the server instructions and in the `AGENTS.md` and `CONVENTIONS.md` written by `init`.

### Support folder

To keep the method out of the code repository, `init --for` creates a support folder next to the code, a git repository of its own, and writes nothing in the code folder:

```sh
npx -y @aigentrica/mcp@2.0.0 init my-project-plan --for ../my-project
```

The support folder gets the files of `--existing` (`plan/`, `audit/`, `agents/`, `CONVENTIONS.md`, `AGENTS.md`, `.mcp.json`), its own first commit and three more things:

- `aigentrica.json` with the code path relative to the folder, `{ "code": "../my-project" }`: the server reads it, adds one line to its instructions (where the code is, and that its rules and sources are read there) and the panel shows the git of both repositories, labelled «plan» and «code»;
- a `CLAUDE.md` that imports the code's rules too: `@../my-project/AGENTS.md`, otherwise `@../my-project/CLAUDE.md`, if they exist;
- `.claude/settings.json` with `permissions.additionalDirectories: ["../my-project"]`, so Claude Code opened in the support folder reads and changes the code without `--add-dir`.

Open Claude Code in the support folder. Limits:

- **Teams**: plan and audits are in the support folder's repository; to share them, the team shares that repository too.
- **External import**: on the first start Claude Code asks to approve the import of the code's `CLAUDE.md` or `AGENTS.md`.
- **Code settings**: `.claude/settings.json`, hooks and `.mcp.json` of the code repository are not loaded from the support folder; copy what you need.
- **Coming from `init --existing`**: move `plan/`, `audit/` and the method files into the support folder; to keep a copy in the code without committing it, add these lines to `.git/info/exclude` of the code repository:

  ```
  /plan/
  /audit/
  /agents/
  /AGENTS.md
  /CLAUDE.md
  /CONVENTIONS.md
  /.mcp.json
  /.claude/
  ```

Without `--name` the name is the code folder's. The `--for` path is relative to the support folder, as in `aigentrica.json` (an absolute path works too). `--for` and `--existing` do not go together. The `check` command works from the support folder as before: it checks only `plan/` and `audit/`.

## Show your project

Built something with AIgentrica's agents? The site can show it on the projects page, after our approval, in three ways:

- open the [«Show your project»](https://github.com/flgisimone/aigentrica/issues/new?template=project.yml) issue: name, link to the public repository, a short description, departments and agents used, with your consent to publish them;
- or add the `aigentrica` topic to the public repository: it counts as a request to appear, and we show only the repository's name, description, link and owner;
- or, without a GitHub account, from the server: `/mcp__aigentrica__project` opens a form with the same fields and any `https://` link (repository, site or page); without forms the `submit_project` tool does the same, with a preview and confirmation. You get a code: keep it, it is how you withdraw the proposal with `/mcp__aigentrica__project` and the `remove` argument. Nothing is sent without your confirmation; `--no-ratings` turns this off too.

The description and results stay yours: we do not verify them. You can ask for removal at any time; how we handle this data is in the [legal notes](https://aigentrica.it/note-legali#progetti) (in Italian). If you like, add the badge to your README:

```markdown
[![Made with AIgentrica](https://img.shields.io/badge/made%20with-AIgentrica-0b1020)](https://aigentrica.it)
```

## Updating and uninstalling

The agents' text comes from the `agents/` files of the installed version. When a new version is out the server tells you once per session, in a tool response and in the panel, with the right command for how you installed it. Ids and code names do not change.

- **Installed with `install`**: run `install` again with the new version, e.g. `npx -y @aigentrica/mcp@<version> install`, then restart Claude Code.
- **With `add` or `init`**: run `add` again with the new version, or change the version in the server command or in `.mcp.json`, then restart the client.

If AIgentrica is registered in more than one scope (for example with `install` and then `add --local`), `add` and `install` say so after registering: Claude Code uses the one closest to the project (local, then project, then user), and you remove the one you don't need with `claude mcp remove aigentrica --scope <scope>`.

### Coming from Agentrica

Until 0.22.0 AIgentrica was called Agentrica and the package was `@agentrica/mcp`, which no longer gets updates. To switch:

1. Run `npx -y @aigentrica/mcp@<version> add` (or `install`) with the scope you used: it registers `aigentrica` and removes the old `agentrica` registration from the same scope. If it is registered in another scope too, it tells you the command to remove it.
2. In projects created with `init`, change `@agentrica/mcp` to `@aigentrica/mcp` and the `agentrica` key to `aigentrica` in `.mcp.json`; in copied subagents, `mcp__agentrica__` becomes `mcp__aigentrica__`.
3. If you had used `install`, also remove the old package: `npm uninstall -g @agentrica/mcp`.

Your configuration is copied from `~/.agentrica` to `~/.aigentrica` the first time the server starts; the old folder stays and you can delete it. Ids, code names, tools and prompts do not change.

To uninstall:

```sh
claude mcp remove aigentrica --scope user
npm uninstall -g @aigentrica/mcp
```

The second command is needed only if you used `install`; with `add --project` or `--local` use that scope instead of `user`. If you saved a [configuration](#configuration), also delete the `~/.aigentrica` folder.

The same catalog can be read from code, without starting the server: `import { loadCatalog } from "@aigentrica/mcp/catalog"` returns departments and agents (with the `Department` and `Agent` types) from the package's `agents/`. The AIgentrica site uses it. Likewise `import { loadLessons, loadGlossary } from "@aigentrica/mcp/learn"` returns the lessons and glossary of the site's «Learn» course, in Italian or English, from the package's `learn/`.

## Versions

What changed in each version, with its date, is in [CHANGELOG.md](https://github.com/flgisimone/aigentrica/blob/main/packages/mcp/CHANGELOG.md) (in Italian: [CHANGELOG.it.md](https://github.com/flgisimone/aigentrica/blob/main/packages/mcp/CHANGELOG.it.md)). 0.6.0 renames the prompts (`aisa-02` becomes `aisa-02-software`); 0.9.0 renames tools, commands and arguments into English (table in [Usage](#usage)); since 0.10.0 `init` does not copy the subagents without `--subagents`; 1.0.0 is the first version with the new name (until 0.22.0 `@agentrica/mcp`, see [Coming from Agentrica](#coming-from-agentrica)); 1.1.0 adds the read-only CLI ([From the terminal](#from-the-terminal)); 1.3.0 adds `eval` ([Measuring an agent](#measuring-an-agent)); 1.7.0 adds `init --for` ([Support folder](#support-folder)); 1.8.0 rebuilds the panel ([Local panel](#local-panel)); 1.20.0 adds `doctor`, `status` and `backup` ([Diagnostics and backup](#diagnostics-and-backup)); from 1.21.0 `init` asks for the project's language and writes `--lang` in `.mcp.json`.

## License

MIT. AIgentrica is an MCP server with AI agents organised in departments, for use in your projects: the agents are AI models guided by role files, not people.
