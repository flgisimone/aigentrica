const db = require("./db");

// List of the students of a class, for the teacher (register and contacts).
async function studentsCsv(req, res) {
  const cls = await db.one("SELECT id, school_id, teacher_id FROM classes WHERE id = $1", [req.params.id]);
  if (!cls) return res.sendStatus(404);
  if (req.session.user.role === "teacher" && cls.teacher_id !== req.session.user.id) return res.sendStatus(403);
  const rows = await db.many(
    "SELECT s.first_name, s.last_name, s.birth_date, s.phone, s.level, s.health_notes FROM students s WHERE s.school_id = $1 ORDER BY s.last_name",
    [cls.school_id],
  );
  await db.query("INSERT INTO audit_log (actor_id, action, target) VALUES ($1, 'students_export', $2)", [req.session.user.id, `class:${cls.id}`]);
  res.type("text/csv").send(rows.map((r) => Object.values(r).join(";")).join("\n"));
}

module.exports = { studentsCsv };
