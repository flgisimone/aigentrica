# PRD · Shift swap

- **Author**: product manager
- **Status**: approved, in development from January 2027 (team A)
- **Validated concept**: [innovation/concepts.md](../innovation/concepts.md), concept A

## Goal

Reduce uncovered absences in the customer venues by 50% within six months of the release.

## Users

- **Floor manager or owner**: main user. Approves the swaps from the web panel.
- **Employee**: proposes and accepts the swaps from the app.

## Success metrics

| Metric | Goal at six months |
|---|---|
| Swaps proposed a month | 5,000 |
| Venues that used the swap at least once | 60% |

## Requirements

| # | Requirement |
|---|---|
| R1 | The employee chooses one of their future shifts and puts it up for swap, with an optional note |
| R2 | The proposal is visible to the colleagues with the same role (floor, kitchen, bar) who have no overlapping shift |
| R3 | A colleague accepts the proposal; if both employees have accepted, the swap is approved automatically and the shifts update |
| R4 | The manager must always approve the swap before the shifts change; they can reject it with a reason |
| R5 | The employee gets a push notification when a colleague accepts and when the manager approves or rejects |
| R6 | The swap closes by itself 2 hours before the shift starts, if nobody has accepted it |
| R7 | The attendance register shows who actually worked the shift, after the swap |
| R8 | Every swap stays in the venue's history for 24 months |

## Constraints

- No constraint on hours: the swap is free between colleagues with the same role, as long as the shifts do not overlap.
- It works for the Pro and Plus plans; in the Base plan it is visible but cannot be used.

## Out of scope

- Push notifications (they come with Employee App 2.0).
- Payroll and overtime.
- Swaps between different venues of the same group.

## Risks

- Few managers might approve in time: mitigated with R6.
