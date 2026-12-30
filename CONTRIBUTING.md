# Contributing to AIgentrica

Thank you for wanting to help. This page says what you can propose, how to try a change and what happens after you send it. One person maintains AIgentrica, so an answer can take a while.

**Found a security problem?** Do not open an issue: report it in private, as [SECURITY.md](SECURITY.md) says.

## What you can do

| You want to | How |
|---|---|
| Report a problem | [Open an issue](https://github.com/flgisimone/aigentrica/issues/new/choose) with what you did, what you expected, what happened, your system and the output of `aigentrica-mcp doctor`. Take out names, paths and data you do not want to make public |
| Fix a mistake in a text, a link or a small bug | Open a pull request directly, within the limits of [a small fix](#small-fixes) |
| Correct an agent: a wrong rule, an outdated standard | Within the same limits, open a pull request on its file in `agents/`, with the source you checked and the date. For more, send a proposal |
| Work on something already planned | Pick a [planned issue that is free](https://github.com/flgisimone/aigentrica/issues?q=is%3Aissue+is%3Aopen+label%3Aplanned+label%3A%22help+wanted%22) and say in a comment that you want to do it |
| Add a feature, an agent, a department or a dependency | Send a [proposal](https://github.com/flgisimone/aigentrica/issues/new?template=proposal.yml) and wait for an answer before writing code |
| Show a project made with AIgentrica | Use the [«Show your project»](https://github.com/flgisimone/aigentrica/issues/new?template=project.yml) form |

You can write issues in English or Italian.

## What is planned, and what was rejected

- [Planned](https://github.com/flgisimone/aigentrica/issues?q=is%3Aissue+is%3Aopen+label%3Aplanned): the work the maintainer has accepted, one issue for each phase. With «help wanted» it is free; with an assignee, someone is on it.
- [DECISIONS.md](DECISIONS.md): what was tried or considered and left out, why, and what would reopen it.

The full plan is in a private repository. The issues say what you need to take part.

## Small fixes

A pull request is a small fix, and needs no issue and no plan, when all of these are true:

- at most 30 changed lines, added and removed, in at most 4 files. Tests do not count;
- no file added, removed or renamed, except tests;
- it does not touch `AGENTS.md`, `CLAUDE.md`, `.claude/`, `.github/`, `scripts/`, `installer/`, a `package.json` or `package-lock.json`.

Anything else starts from a proposal. A check on the pull request measures this and turns red if the issue or the evidence is missing. It tells you what to add, and it does not block the merge.

## From a proposal to a release

1. **Proposal.** Say what problem you want to solve, what already exists and which tasks you would do.
2. **Answer.** If it is accepted, the maintainer adds the `planned` label. Start the code only then.
3. **Plan.** Keep your tasks in `plan/`, in your clone.
4. **Pull request.** Link the issue and list the tasks done, each with its evidence.
5. **Review, merge and release** are up to the maintainer.

If you use an AI agent, open it in your clone and tell it what you want to do: [AGENTS.md](AGENTS.md) guides it through these steps. It runs on your own account and subscription. Without an agent, the steps are the same.

## Your plan

Git ignores `plan/`, so it stays on your computer. Create `plan/README.md`:

```md
# Plan

## Phases

| Phase | File | Content | Status |
|---|---|---|---|
| F1 | [01-contribution.md](01-contribution.md) | Your proposal in a few words | in progress |
```

and `plan/01-contribution.md`:

```md
# F1 — Title

**Goal**: one sentence.

## Backlog

| # | Task | Priority | Status |
|---|---|---|---|
| F1-01 | First task | P1 | to do |

## Acceptance criteria

- What must be true at the end.

## Done
```

Priorities go from `P0`, critical, to `P3`, low. When a task is done, set its status to `done` and add a line under «Done» with the evidence, for example: `` - **F1-01**: what you did, `npm run verify`: 120/120 ``. Then run, after `npm ci`:

```sh
node packages/mcp/src/server.ts check
```

The maintainer gives the phase its real number. The [plan format](guides/en/reference/plan-format.md) has the details.

## Set up

You need Git and the Node version in [`.nvmrc`](.nvmrc). Fork the repository, then:

```sh
git clone https://github.com/<your-name>/aigentrica.git
cd aigentrica
git switch develop
npm ci
npm run verify
```

`npm run verify` builds the panel and runs the type check, the linter and all the tests. While you work, run one test file at a time:

```sh
node --test packages/mcp/src/check.test.ts
```

To try your copy of the server without installing it, run its commands from the repository root:

```sh
node packages/mcp/src/server.ts list AISA
```

To use it in Claude Code, see [From a clone](guides/en/reference/installation.md#from-a-clone).

## Where things are

| Folder | What it holds |
|---|---|
| `agents/` | the instructions of every agent, in English and Italian. The server and the website read them from here |
| `packages/catalog/` | reads `agents/` and gives departments, agents and code names |
| `packages/mcp/` | the MCP server, its commands and the npm package |
| `packages/panel/` | the local panel |
| `guides/` | the documentation, in English and Italian |
| `learn/` | the lessons and the glossary |
| `starter/` | the files that `aigentrica-mcp init` copies into a new project |
| `examples/` | the test cases used to measure the agents |
| `installer/`, `scripts/` | the installer, and what builds and checks a release |

`packages/mcp/` may also hold copies of `agents/`, `guides/`, `learn/`, `starter/` and `examples/`, made when the package is built. Always change the ones at the root.

## Rules for a change

- **One topic per pull request**, as small as it can be. No unrelated clean-up.
- **English** for code, comments, tests and commit messages. Texts for users exist in English and Italian: change both. If you do not write one of the two, say so in the pull request.
- **A test for new behaviour**, and one for every bug you fix.
- **No new dependency** without an issue that agrees on it.
- **Only true statements.** No invented customers, results or reviews; no personal data, tokens or keys, not even in tests.
- **For an agent's file**, keep the title, the number and the headings: the catalog reads them and stops if they are missing. Library cards follow [LIBRARY.md](LIBRARY.md).
- **README.** `README.md` and `packages/mcp/README.md` are the same text, and so are the two Italian ones: change them together.

You can use AI tools, AIgentrica included. You remain responsible for what you send: read it and try it first.

The code rules are in [CONVENTIONS.md](CONVENTIONS.md). Where it mentions the panel, the website or the private repositories, it describes the maintainer's work: you do not need them to contribute.

## Send it

1. Start your branch from `develop` and open the pull request towards `develop`, not `main`.
2. Fill in the template. Beyond a small fix, link the issue and list the tasks done with their evidence.
3. GitHub runs `npm run verify` on Linux and Windows. On a first contribution the maintainer may have to start it.
4. The maintainer reviews it and can ask for changes. The decision to merge is always the maintainer's.
5. A merged change reaches npm with the next release, and the [CHANGELOG](packages/mcp/CHANGELOG.md) describes it.

By contributing, you agree that your work is released under the [MIT license](LICENSE) of the project.
