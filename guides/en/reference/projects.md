# Projects

This page helps you create a project with AIgentrica's method, or add it to one that already exists, and explains the rules it writes in your files.

[Italiano](../../it/reference/projects.md)

## New project

`init` creates a project with AIgentrica's way of working, ready for Claude Code:

```sh
aigentrica-mcp init my-project --name "My project" --lang en
```

Without a folder it uses the current one; without `--name` the name is the folder's. It writes in the project's language: `init` asks for it (Italian or English) in a terminal; without one, as when Claude Code runs it, `--lang en` or `--lang it` is required, if the language is not in the [common values](#common-values-and-rules), and the system's language is never used implicitly. The language goes in the registry of projects, where `init` adds the folder (so the server, the agents and the panel stay in it), and in a line of `AGENTS.md` that asks the model to answer in it. It writes:

- `AGENTS.md` and `CLAUDE.md` (rules for agents: tokensave, the Ponytail ladder, efficiency, checks, agencies) and `CONVENTIONS.md` (code, tests, phases, closing and release), with the stack-specific parts marked «to fill in»;
- `plan/` with `README.md` (decisions, glossary, phases) and `00-base.md`, the F0 phase to start from; `audit/` and `docs/`;
- `agents/`: the roles of this version, in both languages (English in each agency's `en/` folder), which the model loads from the server with `agent`;
- only with `--subagents` (or if it is on in the [common values](#common-values-and-rules)), `.claude/agents/`: one Claude Code subagent per role in the chosen language, with the project name, which as its first step loads its agent from the server (so it appears in the panel). They are not copied without the flag: the agents are consulted from the server one at a time, and subagents start only if you ask for them, for a parallel audit or with [«Agents as subagents»](models-and-measurements.md#recommended-models) on; with that choice on in the common settings, a new project gets them without the flag;
- `.github/workflows/ci.yml` (`npm run verify` and `verify:e2e`, skipped until F0 creates them), `.gitignore`, `.nvmrc`, `.env.example`;
- `.claude/settings.json` with the [reminder](#reminder) on every request, unless `--no-reminder`, the [confirmation rules](#confirmations) for pushes, merges, releases and deploys, unless `--no-confirm`, and the [check at the end of the answer](#check-at-the-end-of-the-answer), unless `--no-stop-check`.

If even one file already exists, `init` writes nothing and lists them. Outside a git repository it makes the first commit on `main` and leaves `develop` checked out; inside one it does not commit. It writes no MCP configuration and no AIgentrica version in the project: AIgentrica is registered once for your user with [`install`](installation.md#installation), and `init` tells you to run it if it is missing. Then open Claude Code in the folder and ask it to open phase F0. What else can write in a project, and when, is in [Data and network](privacy-and-network.md#what-it-does-and-does-not-do).

## From the panel

**Add project**, in the Workspace, does the same without commands to remember. It opens one step at a time, says what happens and when the step is done; if you leave, you pick up from there.

| Where you start | What the panel does |
|---|---|
| A folder on the computer | checks it and adds it to the registry. No file changes |
| A repository on GitHub | asks GitHub whether it is empty and gives you the `git clone` to paste in the terminal; when the folder appears, it adds it |
| A new project, only on the computer | runs `init` in the folder you choose, after you confirm |
| A new project, also on GitHub | runs `init`, then sends the first commit to an empty repository, `main` first and then `develop` |

**Before sending** you see the folder, the repository, whether it is public or private, the author of the commit, your working rules and the list of files. One confirmation is enough, and it lasts ten minutes. If GitHub does not say whether the repository is private, treat it as public.

- **Only an empty repository.** If there is already something in it, the panel stops and touches nothing. It never uses `--force`.
- **With your git.** The push uses the GitHub access already on this computer. The panel does not ask for a password.
- **If it stops halfway**, it says what is done, what is missing and the command to fix it; **Resume sending** goes on from there. The commands to copy are always available.
- **GitHub's automatic checks** start with the push. In private repositories they use your Actions minutes.
- **The code in the browser.** Where the panel has a terminal, checking a repository and creating a project ask first for the same 6-digit code: [Dev Room](../dev-room.md#the-first-terminal).

The last step is optional: it links [tasks and findings on GitHub](github.md). What leaves the computer in each step is in [Data and network](privacy-and-network.md#what-it-does-and-does-not-do).

## Common values and rules

The choices that hold for every new project are written once, in the panel: Workspace › Common settings. They are in `~/.aigentrica/new-projects.json`, on your computer; only that page writes them, never an MCP tool. `init` uses them in this order: the option written in the command, then the common value, then the default, and says which ones it used.

- **Values**: project language, subagents, reminder and check at the end of the answer. To choose the opposite just once there are `--subagents` and `--no-subagents`, `--reminder` and `--no-reminder`, `--stop-check` and `--no-stop-check`. The confirmations are not saved: they are left out only with `--no-confirm`, one project at a time.
- **Rules**: a text of yours (preferred stack, conventions, things not to do), copied at the end of the `AGENTS.md` of every new project. Changing it does not touch existing projects. It ends up in git: do not write passwords, tokens or personal data in it.
- `--no-common` creates the project without common values or rules. If the file is not valid `init` stops before writing and says so.

## Reminder

The server instructions reach the model once, when the session starts. So that it remembers to load an agent for each new request, `init` (also with `--existing`) writes `.claude/settings.json` with a Claude Code `UserPromptSubmit` hook: on every request it prints one line, which Claude Code adds to the context (about forty tokens). The command uses `node`, which is already there because it starts the server, and is the same on Mac, Windows and Linux. It sends nothing off your computer.

- `--no-reminder` leaves the hook out (with `--no-confirm` too, the file is not written); to remove it later, delete the hook from `.claude/settings.json`.
- If `.claude/settings.json` already exists, `init --existing` does not add the hook (it adds only the [confirmation rules](#confirmations)) and says so. With [`add`](installation.md#installation) or `install`, without `init`, there is no reminder. In both cases `reminder` adds it, from the project folder:

```sh
aigentrica-mcp reminder [project folder]
```

  It creates `.claude/settings.json` if missing; if it exists, it adds the hook to `hooks.UserPromptSubmit` and leaves everything else as it is, indentation and line endings included. If the reminder is already there (in Italian or English) it does not repeat it; if the file is not JSON in the shape Claude Code uses, it leaves it untouched and says so. The language is the server's (`--lang`). By hand, the `hooks` part is this (the Italian line is in the Italian version of this page):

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

With the [panel](../local-panel.md) open, if a file in `plan/` changes after the server started and no agent has been loaded in the session, the panel says so among the notices; the notice goes away when the first agent is loaded.

## Confirmations

The rules say that pushes, merges, releases and deploys wait for the user's yes. `init` also writes it where the model cannot forget it: Claude Code `permissions.ask` rules in `.claude/settings.json`, so Claude Code asks you before running these commands, even when a broader `allow` rule covers them:

```json
{
  "permissions": {
    "ask": ["Bash(git push:*)", "Bash(git merge:*)", "Bash(gh pr merge:*)", "Bash(npm publish:*)", "Bash(vercel:*)"]
  }
}
```

- `--no-confirm` leaves them out; to remove them later, delete them from `permissions.ask`.
- With `--existing` and a `.claude/settings.json` already there, `init` adds only the missing rules at the end of `permissions.ask` and leaves everything else as it is, indentation and line endings included; if the file is not JSON in the shape Claude Code uses, it leaves it untouched and says so.
- Also `permissions.deny` rules, merged the same way: Claude Code does not read or change `~/.aigentrica/` (the panel's address, token, answers and registry) and does not run the keychain tools (`security find-generic-password`, `dump-keychain`, `add-`/`delete-generic-password`, `security -i`; `secret-tool lookup`, `store`, `clear` on Linux), so the session cannot reach the [write token](github.md#approved-writes-on-github). They match the text of a command, not a script that opens the files itself: the boundary is the keychain's dialog on macOS.
- They are Claude Code rules: other clients do not read them, and a mode that skips permission prompts may skip these too.

## Check at the end of the answer

The rules ask to run [`check`](plan-format.md#format-check) after writing in `plan/` or `audit/`; the model may forget. `init` also writes a Claude Code `Stop` hook in `.claude/settings.json`, which runs `check --hook` each time an answer is about to end:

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
- It calls no models and sends nothing: it runs `aigentrica-mcp`, installed by [`install`](installation.md#installation), which runs the version in use, with no version in the project's settings. A failure (folder or input not readable) never blocks the answer.
- `--no-stop-check` leaves it out; to remove it later, delete it from `hooks.Stop`. With `--existing` or `--for` and a `.claude/settings.json` already there, `init` adds it to `hooks.Stop`, keeping your hooks and the rest of the file; it does not repeat it if it is already there, at any version.
- Claude Code marks the blocked answer with a «stop hook problem» notice: it is the block working, not a failure.
- It is a Claude Code hook: other clients do not run it.

## Existing project

In a project that already exists (for example one installed with [`add`](installation.md#installation)) `init --existing` adds AIgentrica's rules without touching your files:

```sh
aigentrica-mcp init --existing
```

It writes only the missing files and skips those already there, listing them in the output: your own `AGENTS.md` or `CLAUDE.md` stays as it is (if you already have `CLAUDE.md`, add a line `@AGENTS.md`). It does not commit and does not copy the technical base of a new project: no F0 «technical base», CI, `.nvmrc` or `.env.example`. The `plan/README.md` starts without phases: ask Claude «Create the project phases from the existing code». Even without `init --existing` the server instructions describe the `plan/` format and, if the plan is missing, Claude offers to create it.

**Sessions per phase.** Planning is a session of its own: Claude writes only `plan/` (phases with backlog and criteria), has you confirm it and suggests `/clear` without starting development. Then one phase per session, each in a new session, and `/clear` again at its close. The rule is in the server instructions and in the `AGENTS.md` and `CONVENTIONS.md` written by `init`.

## Support folder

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

---

The other reference pages are listed in the [README](../../../README.md#documentation).
