# Models and measurements

This page says which Claude model we recommend for each agent, how we chose it and how to repeat the measurement.

[Italiano](../../it/reference/models-and-measurements.md)

## Recommended models

**Codex CLI.** When the MCP client identifies itself as `codex-mcp-client`, the catalog and role prompts omit the measured Claude recommendations. Keep the model and reasoning effort selected in Codex. The measurements below apply to Claude only. Load the director and then each specialist with `agent` in the same session, passing the previous findings and open questions in `task`. This also works when Claude Code subagents are enabled for another client.

The server does not choose the model: your client does. For each agent, though, we recommend a model and an effort: the cheapest of five configurations (Fable 5.2 high, Opus 5.6 medium and low, Sonnet 5.6 medium, Haiku 5.5 medium) that, on the same test cases, finds as many defects as the best one, give or take one, with no more false findings and in the format the agent's text asks for.

| Agent | Recommended model | Effort | Cost per run | Compared with Opus medium |
|---|---|---|---|---|
| AIBPD-01 · ALDERAMIN, Director | Opus | medium | $1.50 | — |
| AIBPD-02 · PROCYON, Market Research | Sonnet | medium | $0.34 | −48% |
| AIBPD-03 · ALPHARD, Product Innovation | Sonnet | medium | $0.38 | not measured |
| AIBPD-04 · HAMAL, Product Manager | Haiku | medium | $0.03 | −96% |
| AIBPD-05 · ALGIEBA, Business Analyst | Haiku | medium | $0.02 | −97% |
| AIBPD-06 · DIPHDA, Business & Financial Analyst | Sonnet | medium | $0.47 | −52% |
| AIBPD-07 · MENKENT, Growth & Monetization | Haiku | medium | $0.05 | −94% |
| AIBPD-08 · MIRACH, Product Marketing | Haiku | medium | $0.02 | −97% |
| AIBPD-09 · ALPHERATZ, Sales & Revenue | Sonnet | medium | $0.31 | −45% |
| AIBPD-10 · RASALHAGUE, Business Development | Haiku | medium | $0.08 | −89% |
| AIBPD-11 · KOCHAB, Customer Success & Retention | Sonnet | medium | $0.36 | −48% |
| AIBPD-12 · DENEBOLA, Product Portfolio & Roadmap | Sonnet | medium | $0.36 | −50% |
| AICA-01 · VEGA, Director | Sonnet | medium | $0.62 | −46% |
| AICA-02 · RIGEL, Security Architect | Haiku | medium | $0.07 | −91% |
| AICA-03 · BETELGEUSE, Application Security | Haiku | medium | $0.04 | −95% |
| AICA-04 · ALNILAM, Cloud Security | Haiku | medium | $0.02 | −97% |
| AICA-05 · ALNITAK, Network Security | Haiku | medium | $0.06 | −93% |
| AICA-06 · MINTAKA, Identity & Access Management | Haiku | medium | $0.07 | −91% |
| AICA-07 · SAIPH, SOC & Threat Detection | Haiku | medium | $0.14 | −84% |
| AICA-08 · ELNATH, Incident Response & Forensics | Sonnet | medium | $0.48 | −43% |
| AICA-09 · WEZEN, Vulnerability Management | Haiku | medium | $0.08 | −91% |
| AICA-10 · SARGAS, Risk & Compliance Auditor | Sonnet | medium | $0.83 | −45% |
| AICA-11 · ATRIA, Penetration Testing | Sonnet | medium | $0.37 | −44% |
| AICA-12 · NUNKI, Security Awareness | Haiku | medium | $0.04 | −95% |
| AIPCA-01 · ARCTURUS, Director | Sonnet | medium | $0.49 | −47% |
| AIPCA-02 · ALIOTH, GDPR | Sonnet | medium | $0.32 | −48% |
| AIPCA-03 · DUBHE, Privacy Legal | Sonnet | medium | $0.56 | not measured |
| AIPCA-04 · ALKAID, DPIA & Risk Assessment | Sonnet | medium | $0.47 | −57% |
| AIPCA-05 · MIZAR, Privacy Security | Sonnet | medium | $0.36 | −56% |
| AIPCA-06 · MERAK, Data Governance & Retention | Haiku | medium | $0.05 | not measured |
| AIPCA-07 · ALCOR, Third-Party & Vendor Compliance | Sonnet | medium | $0.39 | −48% |
| AIPCA-08 · PHECDA, Data Subject Rights | Haiku | medium | $0.07 | −92% |
| AIPCA-09 · MEGREZ, Data Breach Response | Sonnet | medium | $0.46 | −53% |
| AIPCA-10 · THUBAN, Compliance Auditor | Sonnet | medium | $0.41 | −48% |
| AISA-01 · SIRIUS, Director | Fable | high | $4.17 | +266% |
| AISA-02 · ALTAIR, Architect | Sonnet | medium | $0.32 | −50% |
| AISA-03 · ALDEBARAN, Functional Analyst | Sonnet | medium | $0.34 | −57% |
| AISA-04 · ANTARES, Backend | Sonnet | medium | $0.36 | −59% |
| AISA-05 · SPICA, Frontend | Opus | low | $0.72 | −11% |
| AISA-06 · POLLUX, Full Stack | Sonnet | medium | $0.36 | −56% |
| AISA-07 · FOMALHAUT, Database | Sonnet | medium | $0.32 | −63% |
| AISA-08 · DENEB, QA | Sonnet | medium | $0.57 | not measured |
| AISA-09 · REGULUS, Application Security | Sonnet | medium | $0.35 | −46% |
| AISA-10 · CASTOR, DevOps | Sonnet | medium | $0.40 | −54% |
| AISA-11 · BELLATRIX, Performance | Sonnet | medium | $0.35 | −52% |
| AISA-12 · MIRFAK, Code Reviewer | Sonnet | medium | $0.39 | not measured |
| AIWDA-01 · CANOPUS, Director | Fable | high | $4.65 | +234% |
| AIWDA-02 · ACHERNAR, UX Researcher | Haiku | medium | $0.02 | −95% |
| AIWDA-03 · HADAR, UX Designer | Sonnet | medium | $0.38 | −51% |
| AIWDA-04 · ACRUX, Information Architect | Sonnet | medium | $0.41 | −49% |
| AIWDA-05 · MIMOSA, UI Designer | Haiku | medium | $0.03 | −95% |
| AIWDA-06 · ADHARA, Design System | Sonnet | medium | $0.44 | −47% |
| AIWDA-07 · SHAULA, Dashboard & Data Visualization | Sonnet | medium | $0.37 | −46% |
| AIWDA-08 · GACRUX, Accessibility | Sonnet | medium | $0.48 | −51% |
| AIWDA-09 · ALNAIR, Usability Auditor | Sonnet | medium | $0.37 | −53% |
| AIWDA-10 · AVIOR, UX Writer | Sonnet | medium | $0.40 | −47% |

The cost is the average of the runs on the agent's test case, in dollars at the API prices of 2026-12-24; for a director it is the whole department task, which is why it is higher. The projects are small: the figures compare the models, they do not predict your spending. The measurements (598 runs, 2026-12-24) are summarised in [`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#f144-every-role-on-five-configurations-2026-12-24).

The rows of AIBPD-03, 06 and 07, AICA-10, AIPCA-03 and 06, AISA-08 and 12, AIWDA-02 and 05 come from [72 runs of 2026-12-28](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#f160-ten-roles-again-eight-on-harder-cards-2026-12-28). Eight of these roles ran on harder cards, so their cost does not compare with the other rows. AIPCA-03 is an exception to the rule: Haiku holds in two runs out of three, but the other has four false findings, and in a legal role a false finding costs more than the difference.

- **Where you see it.** In `list_agents` and at the top of the agent's text ("Recommended model: Sonnet, medium effort…"). You choose the session model; the subagents of `init --subagents` already have it.
- **Subagents.** The subagents copied by [`init --subagents`](projects.md#new-project) into `.claude/agents/` already have `model:` and `effort:` set to the recommended ones. To change them, edit those lines (`fable`, `opus`, `sonnet`, `haiku` or `inherit`; `low`, `medium`, `high`, `xhigh` or `max`). Subagents copied by an earlier version keep the models they had.
- **Agents as subagents.** Off until you turn it on in Workspace › Common settings, for every project, or in the [settings of one project](configuration.md#settings-of-one-project). The director stays in the conversation, with its model; each specialist it chooses starts as a Claude Code subagent with its recommended model, one at a time, without asking you each time. Each subagent starts with its own context and uses your plan's limits. A specialist whose file is missing works in the conversation, as with the choice off. It works in Claude Code only.
- **Fable.** It is the most expensive model and, depending on your plan, it may have a limit of its own or use paid credits: check before starting the subagents of AISA-01 and AIWDA-01. With `model: opus` these two directors missed two or three more defects out of 33 and 61.
- **Session.** In Claude Code you change the session's model with `/model`.
- **Review.** The departments' rules ask an agent on a smaller model to propose a review on Opus or Fable when it finds a P0 or P1 finding or is unsure.

## Measuring an agent

The recommended models come from our measurements. With `eval` you can repeat them in your environment (client, model, effort) on five test cases in the package, one per department: `aibpd-turnio`, `aica-order-portal`, `aipca-language-school`, `aisa-warehouse-manager` and `aiwda-turnio-dashboard`. The method is the one of our measurements ([`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#measuring-with-eval)), in three steps. Ask the model, for example: "Measure AISA-04 with AIgentrica's eval tool, on Sonnet".

1. `start` makes a fresh copy of the case's project in a temporary folder, whose name says nothing about the model, and returns the agent's text with the task of the case, for a new subagent with the model and effort to measure.
2. `submit` reads the subagent's report (findings in JSON with `file` and `where`), matches the findings to the expected defects by file and anchor, without a model, and returns the task of a blind evaluator: the anonymous report (also with neutral finding ids), the case card and the candidates.
3. `judge` reads the evaluator's verdicts and counts found, missed, false findings and valid extras, with our threshold: at least the defects of the reference minus one and no more false findings, where the reference is the best configuration we measured for that agent, on the counts in `examples/cases/references.json`. The result is saved in `~/.aigentrica/eval/`, one JSON per run, and the [panel](../local-panel.md) shows it under «Measurements».

The evaluator runs on your client's model: the server calls no model and sends nothing. Client, model, effort and tokens are the ones you declare. The same report with the same verdicts always gives the same counts. From the terminal the steps take files:

```sh
aigentrica-mcp eval start aisa-warehouse-manager AISA-04
aigentrica-mcp eval submit aisa-warehouse-manager AISA-04 report.md
aigentrica-mcp eval judge aisa-warehouse-manager AISA-04 report.md verdicts.json --model sonnet
```

The exit code is 1 if the report or the verdicts cannot be used, 2 for wrong arguments.

### With and without AIgentrica

The same case can be run on the same model without the agent's text, to see what the text adds: these are the two arms of the comparison, `with` and `without`. Ask, for example: "Measure AISA-04 with and without AIgentrica, on Sonnet, two runs each". From the terminal add `--arm without` to all three steps:

```sh
aigentrica-mcp eval start aisa-warehouse-manager AISA-04 --arm without
```

`start` then gives only the task of the case and the report format, and the subagent does not use AIgentrica. The evaluator is not told which arm it is reading. `judge` applies no threshold to this arm, because the threshold measures the agent's text. The panel compares the two arms per case, agent, model, effort, package version and language: won if every run with the text beats every run without it (more defects or, with as many, fewer false findings), lost if the opposite, tied otherwise, with the extra tokens; with fewer than two runs in an arm the outcome is «too few runs». It does not apply to `orchestration-newsletter`.

### Two more measurements

- **A department's team.** With the department's director as `agent` (for example `AISA-01` on `aisa-warehouse-manager`; every case has one) the subagent gets a single department task and works as the director: it chooses the specialists and loads them with `agent`. The report lists the agents loaded and, on every finding, the agent that found it; the evaluator judges it against all the tables of the card, and the result adds the team and, for each agent, the defects it found and its false findings.
- **Orchestration.** `eval start orchestration-newsletter` gives the request to try in a new project; `judge` with `session` (the Claude Code session file, a `.jsonl` in `~/.claude/projects/`) counts criteria C1–C6 from the tool calls alone, without reading the texts, and takes C7, the panel, as you declare it (`panel`). It holds if all seven pass. From the terminal: `eval judge orchestration-newsletter session.jsonl --panel`.

The cases are public and may end up in a model's training data: a result is an indication, not a certification.

---

The other reference pages are listed in the [README](../../../README.md#documentation).
