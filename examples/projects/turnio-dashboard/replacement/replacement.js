// Prototype of the replacement flow. The calls to the server are simulated.
const employees = [
  { id: "giulia", name: "Giulia R.", role: "floor", today: "18:00–23:30" },
  { id: "luca", name: "Luca B.", role: "kitchen", today: "17:00–23:00" },
  { id: "sara", name: "Sara M.", role: "bar", today: "17:00–23:30" },
  { id: "marta", name: "Marta F.", role: "floor", today: null },
  { id: "paolo", name: "Paolo D.", role: "floor", today: null },
  { id: "andrea", name: "Andrea C.", role: "kitchen", today: null },
];

function show(step) {
  document.querySelectorAll(".step").forEach((s) => { s.hidden = s.id !== `step-${step}`; });
  if (step === 2) {
    document.getElementById("reason").value = "";
    document.getElementById("certificate").value = "";
    document.getElementById("notes").value = "";
  }
  if (step === 3) renderCandidates();
}

document.querySelectorAll("[data-next]").forEach((b) => {
  b.addEventListener("click", () => {
    const step = Number(b.dataset.next);
    const missing = !document.getElementById("reason").value || !document.getElementById("certificate").value;
    if (step === 3 && missing) return;
    show(step);
  });
});

function renderCandidates() {
  const absent = document.getElementById("absent").value;
  document.getElementById("candidates").innerHTML = employees
    .filter((e) => e.id !== absent)
    .map((e) => `<button class="btn btn-secondary" data-ask="${e.id}">${e.name}</button>`)
    .join("");
  document.querySelectorAll("[data-ask]").forEach((b) => b.addEventListener("click", () => ask(b.dataset.ask)));
}

// The notification leaves as soon as a name is touched.
async function ask(id) {
  await fetch("/api/replacements", { method: "POST", body: JSON.stringify({ id }) }).catch(() => {});
  const toast = document.getElementById("toast");
  toast.textContent = "Request sent.";
  toast.hidden = false;
  setTimeout(() => { window.location.href = "../index.html"; }, 1500);
}

// Answers of the employees, every 30 seconds.
setInterval(async () => {
  const res = await fetch("/api/replacements/latest").catch(() => null);
  if (!res || !res.ok) return;
  const answer = await res.json();
  if (answer.status === "accepted") console.log("accepted", answer.id);
  if (answer.status === "rejected" || answer.status === "expired") console.log("not available", answer.id);
}, 30 * 1000);
