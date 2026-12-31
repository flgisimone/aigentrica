# Decisions

What AIgentrica tried, studied or considered and left out, with the reason and what would reopen it. Read it before you write a [proposal](CONTRIBUTING.md#from-a-proposal-to-a-release): if your idea is here, say what has changed since.

This is a selection. The full record is in the maintainer's private plan. What was released is in the [CHANGELOG](packages/mcp/CHANGELOG.md).

| Topic | Decision | Date |
|---|---|---|
| [Calling models](#calling-models) | The server never calls a model | 2026-12-06 |
| [An engine that runs the agents](#an-engine-that-runs-the-agents) | `coordinate` is a prompt, not an engine | 2026-12-30 |
| [Writing to Claude from the panel](#writing-to-claude-from-the-panel) | The panel pastes, the user presses Enter | 2026-12-31 |
| [Connectors to other services](#connectors-to-other-services) | Tried and removed; only GitHub came back | 2026-12-18 |
| [A remote server or a web panel](#a-remote-server-or-a-web-panel) | Everything stays on your computer | 2026-12-18 |
| [A memory of its own](#a-memory-of-its-own) | The plan and Git are the memory | 2026-12-11 |
| [A database for the library](#a-database-for-the-library) | The library stays in files | 2026-12-04 |
| [Other clients](#other-clients) | Codex first, in two steps | 2026-12-18 |
| [macOS in CI](#macos-in-ci) | CI runs on Linux and Windows | 2026-12-14 |

## Calling models

The server holds no model keys and pays for no inference. It composes texts, keeps the state of the session and runs checks that need no model. The reasoning belongs to the client you already use.

**Why.** We studied a runtime that calls models. Clients already cover running without an interface, local models and parallel work. In our measurements, 98.6% of the input already came from the client's cache, and paying per call cost about 7 times the subscription.

**What would reopen it.** All three together: a documented need that no supported client covers; at least 10% fewer tokens or lower cost at the same quality; a design that runs only on the user's computer, with the user's key and their confirmation.

## An engine that runs the agents

`coordinate` takes a whole phase forward with one go-ahead, but the work is done by your client's session. The server only gives the text and the state of the phase. Push, merge, release and deploy are always asked.

**Why.** An engine would have to call models, which the decision above excludes.

**What would reopen it.** The same conditions as above.

## Writing to Claude from the panel

The panel has a terminal that opens your own shell. It does not start Claude Code and never sends it a message. Since 2.33.0 the box under the conversation can paste what you wrote in the session's terminal, when you click its button; Enter is always yours. If Claude Code may be waiting for an answer, a permission for example, the box only copies.

**Why.** Starting Claude Code from the panel worked in our test, but it relied on a permission protocol that is not documented for the command line. Claude's desktop app and Remote Control already let you work without a terminal.

**What would reopen it.** An official, documented way for a local page to send messages to a session.

## Connectors to other services

Several connectors to outside tools were built and then removed. GitHub is the one that came back, with a narrow scope: the state of the project, a token kept on your computer, and every write approved in the panel.

**Why.** The maintainer chose to go back to the smaller package that came before the connectors.

**What would reopen it.** A concrete request from someone who uses AIgentrica and needs that service.

## A remote server or a web panel

The MCP server and the panel run on your computer. There is no hosted version and no account.

**Why.** A hosted version would process other people's project data, with the duties that follow.

**What would reopen it.** A new decision by the maintainer, after a privacy and security review done before any design.

## A memory of its own

AIgentrica has no memory engine, embeddings or database of past sessions. What must last is written in `plan/` and `audit/`, and Git keeps its history.

**Why.** An MCP server does not control the client's context. We measured where work was lost between sessions, and none of the five cases we found needed a memory.

**What would reopen it.** A measured loss that the plan files cannot prevent.

## A database for the library

The library cards are files in `agents/`, read from the package.

**Why.** A department's index weighed less than 1 KB. Replacing it with a search cost as much as it saved.

**What would reopen it.** An index above 3 KB in one language: a test in `packages/mcp/src/prompt.test.ts` watches this. The first step would be a local search, not a remote database.

## Other clients

AIgentrica is built and tested on Claude Code. Codex is the next client: first a guide with a repeatable test, then a guided setup. VS Code with Copilot may come later.

**Why.** Confirmations and hooks work differently in each client. Until they are tested there, the guide has to say that they only advise.

**What would reopen it.** For a client that is not listed: a repeatable test that shows every tool working, and a statement of which protections do not hold.

## macOS in CI

The checks run on Linux and Windows, not on macOS.

**Why.** The macOS runner stayed queued and never started ([#1](https://github.com/flgisimone/aigentrica/issues/1)).

**What would reopen it.** A macOS runner that starts reliably.
