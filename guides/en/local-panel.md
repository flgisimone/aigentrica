# Local panel: a dashboard for your agents in Claude Code

This guide explains what you find in the panel, how to answer the agents and what it reads from your computer. It is for people who have installed AIgentrica, or want to see what it does before trying it.

[Italiano](../it/local-panel.md) · [The panel on aigentrica.it](https://aigentrica.it/en/panel)

## In short

The panel is a web page that runs on your computer. For each of your projects it shows what is waiting for you, how far the work has got and which agent is at work.

![The panel, Operations view: the project status, a question from an agent with two options, one of them recommended, and the recent activity.](../images/panel-en.png)

*The screenshots in this guide show a sample project, with made-up data.*

You make the decisions in the panel; the work stays in Claude Code. The panel does not start or stop agents.

## Opening it

The page opens by itself in the browser at the first AIgentrica call of a session, unless you already have one open. To open it again:

- **from Claude Code**, write “open the AIgentrica panel”;
- **from the terminal**, without going through the model:

  ```sh
  aigentrica-mcp panel
  ```

- **with an icon**, on Mac and Windows, even without an open session:

  ```sh
  aigentrica-mcp panel --icon
  ```

The icon goes to `~/Applications` on Mac and to the Start menu on Windows. `--no-icon` removes it.

## Answering the agents

When a choice is yours, the agent stops and the question appears in the panel, in **Operations** and in **Needs you**, the button present in every view. Each question has:

- two to four options, with the recommended one first;
- what each one involves;
- room for a note, if you want to be more specific.

The answer goes back to the agent, which carries on from there. If the page was closed, it opens again. If you do not answer for some hours, the agent repeats the question in the chat.

With **Turn on notifications** the browser also tells you when you are looking at something else.

Claude Code's permission requests, for example to run a command, stay in Claude Code: they do not go through the panel.

## The views

### What is waiting for me?

| View | What you find |
|---|---|
| **Operations** | the state of the project in a few numbers, the questions to answer, the notices, the most serious problems and the running sessions |
| **Decisions** | the decisions written in the plan, the proposals to confirm and the answers you have given |

### How far have we got?

| View | What you find |
|---|---|
| **Plan** | one phase at a time: goal, tasks, acceptance criteria and open problems. **Resume in Claude Code** prepares the message to start again |
| **Roadmap** | all the phases: in progress, to do and completed |
| **Backlog** | all the tasks in one table, with search and filters |
| **Kanban** | the same tasks, in columns by state |
| **Findings** | the problems the agents have found, by priority, each with its evidence |

### Who is working?

| View | What you find |
|---|---|
| **Agents** | who is at work, who has finished and in what order; for each agent the task, the report and the full instructions |
| **Conversation** | tasks, reports, questions and answers, in order as in a chat |
| **Activity** | every step of the session, and the earlier sessions |
| **Usage** | the tokens used with Claude Code by day, agent, model and session |

![The panel, graph of the agents: one row per department and arrows from one agent to the next; the last one waits for an answer.](../images/agents-en.png)

### Where do we build?

| View | What you find |
|---|---|
| **Dev Room** | the project's files, the conversation with Claude, the terminal and the agents' questions together: [Dev Room](dev-room.md) |
| **Design Studio** | the screens to approve before the code, and your app next to them: [Design Studio](design-studio.md) |

### The rest

**Measurements** collects the tests you run yourself to compare agents with each other, or the work with and without AIgentrica. **System** has the settings of the open project, GitHub included; those of every project are in the [Workspace](#several-projects). **Search** (⌘K on Mac, Ctrl K on Windows and Linux) finds views, agents, phases and findings.

The panel reads phases, tasks and findings from the project's `plan/` and `audit/`. If they are missing, it says so and shows you how to create them: see [Plan format](reference/plan-format.md).

## Several projects

There is one panel for all projects and all sessions. At the top left you choose which one to look at; next to each you see how many questions are waiting.

- **Workspace** shows every project on one page, with phase, sessions and questions.
- **Add project** goes one step at a time, from a folder you already have, a repository on GitHub or a new project: [Projects](reference/projects.md#from-the-panel).
- **Folders not registered**: if you use AIgentrica in a folder you have not added, in the Workspace you see only its questions. With **Add to the registry** you also see plan, problems and usage.
- **Common settings**, in the Workspace, apply to all projects: language and theme of the page, updates and what's new in each version, the panel, the agents, the values and the rules of new projects. Each project can have its own, in System.

For a project you have not opened you see only the number of questions, not their text. This keeps things tidy: it is not a security barrier between projects.

## GitHub, if you connect it

Tasks and findings can live in a GitHub repository of yours, as issues. The panel reads them from there and, if you also give it an access key that can write (a token), can open, update and close them.

Before every write you see the repository and the exact lines. Nothing is sent until you press **Approve and write**. Agents and the model cannot approve for you.

Tokens are saved from the panel or the terminal, never in the chat. How to connect it: [GitHub](reference/github.md).

## What it reads and what it saves

| | What |
|---|---|
| **Reads** | `plan/`, `audit/`, `design/` and the git state of the registered projects; from Claude Code's files it takes the token counts. In the [Dev Room](dev-room.md), with a paired browser, also the project's files and, only if you turn it on, the text of the conversation with Claude |
| **Saves on your computer** | calls to agents, reports, questions and answers, in `~/.aigentrica/`, for 90 days at most |
| **Sends out** | nothing to AIgentrica. It talks to GitHub only if you connect a project or add one that is on GitHub; Design Studio previews load styles and fonts from the internet |

The page answers only on your computer (`127.0.0.1`) and opens only with a key that changes at every start. You can turn the history off and delete it: [Data and network](reference/privacy-and-network.md).

## Turning it off

The panel is optional. Two commands turn it off and on again in all projects, from the next session:

```sh
aigentrica-mcp panel --off
aigentrica-mcp panel --on
```

Without the panel the agents work in the same way and ask you their questions in the chat. The Design Studio, however, does not work, because approvals are given there.

If you leave it on, it closes by itself 15 minutes after the last session, as long as no pages or terminals are open and no questions are waiting.

## Useful details

- **Address.** The port is 29990 or, if that is taken, one of the next nine.
- **A window of its own.** In Chrome and Edge you can install the page as an app from the browser's menu. Not in Safari: it could not sign in.
- **Protected folders on Mac.** If the project is in Documents, Desktop or Downloads, macOS asks for permission the first time.
- **Different versions.** If a session and the panel have incompatible versions, the page says so and explains what to do.
- **Other MCP clients.** The panel works, but usage is shown only with Claude Code.

---

Back to [Departments and specialists](departments-and-specialists.md) · Continue with [Dev Room](dev-room.md) · [README](../../README.md)
