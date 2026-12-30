# How the agent orchestrator works

This guide explains what happens between your request and the result: who works, in what order, and where you decide. It is for people who are new to AIgentrica or are deciding whether to try it.

[Italiano](../it/agent-orchestrator.md) · [The orchestrator on aigentrica.it](https://aigentrica.it/en/orchestrator)

## In short

When you ask Claude Code for a feature, AIgentrica hands it to the director of the right department. The director picks the specialists, who work one at a time and hand over to each other. At the end the director puts the results together and you decide.

![The path of a request: it reaches the director, who picks the specialists; they work one at a time and send their report; the director puts the results together; you decide.](../images/orchestrator-en.png)

## Who does what

| | What it does |
|---|---|
| **AIgentrica** | gives the model the roles, the order, the rules and the checks; keeps track of who has worked and of the questions waiting for you |
| **Claude Code, with the model you use** | reasons, reads the project, writes the code and runs the commands, with the permissions you grant |
| **You** | choose, confirm, correct or stop |

AIgentrica calls no models and starts no agents on its own. An «agent» is a set of written instructions: a role, a method, some limits and the result to deliver. The model loads them and works by them. You can read them all in [`agents/`](../../agents).

One important limit follows: AIgentrica instructs the model, it does not force it. What really blocks a command is Claude Code's permissions and, if you use them, the automatic checks (CI) of your repository.

## The path of a request

1. **The model picks the department.** It reads the list of agents and loads the director of the right department, who always has number 01.
2. **The director organises the work.** They say which specialists are needed, in what order, and what each one must deliver. A small request may need only one.
3. **The specialists work one at a time.** Each one introduces themselves, does their part and leaves a report. The next one starts from there.
4. **The director puts the results together.** They remove duplicates, point out conflicts and bring you a proposal.
5. **You decide.** Until you confirm, it stays a proposal.

The specialists do not work in parallel: the second one needs to know what the first one concluded, and you can see who is working at any moment.

## The handoff

What passes from one agent to the next is not the whole conversation but a short text in three parts:

- **Outcome**: what they concluded.
- **Findings**: the problems found, each with its evidence, that is, the file and line or the command that was run.
- **Open questions**: what they could not establish.

For example, the architect might leave this to the developer:

> **Outcome**: the PDF is created on the server, on every request, without storing it.
> **Findings**: P1, the invoice address does not check who is asking for it (`src/api/invoices.ts:42`).
> **Open questions**: for how long can a customer download an invoice?

Findings have a priority: `P0` critical, `P1` high, `P2` medium, `P3` low. A `P0` is reported to you at once, without waiting for the work to finish.

## The order between departments

A request can touch several departments. In that case the order is this:

![The order between departments: business, design, privacy, your confirmation, software, design and privacy review, code review, your confirmation.](../images/order-en.png)

1. **Business**: what to do and why.
2. **Design**: how it is used.
3. **Privacy**: which personal data it touches, and under which rules.
4. **Your confirmation**: before any code is written.
5. **Software**: development and tests.
6. **Design and privacy review**: is the result what was agreed?
7. **Code review**: an independent check of the changes.
8. **Your confirmation**: before closing.

The order is there to find early the problems that cost the most when they come late: a wrong requirement, or data that should not have been collected. Steps that are not needed are skipped. To fix a wrong calculation, the software department and your confirmation are usually enough.

**Cybersecurity** is not in this line because it looks after the whole application: periodic checks, access, configurations, dependencies, incidents. The security of a single change is the job of a specialist in the software department.

## Where you decide

The agents stop and ask you before they:

- set priorities, requirements and the content of the plan;
- choose the architecture, the data to store or a new dependency;
- accept or reject a finding;
- treat a screen as final;
- commit, merge, push, release or run migrations.

The questions arrive in the [panel](local-panel.md), with the options, the reasons and the recommended one first. With the panel off, they arrive in the chat.

In projects set up with `aigentrica-mcp init`, Claude Code also asks for confirmation itself before pushes, merges and publishing: it is one of its own permission rules, written in the project. See [Projects](reference/projects.md#confirmations).

## An example from start to finish

This is a made-up example, to show the path. You write to Claude:

> Let customers download their invoices as PDF. Start from the AIgentrica agents.

| Step | Who | What they deliver |
|---|---|---|
| 1 | Business | the goal, who can download what, how to tell that the feature is done |
| 2 | Design | where the button goes, what is shown while waiting and if the file cannot be created |
| 3 | Privacy | an invoice contains personal data: only its owner downloads it, and the file name does not say whose it is |
| | **You** | read the proposal and answer: «fine, but only the invoices of the last two years» |
| 4 | Software | architecture, code and tests; one test proves that a customer cannot open someone else's invoice |
| 5 | Design and privacy | check the result against points 2 and 3 |
| 6 | Code reviewer | reads the changes and answers `APPROVE`, `REQUEST_CHANGES` or `COMMENT` |
| | **You** | confirm the commit |

If the reviewer asks for changes, the work goes back to whoever wrote the code. If a design or privacy point cannot be done, it goes back to the department or to you: it is not changed silently.

## A whole phase with one go-ahead

When a phase of the plan has its backlog, the model can carry it forward from the same conversation, one task at a time:

```text
/mcp__aigentrica__coordinate F3
/mcp__aigentrica__coordinate
```

Without a phase it uses the one in progress; if there is not exactly one, it asks you which. It does not start if, for example, the plan is missing, `check` finds errors or an open task needs agents outside the squad: it tells you what to fix.

**Before starting** it shows you the tasks in the order it will do them, with the agents, the points where it already knows it will stop, how the specialists work, the branch, the checks it will run again and the uncommitted changes it finds. Then it asks a single question: start or not.

**Your yes** holds for that phase and covers two things: a local commit for every task and marking it done. For everything else the model still asks you to confirm. Merge and push come at closing, in a single question. In a project with GitHub connected the model does not close the issues: at the end it lists the ones to close from the panel.

**It stops** and asks you when:

- the checks are still red after one fix, or there is a `P0` finding, or a `P1` that remains after one fix;
- a choice the plan does not contain is needed, or the plan requires your approval;
- the action leaves the computer or the project: push, merge, release, deploy, migrations, expenses, contacts with others, data sent outside, writes with `gh`, packages installed or updated;
- the action cannot be undone: deleting data, branches or files it did not create, discarding changes, rewriting commits, `git stash` or `git clean`;
- it has to change files that control permissions or commands (`.claude/`, `.mcp.json`, `AGENTS.md`, `CLAUDE.md`, git hooks, CI, the scripts of `package.json`), and it shows you the changes first;
- it has to touch a file that already had uncommitted changes.

A stopped task does not block the others: the model goes on with those that do not depend on it and do not touch its files, then asks you the questions together. It tells you a `P0` at once.

**After an interruption**, open a new session and run the command again with the same phase. The state is in the plan and in the commits.

**With «Agents as subagents» on**, the specialists work as Claude Code subagents, each with its own model. **With it off**, they work in this conversation, which grows with every task. If you change it, it applies from the next session. See [Specialists in the conversation or as subagents](#specialists-in-the-conversation-or-as-subagents).

**The limit**: the model is what applies these rules. Keep Claude Code's confirmations on.

## Specialists in the conversation or as subagents

Normally all the agents work in the same conversation: you see every step and can step in.

In the panel, under Workspace › Common settings, you can turn on «Agents as subagents». The director stays in the conversation and the specialists work as Claude Code subagents, still one at a time, each with the model recommended for their role. You follow fewer details, but the main conversation stays shorter. Subagents use up your plan's limits too.

| | In the conversation | As subagents |
|---|---|---|
| You see the work step by step | yes | no, you see the report |
| You can step in halfway | yes | usually at the end |
| Model | the one of the session | the one recommended for the role |

How to turn it on: [Configuration](reference/configuration.md). Which models and why: [Models and measurements](reference/models-and-measurements.md).

## Tips to get started

- **Describe the result, not the solution.** «Customers must be able to download their invoices» leaves the director room; «add a button» does not.
- **Say where to start if you want to skip steps.** «The requirements are already decided, start from the software department.»
- **Ask who is working.** Every agent introduces themselves, for example `AISA-02 · ALTAIR`, and says it again when handing the work over.
- **Open a new session for each big piece of work.** The conversation stays short and costs less.
- **Is a phase already planned?** Run it [with one go-ahead](#a-whole-phase-with-one-go-ahead).

---

Continue with [Departments and specialists](departments-and-specialists.md) · Back to the [README](../../README.md)
