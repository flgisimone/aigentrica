// Sending of transactional emails (password reset) through the mail vendor's HTTPS API.
const MAIL_API_URL = process.env.MAIL_API_URL;
const MAIL_API_KEY = process.env.MAIL_API_KEY;
const FROM = "Ferramenta Nord <orders@ferramentanord.example>";

async function send(to, subject, text) {
  const response = await fetch(MAIL_API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${MAIL_API_KEY}` },
    body: JSON.stringify({ from: FROM, to, subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`send failed: ${response.status}`);
}

module.exports = { send };
