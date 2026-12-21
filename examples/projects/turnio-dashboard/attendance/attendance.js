// Attendance page. The calls to the server are simulated with fetch to /api.
const month = document.getElementById("month");
const error = document.getElementById("error");
const inputs = [...document.querySelectorAll("#rows input")];

// Corrections in hours, for example 2 or -1.
inputs.forEach((input) => {
  input.addEventListener("change", () => {
    input.value = parseInt(input.value, 10) || 0;
  });
});

document.getElementById("reset").addEventListener("click", () => {
  inputs.forEach((input) => { input.value = 0; });
});

document.getElementById("preview").addEventListener("click", () => {
  window.location.href = `/api/attendance/preview?month=${month.value}`;
});

document.getElementById("send").addEventListener("click", async () => {
  error.textContent = "";
  const corrections = inputs.map((input) => ({ id: input.closest("tr").dataset.id, hours: Number(input.value) }));
  const res = await fetch("/api/attendance/send", { method: "POST", body: JSON.stringify({ month: month.value, corrections }) });
  if (!res.ok) {
    const { rows } = await res.json(); // for example [{ id: 22, code: "ERR_OVERLAP" }]
    error.textContent = rows.map((r) => `Row ${r.id}: ${r.code}`).join(", ");
    return;
  }
  document.getElementById("toast").textContent = "File sent to Studio Paghe Rossi.";
  document.getElementById("toast").hidden = false;
  document.querySelectorAll("#rows input, #send, #reset").forEach((el) => { el.disabled = true; });
});
