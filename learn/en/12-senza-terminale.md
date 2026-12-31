# Working without a terminal

Slug: working-without-a-terminal · Description: How to use Claude Code without VS Code or a terminal, with Claude's desktop app and Remote Control, and where AIgentrica's panel stays.

## In short
You do not need a terminal to work with Claude Code. Claude's desktop app has a Code tab that opens a session in a folder on your computer. With [Remote Control](glossary.md#remote-control) you follow the same session from the browser or the phone. AIgentrica's panel stays on the computer: you open it next to the app, not from the phone. To move to a new session, the panel gives you a link with the resume message already written.

## The idea
Claude Code is a [harness](glossary.md#harness): the software that runs the [agent](glossary.md#agent) on your computer. You usually open it in a terminal or in VS Code, but Anthropic also offers it with a graphical window. The pages cited here were read on 16 December 2026.

**The desktop app.** In the Code tab of Claude's desktop app you pick a folder and work as in the terminal, with the same permission modes. It runs on macOS, on Windows and, in beta, on Linux ([Desktop](https://code.claude.com/docs/en/desktop)). It uses the same settings as the command line: if the project has AIgentrica, the app loads its [MCP server](glossary.md#mcp-server) and the panel.

**Remote Control.** In the Code tab type `/remote-control`, or `/rc`, and the session connects to claude.ai/code and to the Claude app for iOS and Android. The browser and the phone are a window on that session: the files, the tools and the MCP servers stay on your computer. You answer Claude's questions and confirm permissions even away from your desk. It works with the Pro, Max, Ultra, Team and Enterprise plans, not with an API key; in Team and Enterprise an administrator turns it on first ([Remote Control](https://code.claude.com/docs/en/remote-control)).

It has two limits. The computer must stay on and the Claude Code process must keep running: if you close the desktop app, the session goes offline until you open it again. Some commands, such as `/plugin` and `/resume`, work only from the computer.

**What stays with Anthropic.** While Remote Control is connected, the session transcript (your messages, Claude's responses, the tool activity) is stored on Anthropic's servers, to keep the devices in step. Then it follows the data rules of your plan: for Pro, Max and Ultra 30 days, or 5 years if you allow your data to be used to improve the models; for Team, Enterprise and API 30 days ([Data usage](https://code.claude.com/docs/en/data-usage)). The pages give no period specific to Remote Control. The code runs on your computer, not at Anthropic. If the project holds other people's [personal data](glossary.md#personal-data), keep that in mind before turning it on.

**The links.** Claude Code also opens from a link. `claude-cli://open` opens a new session in the terminal, in the folder and with the text the link carries ([Deep links](https://code.claude.com/docs/en/deep-links)); `claude://code/new` does the same in the desktop app ([Open Claude Desktop with a link](https://support.claude.com/en/articles/14729294-open-claude-desktop-with-a-link), 30 June 2026). In both cases the text is only written in the box: it is sent when you press Enter. A link cannot open a session already running on the computer.

## In AIgentrica
AIgentrica's panel is a local page: it listens only on `127.0.0.1`, the address of your own computer. You cannot reach it from the phone, not even with Remote Control: there you answer Claude, not the panel. When an agent asks you a choice with `ask_user` and you do not answer in the panel, Claude asks you the question in the chat.

On the computer, instead, you open it next to the desktop app or the terminal, as always. Since phase F128 the plan view has the «Resume in Claude Code» button. It composes the resume message from the plan: the phase in progress, its file and the first task to do. Then it puts it in a `claude-cli://open` link with the project folder. The code is in [resume.ts](../../packages/panel/src/lib/resume.ts).

The link asks for two confirmations. Claude Code asks you to confirm the folder, and the message waits for your Enter. The panel does not write in your place and starts no process: it prepares the text you used to copy and paste after `/clear`. If the link opens nothing, Claude Code has not registered it yet: copy the message with the button next to it and paste it in a new session. The link for the desktop app is in the code but stays hidden until it has been tried. The link was tried with Claude Code 2.1.349 on macOS.

Since phase F151 the panel opens without a terminal too. You run `aigentrica-mcp panel --icon` once: on macOS it makes the AIgentrica app in your Applications folder, on Windows a shortcut in the Start menu. A double click starts the panel and opens it, even with no Claude Code session. The code is in [panel-icon.ts](../../packages/mcp/src/panel-icon.ts). In Operations, «New session» opens Claude Code in the project folder with the same kind of link, with no message.

Since phase F153 the terminal can live inside the panel. In the Dev Room you open your computer's shell in the project folder, type `claude` and sign in as you like; next to it are the agents' questions. The panel offers only the terminal: it starts no commands, does not press Enter and does not save its text. The first terminal of a browser asks for a code that appears only in a window of your system, because whoever controls the page, a browser extension for example, would have a shell. The code is in [terminal.ts](../../packages/mcp/src/terminal.ts).

Since phase F154 the panel also shows the app you are building: you write its port in the Dev Room, and in the Design Studio you see it beside the prototype. The panel accepts only addresses of your computer. The code is in [app-frame.ts](../../packages/mcp/src/app-frame.ts).

Since phase F161 you do not need the terminal even to start. You download a file for Mac or Windows and press “Install” in a page of its own, which accepts only three operations and closes with the installation ([installer.ts](../../packages/mcp/src/installer.ts)). Since phase F177 the panel also creates the project and, if you confirm, sends it to an empty GitHub repository.

In the Dev Room, above the terminal, you can read the conversation with Claude. It is off until you turn it on, and the panel does not copy or send it. The code is in [conversation.ts](../../packages/mcp/src/conversation.ts) and [first-push.ts](../../packages/mcp/src/first-push.ts).

The panel is not a chat: the box pastes or copies the text, and you press Enter. The work stays in Claude Code, which has the agent's loop, the permissions and your login. The lesson on [harness and method](11-harness.md) explains why.

## Try it
1. Open Claude's desktop app, Code tab, in the folder of a project with AIgentrica.
2. Ask Claude to open the panel with `open_panel` and keep it next to the app. To open it later with a double click, run `aigentrica-mcp panel --icon` once.
3. Type `/rc` and open the session from the phone, with the Claude app. Send a message and watch it appear on the computer.
4. When a phase is in progress, press «Resume in Claude Code» in the panel: confirm the folder and read the message before pressing Enter.

You do not have AIgentrica in the project yet? [Download it](/scarica), or [install it from the terminal](/installa).

## Terms
- [Remote Control](glossary.md#remote-control)
- [Harness](glossary.md#harness)
- [Agent](glossary.md#agent)
- [MCP server](glossary.md#mcp-server)
- [Personal data](glossary.md#personal-data)
