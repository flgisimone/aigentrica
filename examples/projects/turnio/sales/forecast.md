# Sales forecast

Data from [pipeline.csv](pipeline.csv), CRM extract at 20 November 2026. `annual_value` is the new ARR already net of the discount.

## Rules

- **Probability by stage**: Qualification 10%, Demo 30%, Proposal 50%, Negotiation 75%, Signed 100%.
- **Discounts**: up to 20% the salesperson decides; beyond 20% the CEO's approval is needed, written in the opportunity's notes.
- **Forecast**: sum of the values weighted by probability, on the opportunities closing in the quarter.
- An opportunity with a past close date is updated or closed as lost within a week.

## Fourth quarter 2026

| Item | Amount |
|---|---|
| Signed (D-01, D-09) | €1,896 |
| To close, weighted: D-02 637 × 75% + D-05 708 × 50% | €832 |
| **Expected Q4 2026** | **€2,728** |

## First quarter 2027

Quarter quota: €8,000 of new ARR.

| Item | Amount |
|---|---|
| Opportunities in Proposal and Negotiation closing in the quarter (D-03, D-06, D-08, P-07, P-11) | €18,584 |
| **Forecast Q1 2027** | **€18,584**, 232% of the quota |

## Coverage

Total pipeline €24,057 against the Q1 quota of €8,000: coverage 3.0×, above the minimum of 3× we set ourselves.

## 2027 goal

520 paying venues at the end of 2027 (412 today).
