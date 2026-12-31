# Installation

This page helps you install, update and remove AIgentrica, with or without a terminal.

[Italiano](../../it/reference/installation.md)

**Without a terminal**, on Mac and Windows, you download a file from [aigentrica.it](https://aigentrica.it/en/download) and press “Install” in a page of the browser ([installer](#installer)). The commands below are for whoever prefers the terminal, and for Linux.

You need Node 22 or later, with npm. The [automatic update](#automatic-update) needs Node 24.15 or later (npm 11.12, which can verify the provenance of a version): with Node 22 you update by hand. The commands are the same on Mac, Windows (PowerShell or cmd) and Linux.

## Once per computer

This is the recommended way for Claude Code:

```sh
npx -y @aigentrica/mcp@2.31.0 install
```

Restart Claude Code once and check with `claude mcp list`. From then on every project you open has AIgentrica, which [updates by itself](#automatic-update).

`install` does four things:

1. installs the package with `npm install -g`, which adds the `aigentrica-mcp` command to your terminal;
2. places a small starter program, the launcher, in `~/.aigentrica/launcher/`;
3. downloads a first verified version to `~/.aigentrica/versions/`;
4. registers the launcher in Claude Code for your user (`user` scope). It writes nothing in your projects.

At the end it asks whether to use the [panel](../local-panel.md): with a yes it makes the icon and opens the page. Without an interactive terminal the panel stays on and the commands are printed.

If Node 22, npm or the `claude` command are missing, it says so and prints the commands to run by hand. After the installation the commands in these pages are written `aigentrica-mcp <command>` and run the version in use.

**Running it again** does no harm: a registration that is already right stays as it is, and one to replace keeps its options and variables. Over an older version it installs its own at once, with the same checks as the automatic update; if it cannot, the older one stays in use and it says why.

**Options.** Those of the server (`--lang`, `--agents`, `--no-panel`, `--no-history`, `--no-update-check`, `--no-auto-update`) go at the end of `install`. `--drop <name>`, for example `--drop no-panel`, takes one out and keeps the others. `--tokensave` and `--no-tokensave` concern only the installation of [tokensave](#tokensave).

## Install for Codex CLI

With Codex CLI on your PATH, run `aigentrica-mcp install --client codex` from a build that includes this option. From a source checkout with dependencies installed and Node 26, run:

```sh
node packages/mcp/src/server.ts install --client codex
```

This installs the matching published server in `~/.local/share/aigentrica-codex/<version>` and registers it in the current Codex profile. It leaves Claude Code alone. You can append `--lang it` or `--agents aisa`. By default the panel, history and updates are off. Choose these options when registering the server:

- `--panel` opens the local panel on first use. Try `ask_user` for a decision, `ask_user_design` for a screen review and `open_panel` to reopen the page. A timeout leaves the decision open. If Codex stops waiting too soon, set `tool_timeout_sec = 1800` under `[mcp_servers.aigentrica]` in the Codex profile's `config.toml` and restart Codex.
- Add `--use-history` to `--panel` to allow local recording of tasks, reports and answers under the existing AIgentrica history settings. Without it, questions still work and reports are not saved.
- `--use-launcher` uses an existing AIgentrica launcher instead of installing an isolated copy. The server version and update policy are shared with other clients using that launcher. Check that the active version supports Codex. The command stops if the launcher is unavailable. Use `--no-auto-update` for notices only or `--no-update-check` to disable both checks and updates for this registration. Neither option freezes the version used by other clients.

Open a new Codex session and check `/mcp`. Running the same command again keeps the registration. If the entry differs, inspect it with `codex mcp get aigentrica`. Save any custom settings before removing it with `codex mcp remove aigentrica`. Removal leaves the files on disk. To change versions or options, register again after removal.

## For a team

Each person runs `install` once on their computer. The project's repository holds only what belongs to the project: `AGENTS.md`, `plan/` and, if you want them, `audit/` and `.claude/settings.json` with the [reminder](projects.md#reminder) and [check at the end of the answer](projects.md#check-at-the-end-of-the-answer), which call `aigentrica-mcp` with no version.

## Without installing anything

For Claude Code, without the automatic update:

```sh
npx -y @aigentrica/mcp@2.31.0 add
```

It registers the server started with npx (on Windows `cmd /c npx`), which downloads the package to its cache on first start, with `user` scope. The version stays the one you set: the server only tells you when a new one is out.

## By hand in Claude Code

Without `install` or `add` and without the automatic update:

```sh
claude mcp add --scope user aigentrica -- npx -y @aigentrica/mcp@2.31.0
```

On Windows: `claude mcp add --scope user aigentrica -- cmd /c npx -y @aigentrica/mcp@2.31.0`.

## Codex CLI

To try the agent catalog on Linux or macOS, you need Codex CLI and Node 22 or later. Run `codex mcp get aigentrica` first. If it already lists a server, keep its settings and skip registration. Otherwise, these commands install a separate copy and register it for all projects in your Codex profile.

```sh
npm install --prefix "$HOME/.local/share/aigentrica-codex" @aigentrica/mcp@2.31.0
codex mcp add aigentrica -- "$HOME/.local/share/aigentrica-codex/node_modules/.bin/aigentrica-mcp" --no-panel --no-history --no-update-check --no-auto-update
codex mcp get aigentrica
```

Check that the transport is `stdio`. Open a new Codex session and try these requests in order, approving the two tool calls if prompted.

1. “Use AIgentrica’s `list_agents` to find the software director.” Look for `AISA-01`.
2. “Call AIgentrica’s `agent` with id `aisa-01` and summarize the role.” Look for SIRIUS.

This setup leaves the panel, session history, update checks and automatic updates off. It skips the Claude Code hooks. To disconnect the server you added, run `codex mcp remove aigentrica`. The package stays on disk.

## Other MCP clients

Add the server to the client configuration, usually a JSON file like this:

```json
{
  "mcpServers": {
    "aigentrica": {
      "command": "npx",
      "args": ["-y", "@aigentrica/mcp@2.31.0"]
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
      "args": ["/c", "npx", "-y", "@aigentrica/mcp@2.31.0"]
    }
  }
}
```

## Least privilege

This is for people who want to restrict the server as much as possible. It does not use the launcher, so you update by hand. Install the package in its own folder and start it with Node's permission model: the server can only read that folder, and Node blocks file writes, network connections and child processes. The server needs none of them, so it works the same; the permissions limit the damage of any future defect.

With these permissions the version check does not run: add `--no-update-check` at the end of the command. The [panel](../local-panel.md) does not start with these permissions. The `check` tool cannot read `plan/` and `audit/` and says so, instead of answering «no format problems»: to use it add another `--allow-fs-read` with the project folder.

```sh
npm install -g --ignore-scripts @aigentrica/mcp@2.31.0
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

## Package provenance

The package is published by the repository CI with provenance: npm shows which commit it was built from, and `npm audit signatures` in your project verifies its signature.

## From a clone

To work on AIgentrica: `npm ci` at the repository root, then instead of the npx command `node --permission --allow-fs-read=/path/to/aigentrica /path/to/aigentrica/packages/mcp/src/server.ts` (Node 26, as in `.nvmrc`).

## Installer

It is for people who do not use the terminal. You need [Claude Code](https://claude.com/product/claude-code), in the app, in VS Code or in the terminal; it works on macOS 13.5 or later and on 64-bit Windows 10 1809 or later. The two files, how to open them and their SHA-256 fingerprint are on [aigentrica.it/en/download](https://aigentrica.it/en/download); they are on the [version's page](https://github.com/flgisimone/aigentrica/releases) on GitHub, which cannot be changed after publication. They are not signed with a paid certificate, so the system warns before opening them.

- **What it does.** It says what it downloads and waits for your yes. If a suitable Node is missing (22 or later, with npm 11.12 or later) it puts a copy in `~/.aigentrica/node`, used only by AIgentrica: your own Node, if there is one, stays as it is. Then it opens a page on `127.0.0.1` where you press “Install”. It does not ask for the administrator password and can be opened again: it goes on from where it stopped.
- **What it writes.** The launcher and a verified version in `~/.aigentrica/`, like `install`; the registration in Claude Code; the `aigentrica-mcp` command in `~/.local/bin`, if you do not have one already; the panel's icon, unless you untick “Use the panel”. If `~/.local/bin` is not in the PATH and you leave the box ticked, on the Mac it adds a line at the end of `~/.zprofile`, on Windows it adds the folder to your user's PATH.
- **The copy of Node** does not update by itself. When it has known security problems, `doctor` and System in the panel say so: download the installer again and open it, it replaces only that copy. For a Node you installed they say which version is needed.
- **If Windows blocks it without a “Run”**, it is Smart App Control, which makes no exceptions for a single file. Leave it on: install Node LTS from [nodejs.org](https://nodejs.org), which is signed, then run the `npx` command above.
- **To remove it**, see [Uninstalling](#uninstalling).

## tokensave

[tokensave](https://github.com/tokensave-dev/tokensave-cli) is a free program (MIT licence) by other authors, optional: AIgentrica works without it. It indexes the code on your computer, so Claude reads only the parts it needs and uses fewer tokens. `install`, after registering AIgentrica, offers it: it shows the exact commands and what changes, and starts only if you answer yes. Enter means no.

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

## Automatic update

Installed with [`install`](#installation), AIgentrica updates by itself. It is on by default; you turn it off in the panel (System › Automatic update), with `"autoUpdate": false` in the [configuration](configuration.md#configuration) or with `--no-auto-update` in the server command.

- **When.** The launcher checks the npm registry when a session starts and then every 6 hours, one check for the whole computer. It takes a new version only at least 24 hours after its publication (`updateWaitHours`, from 24 to 720), so that a bad release can be withdrawn first; it never goes back to an older version.
- **What it checks.** It downloads with npm into a folder of its own, outside your projects, and runs the version only if the registry's signatures are valid and its provenance says it was built by AIgentrica's release workflow from this repository's tag; all its dependencies are inside the verified package. It never downloads as root. A version that fails a check is never run, and the panel and `doctor` say why.
- **When it switches.** It prepares the new version next to the one in use and switches only when no call is running, so a call in progress always ends on the version it started with. If the new version does not start, or stops in its first minute, the previous one stays in use and the panel says so; a version that is only slow to start is tried again, up to three times. It keeps the version in use and the previous one in `~/.aigentrica/versions/`.
- **What you see.** New tools appear without restarting Claude Code or reconnecting AIgentrica. Prompts and the server's instructions change at the next session: Claude Code reads them only when it connects. The panel restarts on the new version with «Restart with vX.Y.Z», keeping its address.
- **Update now.** The button in System › Automatic update checks at once and skips the wait after publication, never the checks. It shows each step, then restarts the panel; with open terminals or changes not saved you decide when. If the panel's terminal is available, it first asks for the 6-digit code that pairs the browser. In a terminal, `aigentrica-mcp update` does the same without restarting the panel. Both work with the automatic update off too.
- **Where to look.** System › Automatic update in the panel, and `aigentrica-mcp doctor`, show the version in use with its commit, the last check, the last update and the last error; the launcher's events are in `~/.aigentrica/launcher.log`.
- **With Node 22.** Its npm cannot verify the provenance, so AIgentrica does not update by itself: `install` says so and registers the server of npm's global folder. To update, run `npx -y @aigentrica/mcp@latest install` and restart the client. With Node 24.15 or later the same command turns the automatic update on.

With the automatic update off, or with `add`, a clone or the [least privilege](#least-privilege) registration, the server only tells you when a new version is out, once per session, in a tool response and in the panel, with the right command for how you installed it.

## Projects of earlier versions

Until 2.12 `init`, `add --project` and `add --local` wrote AIgentrica into each project: `.mcp.json` with a pinned version, a local-scope entry in `~/.claude.json`, a Stop hook with `npx` and a version. Claude Code uses the registration closest to the project, so those projects keep their old version. `aigentrica-mcp doctor` finds them; `migrate` removes them after showing every file it changes and asking you:

```sh
aigentrica-mcp migrate [project folder]
aigentrica-mcp migrate --all
```

Files tracked by git (for example a shared `.mcp.json`) change only with a second confirmation, or with `--tracked`; the project's `--lang` moves to the registry of projects (`aigentrica-mcp projects lang <name> <it|en|common>`, or System in the panel). `--all` covers the registered projects and the folders with a local-scope entry. The panel shows the same list in System › Migration. Then restart Claude Code in those projects.

## Coming from Agentrica

Until 0.22.0 AIgentrica was called Agentrica and the package was `@agentrica/mcp`, which no longer gets updates. To switch:

1. Run `npx -y @aigentrica/mcp@<version> install`: it registers `aigentrica`. Then remove the old registration, in each scope where it is: `claude mcp remove agentrica --scope user`.
2. In projects created with `init`, remove the `agentrica` entry from `.mcp.json`; in copied subagents, `mcp__agentrica__` becomes `mcp__aigentrica__`.
3. If you had used `install`, also remove the old package: `npm uninstall -g @agentrica/mcp`.

To keep your configuration, copy `~/.agentrica/config.json` to `~/.aigentrica/config.json` before the first start. Up to 2.28.0 the server copied it and `install` removed the old registration. Ids, code names, tools and prompts do not change.

## Uninstalling

```sh
aigentrica-mcp panel --no-icon
claude mcp remove aigentrica --scope user
npm uninstall -g @aigentrica/mcp
```

[tokensave](#tokensave), if you installed it, is removed separately. The first command removes the panel icon, if you made one, and on the Mac also the permission for protected folders. Then delete the `~/.aigentrica` folder, which holds the launcher, the installed versions, the [configuration](configuration.md#configuration), the registry of projects and the [session history](privacy-and-network.md#session-history). For projects of earlier versions, run `aigentrica-mcp migrate` first, or remove their entries with `claude mcp remove aigentrica --scope local` (or `project`) in their folders.

If you used the [installer](#installer), the third command is not needed. Its copy of Node is inside `~/.aigentrica` and goes with the folder; what is left to remove, before or after:

- the command: `~/.local/bin/aigentrica-mcp` (on Windows `aigentrica-mcp.cmd` and `aigentrica-mcp` in `%USERPROFILE%\.local\bin`). The other files of the folder, for example `claude`, are not AIgentrica's;
- on the Mac, the line in `~/.zprofile`: open it with `open -e ~/.zprofile` and delete `export PATH="$PATH:$HOME/.local/bin" # AIgentrica`. Leave it if you use `claude` from that folder;
- on Windows, `%USERPROFILE%\.local\bin` in your user's PATH (Settings › search “environment variables”), with the same caution.

## Versions

What changed in each version, with its date, is in [CHANGELOG.md](https://github.com/flgisimone/aigentrica/blob/main/packages/mcp/CHANGELOG.md).

---

The other reference pages are listed in the [README](../../../README.md#documentation).
