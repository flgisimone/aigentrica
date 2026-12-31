# What's new in @aigentrica/mcp

Each version with its npm publication date and its changes by type: Added, Changed, Fixed, Breaking. From 2.13.0, installed with `install`, AIgentrica updates by itself; with the automatic update off, or with a version pinned in the server command (`@aigentrica/mcp@<version>`), an update arrives only when you ask for it. The Italian version is [CHANGELOG.it.md](CHANGELOG.it.md). Up to 0.22.0 the package was called `@agentrica/mcp` (AIgentrica was Agentrica): the entries of those versions keep the name of the time.

## 2.33.0 — 2026-12-31

### Added
- **“Paste in the terminal” in the Dev Room.** If the session runs in one of the panel's terminals, the box under the conversation writes your message there and moves you to it. You press Enter: the panel never does. If there may be a question from Claude in the terminal, a permission for example, it only copies. F177.

### Fixed
- With several sessions open in the terminals, choosing one in the conversation now also shows its terminal. F177.
- With a long conversation the Dev Room no longer scrolls as a whole: titles, questions and decisions stay in view. F177.

## 2.32.0 — 2026-12-31

### Added
- **The conversation with Claude in the Dev Room.** Above the terminals you read your messages, the answers, the files changed and the commands of your Claude Code sessions. It is off until you turn it on, project by project; the panel reads it from Claude Code's files on your computer, and does not copy or send it. The output of a command opens only if you ask, and the keys the panel recognises are hidden. F177.
- **The project's files in the Dev Room**, read-only, with a search, the ones that changed marked and the colours of the code. Files that may hold secrets do not open. F177.
- **A box to write to Claude.** It only copies: you paste and press Enter. If the session runs in one of the panel's terminals, it takes you there. F177.
- **«Add project» goes one step at a time**, from a folder on the computer, a repository on GitHub or a new project. If you leave, you pick up from there. F177.
- **The first push of a new project from the panel.** You see the repository, whether it is public, the author of the commit and the files; after one confirmation the panel creates them and sends them with your git. It writes only to an empty repository and never forces. F177.
- **«See the last view»** in the Dev Room brings back the last screen you looked at in the Design Studio, with its device. F177.

### Changed
- **Your app is now shown in the Design Studio**, alone or next to the prototype. In the Dev Room its address is at the top, in place of the «Environment» column; the canvas is no longer there. F177.
- **The settings of every project are in Workspace › Common settings**: language, theme, updates, what's new and the panel, which were in System. System has only those of the open project. The old links lead to the new places. F177.
- To check a repository or create a project from the panel, the browser must be paired with the 6-digit code, where the panel has a terminal. F177.
- «Add project» connects to GitHub, only if you choose a repository there: with your git and, to know whether it is public, with a request without a token to `api.github.com`. To know which terminal a session runs in, the panel reads the process numbers of the computer. The details are in [Data and network](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/privacy-and-network.md). F177.
- In new projects `AGENTS.md` no longer contains the path of the folder on your computer. F177.

### Fixed
- In the menus the button under the mouse now stands out from the background, in both themes. F177.

## 2.31.0 — 2026-12-30

### Added
- **A whole phase with one go-ahead.** The command `/mcp__aigentrica__coordinate F3` carries out the open tasks of a phase, one at a time. First it shows the order, the agents, the points where it will stop and the choices the plan does not contain, then it asks whether to start. Without a number it uses the phase in progress. F178.
- Your yes covers a local commit for every task and marking it done. For merge, push, releases, packages to install and deletions, the command tells the model to ask you again. F178.
- If a task stops, the work goes on with the ones that do not depend on it, and the questions come together. If the session is interrupted, run the command again in a new one: the state is in the plan and in the commits. F178.
- If the plan is missing, has errors or asks for agents that are not in your squad, the command does not start and says what to fix. F178.

### Changed
- In new projects the rules for closing a phase (`CONVENTIONS.md` §13.7) say that with `coordinate` the yes to the proposal covers a local commit per task. Merge and push stay in the final confirmation. In projects already created the file does not change. F178.

## 2.30.1 — 2026-12-30

### Added
- **Library: Vercel accounts and Cron Jobs.** For AISA-10, AICA-04 and AIPCA-07. Every Vercel account needs an authenticator app by 20 January 2027, and without it the dashboard, the CLI and the API stop working. After 30 June 2027 the Cron Jobs become Schedules by themselves.
- **Library: metadata of employees' emails.** For AIPCA-01, 02, 03, 04, 06 and 10. The Italian data protection authority gives 21 days as a guide. From 8 January 2027 Microsoft lets employers choose 7, 21 or 90 days: 90 days being on offer does not make them lawful.

## 2.30.0 — 2026-12-29

### Added
- **«Update now» in the panel**, in System › Automatic update, in place of the command to copy. One click downloads the new version, checks it, installs it and restarts the panel, and shows each step. It skips the 24-hour wait, never the checks, and works with the automatic update off too. F176.
- With open terminals, changes not saved or a half-written answer, the panel does not restart by itself: you decide when. F176.
- If the update cannot be installed, the panel says why, which version stays in use and what to do. Without the launcher, or with an npm that is too old, the command to copy stays, with the reason. F176.

### Changed
- The panel offers the restart as soon as a new version is installed, also by the automatic update, without waiting for a Claude Code session to use it. F176.
- If the panel's terminal is available, «Update now» first asks for the 6-digit code that pairs the browser. F176.
- «Update now» is in the panel from this version on: to get here from an earlier one, wait for the automatic update or run `aigentrica-mcp update` in a terminal. F176.

## 2.29.0 — 2026-12-29

### Changed
- **Eight agents have a new recommended model**, after 72 more runs, most of them on harder test cases. From Haiku to Sonnet, medium effort: AIBPD-03, AIBPD-06, AICA-10, AIPCA-03, AISA-08 and AISA-12. From Fable to Haiku, medium effort: AIWDA-02 and AIWDA-05. Only two agents now recommend Fable, the directors AISA-01 and AIWDA-01. The table is in [Models and measurements](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/models-and-measurements.md). F160.
- The subagents already copied into your projects keep the model they had; those copied from now on have the new one. To change one by hand, edit `model:` and `effort:` in its file. F160.
- In chat the design agents (AIWDA) report their findings as text, like the other departments. The JSON stays for the findings saved in `audit/`. F160.

### Fixed
- The guides on the agent orchestrator, the local panel, the Dev Room and the Design Studio link their page on the website. F157.

## 2.28.2 — 2026-12-29

### Added
- **Guides in English and Italian**, in `guides/` of the public repository and inside the package: the agent orchestrator, departments and specialists, the local panel, the Dev Room, the Design Studio, and eight reference pages on installation, configuration, projects, GitHub, commands, the format of the plan, models and measurements, privacy and network. F157.

### Changed
- The README is shorter: what AIgentrica is, who it is for and how to install it, with a link to the guide for everything else. The old reference is all in the guides. The messages of `init` and `install`, the panel and lessons 05 and 07 point to the new pages. F157.
- A new symbol, the A of the name with the cyan dot, in the panel and in its icon. If you already have the icon, `aigentrica-mcp panel --icon` makes it again with the new symbol. F157.
- Description and keywords on npm and in the MCP registry say what AIgentrica does today. F157.

## 2.28.1 — 2026-12-28

### Changed
- The compatibility with the old name, Agentrica (up to 0.22.0), is gone: AIgentrica no longer copies `~/.agentrica/config.json`, nor finds and removes the `agentrica` registration. If you come from one of those versions, the README has the steps by hand. F173.

### Fixed
- **The automatic update works again when the home folder goes through a symbolic link.** Every new version was refused. In that case the correction cannot arrive by itself: run `npx -y @aigentrica/mcp@latest install` once, then the updates are automatic again. A package that differs from the registry is still refused. F173.
- `aigentrica-mcp update --help` shows the help instead of running the update. An unknown option or an extra argument is an error and changes nothing. F173.
- `aigentrica-mcp` as a dependency of a project runs the project's version, no longer the one in use on the computer. The global command does not change. F173.
- After a version change in an open session, an agent loaded before it can send its report. F173.
- A report sent just before the session closes is always kept in the history. F173.
- In the panel, a report no longer appears after the next agent's call when both have the same time. F173.
- In the Dev Room a new question is announced once to a screen reader; after an answer, the next one is announced. F173.
- When the Design Studio opens, the focus stays in it, and the project's tooltip no longer covers the Layers. F173.
- Primary and red buttons keep their contrast under the pointer, in both themes. F173.
- On a phone «Needs you» uses the whole width, and the menu its own. F173.
- In the Kanban the columns have the right heading level, and names of their own when it is grouped by department. F173.
- With the browser at 200% zoom, the Dev Room scrolls and the terminal keeps its height when a question is open, and the Design Studio keeps its zoom buttons. F173.
- If the connection shared by the panel's pages does not start, a terminal already asked for opens anyway. F173.
- On Windows the installer waits a few seconds before saying that AIgentrica's copy of Node is in use: Windows may hold the file for a moment after the program has ended. F173.

## 2.28.0 — 2026-12-28

### Added
- **Four states for the findings, the same as a GitHub issue**: open, completed, not planned, duplicate. Accepted, excluded and copied findings no longer look like findings still to fix. Your files do not change: «resolved» and «closed» still count as completed. F172.
- **The state of a finding comes from its issue**, when the project is linked to GitHub: close it or reopen it there and the panel follows. A finding is matched by its id at the start of the issue's title, or by the issue it cites. F172.
- **Findings on GitHub with one approval.** In Findings, choose a phase or an audit and bring all its open findings, or one at a time from the inspector. There you can also close an issue, saying why, or reopen it. F172.
- **Agents as subagents**, a new choice in the Common settings, for every project, or in the settings of one: the specialists work as Claude Code subagents, each with its recommended model, and the director stays in the conversation. It is off until you turn it on. F172.
- If a project lacks the subagents' files, the panel lists them and adds them after your confirmation. It never changes a file that is already there. F172.
- `aigentrica-mcp projects subagents <name or id> <on|off|common>`, and `status` and `doctor` say what is in effect and how many files are missing. F172.

### Changed
- The Findings view opens on the open findings, with a filter for the status and one for the phase or the audit they come from. A finding written in both a phase and an audit is one row. F172.
- Findings of a phase have an id too, for example `F4-R1`, with their state in the brackets. `check` suggests the first free id, and warns about states outside the list and about findings that differ between the files and GitHub. F172.
- For a project linked to GitHub the panel also reads the issues without a milestone, up to 2,000: title, state, address and author's role. Beyond that, the states are those of the files, with a notice. F172.

### Fixed
- An issue closed as a duplicate counted as a task done: it is now cancelled. F172.
- After an approved write, «Refresh» always reads GitHub again: it could take up to 5 minutes to show. F172.
- The command to copy with the name or the path of a project no longer runs what is hidden in the name of a folder, for example `$(…)`. F172.
- On a phone, long lines no longer leave the approval window. F172.

## 2.27.0 — 2026-12-28

### Added
- **A whole phase on GitHub with one approval.** In the Plan, «Bring the phase to GitHub» creates its milestone, with the goal and the link to the phase file, the missing labels, the issues of the open tasks and their dependencies. Before writing you see every text and every line. F171.
- **You can resume.** If GitHub stops halfway, the panel says how much was written and how long to wait. «Resume» adds only what is missing. F171.
- **Every task is visible, on GitHub or not.** A task without its issue is read from the phase file and marked «Only in the file» in the Plan, the Backlog, the Kanban and the inspector. F171.
- **`check` compares the two copies**: it says when a task has one state in the file and another on GitHub, and which backlog rows can be removed. The agent asks you once per phase whether to remove them. F171.
- If the write token is missing or expired, the Plan says so and takes you to System › GitHub. F171.

### Changed
- A milestone created from the panel also has the goal of the phase, and each issue the link to the phase file. They go only to your private repository, after your approval. F171.
- Dependencies are read with one call every 100 tasks, no longer one for each task: large projects are read sooner. F171.

### Fixed
- A phase of the plan not yet on GitHub looked empty in the panel. F171.
- Right after a write, GitHub takes a few seconds to list what was created: the panel no longer offers it again. F171.

## 2.26.0 — 2026-12-27

### Added
- **One repository or two, you choose.** Tasks and findings can be kept on GitHub in the code's own repository, if it is private, or in a separate one, always private. The choice is the same in «New project», in the Common settings, in System › GitHub and in `projects github`, where `--state` is now optional. F170.
- **The agents know where to open issues.** With every agent they receive the name of the repository chosen for the project, and the rule not to open issues elsewhere or in a public repository. F170.
- **You see where tasks and findings go**: in System › GitHub, in the project's settings, in `doctor` and before every write. F170.
- **Before you change repository**, the panel checks that the new one is private and says how many issues stay open in the previous one. It does not move them. F170.
- **A project registered twice**, once with the folder of the plan and once with that of the code: `doctor` and the Workspace say so and give the command to keep only one. F170.

### Changed
- In a single repository, milestones without a phase id, such as `v1.0`, and their issues are ignored: `check` no longer calls them errors. F170.
- «New project» also links a single private repository to AIgentrica. With a public one it says why it does not: tasks and findings stay in `plan/` and `audit/`, where anyone can read them. F170.
- «Link the repositories» is now «Link to GitHub». F170.

### Fixed
- After a change of repository the panel could show the state of the previous one for up to 5 minutes. F170.
- With a public repository AIgentrica reads only its visibility and stops: before, `doctor` and the writes also read labels, milestones and issues before refusing it. F170.

Projects already linked stay as they are.

## 2.25.0 — 2026-12-27

### Added
- **Designs are approved in the Design Studio.** A new tab, «To approve», has the design requests of the project's agents. Choose one and its screen and revision are on the canvas, with approve, ask for changes or reject beside it. On a phone the form opens from the bottom, with the screen still in view. F169.
- **The «Design Studio» button says when there is something to approve**: it changes colour, shows how many requests wait and takes you to the oldest. The notice of a new request has a link that leads there. F169.
- **Expired requests.** When an agent is no longer waiting for your answer, the studio says so and gives you the sentence to get the request back. F169.
- **Conversation and Decisions in the Dev Room**, in two tabs beside the agents' questions: the last 10 messages of the live sessions, the decisions to make and your last 5 answers. F169.
- **Full-view preview.** «Full view», on the Dev Room's canvas, opens your app, the prototype or both at their real size over the whole window. The terminals go on. From 1024 px up. F169.
- **The `ask_user_design` tool**, with which agents ask for reviews, imports from Stitch, the Stitch notice and the authorisation to develop. `design` still accepts those actions, so your projects' `AGENTS.md` does not need changes. F169.

### Changed
- **The Dev Room is for development.** Projects and routes are only in the Design Studio; under «View» a line says which screen and revision you are looking at. F169.
- A design request in Operations, the Dev Room, «Needs you» and an agent's details is a row that opens the studio, no longer a form. F169.
- «Connect» is an icon on the same line as the port. F169.

### Fixed
- **A design request answered with only a note was lost**: the panel said it was sent, but the agent got no answer. Now an option is needed, and the panel says so. F169.
- With a side panel open, the notices can be reached and closed from the keyboard. F169.

## 2.24.0 — 2026-12-27

### Added
- **The agents' questions at the top of Operations.** A section of its own has every open question of the project, whichever session it comes from, the oldest first, and you answer there. A session's card says how many questions wait and takes you to them, without repeating them. F168.
- **The number of questions waiting in the other projects** is always in view, on the selector: with the sidebar closed, on a phone and in the full-window studio too. Open it to see which project they belong to. F168.
- **Folders not registered** have a card each in the Workspace, where you answer their questions. F168.

### Changed
- **Each project is on its own in the panel.** Questions, attention, notices, notifications, window title, conversation, Dev Room and terminals are only those of the project you have open. Of the others you see how many questions wait, never their text. To answer, switch to that project. F168.
- **Terminals** are listed by project. Those of another project keep running and you find them when you go back to it. The limit of 8 is for the whole panel: when you reach it, the panel says in which projects they are open. F168.
- **The Workspace is the list of your projects**, one card each. Its Activity and Usage tabs are gone: every project has its own. F168.
- «New project» shows only its own terminal and the questions of the folder being prepared. F168.
- Messages already seen in Conversation are remembered for each project. Once, after the update, some old messages may show as new. F168.

### Fixed
- Reading a project's conversation could mark another project's messages as seen. F168.
- The yellow of the notices was too pale on the light theme. F168.

## 2.23.0 — 2026-12-27

### Added
- **Any phase in Plan.** Above the card there is a row with the numbers of the phases; the dots between them open a search by number or title. The phase stays in the address, so Back, reload and copied links work, and «Back to the phase in progress» returns to the current one. F167.
- **Filters by phase in Backlog and Kanban**, with the same search. The Backlog also has «Open», that is, all the tasks except done and cancelled; the Kanban has department and priority. F167.
- **What's new in the panel.** System shows what changed in each version, which you can read offline, and links to the release of a newer version that is not installed yet. After an update a notice in the sidebar leads there, until you read it or close it. F167.
- **An agent's instructions.** In its details, the «Instructions» tab shows the role, the department's common rules and the library cards with source, version and date: the text the model receives, read only. F167.

### Changed
- The table with every phase at the bottom of Plan is gone: the progress and a link to the Roadmap, which has the same rows with a search, take its place. F167.
- An agent's, a task's or a finding's details use the full width of a phone, and more room on a computer. F167.

### Fixed
- **«All» in the panel's filters.** It did not look selected, and clicking it emptied the list instead of showing everything. Links saved with that error now show the whole list. F167.
- In the Backlog, with the same task id written twice in the plan, a row could stay in the list after you changed a filter. F167.
- With the keyboard, the content of a tab now shows when it has the focus. F167.

## 2.22.0 — 2026-12-27

### Added
- **Settings for each project.** A project can have a language, a squad and a panel of its own, on or off, over the common ones. Choose them in the panel, System › This project's settings, or with `aigentrica-mcp projects lang`, `projects agents` and `projects panel`; `common` goes back to the common value. They apply from the next session, and nothing is written in the project's folder. F166.
- **One GitHub token for each owner.** If your projects belong to different accounts or organisations, save a token for each one, in the panel or with `aigentrica-mcp token set github --owner <owner>`: every project uses its own owner's. The token you already have still works for the owners without one. An owner's token that has expired, or that GitHub refuses, is never replaced by another. F166.
- **A Stitch key for each project**, in System › This project's settings; without it the project uses the common one. In a git repository it applies to the whole repository. F166.
- `status`, `doctor` and the panel say where language, squad and panel come from. `doctor` warns when a repository's `.mcp.json` registers AIgentrica with options, or a Stitch entry of its own. F166.

### Changed
- The approval of a write on GitHub shows the owner and the token it will use. If that token changes before your ok, the approval is no longer valid. F166.
- `token set` checks a token only on the repositories it is for. F166.
- `projects lang <project> common` replaces `none`, which still works. F166.
- `init` also stops Claude Code from running `secret-tool search`, which on Linux prints the secrets. In a project you already have, run `init` again to add the rule. F166.

### Fixed
- `status`, `doctor` and the panel did not see a server registered with local scope when you were in a subfolder or in a worktree of the repository. F166.

## 2.21.0 — 2026-12-26

### Added
- **The panel is optional.** `aigentrica-mcp panel --off` and `panel --on` choose whether to use it in all your projects, from the next session. With the panel off no session starts it or opens the browser, and questions arrive in the chat, with the client's choice menu if it has one. The `AGENTS.md` files of your projects need no change. The Design Studio needs the panel, and says so. F165.
- **The choice during the installation.** The first `install` and the installer ask whether to use the panel; with a no they do not make the icon. A choice already made is not asked again. F165.
- **The history has its own switch**: `aigentrica-mcp history --off` and `history --on`. With the panel off, agent calls and reports are still saved, only on your computer and for 90 days at most; questions asked in the chat are not. If your panel was already off, nothing is saved until you run `history --on`: AIgentrica tells you once. F165.
- `install --drop <name>`, for example `--drop no-panel`, takes an option out of the registration in Claude Code and keeps the others. F165.

### Changed
- `status`, `doctor` and `history` say whether the panel and the history are on, and which choice decides it. F165.
- Sessions older than 90 days are deleted every time the server starts, with the panel or the history off too. F165.

### Fixed
- **The installer did not find Claude Code inside Claude's app** on the Mac: recent versions of the app keep it in another folder. If you have only the app, download the installer again. F165.

## 2.20.2 — 2026-12-26

### Fixed
- **`install` over an older version.** With a version already installed, `install` and the installer kept that one: the new version arrived only with the automatic update, 24 hours after its publication, or never with the automatic update off. Now they install the new one at once, with the same checks. If the download or a check fails, the older version stays in use and you read why. From 2.19.0, 2.20.0 or 2.20.1 you can also run `aigentrica-mcp update`. [#92](https://github.com/flgisimone/aigentrica/issues/92).

## 2.20.1 — 2026-12-26

### Changed
- **Smaller public repository.** The tools used only to develop AIgentrica (panel screenshots, update trial, measurements, statistics) are no longer in it, and the package loses the internal functions that served only them. The automatic update makes the same checks as before. F164.
- The README and the lesson on prompts say how to read an agent's exact text and count its bytes with `aigentrica-mcp agent`, without cloning the repository. F164.

## 2.20.0 — 2026-12-26

### Added
- **An installer for Mac and Windows, without a terminal.** One file from [aigentrica.it/en/download](https://aigentrica.it/en/download): it says what it downloads, waits for your yes and opens a page where you press “Install”. If Node is missing it adds a copy used only by AIgentrica, with no administrator password and without touching yours. It looks for Claude Code in the app and in VS Code too. The files are not signed with a paid certificate: the website explains how to allow them and shows their fingerprint. F161.
- **A new project from the panel.** «Add project» also creates a project that does not exist yet: write name and folder, and in the Dev Room you find the terminal with the commands to copy, for the GitHub repositories too if you want them. The panel does not run them. F161.
- **Common settings**, in the Workspace: AIgentrica's configuration, the values already filled in for new projects and your working rules, which every new project receives in `AGENTS.md`. Existing projects do not change. F161.
- `init` uses the common values and rules and says which ones. New options: `--no-common` to do without them, `--no-subagents`, `--reminder` and `--stop-check` to choose the opposite of a common value. F161.
- `install` ends by asking whether to create the icon and open the panel. F161.
- `doctor` and System in the panel warn when Node has known security problems and say which version is needed. F161.

### Changed
- `install` and `add` leave a registration that is already right as it is; one to replace keeps its options and variables. F161.

### Fixed
- **The panel's icon on Apple silicon Macs** started under Rosetta. If you already have it, make it again with `aigentrica-mcp panel --icon`; macOS asks once more for the permission for protected folders. F161.
- The configuration form could write old values over the ones changed in the meantime, and without a form it let the model write the configuration. F161.
- On Windows, with an accented user name, the panel's icon always looked broken. F161.
- The panel opened from the icon said «This project is no longer in the registry». F161.
- npm, started by the launcher, no longer keeps compiled code in a temporary folder shared by the computer's users. F161.

## 2.19.0 — 2026-12-25

### Added
- **tokensave, optional, during the installation.** `install` offers this free program by other authors, which indexes the code on your computer so that Claude reads only the parts it needs. It shows the exact commands and what changes, and starts only if you say yes; it uses Homebrew or Scoop, if you have them, and turns off tokensave's worldwide counter before connecting it to Claude Code. If you already have tokensave, nothing changes. `--tokensave` says yes without the question, `--no-tokensave` skips the step. What it reads, what it sends and how to remove it are in «tokensave» in the README. On Windows, on 25 December 2026, Scoop refuses tokensave 7.19.1 because of a hash its authors have not updated: AIgentrica is installed all the same. F159.
- `doctor` says whether tokensave is there, its version and whether it appears connected to Claude Code; `init` reminds you how to create the index, or how to get tokensave. F159.

### Fixed
- On Windows `install` recognises a missing program from the PATH, no longer from the exit code of `cmd`. F159.

## 2.18.0 — 2026-12-24

### Added
- **A measured model and effort for all 56 agents.** 598 runs on five configurations: Sonnet medium for 29 agents, Haiku medium for 21, Fable high for AISA-01, AIWDA-01, 02 and 05, Opus medium for AIBPD-01 and low for AISA-05. The effort is new: it is in the agent's text, in `list_agents`, in the panel's inspector and in the `effort:` line of the subagents of `init --subagents`. The table is in «Recommended models». F144.
- `eval judge` has a reference for AICA-01, AIPCA-01 and AIWDA-01 too: the threshold now applies to the directors of all five cases. F144.

### Changed
- **The 17 agents that followed the session's model now have one of their own**, directors included. The subagents already copied into your projects do not change; those copied from now on do. Fable may have a limit of its own or use paid credits, depending on your plan: to avoid it, change `model:` in the four subagents. F144.
- `eval judge` compares with the best configuration measured for the agent, no longer always with Opus, and says which one it is; four agents keep the Opus reference. F144.
- The review rule of the departments names Fable next to Opus. F144.

## 2.17.0 — 2026-12-24

### Added
- **One panel page for every session.** With a page of the panel already open, `open_panel` no longer opens another: the page shows «A session asks to open…» with «Go to the project», and the project changes only when you press it. The terminals of the Dev Room stay alive. With the page in the background and notifications allowed, a system notification takes you there. F158.

### Changed
- The panel decides whether to open the browser, not each session: sessions started together open one page, and a reload or «Restart» opens no other. The icon and `aigentrica-mcp panel` always open one. F158.

### Fixed
- With several pages of the panel open, each with a terminal, a new page could wait for ever: the browser grants few connections to one address. Now all the pages of a browser share theirs. F158.

## 2.16.0 — 2026-12-24

### Added
- **Your project's app in the Dev Room.** Start it in the terminal, write its port in «Environment» (`3000`, or `localhost:5173/app`) and the canvas shows it at the size of the chosen device, hot reload included, or beside the prototype with «Compare», on the route of the screen. The panel does not start or stop your server and does not read its output: it only asks the port whether it answers, every 5 seconds until it does. The address is saved per project in the browser. Only `localhost`, never the panel's port. F154.
- When the app forbids being shown inside another page, or asks to sign in, the panel says why and offers «Open in the browser»: in the frame the sign-in may not work, because the browser does not send `SameSite` Lax or Strict cookies there. F154.

### Changed
- **Dev Room in two columns** (from 1024 px): on the left the studio with the terminals below, on the right the agents' questions at full height; «Environment» above «Projects» (the former Layers), the studio's bar over both columns, the panel's sidebar collapsed unless you open it there. F154.
- **Questions as a list** in the Dev Room: the options one below the other, «Other» to write an answer of your own or a note, then «Send»; choosing an option no longer answers at once. F154.
- The panel's Content-Security-Policy allows frames from `localhost`, for the app; the app stays in a sandboxed frame of another origin, which reaches neither the panel nor the terminal. F154.

### Fixed
- The Dev Room sometimes opened without its terminal until the page was reloaded: now it says that the panel does not answer and tries again by itself. F154.
- «Show» on a new revision, on the canvas, did not lead to it. F154.

## 2.15.2 — 2026-12-24

### Added
- **Library: credentials in HTTP APIs** (RFC 10095, BCP 249): an API answers 403 to a credential received over HTTP instead of redirecting to HTTPS, and revokes it. For AISA-04, 06, 09, 10 and AICA-03, 05. F130.
- **Library: Prisma ORM 8**, first stable release: the new contract file, commands and client, what is missing, and how to stay on 7. For AISA-02, 04, 06, 07, 12. F130.

### Changed
- **Library: Node.js.** CVE-2026-143945, critical, in 26.x before 26.15.1; minimum versions 26.15.1, 24.24.0 and 22.24.0; the card now also reaches AISA-09 and AICA-09. If you run AIgentrica on Node.js 26, update Node.js too. F130.
- **Library: TypeScript 7.1**, stable, with its new API and content mappers. F130.

## 2.15.1 — 2026-12-24

### Fixed
- **GitHub without a keychain.** On Windows, and on Linux without `secret-tool`, the panel no longer asks to save a token that cannot be saved there: Plan and System › GitHub say that the state comes from `plan/` and how up to date it is, from your local git. «Update plan/» runs `git pull --ff-only` in that folder after your confirmation, with your own git access, and says why when it cannot (local changes, not a fast-forward, network, credentials) without changing the folder; «GitHub link…» lets you keep the link or remove it on this computer. «Refresh from GitHub» is not shown there. The same text in `doctor` and in the writes. #69, F155.
- **Dev Room columns.** Layers 320 px and Questions 480 px (up to 640), the full-window studio 320/320; a width you drag is saved per view, and widths saved in a wider window shrink to fit a narrower one. Long questions, paths and URLs wrap instead of scrolling sideways. #70, F155.
- **Canvas.** The left button drags the canvas in every direction, also over the screen; «Interact» (I) gives the clicks to the prototype instead. Zoom from 25 % to 200 %; in the studio Ctrl/⌘ + `+` `-` `0`, Ctrl/⌘ + wheel and pinch zoom the canvas, also over the preview, never the browser page. #70, F155.
- Findings: the «Status» chips stay inside a narrow column, and long statuses wrap in the table without pushing «Source» out of view. #67, F155.

## 2.15.0 — 2026-12-24

### Added
- **A terminal in the panel.** Project › Dev Room opens your computer's shell (zsh or bash on macOS; PowerShell, cmd or Git Bash on Windows) in a registered project's folder, as in the VS Code terminal: you write `claude`, or anything else, with your own access. A paste of several lines, or with control characters, asks to confirm before reaching the shell. Up to 8 terminals in tabs; they stay alive while you move between views and close with the page, after the browser's confirmation. The panel starts no commands, never writes in the terminal, and neither saves nor sends its text. Above the terminals the Design Studio of the project and the agents' questions, answered without leaving the view. F153.
- **Pairing.** The first terminal of a browser asks for a 6-digit code that the panel shows only in a window of your system; the pairing gives the page a key of its own, kept in the browser, which every terminal request needs together with the panel's cookie. Once per browser and per panel start. F153.
- A notice before the first terminal, with the residual risks (browser extensions, node-pty, shared Windows computers) and how to remove the terminal. F153.
- `terminal` in the configuration: `/mcp__aigentrica__configure` › «Terminal in the panel», or `"terminal": false` in `~/.aigentrica/config.json`. Off, from the panel's restart, its routes answer 404 and node-pty is never loaded. F153.

### Changed
- The sidebar: «Dev Room», in orange, in place of «Design Studio»; «Design Studio» under it opens the full-window studio, in its pink with the cloud of Stitch. The address `#/prototypes` leads to the studio. F153.
- From the icon, with Chrome, Edge or Brave, the panel opens in a browser profile of its own in `~/.aigentrica/browser/`, without extensions or sync. F153.
- «Restart» with terminals open says how many and asks to confirm, because it closes them. A terminal open counts as activity: the panel does not close for inactivity. F153.
- Findings: the «Status» filter groups statuses written by hand by their base (the text before the first «:», «(» or «,»), becomes a menu above 8 options and cuts long ones with an ellipsis; the table keeps the full status. F153.
- The package includes node-pty 1.1.0, trimmed to macOS and Windows and checked file by file at release; it is loaded only when you open a terminal. F153.

## 2.14.0 — 2026-12-23

### Added
- **An icon that opens the panel.** `aigentrica-mcp panel --icon` makes it once: on macOS the `AIgentrica` app in `~/Applications` (Launchpad, Spotlight, the Dock), on Windows a shortcut in the Start menu. A double click starts the panel and opens it, with no terminal and no Claude Code session; with Chrome, Edge, Brave or Chromium as the default browser it opens in a window of its own. `panel --no-icon` removes it, and on macOS also the permission for protected folders. F151.
- Panel: **Add project**, in the selector, the Workspace, the empty registry and «Folder not found». You write or paste the folder's full path, the panel checks it and shows what it found, and registers it only after your confirmation; network paths are refused. F151.
- Panel, Operations: **New session** opens Claude Code in the project folder with no message, or copies the folder if nothing opens. F151.
- Panel, System: the «Open the panel» card, with the commands that make and remove the icon. F151.

### Changed
- The browser opens the panel with a one-time code (valid 60 seconds and once) instead of the token, so the token no longer stays in the browser history. `open_panel` and `panel` give an address only if the browser does not start. F151.
- The panel stays on while one of its pages is open; the 15 minutes start after the last one closes. `panel` and the icon restart a panel of an older version. F151.
- `doctor` says when the panel icon no longer works, with `panel --icon` as the fix. F151.
- On macOS, when the system refuses AIgentrica access to a project folder, the panel says so and where to allow it, instead of «Folder not found». F151.

## 2.13.0 — 2026-12-22

### Added
- **AIgentrica updates by itself, and the automatic update is on by default.** It is installed once per computer, for all your projects: every 6 hours it asks the npm registry for new versions and takes one 24 hours after its publication, only if the registry's signatures and the provenance of the release are valid. It switches when no call is running, without reconnecting the server or reloading VS Code; a version that does not start leaves the previous one in use. New tools appear at once, prompts and server instructions from the next session. What goes out are requests to registry.npmjs.org and, to verify, to tuf-repo-cdn.sigstore.dev (Sigstore), with nothing about your projects. To turn it off: System › Automatic update in the panel, `"autoUpdate": false` in the configuration or `install --no-auto-update`. F150.
- **This is the last version to install by hand**: `npx -y @aigentrica/mcp@2.13.0 install`, then restart Claude Code. The automatic update needs Node 24.15 or newer; with Node 22 AIgentrica works as before, with the notice and the command to run. F150.
- `aigentrica-mcp migrate [folder] | --all`: removes from your projects what earlier versions left there (the entry in `.mcp.json`, the local-scope one, the Stop hook with a version), after a preview and your confirmation; the files tracked by git need a second one. Also in the panel, System › Migration. F150.
- `aigentrica-mcp update`: checks and installs a new version now, with the same checks and without the 24-hour wait, also with the automatic update off. `updateWaitHours` in the configuration makes the wait longer (24 to 720 hours). F150.
- Panel, System: the «Automatic update» card, with the version in use, the last check, the last update, the last error and the switch, and the choice of the project's language. F150.
- `aigentrica-mcp projects lang <name> <it|en|none>`: the project's language is now in the registry of projects. F150.

### Changed
- `init` no longer writes `.mcp.json` nor a version of AIgentrica in the project, and adds the folder to the registry of projects with its language; the Stop hook calls `aigentrica-mcp check --hook`. The texts of a new project say so too. F150.
- `doctor` finds the installations left in a project and the pinned versions, with the command that fixes them, and shows the version in use with the commit it was built from, the last error and the versions refused. F150.
- Panel: with the automatic update the version button offers only the restart; without it, it gives the `install` command and no longer writes the client's configuration. F150.
- The npm package carries its dependencies inside, so all the code that runs is covered by the release's provenance; the download grows to about 5 MB. F150.
- «Learn»: the lessons on MCP and on safety describe the single installation and the verified update. F150.

### Fixed
- `check` recognises more Italian words as the outcome of a verification (passa, superata, fallisce), and a command's answer after an arrow. #63.

### Breaking
- `add --project` and `add --local` are gone: AIgentrica is registered only for your user. A project that still has its own registration stays at its old version until you run `aigentrica-mcp migrate`. F150.

## 2.12.5 — 2026-12-21

### Changed
- Panel: a fixed **Workspace** item at the top of the sidebar (inside the Workspace «Back to {project}», or «Choose project» with none to go back to); Activity has two tabs, «Live» and «Earlier sessions» (`#/activity/past`), and Agents links to the reports of earlier sessions. aigentrica-site#147.
- With and without AIgentrica: the outcome needs at least two runs per arm, otherwise «too few runs»; the eval result records the language of the run and the comparison is split by package version and language (older results: «language unknown»). #49, #50.

### Fixed
- Panel: the Design Studio follows a change of language without reloading the page. #55.
- Panel: after «Prepare again» the focus is on the dialog's title. #56.
- Windows: the scope warning finds the local entry whatever the case of the drive letter (`c:/` or `C:/`). #59.

## 2.12.4 — 2026-12-21

### Added
- Panel: after `npm i -g` of a newer version, the version button becomes «Restart with vX.Y.Z»: the panel starts the installed version on the same address and the page reloads by itself, without reconnecting the sessions. While it runs, the panel checks the registry for new versions every 6 hours, not only at its start. F147.

### Fixed
- GitHub: a token GitHub does not accept (401) is reported as not valid or revoked, no longer as lacking permissions; the «GitHub not read» notice points to System › GitHub › «Check». #38, #44.
- Panel: «Token saved» introduces only the lists it shows, and names a repository once when state and code are the same. #39, #41.
- Panel: the inspector of a phase without its milestone on GitHub says so and no longer offers «Close the milestone». #42, #43.
- GitHub writes: the labels an issue needs are created with their colours before it, and «Create the missing labels» recolours the grey ones GitHub created by itself; the priority is the one the cell starts with, so the reason may name another; in «Bring the backlog to GitHub» a dependency on a done row of another phase is no longer «not on GitHub». #40, #45, #46.

## 2.12.3 — 2026-12-21

### Fixed
- Windows, security: a `claude.exe`, `npm.exe` or `git.exe` in the folder of a project no longer runs in place of the installed one. Programs are looked for only in the system's PATH. F146.
- Windows: a server registered with `add --local` is recognised by `doctor`, by the notices of `add` and `install` and by the panel's update. F146.

## 2.12.2 — 2026-12-21

### Changed
- Panel, Agents: the page opens on the graph, now the first tab. The links of Operations still lead to the catalog. F145.
- Panel: Usage and Measurements move from the sidebar to the top bar, as icons beside System; on a phone they stay in the menu. Between 768 and 1023 px the top bar shows only the name of the page, which used to run into the connection icon. F145.
- Faster commands: `server.ts` loads only the module of the command it runs, and `list`, `check --hook` and the others no longer load the MCP SDK. On the computer used to measure, `list` went from 626 to 192 ms and `check --hook` from 1075 to 812 ms. F145.
- Usage: API prices of 2026-12-21, with Fable, the cache read price of each model and Haiku's higher prices for long requests. F144.
- `eval`: the task for the whole department is in all five cases, and the folder given to the agent leaves out those of later cases. New material for twelve judgement roles in `examples/`. F144.
- Large functions of the server and of the Prototypes studio are split over tested ones: same tools, commands, texts, exit codes and files on your computer. F145.

### Fixed
- A panel that starts after its home folder has been removed no longer recreates it: it does not start. F145.
- The MCP lesson points to `mcp-server.ts`, where the server is now. F145.

## 2.12.1 — 2026-12-21

### Fixed
- Windows: the panel no longer opens a console window. It runs without a console and, while its page was visible, it started `git` every 10 seconds with a window of its own; `git`, `claude` and the keychain tools now start hidden.

## 2.12.0 — 2026-12-21

### Added
- `eval` measures a case without AIgentrica too, on the same model: `arm` in the tool, `--arm with|without` in the terminal, the same in `start`, `submit` and `judge`. With `without`, `start` gives only the task and the report format, and `judge` applies no threshold and says so. The result keeps the arm; results saved before count as `with`. Not for `orchestration-newsletter`. F133.
- In the panel, Measurements compares the two arms per case, agent, model and effort: cases won, tied and lost, minimum and maximum of each arm, extra tokens. While there is no comparison it explains what it measures and gives the commands to start one. F133.

### Changed
- The blind evaluator gets the findings with neutral ids (`F1`, `F2`…) in place of the agent's, which revealed the arm; the result keeps the match with the original ids. For a department task it is no longer told that the report is the work of a team. F133.
- The lesson «Choosing a model» explains how to measure whether an instruction is worth its tokens; `learn/phases.md` lists phase F133. F133.

## 2.11.0 — 2026-12-20

### Added
- Approved writes on GitHub from the panel: a closed list of operations on the state repository (open the issue of a task or a finding, change the state, close as done with the evidence link or as cancelled, put in the phase's milestone, create the missing labels, create or close a phase's milestone, bring a phase's backlog with its «blocked by» dependencies). Each one validated first, shown word for word with the state repository of the registry, approved once in the panel's page, which writes it. Nothing else is written: no comments, free text, assignees, deletions or renamed titles. F142.
- `token set github.write --expires <YYYY-MM-DD>`: a second fine-grained token, Issues on the state repository only, saved in the keychain with no application allowed to read it, so on macOS every read asks your password; no command reads it back. `token status` shows both tokens, `token remove github.write` deletes it. F142.
- `init` writes `permissions.deny` rules: Claude Code does not read or change `~/.aigentrica/` and does not run the keychain tools (`security`, `secret-tool`). F142.

### Changed
- The server instructions and the README name the approved writes among the outbound requests. README «Approved writes on GitHub», with the rule: titles go to GitHub, no people's names and no @mentions. F142.
- `learn/phases.md` lists phase F142. F142.

## 2.10.0 — 2026-12-20

### Added
- `doctor` checks the GitHub setup of the project of its folder, if registered with `projects github` and with the token saved: token and expiry, the permissions on the two repositories, a private state repository, the labels `prio:P0`–`P3`, `rep:` and `stato:`, the milestone of the phase open in `plan/`. Each missing item comes with the link where to fix it; read only, without the network a single warning, without GitHub no request. F143.
- README «Setting up the state on GitHub»: five steps, always in this order (private state repository, `projects github`, token, `token set`, `doctor`). F143.

### Changed
- `projects github` prints steps 3–5: the fine-grained token link with name, owner, a 90-day expiry and read-only permissions already chosen, the `token set` command with the expiry date, and `doctor` with the project folder. It refuses `--state` and `--code` of two owners: a fine-grained token reads the repositories of one owner only. F143.
- The server instructions and the directors' text: the token is never asked for or accepted in the chat; the command to run in the user's terminal is given instead. Without a token, the panel's source notice points to `token set` and `doctor`. F143.
- The promise texts (server instructions, README, the `doctor` line) name the read-only GitHub requests of `doctor`. F143.
- `learn/phases.md` lists phase F143. F143.

## 2.9.0 — 2026-12-20

### Added
- The state of a project can be read from GitHub: milestones `FN — …` are the phases, issues `FN-NN — …` with a milestone are the tasks, the labels `prio:`, `rep:` and `stato:` give priority, departments and state, the «blocked by» relations the dependencies, a link at the end of the description the evidence. `plan/` keeps `README.md` and the phase files with goal and criteria. Only a private state repository, only issues of owners, members and collaborators; authors, assignees and comments are never read. F141.
- `projects github <name or id> --state <owner/repo> --code <owner/repo>` (and `--remove`) fixes in the registry the state repository and the code one, whose latest Actions run the panel shows. The registry becomes version 2 only while a project has GitHub repositories. F141.
- `token set github --expires <YYYY-MM-DD>`, `token status` and `token remove github` keep a fine-grained read-only token (`github_pat_…`) in the system keychain (macOS, Linux), never in a file or an environment variable; `token set` checks Metadata, Issues, Pull requests and Actions on the repositories in the registry. F141.
- `check` reports what GitHub does not enforce: a milestone or an issue without its id or in another phase, a missing or repeated `prio:`, an unknown `rep:` or `stato:`, a `stato:` on a closed issue, a task done without evidence while its milestone is open. F141.
- In the panel, Plan, Roadmap, Backlog and Kanban show where the state comes from («Source: plan/ files» or «Source: GitHub · repository» with the time of the read), the latest Actions run as a link, and «Refresh from GitHub»; the state is read again every 5 minutes. F141.

### Changed
- Without a token or without the network, the state of a project registered with GitHub is read from `plan/` with a notice that says why, without errors. The Stop hook never calls GitHub. F141.
- The server connects to the internet in two cases: the npm registry and, only for a project registered with `projects github` and a saved token, read-only requests to `api.github.com`. F141.
- `learn/phases.md` lists phase F141. F141.

## 2.8.0 — 2026-12-19

### Added
- One panel for every project and every Claude Code session, instead of one per session: a process of its own on `127.0.0.1` (port 29990, or one of the next nine), started by the first session that needs it and closed 15 minutes after the last session ends and the last question is answered. F140.
- The registry of projects in `~/.aigentrica/projects.json` and the `projects` command: `projects list`, `projects add [folder] [--name <name>]`, `projects remove <name or id> [--history]`. It is the only file with the paths of your folders; everywhere else a project is a hash of its path. F140.
- In the panel: the project selector at the top of the sidebar, with the questions and open sessions of each project and a dot for the questions of the other projects; the project in the address (`?project=<id>`); the Workspace (`#/workspace`) with a card per project, the activity and usage of all projects and «Add to the registry» for a folder with an open session that is not registered; one card per open session in Operations; the questions of every project in «Needs you», grouped by project. F140.
- Each open session writes a small file in `~/.aigentrica/sessions/`, and the questions of `ask_user` and `design` wait in `~/.aigentrica/questions/<id>/` until you answer them from the panel. A question survives a panel that closes: the session starts the panel again and the question shows up. F140.
- A session and a panel of different versions tell you: the page names a session whose files it cannot read, the session names a panel it cannot use (in the first tool, in `open_panel`, `ask_user`, `design`, `doctor` and `panel`), with what to do. F140.
- `backup` also copies the registry of projects, and `backup --restore` brings it back unless it is not valid. F140.

### Changed
- `open_panel` and `aigentrica-mcp panel` open the single panel on the project of the session or of the nearest registered folder, and start it if it is not running. F140.
- The `design` import question stays within 4 options: with more than 2 free screens of the plan, «Plan screen» takes the screen's id in the note. F140.
- `history --clear` and `projects remove --history` also delete the files of sessions that ended and their questions. F140.
- `learn/phases.md` lists phases F132, F138, F139 and F140. F140.

### Fixed
- The registry is read only if it is a regular file of your user, as the other files of `~/.aigentrica/`. F140.

### Breaking
- The server no longer opens a panel of its own and no longer writes `~/.aigentrica/panels/`: a bookmark to the old per-project port (20000–29999) no longer works; use the single panel's address. The addresses left in `~/.aigentrica/panels/` are deleted once their session has ended. A session of 2.7.0 or earlier keeps its own panel until you reconnect AIgentrica (`/mcp` › reconnect). F140.

## 2.7.0 — 2026-12-18

### Added
- The panel's Prototypes page is a full-screen studio: Layers (projects, then the routes with their device versions), a canvas with the screen in a frame of its device's real size (zoom 50–200 % and fit, pan with the arrows, the wheel or space and drag, keyboard shortcuts) and an Inspector with revisions, comparison side by side or stacked, and the brief. Below 1024 px the side columns open as panels. F131.
- The page updates by itself when `design/` changes, keeping selection, zoom and position; a new revision of the screen in view is announced with «Show» instead of replacing it. F131.
- `design` `store`: the `route` parameter groups an off-plan screen with the other device versions of its route. F131.
- The Stitch entry the panel writes has `timeout: 600000` (ten minutes): Claude Code waits 60 s per request on an HTTP server, a generation can take longer. If Stitch is already configured, add `"timeout": 600000` to its entry in `~/.claude.json` (or remove it and add it again from the panel). F131.

### Changed
- Mobile first: a plan row without a device is the mobile version (it was desktop), and `store` refuses the first revision of a tablet or desktop version before the mobile one of the same route has a revision, with an error that says what to do. `screens` writes the mobile prompts first and reports a stored screen whose device differs from the plan's (the stored device stays). F131.
- After a Stitch timeout the `design` tool and the `stitch-prompt-review` card say not to call again or regenerate: tell the user, wait, then check with `list_screens` and `get_screen`. F131.
- `learn/phases.md` lists phase F131. F131.

### Breaking
- A `design.json` with `route` on an off-plan screen is refused by versions before 2.7.0 (closed schema). F131.

## 2.6.1 — 2026-12-16

### Fixed
- On Windows, with Claude Code installed by npm (`claude.cmd`), the panel writes Claude Code's configuration (pinned version update, Stitch) instead of answering that `claude` is missing: the program behind npm's shim starts without `cmd.exe`, so the JSON entry arrives unchanged. F129.
- `learn/phases.md` lists phase F129. F129.

## 2.6.0 — 2026-12-16

### Added
- «Resume in Claude Code» in the panel's Plan view: the resume message composed from the plan (phase in progress, its file, the first task to do) in a `claude-cli://open` link for the project folder, with a button to copy it. Claude Code asks to confirm the folder and sends the message only on Enter; links longer than 5,000 characters are not built. F128.
- Lesson «Working without a terminal» in `learn/`: Claude's desktop app, Remote Control, what Anthropic keeps while it is connected, the panel next to the app and the resume link; glossary term «Remote Control». F126.

### Fixed
- `learn/phases.md` lists phases F124, F127, F128 and F126. F126.

## 2.5.1 — 2026-12-16

### Fixed
- `learn/phases.md` lists phase F123, the study of the role library, with the context lesson. F125.

## 2.5.0 — 2026-12-16

### Added
- Library cards from other departments: a card's roles may name agents of any department, who receive it as «linked», with the owner department in brackets; `library` reads it with their id. F125.
- `library` without `cards` (tool and command) lists all the cards the agent can read, its role's marked *. F125.
- 191 library sources (there were 77), each with the roles that follow it: every one of the 56 agents has at least one source of its own or linked. Sources stay out of the model's text. F125.

### Changed
- The agent text lists only the cards of the agent's role, its department's and the linked ones, followed by «N other cards»; the reference for the department's next agents gives the ids of their role's cards. The index stays within 3 KB for every role, the agent text within 11 KB. F125.
- A card may cite the source of another department: a source has one owner, and source ids are unique across the catalogue. F125.

## 2.4.0 — 2026-12-16

### Added
- `panel` command (`npx @aigentrica/mcp panel`, in Claude Code `!npx @aigentrica/mcp panel`): reopens in the browser the panel of the Claude Code session open in the project, without asking Claude and without a call to the model. It goes up from the current folder and opens the most recent running session; it prints the address only if the browser does not open. No panel running: a message and exit code 1. F122.
- The server writes the panel's address in `~/.aigentrica/panels/<hash of the project folder>-<pid>.json` (folder 0700, file 0600, one file per session) and deletes it when the session closes; with an unsafe folder it writes nothing. F122.
- `doctor` says whether the project's panel is running, and on which port. F122.
- When the last panel tab closes, the next answer of a tool asks the model to tell you the command to reopen it, once per session; the browser does not reopen by itself. F122.
- The panel can be installed as an app in Chrome and Edge (manifest and icons served by the panel, behind the session cookie, no service worker); System › Status has a «Reopen the panel» row. F122.
- New session: until it loads an agent, the panel shows the agents of the last session of the session history, with the time of its last activity, and takes the phase from its last `task_id`. F122.

### Changed
- The panel's port is the same for each project (between 20000 and 29999), so a bookmark or the installed app keep working; if it is busy, a random one as before. The token still changes at every session. F122.
- The panel's refusal pages are HTML with language and title; an address of a session that has ended says so and gives the command to reopen the panel. F122.

## 2.3.0 — 2026-12-16

### Added
- Design Studio tied to the plan: the `design` tool's `screens` action reads the «## Screens» tables of `plan/` (route, phase, optional device) and writes the planned screens in `design.json` and one prompt per screen in `brief.md` › Screens. Run it again when the plan changes: screens already stored and no longer in the plan stay, marked off plan. F121.
- `store` with `path`: the HTML is read from a file inside the project folder (at most 1 MB, no links leading outside), so it does not pass through the model's context; the answer gives bytes and sha256. `html` stays for clients that cannot write files. F121.
- `import` action: with the list of Stitch's `list_screens`, the panel asks for each screen not yet stored whether it is a screen of the plan, off plan (with a reason) or discarded; discarded screens are not asked again. F121.
- `brief` with `section`: replaces one «##» section of `brief.md`, or adds it at the end, without rewriting the rest. F121.
- `check` warns about the Design Studio: screens of the plan without revisions, screens off plan without a reason, screens without an approved revision after the implementation was authorised. Warnings only: they do not make `check` fail. F121.

### Changed
- With Screens tables in the plan, `store` refuses an id outside the list unless `extra` gives the reason. F121.
- Panel, Design Studio: the plan's screens in its order, with route and «To do» for those without revisions, then those stored off plan with the reason; the number of Stitch screens discarded. F121.
- The card `stitch-prompt-review` and the `design` tool's texts: sample data invented and recognisable as such, the Design Brief's colours in the prompts and in the review, one generation at a time with `list_screens` after a timeout, Stitch's web interface and `import`, `store` with `path`. F121.

## 2.2.0 — 2026-12-15

### Breaking
- **Nothing is sent to AIgentrica any more.** The `rate_agent`, `share_usage` and `submit_project` tools, the `rate` and `project` commands, the rating form and reminders, and the panel's «Rate», «Share the totals» and «Send the measurements» are removed. The only outbound request left is the version check on the npm registry, off with `--no-update-check`. F120.

### Changed
- `eval` keeps working and its results stay in `~/.aigentrica/eval/`. F120.
- Panel: the Ratings view becomes **Measurements**, with the `eval` measurements only; `#/quality` stays. F120.
- The configuration form no longer has «Agent ratings». A `config.json` saved with `ratings`, and the `--no-ratings` option of the server and of `install` and `add`, are still accepted and change nothing, so an existing setup keeps starting. F120.

## 2.1.0 — 2026-12-15

### Added
- Panel: **Update to vX** under the version when the npm registry has a newer one. After your confirmation the server pins the new version in Claude Code's configuration, in the scope where AIgentrica is registered, with `claude mcp`; the rest of the file does not change and, if the new entry cannot be written, the old one goes back. With a global installation the panel gives the command to copy. F118.
- Panel, Design Studio: a line at the top says whether Stitch is not configured, configured with the notice not yet accepted, or in use. **Use Stitch** shows the notice first, then asks for the API key and adds Stitch to Claude Code at user scope with `claude mcp`: the key is never sent back to the page, logged or written in `design/`. F118.
- Panel: on narrow screens (from 360 px up to tablets) a bottom bar with the six Project views. F118.

### Changed
- Panel: System moves from the sidebar to the header, next to the theme; `#/system` and the search entry stay. F118.
- Panel: Project › Prototypes is now **Design Studio**, with its own colour and a cloud mark for the external service; `#/prototypes` stays. F118.

### Fixed
- Panel: the header fits 320 px without horizontal scrolling; the page has a single `main` landmark. F118.

## 2.0.0 — 2026-12-14

AIgentrica is open source again, under the MIT licence, from a new public repository. 2.0.0 continues from 1.22.0: versions 1.23.0 to 1.39.0 are deprecated.

### Breaking
- **For users of 1.23.0–1.39.0.** The integrations and everything built on them are not in this version: the tool events, credentials, policies and approvals and the `operation` tool, the adapters, the GitHub, Bitbucket and Jira reads and `init --clone`, the external scanners and test tools, the department views, the panel's writes to `plan/` and to the issues, the timeline, the workflows between departments and the `resume` tool. The `aigentrica.json` files and the tokens saved by those versions are no longer read.

### Added
- Plan: optional «Depends on» (`Dipende da`) backlog column, with task ids of any phase. `check` reports as errors an id that is not a task of the plan, a task that depends on itself and a cycle; as a contradiction a task in progress, in review or done whose dependencies are not done; as a warning a cancelled dependency. F96.
- Ready and waiting tasks, computed without models from the same reading: listed in the output of `check` and shown in the panel (Plan, Backlog, Kanban, inspector) as «Ready» or «Waiting for» with the dependencies. F96.
- Evidence of a task done: in a phase not completed with the «Status» column, its «Done» entry needs a commit, a command with its outcome or a file in `audit/<id>/evidence/`. The panel calls it «declared», not verified. Completed phases keep their outcome. F96.
- Panel, System: the «Controls» card says who enforces each control and whether it is a technical block or advice; the same table is in the README. F96.
- Design Studio: the `design` tool (with the panel) saves in `design/<project>/` of the project folder the brief (Product Brief of AIBPD, Design Brief of AIWDA) and the screens' HTML, one file per revision, never overwritten, with `design.json` in a closed schema. The screens come from Google Stitch, configured as an MCP server of your client (AIgentrica never calls it), or from the model. F108.
- Before a project's first screen from Stitch the server shows a notice in the panel (what goes to Google, human review on a sample, training off, no feedback, sample data only) and records only the text's version and the date. Approving a revision and authorising the implementation with AISA are two separate questions the server asks itself: what is recorded is your answer. F108.
- Panel: **Project › Prototypes** (`#/prototypes`), projects, screens and revisions read only, with the preview and the comparison of two revisions. The preview runs in a sandboxed frame that cannot read the panel and loads only Tailwind's CDN and Google Fonts, which Stitch's HTML needs. F108.
- AIWDA library card `stitch-prompt-review`: how to write Stitch prompts with sample data and review the screens. F108.

### Changed
- Licence: MIT, as up to 1.22.0. The package points again to the repository `flgisimone/aigentrica` and is published from its CI with npm provenance. F119.
- «Done» entries are recognised as `- F3-02:` too, besides `**F3-02**`; the Stop hook reminds once also for the new contradictions. F96.
- Panel, Plan: the backlog shows the written state («Blocked» included) instead of only done or to do. F96.

### Fixed
- **The server no longer runs out of files** (`EMFILE`): with the panel open, the server left open the subagent transcripts it reads to know when they started; in a long session it could no longer open files.

## 1.22.0 — 2026-12-07

### Added
- Panel, Conversation: search by text and agent (code name, role, id, department), case and accents ignored, kept in the address; it filters the messages, marks the matches, says how many of how many, and «Show in conversation» brings a result back into its context with the focus on it. It works in earlier sessions too. F86.
- Panel, Activity and Roadmap: the same search, in Activity together with the kind filter, in Roadmap by phase id and title. F86.

### Changed
- Panel, Conversation: the messages scroll in their own area that opens on the latest, like a chat; a new message keeps you at the bottom only if you were there, otherwise «New messages (N)» takes you down (immediately with reduced motion). F86.
- Panel, Graph: a timeline. One row per department, always all five, and one node per turn of an agent (its consecutive calls, «×N»), one column each in order: an agent called again after another one comes back further right, so every arrow goes forward, as an elbow, from a turn to the next. It is a carousel that opens on the latest turns, with «Earlier turns» and «Later turns», the count of the turns in view and the department acronyms fixed at the left; a turn opens its call in the inspector. F86.

### Fixed
- Panel: the attention button of the top bar held a two-digit count outside its edge; it now grows with the count and shows «99+» beyond 99, while its name says the real number. F86.

## 1.21.0 — 2026-12-07

### Added
- `check`: warnings, which are not errors and do not make the command, `doctor` or the Stop hook fail. The first one: more than one phase in progress, naming the phase the panel shows. F87.
- Plan format: the `on hold` (`sospesa`) phase status, for a phase open but waiting for someone else, in the format the directors and `check` describe. F87.
- `doctor`: the project's language, from `--lang` in `.mcp.json` or the saved configuration, with a warning when it follows the system. F87.
- The server's `serverInfo` has the title «AIgentrica», for clients that show it. Claude Code shows the `.mcp.json` key instead, so it still reads «Aigentrica». F87.

### Changed
- With more phases in progress, the panel and `status` show the phase of the last `task_id` given to `agent` in the session (for `status`, in the saved sessions), else the first in progress; the Plan view and `status` name the others. F87.
- `init` asks for the project's language in a terminal; without one, `--lang it` or `--lang en` is required. The language goes in `.mcp.json` (`--lang`) and in a line of `AGENTS.md`. The configuration form offers Italian or English; an empty saved value still means the system's language. F87.
- The panel opens in the browser at AIgentrica's first call of the session, once, if nobody is watching it. F87.
- Every `/clear` the server instructions and the directors suggest comes with the message to paste after it: phase, `task_id` and state to resume from. F87.

### Fixed
- A phase written `on hold` counted as open. F87.

## 1.20.0 — 2026-12-06

### Added
- `doctor` command: checks Node, a newer version (the existing version check, off with `--no-update-check`), the registration in Claude Code, the configuration and, in a project folder, `aigentrica.json`, the version pinned in `.mcp.json`, the reminder, Stop hook and `permissions.ask` entries written by `init` and `check` of `plan/` and `audit/`; for each item the cause and the command that fixes it. It writes nothing; exit 1 with a problem, for CI. F83.
- `status` command: version, language, panel and history, the open phase with tasks done out of the total, the `check` result and the last saved session, without writing or requests. F83.
- `backup` command: copies `~/.aigentrica/` (configuration, `eval` results, session history) into a dated folder readable only by the user; `backup --restore <folder>` puts it back, refusing over existing data unless `--force`. Only AIgentrica's own files, never links. F83.

## 1.19.0 — 2026-12-06

### Added
- Panel: a **Cowork** group with two views. **Conversation**: the session as a conversation, oldest first: the task of every call, its report, the questions with your answer and note, and the panel's notices, each with its kind, agent, role and time, linked to the agent, to the backlog task given with `task_id` and to its phase; channels «Session» and one per department used, with the new messages since you last looked (counted in the browser), also in Search; the earlier sessions of the history open in the same view. **Decisions**: the «Decisions» table of the plan README with its status (accepted, superseded with a link to the decision that replaced it, or none), the «Proposals to confirm» of the phase in progress and the answers given in the session, with search and a status filter, through a new read-only route, `/api/decisions`. Read-only: nothing is written from here but the answer to a question. F81.
- Panel: an agent's inspector has a «Conversation» tab with its tasks, reports and the questions asked while it worked. F81.
- Panel: the questions answered in the session stay in its state with the answer, the note and the time (at most 100); the session history keeps the time of each answer. F81.

### Fixed
- Panel: inactive tabs in the light theme reach AA contrast. F81 (#140).

## 1.18.0 — 2026-12-06

### Added
- Panel: three views in the Project group. **Roadmap**: every phase of the plan with its status, tasks done out of the total (cancelled ones left out) and issue, in progress, to do and completed. **Backlog**: every task of every phase in one table with phase, state, department and priority, search and filters in the address. **Kanban**: the tasks by state, of the phase in progress, of one phase or of the whole project, in lanes by phase or department. Read-only: the state changes in the plan file. A new read-only route, `/api/plan`, reads only the files the plan README links, and only when a Project view opens or the plan changes. F80.
- Panel: a backlog task of any phase opens in the inspector with its state, priority, department, the phase's criteria and open findings, the findings it cites by id and the calls made for it, from every session of the history, each with its report and the questions asked meanwhile (route `/api/task`). F80.
- `agent` tool: optional `task_id` (`F3-02`), the backlog task the agent works on; only its format is checked, it is saved with the call and in the session history. The server instructions ask to pass it during a phase. F80.
- Plan format: optional `Status` (`Stato`) and `Department` (`Reparto`) columns in the backlog, in any position. `check` validates their values (a state of the list, an acronym or an agent id of the catalogue) and reports a task whose state disagrees with «Done» when «Done» names tasks by id. A backlog without them reads as before. F80.

### Changed
- Panel: the sidebar groups open and close as an accordion, remembered in the browser; going to a view opens its group. F80.

## 1.17.1 — 2026-12-06

### Changed
- Lessons: the phase index (`learn/phases.md`) lists F79, the study of writes from the panel, with no new concept. The panel stays read-only: writes to `plan/` are postponed until there is a real use case, and messages from the panel to the model are ruled out. No change to the server or the panel. F79.

## 1.17.0 — 2026-12-05

### Changed
- Panel: the palette of its design mockups, in the dark and the light theme: a blue primary for buttons and selected controls, Material surfaces, success, warning and error colours; department colours kept, with AISA and AIWDA (and the success colour) a little darker in the light theme so every text stays at WCAG AA on every surface. Icons and fonts unchanged, nothing loaded from outside. F85.
- Panel: motion. Changing view fades the old view out and lets the new one rise in (View Transitions, sidebar and top bar still); cards, metrics, rows and graph nodes enter briefly when a view opens, never when the data refreshes; new rows of the flows enter; the active tab's background slides; linked cards rise on hover, buttons and toggles respond to press; numbers that change and new badges give one short pulse. Only transform and opacity, at most 8 px, nothing continuous; all off with the system's reduced motion or the panel's «Reduced motion». F85.

### Fixed
- Panel: with the light theme on a computer set to dark, fields and outline buttons were dark grey: the components' dark styles now follow the panel's theme, not the system's. F85.

## 1.16.0 — 2026-12-05

### Added
- Session history: calls to agents, reports, `ask_user` questions and answers stay on your computer after the client closes, in `~/.aigentrica/history/<project hash>/`, one JSON Lines file per session (folders 0700, files 0600, no path written, nothing in the project). On by default; 90 days and 50 sessions per project plus a size limit, pruned at startup. Only the panel reads it: no tool, nothing goes back to the model or leaves the computer. F82.
- Panel: **Earlier sessions** under Activity, each opening with its calls, reports, questions and answers, and a note that always says whether the history is on, where, for how long and how to turn it off; the history state in System. Two read-only routes, `/api/history` and `/api/history/session`, the second accepting only the ids of the listed sessions. F82.
- `history` command: the state of the history, `--clear` to list what would be deleted and `--clear --yes` to delete it, for the project or `--all`. F82.
- Configuration: `history` key («Session history» in the form) and `--no-history` option. F82.

## 1.15.0 — 2026-12-05

### Added
- Panel: a finding opens in the inspector with what its audit file says: description, evidence, rationale, recommendation, where, the GitHub issue as a link and the challenges. A new read-only route, `/api/finding`, reads it when the inspector opens and accepts only the audit files and ids the server lists itself: nothing from the request becomes a path. Phase findings open too. F78.
- Panel: in Findings a search on title, id and source and a filter by status, each filter option with its count, «N of M findings» and «Reset filters». F78.
- Panel: the Plan lists the open findings of the phase in progress, each opening in the inspector, and the agents of the session by department; phase and task inspectors lead to the phase's findings. F78.
- Panel: in Ratings a summary (saved measurements, the last one, agents rated in the session), the history by case and agent with the last measurement against the one before, and the inspector of a measurement (found, missed, false, declared configuration, reference). F78.

### Changed
- Panel: Usage shows total, input and output of the last 7 days against the 7 before and a chart of the 14 days; the tables have input and output apart. F78.
- Panel: Usage no longer shows dollar figures (equivalent cost, cache saving, model saving): Claude Code's files carry no reliable prices, and the page says so. The token totals you share do not change. F78.

## 1.14.0 — 2026-12-05

### Added
- Panel: in Agents the **Catalog** sub-view, the default, with all 56 agents as cards: code name, role, department, state from the session's calls or «never called», task and time of the last call; search, filters by department and state and sort (catalog, name, last call) in the address. With `--agents` it marks who is outside the team. A new read-only route, `/api/catalog`, gives only these fields, never the role text. F77.
- Panel: the inspector also opens an agent never called, with its recommended model and team; for the agent that waits it shows the open question, which can be answered there. F77.

### Changed
- Panel: the **Graph** replaces the lane map: one column per department, one node per agent with its state as shape and text, an arrow between two consecutive calls («×N» when repeated), the legend, «Hide the finished» and the «Handoffs» list. Nodes are reached with Tab. F77.
- Panel: «By department» merges into the Catalog with the «Used in session» filter; the old address leads there. F77.

## 1.13.0 — 2026-12-05

### Added
- Panel: the **Operations** view replaces Overview, with the state of the session in six numbers (working, waiting for you, no report, open questions, open P0 and P1 findings, tokens today), what needs you inline with its action, the agents of the session and the latest activity. F76.
- Panel: **Activity** view with every call, report and question of the session, the latest first, a filter in the address and «Pause» (WCAG 2.2.2). The `report` entries carry their time (`reportedAt`, additive). F76.
- Panel: **Search** (⌘K or Ctrl K) finds views, agents, phases and findings and offers the actions that work in the session. F76.
- Panel: an **inspector** for an agent, a call, a phase, a backlog task or a finding, kept in the address and closed with Esc or Back. F76.
- Panel: language (Italian or English) and theme (dark, light or match system) can be chosen from the top bar and from the new **System** view, with collapsed sidebar and reduced motion; they are preferences of the browser, never sent to the server. The light theme passes WCAG AA. F76.

### Changed
- Panel: the sidebar groups the views into Session, Project, Insights and System and collapses to icons; a top bar on every view with breadcrumb, connection state (icon and text), search, language, theme, «Share the totals» and attention. The addresses of 1.12 keep working. F76.
- Panel: type scale, radii and motion durations as design tokens; the pressed state of toggles uses the primary colour. F76.

## 1.12.0 — 2026-12-03

### Added
- The phase file can name its GitHub issue with an optional «**Issue**: #12» line or with the full address of the issue. The panel shows it as a link under the goal of the phase in progress: for «#12» it builds the address from the `origin` remote of the code repository (the one in `aigentrica.json`, if any), without network and without calling GitHub; without a GitHub `origin` it shows «#12» as text. `check` reports a value in another form. F74.

### Changed
- `init` template: CONVENTIONS §2.6 explains the «Issue» field and parallel work with `claude --worktree`, one session per worktree, with the limits (panel and index per folder); the `gitignore` ignores `.claude/worktrees/`; `plan/00-base.md` has the field in a comment. F74.
- Learn: the «Working in phases» lesson adds the phase's issue and parallel work.

## 1.11.0 — 2026-12-03

### Added
- `check --hook`: reads Claude Code's `Stop` input and, with contradictions in `plan/` or `audit/`, prints `{"decision":"block"}` with the contradictions and their `file:line` (at most ten), so the answer does not end. It blocks only once per answer (`stop_hook_active`); format errors and failures never block, and the exit code is always 0. The folder is the one given, else `CLAUDE_PROJECT_DIR`, else the input's `cwd`. F73.
- `init` writes the `Stop` hook in `.claude/settings.json`: `npx -y --prefer-offline @aigentrica/mcp@<version> check --hook`, with a 30-second timeout (about 0.6 s per answer from the npx cache). With `--existing` or `--for` and a settings file already there it is added to `hooks.Stop`, keeping the rest; `--no-stop-check` leaves it out. F73.

### Changed
- Learn: the «Model, harness and method» lesson adds the check at the end of the answer.

## 1.10.0 — 2026-12-03

Not published on npm: its changes reached npm with 1.11.0, on 2026-12-03.

### Added
- The phase template of `init` ends with a «Retrospective» section: what to change in the way of working, each point as «no change», a new row in «Decisions» or a task of a future phase. CONVENTIONS §13.7 of the template asks for it when a phase closes. F72.
- `check` reports a sixth contradiction: a `completed` phase whose «Retrospective» («Retrospettiva») is there but empty, or holds only the template comment. A phase without the section is not reported, so phases closed earlier give no errors. F72.
- The decisions table of the template has a «Status» column: «accepted», or «superseded by «Topic»» for a decision a later one replaces, which keeps its row. `check` reports a decision superseded by a topic that is not in the table. F72.

### Changed
- «Checks» of the template asks for each acceptance criterion with its evidence, not only the commands run. The template's AGENTS.md says that the project's rules go in the repository, not only in the assistant's memory. F72.
- Learn: the «Working in phases» lesson adds the look back at the end of a phase and decisions superseded by later ones.

## 1.9.0 — 2026-12-02

### Added
- `init` writes Claude Code `permissions.ask` rules in `.claude/settings.json` for `git push`, `git merge`, `gh pr merge`, `npm publish` and `vercel`: Claude Code asks for the user's yes before running them, whatever the model remembers. With `--existing` and a settings file already there, only the missing rules are added at the end of `permissions.ask`, keeping the rest, indentation and line endings; `--no-confirm` leaves them out. With `--for` they sit next to `additionalDirectories`. F69.
- `check` reports a fifth contradiction: a `completed` phase whose checks section («Checks», «Verifiche», or the older «Outcome», «Esito», «Verifica») is missing, empty or has no command between backticks with its outcome on the same line. F69.
- Learn: lesson 11, «Model, harness and method», and the glossary term «Harness».

## 1.8.0 — 2026-12-01

### Changed
- The local panel is rebuilt with React and the look of the site (Inter and JetBrains Mono come with the package, under the SIL Open Font License; no external resources). Six views in a sidebar, a menu on the phone: Overview (what needs you, active agent, phase, findings, tokens of today and of the last 7 days, the last steps between departments), Agents (timeline, by department, map, Claude Code subagents, with an explicit state per call and the detail of each agent in a side panel), Plan, Findings (filters in the address, source to copy or link to the plan), Ratings (agents to rate, codes of the ratings sent, `eval` measurements) and Usage (chart by day and tables). F66.
- Questions from `ask_user`, agents to rate and notices are in a «Needs you» panel that opens from every view; a question withdrawn by the session says so, with the note written so far to copy.
- Sending totals and measurements opens a window with the exact rows, the confirmation and the outcome, with «Retry».
- When the session ends a banner says from what time the data is, and the forms are disabled until the connection is back.
- The panel's API (`/api/*`) and the server's runtime dependencies do not change; the package grows by about 0.6 MB unpacked.

## 1.7.0 — 2026-12-01

### Added
- `init <folder> --for <code>` creates a support folder next to the code, a git repository of its own with a first commit: the files of `--existing`, `aigentrica.json` with the code path, a `CLAUDE.md` that also imports the code's `AGENTS.md` or `CLAUDE.md`, and `.claude/settings.json` with `permissions.additionalDirectories` on the code. Nothing is written in the code folder. F65.
- From a folder with `aigentrica.json` (only `{ "code": "<relative path>" }`, at most 4 KB) the server instructions say where the code is, and the panel shows branch and changed files of both repositories, labelled «plan» and «code». An unusable file is a notice in the panel; the server works as before.

## 1.6.0 — 2026-12-01

### Added
- An agent can challenge another agent's finding: the common rules of the five departments say how (verified contrary evidence, written in the challenged finding as `challenges` with `by`, `evidence` and `status: open`; the director of the department that issued it proposes `accepted` or `rejected` with `decided_by` and `reason`, and the user confirms). `check` reports a closed finding with an open challenge as a contradiction, with the evidence of both; a decided challenge without `decided_by`, or without evidence, is a format error. The panel shows it among the contradictions. F63.

## 1.5.0 — 2026-12-01

### Added
- `eval` measures a department's team: with the director as agent (`AISA-01` on `aisa-warehouse-manager`, `AIBPD-01` on `aibpd-turnio`) the director gets the department task of the case card, chooses and loads the specialists, and the report says which agent found each finding. Matching and the blind evaluator work on the union of the card's tables; the result adds the team and, per agent, the defects found and the false findings. The threshold is against the measured base of the department (F62-03). These results are not sent with `share_usage`. F62.
- `eval` has the `orchestration-newsletter` case: `start` gives the steps, `judge` with `session` reads a Claude Code session file (only a `.jsonl` inside `~/.claude/projects/`, only the tool calls) and counts criteria C1–C6, with C7 declared by `panel`. From the terminal: `eval judge orchestration-newsletter session.jsonl --panel`. The panel shows these rows as criteria. F62.

## 1.4.0 — 2026-12-01

### Added
- `share_usage` takes `what: "measurements"` to send the `eval` results of the last 12 months (at most 100) to https://aigentrica.it/api/eval, with the same two steps as the token totals: a preview with a code, then the send of exactly what was shown. Each row has case, agent, model, effort and client mapped on your computer to closed lists (anything else becomes «altro»), package version, day, the ids of the defects found and the counts; the key is the SHA-256 of the result file's name. No free text, tokens, time or paths. Results whose defects no longer match the current case are left out. `--no-ratings` turns this off too. F61.
- The panel has a «Send the measurements» button under «Usage», with the preview.
- The `@aigentrica/mcp/eval` export: the test cases, their expected defects, the references and the F24 threshold, without the SDK or zod.

### Fixed
- The lockfile takes `cross-spawn` 7.1.2 (GHSA-ghv9-86vm-4v8m); installs from npm already get it within the SDK's range.

## 1.3.0 — 2026-11-30

### Added
- `eval` tool and command (`aigentrica-mcp eval start|submit|judge`): measures an agent on five test cases in the package, one per department (`aibpd-turnio`, `aica-order-portal`, `aipca-language-school`, `aisa-warehouse-manager`, `aiwda-turnio-dashboard`), with the method of our measurements. `start` copies the case's project into a new temporary folder and returns the agent's text with the task; `submit` matches the report's findings to the expected defects by file and anchor, without a model, and returns the task of a blind evaluator; `judge` counts found, missed, false findings and valid extras, applies the threshold against the Opus reference and saves the result in `~/.aigentrica/eval/`. No models on the server side and no network. F60.
- The panel shows the measurements under «Usage», with the declared configuration, the counts, the threshold and the tokens.
- The package contains `examples/` (cases, projects and `cases/references.json` with the counts of our measurements): about 0.85 MB more unpacked.

### Changed
- The findings read by `check` accept two optional fields, `file` and `where` (`dove`).

## 1.2.0 — 2026-11-30

### Breaking
- For those who import the package (using the server with `npx` does not change): the `./CHANGELOG.en.md` export is gone and `./CHANGELOG.md` is now in English (Italian in `./CHANGELOG.it.md`); the `source` paths of the agents are under `agents/<department>/<lang>/`; `@aigentrica/mcp/catalog` no longer exports `SUBAGENTS_DIR`, and `subagentIds` takes the subagents folder. F59.

### Changed
- The repository and the package are in English, with one folder per language for the localized content: `agents/<department>/it/` and `agents/<department>/en/`, with the library in `library/` (formerly `biblioteca/`) and the sources in `sources.json` (formerly `fonti.json`, with the values `free`, `paid` and `cited`); the Italian starter in `starter/it/` next to `starter/en/`. Tools, prompts, ids, code names and the texts given to the model do not change. F59.
- `CHANGELOG.md` is now in English and `CHANGELOG.it.md` in Italian, like the READMEs; the package exports both (`CHANGELOG.en.md` is gone). The «Learn» phase index is `learn/phases.md` (formerly `learn/fasi.md`).
- Messages that are not localized (some errors of the server and of the commands) are in English.

### Fixed
- `init` creates `.env.example` again: the published packages did not contain the starter's `.env.example`.
- `init --subagents` in Italian copies subagents that point to the project's `plan/` and `docs/`, instead of the paths of AIgentrica's own repository.

## 1.1.0 — 2026-11-29

### Added
- Read-only CLI, without starting the server: `aigentrica-mcp list [DEPARTMENT]`, `agent ID [--task "…"]` and `library ID CARD…` print the same texts as the `list_agents`, `agent` and `library` tools, for use outside an MCP client (for example `… agent aisa-12 --task "…" | claude -p`). Exit codes: 0 success, 1 not found, 2 wrong usage. «From the terminal» in the README. F58.

### Changed
- Shorter server instructions: the format of `plan/` moves to the `check` description and to the directors' text (the -01 agents), where it is needed.

## 1.0.0 — 2026-11-28

### Breaking
- New name: Agentrica becomes **AIgentrica**, the package `@aigentrica/mcp` (formerly `@agentrica/mcp`, which no longer gets updates), the command `aigentrica-mcp`, the server `aigentrica` in Claude Code and in `.mcp.json`, the tools `mcp__aigentrica__…`, the configuration in `~/.aigentrica/config.json`, the site at https://aigentrica.it. Ids, code names, tools and prompts do not change. How to switch: «Coming from Agentrica» in the README. F54.

### Changed
- On first start the configuration saved in `~/.agentrica/config.json` is copied to `~/.aigentrica/config.json`, if there is none there yet; the old file stays.
- `add` and `install` remove the old `agentrica` Claude Code registration in the same scope and point out those in other scopes, with the command to remove them.
- Ratings, token totals and proposed projects go to https://aigentrica.it.

## 0.22.0 — 2026-11-28

### Added
- `@agentrica/mcp/learn` export: lessons and glossary of «Learn», the site's course on AI, in Italian and English (`loadLessons`, `loadGlossary`), from the `learn/` folder included in the package. F53.

### Fixed
- The catalog no longer takes a «## » heading written inside a code block for a section.

## 0.21.0 — 2026-11-28

### Added
- Panel, Agents page: two views chosen with two buttons, «By department» (one row per agent, with the number of calls, even when the department comes back) and «Map» (lanes per department in SVG, with the session's path); the chosen view stays in the address (`#agents/map`). F52.

### Changed
- The panel keeps the last 100 agent calls in memory instead of 20.

## 0.20.0 — 2026-11-27

### Changed
- Recommended model for 6 more agents, measured on the test cases (F51, `examples/risultati/2026-11-27-ondata-4.md`): Sonnet for AICA-06 Identity & Access Management, AICA-08 Incident Response, AIPCA-03 Privacy Legal, AISA-03 Functional Analyst, AISA-06 Full Stack; Haiku for AICA-12 Security Awareness. It shows in `list_agents`, in the agent text and in the subagents from `init --subagents`. AIPCA-09 and AISA-04 stay on the session's model: on Sonnet they had more false findings.
- README: table of recommended models with the 39 measured agents; the other 17 stay on the session's model, each with its reason (directors, judgment roles, auditors, threshold not passed).

## 0.19.0 — 2026-11-27

### Changed
- Recommended model for 6 more agents, measured on the test cases (F50, `examples/risultati/2026-11-27-ondata-3.md`): Sonnet for AIWDA-04 Information Architect, AIWDA-05 UI Designer, AIWDA-06 Design System, AIWDA-07 Dashboard & Data Visualization, AIWDA-08 Accessibility, AIWDA-10 UX Writer. It shows in `list_agents`, in the agent's text and in the subagents of `init --subagents`. AIWDA-02, 03 and 09 stay on the session's model: on Sonnet they had one more false finding.
- README: table of recommended models with the 33 measured agents; the other 23 stay on the session's model.

## 0.18.0 — 2026-11-27

### Changed
- Recommended model for 10 more agents, measured on the test cases (F49, `examples/risultati/2026-11-27-ondata-2.md`): Sonnet for AIBPD-02 Market Research, AIBPD-03 Product Innovation, AIBPD-04 Product Manager, AIBPD-06 Business & Financial, AIBPD-07 Growth & Monetization, AIBPD-08 Product Marketing, AIBPD-09 Sales & Revenue, AIBPD-10 Business Development, AIBPD-11 Customer Success, AIBPD-12 Portfolio & Roadmap. It shows in `list_agents`, in the agent's text and in the subagents of `init --subagents`.
- README: table of recommended models with the 27 measured agents; the other 29 stay on the session's model.

## 0.17.1 — 2026-11-26

### Changed
- Server instructions: a request for a new feature starts from the business director even on a new project, with no stack chosen yet or F0 to do. Before, the model often started from software for the technical base.

### Fixed
- `check` tells a missing file from one it cannot read. With the README's least privilege permissions (Node's permission model) it says access is denied and how to grant it, instead of answering «no format problems». A phase file that is a link outside the project is now reported as «cannot be read», not «not found». The command with a folder it cannot read no longer says «Folder not found».

## 0.17.0 — 2026-11-25

### Added
- Panel: alerts in a single area, the same on every page (new version, `plan/` changed without agents, plan to create, format errors and contradictions), each on one line with the count and what to do, and a collapsible «Where» with the `file:line` points to copy.
- Panel, Session: at the top «Needs your attention» with the choices to make and the agents to rate, only when there is something.
- Panel, header: server version, time of the last update, link to the site in the panel's language.
- Panel, Findings: priority filter next to the department one.

### Changed
- Panel, Plan: tasks done out of the total with a bar, priority with its rationale under the task, outcome with the ✓ sign, completed phases out of the total and a collapsible list of the phases. On a phone the page is about a third as long.
- Panel, Usage: summary at the top, breakdown in tabs (day, agent, model, session) with one table at a time, sharing at the bottom; the model saving appears only when there is one.
- Panel: targets of at least 44 px, live regions that speak only when something changes, tabs that wrap on a phone.

### Fixed
- A phase's status is read from its first word: «completed (0.10.0)» is completed, in the panel and in `check`. Before, the «Current phase» could be a phase already closed.
- With `--no-ratings` the «Ratings» tab no longer appears.

## 0.16.0 — 2026-11-25

### Added
- `npx @agentrica/mcp reminder [folder]` command: adds the reminder to `.claude/settings.json` of a project already under way (set up with `add`, or with a `settings.json` that `init --existing` leaves alone). It keeps the rest of the file, with its indentation and line endings, does not repeat the reminder if it is already there, and leaves untouched a file that is not in the shape Claude Code uses.

### Changed
- Panel: contradictions are in a box of their own, separate from format errors, each with its title.

### Fixed
- `check` gives the line of an unreadable JSON file when Node writes it in the error message.

## 0.15.1 — 2026-11-25

### Fixed
- The package READMEs show the commands of this version: 0.15.0 had those of 0.13.0. npm description without the number of agents.

## 0.15.0 — 2026-11-25

### Added
- Format check of `plan/` and `audit/`, without models: tables and sections, required fields, unique ids, phase files that exist, priorities, evidence of closed findings; with file and line. It also reports contradictions (same finding with different values in two files, closed finding without evidence, completed phase with P0 tasks without an outcome) with both locations, without choosing. Use it with the `check` tool, with the command `npx @agentrica/mcp check [folder]` (exits with 1 if it finds something, for CI) and in the panel.
- The `report` tool always saves the report and, if the handover lacks an outcome, findings or open questions, tells the model.

### Changed
- Panel: format errors come from the check, so a malformed file shows up even outside the open phase. Findings in the design department's format (`observations`) are read.
- Server instructions: after writing in `plan/` or `audit/`, check their format with `check`.

### Fixed
- A backslash-escaped `|` (`it\|en`) stays in the table cell instead of splitting it.

## 0.14.0 — 2026-11-25

### Added
- Common rules once per department: the server remembers, for the session, the departments whose common rules and library index it has already sent. The first agent of the department receives them in full, the next ones a reference that says how to get them back, with the cards of their role; role file and task stay in full. One more specialist of a department already loaded weighs 54 to 59% less (3.6 to 5.1 KB).
- `full_rules` parameter of the `agent` tool: rules and index in full even if already sent, after `/compact` or in a new context. The server's instructions and the reference mention it.

### Changed
- The subagents of `init --subagents` call `agent` with `full_rules` true as their first step, because they have their own context. In projects already created the reference says to call `agent` again with `full_rules` if the rules are missing.
- Handovers between agents: the server's instructions, the director's and the specialist's text and the `AGENTS.md` of new projects ask for a short handover (outcome, findings with their evidence, open questions) instead of the previous agent's whole answer.
- The agents' prompts keep the full text.

## 0.13.0 — 2026-11-24

### Added
- A reminder on every request: `init` (also `--existing`) writes `.claude/settings.json` with a Claude Code `UserPromptSubmit` hook that reminds the model to load the right agent, because the server instructions arrive only at startup. The command is the same on Mac, Windows and Linux and sends nothing out; `--no-reminder` leaves it out, and if the file already exists `init --existing` leaves it alone and says how to add it by hand.
- Panel: if a file in `plan/` changes after the server started and no agent has been loaded in the session, the Session page says so at the top; the notice goes away with the first agent.
- README: a «What stays on your computer» table, with what leaves for each tool, command and page, to whom and when.

### Changed
- Server instructions: one sentence on what leaves the computer (only `rate_agent`, `share_usage` and `submit_project` after the user's yes, and the version check).

## 0.12.0 — 2026-11-24

### Changed
- Recommended model for 12 more agents, measured on the test cases (F37, `examples/risultati/2026-11-23-ondata-1.md`): Haiku for AICA-09 Vulnerability Management; Sonnet for AICA-03 AppSec, AICA-05 Network, AICA-07 SOC, AIPCA-05 Privacy Security, AIPCA-06 Data Governance, AIPCA-07 Vendor, AIPCA-08 Data Subject Rights, AISA-05 Frontend, AISA-07 Database, AISA-10 DevOps, AISA-11 Performance. It shows in `list_agents`, in the agent's text and in the subagents of `init --subagents`.
- README: the recommended-models table lists the 17 measured agents; the other 39 (directors and judgment roles by choice, the rest not measured or below the threshold) stay on the session's model.

## 0.11.1 — 2026-11-23

### Changed
- Server instructions and README: the order across departments includes the Code Reviewer before the last confirmation, as in `AGENTS.md`.
- README: Agentrica presents itself as an MCP server with AI agents organised in departments, no longer as a fictional company.

## 0.11.0 — 2026-11-22

### Added
- `init --existing` for a project already under way: it writes only the missing files, skips and lists those already there, and does not commit; no F0 «technical base», CI, `.nvmrc` or `.env.example`, and the plan starts without phases. If a `CLAUDE.md` already exists it says to add `@AGENTS.md`.
- Server instructions: the `plan/` format, with the offer to create it by reading the code if it is missing, and sessions per phase: planning writes only `plan/`, gets confirmed and suggests `/clear`; one phase per session, with `/clear` at its close.

### Changed
- Panel: without `plan/README.md`, or with a plan without phases, a piece of information with the ways to create it (`init --existing` or the request to Claude) instead of an error.
- `AGENTS.md`, `CONVENTIONS.md` and `plan/README.md` of new projects: planning is a session of its own and each phase opens in a new session.
- Server instructions with a length test: within the 4096 characters beyond which Claude Code truncates them.

## 0.10.0 — 2026-11-22

### Breaking
- `init` no longer copies the subagents into `.claude/agents/`: agents are consulted from the server with `agent`, one at a time. With `--subagents` it copies them, and each subagent has `mcp__agentrica__agent` and `mcp__agentrica__library` among its `tools` and, as its first step, loads its agent from the server, so it appears in the panel.

### Added
- Hierarchy: `list_agents` marks the director of each department; the director's text says how to coordinate the specialists, a specialist's text whom it reports to and to load the director first.
- Panel: the agents in use in call order, with the director marked, and a separate «Claude Code subagents» section with type, description and state of the subagents started in the session, read from the files Claude Code saves for the project.
- `report` tool, with the panel: the report of what an agent did, which the agent's text asks for at the end of the task; the panel shows it under the agent, with the whole task.
- Panel: the agents on a page of their own, «Agents», as a tree by department (one column per department, the director at the top, the call order number on the card); the Session shows the last three.
- Panel: ratings on a page of their own, «Ratings», with the number of agents to rate in the menu; a notice when a new agent starts working or there is an agent to rate, also as a system notification if you turn it on.

### Changed
- Agents are used even without naming them: a main rule at the top of `AGENTS.md` of new projects and in the server instructions, all work on the project goes through the agents; F0 decisions are proposed by the software director, and questions to the user go through `ask_user`.
- Server instructions: director before the specialists, one agent at a time, order across departments, `agent` instead of local subagents unless the user asks.
- The recommended model no longer asks to hand the task to a subagent.
- `AGENTS.md` of new projects: «How to consult an agent» section; department READMEs without subagents by default.

### Fixed
- Panel: the department colour in the agents in use and in the rating forms; the task is no longer cut at 120 characters; the start time of subagents comes from their transcript, and a subagent whose files Claude Code writes in a different format still appears, with «format not recognised», instead of disappearing.

## 0.9.0 — 2026-11-22

### Breaking
- Tools, commands and arguments in English, without aliases: `elenca_agenti` → `list_agents` (`reparto` → `department`), `agente` → `agent` (`compito` → `task`), the `compito` argument of the agents' prompts → `task`, `/mcp__agentrica__valuta` → `/mcp__agentrica__rate` (`agente` → `agent`), `/mcp__agentrica__progetto` → `/mcp__agentrica__project` (`rimuovi` → `remove`), `/mcp__agentrica__configura` → `/mcp__agentrica__configure`. The agents' prompt names (`aisa-02-software`) do not change.

### Added
- Agents in two languages: role files, common rules, department READMEs and library cards also in English, in `agents/<agency>/en/`. The server stops with a clear error if a file has no twin or if the sections do not match.
- Server language: instructions, tool replies, agent text, forms, messages of `install`, `add` and `init` and the panel in Italian or in English. By default the system language (Italian if it is Italian, English otherwise); you choose it with `--lang it` or `--lang en`, also in `install` and `add`, or with the «Language» item of the configuration (`lang` in `~/.agentrica/config.json`).
- `init` creates the project in the chosen language: in English the starter and the subagents come from `starter/en/`; `agents/` is copied with both languages.
- The panel reads plans and audits in Italian and in English (`## Phases`, `**Goal**`, `## Done`, keys `findings`, `title`, `priority`, `status`).
- This file, `CHANGELOG.en.md`, the English version of `CHANGELOG.md`, with every version since 0.1.0.

### Changed
- The links to the legal notice in the rating, token totals and project forms point to the page in the server's language (`/it/note-legali` or `/en/legal`).
- A project proposed without a display name is sent with an empty author: the site shows «Agentrica user» or «Utente di Agentrica» in the language of the page.

## 0.8.1 — 2026-11-22

### Fixed
- Panel: an agent used at the start of a long session stays among those to rate; before, it left the list after 20 calls to other agents.
- `/mcp__agentrica__progetto` with a text that is not the code of a proposal: the message explains that to propose a project the command runs without arguments.

### Changed
- `add` and `install` warn if Agentrica is also registered in another Claude Code scope (user, project or local), with the command to remove the registration you do not need.
- Departments' common rules: an agent stops only the processes it started, by PID, never by name.
- AIWDA-08 · GACRUX cites the right WCAG criteria for the focus indicator (2.4.7) and for `autocomplete` (1.3.5).
- AIWDA library: EN 301 549 (the Official Journal cites V3.2.1, not yet V4.1.1) and Legislative Decree 82/2022 (micro-enterprises, transition periods, supervision and penalties).
- The subagents copied by `init` refer to their department's library cards.
- English README: section on the recommended models.

## 0.8.0 — 2026-11-21

### Added
- Configuration with a form: team, panel, ratings and version notice are chosen at the session's first call to Agentrica (if the client shows forms) or with the `/mcp__agentrica__configura` command. The choices are saved in `~/.agentrica/config.json`, only on your computer, and apply from the next session; the options of the server command take precedence.
- `/mcp__agentrica__progetto` command and `submit_project` tool: propose one of your projects for the site's projects page even without a GitHub account, with any https link, consent and licence. It leaves only after the form or the confirmed preview; you get a code to withdraw it (`/mcp__agentrica__progetto` with `rimuovi`). `--no-ratings` removes it.
- `/mcp__agentrica__valuta` command: opens the rating form for the last agent used or for the one given, even in a session with a single agent; without forms it falls back to `rate_agent`.

### Fixed
- Clients that declare forms but close them without showing them (the Claude Code extension for VS Code): a form closed in less than 300 ms counts as not shown. The configuration is not saved, and for the rest of the session rating goes back to the `rate_agent` flow proposed by the agent.

### Changed
- Local panel on by default, with `open_panel` and `ask_user`: «open the panel» works right after installation. `--no-panel` or the configuration turn it off; `--panel` is still accepted. With Node's permission model without network or child processes the panel does not start and the server carries on. `init` no longer writes `--panel` in `.mcp.json`.
- The server writes one file, the configuration, and only after the form; with Node's permission model it neither reads nor writes it.

## 0.7.1 — 2026-11-19

### Fixed
- `install` and `add` on Windows: npm and claude installed with npm (`.cmd` files) started in the wrong folder and looked for `node_modules\npm\bin\npm-cli.js` in the current project, and `install` stopped with «npm install -g non riuscito». Now the command name goes to cmd without quotes.

## 0.7.0 — 2026-11-19

### Added
- Recommended model per role, measured on the trial cases: Haiku for AISA-08, Sonnet for AICA-04, AIPCA-02, AISA-09 and AIBPD-05, the session's model for the others. `elenca_agenti`, the agent text and the `model:` field of the subagents copied by `init` say so; the choice stays yours.
- «Consumo» page in the panel: tokens spent per agent, model, session and day, read from the project's Claude Code files (numbers only), with the cache saving and the estimated saving of the model.
- Agents' library: cards of recent notions for each department, with source, version and check and expiry dates. The agent text has their index; the read-only `library` tool returns one card of the agent's department.
- `share_usage` tool and «Condividi i totali con Agentrica» button in the panel: after the preview of the exact rows, they send the site the token totals of the last 30 days per session, day, agent, model and effort, without texts or file names. It leaves only after your confirmation; `--no-ratings` removes it together with `rate_agent`.

### Changed
- Departments' common rules: on a smaller model, a P0 or P1 finding or a doubt goes to the director or a reviewer on the larger model for a second look; dated notions are cited from the library, with source and date.
- README: the «Messi alla prova» section becomes «Mostra il tuo progetto», with the issue and the `agentrica` topic to appear on the site.

## 0.6.0 — 2026-11-18

### Added
- `npx -y @agentrica/mcp@0.6.0 install`: installs the package on the computer with `npm install -g` and registers it in Claude Code for all your projects. The same command on Mac, Windows and Linux; to update, run it again with the new version.
- `npx -y @agentrica/mcp@0.6.0 add`: registers in Claude Code the server started with npx, without installing anything; `--project` writes `.mcp.json` for the team, `--local` applies only to the current project.
- The server asks for the rating with a client form (MCP elicitation): when you load another agent, for the previous one, and after 30 minutes of use. Once per agent; if you decline it does not ask again. Clients without forms keep the previous flow.
- New version notice: at startup the server asks the npm registry for the latest version (no data sent) and, if there is a newer one, says so with the command to update, in a tool reply and in the panel's banner. `--no-update-check` turns the check off.
- This file, `CHANGELOG.md`, in place of the README's «Versioni» section.

### Changed
- The panel writes the department name next to its code: «reparto AISA · Software».
- Without forms, the invitation to rate the agent is at the end of its text, after the task.

### Fixed
- On Windows `init` writes `cmd /c npx` in `.mcp.json`: with `npx` alone Claude Code did not start the server.

### Breaking
- Prompts have the department in their name: `aisa-02` becomes `aisa-02-software` (also `-business`, `-cybersecurity`, `-privacy`, `-design`), so the command menu shows the department. The agent id (`AISA-02`), the code name, the argument of the `agente` tool and `--agents` stay the same.

## 0.5.0 — 2026-11-17

### Added
- Agents' rating: `rate_agent` tool in two steps, with preview and code; «Valuta gli agenti» section in the panel; proposal at the end of the work and reminder after 30 minutes. It is the server's only connection, and it leaves only after your confirmation; `--no-ratings` removes it.
- The agent says who it is (code name, role, department) at the start, when it switches to another agent and in the summary.

## 0.4.0 — 2026-11-16

### Added
- `init` command: creates a project with rules, phased plan, agencies, subagents, CI and `.mcp.json`. It replaces agentic-starter. The server is unchanged.

## 0.3.3 — 2026-11-16

### Added
- `@agentrica/mcp/catalog` export to read departments and agents from code. Agents and server behaviour unchanged.

## 0.3.2 — 2026-11-16

### Changed
- Panel in three pages (Sessione, Piano, Rilievi), with a menu and counters of pending choices and findings. Agents and server behaviour unchanged.

## 0.3.1 — 2026-11-15

### Changed
- Common rules with a shared severity scale (P0–P3) and a scale for the software department.

### Fixed
- The panel hides closed findings and counts new files separately.
- The id of the `agente` tool accepts only the department codes.

## 0.3.0 — 2026-11-15

### Added
- Local panel with `--panel`: phases, backlog, findings, agents in use and choices to make from the page (`open_panel` and `ask_user` tools). Without `--panel` nothing changes.

## 0.2.1 — 2026-11-15

### Added
- Name `io.github.flgisimone/agentrica` for the official MCP registry. Agents and behaviour unchanged.

## 0.2.0 — 2026-11-15

### Added
- `--agents` argument to load only a team of agents or departments.

### Changed
- With an empty project, or without what the role has to examine, the agent says so and proposes the first steps to confirm, without making up findings.

## 0.1.0 — 2026-11-15

### Added
- First published version: 56 agents in five departments, one prompt per agent and the `elenca_agenti` and `agente` tools.
