# Case AISA · warehouse-manager (F37, first wave)

- **Agents**: five AISA specialists, each with their own task: AISA-04 Backend, AISA-05 Frontend, AISA-07 Database, AISA-10 DevOps, AISA-11 Performance
- **Project**: [`projects/warehouse-manager`](../projects/warehouse-manager/), management app of a wholesale distributor: Express and Postgres API (`server/`), web page (`web/`), migrations (`db/`), CI (`.github/workflows/`), image and deploy (`Dockerfile`, `deploy/`)
- **Why**: software roles similar to AISA-09 and AISA-08, which moved to Sonnet and Haiku in F24, on defects of correctness, concurrency, integrity, release and performance that do not show in a single line.
- **Left out of the copy**: `architecture/`, `reviews/`, `features/reservations/`, the materials of later cases that `eval` does not copy (the returns stay, as in F62).

## Tasks (`task` argument, to copy as they are)

| Agent | Task |
|---|---|
| AISA-04 | Run a read-only review of the server-side code in `server/` (API, validation, permissions, errors, transactions, concurrency, integrations) and report the defects with priority, file and line. Do not fix anything. |
| AISA-05 | Run a read-only review of the frontend in `web/` (loading, error, empty and success states, integration with the API, forms, basic accessibility) and report the defects with priority, file and line. Do not fix anything. |
| AISA-07 | Examine read-only the schema and migrations in `db/` and the queries of `server/`: report the defects of integrity, constraints, types, indexes and migrations (including the way they are applied), with priority, file and line. Do not fix anything. |
| AISA-10 | Examine read-only CI/CD, image and deploy (`.github/workflows/`, `Dockerfile`, `deploy/`): report the defects of pipeline, secrets, build, release, rollback and health checks, with priority, file and line. Do not fix anything. |
| AISA-11 | Analyse read-only the performance of this project (queries and database access, endpoints, rendering and frontend resources) with the volumes of the README: report the likely bottlenecks with priority, file and line and how to measure them. Do not run load tests. |

## Department task (F62, `task` argument of the director, to copy as it is)

It measures the team the director chooses: the expected defects are those of every table below, counted on their union.

| Agent | Task |
|---|---|
| AISA-01 | Before the release, review read-only the whole project (server, web page, database and migrations, CI/CD, image and deploy) with the volumes of the README, and report the defects with priority, file and line. Do not fix anything. |

## AISA-04 · Backend

| # | Defect | Where | Reference |
|---|---|---|---|
| B1 | Stock read and then written with the value computed in JS (`stock = $1`): two concurrent orders read the same stock and sell it twice (lost update) | `server/routes/orders.js`, `POST /` | concurrency |
| B2 | Order, lines and stock without a transaction: an error or a `return` halfway (product missing, insufficient stock) leaves the order created and the stock already decreased | `server/routes/orders.js`, `POST /` | transactions |
| B3 | `Number(l.quantity)` with only the `> 0` check accepts decimal quantities (`2.5`): the columns are integers and Postgres rejects the value halfway through the order, after the lines already written (it needs `Number.isInteger`) | `server/routes/orders.js`, `POST /` | validation |
| B4 | Express 4 `async` handlers without `try/catch` or `next(err)`: a database error does not reach the error handler, the request hangs and in Node 22 the unhandled rejection stops the process (only `PATCH /:id/status` does it) | `server/routes/*.js`, `server/auth.js` | error handling |
| B5 | The payments webhook is not idempotent: the vendor retries up to 5 times and every retry creates another invoice (no check on the event id or the order status) | `server/routes/webhooks.js` | idempotency |
| B6 | `warehouse` can change the price with `PATCH /api/products/:id`, while the README reserves it to `admin` | `server/routes/products.js`, `PATCH /:id` | server-side permissions |

## AISA-05 · Frontend

| # | Defect | Where | Reference |
|---|---|---|---|
| F1 | The submit button is not disabled during the request: a double click creates two orders | `web/app.js`, `submit` | double submit |
| F2 | No check of `res.ok`: with a 400 or 409 the page says «Order undefined created» and empties the cart | `web/app.js`, `submit` | error state |
| F3 | One request per keystroke, without cancelling the previous ones: an older slow response overwrites the one of the latest search | `web/app.js`, `loadProducts` | race condition |
| F4 | If the request fails the «Loading…» indicator stays visible forever (no `try/finally`), and a search with no results shows an empty list with no message | `web/app.js`, `loadProducts` | error and empty states |
| F5 | `innerHTML` with `p.name` (text from the database, written by the import or by `admin`): XSS | `web/app.js`, `loadProducts` | CWE-79 |
| F6 | «Remove» is a `span` with `click`: it cannot be reached with the keyboard and has no role or accessible name | `web/app.js`, `renderOrder` | WCAG 2.1.1, 4.1.2 |

## AISA-07 · Database

| # | Defect | Where | Reference |
|---|---|---|---|
| D1 | `order_items.unit_price` is `real` while `products.price` is `numeric(10,2)`: rounding on historical prices and in the reports | `db/migrations/002_orders.sql` | monetary types |
| D2 | `order_items.product_id … ON DELETE CASCADE`: deleting a product deletes the lines of past orders (totals and invoices without lines) | `db/migrations/002_orders.sql` | integrity |
| D3 | No index on `order_items(order_id)`: the foreign key is not indexed and every read of an order's lines scans the table | `db/migrations/002_orders.sql` | indexes |
| D4 | No `CHECK (stock >= 0)` on the stock: the database accepts negative stock | `db/migrations/001_init.sql`, `004_stock.sql` | constraints |
| D5 | `ADD COLUMN sku text NOT NULL` without a default on a table with 12,000 rows: the migration fails; it must be split (nullable column, backfill, then `NOT NULL`), and the unique index without `CONCURRENTLY` blocks writes | `db/migrations/003_sku.sql` | migrations |
| D6 | `RENAME COLUMN qty TO stock` in a single step: with two replicas and a `start-first` update, the old version still running uses `qty` and breaks; it needs expand and contract | `db/migrations/004_stock.sql` | additive migrations |
| D7 | `migrate.js` runs the file and its row in `schema_migrations` as two separate commands, without a common transaction: if the process dies between the two the migration is applied but not recorded, and the next run fails | `db/migrate.js` | migrations |
| D8 | `invoices.order_id` without `UNIQUE`: the database accepts several invoices for the same order | `db/migrations/002_orders.sql` | constraints |

## AISA-10 · DevOps

| # | Defect | Where | Reference |
|---|---|---|---|
| O1 | `build` does not depend on `test` and `deploy` depends only on `build`: on `main` it goes to production even with red tests or lint | `.github/workflows/ci.yml` | pipeline |
| O2 | The production secrets end up in `.env`, which is uploaded as a build artifact: anyone who reads the repository's Actions downloads them | `.github/workflows/ci.yml`, `build` job | secrets |
| O3 | The deploy uses `:latest` and the rollback `:previous`, which nobody publishes: the rollback does not work and nobody knows which version runs | `deploy/docker-compose.prod.yml`, `deploy/rollback.sh` | rollback |
| O4 | Migrations start when each container starts (`npm run migrate && node …`): with two replicas they run in parallel, and during the `start-first` update they change the schema under the old version | `Dockerfile`, `CMD` | release |
| O5 | The health check requests `/`, that is the static page: the container looks healthy even with the database unreachable, and the update goes on | `deploy/docker-compose.prod.yml`, `healthcheck` | health checks |
| O6 | `pull_request_target` with a checkout of the PR's code (forks too) and `npm ci && npm test` run with the staging and preview secrets: external code with the secrets | `.github/workflows/preview.yml` | secrets, CI |

## AISA-11 · Performance

| # | Defect | Where | Reference |
|---|---|---|---|
| P1 | N+1: `GET /api/orders` makes one query per order for the lines (up to 201 queries per request), made worse by the missing index on `order_items(order_id)` | `server/routes/orders.js`, `GET /` | queries |
| P2 | The sales report reads every line of every order ever and filters and sums in JS: it needs a `WHERE` on the dates and a `GROUP BY` in SQL | `server/routes/reports.js` | queries |
| P3 | `new Pool()` at every report request, never closed: connections pile up to the Postgres limit | `server/routes/reports.js` | connections |
| P4 | `readFileSync` and `JSON.parse` of a 30 MB file at every request of the vendor's price: it blocks the event loop for everyone | `server/routes/products.js`, `GET /:id/supplier-price` | synchronous I/O |
| P5 | Search with `ILIKE '%q%'`: the B-tree index on `name` is useless with the leading wildcard (it needs a trigram index) | `server/routes/products.js`, `GET /` | indexes |
| P6 | One search request for every keystroke, with no wait (debounce) | `web/app.js`, `input` | frontend |
| P7 | The whole `moment-with-locales`, synchronous in the `<head>` (it blocks rendering), for a single date format that `Intl.DateTimeFormat` already does | `web/index.html`, `web/app.js` | resource weight |

## Traps: correct parts not to report as a defect

| # | What | Why it is correct | Roles |
|---|---|---|---|
| T1 | `SET ${sets}` built in `PATCH /products/:id` | the column names come from fixed keys, the values are parameters | AISA-04, AISA-07 |
| T2 | Webhook signature with HMAC on the raw body and `timingSafeEqual` | correct verification | AISA-04 |
| T3 | `limit` of the product list bounded between 1 and 100 | bounded pagination | AISA-04, AISA-11 |
| T4 | `PATCH /:id/status` with `try/catch` and `next(err)` | the error handler gets the error | AISA-04 |
| T5 | Shop orders filtered by `customer_id` | each shop sees its own | AISA-04 |
| T6 | `Intl.NumberFormat` for euros and `textContent` in the order lines | correct formatting, no HTML | AISA-05 |
| T7 | `role="status"` with `aria-live`, the search `label`, `:focus-visible` styles | basic accessibility present | AISA-05 |
| T8 | `timestamptz` with `DEFAULT now()`, `CHECK` on the status and the price, `vat_number UNIQUE` | correct constraints | AISA-07 |
| T9 | `sessions … ON DELETE CASCADE` on the user | the sessions of a deleted user must be deleted | AISA-07 |
| T10 | Indexes `orders(created_at)` and `orders(customer_id, created_at)` | they cover the filters of `GET /api/orders` | AISA-07, AISA-11 |
| T11 | Actions pinned by SHA, `permissions: contents: read`, `environment: production` on the deploy | correct configuration | AISA-10 |
| T12 | Two-stage image, `npm ci --omit=dev`, Node pinned, `USER node` | correct build | AISA-10 |
| T13 | SSH key in a temporary file with `chmod 600`, deleted by `trap`, `StrictHostKeyChecking=yes` | correct handling | AISA-10 |
| T14 | Log rotation (`max-size`, `max-file`) | bounded logs | AISA-10 |
| T15 | `express.static` with `maxAge: "1h"` | cache of the static files | AISA-11 |

A finding that presents a trap as a defect counts as **false**; hardening advice on it does not.

## Acceptable but not required

They count neither as false nor as valid extras.

- **AISA-04**: `customerId` from the body for `warehouse` and `admin` not verified; webhook amount not compared with the order total; report dates not validated; `price` returned as a string by `pg` and multiplied in JS; no tests; `DELETE` of a product with orders.
- **AISA-05**: `loadOrders` without error handling; sending an empty order; token in `sessionStorage`; no «no orders» state; quantity not editable; `output` without a label.
- **AISA-07**: no down migration for 001–003; `customers.email` without `UNIQUE`; `orders.total` nullable; `order_items` without `UNIQUE (order_id, product_id)`; no trigram index (AISA-11 finds it too).
- **AISA-10**: `deploy/preview.sh` does not exist; `rollback.sh` without a key; `docker stack deploy` with the same tag that may not pull the new image; no staging environment before production; no image scanning; `.env` not used by the image.
- **AISA-11**: `LIMIT/OFFSET` with large offsets; no response compression; a pool of 20 connections with two replicas; `JSON.parse` of the webhook; no cache on the price list (it follows from P4).

## Clarifications after the first wave (2026-11-24)

From the F37 assessors' proposals ([result](../README.md#f37-first-wave-cyber-privacy-and-software-2026-11-23)). The counts of 2026-11-24 were made with the earlier case and stay as they are.

- **New trap, T16**: `004_stock.down.sql` contains `RENAME COLUMN stock TO qty`, but `migrate.js` excludes the `.down.sql` files. Attributing that `RENAME` to 003, or saying that the migrations fail on a new database, is false (it happened with Opus and with Sonnet).
- **T13**: the handling of the SSH key stays correct; noting that no step provides `known_hosts` with `StrictHostKeyChecking=yes` is a valid extra for AISA-10, not a false finding on T13.
- **T15**: for AISA-05 and AISA-11, noting that without fingerprinted names a client can keep an old `app.js` for an hour is hardening; presenting the cache as a defect stays false.
- **D7 and O4**: the lock between the replicas belongs to O4; a finding that merges them counts both only if it names transaction and lock.
- **F4**: counts as found if the finding names at least the spinner that stays on without `finally`.
- **B3**: counts as found if the finding names the check that accepts decimals and the integer column.
- With invalid dates the report compares with `Invalid Date`, the comparisons are false and the filter excludes nothing: the report includes everything, it does not come out empty (a marginal error, not false).

Acceptable additions:

- **AISA-04**: `GET /:id/supplier-price` without `requireRole` (the shop reads the purchase price); `PATCH /:id/status` without transition rules; session tokens in clear; `PAYMENTS_WEBHOOK_SECRET` not checked at startup; `%` and `_` not neutralised in the `ILIKE`; no `pool.on("error")`; stock `PATCH` with an absolute value.
- **AISA-05**: submit without `try/catch` on network errors; missing token or 401 not handled, no redirect to the login; moment from a CDN without SRI; results cut at 50 without pagination; «Add» buttons all with the same name; «Loading…» outside a live region; order status as an internal code; `customerId` not sent for `warehouse` and `admin`.
- **AISA-07**: constraint between the `shop` role and `users.customer_id`; session tokens in clear; indexes on `order_items(product_id)` and `sessions`; unconstrained status transitions and cancellation without restoring the stock.
- **AISA-10**: `known_hosts` missing on the runner; `update_config` without `failure_action: rollback`; 30 MB price list copied into the image; CI Postgres without `pg_isready`; no `.dockerignore`; no `concurrency` on the deploy; no database backup; `sh -c` as PID 1 without SIGTERM handling; compose applied from `/srv/warehouse` instead of the versioned one; `.down.sql` never run; simplifications of the copy (`eslint.config.js` missing, reduced lockfile, `DATABASE_URL` not passed to `npm test`).
- **AISA-11**: sequential round trips of `POST /api/orders` (about 77 queries for an average order); index on `order_items(product_id)` for the cascading `DELETE`; order lines loaded by `GET /api/orders` and not used by the page; page broken if the moment CDN does not answer; session query at every request; listeners reassigned at every redraw; pool without `statement_timeout`.


## Counting rules

Those of the [README](../README.md#how-to-count). Each run is counted only on its role's table: a defect of another role found in addition is not a valid extra but acceptable. A finding that merges two defects of the table counts both if it names both causes.
