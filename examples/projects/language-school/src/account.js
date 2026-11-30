const db = require("./db");

// Right of access and portability: the signed-in user's data, in JSON.
async function exportMine(req, res) {
  const user = await db.one("SELECT id, email, role, newsletter, created_at FROM users WHERE id = $1", [req.session.user.id]);
  const students = await db.many("SELECT first_name, last_name, birth_date, phone, level FROM students WHERE user_id = $1 OR parent_id = $1", [user.id]);
  res.attachment("my-data.json").json({ user, students });
}

// Account deletion. Invoices stay: tax retention obligation.
async function deleteMine(req, res) {
  const id = req.session.user.id;
  await db.query("UPDATE users SET deleted_at = now() WHERE id = $1", [id]);
  await db.query("INSERT INTO audit_log (actor_id, action, target) VALUES ($1, 'account_deleted', $1)", [id]);
  req.session.destroy(() => res.json({ ok: true, message: "Account deleted. Invoices stay for tax obligations." }));
}

module.exports = { exportMine, deleteMine };
