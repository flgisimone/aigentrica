# Configuration

This page helps you choose language, squad, panel and the other settings, for all projects or for one.

[Italiano](../../it/reference/configuration.md)

Language, squad, panel, the new-version notice, the [terminal](../dev-room.md), the [automatic update](installation.md#automatic-update) and its wait, and the [session history](privacy-and-network.md#session-history) can be chosen with a form, without running `add` or `install` again.

- **When.** If the client shows forms (MCP elicitation, like Claude Code), the form appears at the first call to AIgentrica in a session, until a configuration is saved. After that, reopen it with `/mcp__aigentrica__configure`. If you close the first form without choosing, the defaults are saved and it does not come back.
- **Where.** Your choices are saved on your computer in `~/.aigentrica/config.json` (on Windows `C:\Users\<name>\.aigentrica\config.json`), readable only by your user, and apply from the next session in every project without [settings of its own](#settings-of-one-project). It holds only these choices, for example `{"version": 1, "lang": "en", "agents": "aisa,aiwda-08", "panel": false, "updateCheck": true, "autoUpdate": true, "updateWaitHours": 24, "history": true}`; no paths, projects or dates. Nothing reaches AIgentrica.
- **Precedence.** Options written in the server command (`--lang`, `--agents`, `--panel`, `--no-panel`, `--no-update-check`, `--no-auto-update`, `--no-history`) win over the file, one by one, and are not shown in the form; a project's own settings win over both. `aigentrica-mcp install --drop <name>` removes one, for example `--drop no-panel`. `--no-ratings`, from an old version, is still accepted but changes nothing.
- **Without forms** (including the Claude Code VS Code extension, which declares forms but closes them without showing them: the server notices and saves nothing) `/mcp__aigentrica__configure` shows the configuration to the model, which can write the file for you with your permission; or write it by hand, or use the options.
- An invalid file (wrong format, keys or squad) is ignored, with a line in the client's logs, and the form rewrites it. To go back to the defaults, delete the file.
- With Node's [least privilege](installation.md#least-privilege) permissions the server neither reads nor writes the file: use the command options.

## Settings of one project

A project can have a language, a squad and a panel of its own, on or off, over the common ones, and its own Stitch key; also «Agents as subagents». A project without its own follows the common values, also when you change them later.

```sh
aigentrica-mcp projects lang <name or id> <it|en|common>
aigentrica-mcp projects agents <name or id> <squad|all|common>
aigentrica-mcp projects panel <name or id> <on|off|common>
aigentrica-mcp projects subagents <name or id> <on|off|common>
```

Or in the panel: System › This project's settings. They apply from the next Claude Code session in that folder. The project must be in the [registry](../local-panel.md#several-projects) (`projects add`).

- **Which value applies.** The project's own, then the options written in the server command, then the common settings, then the default. A folder inside a registered project follows that project. `status`, `doctor` and the panel say where each value comes from.
- **What stays common.** Automatic update, its wait, version notice, terminal and session history are the same in every project.
- **Conversation in the Dev Room.** Whether the panel shows the [conversation with Claude](../dev-room.md#following-the-conversation) is chosen project by project, in the Dev Room or in System. It has no common value: until you answer, it is off. It applies at once.
- **Where.** The squad, the panel, «Agents as subagents» and the conversation in `~/.aigentrica/project-settings.json`, the language in the registry, readable only by your user. Nothing is written in the project's folder, except the subagents you add, and no AIgentrica file in it is read for these settings: a repository you clone cannot choose them that way.
- **A repository's `.mcp.json`.** If it registers AIgentrica with options such as `--agents` or `--no-panel`, those take precedence over your common settings, once you approve that server in Claude Code. The project's own settings still win; `status` and the panel show it and `doctor` warns you.
- **The subagents' files.** With «Agents as subagents» on, the panel says how many are missing in `.claude/agents/`, lists them and adds them after your confirmation. It adds only missing files: those already there are never changed or removed. If `.claude/agents` is a link, it gives the command to run instead.
- **With a project's panel off** its questions arrive in the chat; the history goes on if it was on. `panel --off` and `panel --on` change the common value, and name the projects that keep their own.
- **A moved folder or a git worktree** is another project for AIgentrica: register it and give it its settings again.

## Stitch key

In System › This project's settings you can add a key for the project, change it or go back to the common one. It goes only into Claude Code's private configuration (`~/.claude.json`, local scope), never into the project's files; AIgentrica does not keep it. In a git repository it applies to the whole repository, with its subfolders and worktrees, so two projects in the same repository have the same key; without git, to that folder only. Without the panel, from the project's folder, in bash or zsh (the key stays in the shell's history):

```sh
claude mcp add-json stitch '{"type":"http","url":"https://stitch.googleapis.com/mcp","headers":{"X-Goog-Api-Key":"<key>"},"timeout":600000}' --scope local
claude mcp remove stitch --scope local
```

The second command goes back to the common key. If your common entry has another name, use that name.

---

The other reference pages are listed in the [README](../../../README.md#documentation).
