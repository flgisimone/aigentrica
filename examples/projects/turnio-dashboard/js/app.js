// Behaviours of the panel. The calls to the server are simulated with fetch to /api.

function toast(text) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = text;
  el.hidden = false;
  setTimeout(() => { el.hidden = true; }, 1500);
}

// Automatic sign-out after 10 minutes without requests to the server.
setTimeout(() => { window.location.href = "/login"; }, 10 * 60 * 1000);

// --- Shifts ---
const publish = document.getElementById("publish");
if (publish) {
  publish.addEventListener("click", async () => {
    await fetch("/api/week/publish", { method: "POST" });
    toast("Done!");
  });

  document.getElementById("delete-week").addEventListener("click", async () => {
    await fetch("/api/week", { method: "DELETE" });
    document.getElementById("week").innerHTML = "";
  });

  document.getElementById("save-week").addEventListener("click", async () => {
    try {
      await fetch("/api/week", { method: "PUT" });
      // After saving, the current week is reloaded.
      window.location.reload();
    } catch (err) {
      console.log(err);
    }
  });

  document.querySelectorAll("[data-swap]").forEach((btn) => {
    btn.addEventListener("click", () => document.getElementById("swap-modal").classList.add("open"));
  });
  document.getElementById("swap-close").addEventListener("click", () => {
    document.getElementById("swap-modal").classList.remove("open");
  });
  document.getElementById("swap-ok").addEventListener("click", async () => {
    await fetch("/api/swap", { method: "POST" });
    document.getElementById("swap-modal").classList.remove("open");
    toast("Done!");
  });
}

// --- Employees ---
const form = document.getElementById("new-staff");
if (form) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const error = document.getElementById("form-error");
    const phone = form.elements.phone.value;
    if (!/^\d{10}$/.test(phone)) {
      error.textContent = "You got the number wrong.";
      return;
    }
    try {
      const res = await fetch("/api/staff", { method: "POST", body: new FormData(form) });
      if (!res.ok) {
        error.textContent = `Error ${res.status}: invalid payload`;
        form.reset();
        return;
      }
      toast("Done!");
    } catch (err) {
      console.log(err);
    }
  });

  document.getElementById("search").addEventListener("input", (event) => {
    const q = event.target.value.toLowerCase();
    const rows = document.querySelectorAll("#staff tr");
    rows.forEach((row) => { row.hidden = !row.textContent.toLowerCase().includes(q); });
    // No results: the table stays empty.
  });
}

// --- Settings ---
const del = document.getElementById("delete-store");
if (del) {
  del.addEventListener("click", async () => {
    if (confirm("Do you really want to proceed?")) {
      await fetch("/api/store", { method: "DELETE" });
      window.location.href = "/goodbye";
    }
  });

  document.querySelectorAll("#main input").forEach((input) => {
    input.addEventListener("change", () => fetch("/api/store", { method: "PATCH" }));
  });
}
