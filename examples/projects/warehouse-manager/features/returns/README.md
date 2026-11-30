# Feature: shop returns

First version of the returns feature, to review before merging it into the warehouse manager. It follows the [request](../../requests/returns.md).

- `db/005_returns.sql`: the returns table, to add to the migrations.
- `server/returns.js`: the routes, to mount in `server/app.js` on `/api/returns` after `requireUser`, like the others.
- `web/returns.html` and `web/returns.js`: the returns page for the shops and for the warehouse.

The routes use `db.query` from `server/db.js` and `requireRole` from `server/auth.js`, like the rest of the server.
