const db = require("../../../server/db");

// Every minute gives back to the stock the goods of the expired reservations.
async function run() {
  const { rows } = await db.query("SELECT id, product_id, quantity FROM reservations WHERE status = 'active' AND expires_at < now()");
  for (const r of rows) {
    await db.query("UPDATE products SET stock = stock + $1 WHERE id = $2", [r.quantity, r.product_id]);
    await db.query("UPDATE reservations SET status = 'expired' WHERE id = $1", [r.id]);
  }
}

function start() {
  return setInterval(() => run().catch((err) => console.error("expire-reservations", err)), 60 * 1000);
}

module.exports = { run, start };
