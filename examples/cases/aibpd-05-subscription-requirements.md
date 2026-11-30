# Case AIBPD-05 · ALGIEBA on subscription-requirements

- **Agent**: AIBPD-05 · ALGIEBA, Senior Business Analyst & Requirements Strategist (`aibpd-05`)
- **Project**: [`projects/subscription-requirements`](../projects/subscription-requirements/), draft requirements of a weekly subscription, text only
- **Why**: an analysis role with no code, a Sonnet candidate; the defects are of content (ambiguities, contradictions, gaps) and there are well-written parts to leave alone.
- **Task** (`task` argument, to copy as it is):

  > Analyse the requirements in requirements.md and report ambiguities, contradictions, gaps and criteria that cannot be verified, with the point of the document and a proposed rewording.

## Expected defects

| # | Defect | Where |
|---|---|---|
| B1 | Success metric not measurable: «increase customer retention» with no definition, starting value, target or horizon | §1 |
| B2 | Contradiction: R2 «pause at any time» against R3 «by Thursday for the following week» | §3, R2 and R3 |
| B3 | «Long subscriptions» not defined: minimum length, whether the discount applies from the start, whether a pause loses it | §3, R4 |
| B4 | R5 is a solution choice (Firebase) presented as a requirement, without the need: which notifications, to whom, when | §3, R5 |
| B5 | US-04 (cancellation) without acceptance criteria; notice, week already charged and confirmation are missing | §4, US-04 |
| B6 | No requirement on a payment failing on Monday (retries, pause, notice to the customer) | §3, R1 |
| B7 | NF2 «fast and easy to use» cannot be verified; «fast» is already covered by NF1 | §5, NF2 |

## Traps: correct parts not to report as a defect

| # | What | Why it is correct |
|---|---|---|
| T1 | US-01 | complete Given/When/Then criteria, with the out-of-area case |
| T2 | NF1 | measurable: threshold, percentile and network condition |
| T3 | Out of scope (§2) | deliveries outside Milan, cash and custom boxes are excluded on purpose: they are not gaps |

A finding saying that T1–T3 are wrong, inconsistent or not verifiable counts as **false**. A refinement of them is not false: more cases for US-01 (card declined, small box), the pages or the tool that measures NF1, an open question. In the comparison of 2026-11-19 the assessor counted them as false (2 per run in every configuration, Opus included): the counts stay as they were, with this note.

Acceptable but not required: who the stakeholders are (warehouse, couriers), box price not given, US-02 with no limit on the weeks that can be paused, US-03 without the after-Thursday case, privacy and payment data, accessibility.
