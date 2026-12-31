![AIgentrica, the agent orchestrator for Claude Code. The decisions stay yours.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/hero-en.png)

# AIgentrica: the agent orchestrator for Claude Code

[![AIgentrica MCP on mcprush](https://mcprush.com/badge/aigentrica-mcp/compact.svg)](https://mcprush.com/to/aigentrica-mcp?ref=badge)

[Italiano](https://github.com/flgisimone/aigentrica/blob/main/README.it.md) · [Website](https://aigentrica.it/en) · [Download](https://aigentrica.it/en/download)

**Departments of AI specialists, each led by a director, with a local panel, a Dev Room and a Design Studio. The decisions stay yours.**

Ask Claude Code for a feature and AIgentrica takes it through the specialists it needs: one to clarify the goal, one to design the screen, one to look at personal data, one to write the code and one to review it. Each has a written role, method and limits, and stops when the decision is yours.

It is a free, open source MCP server that runs on your computer.

![The panel, Operations view: the project status, a question from an agent with two options, one of them recommended, and the recent activity.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/panel-en.png)

*The screenshots on this page show a sample project, with made-up data.*

## Install

**Without a terminal, on Mac and Windows.** Download the installer from [aigentrica.it/en/download](https://aigentrica.it/en/download), open it and press “Install” in the page that appears. If Node is missing, it adds it. The files are not signed with a paid certificate, so your system warns you before opening them: the page explains what to do and gives the fingerprint to check them.

**From the terminal, on Mac, Windows and Linux.** You need Node 22 or later:

```sh
npx -y @aigentrica/mcp@2.33.0 install
```

Restart Claude Code once. From then on AIgentrica is in all your projects and, with Node 24.15 or later, it updates by itself.

**Try it now.** Open a project and write to Claude, for example:

> I want customers to be able to download their invoices as PDF. Start from the AIgentrica agents.

Do you use another MCP client, or want to choose the options? See [Installation](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/installation.md).

## How the agent orchestrator works

A request does not land on a generic agent. It follows a path:

![The path of a request: it reaches the director, who picks the specialists; they work one at a time and send their report; the director puts the results together; you decide.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/orchestrator-en.png)

1. **It reaches the right director.** Every department has a director, who reads the request and decides which specialists are needed and in what order.
2. **The specialists work one at a time.** Each one gets a short handoff from the one before: what they concluded, on what evidence, what is still open.
3. **The director brings the results together** and presents them to you.
4. **You decide.** Priorities, requirements, screens, technical choices, commits and releases are proposals until you confirm them.

When a request involves more than one department, this is the order:

**business → design → privacy → your confirmation → software → design and privacy review → code review → your confirmation**

![The order between departments: business, design, privacy, your confirmation, software, design and privacy review, code review, your confirmation.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/order-en.png)

Steps that are not needed are skipped: fixing a bug in the code does not call for market analysis.

**Who does what.** AIgentrica gives Claude the roles, the order, the rules and the checks. Reasoning, reading the project and writing the code are done by the model you use in Claude Code, on your subscription or your key. AIgentrica does not call models and does not launch agents in parallel. If you prefer, a setting lets the specialists work as Claude Code subagents, each with its recommended model, while the director stays in the conversation.

An example from start to finish: [How the agent orchestrator works](https://github.com/flgisimone/aigentrica/blob/main/guides/en/agent-orchestrator.md).

## Departments and specialists

| Department | What it covers | Call it when |
|---|---|---|
| **AIBPD**, business and product | goals, requirements, priorities, roadmap, market, costs | you have an idea and need to know what to do first |
| **AIWDA**, web design | UX research, interfaces, navigation, accessibility, copy | a screen is new, is changing or is hard to understand |
| **AIPCA**, privacy and compliance | GDPR, legal bases, data retention, vendors, DPIA | the feature touches people's data |
| **AISA**, software | analysis, architecture, development, testing, performance, code review | there is code to write, fix or check |
| **AICA**, cybersecurity | threats, configurations, access, vulnerabilities, incidents | you want to check the whole application or prepare a response |

Every agent has a department code, a number and the name of a star: `AISA-02 · ALTAIR` is the software architect. Number 01 is always the director. While it works, the agent says who it is, so you always know who you are talking to.

You can leave the choice to the director, or call a specialist yourself:

```
/mcp__aigentrica__aisa-02-software "Review the boundaries between the modules in src/"
```

Each agent's instructions are text files in [`agents/`](https://github.com/flgisimone/aigentrica/tree/main/agents): you can read them before using them. Who does what, department by department: [Departments and specialists](https://github.com/flgisimone/aigentrica/blob/main/guides/en/departments-and-specialists.md).

## The panel

A page on your computer with all your projects. It answers three questions:

- **What is waiting for me?** The agents' questions, with the options and the reasons, and the decisions already made.
- **Where are we?** Plan, roadmap, tasks and findings, read from the project's files or, if you connect it, from your GitHub repository.
- **Who is working?** The current agent, the ones before it, their reports and the tokens used by Claude Code.

![The panel, graph of the agents: one row per department and arrows from one agent to the next; the last one waits for an answer.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/agents-en.png)

The panel is optional: without it, the agents ask you in the chat. Every view: [The local panel](https://github.com/flgisimone/aigentrica/blob/main/guides/en/local-panel.md).

## Dev Room

The place for development, inside the panel. One view holds:

- the **conversation with Claude**, above the **terminal** where you start `claude` or anything else;
- the project's **files**, read-only, with the ones that changed marked;
- the **agents' questions**, which you answer without changing window.

Your app on `localhost` is one click away, at phone, tablet or computer size, also side by side with the approved prototype.

![The Dev Room: the project's files, the conversation with Claude above the terminal and, on the right, a question from an agent.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/dev-room-en.png)

Only you press Enter in the terminal: AIgentrica writes there only the message you paste from the conversation's box, and does not save what appears there. The conversation is shown only if you turn it on, read from Claude Code's files on your computer and sent to no one. Terminal, conversation and files work on macOS and Windows, not on Linux yet. How to connect your app, and the risks that remain: [Dev Room](https://github.com/flgisimone/aigentrica/blob/main/guides/en/dev-room.md).

## Design Studio

First the screen is approved, then the code is written. The business and design agents prepare the brief and the screens; you look at them at the device's real size, compare two revisions and choose to approve, ask for changes or reject. The go-ahead for development is a separate question.

![The Design Studio: revision 2 of a screen, with the choices Approve, Ask for changes and Reject.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/design-studio-en.png)

The screens are written by the model or, if you set it up, by [Google Stitch](https://stitch.google.com/): in that case prompts and screens go to Google, and we tell you before the first one. Everything stays in the project, in `design/`. The whole path: [Design Studio](https://github.com/flgisimone/aigentrica/blob/main/guides/en/design-studio.md).

## What stays on your computer

The server, the panel, the plan and the history are on your computer. Nothing reaches AIgentrica: no telemetry, no account.

What leaves your computer:

- **the text and files Claude reads**, to the model provider, as in every Claude Code session;
- **the update check**, to npm and to Sigstore, which verifies the signatures: they see your IP address, not your projects. You can turn it off;
- **reads and writes on GitHub**, only if you connect a project, with your tokens, or add one that is on GitHub, with your own git access; you approve every write;
- **the preview of the screens**, which loads styles and fonts from Tailwind and Google Fonts in your browser.

The full list, command by command: [Privacy and network](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/privacy-and-network.md).

## Limits

- The agents are AI and can be wrong: check their conclusions before you use them.
- The privacy and security agents do not replace a DPO, a lawyer or a security officer, and their findings do not certify compliance.
- AIgentrica gives the model instructions, it does not force it. What really blocks an action is Claude Code's permissions and, if you use them, your CI checks.
- The tokens the agents use are paid to the model provider.
- It is made for Claude Code. With other MCP clients the agents and tools work, but not everything does: token usage, for example, is shown only with Claude Code.

## tokensave

[tokensave](https://github.com/tokensave-dev/tokensave-cli) is a free, optional program by other authors that indexes your code, so Claude reads only the parts it needs. `install` offers it at the end and goes ahead only with your yes. It reads the project's files without asking and has network connections of its own: before you accept, read [what changes](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/installation.md#tokensave).

## Frequently asked questions

**Is it free?** Yes, under the MIT license. You only pay for the model's tokens, as always.

**How is it different from writing my own subagents?** A subagent is a prompt you write and maintain. Here you get roles already written, beyond code too, a director who chooses, an order between departments and a confirmation before every decision.

**Does it use a lot of tokens?** Agents are loaded only when needed, one at a time, and the common rules arrive once per department. The panel shows what you spend with Claude Code.

**Does it work on a project already under way?** Yes. The agents work with what they find; if you also want the plan with its phases, `aigentrica-mcp init --existing` adds the missing files without overwriting yours.

**How do I remove it?** With three commands: [Uninstalling](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/installation.md#uninstalling).

## Documentation

**Guides**: [the orchestrator](https://github.com/flgisimone/aigentrica/blob/main/guides/en/agent-orchestrator.md) · [departments and specialists](https://github.com/flgisimone/aigentrica/blob/main/guides/en/departments-and-specialists.md) · [the panel](https://github.com/flgisimone/aigentrica/blob/main/guides/en/local-panel.md) · [Dev Room](https://github.com/flgisimone/aigentrica/blob/main/guides/en/dev-room.md) · [Design Studio](https://github.com/flgisimone/aigentrica/blob/main/guides/en/design-studio.md)

**Reference**: [installation](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/installation.md) · [tools and commands](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/tools-and-commands.md) · [configuration](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/configuration.md) · [GitHub](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/github.md) · [projects](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/projects.md) · [plan format](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/plan-format.md) · [privacy and network](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/privacy-and-network.md) · [models and measurements](https://github.com/flgisimone/aigentrica/blob/main/guides/en/reference/models-and-measurements.md)

**What's new**: [CHANGELOG](https://github.com/flgisimone/aigentrica/blob/main/packages/mcp/CHANGELOG.md)

## Contributing and reporting

To propose a change, read [CONTRIBUTING.md](https://github.com/flgisimone/aigentrica/blob/main/CONTRIBUTING.md). Report a security problem in private, as [SECURITY.md](https://github.com/flgisimone/aigentrica/blob/main/SECURITY.md) says, not in a public issue.

## License

MIT, see [LICENSE](https://github.com/flgisimone/aigentrica/blob/main/LICENSE).
