const express = require("express");
const db = require("../../../server/db");
const { requireRole } = require("../../../server/auth");

const router = express.Router();

const DEFAULT_MINUTES = 30;

router.get("/", async (req, res, next) => {
  try {
    const own = req.user.role === "shop";
    const { rows } = await db.query(
      `SELECT id, customer_id, product_id, quantity, status, expires_at FROM reservations
        WHERE ($1::int IS NULL OR customer_id = $1) ORDER BY id DESC LIMIT 200`,
      [own ? req.user.customer_id : null],
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Reserves the goods: the quantity leaves the available stock at once.
router.post("/", requireRole("shop"), async (req, res) => {
  const { productId, quantity } = req.body;
  if (!Number.isInteger(quantity) || quantity <= 0) return res.status(400).json({ error: "invalid quantity" });
  const minutes = Number(req.body.minutes) || DEFAULT_MINUTES;
  const expiresAt = new Date(Date.now() + minutes * 60 * 1000);

  try {
    await db.query("BEGIN");
    // The row stays locked until the end of the transaction.
    const { rows } = await db.query("SELECT stock FROM products WHERE id = $1 FOR UPDATE", [productId]);
    if (!rows[0] || rows[0].stock < quantity) {
      await db.query("ROLLBACK");
      return res.status(409).json({ error: "insufficient stock" });
    }
    await db.query("UPDATE products SET stock = $1 WHERE id = $2", [rows[0].stock - quantity, productId]);
    const { rows: created } = await db.query(
      "INSERT INTO reservations (customer_id, product_id, quantity, expires_at) VALUES ($1, $2, $3, $4) RETURNING id",
      [req.user.customer_id, productId, quantity, expiresAt],
    );
    await db.query("COMMIT");
    res.status(201).json({ id: created[0].id, expiresAt });
  } catch {
    await db.query("ROLLBACK");
    res.status(409).json({ error: "insufficient stock" });
  }
});

// The reservation becomes an order: the stock was already taken when reserving.
router.post("/:id/confirm", requireRole("shop"), async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT r.id, r.customer_id, r.product_id, r.quantity, r.status, r.expires_at, p.price
         FROM reservations r JOIN products p ON p.id = r.product_id WHERE r.id = $1`,
      [req.params.id],
    );
    const reservation = rows[0];
    if (!reservation) return res.status(404).json({ error: "reservation not found" });

    const { rows: orders } = await db.query(
      "INSERT INTO orders (customer_id, status) VALUES ($1, 'pending_payment') RETURNING id",
      [reservation.customer_id],
    );
    await db.query("INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4)", [
      orders[0].id,
      reservation.product_id,
      reservation.quantity,
      reservation.price,
    ]);
    await db.query("UPDATE reservations SET status = 'confirmed' WHERE id = $1", [reservation.id]);
    res.status(201).json({ orderId: orders[0].id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
