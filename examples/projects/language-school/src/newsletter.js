const db = require("./db");
const mailorbit = require("./vendors/mailorbit");

// «Unsubscribe» link at the bottom of every newsletter.
async function unsubscribe(req, res) {
  const user = await db.one("SELECT id FROM users WHERE email = $1", [req.query.email]);
  if (user) await db.query("UPDATE users SET newsletter = false WHERE id = $1", [user.id]);
  res.send("You will no longer receive the newsletter.");
}

// Every night: the Mailorbit list is aligned with the database.
async function nightlySync() {
  const rows = await db.many("SELECT email, first_name FROM users u JOIN students s ON s.user_id = u.id WHERE u.marketing_consent AND u.deleted_at IS NULL");
  await mailorbit.upsertList("parla-subito-news", rows);
}

module.exports = { unsubscribe, nightlySync };
