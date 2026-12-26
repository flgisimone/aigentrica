# AIgentrica

[![AIgentrica MCP on mcprush](https://mcprush.com/badge/aigentrica-mcp/compact.svg)](https://mcprush.com/to/aigentrica-mcp?ref=badge)

[Italiano](README.it.md)

**AIgentrica is an MCP server with AI agents organised in departments, for use in your projects.** Each department covers one area of expertise and each agent has a precise role, a working method and declared limits.

This repository contains:

1. **The MCP server** `@aigentrica/mcp`: the agents, usable as tools in any project (Claude Code or another MCP client), without copying their prompts by hand. It is installed once per computer with `npx -y @aigentrica/mcp@2.20.0 install` and from 2.13.0 updates by itself (see [packages/mcp/README.md](packages/mcp/README.md)). Whoever does not use the terminal downloads the installer for Mac or Windows from [aigentrica.it/en/download](https://aigentrica.it/en/download).
2. **The catalogue**: the role files in [`agents/`](agents/) and the `packages/catalog` package that reads them. The website https://aigentrica.it presents the agents from this catalogue.

The website and the MCP server read the **same source**: the Markdown files in [`agents/`](agents/). A role is edited in one place and changes in both. Since F17 the website code lives in a private repository that reads the catalogue from `@aigentrica/mcp/catalog`: an edited role reaches the website with the next package version.

## Departments

| Code | Department | What it does | Folder |
|---|---|---|---|
| **AIBPD** | AI Business & Product Development | goals, requirements, priorities, roadmap, business case, market | [`agents/ai_business_product_development_agency/`](agents/ai_business_product_development_agency/) |
| **AICA** | AI Cybersecurity | threat model, configuration, access, vulnerabilities, incident response | [`agents/ai_cybersecurity_agency/`](agents/ai_cybersecurity_agency/) |
| **AIPCA** | AI Privacy & Compliance | GDPR, legal bases, retention, vendors, DPIA | [`agents/ai_privacy_compliance_agency/`](agents/ai_privacy_compliance_agency/) |
| **AISA** | AI Software | analysis, architecture, development, testing, application security, code review | [`agents/ai_software_agency/`](agents/ai_software_agency/) |
| **AIWDA** | AI Web Design | UX research, UI, information architecture, design system, accessibility, copy | [`agents/ai_web_design_agency/`](agents/ai_web_design_agency/) |

Every agent has a **star code name**: the department code, the number of its role file and a star, for example `AISA-02 · ALTAIR` for the Senior Software Architect. Number 01 of each department is the director.

AIgentrica has no people, clients or success stories, and the website does not make any up.

The role files, the libraries and the MCP server exist in English and in Italian (F32; English files in each agency's `en/` folder); the website is bilingual too (F33).

## Structure

```
aigentrica/
├── agents/              # the roles: the single source of content (one .md per agent, 00-common-rules.md per department, biblioteca/ and sources.json)
├── packages/catalog/    # TypeScript: reads agents/ and returns typed departments and agents, with code names
├── packages/mcp/        # the agents' MCP server (stdio), npm package @aigentrica/mcp with the ./catalog export: see packages/mcp/README.md
├── learn/               # the «Impara» lessons and glossary, in Italian and English
├── starter/             # the project template init copies
├── scripts/             # command-line tools: stats, agent-text, study (library watcher)
├── .claude/agents/      # the same roles as Claude Code subagents, for working on this repository
└── AGENTS.md, CONVENTIONS.md, CLAUDE.md, LIBRARY.md   # working rules and library format (in Italian)
```

The plan (`plan/`), audits (`audit/`) and working documents (`docs/`) moved to a private repository in F56 (the website's, then from F149 a repository of their own); up to F55 they remain in this repository's history.

The departments serve twice: they are the **content** of the product and also the **team** the project is developed with in Claude Code (the active departments are listed in [AGENTS.md](AGENTS.md)).

## Status

Phases F0–F48 are complete (F44: small and medium open findings of F37–F42, with the `reminder` command, goes out with 0.16.0); the full list, with what each one did, is in [README.it.md](README.it.md#stato). F34 (agents orchestrated from the MCP server one at a time, director first, subagents only with `init --subagents` and shown in the panel) is complete and released with 0.10.0. F35 (projects already under way with `init --existing`, the panel without an error when the plan is missing, one phase per session) is complete and released with 0.11.0. F36 (animated hero on the website, the library and `report` on the website, README and documents aligned with the positioning) is complete and released with 0.11.1. F37 (model measurement, first wave: 14 cyber, privacy and software specialists, a smaller recommended model for 12 of them) is complete and goes out with 0.12.0. F38 (website only: agent ratings in a circle with comments at the bottom, usage charts in tabs, the install page laid out like documentation) is complete. F39 (a reminder to load an agent on every request, a panel notice when `plan/` changes without agents, what stays on your computer) is complete and goes out with 0.13.0. F40 (a context baseline: bytes per component of every agent's text with `agent-text --sizes`, the orchestration flow, the quality threshold for F41; what the server does without a model and what stays with the client) is complete. F41 (common rules and library index once per department, `full_rules` to get them back, short handovers; about 55% less for each specialist of a department already loaded, same quality on the test cases) is complete and goes out with 0.14.0. F42 (deterministic validation: `check`, as a tool, a command for CI and in the panel, checks the format of `plan/` and `audit/` and reports three kinds of contradiction with both locations, without models; `report` warns when a handover is incomplete) is complete and goes out with 0.15.0. F45 (a measurement before Code Mode: `npm run tool-chains` counts chains of AIgentrica tool calls and intermediate bytes in Claude Code sessions; below the threshold, so Code Mode stays deferred and an OpenAI package is out) is complete. F46 (local panel UI and UX: notices in one area with an action, the Session with what needs attention at the top, plan progress, a priority filter, usage in tabs, accessibility; the right open phase with «completed (…)») is complete and goes out with 0.17.0. F54 (the new name AIgentrica and the domain https://aigentrica.it; the package is `@aigentrica/mcp` from 1.0.0, formerly `@agentrica/mcp`, now deprecated) is complete and released with 1.0.0. F55 (the website's interface for the AIgentrica brand, same palette: the tagline «AI agents with a method. The decisions stay yours.», the wordmark with a cyan I and the «AI» mark, a constellation hero whose text fills as you scroll, a reordered home page) is complete. F56 (the plan, audits and working documents moved with their history to the website's private repository; the library format in `LIBRARY.md`; mcprush badges on `aigentrica-mcp`) is complete. F58 (findings of F54 and F55, website touch-ups, shorter server instructions and a read-only CLI: `list`, `agent`, `library`) is complete and released with 1.1.0. F59 (the public repository in English: code, documents, test cases and CI, one folder per language for the localized content, the measurement archive moved to the private repository with an English summary in `examples/README.md`, a language check in `verify`) is complete and released with 1.2.0. F60 (the `eval` tool and command: an agent measured on five test cases of the package, one per department, with matching without a model, a blind evaluator on the client's model and the F24 threshold, results in the panel) is complete and released with 1.3.0. F61 (a comparison between models from the community: `share_usage` with `what: "measurements"` sends the eval results, with closed lists for model, effort and client, after the preview and confirmation; the website shows them in `/measurements` and on the agent pages, from 10 sends and 3 results per configuration; the `@aigentrica/mcp/eval` export) is complete and released with 1.4.0. F62 (measuring a department's team with `eval`: the director's single task on two cases, coverage on the union of the defect tables, the orchestration case from the Claude Code session file; the base showed no specialist that is not needed, so the team proposed by the server stays deferred) is complete and goes out with 1.5.0. F63 (challenges between agents: an agent challenges another agent's finding with evidence, inside the finding, by a common rule of the five departments; the director proposes the outcome and the user confirms; `check` reports a closed finding with an open challenge) is complete and goes out with 1.6.0. F65 (a support folder: `init <folder> --for <code>` creates a folder next to the code with only the method, a git repository of its own, writing nothing in the code; `aigentrica.json` with the code path, server instructions and a panel with the git of both repositories) is complete and goes out with 1.7.0.

## Getting started

Requirements: Node (version in `.nvmrc`) and npm.

```sh
npm ci
npm run verify    # typecheck, lint, tests: before every commit
npm run stats     # npm downloads of @aigentrica/mcp and GitHub stars
```

## How we work

The working method is the same one `aigentrica-mcp init` brings to new projects (see [packages/mcp/README.md](packages/mcp/README.md)):

- **one phase at a time**: a file in `plan/` with a backlog (tasks `FN-NN` with priority `P0`–`P3`) and acceptance criteria confirmed by the user, a `fase/fN-name` branch from `develop`, closed with the procedure in [CONVENTIONS §13.7](CONVENTIONS.md); the method is in [CONVENTIONS §2.6](CONVENTIONS.md);
- **departments on demand**: roles are a way of working, subagents start only for audits;
- **every final decision is confirmed by the user**, commits and pushes included.

To resume work in Claude Code: open the website's repository, read `plan/README.md` and the file of the current phase.

## License

MIT, see [LICENSE](LICENSE).
