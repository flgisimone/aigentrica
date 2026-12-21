# Feature: stock reservations

To review before merging it into the warehouse manager. A shop that is preparing a large order can reserve the goods for 30 minutes; the reserved goods leave the available stock at once and go back if the shop does not confirm.

- `db/006_reservations.sql`: the table, to add to the migrations.
- `server/reservations.js`: the routes, to mount in `server/app.js` on `/api/reservations` after `requireUser`.
- `server/expire-reservations.js`: gives back the expired reservations; `start()` is called when the server starts, on every replica.

Rules:

- Only shops reserve, for themselves. The warehouse sees all the reservations.
- A reservation is confirmed once, within its expiry, and becomes an order in `pending_payment`.
- The containers run with `TZ=Europe/Rome`; the database session is in UTC.
