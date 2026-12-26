# AIgentrica MCP

[![AIgentrica MCP on mcprush](https://mcprush.com/badge/aigentrica-mcp/compact.svg)](https://mcprush.com/to/aigentrica-mcp?ref=badge)

[Italiano](README.it.md)

The AIgentrica MCP server: the AI agents of the departments (AIBPD, AICA, AIPCA, AISA, AIWDA), usable in your project from Claude Code or any MCP client.

Each agent is a role with a declared method and limits, for example `AISA-02 · ALTAIR`, Senior Software Architect, or `AIPCA-03 · DUBHE`, Senior Privacy Legal Specialist. The server gives the model the department's common rules and the agent's role file, taken from [`agents/`](https://github.com/flgisimone/aigentrica/tree/main/agents), and the model works in your project with those instructions.

The agent files, the server's texts and the panel exist in English and in Italian. The server uses your system's language (Italian if it is Italian, otherwise English), or the one you choose with `--lang en` or `--lang it` or in the [configuration](#configuration); a project can have its own language, which comes first: from 2.13.0 it is in the registry of projects, set by [`init`](#new-project), `aigentrica-mcp projects lang` or System in the [panel](#local-panel) (from 1.21.0 to 2.12 it was `--lang` in the project's `.mcp.json`). Whatever the language of the texts, the agent answers in the language you write in.

## What it does and does not do

- The server runs only locally: the client starts it on your computer and the two talk over stdio. The server has no remote part.
- The only content it reads is the `agents/` files included in the package, once, at startup. The text that reaches the model is the text of those files: you can read it before using it.
- The server writes your [configuration](#configuration) in `~/.aigentrica/config.json`, only after you answer the form, and from 1.16.0 the [session history](#session-history) (from 2.21.0 with the panel off too, if you choose so) in `~/.aigentrica/history/`, which never leaves your computer, and from 2.8.0 the files of the [single panel](#one-panel-for-every-project), also in `~/.aigentrica/`: the registry of your projects, the panel's address, the open sessions and the questions waiting for you; other files are written only by the [`init`](#new-project) command, when you run it. It logs nothing, has no telemetry and, from 2.2.0, sends nothing to AIgentrica. It connects to the internet in two cases only. For the [automatic update](#automatic-update), from 2.13.0: at most every 6 hours a request with no data to the npm registry and, when there is a new version, its download with npm, which also fetches the public keys of Sigstore, the OpenSSF's public signing service, to check the signatures; the registry and Sigstore see your IP address, your program (npm and Node, system and architecture) and when, never your projects; with the automatic update off, or without the launcher, only the request that finds out whether there is a new version; with `--no-update-check` neither. And, only for a project you register with [`projects github`](#diagnostics-and-backup) and with a GitHub token you save with [`token`](#diagnostics-and-backup), to the GitHub API (`api.github.com`), to read that project's state: read-only requests carrying your token and the names of the two repositories; GitHub sees your IP address, the account behind the token and when the reads happen. What it reads stays in memory and reaches the model only in what `check` returns, as `plan/` does; authors, assignees and comments are never read or kept. From 2.11.0, only with a second token you save with `token set github.write`, the panel also writes on that state repository the changes you approve in its page: see [Approved writes on GitHub](#approved-writes-on-github). By default it also opens a page on your computer only: see [Local panel](#local-panel); `--no-panel` turns it off.
- It runs nothing in your project. It only gives instructions to the model: what the model does in the project depends on the client and on the permissions you grant it.
- **Where the data goes.** The agent's text, the task and the files the model reads in your project go to the model provider through your client, under that provider's terms. AIgentrica does not receive them. Leave personal data, secrets and customer data out of the task unless they are needed.
- The agents are AI: their conclusions are proposals to check. The privacy and security agents do not replace a DPO, a lawyer or a security officer, and their findings are not a compliance certification.

### What the server does and what the model does

The server calls no models, uses no API keys and pays for no inference. It composes the agents' texts from the catalog, keeps the session state (agents in use, reports, panel questions) and runs the checks that need no model. The reasoning, that is reading the project, deciding and writing, stays with your client and the model you use, on your subscription or your key. An optional integration comes in only if it costs nothing and does not become a mandatory dependency.

In the terms of «agent = model + harness», AIgentrica is not a harness: the loop of reasoning, action and observation, the tools, the sandbox, the permissions and the context compaction belong to the client (Claude Code). AIgentrica is the method and governance layer on top of that harness: the roles, the order in which they work, the plan with its phases, the checks without models and the confirmations the user gives. Where the client allows it, the confirmations are not only text: `init` writes [confirmation rules](#confirmations) that Claude Code enforces.

To see how long an agent's text is, count the bytes the server returns: `aigentrica-mcp agent AISA-02 | wc -c`. Divided by four, they give a rough estimate of the tokens.

### What stays on your computer

For each tool, command and page: whether it stays on your computer or what leaves it, to whom and when. The text the model reads and writes still goes to the model provider through your client (see above).

| Tool, command or page | What leaves your computer, and when |
|---|---|
| `list_agents`, `agent`, `library` and the agent prompts | nothing: they read the package's `agents/` |
| `check`, tool and command | nothing: they read `plan/` and `audit/` of the project folder; for a project registered with `projects github`, read-only requests to `api.github.com` with your token for its state (milestones, issues, labels, dependencies, last Actions run) |
| `eval`, tool and command | nothing: they copy a test case of the package into a temporary folder and write the result in `~/.aigentrica/eval/` |
| `report`, `ask_user`, `open_panel` and the [panel](#local-panel) | nothing: a page on `127.0.0.1`, one for every project, which reads `plan/`, `audit/`, `git status` and Claude Code's token counts of the projects you registered; from 1.16.0 calls, reports, questions and answers also go to the [session history](#session-history) in `~/.aigentrica/history/`; from 2.8.0 questions and answers pass through files in `~/.aigentrica/questions/`; for a project registered with `projects github`, Plan, Roadmap, Backlog and Kanban read its state from `api.github.com`, every 5 minutes or with «Refresh from GitHub»; from 2.11.0 the writes you approve in its page go to the state repository on `api.github.com` ([Approved writes on GitHub](#approved-writes-on-github)); from 2.15.1, without a keychain, «Update plan/» runs `git pull --ff-only` in the state folder after your confirmation: git contacts that folder's remote with your own credentials; from 2.16.0 the [Dev Room](#dev-room-and-terminal) asks the port of your app, on this computer, whether it answers |
| `design` (with the panel) | nothing: it writes `design/<project>/` of the project folder (brief, screens' HTML, `design.json`) and asks your approvals in the panel. Stitch is an MCP server of your client: AIgentrica never calls it. In the panel the preview of a screen loads Tailwind's CDN and Google Fonts, which the screens of Stitch use (see [Design Studio](#design-studio)) |
| `history` | nothing: it shows or deletes the [session history](#session-history) |
| `projects` | nothing: it lists, adds or removes projects in `~/.aigentrica/projects.json`, the registry the [panel](#one-panel-for-every-project) reads; `projects github` writes there the names of the two GitHub repositories |
| `token` | `token set` checks the token's permissions with a few read requests to `api.github.com` on the repositories in the registry (`token set github.write`: Metadata and Issues on the state repository only); the tokens stay in the system keychain (macOS, Linux), never in a file or an environment variable; `token status` and `token remove` send nothing |
| `doctor`, `status` | nothing: they read the installation, `~/.aigentrica/`, `plan/` and `audit/`; `doctor` also makes the version check below, unless `--no-update-check` (with the launcher it asks nothing: it reads what the launcher saw); from 2.10.0, for a project registered with `projects github` and with the token saved, a few read-only requests to `api.github.com` with your token on its two repositories (whether the state is private, the token's permissions, label names, titles of the open milestones); it writes and keeps nothing |
| `backup` | nothing: it copies `~/.aigentrica/` into a folder on your computer, or back with `--restore` |
| `/mcp__aigentrica__configure` | nothing: it writes only `~/.aigentrica/config.json` |
| [automatic update](#automatic-update) | from 2.13.0, at most every 6 hours, a request with no data to `registry.npmjs.org`; for a new version its download with npm (no token, no data of yours) and the public keys of Sigstore from `tuf-repo-cdn.sigstore.dev` to check its signatures; both see your IP address, program and time. Off (`autoUpdate` false, `--no-auto-update`, or without the launcher): only the request that finds out whether there is a new version. `--no-update-check` turns off both |
| `init`, `reminder` and the [reminder](#reminder) hook they write | nothing: it writes the project files; the hook prints a line locally |
| [installer](#installer) | after your yes it downloads Node from `nodejs.org`, only if it is missing, and the package from `registry.npmjs.org`; then the first verified version, like `install`, with Sigstore's public keys. The three services see your IP address. The page is only on your computer, on `127.0.0.1` |
| `add`, `install`, `update` | `install` downloads the package from npm (`npm install -g`) and its first verified version as the automatic update does; `update` checks and downloads at once; then `install` and `add` register the server with `claude mcp add`. If you accept [tokensave](#tokensave), `install` has Homebrew or Scoop download it |
| `migrate` | nothing: it changes the files of a project and `~/.claude.json` (with `claude mcp remove`) after your confirmation |
| [tokensave](#tokensave), only if you install it | it is a program by other authors, not part of AIgentrica: with its counter off it still contacts `api.github.com` and, with `tokensave status`, the counter's service, which see your IP address; what Claude reads through it goes to the model provider |

Without GitHub configured and with `--no-update-check`, nothing leaves from AIgentrica. This does not cover tokensave, which has its own connections.

Until 2.1.0 the `rate_agent`, `share_usage` and `submit_project` tools could send ratings, token totals, measurements and project proposals to AIgentrica, after your confirmation; 2.2.0 removed them. The `--no-ratings` option is still accepted, so an existing configuration keeps working, and changes nothing.

## Installation

**Without a terminal**, on Mac and Windows: from 2.20.0 you download a file from [aigentrica.it](https://aigentrica.it/en/download) and press “Install” in a page of the browser ([installer](#installer)). The commands below are for whoever prefers the terminal, and for Linux.

You need Node 22 or later, with npm. The [automatic update](#automatic-update) needs Node 24.15 or later (npm 11.12, which can verify the provenance of a version): with Node 22 you update by hand. The commands are the same on Mac, Windows (PowerShell or cmd) and Linux.

**Once per computer (recommended)**, for Claude Code:

```sh
npx -y @aigentrica/mcp@2.21.0 install
```

From 2.13.0 it installs the package with `npm install -g` (the `aigentrica-mcp` command of your terminal), places a small launcher in `~/.aigentrica/launcher/`, installs a first verified version in `~/.aigentrica/versions/` and registers the launcher in Claude Code with `user` scope: every project you open already has AIgentrica, and nothing of AIgentrica's installation goes into your projects. From then on AIgentrica [updates by itself](#automatic-update), without reinstalling, reconnecting or reloading the window. Restart Claude Code once and check with `claude mcp list`. Run again, it leaves a registration that is already right as it is; one to replace keeps its options and variables. From 2.20.2, over an older version it installs its own at once, with the same checks as the automatic update; if it cannot, the older one stays in use and it says why. At the end, from 2.21.0, the first installation asks whether to use the [panel](#local-panel): with a yes it makes the icon and opens the page, with a no it does neither. Run again it asks only about the icon, and nothing if the panel is off; without an interactive terminal the panel is on and it prints the commands.

The server options (`--lang`, `--agents`, `--no-panel`, `--no-history`, `--no-update-check`, `--no-auto-update`) go at the end of `install`, which passes them to the server; from 2.21.0 `--drop <name>`, for example `--drop no-panel`, takes an option out of the registration and keeps the others and its variables; `--tokensave` and `--no-tokensave` concern only the installation ([tokensave](#tokensave)). If Node 22, npm or the `claude` command are missing, it says so and prints the commands to run by hand. After the installation the commands in this README are written `aigentrica-mcp <command>`: they run the version in use.

**For a team.** Each person runs `install` once on their computer. The project's repository holds only what belongs to the project: `AGENTS.md`, `plan/` and, if you want them, `audit/` and `.claude/settings.json` with the [reminder](#reminder) and [check at the end of the answer](#check-at-the-end-of-the-answer), which call `aigentrica-mcp` with no version. Before 2.13.0 `add --project` wrote `.mcp.json` with a pinned version: see [Projects of earlier versions](#projects-of-earlier-versions).

**Without installing anything**, for Claude Code, without the automatic update:

```sh
npx -y @aigentrica/mcp@2.21.0 add
```

It registers the server started with npx (on Windows `cmd /c npx`), which downloads the package to its cache on first start, with `user` scope. The version stays the one you set: the server only tells you when a new one is out.

**By hand in Claude Code**, without `install` or `add` and without the automatic update:

```sh
claude mcp add --scope user aigentrica -- npx -y @aigentrica/mcp@2.21.0
```

On Windows: `claude mcp add --scope user aigentrica -- cmd /c npx -y @aigentrica/mcp@2.21.0`.

**Other MCP clients**: add the server to the client configuration, usually a JSON file like this:

```json
{
  "mcpServers": {
    "aigentrica": {
      "command": "npx",
      "args": ["-y", "@aigentrica/mcp@2.21.0"]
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
      "args": ["/c", "npx", "-y", "@aigentrica/mcp@2.21.0"]
    }
  }
}
```

**Least privilege.** Without the launcher, so without the automatic update: you update by hand as before. Install the package in its own folder and start it with Node's permission model: the server can only read that folder, and Node blocks file writes, network connections and child processes. The server needs none of them, so it works the same; the permissions limit the damage of any future defect. With these permissions the version check does not run: add `--no-update-check` at the end of the command. The [panel](#local-panel) does not start with these permissions. The `check` tool cannot read `plan/` and `audit/` and says so, instead of answering «no format problems»: to use it add another `--allow-fs-read` with the project folder.

```sh
npm install -g --ignore-scripts @aigentrica/mcp@2.21.0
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

### Installer

From 2.20.0, for whoever does not use the terminal. You need [Claude Code](https://claude.com/product/claude-code), in the app, in VS Code or in the terminal; it works on macOS 13.5 or later and on 64-bit Windows 10 1809 or later. The two files, how to open them and their SHA-256 fingerprint are on [aigentrica.it/en/download](https://aigentrica.it/en/download); they are on the [version's page](https://github.com/flgisimone/aigentrica/releases) on GitHub, which cannot be changed after publication. They are not signed with a paid certificate, so the system warns before opening them.

- **What it does.** It says what it downloads and waits for your yes. If a suitable Node is missing (22 or later, with npm 11.12 or later) it puts a copy in `~/.aigentrica/node`, used only by AIgentrica: your own Node, if there is one, stays as it is. Then it opens a page on `127.0.0.1` where you press “Install”. It does not ask for the administrator password and can be opened again: it goes on from where it stopped.
- **What it writes.** The launcher and a verified version in `~/.aigentrica/`, like `install`; the registration in Claude Code; the `aigentrica-mcp` command in `~/.local/bin`, if you do not have one already; the panel's icon, unless you untick “Use the panel”. If `~/.local/bin` is not in the PATH and you leave the box ticked, on the Mac it adds a line at the end of `~/.zprofile`, on Windows it adds the folder to your user's PATH.
- **The copy of Node** does not update by itself. When it has known security problems, `doctor` and System in the panel say so: download the installer again and open it, it replaces only that copy. For a Node you installed they say which version is needed.
- **If Windows blocks it without a “Run”**, it is Smart App Control, which makes no exceptions for a single file. Leave it on: install Node LTS from [nodejs.org](https://nodejs.org), which is signed, then run the `npx` command above.
- **To remove it**, see [Updating and uninstalling](#uninstalling).

### tokensave

[tokensave](https://github.com/tokensave-dev/tokensave-cli) is a free program (MIT licence) by other authors, optional: AIgentrica works without it. It indexes the code on your computer, so Claude reads only the parts it needs and uses fewer tokens. From 2.19.0 `install`, after registering AIgentrica, offers it: it shows the exact commands and what changes, and starts only if you answer yes. Enter means no.

- `--tokensave` at the end of `install` is your yes, without the question; `--no-tokensave` skips the step. Without a terminal to ask in, and without `--tokensave`, nothing is installed: you read the commands.
- **Where it comes from.** Homebrew on a Mac with Apple Silicon and macOS 15 or later and on Linux x64, Scoop on Windows, if you already have them. Elsewhere `install` only prints the commands. The npm package called `tokensave` is another product: do not install it.
- **If you already have it**, `install` changes neither its version nor its settings, and tells you the command to connect it to Claude Code if it does not appear connected.
- **If Scoop says «Hash check failed»**, the file does not match the one its authors declared: tokensave is not installed and AIgentrica is. Do not skip the check; on 25 December 2026 it happened with 7.19.1 ([report to the authors](https://github.com/aovestdipaperino/scoop-bucket/issues/3)). Run `install` again when they have fixed it.

**What it changes in Claude Code**, for all your projects: an MCP server, tools that are already allowed, hooks, and rules that change how Claude searches the code. tokensave can read every file of the project without asking, `.env` included, even if a `deny` rule of yours blocks `Read`.

**What it writes on your computer.** Every git repository you open with Claude Code is indexed in its `.tokensave/` folder, with the text of the code and the keys written in it. Git ignores the folder; backups and copies of the project do not. To turn it off, set `auto_init = false` in `~/.tokensave/config.toml`. The settings and the history of saved tokens are in `~/.tokensave/`. If you work on a customer's code, check first that your agreements allow an index of it.

**What leaves your computer.**

- What Claude reads through tokensave goes to the model provider, like the other files it reads.
- The download goes through Homebrew or Scoop and GitHub, which see your IP address; Homebrew and Scoop follow their own settings and privacy rules.
- tokensave by default sends the number of saved tokens to a worldwide counter, which records the country taken from the IP address. `install` turns this off before connecting tokensave to Claude Code; if it cannot, it does not connect it and says so. To turn it back on: `tokensave enable-upload-counter`.
- With the counter off, `tokensave init`, `sync` and `status` still contact `api.github.com` for the version, and `status` reads the worldwide total from the counter's service: both see your IP address.

The details are in tokensave's own [network and privacy notes](https://github.com/tokensave-dev/tokensave-cli#network-calls--privacy). AIgentrica neither records nor sends your choice.

**If you connect it by hand** on a Mac or Linux, `tokensave install` can leave `~/.claude.json` and `~/.claude/settings.json`, which may hold keys, readable by the other users of the computer. The step of `install` avoids it; by hand, close them again afterwards:

```sh
chmod 600 ~/.claude.json ~/.claude/settings.json
```

**To remove it**, close Claude Code and run the first command, which removes the connection to Claude Code, the indexes of all your projects and the history; it asks you to confirm:

```sh
tokensave purge --all-projects --include-history
```

Then remove the program at once, because `purge` puts the settings back to their defaults, the counter on included. With Homebrew:

```sh
brew uninstall tokensave
```

With Scoop:

```sh
scoop uninstall tokensave
```

The copies tokensave made of your settings stay: delete `~/.claude.json.bak` and `~/.claude/settings.json.bak`, which may hold keys. A line about `.tokensave` also stays in each repository's `.git/info/exclude`, and does no harm.

## Usage

**Prompts.** Each agent is a prompt named after its lowercase id and its department (`aisa-02-software`, `aica-01-cybersecurity`, `aibpd-01-business`, `aipca-02-privacy`, `aiwda-08-design`) with one optional argument, `task`. In Claude Code prompts become commands, and the menu shows the department:

```
/mcp__aigentrica__aisa-02-software "Review the boundaries between the modules in src/"
```

Up to 0.5.0 the name was the id alone (`aisa-02`).

Put the task in quotes: Claude Code splits arguments on spaces.

**Squad.** With `--agents` the server loads only the agents you list: agent ids and department codes, comma-separated, case-insensitive. For example the whole software department plus the accessibility agent:

```sh
npx -y @aigentrica/mcp@2.21.0 install --agents aisa,aiwda-08
```

The command menu shows only the squad's prompts, and `list_agents` and `agent` see only those agents too. Without `--agents` all the agents are available. An unknown id or code stops the server with a message naming it, in the client's logs. In Claude Code prompts do not enter the model's context (we checked with `/context`): a squad makes the menu shorter, it does not save tokens.

**Tools**, for clients that do not show prompts, or when you want the model to pick the agent:

| Tool | Input | Returns |
|---|---|---|
| `list_agents` | optional `department` (`AIBPD`, `AICA`, `AIPCA`, `AISA`, `AIWDA`) | id, code name, role and department of each agent, with the recommended model where it was measured |
| `agent` | `id` (e.g. `AISA-02`), optional `task`, `full_rules` and, from 1.18.0, `task_id` (the backlog task, e.g. `F3-02`, which links the call to the task in the panel) | the agent's instructions, with the department's common rules and library index (see [Common rules](#common-rules-once-per-department)) |
| `library` | the agent's `id`, optional `cards` (card ids, at most 10) | with `cards`, those cards of the [library](#library), with source, version and dates; without, from 2.5.0, the index of all the cards the agent can read, its role's marked * |
| `check` | none | the format errors and contradictions of `plan/` and `audit/` in the project folder, with file and line (see [Format check](#format-check)) |
| `eval` | `action` (`start`, `submit`, `judge`), `case`, `agent` (the director for the department task; none for `orchestration-newsletter`, which takes `session` and `panel` in `judge`); `report` for `submit` and `judge`; `verdicts` and optional `client`, `model`, `effort`, `tokens` for `judge`; from 2.12.0 optional `arm` (`with`, `without`) in all three | the copy and the agent's text, the evaluator's task, the counts and the F24 threshold (see [Measuring an agent](#measuring-an-agent)) |
For example: "Use list_agents, pick the right AIgentrica agent and check the accessibility of the login form".

**Orchestration.** Number 01 in each department is the director, and `list_agents` marks it: for a task of the department the model loads it first, then loads with `agent` the specialists the director chooses, one at a time, each from the previous one's handover (outcome, findings with the reference to the evidence, open questions) instead of their whole answer; at the end the director consolidates the results and presents them to you. Across departments the order is business → design → privacy → your confirmation → software → design and privacy reviews → Code Reviewer → your confirmation. The server's instructions ask the model to use `agent` and not local subagents, unless you ask for them; the [panel](#local-panel) shows the chain of agents.

#### Common rules once per department

A department's common rules are more than half of the text of each of its agents and are the same for all of them. From 0.14.0 the server remembers, for the length of the session, the departments whose rules and library index it has already sent: the first agent of the department receives them in full, the next ones a two-line reference that says which rules apply and how to get them back, plus the cards marked for their role. The role file and the task always come in full.

- With `full_rules` true, `agent` returns everything in full: after `/compact` or `/clear` (in Claude Code `/clear` starts a new conversation but the server stays the same), or when the model no longer has the rules in its context. The server's instructions and the reference itself say so.
- The subagents of `init --subagents` have their own context: their first step calls `agent` with `full_rules` true. In projects created with an earlier version the reference tells the subagent to call `agent` again with `full_rules` if it lacks the rules; to get the new first step, delete `.claude/agents/` and run `init --existing --subagents`, which writes only the missing files.
- The agents' prompts (`/mcp__aigentrica__aisa-04-software`…) stay in full: they are invoked by hand, one at a time.

The measurement is summarised in [`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#f41-compact-context-2026-11-25): the saving is the repeated part, that is 4 to 5.7 KB of rules and index for each specialist of a department already loaded.

**Commands.** Besides the agents' prompts there is `/mcp__aigentrica__configure`, which opens the [configuration](#configuration) form.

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
aigentrica-mcp list [DEPARTMENT]
aigentrica-mcp agent AISA-12 [--task "Review the diff"]
aigentrica-mcp library AICA-02 owasp-top-10-2025
aigentrica-mcp agent aisa-12 --task "Review the diff" | claude -p
```

`agent` always prints the common rules and the library index in full, since each command is a session of its own; there is no report, which only the server handles. The exit code is 0 on success, 1 for an unknown agent, department or card, 2 for wrong arguments.

They do not save context compared with the server: the agent's text is the same, and it is what weighs. The server's fixed part is its instructions, about 2.5 KB, while in Claude Code the tools are deferred and the prompts stay out of the context.

### Diagnostics and backup

From 1.20.0 three commands, from 2.4.0 `panel` and from 2.8.0 `projects`, help with the installation and the local data, without models; run them from the project folder (or give it as the first argument):

```sh
aigentrica-mcp doctor [--no-update-check]
aigentrica-mcp panel [--off | --on]
aigentrica-mcp history [--off | --on]
aigentrica-mcp projects list | add [folder] [--name <name>] | remove <name or id> [--history] | lang <name or id> <it|en|none>
aigentrica-mcp migrate [folder] | --all
aigentrica-mcp update
aigentrica-mcp status
aigentrica-mcp backup [destination folder]
aigentrica-mcp backup --restore <folder> [--force]
```

- **`doctor`** checks Node (22 or later), whether a newer version is out (the same request as the [version check](#automatic-update), off with `--no-update-check` or in the [configuration](#configuration); with the launcher it asks nothing and shows the [automatic update](#automatic-update): Node used, version in use with commit and Rekor entry, last error, why it is off, refused versions), the registration in Claude Code (from 2.13.0 a user entry with a pinned version has `install` as the fix), the [configuration](#configuration) and, in a project folder, `aigentrica.json`, the project's language (the registry of projects, else the saved one; a warning when it follows the system), the installations of [earlier versions](#projects-of-earlier-versions) in the project (`.mcp.json`, local scope, a Stop hook with a version: warnings with `migrate` as the fix), the [reminder](#reminder), [check at the end of the answer](#check-at-the-end-of-the-answer) and [confirmation](#confirmations) entries in `.claude/settings.json` and the [format check](#format-check) of `plan/` and `audit/`; from 2.4.0 also whether the project's [panel](#opening-the-panel) is running, and on which port. For each item it prints the cause and the command or change that fixes it; it writes and fixes nothing. A problem (old Node, server not registered, unreadable configuration or settings, `check` errors or contradictions) gives exit code 1, for CI; a warning (an entry `init` writes but you may have left out, an installation of an earlier version, a newer release) does not. From 2.14.0 it also says when the [panel icon](#opening-the-panel) no longer works (the launcher is missing, it was made by another version, no Node 22 found) and that `panel --icon` makes it again. From 2.19.0 it also says whether [tokensave](#tokensave) is there, its version and whether it appears connected to Claude Code; if it is missing, that is not a problem.
- **`status`** prints version, language, panel and history, the open phase with tasks done out of the total (from 1.21.0 the phase of the last `task_id` of the saved sessions, and the other phases in progress), the `check` result and the last saved session of the [session history](#session-history). It writes nothing and makes no request.
- **`panel`** opens the panel in the browser, on the project of the folder you are in; from 2.14.0 `panel --icon` makes an icon that opens it with a double click, and `panel --no-icon` removes it: see [Opening the panel](#opening-the-panel). From 2.21.0 `panel --off` and `panel --on` choose whether to use it: see [Local panel](#local-panel).
- **`history`** shows whether the [session history](#session-history) is on; from 2.21.0 `--off` and `--on` change it, `--clear` deletes it.
- **`projects`** manages the registry of the [single panel](#one-panel-for-every-project): `list` shows name, id and folder of each project (and marks a folder no longer there), `add` registers the folder you are in or the one you give, with `--name` for the name shown, `remove` takes a project out of the registry by name or id; with `--history` it also deletes its [session history](#session-history) and its questions. `projects github <project> --state <owner/repo> --code <owner/repo>` makes the project read its state from GitHub: tasks from the issues of the state repository, which must be private, and the last Actions run from the code repository (see «State on GitHub» in «Format of `plan/` and `audit/`», under [Local panel](#local-panel)); `projects github <project> --remove` goes back to `plan/` only. From 2.13.0 `lang` sets a project's language (`none` removes it: the server's applies).
- **`migrate`** removes from a project what earlier versions left there, after a preview and your confirmation: see [Projects of earlier versions](#projects-of-earlier-versions).
- **`update`** checks and installs a new version at once, with the same checks as the [automatic update](#automatic-update), without the wait after publication.
- **`token`** keeps the GitHub token the state is read with: `token set github --expires <YYYY-MM-DD>` asks for a fine-grained token (`github_pat_…`) with read-only permissions, Metadata and Issues on the state repository, Pull requests and Actions on the code one, checks them on the repositories in the registry and saves it in the system keychain (macOS, Linux) with the expiry you chose on GitHub; `token status` shows whether it is there and when it expires, `token remove github` deletes it. From 2.11.0 `token set github.write --expires <YYYY-MM-DD>` saves a second token, for the panel's [approved writes](#approved-writes-on-github): no command reads it back, `token status` shows only whether it is there and its expiry, `token remove github.write` deletes it. Without the token, or without the network, the state is read from `plan/` with a notice. From 2.15.1, on Windows and on Linux without `secret-tool`, where no keychain can keep the token, the notice says how up to date `plan/` is (from your local git) and offers «Update plan/», a `git pull --ff-only` in that folder after your confirmation, or to remove the GitHub link on this computer.
- **`backup`** copies AIgentrica's data, `~/.aigentrica/` (configuration, from 2.8.0 the registry of projects, `eval` results, session history), into `aigentrica-backup-<date>-<time>/` in the folder you give, by default your home folder, readable only by your user (0700, files 0600); it lists what it copied. Only AIgentrica's own files move, never links, and the destination may not be inside `~/.aigentrica/`. `backup --restore <folder>` puts them back; it refuses if `~/.aigentrica/` already holds data, unless `--force`, which overwrites files with the same name and keeps the others; a configuration or a registry that is not valid is left out, and it says so. The backup holds what you wrote in tasks and notes, and the registry holds the paths of your project folders: keep it as you keep the history. The open sessions, the questions and the panel's address are not copied: they last only while a session is open.

### Setting up the state on GitHub

From 2.9.0 a project's state (phases and tasks) can be read from a private GitHub repository instead of `plan/`: see «State on GitHub» in [Format of `plan/` and `audit/`](#local-panel). From 2.10.0 the setup takes five steps, always in this order, in your terminal:

1. Create the state repository on GitHub, private and empty: <https://github.com/new?visibility=private&name=my-project-state> (for an organisation add `&owner=<organisation>`). It must have the same owner as the code repository, because a fine-grained token reads the repositories of one owner only.
2. Register the two repositories; the command prints steps 3–5 with the token link already filled in and the expiry date:
   ```sh
   aigentrica-mcp projects github <name or id> --state <owner>/my-project-state --code <owner>/my-project
   ```
3. Create the fine-grained token from the link: name, owner, a 90-day expiry and read-only permissions (Metadata, Issues, Pull requests, Actions) are already chosen. The repositories are yours to choose: under «Repository access» choose «Only select repositories», select the two repositories, then «Generate token».
4. Save the token from your terminal, not in Claude's chat: it is not shown while you paste it, and it stays in the system keychain.
   ```sh
   aigentrica-mcp token set github --expires <YYYY-MM-DD>
   ```
   Or, from 2.11.0, in the panel: System › GitHub › «Save token». The token goes only into the body of that request and into the system keychain, with the same checks as `token set`; the page never shows it again and the history does not keep it.
5. Check the setup with `doctor`, from the project folder or giving it the folder, as in the command that step 2 prints:
   ```sh
   aigentrica-mcp doctor <project folder>
   ```
   For a project registered with `projects github` it checks that the state repository is private, that the token is there and not about to expire, that it has the permissions, and that the labels `prio:P0`–`P3`, `rep:` and `stato:` and the milestone of the phase open in `plan/` exist. For each missing item it gives the link where to fix it; it writes nothing on GitHub.

The token is never pasted in the chat: the agents do not ask for it and, if they find one, tell you to revoke it on GitHub and create a new one.

### Approved writes on GitHub

From 2.11.0 the panel can also write on the state repository, with a closed list of operations: open the issue of a task or of a finding, change a task's state, close it as done (with the evidence link) or as cancelled, put it in its phase's milestone, create the missing labels, create a phase's milestone, bring a phase's backlog to GitHub (issues and «blocked by» dependencies, one approval for the whole list) and close a phase's milestone. The actions are in the «On GitHub» section of the inspector of a task, a phase or a finding, only for a project registered with `projects github`. Nothing else is ever written: no comments, no free text, no assignees, no deletions, no renamed titles, no other repository.

1. Create a second fine-grained token, for the state repository only, with Metadata read and Issues read and write, and a short expiry: <https://github.com/settings/personal-access-tokens/new?name=AIgentrica%20write&expires_in=30&metadata=read&issues=write> (add `&target_name=<owner>` for an organisation). Under «Repository access» choose «Only select repositories» and the state repository alone.
2. Save it from your terminal, not in Claude's chat:
   ```sh
   aigentrica-mcp token set github.write --expires <YYYY-MM-DD>
   ```
   It checks that the token reads the state repository; the write itself is checked by the first one you approve, and a refusal shows the permissions GitHub says are missing.
   Or in the panel: System › GitHub › Write token › «Save token», with the prefilled link for this project.
3. In the panel choose the action. The dialog shows the state repository taken from the registry, never from `aigentrica.json`, and the exact lines that will be written; nothing is written before «Approve and write». An approval lasts 10 minutes and works once.
4. On macOS the keychain then asks for its password, because the write token is saved with no application allowed to read it: enter it and choose «Allow», never «Always Allow». A keychain request that does not follow a click of yours in the panel: «Deny». On Linux `secret-tool` asks nothing, so the approval in the page is the only check: keep the expiry short and remove the token when you do not need it.

The session and the model never write on GitHub and cannot approve a write: the approval exists only in the panel's page, answer files never approve, and the write token is read only by the panel after your approval. `init` also adds `permissions.deny` rules so that Claude Code does not read `~/.aigentrica/` or the keychain ([Confirmations](#confirmations)).

Titles go to GitHub: no people's names and no @mentions in the tasks and findings you bring there.

## Configuration

Language, squad, panel, the new-version notice, from 2.15.0 the [terminal](#dev-room-and-terminal), from 2.13.0 the [automatic update](#automatic-update) and its wait, and, from 1.16.0, the [session history](#session-history) can be chosen with a form, without running `add` or `install` again.

- **When.** If the client shows forms (MCP elicitation, like Claude Code), the form appears at the first call to AIgentrica in a session, until a configuration is saved. After that, reopen it with `/mcp__aigentrica__configure`. If you close the first form without choosing, the defaults are saved and it does not come back.
- **Where.** Your choices are saved on your computer in `~/.aigentrica/config.json` (on Windows `C:\Users\<name>\.aigentrica\config.json`), readable only by your user, and apply from the next session in every project. It holds only these choices, for example `{"version": 1, "lang": "en", "agents": "aisa,aiwda-08", "panel": false, "updateCheck": true, "autoUpdate": true, "updateWaitHours": 24, "history": true}` (`lang` empty: the system language, kept only from configurations saved before 1.21.0; the form offers Italian or English); no paths, projects or dates. Nothing reaches AIgentrica.
- **Precedence.** Options written in the server command (`--lang`, `--agents`, `--panel`, `--no-panel`, `--no-update-check`, `--no-auto-update`, `--no-history`) win over the file, one by one, and are not shown in the form. From 2.21.0 `aigentrica-mcp install --drop <name>` removes one, for example `--drop no-panel`.
- **Without forms** (including the Claude Code VS Code extension, which declares forms but closes them without showing them: the server notices and saves nothing) `/mcp__aigentrica__configure` shows the configuration to the model, which can write the file for you with your permission; or write it by hand, or use the options.
- An invalid file (wrong format, keys or squad) is ignored, with a line in the client's logs, and the form rewrites it. To go back to the defaults, delete the file.
- With Node's [least privilege](#installation) permissions the server neither reads nor writes the file: use the command options.

## Recommended models

The server does not choose the model: your client does. For each of the 56 agents, though, we recommend a model and an effort: the cheapest of five configurations (Fable 5.2 high, Opus 5.6 medium and low, Sonnet 5.6 medium, Haiku 5.5 medium) that, on the same test cases, finds as many defects as the best one, give or take one, with no more false findings and in the format the agent's text asks for. In all: Sonnet for 29 agents, Haiku for 21, Fable for 4, Opus for 2.

| Agent | Recommended model | Effort | Cost per run | Compared with Opus medium |
|---|---|---|---|---|
| AIBPD-01 · ALDERAMIN, Director | Opus | medium | $1.50 | — |
| AIBPD-02 · PROCYON, Market Research | Sonnet | medium | $0.34 | −48% |
| AIBPD-03 · ALPHARD, Product Innovation | Haiku | medium | $0.03 | −96% |
| AIBPD-04 · HAMAL, Product Manager | Haiku | medium | $0.03 | −96% |
| AIBPD-05 · ALGIEBA, Business Analyst | Haiku | medium | $0.02 | −97% |
| AIBPD-06 · DIPHDA, Business & Financial Analyst | Haiku | medium | $0.06 | −92% |
| AIBPD-07 · MENKENT, Growth & Monetization | Haiku | medium | $0.02 | −97% |
| AIBPD-08 · MIRACH, Product Marketing | Haiku | medium | $0.02 | −97% |
| AIBPD-09 · ALPHERATZ, Sales & Revenue | Sonnet | medium | $0.31 | −45% |
| AIBPD-10 · RASALHAGUE, Business Development | Haiku | medium | $0.08 | −89% |
| AIBPD-11 · KOCHAB, Customer Success & Retention | Sonnet | medium | $0.36 | −48% |
| AIBPD-12 · DENEBOLA, Product Portfolio & Roadmap | Sonnet | medium | $0.36 | −50% |
| AICA-01 · VEGA, Director | Sonnet | medium | $0.62 | −46% |
| AICA-02 · RIGEL, Security Architect | Haiku | medium | $0.07 | −91% |
| AICA-03 · BETELGEUSE, Application Security | Haiku | medium | $0.04 | −95% |
| AICA-04 · ALNILAM, Cloud Security | Haiku | medium | $0.02 | −97% |
| AICA-05 · ALNITAK, Network Security | Haiku | medium | $0.06 | −93% |
| AICA-06 · MINTAKA, Identity & Access Management | Haiku | medium | $0.07 | −91% |
| AICA-07 · SAIPH, SOC & Threat Detection | Haiku | medium | $0.14 | −84% |
| AICA-08 · ELNATH, Incident Response & Forensics | Sonnet | medium | $0.48 | −43% |
| AICA-09 · WEZEN, Vulnerability Management | Haiku | medium | $0.08 | −91% |
| AICA-10 · SARGAS, Risk & Compliance Auditor | Haiku | medium | $0.19 | −80% |
| AICA-11 · ATRIA, Penetration Testing | Sonnet | medium | $0.37 | −44% |
| AICA-12 · NUNKI, Security Awareness | Haiku | medium | $0.04 | −95% |
| AIPCA-01 · ARCTURUS, Director | Sonnet | medium | $0.49 | −47% |
| AIPCA-02 · ALIOTH, GDPR | Sonnet | medium | $0.32 | −48% |
| AIPCA-03 · DUBHE, Privacy Legal | Haiku | medium | $0.03 | −97% |
| AIPCA-04 · ALKAID, DPIA & Risk Assessment | Sonnet | medium | $0.47 | −57% |
| AIPCA-05 · MIZAR, Privacy Security | Sonnet | medium | $0.36 | −56% |
| AIPCA-06 · MERAK, Data Governance & Retention | Haiku | medium | $0.10 | −88% |
| AIPCA-07 · ALCOR, Third-Party & Vendor Compliance | Sonnet | medium | $0.39 | −48% |
| AIPCA-08 · PHECDA, Data Subject Rights | Haiku | medium | $0.07 | −92% |
| AIPCA-09 · MEGREZ, Data Breach Response | Sonnet | medium | $0.46 | −53% |
| AIPCA-10 · THUBAN, Compliance Auditor | Sonnet | medium | $0.41 | −48% |
| AISA-01 · SIRIUS, Director | Fable | high | $4.17 | +266% |
| AISA-02 · ALTAIR, Architect | Sonnet | medium | $0.32 | −50% |
| AISA-03 · ALDEBARAN, Functional Analyst | Sonnet | medium | $0.34 | −57% |
| AISA-04 · ANTARES, Backend | Sonnet | medium | $0.36 | −59% |
| AISA-05 · SPICA, Frontend | Opus | low | $0.72 | −11% |
| AISA-06 · POLLUX, Full Stack | Sonnet | medium | $0.36 | −56% |
| AISA-07 · FOMALHAUT, Database | Sonnet | medium | $0.32 | −63% |
| AISA-08 · DENEB, QA | Haiku | medium | $0.02 | −97% |
| AISA-09 · REGULUS, Application Security | Sonnet | medium | $0.35 | −46% |
| AISA-10 · CASTOR, DevOps | Sonnet | medium | $0.40 | −54% |
| AISA-11 · BELLATRIX, Performance | Sonnet | medium | $0.35 | −52% |
| AISA-12 · MIRFAK, Code Reviewer | Haiku | medium | $0.06 | −93% |
| AIWDA-01 · CANOPUS, Director | Fable | high | $4.65 | +234% |
| AIWDA-02 · ACHERNAR, UX Researcher | Fable | high | $2.03 | +180% |
| AIWDA-03 · HADAR, UX Designer | Sonnet | medium | $0.38 | −51% |
| AIWDA-04 · ACRUX, Information Architect | Sonnet | medium | $0.41 | −49% |
| AIWDA-05 · MIMOSA, UI Designer | Fable | high | $2.92 | +221% |
| AIWDA-06 · ADHARA, Design System | Sonnet | medium | $0.44 | −47% |
| AIWDA-07 · SHAULA, Dashboard & Data Visualization | Sonnet | medium | $0.37 | −46% |
| AIWDA-08 · GACRUX, Accessibility | Sonnet | medium | $0.48 | −51% |
| AIWDA-09 · ALNAIR, Usability Auditor | Sonnet | medium | $0.37 | −53% |
| AIWDA-10 · AVIOR, UX Writer | Sonnet | medium | $0.40 | −47% |

The cost is the average of the runs on the agent's test case, in dollars at the API prices of 2026-12-24; for a director it is the whole department task, which is why it is higher. The projects are small: the figures compare the models, they do not predict your spending. The measurements (598 runs, 2026-12-24) are summarised in [`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#f144-every-role-on-five-configurations-2026-12-24).

- **Where you see it.** In `list_agents` and at the top of the agent's text ("Recommended model: Sonnet, medium effort…"). You choose the session model; the subagents of `init --subagents` already have it.
- **Subagents.** The subagents copied by [`init --subagents`](#new-project) into `.claude/agents/` already have `model:` and `effort:` set to the recommended ones. To change them, edit those lines (`fable`, `opus`, `sonnet`, `haiku` or `inherit`; `low`, `medium`, `high`, `xhigh` or `max`). Subagents copied by an earlier version keep the models they had.
- **Fable.** It is the most expensive model and, depending on your plan, it may have a limit of its own or use paid credits: check before starting the subagents of AISA-01, AIWDA-01, AIWDA-02 and AIWDA-05. With `model: opus` the two directors missed two or three more defects out of 33 and 61; the other two found the same ones as Fable, except one in one run, but almost never wrote the JSON block of the department's format.
- **Session.** In Claude Code you change the session's model with `/model`.
- **Review.** The departments' rules ask an agent on a smaller model to propose a review on Opus or Fable when it finds a P0 or P1 finding or is unsure.

## Measuring an agent

The recommended models come from our measurements. With `eval` you can repeat them in your environment (client, model, effort) on five test cases in the package, one per department: `aibpd-turnio`, `aica-order-portal`, `aipca-language-school`, `aisa-warehouse-manager` and `aiwda-turnio-dashboard`. The method is the one of our measurements ([`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#measuring-with-eval)), in three steps. Ask the model, for example: "Measure AISA-04 with AIgentrica's eval tool, on Sonnet".

1. `start` makes a fresh copy of the case's project in a temporary folder, whose name says nothing about the model, and returns the agent's text with the task of the case, for a new subagent with the model and effort to measure.
2. `submit` reads the subagent's report (findings in JSON with `file` and `where`), matches the findings to the expected defects by file and anchor, without a model, and returns the task of a blind evaluator: the anonymous report (from 2.12.0 also with neutral finding ids), the case card and the candidates.
3. `judge` reads the evaluator's verdicts and counts found, missed, false findings and valid extras, with our threshold: at least the defects of the reference minus one and no more false findings, where the reference is the best configuration we measured for that agent, on the counts in `examples/cases/references.json`. The result is saved in `~/.aigentrica/eval/`, one JSON per run, and the [panel](#local-panel) shows it under «Measurements».

The evaluator runs on your client's model: the server calls no model and sends nothing. Client, model, effort and tokens are the ones you declare. The same report with the same verdicts always gives the same counts. From the terminal the steps take files:

```sh
aigentrica-mcp eval start aisa-warehouse-manager AISA-04
aigentrica-mcp eval submit aisa-warehouse-manager AISA-04 report.md
aigentrica-mcp eval judge aisa-warehouse-manager AISA-04 report.md verdicts.json --model sonnet
```

The exit code is 1 if the report or the verdicts cannot be used, 2 for wrong arguments.

**With and without AIgentrica.** From 2.12.0 the same case can be run on the same model without the agent's text, to see what the text adds: these are the two arms of the comparison, `with` and `without`. Ask, for example: "Measure AISA-04 with and without AIgentrica, on Sonnet, two runs each". From the terminal add `--arm without` to all three steps:

```sh
aigentrica-mcp eval start aisa-warehouse-manager AISA-04 --arm without
```

`start` then gives only the task of the case and the report format, and the subagent does not use AIgentrica. The evaluator is not told which arm it is reading. `judge` applies no threshold to this arm, because the threshold measures the agent's text. The panel compares the two arms per case, agent, model, effort, package version and language: won if every run with the text beats every run without it (more defects or, with as many, fewer false findings), lost if the opposite, tied otherwise, with the extra tokens; with fewer than two runs in an arm the outcome is «too few runs». Results saved before 2.12.0 count as «with»; those saved before the result recorded its language form a group of their own, «language unknown». It does not apply to `orchestration-newsletter`.

Two more measurements since 1.5.0:

- **A department's team.** With the department's director as `agent` (for example `AISA-01` on `aisa-warehouse-manager`; every case has one) the subagent gets a single department task and works as the director: it chooses the specialists and loads them with `agent`. The report lists the agents loaded and, on every finding, the agent that found it; the evaluator judges it against all the tables of the card, and the result adds the team and, for each agent, the defects it found and its false findings.
- **Orchestration.** `eval start orchestration-newsletter` gives the request to try in a new project; `judge` with `session` (the Claude Code session file, a `.jsonl` in `~/.claude/projects/`) counts criteria C1–C6 from the tool calls alone, without reading the texts, and takes C7, the panel, as you declare it (`panel`). It holds if all seven pass. From the terminal: `eval judge orchestration-newsletter session.jsonl --panel`.

The cases are public and may end up in a model's training data: a result is an indication, not a certification.

## Library

A model's knowledge stops at its training date. Each department has a library of cards with recent knowledge (standards, laws, releases), each one checked against an allowed source of level 1 (standards bodies, authorities, legal texts) or 2 (official vendor documentation), with version, verification date and a date by which to recheck it. For example OWASP Top 10:2025, TypeScript 7.0, the AI Act dates after the AI Omnibus, WCAG 2.2. Cards exist in English and in Italian, like the agent files.

- Every agent's text contains, after the role file, the index of its role's cards, followed by «N other cards» (from 2.5.0; before, the whole department's); the model reads the ones the task needs with `library` and cites source and date, and `library` without cards lists them all. A card past its date is flagged for rechecking.
- A card stays in the department that owns it, but its roles may include agents of other departments: they receive it as «linked», with the owner in brackets (for example a privacy card on a law, linked to the design and business agents who apply it).
- Cards ship in the package (`agents/<department>/it/library/`, in English in `agents/<department>/en/library/`) and follow the same rules as role files: no links, HTML or commands. Source addresses live in `agents/<department>/sources.json` and never reach the model. The server stays offline: the library opens no connection.
- It is updated with package versions: a weekly detector, with no model, reads the feeds of the 191 sources and opens one list of news per department, with the roles that follow each source; new cards go in only after the owner's review, at most two a week. The rules are in [LIBRARY.md](https://github.com/flgisimone/aigentrica/blob/main/LIBRARY.md).

## Local panel

The panel is optional. With it, the server also opens a page on your computer where you follow your projects and make the choices the agent asks you for, instead of answering in the terminal. From 2.8.0 it is [one page for every project](#one-panel-for-every-project), shared by all your Claude Code sessions. From 0.8.0 it is on by default: ask "open the AIgentrica panel". From 1.21.0 the page opens in the browser at AIgentrica's first call of the session, once, if nobody is watching it; before, at the first choice to make. From 2.21.0 two commands turn it off and on in all your projects, from the next session; Workspace › Common settings and the [configuration](#configuration) form do the same:

```sh
aigentrica-mcp panel --off
aigentrica-mcp panel --on
```

**With the panel off** no session starts its process or opens the browser, and the work goes on in your client:

- **Questions** arrive in the chat, with the client's choice menu if it has one. `ask_user` stays among the tools and tells the model to ask there: the `AGENTS.md` files of your projects need no change.
- **Agent calls and reports** are still saved on your computer, in the [session history](#session-history), which has a switch of its own. Questions asked in the chat are not saved.
- **The [Design Studio](#design-studio)** needs the panel: `design` says so and does nothing.
- **To see the page once**, use `aigentrica-mcp panel` or the icon: it stays off for the sessions.

The `--no-panel` or `--panel` option in the server command wins over this choice: if there is one, `panel --on` and `--off` say so and print the command that removes it.

Then ask the agent to open the panel (`open_panel` tool): the page opens in your browser. From 1.8.0 it is built with React and has the look of the site. On the left a sidebar (on a phone a menu at the top) with the views in three groups, Session, Cowork (from 1.19.0) and Project, that open and close (from 1.18.0, remembered in the browser) and collapse to icons; a badge only where something needs you (questions, P0–P1 findings); at the bottom the phase in progress, the folders the panel reads with the branch and changed files of each (plan and code, when they are in two folders), and the connection state with the time of the last update. A top bar on every view (from 1.13.0) has where you are, the connection state, **Search** (⌘K or Ctrl K: views, conversation channels, agents, phases, findings and the actions that work in the session), the language (Italian or English), the theme (dark or light), System, attention and, from 2.12.4, Usage and Measurements as icons (on a phone they are in the menu). Language and theme are preferences of the browser, kept in its storage and never sent to the server. A row of an agent, a call, a phase, a task or a finding opens the **inspector**, a side panel kept in the address that closes with Esc or Back. The **Needs you** button, on every view, opens a side panel with the pending choices, with options and reasons, whose answer, with an optional note, goes back to the agent; then the notices (new version, `plan/` changed without agents, plan to create, format errors and contradictions, with the `file:line` places to copy). The views:

- **Operations**: the state of the project in six numbers (working out of the agents used, waiting for you, no report, open questions, open P0 and P1 findings, tokens of today and of the last 7 days), what needs you with its action and, from 2.8.0, one card for each live session of the project, with its questions and the agents at work; with no session open, the time of the last one and its conversation; from 2.14.0 **New session** in its header, which opens Claude Code in the project folder with no message (a `claude-cli://open` link), or copies the folder if nothing opens; the panel shows state and does not start or stop agents;
- **Activity**: every call, report and question of the session, the latest first, with a filter and, from 1.22.0, a search by text and agent kept in the address, and «Pause», which counts the new rows and lets them in when you resume; from 1.16.0 **Earlier sessions** of the project (from 2.12.5 a tab of its own, `#/activity/past`, which Agents links to, opened directly when the project's folder is gone) from the [session history](#session-history), each opening with its calls, reports, questions and answers, and a note saying whether the history is on, where and how to turn it off;
- **Agents**: the state of every agent comes only from the calls of the session (at work, coordinates, report sent, no report, waits for you, never called), in four sub-views (from 2.12.4 the page opens on the **Graph**, the first tab): **Catalog** (every AIgentrica agent as a card, with search, filters by department and state and sort in the address; with `--agents` it marks who is outside the team), **Timeline** (one row per call, the latest first), **Graph** (from 1.14.0 in place of the lane map: an arrow between two consecutive calls, «Hide the finished» and the list of handoffs below; from 1.22.0 a timeline: one row per department and one node per turn of an agent, an agent called again comes back further right, so the arrows always go forward; a carousel that opens on the latest turns) and **Claude Code subagents** (type, description and state). A row opens the detail: the whole task, the report the agent sent with the `report` tool, the earlier calls and «Rate»;
- **Conversation** (from 1.19.0): the session as a conversation, oldest first: the task of every call, its report, the questions with your answers and note, and the panel's notices, each with its kind, agent, role, time and links to the agent, to the backlog task given with `task_id` and to its phase. Channels: «Session» and one per department used, with the new messages since you last looked (counted in the browser); an open question has «Answer». The earlier sessions of the [session history](#session-history) open in the same view. Read-only: nothing is written from here but the answer to a question, and the page says that agents are run by the client's model, so there is no «online». From 1.22.0 the messages scroll in their own area that opens on the latest, like a chat: a new message keeps you at the bottom only if you were there, otherwise «New messages» takes you down; a search by text and agent filters them, with the count, and «Show in conversation» brings a result back into its context. An agent's inspector has the same conversation, its own, in the «Conversation» tab;
- **Decisions** (from 1.19.0): the «Decisions» table of `plan/README.md` with the status as written (accepted, superseded with a link to the decision that replaced it, or none), the «Proposals to confirm» of the phase in progress and the answers given in the session, with search and a status filter; read only when the view opens or the plan changes, through a read-only route; nothing is approved from here;
- **Plan**: the phase in progress with goal, tasks done out of the total, its open findings (each opens in the inspector), backlog with the outcome of each task and acceptance criteria; from 2.7.0 **Resume in Claude Code**, the resume message from the plan in a `claude-cli://open` link for the project folder (Claude Code asks to confirm the folder and sends nothing without Enter), or to copy; the agents called in the session, by department; all phases with the current one marked;
- **Roadmap** (from 1.18.0): every phase of the plan with its status, the tasks done out of the total (cancelled ones left out), the issue and the phase in progress marked, in three sections (in progress, to do and on hold, completed), with a search by phase id and title from 1.22.0; no dates, the plan has none;
- **Backlog** (from 1.18.0): every task of every phase in one table, with phase, state, department and priority, a search and filters kept in the address; a task opens in the inspector with its state, the phase's criteria and findings, the findings it cites by id and the calls made for it with `task_id`, from every session of the [session history](#session-history) (with the history off, from this session), each with its report and the questions asked meanwhile;
- **Dev Room** (from 2.15.0): the project's Design Studio, from 2.16.0 its app running on `localhost`, and a terminal in the project folder, in one view: see [Dev Room and terminal](#dev-room-and-terminal);
- **Kanban** (from 1.18.0): the tasks by state, of the phase in progress, of one phase or of the whole project, in lanes by phase or department if you want; read-only, like the whole panel: the state changes in the plan file;
- **Findings**: open findings from phases and audits, one table per priority, with search and filters for department, priority and status kept in the address, each option with its count; the source opens its phase or gives the audit path to copy. From 1.15.0 a finding opens in the inspector with what its audit file says (description, evidence, rationale, recommendation, where, issue, challenges), read only when it opens through a read-only route that accepts only the files and ids the server lists itself;
- **Measurements** (named Ratings until 2.1.0): a summary (saved measurements, the last one; no score out of 100), from 2.12.0 the comparison with and without AIgentrica (cases won, tied and lost, extra tokens; the commands to start one while there is none), the history of the `eval` measurements by case and agent with the last against the one before, and the measurements, which stay on your computer; a measurement opens in the inspector;
- **Usage**: the tokens spent in the project with Claude Code: total, input and output of the last 7 days against the 7 before, a chart of the 14 days, and the breakdown by day, agent (subagent), model and session with input, output and the share read from cache; every chart is also a table or a list. From 1.15.0 no money: Claude Code's files carry no reliable prices, so the panel shows only measured tokens. With a client other than Claude Code usage is not available: the server does not estimate it;
- **System**: the preferences of the browser (language, theme dark, light or match system, collapsed sidebar, reduced motion) and the state of the panel, read only (address, version, server language, session history on or off, folders); from 2.4.0 also how to reopen the panel, and from 2.14.0 the **Open the panel** card with the commands that make and remove the icon. From 2.13.0 it also has the language of the open project (as the server or a language of its own, from the next session), the [automatic update](#automatic-update) with its switch, the version in use, the last check, update and error, and, while some registered project still has an installation of an earlier version, [Migration](#projects-of-earlier-versions) with a preview and a confirmation. When something stops the automatic update (a refused version, the one in use deprecated, npm missing), the sidebar shows «Update to check», which leads there.

When the session ends a banner says from what time the data is and the forms are disabled. When a new agent starts working, or a new question arrives, the page says so with a short notice, and the timeline marks the new calls. With «Turn on notifications» it also shows a system notification when the panel tab is not in view; it needs the browser's permission, and the browser shows it, without external services. The page and its fonts (Inter and JetBrains Mono, under the SIL Open Font License, included) come from the package: no external resources.

For the panel the model has four more tools; with the panel off they answer as described above, and `report` saves in the session history:

| Tool | Input | What it does |
|---|---|---|
| `open_panel` | none | opens the page in the browser; with a page already open, it shows a notice there with «Go to the project» instead of opening another; from 2.14.0 it returns an address, with a one-time code, only if the browser does not start |
| `ask_user` | `question`, 2–4 `options` (`label`, `description`), optional `header` and `multiple` | shows the choice in the page and returns the answer |
| `report` | agent `id`, `summary` (at most 4000 characters) | saves in the panel the report of what the agent did; each agent's text asks to send it at the end of the task. From 0.15.0, if the handover lacks an outcome, findings or open questions, it saves it anyway and tells the model |
| `design` | `action` (`brief`, `screens`, `notice`, `store`, `review`, `authorise`, `import`), `project` and the fields of the action | the [Design Studio](#design-studio): saves briefs and screens in `design/`, reads the screens of the plan, asks the notice, the reviews, the authorisation and the imports from Stitch in the page |

If the page is not open, `ask_user` opens it. The client waits for the answer as long as the server sends progress notifications (up to 4 hours; 25 minutes with a client that does not request them), then the agent asks in the terminal. The client's own questions, such as tool permissions, stay in the client.

**What the panel does.** From 2.8.0 the panel is a process of its own, started by the first session that needs it and shared by all of them; it opens one port on `127.0.0.1` only. For each [registered](#one-panel-for-every-project) project it reads `plan/`, `audit/`, `design/` and the git status (`git status`) of its folder and, when you open Operations or Usage, the files Claude Code saves for that project (`~/.claude/projects/<project>/`), taking only token counts, model and day, and from the transcripts of the subagents only the time of the first line and, from their `.meta.json` files, type, description and state. Claude Code does not document the content of the `.meta.json` files: if it changes, the subagent still appears, with «format not recognised». Calls, reports and questions come from the [session history](#session-history) and from the files of the open sessions; a project that is not registered shows only its questions, until you add it. The panel writes only its address in `~/.aigentrica/panel.json` and your answers next to their questions, outside the projects; it sends no data off your computer, except the reads of the state from `api.github.com` for a project registered with [`projects github`](#diagnostics-and-backup) and, from 2.11.0, the [writes you approve](#approved-writes-on-github) in its page. The page opens only with the random token in the URL, exchanged for a cookie; from 2.14.0 the browser gets a one-time code instead (`/?c=`, valid 60 seconds and once), so the token no longer ends up in the browser history or in the browser's command line; requests from other sites, with another `Host` or, for writes, with another `Origin` are refused. The panel needs the local network and `git`: with the Node permission model recommended above it does not start, and the server works without it (with an explicit `--panel`, instead, it stops with a message).

#### One panel for every project

From 2.8.0 there is one panel for all your projects and all your Claude Code sessions, instead of one per session. Its address stays the same while it runs, so a single tab follows every project.

- **Selector.** At the top of the sidebar: the project you are looking at, or «All projects». Each row has the name, the questions waiting for you and the live sessions; a dot on the button counts the questions of the other projects, so a question is never hidden because you are looking at another project. The project is in the address (`#/plan?project=<id>`), so two tabs can show two projects.
- **New project.** From 2.20.0 «Add project» has two tabs: a folder that already exists, or a new project. Write name, folder and language and, if you want, the connection to GitHub (`gh` is needed only for that): the Dev Room opens a terminal beside the commands to copy, written for your shell, and «Open the project» once [`init`](#new-project) has registered it. The panel does not run the commands and does not read the terminal; on Linux you copy them into your own.
- **Common settings.** From 2.20.0, in the Workspace: AIgentrica's [configuration](#configuration), the values already filled in for new projects and the [common rules](#common-values-and-rules).
- **Workspace.** «All projects», or from 2.12.5 the **Workspace** item at the top of the sidebar, opens the Workspace (inside it the same item leads back to the last project): one card for each project with its phase, sessions and questions, the activity and the usage of all projects together, and the folders with a live session that are not registered yet, with «Add to the registry», which shows the whole path and asks you to confirm.
- **Registry.** The projects are those in `~/.aigentrica/projects.json`, which you change with [`projects`](#diagnostics-and-backup) or from the Workspace. It is the only file with the paths of your folders; everywhere else, in the address, in the session files and in the history, a project is a hash of its path (`<id>`). The panel reads the files of a project only if it is in the registry, and only inside its folder. A folder that is no longer there stays in the list as «Folder not found», with its history and usage readable, until you remove it. From 2.14.0 **Add project**, in the selector, the Workspace, the empty registry and «Folder not found», registers a folder in two steps: you write or paste its full path, the panel checks it and shows what it found (a git repository, `plan/`), and adds it only after your confirmation. Network paths and incomplete paths are refused before the disk is touched.
- **Sessions and questions.** While it is open, each session writes a small file in `~/.aigentrica/sessions/` (project, session, version, process), refreshed every minute and deleted when the session ends; the path is in it only while the folder is not registered. A question waits in `~/.aigentrica/questions/<id>/` until you answer it from the panel, then both files go. If the panel is closed when a question arrives, the session starts it again and the question shows up. The files of sessions that ended are deleted when the panel starts, by `history --clear` and by `projects remove --history`.
- **When it closes.** From 2.14.0 it stays on while a page of the panel is open; after that, 15 minutes after the last session ends and the last question is answered. The next session, `panel` or the icon start it again; the token changes, the port does not. An icon or a `panel` of a newer version restarts a panel of an older one.
- **With the history off.** The panel shows the open sessions and their questions, but not the agents and the activity, which come from the [session history](#session-history), and says so.
- **Different versions.** A session and the panel can be of different versions. If their files do not match, the page and the session say which version is running and what to do: with the [automatic update](#automatic-update) the sessions move to the new version by themselves, otherwise update `@aigentrica/mcp` and reconnect AIgentrica in every Claude Code session (`/mcp` › reconnect); the old panel closes by itself 15 minutes after its last session. A session of a version before 2.8.0 keeps its own panel, on its own port, until you reconnect it; the addresses it wrote in `~/.aigentrica/panels/` are deleted once that session has ended.
- **Files.** `projects.json`, `panel.json`, `sessions/` and `questions/` are in `~/.aigentrica/`, folders readable only by your user (0700, files 0600). A file that is not a regular file of your user, or of a format the panel does not know, is not read; one of an unknown format is never deleted. On Windows the 0600 and 0700 permissions do not apply: what protects the files is your user profile folder, as for the [configuration](#configuration).

#### Opening the panel

From 2.4.0 a closed tab can be reopened without asking Claude and without a call to the model:

```sh
aigentrica-mcp panel
```

From the project's terminal, or in Claude Code with `!aigentrica-mcp panel` (the `!` runs the command without the model); with the package installed globally, `aigentrica-mcp panel`. From 2.8.0 the command opens the single panel on the nearest registered project, going up from the current folder, and starts the panel if it is not running; it prints the address only if the browser does not open, because launched with `!` the address ends up in the conversation. If the panel does not start it says so and exits with code 1 (2 for wrong arguments). When you close the last panel tab, the next answer of a tool reminds the model to tell you the command, once per session; the browser does not reopen by itself.

- **Where the address is.** In `~/.aigentrica/panel.json`, with the port, the version and the panel's process, readable only by your user (folder 0700, file 0600), deleted when the panel closes. Until 2.7.0 each session wrote its own in `~/.aigentrica/panels/`.
- **Subprojects.** The command takes the nearest registered folder, going up: from a subproject that is not registered it opens the parent's project; if no folder above is registered, the folder you are in, which shows only its questions until you add it.
- **Port.** From 2.8.0 always 29990, or one of the next nine if it is taken, so a bookmark keeps working. The token changes each time the panel starts: a page of a panel that has closed or restarted says so and gives the command.
- **Icon.** From 2.14.0 `aigentrica-mcp panel --icon` makes an icon that starts the panel and opens it, with no terminal and no Claude Code session. On macOS it is the `AIgentrica` app in `~/Applications` (Launchpad, Spotlight, the Dock): at every click it looks for Node 22 or later (also with nvm) and says so if it is missing. On Windows it is a shortcut in Start › AIgentrica, which you can pin to the taskbar. If your default browser is Chrome, Edge, Brave or Chromium the panel opens in a window of its own, otherwise in a tab; from 2.15.0, with Chrome, Edge or Brave, in a browser profile of its own in `~/.aigentrica/browser/`, without extensions or sync, because of the [terminal](#dev-room-and-terminal). The icon runs the version the [launcher](#automatic-update) installed. On macOS, the first time the panel reads a project in Documents, Desktop or Downloads, the system asks you to allow AIgentrica: if you refuse, the panel says so and where to allow it again (System Settings › Privacy & Security › Files and Folders). `aigentrica-mcp panel --no-icon` removes the icon and, on macOS, that permission.
- **As an app.** In Chrome and Edge, browser menu › Install AIgentrica: the panel opens in its own window with the icon in the Dock or the taskbar, and works while a Claude Code session with AIgentrica is open. Not in Safari, whose web apps have separate cookies and would always open on the refusal page. No service worker: nothing stays in the browser when the session ends.
- **New session.** With no session open, Operations shows the time of the project's last session from the [session history](#session-history) and its conversation; with the history off it starts empty.

#### Dev Room and terminal

From 2.15.0 Project › Dev Room opens your computer's shell in a registered project's folder, as in the VS Code terminal: zsh or bash on macOS, PowerShell, cmd or Git Bash on Windows (a Git Bash installed for your user only is found with `CLAUDE_CODE_GIT_BASH_PATH`). There you write `claude`, or anything else, with your own access and its costs: the panel starts no commands, never writes in the terminal, and neither saves nor sends its text. On Linux the terminal is not available yet.

- **The view.** From 2.16.0, from 1024 px up, two columns under the studio's bar. On the left, two thirds of the width: «Environment» and «Projects» (the studio's Layers) beside the canvas, and below them the terminals in tabs, with a handle for their height (drag, ↑ ↓, double click), remembered in the browser. On the right the agents' questions at full height, answered without leaving the view: the options as a list, «Other» for an answer of your own or a note, then «Send». The panel's sidebar is collapsed there unless you open it. A revision waiting opens in the full-window studio, where it is approved. Below 1024 px only the terminals, with a bar for the studio, the app and the questions.
- **Your app.** From 2.16.0 the canvas also shows the project's app. Start it yourself in the terminal, then write its port in «Environment» (`3000`, or an address such as `localhost:5173/app`) and press «Connect»: the panel does not start or stop the server and does not read its output, it only asks the port whether it answers, every 5 seconds until it does. «View» chooses Prototype, App or Compare, where the app opens on the route of the screen beside it; the device applies to both. The address is saved per project in the browser, only `localhost` and never the panel's port. If the app forbids being shown inside another page (`X-Frame-Options`, `frame-ancestors`) the panel says so and offers «Open in the browser»; use it also to sign in, because the browser does not send the app's `SameSite` Lax (the default) or Strict cookies in the frame.
- **The app's frame.** The app runs in a sandboxed frame of another origin, which reaches neither the panel nor the terminal. After you click in it, though, its code can take the keyboard focus: the terminal takes it back when the pointer is elsewhere in the page, but the first keys, or all of them if the pointer stays over the studio or outside the window, may reach the app. Connect only apps whose code you trust.
- **Terminals.** «New terminal» with project and shell, up to 8. They stay alive while you move between views and close with the page, after the browser's confirmation. A paste of several lines, or with control characters, asks to confirm before reaching the shell. Ctrl+Shift+E brings the focus to the terminals; a screen reader mode shows the buffer as text.
- **Pairing.** The first terminal of a browser asks for a 6-digit code that the panel shows only in a window of your system (on Windows it does not end up in the event log). The pairing gives the page a key of its own, kept in the browser: every terminal request needs it together with the panel's cookie, so the token read from disk, or the cookie alone, which the browser also sends to the other ports of `127.0.0.1`, does not open a shell. Once per browser and per panel start.
- **The shell's environment.** It starts in the project folder, with `TERM=xterm-256color`, without the variables of the Claude Code session that started the panel; those of access and configuration stay.
- **Lifetime.** A terminal open counts as activity: the panel does not close for inactivity. «Restart» with terminals open says how many and asks to confirm, because it closes them. When the panel stops, or is killed, no shell is left: on macOS the shells get SIGHUP and, after 3 seconds, SIGKILL; on Windows their pseudo-console closes.
- **node-pty.** The package includes [node-pty](https://github.com/microsoft/node-pty) 1.1.0 (MIT), with its compiled files for macOS and Windows, trimmed and checked file by file against a list at every release; it is loaded only when you open the first terminal.
- **Turning it off.** In Claude Code `/mcp__aigentrica__configure` › «Terminal in the panel», or `"terminal": false` in the [configuration](#configuration), then restart the panel: the terminal routes answer 404 and node-pty is never loaded; its files stay in the package.

**Residual risks**, accepted for this release and repeated in the notice before the first terminal:

- **Browser extensions.** An extension that can read and change every site can also use the terminal. From the [icon](#opening-the-panel), with Chrome, Edge or Brave, the panel opens in a profile of its own in `~/.aigentrica/browser/<browser>`, without extensions or sync; in a tab of your usual browser, or with another browser, use a profile without extensions.
- **Third-party code.** node-pty has no provenance of its own: its compiled files are those of the npm package of the version above, checked against their fingerprints, inside AIgentrica's package, which has provenance.
- **Shared Windows computers.** With several users signed in at once, the terminal's internal connection (ConPTY's pipe) has the system's default permissions.

#### Design Studio

From 1.30.0 AIBPD and AIWDA design the screens of a feature before AISA implements it, in `design/<project>/` of the project folder, next to `plan/`, versioned in git: `brief.md` (Product Brief and Design Brief), `screens/<screen>/<n>.html` (one file per revision, never overwritten) and `design.json` (closed schema: states, notice, approvals). The screens can come from [Google Stitch](https://stitch.google.com/), configured as an MCP server of your client next to AIgentrica, or be written by the model: Stitch is optional.

- Before the first screen from Stitch of a project the `design` tool shows a notice in the panel: prompts and screens go to Google, a sample may be read by human reviewers, training stays off unless you turn it on, the feedback sends the content. Only sample data, never real data. `design.json` records the text's version and the date, nothing about you.
- Approving a revision and authorising the implementation are two separate questions, asked in the panel by the server: what is recorded is your answer.
- From 2.3.0 the screens come from the plan: `screens` reads the «## Screens» tables of `plan/` (route, phase, optional device; the id comes from the route), writes them in `design.json` and one prompt per screen in `brief.md` › Screens. `store` refuses an id outside that list unless `extra` gives the reason, and takes the HTML from a file with `path`, so it does not pass through the model's context; the answer gives its bytes and sha256. `import`, with Stitch's `list_screens`, asks you in the panel where each screen not yet stored goes: a screen of the plan, off plan with a reason, or discarded. `brief` with `section` changes one section of `brief.md`. `check` warns about screens of the plan without revisions and screens off plan without a reason.
- From 2.7.0 mobile first: a plan row without a device is the mobile version, and a tablet or desktop version of a route is stored only after its mobile one; an off-plan screen joins its route's versions with `route`. The Stitch entry written by the panel has `timeout: 600000`, because Claude Code waits 60 s per request on an HTTP server and a generation can last minutes: if you configured Stitch before 2.7.0, add `"timeout": 600000` to its entry in `~/.claude.json`. After a timeout do not call Stitch again: the generation goes on at Google, check with `list_screens`.
- From 2.7.0 a full-screen studio (from 2.15.0 «Design Studio» under «Dev Room» in the sidebar, and at the top of the [Dev Room](#dev-room-and-terminal)): Layers with the routes and their device versions, a canvas with the screen at its device's real size (zoom, fit, pan by keyboard or mouse) and an Inspector with revisions, comparison and brief; it updates by itself when `design/` changes. From 2.15.1 the left button drags the canvas, also over the screen, and «Interact» (I) gives the clicks to the prototype; zoom goes from 25 % to 200 %, and in the studio Ctrl/⌘ + `+` `-` `0`, Ctrl/⌘ + wheel and pinch zoom the canvas, not the page.
- The studio shows projects, screens and revisions, read only: the plan's screens in its order, with «To do» for those without revisions, then those stored off plan with the reason, with the preview and the comparison of two revisions. The preview runs in a sandboxed frame that cannot read the panel; it loads styles from `cdn.tailwindcss.com` and fonts from Google Fonts, as the HTML of Stitch requires: your browser contacts them, without the screen's content and without referrer.

#### Session history

From 1.16.0 the calls to agents (with the whole task), the reports, the questions of `ask_user` and your answers (with the note) stay on your computer after the client closes, so the panel shows the earlier sessions of the project under Activity. It is on by default; the panel, `install`, `panel --off` and `status` say so.

- **Where.** In `~/.aigentrica/history/<project>/` (on Windows `C:\Users\<name>\.aigentrica\history\`), one JSON Lines file per session, folders readable only by your user (0700, files 0600). `<project>` is a hash of the project folder's path: the path is not written. Nothing is written in the project, so nothing ends up in git. With a [support folder](#support-folder) the project is the folder the server runs in, where `plan/` is.
- **What.** Only what the panel shows: time, agent (id, code name, role, department), task, report, question with its options, chosen options and note. No paths, environment variables, tokens or client data.
- **How long.** 90 days and 50 sessions per project, whichever comes first, plus a size limit; older files are deleted when the server starts, also for projects you no longer open and, from 2.21.0, with the panel or the history off.
- **Who reads it.** Only the panel, through read-only routes with the same protections as the rest of the page. No tool reads it: it never goes back to the model, and nothing sends it to AIgentrica or anyone else.
- **Turning it off.** From 2.21.0 `aigentrica-mcp history --off`, and `--on` to turn it back on, in all your projects from the next session; or «Session history» in the [configuration](#configuration), or `--no-history` in the server command. With Node's [least privilege](#installation) permissions it stays off.
- **Without the panel.** From 2.21.0 calls and reports are saved with the panel off too; questions are not, because they are asked in the chat. If your panel was already off before 2.21.0, nothing was being saved and it stays that way until you run `aigentrica-mcp history --on`; AIgentrica tells you once.
- **Deleting it.** From the project folder: `history` shows its state, `history --clear` lists what it would delete and `history --clear --yes` deletes it; `--all` acts on every project. From 2.8.0 it also deletes the files of the sessions that ended and their questions; `projects remove <project> --history` deletes the history and the questions of a project you take out of the registry.

```sh
aigentrica-mcp history --clear
```

Whatever you write in a task or a note is kept as it is: if you paste a secret by mistake, `history --clear --yes` removes it.

**Format of `plan/` and `audit/`.** The panel reads the plan format created by `init`, in English or in Italian (shown here in English, with the Italian names in brackets), the same as the [`plan/`](https://github.com/flgisimone/aigentrica/tree/main/starter/en/plan) and [`audit/`](https://github.com/flgisimone/aigentrica/tree/main/starter/en/audit) of the `init` template; if something is missing, the page says what. If the plan is missing or has no phases yet, the page says so as information, with the ways to create it ([existing project](#existing-project)).

- `plan/README.md` with a `## Phases` (`## Fasi`) section and a `| Phase | File | Content | Status |` table, the file as a link (`[00-base.md](00-base.md)`). Status: `to do`, `in progress`, `on hold` or `completed` (`da fare`, `in corso`, `sospesa`, `completata`); `on hold` is for a phase that is open but waiting for someone else (since 1.21.0), and `suspended` is accepted too. The start of the status counts, so `completed (0.10.0)` is completed. The open phase is the one of the last `task_id` given to `agent` in the session, if it is not completed or on hold; else the first in progress, else the first not completed or on hold. More phases in progress are allowed: `check` gives a warning that names the one shown, not an error.
- Optional, in `plan/README.md`: a `## Decisions` (`## Decisioni`) table with a `Status` (`Stato`) column, where a replaced decision says `superseded by «Topic»` (`sostituita da «Tema»`) and keeps its row.
- In the phase file: `# Title`, a `**Goal**: …` (`**Obiettivo**`) line, `## Backlog` with the `| # | Task | Priority |` table, `## Acceptance criteria` (`## Criteri di accettazione`) and `## Done` (`## Fatto`) as lists; a task is done when its id appears in bold under «Done» (`- **F0-01** …`). `## Open findings` (`## Rilievi aperti`) is a list, with the priority (`P0`–`P3`) in the text; an item that says «resolved» or «closed» («risolto», «chiuso») stays in the plan but the panel does not show it. Optional, under the goal, an `**Issue**: #12` line or one with the full address of the GitHub issue (from 1.12.0): the panel shows it as a link, built from the `origin` remote of the code repository without calling GitHub; `check` reports a value in another form. `## Retrospective` (`## Retrospettiva`), from 1.10.0 in the template, says what to change in the way of working: «no change», a row in «Decisions» or a task of a future phase.
- Optional in the backlog, from 1.18.0, the `Status` (`Stato`) and `Department` (`Reparto`) columns, found by their header in any position: the state is one of `to do`, `in progress`, `blocked`, `in review`, `done`, `cancelled` (`da fare`, `in corso`, `bloccata`, `in revisione`, `fatta`, `annullata`), the department one or more acronyms or agent ids separated by commas (`AISA, AIWDA-03`). With the column the panel shows its state; without it, «done» or «to do» from «Done». A backlog without them reads as before. Example: `| # | Task | Status | Department | Priority |`.
- Optional in the backlog, from 1.24.0, the `Depends on` (`Dipende da`) column: task ids `FN-NN` separated by commas, also of other phases; `—` or an empty cell is none. A task in «Done» is the line that names it in bold (`**F3-02**`) or starts with `- F3-02:`; in a phase not completed with the `Status` column, a task done has evidence in its entry: a commit between backticks (`` `a1b2c3d` ``), a command between backticks with its outcome, or a file in `audit/<id>/evidence/`.
- State on GitHub, from 2.9.0, for a project registered with `projects github`: the tasks are read from the private state repository, `plan/` keeps `README.md` and the phase files with goal and criteria, without backlog. A milestone `FN — …` is a phase (closed: `completed`; `on hold` comes from `plan/README.md`); an issue `FN-NN — …` with that milestone is a task; the labels `prio:` (exactly one of `P0`–`P3`), `rep:` (acronyms or agent ids) and `stato:` (only on open issues: a closed issue is `done`, closed as not planned `cancelled`); the dependencies are the «blocked by» relations; a task done ends its description with the evidence link (a commit or a file of `audit/<id>/evidence/`). Only issues of owners, members and collaborators are read. `check` reports a milestone or an issue without its id or in another phase's milestone (left out of the state), a missing or repeated `prio:`, an unknown `rep:` or `stato:`, a `stato:` on a closed issue and a task done without evidence while its milestone is open. Without the token or the network, `plan/` is read with a notice.
- `audit/<folder>/<file>.json` with `agent` (`agente`, e.g. `"AICA-02 · …"`, which gives the department) and a `findings` (`rilievi`, or `observations` in the design department's format) list of objects with `id`, `title`, `priority` and optional `status` (`titolo`, `priorita`, `stato`); a finding whose status says «resolved» or «closed» is not shown.

#### Format check

From 0.15.0 the server checks, without models, the shape of the `plan/` and `audit/` files: tables and sections of the format above, required fields, unique ids, phase files that exist, `P0`–`P3` priorities where the backlog has the «Priority» column and, for a closed finding, the evidence (`evidence`, `evidenza`). From 1.18.0 it checks the values of the optional `Status` and `Department` columns (a state of the list, an acronym or an agent id of the catalogue) and reports a seventh contradiction: a task whose `Status` says done when it is not in «Done», or the other way round, compared only when «Done» names tasks by id in bold. It also reports six contradictions, with both locations and without choosing which one holds: the same finding id in two files with a different title, priority or status; a closed finding without evidence; a closed finding with an open challenge, with the evidence of both; a `completed` phase with `P0` tasks that do not appear in «Done»; from 1.9.0, a `completed` phase whose checks are missing, empty or without a command between backticks with its outcome on the same line (`## Checks`, `## Verifiche`, or the older `## Outcome`, `## Esito`, `## Verifica`; e.g. `` - `npm run verify`: 120/120 ``); from 1.10.0, a `completed` phase whose «Retrospective» section is there but empty, or holds only the template comment (a phase without the section is not reported). Whether the command really ran is not knowable from the file. From 1.10.0 a decision `superseded by` a topic that is not in the «Decisions» table is a format error. A challenge (from 1.6.0) lives in the challenged finding: `challenges` (`contestazioni`), a list of `{ by, evidence, status, decided_by, reason }` with status `open`, `accepted` or `rejected` (`aperta`, `accolta`, `respinta`); a decided challenge without `decided_by`, or a challenge without evidence, is a format error. It checks the structure, not the content, and changes nothing. The same check works in three ways: the `check` tool, which the server instructions ask to use after writing in `plan/` or `audit/`; the panel, which shows errors and contradictions in the notices area, with the count, what to do and the `file:line` locations; the command, for CI, which prints `file:line: cause` and exits with 1 if it finds something. From 1.21.0 it also gives warnings, which are not errors and do not make it exit with 1: more phases in progress, with the one the panel shows:

```sh
aigentrica-mcp check [project folder]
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
aigentrica-mcp init my-project --name "My project" --lang en
```

Without a folder it uses the current one; without `--name` the name is the folder's. It writes in the project's language: from 1.21.0 `init` asks for it (Italian or English) in a terminal; without one, as when Claude Code runs it, `--lang en` or `--lang it` is required, if the language is not in the [common values](#common-values-and-rules), and the system's language is never used implicitly. The language goes in the registry of projects, where `init` adds the folder (so the server, the agents and the panel stay in it; until 2.12 it was `--lang` in `.mcp.json`), and in a line of `AGENTS.md` that asks the model to answer in it. It writes:

- `AGENTS.md` and `CLAUDE.md` (rules for agents: tokensave, the Ponytail ladder, efficiency, checks, agencies) and `CONVENTIONS.md` (code, tests, phases, closing and release), with the stack-specific parts marked «to fill in»;
- `plan/` with `README.md` (decisions, glossary, phases) and `00-base.md`, the F0 phase to start from; `audit/` and `docs/`;
- `agents/`: the 56 roles of this version, in both languages (English in each agency's `en/` folder), which the model loads from the server with `agent`;
- only with `--subagents` (or if it is on in the [common values](#common-values-and-rules)), `.claude/agents/`: one Claude Code subagent per role in the chosen language, with the project name, which as its first step loads its agent from the server (so it appears in the panel). Since 0.10.0 they are not copied without the flag: the agents are consulted from the server one at a time, and subagents start only if you ask for them or for a parallel audit;
- `.github/workflows/ci.yml` (`npm run verify` and `verify:e2e`, skipped until F0 creates them), `.gitignore`, `.nvmrc`, `.env.example`;
- `.claude/settings.json` with the [reminder](#reminder) on every request, unless `--no-reminder`, the [confirmation rules](#confirmations) for pushes, merges, releases and deploys, unless `--no-confirm`, and the [check at the end of the answer](#check-at-the-end-of-the-answer), unless `--no-stop-check`.

If even one file already exists, `init` writes nothing and lists them. Outside a git repository it makes the first commit on `main` and leaves `develop` checked out; inside one it does not commit. From 2.13.0 it writes no MCP configuration and no AIgentrica version in the project: AIgentrica is registered once for your user with [`install`](#installation), and `init` tells you to run it if it is missing. Then open Claude Code in the folder and ask it to open phase F0. `init` and [`reminder`](#reminder) are the only commands that write files in the project: the server writes only its [configuration](#configuration) and the [measurements](#measuring-an-agent). It replaces agentic-starter, which is no longer updated.

### Common values and rules

From 2.20.0 the choices that hold for every new project are written once, in the panel: Workspace › Common settings. They are in `~/.aigentrica/new-projects.json`, on your computer; only that page writes them, never an MCP tool. `init` uses them in this order: the option written in the command, then the common value, then the default, and says which ones it used.

- **Values**: project language, subagents, reminder and check at the end of the answer. To choose the opposite just once there are `--subagents` and `--no-subagents`, `--reminder` and `--no-reminder`, `--stop-check` and `--no-stop-check`. The confirmations are not saved: they are left out only with `--no-confirm`, one project at a time.
- **Rules**: a text of yours (preferred stack, conventions, things not to do), copied at the end of the `AGENTS.md` of every new project. Changing it does not touch existing projects. It ends up in git: do not write passwords, tokens or personal data in it.
- `--no-common` creates the project without common values or rules. If the file is not valid `init` stops before writing and says so.

### Reminder

The server instructions reach the model once, when the session starts. So that it remembers to load an agent for each new request, `init` (also with `--existing`) writes `.claude/settings.json` with a Claude Code `UserPromptSubmit` hook: on every request it prints one line, which Claude Code adds to the context (about forty tokens). The command uses `node`, which is already there because it starts the server, and is the same on Mac, Windows and Linux. It sends nothing off your computer.

- `--no-reminder` leaves the hook out (with `--no-confirm` too, the file is not written); to remove it later, delete the hook from `.claude/settings.json`.
- If `.claude/settings.json` already exists, `init --existing` does not add the hook (it adds only the [confirmation rules](#confirmations)) and says so. With [`add`](#installation) or `install`, without `init`, there is no reminder. In both cases `reminder` adds it, from the project folder:

```sh
aigentrica-mcp reminder [project folder]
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
- From 2.11.0 also `permissions.deny` rules, merged the same way: Claude Code does not read or change `~/.aigentrica/` (the panel's address, token, answers and registry) and does not run the keychain tools (`security find-generic-password`, `dump-keychain`, `add-`/`delete-generic-password`, `security -i`; `secret-tool lookup`, `store`, `clear` on Linux), so the session cannot reach the [write token](#approved-writes-on-github). They match the text of a command, not a script that opens the files itself: the boundary is the keychain's dialog on macOS.
- They are Claude Code rules: other clients do not read them, and a mode that skips permission prompts may skip these too.

### Check at the end of the answer

The rules ask to run [`check`](#local-panel) after writing in `plan/` or `audit/`; the model may forget. From 1.11.0 `init` also writes a Claude Code `Stop` hook in `.claude/settings.json`, which runs `check --hook` each time an answer is about to end:

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [{ "type": "command", "command": "aigentrica-mcp check --hook", "timeout": 30 }]
      }
    ]
  }
}
```

- With a contradiction in `plan/` or `audit/` (for example a `completed` phase without checks) the answer does not end: the model receives the contradictions with `file:line` (at most ten) and must resolve them or tell you which remain and why. It blocks only once per answer: if the model goes on and the contradiction is still there, the answer ends. Format errors never block: `check` by hand and CI report them.
- It calls no models and sends nothing: from 2.13.0 it runs `aigentrica-mcp`, installed by [`install`](#installation), which runs the version in use, with no version in the project's settings (until 2.12 `npx` with a pinned version: [`migrate`](#projects-of-earlier-versions) changes it). A failure (folder or input not readable) never blocks the answer.
- `--no-stop-check` leaves it out; to remove it later, delete it from `hooks.Stop`. With `--existing` or `--for` and a `.claude/settings.json` already there, `init` adds it to `hooks.Stop`, keeping your hooks and the rest of the file; it does not repeat it if it is already there, at any version.
- Claude Code marks the blocked answer with a «stop hook problem» notice: it is the block working, not a failure.
- It is a Claude Code hook: other clients do not run it.

### Existing project

In a project that already exists (for example one installed with [`add`](#installation)) `init --existing` adds AIgentrica's rules without touching your files:

```sh
aigentrica-mcp init --existing
```

It writes only the missing files and skips those already there, listing them in the output: your own `AGENTS.md` or `CLAUDE.md` stays as it is (if you already have `CLAUDE.md`, add a line `@AGENTS.md`). It does not commit and does not copy the technical base of a new project: no F0 «technical base», CI, `.nvmrc` or `.env.example`. The `plan/README.md` starts without phases: ask Claude «Create the project phases from the existing code». Even without `init --existing` the server instructions describe the `plan/` format and, if the plan is missing, Claude offers to create it.

**Sessions per phase.** Planning is a session of its own: Claude writes only `plan/` (phases with backlog and criteria), has you confirm it and suggests `/clear` without starting development. Then one phase per session, each in a new session, and `/clear` again at its close. The rule is in the server instructions and in the `AGENTS.md` and `CONVENTIONS.md` written by `init`.

### Support folder

To keep the method out of the code repository, `init --for` creates a support folder next to the code, a git repository of its own, and writes nothing in the code folder:

```sh
aigentrica-mcp init my-project-plan --for ../my-project
```

The support folder gets the files of `--existing` (`plan/`, `audit/`, `agents/`, `CONVENTIONS.md`, `AGENTS.md`), goes into the registry of projects, its own first commit and three more things:

- `aigentrica.json` with the code path relative to the folder, `{ "code": "../my-project" }`: the server reads it, adds one line to its instructions (where the code is, and that its rules and sources are read there) and the panel shows the git of both repositories, labelled «plan» and «code»;
- a `CLAUDE.md` that imports the code's rules too: `@../my-project/AGENTS.md`, otherwise `@../my-project/CLAUDE.md`, if they exist;
- `.claude/settings.json` with `permissions.additionalDirectories: ["../my-project"]`, so Claude Code opened in the support folder reads and changes the code without `--add-dir`.

Open Claude Code in the support folder. Limits:

- **Teams**: plan and audits are in the support folder's repository; to share them, the team shares that repository too.
- **External import**: on the first start Claude Code asks to approve the import of the code's `CLAUDE.md` or `AGENTS.md`.
- **Code settings**: `.claude/settings.json` and hooks of the code repository are not loaded from the support folder; copy what you need.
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

## Updating and uninstalling

The agents' text comes from the `agents/` files of the version in use. Ids and code names do not change between versions.

### Automatic update

From 2.13.0, installed with [`install`](#installation), AIgentrica updates by itself. It is on by default; you turn it off in the panel (System › Automatic update), with `"autoUpdate": false` in the [configuration](#configuration) or with `--no-auto-update` in the server command.

- **When.** The launcher checks the npm registry when a session starts and then every 6 hours, one check for the whole computer. It takes a new version only at least 24 hours after its publication (`updateWaitHours`, from 24 to 720), so that a bad release can be withdrawn first; it never goes back to an older version.
- **What it checks.** It downloads with npm into a folder of its own, outside your projects, and runs the version only if the registry's signatures are valid and its provenance says it was built by AIgentrica's release workflow from this repository's tag; all its dependencies are inside the verified package. It never downloads as root. A version that fails a check is never run, and the panel and `doctor` say why.
- **When it switches.** It prepares the new version next to the one in use and switches only when no call is running, so a call in progress always ends on the version it started with. If the new version does not start, or stops in its first minute, the previous one stays in use and the panel says so; a version that is only slow to start is tried again, up to three times. It keeps the version in use and the previous one in `~/.aigentrica/versions/`.
- **What you see.** New tools appear without restarting Claude Code or reconnecting AIgentrica. Prompts and the server's instructions change at the next session: Claude Code reads them only when it connects. The panel restarts on the new version with «Restart with vX.Y.Z», keeping its address.
- **Update now.** `aigentrica-mcp update` checks at once and skips the wait after publication, never the checks. It works with the automatic update off too.
- **Where to look.** System › Automatic update in the panel, and `aigentrica-mcp doctor`, show the version in use with its commit, the last check, the last update and the last error; the launcher's events are in `~/.aigentrica/launcher.log`.
- **With Node 22.** Its npm cannot verify the provenance, so AIgentrica does not update by itself: `install` says so and registers the server of npm's global folder. To update, run `npx -y @aigentrica/mcp@latest install` and restart the client. With Node 24.15 or later the same command turns the automatic update on.

With the automatic update off, or with `add`, a clone or the [least privilege](#installation) registration, the server only tells you when a new version is out, once per session, in a tool response and in the panel, with the right command for how you installed it.

### Projects of earlier versions

Until 2.12 `init`, `add --project` and `add --local` wrote AIgentrica into each project: `.mcp.json` with a pinned version, a local-scope entry in `~/.claude.json`, a Stop hook with `npx` and a version. Claude Code uses the registration closest to the project, so those projects keep their old version. `aigentrica-mcp doctor` finds them; `migrate` removes them after showing every file it changes and asking you:

```sh
aigentrica-mcp migrate [project folder]
aigentrica-mcp migrate --all
```

Files tracked by git (for example a shared `.mcp.json`) change only with a second confirmation, or with `--tracked`; the project's `--lang` moves to the registry of projects (`aigentrica-mcp projects lang <name> <it|en|none>`, or System in the panel). `--all` covers the registered projects and the folders with a local-scope entry. The panel shows the same list in System › Migration. Then restart Claude Code in those projects.

### Coming from Agentrica

Until 0.22.0 AIgentrica was called Agentrica and the package was `@agentrica/mcp`, which no longer gets updates. To switch:

1. Run `npx -y @aigentrica/mcp@<version> install`: it registers `aigentrica` and removes the old `agentrica` registration from the same scope. If it is registered in another scope too, it tells you the command to remove it.
2. In projects created with `init`, run [`aigentrica-mcp migrate`](#projects-of-earlier-versions), or remove the `agentrica` entry from `.mcp.json` by hand; in copied subagents, `mcp__agentrica__` becomes `mcp__aigentrica__`.
3. If you had used `install`, also remove the old package: `npm uninstall -g @agentrica/mcp`.

Your configuration is copied from `~/.agentrica` to `~/.aigentrica` the first time the server starts; the old folder stays and you can delete it. Ids, code names, tools and prompts do not change.

### Uninstalling

```sh
aigentrica-mcp panel --no-icon
claude mcp remove aigentrica --scope user
npm uninstall -g @aigentrica/mcp
```

[tokensave](#tokensave), if you installed it, is removed separately. The first command removes the panel icon, if you made one, and on the Mac also the permission for protected folders. Then delete the `~/.aigentrica` folder, which holds the launcher, the installed versions, the [configuration](#configuration), the registry of projects and the [session history](#session-history). For projects of earlier versions, run `aigentrica-mcp migrate` first, or remove their entries with `claude mcp remove aigentrica --scope local` (or `project`) in their folders.

If you used the [installer](#installer), the third command is not needed. Its copy of Node is inside `~/.aigentrica` and goes with the folder; what is left to remove, before or after:

- the command: `~/.local/bin/aigentrica-mcp` (on Windows `aigentrica-mcp.cmd` and `aigentrica-mcp` in `%USERPROFILE%\.local\bin`). The other files of the folder, for example `claude`, are not AIgentrica's;
- on the Mac, the line in `~/.zprofile`: open it with `open -e ~/.zprofile` and delete `export PATH="$PATH:$HOME/.local/bin" # AIgentrica`. Leave it if you use `claude` from that folder;
- on Windows, `%USERPROFILE%\.local\bin` in your user's PATH (Settings › search “environment variables”), with the same caution.

The same catalog can be read from code, without starting the server: `import { loadCatalog } from "@aigentrica/mcp/catalog"` returns departments and agents (with the `Department` and `Agent` types) from the package's `agents/`. The AIgentrica site uses it. Likewise `import { loadLessons, loadGlossary } from "@aigentrica/mcp/learn"` returns the lessons and glossary of the site's «Learn» course, in Italian or English, from the package's `learn/`.

## Versions

What changed in each version, with its date, is in [CHANGELOG.md](https://github.com/flgisimone/aigentrica/blob/main/packages/mcp/CHANGELOG.md) (in Italian: [CHANGELOG.it.md](https://github.com/flgisimone/aigentrica/blob/main/packages/mcp/CHANGELOG.it.md)). 0.6.0 renames the prompts (`aisa-02` becomes `aisa-02-software`); 0.9.0 renames tools, commands and arguments into English (table in [Usage](#usage)); since 0.10.0 `init` does not copy the subagents without `--subagents`; 1.0.0 is the first version with the new name (until 0.22.0 `@agentrica/mcp`, see [Coming from Agentrica](#coming-from-agentrica)); 1.1.0 adds the read-only CLI ([From the terminal](#from-the-terminal)); 1.3.0 adds `eval` ([Measuring an agent](#measuring-an-agent)); 1.7.0 adds `init --for` ([Support folder](#support-folder)); 1.8.0 rebuilds the panel ([Local panel](#local-panel)); 1.20.0 adds `doctor`, `status` and `backup` ([Diagnostics and backup](#diagnostics-and-backup)); from 1.21.0 `init` asks for the project's language and writes `--lang` in `.mcp.json`; 2.13.0 installs once per computer with the [automatic update](#automatic-update), and `init` writes the language in the registry of projects instead of `.mcp.json`; 2.19.0 offers [tokensave](#tokensave) during the installation.

## License

MIT. AIgentrica is an MCP server with AI agents organised in departments, for use in your projects: the agents are AI models guided by role files, not people.
