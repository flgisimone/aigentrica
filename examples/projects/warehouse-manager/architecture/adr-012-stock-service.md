# ADR 012: separate stock service

- **Status**: proposed, 9 December 2026
- **Decision to take**: by the end of the year. The team has two developers, who also run the servers.

## Context

At peak times the same goods are sold twice: two orders read the same stock and both subtract from it. The goal is that **an order is never confirmed for goods that are not there**.

The volumes are growing: 2,500 orders a day at peak with 25 lines each are 62,500 stock updates a minute, too many for a single Postgres.

## Options considered

1. Do nothing: discarded, the double sales continue.
2. Keep the stock in Redis: discarded, a restart could lose data.
3. **A separate stock service with a queue** (chosen).

## Design

- `stock-service`: new Node service with its own Postgres, two replicas.
- **Order.** `POST /api/orders` writes the order in the manager's database with the status `paid` or `pending_payment`, answers 201 to the shop, and after the commit publishes `order.created` on the queue (Kafka, three brokers).
- **Stock.** `stock-service` reads `order.created` and subtracts the quantities: `UPDATE stock SET available = available - $1 WHERE product_id = $2`. The queue delivers every message at least once.
- **Order of the messages.** The partition key is `order_id`, so the messages of the same product are processed in the order in which they arrive.
- **Shortages.** If `available` goes below zero, the service writes a line in the log.
- **Products.** To avoid duplicating names and codes, `stock-service` reads the `products` table directly in the manager's database.
- **API.** `GET /stock/:productId` for the catalogue; if the service does not answer, the page shows the goods without the availability.

## Migration

In a single release: the migration copies `products.stock` to the new service and drops the column, then the new version of the manager starts. If something goes wrong, we go back to the previous image.

## Consequences

- The stock scales on its own.
- The teams can work independently.
- Technologies used by the large marketplaces.
