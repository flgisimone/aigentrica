# Data and network

This page says, command by command, what stays on your computer, what leaves it and who receives it.

[Italiano](../../it/reference/privacy-and-network.md)

## What it does and does not do

AIgentrica runs on your computer. It has no remote service, no telemetry and sends nothing to AIgentrica.

**What it reads and writes.** As content it reads only the `agents/` files included in the package: that is the text that reaches the model, and you can read it before using it. It writes in `~/.aigentrica/`: the [configuration](configuration.md), the [session history](#session-history) and the [panel's files](#the-panel-process). In your projects only the commands you run write (`init`, `reminder`, `migrate`), the subagents you add from the panel, the Design Studio, in `design/`, «Update plan/», which brings in the commits of your remote, and «Add project», which creates the files of a new project after you confirm.

**What it does not do.** It runs nothing in your project: it gives instructions to the model, and what the model does depends on the client and on the permissions you grant it.

**When it connects to the internet.** In three cases:

1. **To update itself.** At most every 6 hours, or when you ask with «Update now», it asks the npm registry whether there is a new version and, if there is, downloads it and checks its signatures with the public keys of Sigstore, the OpenSSF's public signing service. npm and Sigstore see your IP address, the program and the time, never your projects. With the [automatic update](installation.md#automatic-update) off, only the question about the version remains; `--no-update-check` removes that too.
2. **To read the state from GitHub**, only if you register a project with [`projects github`](github.md) and save a token of yours. GitHub sees your IP address, the account behind the token and when the reads happen. Authors, assignees and comments are not read. With a second token the panel can also [write what you approve](github.md#approved-writes-on-github).
3. **To add a project that is, or will be, on GitHub**, only from «Add project» in the panel. With `git ls-remote` it asks GitHub whether the repository you named is empty. For a new project it also asks `api.github.com`, without a token, whether the repository is public, and after you confirm it sends the starter files with `git push`. git uses the GitHub access already on your computer: GitHub sees your IP address, the repository's name and that account. The request without a token does not carry the account.

The exceptions are the commands that download because you ask them to, such as `install`, the preview of the Design Studio, which loads styles and fonts in the browser, and «Update plan/», a `git pull` you confirm in the panel: they are in the [table](#what-stays-on-your-computer).

**Where the data the model reads goes.** The agent's text, the task and the project's files go to the model provider through your client, under its terms. AIgentrica does not receive them. Leave personal data, secrets and customer data out of the task unless they are needed.

**Limits.** The agents are AI: their conclusions are proposals to check. The privacy and security ones do not replace a data protection officer (DPO), a lawyer or a security officer, and their findings do not certify compliance.

## What the server does and what the model does

The server calls no models, uses no API keys and pays for no inference. It composes the agents' texts from the catalog, keeps the session state (agents in use, reports, panel questions) and runs the checks that need no model. The reasoning, that is reading the project, deciding and writing, stays with your client and the model you use, on your subscription or your key. An optional integration comes in only if it costs nothing and does not become a mandatory dependency.

In the terms of «agent = model + harness», AIgentrica is not a harness: the loop of reasoning, action and observation, the tools, the sandbox, the permissions and the context compaction belong to the client (Claude Code). AIgentrica is the method and governance layer on top of that harness: the roles, the order in which they work, the plan with its phases, the checks without models and the confirmations the user gives. Where the client allows it, the confirmations are not only text: `init` writes [confirmation rules](projects.md#confirmations) that Claude Code enforces.

To see how long an agent's text is, count the bytes the server returns: `aigentrica-mcp agent AISA-02 | wc -c`. Divided by four, they give a rough estimate of the tokens.

## What stays on your computer

For each tool, command and page: whether it stays on your computer or what leaves it, to whom and when. The text the model reads and writes still goes to the model provider through your client (see [above](#what-it-does-and-does-not-do)).

| Tool, command or page | What leaves your computer, and when |
|---|---|
| `list_agents`, `agent`, `library` and the agent prompts | nothing: they read the package's `agents/` |
| `check`, tool and command | nothing: they read `plan/` and `audit/` of the project folder; for a project registered with `projects github`, read-only requests to `api.github.com` with your token for its state (milestones, issues, labels, dependencies, last Actions run) |
| `eval`, tool and command | nothing: they copy a test case of the package into a temporary folder and write the result in `~/.aigentrica/eval/` |
| `report`, `ask_user`, `open_panel` and the [panel](../local-panel.md) | nothing: a page on `127.0.0.1`, one for every project, which reads `plan/`, `audit/`, `git status` and Claude Code's token counts of the projects you registered and, in the Dev Room, [the conversation and the project's files](#the-dev-room-conversation-and-files); calls, reports, questions and answers also go to the [session history](#session-history) in `~/.aigentrica/history/`; questions and answers pass through files in `~/.aigentrica/questions/`; for a project registered with `projects github`, Plan, Roadmap, Backlog and Kanban read its state from `api.github.com`, every 5 minutes or with «Refresh from GitHub»; the writes you approve in its page go to the repository with tasks and findings on `api.github.com` ([Approved writes on GitHub](github.md#approved-writes-on-github)); without a keychain, «Update plan/» runs `git pull --ff-only` in the state folder after your confirmation: git contacts that folder's remote with your own credentials; «Add project», for a repository on GitHub, runs `git ls-remote` on `github.com` with your own credentials and, for a new project, sends a request without a token to `api.github.com` to know whether the repository is public and, after your confirmation, `git push` of the starter files, only to an empty repository; the [Dev Room](../dev-room.md) asks the port of your app, on this computer, whether it answers |
| `design` (with the panel) | nothing: it writes `design/<project>/` of the project folder (brief, screens' HTML, `design.json`), and `ask_user_design` asks your approvals in the panel. Stitch is an MCP server of your client: AIgentrica never calls it. In the panel the preview of a screen loads Tailwind's CDN and Google Fonts, which the screens of Stitch use (see [Design Studio](../design-studio.md)) |
| `history` | nothing: it shows or deletes the [session history](#session-history) |
| `projects` | nothing: it lists, adds or removes projects in `~/.aigentrica/projects.json`, the registry the [panel](../local-panel.md#several-projects) reads; `projects github` writes there the names of the GitHub repositories, one or two; `projects agents` and `projects panel`, and `projects subagents`, write the [settings of one project](configuration.md#settings-of-one-project) in `~/.aigentrica/project-settings.json` |
| `token` | `token set` checks the token's permissions with a few read requests to `api.github.com` on the repositories in the registry that the token is for (`token set github.write`: Metadata and Issues, only on the repository with tasks and findings); the tokens stay in the system keychain (macOS, Linux), never in a file or an environment variable; `token status` and `token remove` send nothing |
| `doctor`, `status` | nothing: they read the installation, `~/.aigentrica/`, `plan/` and `audit/`; `doctor` also makes the version check below, unless `--no-update-check` (with the launcher it asks nothing: it reads what the launcher saw); for a project registered with `projects github` and with the token saved, a few read-only requests to `api.github.com` with your token on its repositories (whether the state is private, the token's permissions, label names, titles of the open milestones); it writes and keeps nothing |
| `backup` | nothing: it copies `~/.aigentrica/` into a folder on your computer, or back with `--restore` |
| `/mcp__aigentrica__configure` | nothing: it writes only `~/.aigentrica/config.json` |
| `/mcp__aigentrica__coordinate` | for a project with GitHub connected it reads the state from GitHub's API, like `check`; otherwise nothing. It writes no files in the project |
| [automatic update](installation.md#automatic-update) | at most every 6 hours, or when you ask with «Update now», a request with no data to `registry.npmjs.org`; for a new version its download with npm (no token, no data of yours) and the public keys of Sigstore from `tuf-repo-cdn.sigstore.dev` to check its signatures; both see your IP address, program and time. Off (`autoUpdate` false, `--no-auto-update`, or without the launcher): only the request that finds out whether there is a new version. `--no-update-check` turns off both |
| `init`, `reminder` and the [reminder](projects.md#reminder) hook they write | nothing: it writes the project files; the hook prints a line locally |
| [installer](installation.md#installer) | after your yes it downloads Node from `nodejs.org`, only if it is missing, and the package from `registry.npmjs.org`; then the first verified version, like `install`, with Sigstore's public keys. The three services see your IP address. The page is only on your computer, on `127.0.0.1` |
| `add`, `install`, `update` | `install` downloads the package from npm (`npm install -g`) and its first verified version as the automatic update does; `update` checks and downloads at once; then `install` and `add` register the server with `claude mcp add`. If you accept [tokensave](installation.md#tokensave), `install` has Homebrew or Scoop download it |
| `migrate` | nothing: it changes the files of a project and `~/.claude.json` (with `claude mcp remove`) after your confirmation |
| [tokensave](installation.md#tokensave), only if you install it | it is a program by other authors, not part of AIgentrica: with its counter off it still contacts `api.github.com` and, with `tokensave status`, the counter's service, which see your IP address; what Claude reads through it goes to the model provider |

Without GitHub configured and with `--no-update-check`, nothing leaves from AIgentrica, apart from the [exceptions](#what-it-does-and-does-not-do) you start yourself. This does not cover tokensave, which has its own connections.

## Session history

The calls to agents (with the whole task), the reports, the questions of `ask_user` and your answers (with the note) stay on your computer after the client closes, so the panel shows the earlier sessions of the project under Activity. It is on by default; the panel, `install`, `panel --off` and `status` say so.

- **Where.** In `~/.aigentrica/history/<project>/` (on Windows `C:\Users\<name>\.aigentrica\history\`), one JSON Lines file per session, folders readable only by your user (0700, files 0600). `<project>` is a hash of the project folder's path: the path is not written. Nothing is written in the project, so nothing ends up in git. With a [support folder](projects.md#support-folder) the project is the folder the server runs in, where `plan/` is.
- **What.** Only what the panel shows: time, agent (id, code name, role, department), task, report, question with its options, chosen options and note. No paths, environment variables, tokens or client data.
- **How long.** 90 days and 50 sessions per project, whichever comes first, plus a size limit; older files are deleted when the server starts, also for projects you no longer open and with the panel or the history off.
- **Who reads it.** Only the panel, through read-only routes with the same protections as the rest of the page. No tool reads it: it never goes back to the model, and nothing sends it to AIgentrica or anyone else.
- **Turning it off.** `aigentrica-mcp history --off`, and `--on` to turn it back on, in all your projects from the next session; or «Session history» in the [configuration](configuration.md#configuration), or `--no-history` in the server command. With Node's [least privilege](installation.md#least-privilege) permissions it stays off.
- **Without the panel.** Calls and reports are saved with the panel off too; questions are not, because they are asked in the chat.
- **Deleting it.** From the project folder: `history` shows its state, `history --clear` lists what it would delete and `history --clear --yes` deletes it; `--all` acts on every project. It also deletes the files of the sessions that ended and their questions; `projects remove <project> --history` deletes the history and the questions of a project you take out of the registry.

```sh
aigentrica-mcp history --clear
```

Whatever you write in a task or a note is kept as it is: if you paste a secret by mistake, `history --clear --yes` removes it.

## The panel process

The panel is a process of its own, started by the first session that needs it and shared by all of them. It stays on while one of its pages or a terminal is open, then closes 15 minutes after the last session and the last question.

**Access.** It opens one port on `127.0.0.1` only, 29990 or one of the next nine. The page opens with a random key that changes at every start; the browser receives a code valid for 60 seconds and only once, so the key does not end up in its history. Requests from other sites are refused.

**What it reads.** Of each registered project: `plan/`, `audit/`, `design/` and `git status`. When you open Operations or Usage, also the files Claude Code saves for that project (`~/.claude/projects/<project>/`), from which it takes only token counts, model and day, and for subagents type, description, state and time. The text of the conversations and the project's files are read only in the Dev Room, as explained [below](#the-dev-room-conversation-and-files).

**What it writes**, always in `~/.aigentrica/`:

| File or folder | What it contains |
|---|---|
| `projects.json` | the registry of projects: it is the file that contains the paths of your folders |
| `project-settings.json` | the [settings of each project](configuration.md#settings-of-one-project) |
| `panel.json` | the panel's address, port and version; deleted when it closes |
| `sessions/` | a small file for each open session, deleted when it ends; it contains the path only if the folder is not registered |
| `questions/` | the questions waiting, until you answer |
| `history/` | the [session history](#session-history) |
| `browser/` | the browser profile used by the icon, without extensions |

The folders are readable only by your user (permissions 0700, files 0600). On Windows these permissions do not apply: what protects the files is your user profile folder.

The panel needs the local network and `git`: with the [least-privilege setup](installation.md#least-privilege) of Node it does not start, and the server works without it.

### The Dev Room conversation and files

- **Who sees them.** Only a browser paired with the 6-digit code, the same as for the terminal. Where the panel has no terminal (on Linux, or if you turned it off) it shows neither the conversation nor the files.
- **Conversation.** It is off until you say yes, one project at a time; you change it in the project's System. When it is on, the panel reads the text of the sessions from Claude Code's files on this computer (`~/.claude/projects/`), and from `~/.claude/sessions/` which ones are open. Sessions started in a folder above the project are only listed: you choose whether to open them, because they may be about other projects.
- **What you see of it.** Your messages, the answers, the files changed and the commands. Claude's reasoning and the attachments are left out. The output of a command is read only when you open it, 20 KB at most.
- **Files.** The list comes from git and leaves out what git ignores. A file is read when you open it, read-only, up to 1 MB. Links, binary files and those whose name says they may hold secrets, such as `.env` or `*.pem`, do not open.
- **Secrets.** In the conversation, the outputs and the files, the keys the panel recognises are hidden. It cannot recognise them all: a password written out in full may be seen.
- **Processes.** To know which of its terminals a Claude Code session runs in, the panel reads the list of this computer's processes, with `ps` on macOS and PowerShell on Windows, only while a terminal of the panel and a session are open. It takes the process numbers, never names or commands.
- **Nothing is copied.** Texts and files are not saved, do not enter the session history, and are not sent to agents, to GitHub or to anyone else. The box under the conversation puts what you write in the session's terminal or in the clipboard, only when you press the button, and never presses Enter. The draft stays in the page and is lost when you reload it.

### The Dev Room terminal

The risks, explained for the people who use it, are in [Dev Room](../dev-room.md#risks-that-remain). In detail:

- **Pairing.** The 6-digit code gives the page a key of its own, kept in the browser. Every terminal request carries it together with the panel's cookie: whoever reads only the cookie, or only the key saved on disk, does not open a shell.
- **Environment.** The shell starts in the project folder without the variables of the Claude Code session that started the panel. Those of access and configuration stay.
- **Closing.** When the panel stops no shell is left: on macOS they receive SIGHUP and, after 3 seconds, SIGKILL; on Windows their pseudo-console closes.
- **node-pty.** It is version 1.1.0 (MIT). It has no provenance of its own: its files are checked against their fingerprints at every release, inside AIgentrica's package, which has provenance.
- **Connected app.** It runs in an isolated frame of another origin. The panel only asks its port whether it answers. An app that sends `X-Frame-Options` or `frame-ancestors` may forbid the frame, and there the browser does not send its `SameSite` Lax (the default) or Strict cookies: to sign in, open it in the browser.
- **Off.** With `"terminal": false` in the [configuration](configuration.md) the terminal routes do not exist and node-pty is never loaded.

---

The other reference pages are listed in the [README](../../../README.md#documentation).
