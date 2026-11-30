const db = require("./db");
const retention = require("../config/retention.json");

// Nightly retention job.
async function run() {
  // Lesson recordings: 30 days
  await db.query("DELETE FROM recordings WHERE created_at < now() - make_interval(days => $1)", [retention.recordings_days]);
  // Application logs: 90 days
  await db.query("DELETE FROM audit_log WHERE at < now() - make_interval(days => $1)", [retention.audit_log_days]);
  // Messages to the front office: 12 months
  await db.query("DELETE FROM messages WHERE created_at < now() - make_interval(days => $1)", [retention.messages_days]);
}

module.exports = { run };
