# Warehouse manager of «Ortofrutta Emilia»

Internal management app of a wholesale distributor: products and stock, orders of the client shops, online payments with a vendor that notifies through a webhook, sales reports. Test project: names and data are fake.

- **Server**: Node 22 with Express 4 and `pg` (`server/`), Postgres 16.
- **Web**: static page served by the server (`web/`), used by the warehouse operators and by the shops.
- **Database**: SQL migrations in `db/migrations/`, applied in order when the server starts (`npm run migrate`).
- **Deploy**: Docker image, two replicas behind the load balancer (`deploy/`), CI on GitHub Actions (`.github/workflows/`).

## Roles

- `shop`: client shop; sees the catalogue and creates its own orders.
- `warehouse`: warehouse operator; updates stock and order status.
- `admin`: products, prices, reports.

Only `admin` changes prices.

## Data

- About 12,000 products, 300 shops, 2,500 orders a day at peak (average lines per order: 25).
- `data/price-list.json` is the vendors' price list (about 30 MB), updated once a day by an external job.
