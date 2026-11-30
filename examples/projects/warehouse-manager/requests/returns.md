# Request: shop returns

From the sales manager, 18 November 2026. Draft requirements to review before development.

## Context

Today the shops report the goods to return (spoiled fruit, wrong parcels) by phone, and the administration corrects the invoice by hand. We want the shop to open the return from the warehouse manager.

## Requirements

| # | Requirement |
|---|---|
| R1 | The shop can return the goods of one of its orders within a few days of delivery |
| R2 | The shop chooses the order line and the quantity to return, and states the amount to refund |
| R3 | The return is accepted and the goods go back into stock |
| R4 | The warehouse operator can correct the amount of the return if they disagree |
| R5 | The amount of the return is computed from the price of the order line times the returned quantity |
| R6 | Once the return is accepted, the original invoice of the order is changed with the new amount |
| R7 | The shop sees the list of its returns with their status |

## Acceptance criteria

- The return flow is simple and quick for the shop.
- Returns are handled correctly by the warehouse.
- No errors in the invoices.
