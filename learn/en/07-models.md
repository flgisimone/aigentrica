# Choosing a model

Slug: choosing-a-model · Description: Large and small models, reasoning effort, and how to choose by measuring instead of by gut feeling.

## In short
Not every task needs the biggest [language model](glossary.md#language-model). A smaller model, or the same model with a lower [reasoning effort](glossary.md#reasoning-effort), costs less and is often enough. To know when it is enough, you measure on [test cases](glossary.md#test-case) with known answers.

## The idea
Providers offer families of models in different sizes. For Anthropic, in the 2026-12-24 prices used in phase F144, they are Fable, the most capable, Opus, Sonnet, in between, and Haiku, the smallest and fastest. The larger the model, the more each token costs and the faster it uses up a subscription's limits.

Besides the model, you can choose how much it should reason before answering. With a higher reasoning effort the model writes more intermediate steps: on hard problems it helps, on mechanical tasks it is extra spending.

The temptation is to always use the best model «to be safe». But a mechanical check, such as verifying that every function has its test, does not become more correct with the most expensive model. Conversely, a difficult judgment, such as assessing an architecture, can get worse with a small model in ways you do not see right away.

The honest way to choose is to measure:

1. Prepare cases where you know the answer: projects with planted defects, documents with known errors.
2. Run the same task with the same text on different configurations, several times, because there is an element of chance.
3. Count the defects found and the [false findings](glossary.md#false-finding), that is the made-up defects.
4. Set a threshold beforehand, for example «all the defects of the large model minus one, no extra false finding», and pick the smallest model that passes it.

A false finding weighs more than a missed one: it makes you work on a problem that does not exist and undermines trust in the rest of the report.

The same method tells you whether an instruction is worth its tokens. Keep the model and the task the same, and change only the text: half of the runs with the instructions, half with the bare task. Whoever counts must not know which report is which, otherwise they tend to see what they expect. If the two groups overlap, the honest answer is «no difference seen», not the average that looks better.

Finally, the choice is not forever. New models come out, prices change, role texts change: a measurement holds for the version you ran it on.

## In AIgentrica
Phase F24 made the first measurement, with this method: seven test cases, four configurations (Opus with medium reasoning as the reference, Opus with low reasoning, Sonnet, Haiku), two runs each, 56 in all. The results are in [examples/README.md](../../examples/README.md#f24-model-comparison-2026-11-19). Compared with Opus at medium reasoning, on the finished task and at 2026-11-03 prices, Sonnet cost 52% less and Haiku 96% less, while using more tokens.

But the threshold decides role by role, and a measurement ages. In December, phase F144 measured all 56 roles again on the new models: five configurations, 598 runs, and as the reference no longer Opus but the best configuration of each role. In 52 roles the three larger models found every defect every time, so the cheapest that held won: Sonnet for 29 roles, Haiku for 21. The format counts too: Haiku found as much as the others in many roles, but often forgot the signature the text asks for, and there it does not hold. See [examples/README.md](../../examples/README.md#f144-every-role-on-five-configurations-2026-12-24).

The recommended model lives in the catalog, in the `models` field of [packages/catalog/src/departments.ts](../../packages/catalog/src/departments.ts), with its reasoning effort. Four roles have the most expensive model, Fable: two directors, because with the others a few defects of the whole department were missed, and two design roles, because the others lacked the required format or had a false finding. A new role would have `inherit`, meaning the model you chose, until it is measured. The server says the recommended model in the agent's text, and the choice stays with you. The site's [/agenti](/agenti) catalog lets you filter by model.

Since phase F60 you can repeat the measurement in your environment with the server's `eval` tool, on five test cases in the package, one per department. It copies the project, gives the task to a subagent on the model you want to measure, matches the findings with the expected defects without a model and has your client's model judge the cause blind; then it applies the same threshold. See [Measuring an agent](../../packages/mcp/README.md#measuring-an-agent).

Since phase F133 `eval` can also run a case without AIgentrica: the same model gets only the task. The evaluator sees neutral ids on the findings, so it cannot tell the two reports apart by them. The panel, under «Measurements», shows the cases won, tied and lost, with the extra tokens. A case counts as won only if every run with the method beats every run without it.

## Try it
Pick a repetitive task you often do with your assistant, for example «find the functions without tests in this folder». Prepare a test folder where you already know the answer.

Run it twice with the model you usually use and twice with a smaller one (in Claude Code the `/model` command switches it). For each run note:

- how many right functions it found;
- how many it flagged by mistake;
- how much it used, if your assistant shows it.

If the small model passes the threshold you set beforehand, use it for that task.

## Terms
- [Language model](glossary.md#language-model)
- [Reasoning effort](glossary.md#reasoning-effort)
- [Test case](glossary.md#test-case)
- [False finding](glossary.md#false-finding)
