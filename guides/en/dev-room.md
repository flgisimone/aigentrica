# Dev Room: files, conversation with Claude and terminal in one view

This guide explains what is in the Dev Room, how to follow the work with Claude, how to connect your app and what risks remain when you open a terminal in the browser. It is for people who develop with Claude Code and AIgentrica.

[Italiano](../it/dev-room.md) · [The Dev Room on aigentrica.it](https://aigentrica.it/en/dev-room)

## In short

The Dev Room is the view of the [panel](local-panel.md) where you develop. It keeps together what usually sits in different windows: the project's files, the conversation with Claude Code, the terminal it runs in and the agents' questions.

![The Dev Room: the project's files, the conversation with Claude above the terminal and, on the right, a question from an agent.](../images/dev-room-en.png)

*The screenshot shows a sample project, with made-up data.*

## Where it works

| System | Terminal, conversation and files | Questions and app |
|---|---|---|
| macOS | yes, with zsh or bash | yes |
| Windows | yes, with PowerShell, cmd or Git Bash | yes |
| Linux | not yet: use your own terminal | yes |

What you see depends on the width of the window:

- **from 1280 pixels**: files, conversation above the terminals, questions. You can change the size of each area;
- **from 1024 to 1279**: the same, but the files open with a button;
- **below 1024**: one area at a time, with the tabs Files, Conversation, Questions and Decisions. The terminals are a row at the bottom.

## The first terminal

1. In the panel open the project, then **Dev Room**.
2. Press **Show the code**. Your system shows a window with a 6-digit code: type it in the page. The code proves that you are the one in front of the browser, and is asked once per browser, at every start of the panel.
3. The panel asks whether to show the conversation with Claude. The answer holds for this project only, and you can change it in System.
4. Press **New terminal**. The first time you read a notice about the risks, the same ones [described below](#risks-that-remain).
5. Your computer's shell opens in the project's folder. Type `claude`, or whatever you need.

It is a real terminal: what you run uses your access and has its own costs, as in any other terminal. AIgentrica starts no commands, and neither saves nor sends what appears there. It writes there only the message you paste from the [conversation's box](#writing-to-claude), without pressing Enter.

Terminals stay open when you change view or project. They close with the page, after a confirmation. If you paste several lines at once, the panel asks before passing them to the shell. You can keep eight open in all, counting every project.

## Following the conversation

Above the terminals you read what you and Claude write to each other, without looking for it among the lines of the terminal: your messages, the answers, the files changed and the commands run. Claude's reasoning and the attachments are not shown.

- **Output.** The output of a command opens only if you ask for it, and shows the first 20 KB.
- **Sessions.** The panel opens the latest session of the project. From the list you can choose another one, including those started in a folder above it, which may be about other projects.
- **Files mentioned.** Click a path to open that file on the right.
- **Hidden keys.** The keys the panel recognises are hidden. A password written out in full may be seen.

The panel reads the conversation from Claude Code's files on your computer. It does not copy it or send it: [Data and network](reference/privacy-and-network.md#the-dev-room-conversation-and-files).

### Writing to Claude

Under the conversation there is a box to write a message comfortably. It **does not send**: you always press Enter yourself, in the session.

- If the session runs in one of the panel's terminals, the button is **Paste in the terminal**: it writes the text there and moves you to it. Read it again and press Enter.
- If it is open elsewhere, or closed, the button is **Copy** and the page says where to paste.
- If there may be a question from Claude in the terminal, a permission for example, the button is **Copy**: answer there first.

After the click the box empties; **Get the text back** puts the text back. If you reload the page, the draft is lost.

If you have several sessions open in the terminals, choosing one from the list also shows its terminal.

## Looking at the files

On the left you find the project's files, with a search and the marks A (new), M (changed) and D (deleted). Click a file to read it on the right, over the questions; close it and they come back.

Files are read-only: to change them use your editor, or ask Claude. Links, binary files, files over 1 MB and those whose name says they may hold secrets, such as `.env`, do not open.

## Connecting your app

1. Start the app in the terminal, as you usually do, for example with `npm run dev`.
2. At the top press **Connect** and type its port, for example `3000`, or an address such as `localhost:5173/app`. If an app is already connected, press **Change**.
3. If the app does not answer yet, the panel tries again every 5 seconds.

You look at it in the [Design Studio](design-studio.md#looking-at-your-app), at the size of a phone, a tablet or a computer, alone or next to the approved prototype. **See the last view**, at the top of the Dev Room, brings back the last screen you looked at there, with its device, without leaving the page.

Only `localhost` addresses are accepted: a published site cannot be connected.

### If the app does not show

- **“Not responding”**: the app is off, or the port is a different one.
- **“Can't open here”**: the app does not allow being shown inside another page. Use **Open in the browser**.
- **Signing in does not work**: inside the panel the browser usually does not send the app's cookies. Use **Open in the browser**.

## Answering while you work

On the right there are two tabs:

- **Agents' questions**: choose an option, or write in “Other”, and press “Send”;
- **Decisions**: the ones to make and your latest answers.

A new question does not move you away from what you are looking at: the number on the tab goes up. Screens are not approved here: **Open in Design Studio** takes you to the right place.

## Risks that remain

A terminal in the browser is handy, but open it knowing this:

- **Browser extensions.** An extension that can read and change every site can also use the terminal, and read the conversation and the files. With Chrome, Edge or Brave open the panel from its [icon](local-panel.md#opening-it): it uses a separate profile, without extensions. With another browser use a profile without extensions.
- **The app you connect.** It runs in an isolated frame and cannot read the panel or the terminal. After a click, however, it can hold on to the keyboard, and some keys meant for the terminal may reach it. Connect only apps you trust.
- **Third-party code.** The terminal uses [node-pty](https://github.com/microsoft/node-pty), a Microsoft library already included in the package. Its files are checked at every release and are loaded only when you open a terminal.
- **Shared Windows computers.** If several users are signed in to the same computer at once, the terminal's internal connection has the default Windows permissions.

## Removing the terminal

In Claude Code run `/mcp__aigentrica__configure`, turn off “Terminal in the panel” and restart the panel. The conversation and the files go away with it, because they use the same code; questions and app keep working. The other options: [Configuration](reference/configuration.md).

## Useful details

- **Keyboard.** Ctrl+Shift+E leaves the terminal, so you can move around the page again. There is a screen reader mode.
- **Browser.** Showing the terminal needs WebGL, which recent browsers already have turned on.
- **Restarting the panel.** It closes all terminals, including those of other projects: first it tells you how many there are and asks you to confirm. A Claude Code conversation is resumed with `claude --resume`.
- **Environment variables.** The shell has yours, without those of the Claude Code session that started the panel.
- **Git Bash on Windows.** If it is installed only for your user, put its path in the environment variable `CLAUDE_CODE_GIT_BASH_PATH`.

---

Back to [The local panel](local-panel.md) · Continue with [Design Studio](design-studio.md) · [README](../../README.md)
