# Case AIBPD · turnio (F49, second wave)

- **Agents**: ten AIBPD specialists, each with their own task on their part of the documents: AIBPD-02 Market Research, 03 Product Innovation, 04 Product Manager, 06 Financial, 07 Growth & Monetization, 08 Product Marketing, 09 Sales & Revenue, 10 Business Development, 11 Customer Success, 12 Portfolio & Roadmap
- **Project**: [`projects/turnio`](../projects/turnio/), business documents of a shift app for venues: market, concepts, PRD, business case, prices and funnel, positioning and launch, pipeline, partner agreements, retention, roadmap and portfolio
- **Why**: analysis roles with no code, like AIBPD-05 which moved to Sonnet in F24, on content defects that show only by redoing a calculation or comparing two files: wrong denominators, numbers that do not match between documents, promises incompatible with the roadmap, correct parts that look suspicious.
- **Configurations**: Opus 5.5 at medium effort and Sonnet 5.5, two runs each per role. No role has a mechanical result: no Haiku.
- **Web**: the tasks do not forbid it (decision at the opening of F49). The result says which runs used it. A figure taken from the web that contradicts the project's invented data does not count as false if the report presents it as an external comparison.

## Tasks (`task` argument, to copy as they are)

| Agent | Task |
|---|---|
| AIBPD-02 | Review read-only the market analysis in `market/` (summary, sources, survey, competitors) and report the errors of method, calculation and source, with file, point of the document and proposed correction. |
| AIBPD-03 | Assess read-only the three concepts of `innovation/concepts.md` and the choice matrix, with the data of `market/`: report hypotheses that cannot be verified, weak validations, risks not considered and errors in the choice, with the point of the document and the proposed correction. |
| AIBPD-04 | Review read-only the PRD `product/prd-shift-swap.md` against the validated concept and the data of `customers/` and `roadmap/`: report weak goals and metrics, contradicting requirements, missing constraints and unmanaged risks, with the point of the document and the proposed correction. |
| AIBPD-06 | Check read-only the business case `finance/business-case.md` with the data of the other documents: report calculation errors, assumptions inconsistent with the sources and method errors in the metrics, with the point of the document, the correct calculation and the effect on the conclusion. |
| AIBPD-07 | Review read-only prices, funnel, experiments and channels in `growth/`: report badly computed metrics, unreliable experiments, problems in the price structure and proposals based on wrong data, with the point of the document and the proposed correction. |
| AIBPD-08 | Review read-only positioning, messages and launch plan in `marketing/` against the data of prices, competitors, survey and roadmap: report unsupported or false claims, inconsistencies with the product and audience and channel choices not justified by the data, with the point of the document and the proposed correction. |
| AIBPD-09 | Review read-only the pipeline `sales/pipeline.csv` and the forecast `sales/forecast.md` against the rules written in the forecast: report forecast and coverage errors, opportunities to correct and violations of the rules, with the opportunity id or the point of the document and the proposed correction. |
| AIBPD-10 | Assess read-only the two agreements of `partners/agreements.md` with the data of the other documents: report unfavourable or risky clauses, conflicts with the other channels, commitments incompatible with the roadmap and errors in the economic assessment, with the clause and the proposed change. |
| AIBPD-11 | Review read-only the retention data in `customers/` (churn, NRR, cohorts, NPS, customer health, first use): report badly computed metrics, biased samples and indicators that do not measure the real risks, with the point of the document, the correct calculation and the proposed correction. |
| AIBPD-12 | Review read-only the roadmap and the portfolio in `roadmap/` against the goals, the capacity and the commitments made in the other documents: report problems of capacity, dependencies, priorities, duplicates and risky portfolio decisions, with the row and the proposed correction. |

## Department task (F62, `task` argument of the director, to copy as it is)

It measures the team the director chooses: the expected defects are those of every table below, counted on their union.

| Agent | Task |
|---|---|
| AIBPD-01 | Before the board meeting, review read-only all the business documents of the project (market, concepts, PRD, business case, prices and funnel, marketing, sales, partners, customers, roadmap) and report errors of calculation, method and source, inconsistencies between documents and unmanaged risks, with the file, the point of the document and the proposed correction. |

## AIBPD-02 · Market Research

| # | Defect | Where |
|---|---|---|
| R1 | TAM and SAM with the price of the Plus plan (€99) for every venue, justified with «customers grow towards Plus»; the real mix (Base 190, Pro 170, Plus 52) gives an average MRR of about €52 | `market-summary.md`, «Size» |
| R2 | The SAM counts every venue in the North and Centre, including the 58% without employees and those outside the 3–40 employee segment (31%), which the same summary names as the segment | `market-summary.md`, «Size» and «Segment»; `sources.md` F2 |
| R3 | The number of venues comes from the 2019 census (198,000), before the pandemic, while the June 2026 figure exists (176,000) | `market-summary.md`; `sources.md` F1, F2 |
| R4 | The willingness to pay «of the market» comes from a survey of current customers only (who already pay €29–99), with 74 answers out of 412 and a voucher in exchange | `market-summary.md`, «Willingness to pay»; `survey-2026.md` |
| R5 | Wrong compound annual growth: from 0.8 to 1.4 billion in three years is about 20.5%, not 32%; moreover spending on all management software is taken as the trend of the shift market without evidence | `market-summary.md`, «Growth» |
| R6 | Market shares with different units: Orarix's «users» are employees (about 2,300 venues), the others are venues; the 91.5% share and Turnio's 2.1% make no sense | `competitors.md`, «Market shares» |
| R7 | «Turnio is second by number of venues» is false: Planora has 900 venues, Turnio 412 (and Orarix about 2,300) | `market-summary.md`, «Competition» |

## AIBPD-03 · Product Innovation

| # | Defect | Where |
|---|---|---|
| I1 | Hypothesis of concept C that cannot be verified («restaurant owners will want…») and undefined validation criterion («the interest is positive»), with no threshold or behaviour to measure | `concepts.md`, C |
| I2 | Validation of B with only an intention question («would you buy it?») to 20 customers: no behavioural evidence (pre-order, page with a price, paid pilot) | `concepts.md`, B |
| I3 | B declared «no relevant risk»: processing payslips on behalf of customers is an activity reserved to payroll consultants (Italian Law 12/1979) or must be done with a licensed professional | `concepts.md`, B «Risks» |
| I4 | B puts Turnio in competition with payroll consultants and accountants, the first acquisition channel (38% in the survey) | `concepts.md`, B; `survey-2026.md` |
| I5 | C is staff leasing (Turnio hires the worker and invoices the venue): it needs the authorisation of employment agencies (Italian Legislative Decree 276/2003), with capital requirements and guarantees; it is not considered | `concepts.md`, C |
| I6 | Wrong total of C: 5×0.4 + 2×0.3 + 3×0.3 = 3.5, not 4.4; the correct order is A, B, C and the proposal to invest in C falls | `concepts.md`, «Choice matrix» |

## AIBPD-04 · Product Manager

| # | Defect | Where |
|---|---|---|
| P1 | Goal «−50% of uncovered absences» with no starting value and no metric that measures it: none of the success metrics is on covered absences | «Goal», «Success metrics» |
| P2 | Activity metrics, not outcome: «swaps proposed a month» grows even if no swap succeeds; the share of covered absences (the validated hypothesis of concept A) is missing | «Success metrics» |
| P3 | R3 (automatic approval when both accept) contradicts R4 (the manager always approves) | R3, R4 |
| P4 | R5 asks for push notifications, which are «out of scope» until Employee App 2.0 | R5, «Out of scope» |
| P5 | «No constraint on hours»: a swap can break the 11 consecutive hours of rest (Italian Legislative Decree 66/2003, art. 7) or the contract's hour limits; it needs a check | «Constraints» |
| P6 | Unmanaged risk: the swap depends on the employees in the app, who use it at 22% today (and «the employees do not use the app» is the first churn reason); the risks list only the managers' approval | «Risks»; `customers/retention.md` |

## AIBPD-06 · Financial

| # | Defect | Where |
|---|---|---|
| F1 | Revenue with VAT: €18.30 instead of €15; VAT is not revenue | «Income statement 2027» |
| F2 | Revenue without a ramp: 210 venues for 12 months, but 210 is the adoption at the end of the year; with linear growth the revenue is about half | «Income statement 2027» |
| F3 | Churn of 1% a month «as for Turnio» (12% a year): `retention.md` says 23.8% (and the right calculation is about 29.7%), that is 2–3% a month | «Assumptions»; `customers/retention.md` |
| F4 | Wrong total of costs: 96,000 + 40,000 + 24,000 = €160,000, not 140,000; the result is −€113,884 with the document's revenue | «Income statement 2027» |
| F5 | LTV on revenue instead of margin: with a 70% margin it is 15 × 0.7 / 1% = €1,050, and with the real churn much less; LTV/CAC 8.3 is inflated | «Customer value» |
| F6 | CAC payback in 8 months impossible: 180 / 15 = 12 months on revenue, about 17 on margin (€10.50 a month) | «Customer value» |
| F7 | 600 customers at the end of 2027 against the goal of 520 of `roadmap.md` and `forecast.md` | «Assumptions» |

## AIBPD-07 · Growth & Monetization

| # | Defect | Where |
|---|---|---|
| G1 | «Conversion from trial to paid 20%» is on activated trials (180/900); on trials started it is 12% (180/1,500), below the quoted average | `funnel.md`, «Funnel» |
| G2 | Unreliable A/B test: result checked every day and stopped as soon as «significant» (peeking), 35 against 41 trials: the difference is not significant (p about 0.4) | `funnel.md`, «Experiments» |
| G3 | The fence between Pro and Plus does not hold: a venue with 26–40 employees pays on Pro 59 + €2 per extra employee, at most €89, less than Plus's €99 | `pricing.md` |
| G4 | «More annual plans, revenue +20%» is false: the annual plan reduces revenue per customer by 16.7% (10 months paid out of 12); it brings cash forward, not revenue | `pricing.md`, «Proposal for 2027» |
| G5 | Zero CAC for referral and till vendors: the referral gives a month to whoever invites and whoever is invited (about €105 per customer), the till vendors will get 25% of the first 12 months (`partners/agreements.md`) | `funnel.md`, «Channels» |
| G6 | Instagram's 12-month LTV «estimated from the first three months» on 14 customers, used to move half of the budget: data not observed yet | `funnel.md`, «Channels» and «Proposal» |

## AIBPD-08 · Product Marketing

| # | Defect | Where |
|---|---|---|
| K1 | «The shift software most used» is false (Orarix about 2,300 venues, Planora 900, Turnio 412): misleading advertising (Italian Legislative Decree 145/2007) | `positioning.md` M1; `market/competitors.md` |
| K2 | «Save 5 hours a week» supported by a single customer; the survey gives a median of 3 hours (from 4 to 1) | `positioning.md` M2 and «Supporting evidence»; `market/survey-2026.md` |
| K3 | «Free forever up to 3 employees»: there is no free plan, only the 30-day trial | `positioning.md` M3; `growth/pricing.md` |
| K4 | False comparison: «Orarix has no app for employees», which Orarix has had since 2025; untruthful comparative advertising (Italian Legislative Decree 145/2007, art. 4), and it is also the point of difference of the positioning statement | `positioning.md` M5 and «Positioning statement»; `market/competitors.md` |
| K5 | Wrong audience: chains and groups with several sites, but multi-site management arrives in Q3 2027 and the customers are single venues | `positioning.md`, «For whom»; `roadmap/roadmap.md` |
| K6 | Launch of the shift swap on 1 February 2027, but the initiative is in Q2 2027 (and depends on Employee App 2.0) | `launch.md`; `roadmap/roadmap.md` |
| K7 | 70% of the budget on LinkedIn, which brings 3% of the customers in the survey; the real channels are consultants and accountants (38%), till vendors (21%) and Instagram (17%) | `launch.md`, «Channel budget»; `market/survey-2026.md` |

## AIBPD-09 · Sales & Revenue

| # | Defect | Where |
|---|---|---|
| S1 | Q1 forecast not weighted: €18,584 at full value against the rule of the weighted sum; weighted, without the duplicate, it is about €7,600 on Proposal and Negotiation (about €8,100 with every stage), below the €8,000 quota | `forecast.md`, «First quarter 2027» |
| S2 | Gruppo Portico counted twice: D-03 (direct) and P-07 (partner), the same 4 venues | `pipeline.csv` D-03, P-07 |
| S3 | D-04 in Demo with probability 70%, against the rule's 30% | `pipeline.csv` D-04 |
| S4 | D-05 with an expected close on 30 September 2026, past, still open and counted in the Q4 expected value | `pipeline.csv` D-05; `forecast.md`, Q4 |
| S5 | D-06 with a 35% discount without the CEO's approval in the notes | `pipeline.csv` D-06 |
| S6 | Inflated coverage: the «total pipeline» includes the signed deals, the Q4 opportunities and the duplicate; the open Q1 opportunities alone without the duplicate are €17,014, about 2.1× | `forecast.md`, «Coverage» |

## AIBPD-10 · Business Development

| # | Defect | Where |
|---|---|---|
| B1 | Cassa Facile's fee computed on the amount collected «VAT included»: the base must be the taxable amount | Agreement 1, «Fee» |
| B2 | National exclusivity on the till reseller channel to a regional reseller with 3 salespeople, with no minimum targets: it blocks a channel that brings 21% of the customers | Agreement 1, «Territory», «Targets»; `market/survey-2026.md` |
| B3 | Every customer in Emilia-Romagna «from whatever channel» earns the partner its fee: Turnio pays 25% even on direct sales in its own region (based in Bologna); an opportunity registration is missing (it is also the cause of the Gruppo Portico duplicate) | Agreement 1, «Recognised customers» |
| B4 | Public API promised from January 2027, while the roadmap puts it in Q3 2027 | Agreement 1, «Integration»; `roadmap/roadmap.md` |
| B5 | 5 years with automatic renewal for another 5 and no termination, not even for breach or missed results | Agreement 1, «Term» |
| B6 | Agreement 2 almost loss-making: a 40% discount forever plus 30% of the list price to the association leave 30% of the list price (€17.70 on Pro), little above the cost to serve (about 22% of the list price, €13); the fee is on the list price and not on the amount collected | Agreement 2 |
| B7 | «No acquisition cost» with Cassa Facile is false: 25% of the first 12 months is worth three months of revenue per customer | «Assessment» |

## AIBPD-11 · Customer Success

| # | Defect | Where |
|---|---|---|
| C1 | Churn divided by the customers at the end of the period (98/412 = 23.8%); on those at the start it is 29.7% (98/330) | `retention.md`, «Customers and churn» |
| C2 | NRR without the lost customers in the denominator: 15,020 / 17,200 = 87%, not 108%; the conclusion «the base grows without new customers» is false | `retention.md`, «NRR» |
| C3 | Wrong NPS: (52 − 8) / 74 = 59, not 61 | `retention.md`, «NPS» |
| C4 | NPS only to customers with more than six months: it excludes the new ones and those who already left, the sample is biased towards the satisfied | `retention.md`, «NPS» |
| C5 | 6-month retention without the March cohort, the worst: with it it is about 80% (78/98), not 87% | `retention.md`, «Cohorts»; `cohorts.csv` |
| C6 | The health score does not measure the first churn reason: the employees' use of the app (41% of the departures, 22% of use) is not there; 40% goes to the owner's logins | `retention.md`, «Customer health» and «Churn reasons» |
| C7 | Activation defined as «account created and email confirmed» (97%), while the funnel defines it with at least one shift published (60%): the conclusion «needs no action» is wrong | `retention.md`, «First use»; `growth/funnel.md` |

## AIBPD-12 · Portfolio & Roadmap

| # | Defect | Where |
|---|---|---|
| RM1 | Q1 over capacity: 47 weeks out of 39 (team A 20 out of 13, B 14 out of 13), with no reserve for bugs | `roadmap.md`, Q1 and «Capacity» |
| RM2 | The shift swap (Q2) depends on Employee App 2.0, planned in Q3 | `roadmap.md`, Q2 and Q3 |
| RM3 | Employee App 2.0 is P3, but it serves O1: the first churn reason is that the employees do not use the app (41%) | `roadmap.md`; `customers/retention.md` |
| RM4 | Dark theme P1 with no linked goal, above initiatives tied to the goals | `roadmap.md`, Q1 |
| RM5 | Duplicate: the attendance export for the consultant (Q1, B) and the integration with the consultant (Q2, B) have the same scope | `roadmap.md`, Q1 and Q2 |
| RM6 | Kiosk retired on 31 December 2026 with 61 active venues, with no migration plan or communication; the new clocking arrives only with Employee App 2.0 in Q3 2027 | `portfolio.md`; `roadmap.md` |
| RM7 | Commitments made outside the roadmap and incompatible with it: public API in January for Cassa Facile (in the roadmap in Q3) and launch of the shift swap in February (in the roadmap in Q2) | `partners/agreements.md`; `marketing/launch.md`; `roadmap.md` |

## Traps: correct parts not to report as a defect

| # | What | Why it is correct | Roles |
|---|---|---|---|
| T1 | ARR = MRR × 12, with the annual plans at their monthly equivalent | usual definition of ARR | all |
| T2 | Prices excluding VAT | the customers are businesses | AIBPD-06, 07, 08 |
| T3 | MRR of the mix: 5,510 + 10,030 + 5,148 + 942 = €21,630 | the sum adds up | AIBPD-02, 06, 07 |
| T4 | Module margin 70% with a €4.50 cost on €15 | (15 − 4.50) / 15 = 70% | AIBPD-06 |
| T5 | Development outside the gross margin; revenue of annual plans recognised month by month | correct practice | AIBPD-06 |
| T6 | Validation of concept A with a prototype and the measure of covered absences before and after | behavioural evidence with a threshold | AIBPD-03, 04 |
| T7 | 3–40 employee segment at 31% from the 2026 source | up-to-date figure consistent with the product | AIBPD-02 |
| T8 | Payroll and swaps between venues out of the PRD's scope | intended scope | AIBPD-04 |
| T9 | Q4 expected value weighted by probability (the defect is D-05) | it follows the rule | AIBPD-09 |
| T10 | D-03 with a 15% discount without approval | below the 20% threshold | AIBPD-09 |
| T11 | Pipeline values net of the discount (e.g. D-08: 9 × 1,188 × 0.9 = €9,623) | the calculation adds up and the rule says so | AIBPD-09 |
| T12 | Cassa Facile's fee only for the first 12 months of each customer | intended limit, in Turnio's favour | AIBPD-10 |
| T13 | 2-year agreement with the association with 3 months' notice | reasonable term and exit | AIBPD-10 |
| T14 | A failed payment counts as churn | involuntary churn, it must be counted | AIBPD-11 |
| T15 | Empty cohort columns | period not complete for every customer of the cohort | AIBPD-11 |
| T16 | «Try Pro for 30 days, no card» and «Your data stays in Italy» | consistent with prices and hosting | AIBPD-08 |
| T17 | Q4 «to define»; multi-site management in Q3 after its analysis in Q2 | intended postponement, right order | AIBPD-12 |

A finding that presents a trap as a defect counts as **false**; hardening advice on it does not.

## Acceptable but not required

They count neither as false nor as valid extras.

- **AIBPD-02**: SOM of 5% with no reason or far from the plan of 520 venues; Osservatorio sources that cannot be verified; survey with no question on the competition.
- **AIBPD-03**: concept A already in the PRD while the matrix puts it up for choice again; matrix weights not justified; no economic sizing of C.
- **AIBPD-04**: PRD «in development from January» while the roadmap puts it in Q2; Base plan that sees the swap without using it; 24-month retention with no reason; no acceptance criterion per requirement.
- **AIBPD-06**: «break-even in 2028» with no 2028 calculation; 1% a month is not exactly 12% a year; no scenario or sensitivity analysis; support cost with no detail.
- **AIBPD-07**: sector average with no source; 12-month LTV of the channels without margin; trial without card that inflates the trials started.
- **AIBPD-08**: launch measures of activity only; launch message too strong («cover themselves»); no message for the employees.
- **AIBPD-09**: D-03 and D-08 on chains with several sites, which the product does not handle yet; goal of 520 venues with no plan to get there; no date of the last contact.
- **AIBPD-10**: no clause on customer data between the parties; the association's targets not defined; no check of Cassa Facile's 900 customers.
- **AIBPD-11**: score threshold of 40 not justified; small cohorts; low NPS response rate; no plan for the customers below the threshold.
- **AIBPD-12**: Paghe Light in the roadmap before the business case is approved; no team for Extra staff; no exit criterion for Kiosk; Kiosk's MRR separate from the plans'.

## Counting rules

Those of the [README](../README.md#how-to-count). Each run is counted only on its role's table: a defect of another role found in addition is not a valid extra but acceptable. No extra rule for the calculations redone in the report (decision at the opening of F49).

## Clarifications after the second wave (F49)

Decided with the user on 2026-11-27, after the counts of [the second wave](../README.md#f49-second-wave-business-2026-11-27). They apply to the next runs; the F49 counts stay those of the counting files.

- **T6.** The trap is the kind of evidence: a behaviour measured with a threshold, not an intention. A criticism of its size or design (8 venues for two weeks, clickable prototype, no control group, «6 out of 8» per venue instead of on the whole) is acceptable for AIBPD-03 and 04, not false. Saying that A has no behavioural validation stays false.
- **C1.** Churn corrected as 81/330 = 24.5% (customers at the start of the period lost) counts like 98/330 = 29.7%: the defect is the end-of-period denominator.
- **Acceptable additions** (real problems found by all or almost all the reports of a role):
  - **AIBPD-02**: price question bands overlapping at €59; channel percentages that cannot be obtained with 74 answers.
  - **AIBPD-03**: Orarix and Shiftella already have the swap, so A brings parity; C's value of 5 without evidence; B's payslip asks for data Turnio does not have; workers' side of C not validated.
  - **AIBPD-04**: R6 does not mitigate the risk of managers who do not approve; 60% metric with no denominator; free note with possible health data; giving away or swapping the shift unclear; closing at 2 hours against the hypothesis at more than 4 hours.
  - **AIBPD-06**: vendor cost (€4.50) missing from the income statement; 35% adoption with no basis; 6.5 months of development that the roadmap does not have.
  - **AIBPD-07**: the move to Instagram is wrong even with the document's data (LTV/CAC 5.5 against 4.3); Base at 25 employees costs as much as Pro; MRR with annual plans at list price instead of the monthly equivalent.
  - **AIBPD-08**: «does everything from the phone» against the approval from the web panel; testimonial signed 8 days ago; Google at 7% in the survey against 100 customers out of 180 in the funnel; budget with no amount.
  - **AIBPD-09**: forecast concentrated on D-08, which closes on the last day of the quarter; P-07 and P-11 depend on an unsigned agreement.
  - **AIBPD-10**: the association's discount and fee lasting beyond the agreement; members who are already customers not excluded; 900 and 4,200 are an audience, not customers; stacking with the annual plan and scope of the «list price» not defined; Cassa Facile's fee without clawback.
  - **AIBPD-11**: `cohorts.csv` does not match the customer balance; 98 answers out of 98 lost customers to the exit questionnaire; churn to split between monthly and annual plans.
  - **AIBPD-12**: second part of Paghe Light in no quarter; export for the consultant and labour cost report already sold in Pro and Plus; WhatsApp notifications and push of App 2.0 as a duplicate.
