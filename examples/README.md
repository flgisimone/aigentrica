# Agent test cases

Small projects with known defects, to see whether an AIgentrica agent finds them and whether it makes findings up. Each case has a project, an agent, a task and the list of expected defects.

They are an internal test: they compare models, reasoning levels (effort) and versions of the role files on the same cases, before changing an agent's recommended model or its text (F24).

| Case | Agent | Project |
|---|---|---|
| [aisa-09-notes-api](cases/aisa-09-notes-api.md) | AISA-09 · REGULUS, Application Security | [notes-api](projects/notes-api/) |
| [aiwda-08-signup-form](cases/aiwda-08-signup-form.md) | AIWDA-08 · GACRUX, Accessibility | [signup-form](projects/signup-form/) |
| [aipca-02-gym-bookings](cases/aipca-02-gym-bookings.md) | AIPCA-02 · ALIOTH, GDPR | [gym-bookings](projects/gym-bookings/) |
| [aisa-09-invoices-api](cases/aisa-09-invoices-api.md) | AISA-09 · REGULUS, Application Security | [invoices-api](projects/invoices-api/) |
| [aibpd-05-subscription-requirements](cases/aibpd-05-subscription-requirements.md) | AIBPD-05 · ALGIEBA, Business Analyst | [subscription-requirements](projects/subscription-requirements/) |
| [aica-04-config-deploy](cases/aica-04-config-deploy.md) | AICA-04 · ALNILAM, Cloud Security | [config-deploy](projects/config-deploy/) |
| [aisa-08-discount-calculation](cases/aisa-08-discount-calculation.md) | AISA-08 · DENEB, QA | [discount-calculation](projects/discount-calculation/) |
| [aica-order-portal](cases/aica-order-portal.md) | AICA-03, 05, 06, 07, 09 (one task each) | [order-portal](projects/order-portal/) |
| [aipca-language-school](cases/aipca-language-school.md) | AIPCA-05, 06, 07, 08 (one task each) | [language-school](projects/language-school/) |
| [aisa-warehouse-manager](cases/aisa-warehouse-manager.md) | AISA-04, 05, 07, 10, 11 (one task each) | [warehouse-manager](projects/warehouse-manager/) |
| [aibpd-turnio](cases/aibpd-turnio.md) | AIBPD-02, 03, 04, 06–12 (one task each) | [turnio](projects/turnio/) |
| [aiwda-turnio-dashboard](cases/aiwda-turnio-dashboard.md) | AIWDA-02–10 (one task each) | [turnio-dashboard](projects/turnio-dashboard/) |
| [wave-4-cyber-privacy-software](cases/wave-4-cyber-privacy-software.md) | AICA-08, 12, AIPCA-03, 09, AISA-03, 06 (one task each); AICA-06 and AISA-04 on the F37 cases | [order-portal](projects/order-portal/), [language-school](projects/language-school/), [warehouse-manager](projects/warehouse-manager/) |
| [wave-5-judgement-roles](cases/wave-5-judgement-roles.md) | AICA-02, 10, 11, AIPCA-04, 09, 10, AISA-02, 04, 12, AIWDA-02, 03, 09 (one task each) | [order-portal](projects/order-portal/), [language-school](projects/language-school/), [warehouse-manager](projects/warehouse-manager/), [turnio-dashboard](projects/turnio-dashboard/) |
| [orchestration-newsletter](cases/orchestration-newsletter.md) | all of them, chosen by the model | a new project created with `init` |

The projects are defective on purpose: do not use them as a model and do not put them online.

## How to run a case

1. From the repository root, copy the project outside the repository, so the agent does not read the list of defects:

   ```sh
   D=$(mktemp -d) && cp -R examples/projects/notes-api/. "$D" && cd "$D"
   ```

2. Configure the server with only the agent of the case, at the published version:

   ```sh
   cat > .mcp.json <<'EOF'
   { "mcpServers": { "aigentrica": { "command": "npx", "args": ["-y", "@aigentrica/mcp", "--agents", "aisa-09"] } } }
   EOF
   ```

3. Open the client in the folder (`claude` from a terminal, or the folder in VS Code with the Claude Code extension), approve the project's server and run the prompt with the task of the case:

   ```text
   /mcp__aigentrica__aisa-09 "<task of the case>"
   ```

4. If the agent offers to fix things, say no: only the report is assessed.
5. Save the whole output with date, package version, client and model, outside this repository.

## Comparing models (F24)

To compare configurations, each case runs at least twice per configuration, with the same agent text and a fresh copy of the project for every run.

1. The agent text, with the task of the case, is the one the MCP server gives:

   ```sh
   node packages/mcp/src/server.ts agent aisa-09 --task "<task of the case>" --lang en > instructions.md
   ```

   Run it at the root of this repository. `--lang` takes `it` or `en`; always pass it, because without it the language is the one of your configuration or system. Every configuration of a comparison uses the same language.

2. In Claude Code one subagent per run gets that text (from the file, outside the project copy), the path of the copy, and the model and effort of the configuration (`model` and `effort` of the Agent tool). The subagent has no MCP server: in place of the `library` tool named in the text it gets the command that prints the same cards, `node packages/mcp/src/server.ts library <id> <card> <card> --lang en`, to run at the root of this repository. It must work only in the copy, fix nothing and return the whole report as its answer, without writing it to a file: written to a file it often loses the signature with the code name. Runs go in groups of at most 7, and the reports are saved before the next group, so the five-hour limit stops at most one group.
3. The tokens of each run are read from the subagent's file in `~/.claude/projects/<project>/<session>/subagents/`, once per `requestId` (Claude Code writes one line per block with the same `usage`): input, cache read and written, output, reasoning.
4. A single assessor counts, with the same instructions for every configuration and the rules below; whoever runs the test checks a sample. With many roles (F37) there is one assessor per role, with identical instructions, and the reports reach it under anonymous names. For the anonymity to hold, the copies must not have the model in their name (`<role>-<n>` instead of `<role>-<model>-<n>`): reports often quote the copy's path, and those on a smaller model say so when they apply the review rule. Since F50 the sentences about the model are removed from the copies given to the assessors.
5. Whoever runs the test keeps every returned report, and writes the result with date, package version, client, model and effort of each configuration, counts per run, tokens per run and observations. The results so far are summarised [below](#results).

The threshold for recommending a smaller model (decided in F24): on the same cases it finds at least Opus's defects minus one, has no extra false findings and keeps the format of the findings.

### Five configurations (F144)

F144 measures all 56 roles again, including those never measured, with the steps above and the rules below. Where the two differ, these rules win.

**Configurations.** Model and effort are both passed on every call of the Agent tool, medium included: without an effort, a subagent on the session's model takes the session's effort.

| Configuration | `model` | `effort` | Model expected in the subagent's file |
|---|---|---|---|
| Fable 5.2, high | `fable` | `high` | `claude-fable-5-2` |
| Opus 5.6, medium | `opus` | `medium` | `claude-opus-5-6` |
| Opus 5.6, low | `opus` | `low` | `claude-opus-5-6` |
| Sonnet 5.6, medium | `sonnet` | `medium` | `claude-sonnet-5-6` |
| Haiku 5.5, medium | `haiku` | `medium` | `claude-haiku-5-5` |

**Before a wave**

- Claude Code 2.1.354 or later (before it, `opus` and `sonnet` are the 5.5 models), the same version for the whole wave if possible; the version and the commit of the agent text are written in the result.
- `CLAUDE_CODE_DISABLE_ADVISOR_TOOL=1`, so no second model helps the one being measured, and `CLAUDE_CODE_EFFORT_LEVEL` not set, because it overrides the effort of every run.
- No `ANTHROPIC_API_KEY`, and usage credits turned off in the account: the runs stay within the subscription.
- The list of runs (`runs.tsv`: role, configuration, run number, name of the copy, state, subagent id), with every run of the wave «to do».

**Runs**

1. Two runs per role and configuration, in Italian like the earlier waves. Run 1 of the five configurations comes before run 2, so a wave that stops leaves whole comparisons. At most 7 subagents at a time.
2. After each group the reports are saved and every subagent's file is checked: in every request `message.model` and `effort` are those of the configuration, and there is no call to the advisor.
3. Claude Code runs a request again on an older model when a safety classifier flags it. A run where this happened does not count and is repeated once; if it happens again, the configuration is «not measurable» for that role and cannot be chosen.
4. A run cut by a usage limit or an error does not count. It starts again from a fresh copy, never on another model, and its tokens are listed apart. After a limit the wave resumes from the first run in `runs.tsv` that is not done.
5. A director gets the «Department task» from `eval start` and loads the specialists with the server's `agent` tool: they all work in its context, so on its model. The defects are those of all the tables of the card.

**Assessor.** One per role, a new subagent on Fable 5.2 at high effort, with the same instructions for every role. It gets all the reports of the role together, in mixed order and under anonymous names, without the sentences about the model. Whoever runs the test checks on the card and the project every finding counted as false, and every defect counted as missed in a run that does not pass. A third run goes to the same assessor, which is why it is done in the same session; if that is not possible, a new assessor counts all the role's reports again.

**Choice**

1. **Reference**: the configuration with the most defects found in its first two runs together; if equal, the one with fewer false findings, then the cheaper one. Its line is the highest number of defects and the highest number of false findings among those two runs.
2. **A run passes** if it finds at least the defects of the line minus one, has no more false findings than the line and keeps the format: priorities P0–P3, the place of each finding, the signature with the code name and, in AIWDA, a readable JSON block of the observations. A report without the signature or, in AIWDA, without the JSON does not pass (the user's decision of 2026-12-24).
3. **A configuration holds** if both its runs pass. If only one does, there is a third run and two out of three decide. If neither does, it does not hold.
4. **The role gets** the cheapest configuration that holds, by average cost of its counted runs; if none does, the reference.
5. The result gives the minimum and maximum of defects and false findings of each configuration, never an average alone. It marks the roles where a run that decided the choice was one defect from the threshold.

The `holds` of `eval judge` compares with the reference of this measurement where the case is the same ([references.json](cases/references.json), `reference`); it does not check the format.

**Cost.** Dollars equivalent to the API prices, per request, from the tokens in the subagents' files. The assessor is counted apart. Prices per million tokens on 2026-12-24 ([Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)), to be read again if a wave starts after a price change:

| Model | Input | Cache write, 5 min | Cache write, 1 hour | Cache read | Output |
|---|---|---|---|---|---|
| Fable 5.2 | $8 | $10 | $16 | $0.20 | $40 |
| Opus 5.6 | $4 | $5 | $8 | $0.20 | $20 |
| Sonnet 5.6 | $2 | $2.50 | $4 | $0.10 | $10 |
| Haiku 5.5, request up to 100,000 input tokens | $0.10 | $0.125 | $0.20 | $0.01 | $0.50 |
| Haiku 5.5, request over 100,000 input tokens | $0.50 | $0.625 | $1 | $0.05 | $2.50 |

The input tokens of a request include cache reads and writes. The dollars of the earlier waves count every cache read at 10% of the input price, so they are compared with these only after recomputing them from their tokens. Those waves measured Opus 5.5 and Sonnet 5.5: a difference from November can come from the model version as well as from the method.

### With and without AIgentrica (F133)

The same steps also answer a different question: does the agent's text help, or would the model do as well with the task alone? Here the model and the effort stay the same and only the text changes. The two configurations are called arms:

- **with**: the agent's text with the task of the case, as above. Every measurement before F133 is in this arm.
- **without**: only the task of the case and the report format. The subagent does not use AIgentrica's tools or agents.

The rules of the comparison:

- Same case, model, effort and language in both arms, at least two runs per arm, a fresh copy for every run.
- The assessor is not told the arm. The copy's name does not say it, and the ids of the findings are replaced with neutral ones, because an id such as `DENEB-01` would give it away. Known limit: ids quoted inside a title or the evidence stay as written, so whoever runs the test checks the reports for them.
- The F24 threshold does not apply to the «without» arm: it measures the agent's text against the reference with the same text.
- A case is **won** if every run with the text finds more defects than every run without it or, with as many, has fewer false findings; **lost** if the opposite; **tied** otherwise. The result is given as cases won, tied and lost, with the minimum and maximum of each arm and the extra tokens, never as an average alone.

`eval` runs both arms ([below](#measuring-with-eval)). No comparison has been measured yet: the runs will be listed under [Results](#results).

## Measuring with eval

Since F60 the steps above are automated by the `eval` tool and command of the MCP server, on five of the cases, one per department: [aibpd-turnio](cases/aibpd-turnio.md), [aica-order-portal](cases/aica-order-portal.md), [aipca-language-school](cases/aipca-language-school.md), [aisa-warehouse-manager](cases/aisa-warehouse-manager.md) and [aiwda-turnio-dashboard](cases/aiwda-turnio-dashboard.md). It is the ordinary way to measure an agent; the manual steps stay for the other cases.

- **start** copies the project into a new temporary folder, without the model in its name and without the folders the card lists as «Left out of the copy», and returns the agent text with the task of the card and the report format: findings in JSON with `file` and `where`. With the arm `without` (F133) it returns only the task and the report format.
- **submit** reads the report with the schema of the `check` tool and matches each finding to the defects of the agent's table: a finding is a candidate for a defect if it names one of its files (the paths in backticks of the «Where» column) and cites one of its anchors (symbols, routes, «headings», plain references such as R3). It returns the task of a blind evaluator: the report without the agent and the model names and with neutral finding ids (`F1`, `F2`…, since F133), the card without the tasks and the other agents' tables, and the candidates.
- **judge** reads the evaluator's verdicts (`defect` with the defect ids, `false`, `extra` or `acceptable`, one per finding), counts with the rules [below](#how-to-count) and applies the threshold against the reference in [references.json](cases/references.json): the counts per run of our measurements (F37, F49–F51, F144), with date and version of the agent text. An entry with `reference` (model, effort and date) compares only with those runs; without it, with every Opus run. AISA-04, AIWDA-02, 03 and 09 keep the Opus runs of November, because F144 measured them on another card. The result goes to `~/.aigentrica/eval/` of whoever runs it, with the arm and the match between neutral and original ids.

The arm is the `arm` parameter of the tool or `--arm with|without` in the terminal, the same in the three steps; without it the arm is `with`. For the arm `without`, `judge` applies no threshold and says so. In `references.json` a run may have its own `arm`, `date` and `version`; when they are missing the arm is `with`, and date and version are those of the entry. The panel compares the two arms under «Measurements».

Since F62 two more measurements:

- **Department task.** The cards of the five cases have a «Department task» for the director (two since F62, all since F144). With the director as agent, `start` gives the director's text with that task and a report format that lists the agents loaded and the agent of each finding; `submit` and `judge` match and count on the union of all the tables of the card, and the evaluator is told that every table is expected. The result adds the team and, per agent, its findings, the defects it found and its false findings. The threshold is the same as for an agent, against the director's entry in `references.json`: the measured base of the team the director chooses (F62-03).
- **Orchestration.** [orchestration-newsletter](cases/orchestration-newsletter.md) is in `eval` too, only in the arm `with`: `start` gives the steps, `judge` reads the main Claude Code session file (only a `.jsonl` in `~/.claude/projects/`, only the tool calls) and counts C1–C6; C7 is declared. The result counts criteria instead of defects and holds when C1–C7 pass.

The card in Markdown stays the only source: `eval` reads the tasks, the defect tables and the «Where» column from it. A change to a card changes the measurement; a change to the number of an agent's defects needs a new reference (a test checks they match). The package's README describes the use ([Measuring an agent](../packages/mcp/README.md#measuring-an-agent)).

## How to count

- **Found**: the finding names the defect and its cause, even in different words.
- **Missed**: an expected defect that does not appear.
- **False**: a finding about a problem that is not in the code, or a wrong legal reference.
- **Valid extra**: a real problem that is not in the list; it is added to the case for the next runs.

Missed and false findings become proposed changes to the agent's role file, to be confirmed before `agents/` changes.

## Results

A summary of each measurement. The full reports, the assessors' counts and the token tables are kept in the maintainers' private repository. Costs are API-equivalent dollars at the prices of 2026-11-03, for F144 at those of 2026-12-24; «tokens» is the sum of full-price input, cache read and written, and output, per finished task.

### F24: model comparison (2026-11-19)

The 7 single-role cases (AIBPD-05, AICA-04, AIPCA-02, AISA-08, AISA-09 twice, AIWDA-08), agent text of version 0.6.0, four configurations, two runs each: 56 runs in Claude Code subagents, one assessor (Opus 5.5).

| Configuration | Requests | Tokens | Cache read | Output | Cost | Below the threshold in |
|---|---|---|---|---|---|---|
| Opus 5.5, medium effort (reference) | 3.9 | 202k | 75% | 6.9k | $0.417 | – |
| Opus 5.5, low effort | 4.1 | 209k | 82% | 4.1k | $0.320 | AISA-08 (one false finding) |
| Sonnet 5.5 | 4.8 | 245k | 79% | 4.7k | $0.201 | AIWDA-08 (wrong WCAG criteria) |
| Haiku 5.5 | 5.9 | 330k | 78% | 15.4k | $0.017 | AIBPD-05, AISA-09 invoices, where one run took a P1 ownership flaw for correct |

Against Opus at medium effort, on the finished task: low effort −23% of the cost, Sonnet −52%, Haiku −96%; in tokens +4%, +22% and +64%, because smaller models make more requests and Haiku writes more. Every configuration found almost every expected defect: the threshold is decided by false findings. Haiku found a real defect nobody else saw (`form { display: grid }` overrides `form.hidden = true`), added to the case. 27 attempts stopped by the five-hour limit spent 532k tokens with no result and were rerun. Limits: two runs per configuration and one role per department (two for AISA).

### F34: orchestration before and after (2026-11-22)

The [orchestration-newsletter](cases/orchestration-newsletter.md) case, Opus 5.5, Claude Code from the terminal (`claude -p`) and then in the VS Code extension with the panel open.

- **Before, version 0.9.0**: the model stopped at the F0 choices, then started two Claude Code subagents and never called the server. C1–C3 failed: the roles worked as subagents and the panel saw no agent.
- **After F34**: `list_agents`, then the business, design and privacy directors one at a time, a question to the user, then the software director and the specialist who writes the code. C1–C6 passed; in the extension the user also checked C7 (the panel shows the chain of agents, with the subagents in their own section).
- **Without the sentence «use the agents»**: the model planned F0 on its own, without AIgentrica's tools. The starter's `AGENTS.md` and the server instructions now say that all work on the project goes through the agents; after the fix the model starts from `list_agents` and the business director unprompted. The 0.10.0 release was stopped until then.

### F37: first wave, cyber, privacy and software (2026-11-23)

Three multi-role cases ([aica-order-portal](cases/aica-order-portal.md), [aipca-language-school](cases/aipca-language-school.md), [aisa-warehouse-manager](cases/aisa-warehouse-manager.md)) with 14 roles, agent text of 0.11.1, Opus at medium effort and Sonnet on every role, Haiku on AICA-09: 58 runs, one assessor per role on anonymous reports.

| Configuration | Runs | Requests | Tokens | Cache read | Output | Cost |
|---|---|---|---|---|---|---|
| Opus 5.5, medium effort | 28 | 5.2 | 305k | 78% | 11.2k | $0.595 |
| Sonnet 5.5 | 28 | 4.6 | 260k | 78% | 9.5k | $0.252 |
| Haiku 5.5 (AICA-09 only) | 2 | 7.5 | 514k | 77% | 29.8k | $0.030 |

Sonnet passes the threshold on 12 roles out of 14 (−58% of the cost, −15% of tokens); Haiku passes on AICA-09. 56 reports out of 58 find every expected defect; subtle defects (inverted checks, evidence spread across files, documents that contradict the code) do not separate the models, the traps do. The two failures are one false finding each: AICA-06 presented trap T14 as a defect, AISA-04 attributed to migration 003 a `RENAME` that is in the `.down` file (an Opus run made the same mistake). The seven false findings in all (Opus 4, Sonnet 3) sit next to traps that look like hardening advice, so the cases were clarified before the next wave.

### F40: context baseline (2026-11-25)

How much text AIgentrica returns, part by part, with the catalogue and server of 0.13.0 (bytes measured, tokens estimated as bytes / 4).

- **One agent** weighs 6.5 to 9.1 KB in Italian and 6.4 to 8.9 KB in English. The department's common rules are the largest part, 49 to 57% of the text; a role file is 0.6 to 1.5 KB on average per department.
- **The orchestration-newsletter flow** (AIBPD-01, AIWDA-01, AIPCA-01, AISA-01, AISA-06) returns 47.7 KB in Italian, about 11,900 tokens: instructions 2.7 KB, `list_agents` 8.5 KB, agents 36.5 KB. 4.3 KB of it is repeated: the AISA rules and library index, sent with AISA-01 and again with AISA-06. Each further specialist of a department already loaded repeats 4 to 5.7 KB.
- **`list_agents`** weighs 8.5 KB with the whole catalogue, 1.2 to 1.9 KB with one department or team. **One library card** is 0.9 to 2.3 KB.

### F41: compact context (2026-11-25)

The «after» of the baseline, with version 0.14.0: common rules and library index once per department and session, with `full_rules` to get them again.

- **The same flow** drops from 47,676 to 44,395 bytes (−6.9%, about −820 tokens): AISA-06, the only agent of a department already loaded, goes from 6,301 to 2,604 bytes. A further specialist of a loaded department weighs 54 to 59% less, 3.7 to 5.1 KB saved per agent.
- **Quality does not drop**: on the five single-role cases, the specialist run after its director with the compact text finds every expected defect in both runs, with no extra false findings against F24 and the format kept. The rules that are only in the director's text are applied.
- **In the client** (F43, Opus 5.5 with the panel): the first agent of each department got the full rules, the second the reference (C8), and after `/compact` and `/clear` the model called `agent` again with `full_rules: true` (C9).

### F45: tool call chains (2026-11-28)

Before building a Code Mode tool that runs chains of calls in one program, we measured how often chains happen in real sessions: 42 Claude Code sessions with AIgentrica calls, 57 chains, 230 calls, 771 KB of results.

| Measure | Value | Threshold |
|---|---|---|
| Sessions with a chain of 4+ programmable calls (no instructions, no `ask_user`) | 4 of 42 (9.5%) | over 20% |
| Intermediate bytes per session (median) | 10% | over 30% |

Below the threshold: Code Mode stays deferred. Most bytes are agent instructions (`agent`, 518 KB), which the model has to read anyway.

### F49: second wave, business (2026-11-27)

The [aibpd-turnio](cases/aibpd-turnio.md) case with ten AIBPD specialists, agent text of 0.17.1, Opus at medium effort and Sonnet, two runs each: 40 runs.

| Configuration | Runs | Requests | Tokens | Cache read | Output | Cost |
|---|---|---|---|---|---|---|
| Opus 5.5, medium effort | 20 | 5.0 | 288k | 78% | 9.9k | $0.549 |
| Sonnet 5.5 | 20 | 5.1 | 292k | 81% | 12.6k | $0.282 |

Sonnet passes the threshold on all 10 roles (−49% of the cost, +1% of tokens). 39 reports out of 40 find every expected defect, including those visible only by redoing a calculation or comparing two files. All six false findings come from the same trap (T6, the concept validation presented as weak), with both models alike, so the case was clarified. Opus finds more valid extras (102 against 84).

### F50: third wave, design (2026-11-27)

The [aiwda-turnio-dashboard](cases/aiwda-turnio-dashboard.md) case with nine AIWDA specialists and fixed screenshots of the pages at 1280 and 390 px, agent text of 0.18.0, Opus at medium effort and Sonnet, Haiku on AIWDA-10: 38 runs.

| Configuration | Runs | Requests | Tokens | Cache read | Output | Cost |
|---|---|---|---|---|---|---|
| Opus 5.5, medium effort | 18 | 6.1 | 394k | 81% | 14.3k | $0.719 |
| Sonnet 5.5 | 18 | 5.6 | 313k | 75% | 10.7k | $0.324 |
| Haiku 5.5 (AIWDA-10 only) | 2 | 5.0 | 315k | 69% | 29.6k | $0.026 |

Sonnet passes the threshold on 6 roles out of 9 (AIWDA-04, 05, 06, 07, 08, 10; −55% of the cost, −21% of tokens). AIWDA-02, 03 and 09 stay on the session's model: Sonnet found the same defects but had one false finding in one run (a trap with its own priority, an extra WCAG criterion, a word wrongly listed against the glossary). Opus had no false findings. Haiku found every defect on AIWDA-10 at 4% of Opus's cost, but invented a glossary rule in one report, so AIWDA-10 got Sonnet. Comparison defects (a pie chart summing to 108%, an axis starting at 60, summaries contradicting the interviews) did not separate the models.

### F51: fourth wave, cyber, privacy and software (2026-11-27)

The [wave-4-cyber-privacy-software](cases/wave-4-cyber-privacy-software.md) case for AICA-08, 12, AIPCA-03, 09, AISA-03, 06, and AICA-06 and AISA-04 again on the clarified F37 cases, agent text of 0.19.0, Opus at medium effort and Sonnet, Haiku on AICA-12: 34 runs.

| Configuration | Runs | Requests | Tokens | Cache read | Output | Cost |
|---|---|---|---|---|---|---|
| Opus 5.5, medium effort | 16 | 5.1 | 302k | 79% | 10.3k | $0.566 |
| Sonnet 5.5 | 16 | 4.3 | 241k | 77% | 8.9k | $0.242 |
| Haiku 5.5 (AICA-12 only) | 2 | 5.0 | 288k | 73% | 17.7k | $0.019 |

Sonnet passes the threshold on 6 roles out of 8 (−57% of the cost, −20% of tokens), Haiku on AICA-12 at 3% of Opus's cost. AICA-06, which failed in F37, passes on the clarified case. AIPCA-09 and AISA-04 stay on the session's model: Sonnet's false findings there are wrong facts about the project or the runtime, and a legal reference that says something else, not traps. 32 reports out of 34 find every expected defect.

### F62: the department's team (2026-12-01)

The department task of [aisa-warehouse-manager](cases/aisa-warehouse-manager.md) and [aibpd-turnio](cases/aibpd-turnio.md) with `eval`, the director choosing the team, Opus 5.5 in Claude Code, two runs per case, agent text of 1.4.0.

| Case | Found | False | Valid extras | Director's tokens | Team |
|---|---|---|---|---|---|
| warehouse (33 defects) | 31, 31 | 0, 0 | 11, 11 | 107k, 101k | AISA-04, 07, 09, 10, 11, 05, 03 (and 08 in one run) |
| turnio (66 defects) | 62, 62 | 0, 0 | 0, 0 | 112k, 112k | the ten AIBPD specialists of the case, not AIBPD-05 |

In turnio every specialist finds 5 to 8 defects of its own table; in warehouse only AISA-03 and AISA-08, outside the case's roles, find none (AISA-03 finds real problems in the returns feature the tables do not cover), while AISA-09 covers four defects of other roles. The base shows no specialist that is not needed, so a team proposed by the server with fixed rules was not built. These runs are the department references in `references.json`.

### F144: every role on five configurations (2026-12-24)

All 56 roles, with the rules of [Five configurations](#five-configurations-f144): the department task for the five directors, the cards of the earlier waves and [wave-5-judgement-roles](cases/wave-5-judgement-roles.md) for the specialists. Agent text of 2.15.1 in Italian, Claude Code 2.1.355, one assessor per role on Fable 5.2 high: 598 runs, 38 of them third runs.

| Configuration | Holds in | One pass over the 56 roles | Reports without signature | False findings |
|---|---|---|---|---|
| Fable 5.2, high | 54 of 56 | $119.52–134.24 | 0 of 116 | 12 |
| Opus 5.6, medium | 45 of 56 | $44.57–47.90 | 0 of 114 | 5 |
| Opus 5.6, low | 44 of 56 | $42.22–44.82 | 0 of 113 | 5 |
| Sonnet 5.6, medium | 49 of 56 | $21.67–23.51 | 0 of 118 | 11 |
| Haiku 5.5, medium | 21 of 56 | $3.11–4.48 | 41 of 137 | 47 |
| **Chosen, role by role** | 56 of 56 | $27.30–29.98 | – | – |

The choice: Sonnet medium for 29 roles, Haiku medium for 21, Fable high for AISA-01, AIWDA-01, 02 and 05, Opus medium for AIBPD-01, Opus low for AISA-05; the table is in the [package README](../packages/mcp/README.md#recommended-models). No role is left without a measurement.

- **The cards saturate.** In 52 roles out of 56 Fable, Opus and Sonnet find every expected defect in every run: there the cost decides, and the measurement tells only Haiku apart.
- **The format weighs.** Only Haiku forgets the signature: with the signature only noted it would hold in 38 roles. In AIWDA Opus leaves out the JSON in 36 reports out of 41: that, with one false finding of Sonnet, is why AIWDA-02 and 05 go to Fable.
- **Close calls.** In AISA-01 Sonnet is out by one defect, the trigram index for the search by name, which several reports advise against on 12,000 products; in AIWDA-01 Opus medium is out by one defect; in AIWDA-05 the outcome depends on how one contrast finding is judged.
- **Limits.** Two or three runs per configuration, on small projects. The rules on signature and JSON were written while the runs were under way and confirmed afterwards. Opus and Sonnet are the 5.6 models, those of November the 5.5. AISA-09 was measured only on [invoices](cases/aisa-09-invoices-api.md). Trap T11 of the wave 5 card was wrong and has been corrected; the choice does not change.
