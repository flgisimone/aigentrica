const token = sessionStorage.getItem("token");
const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
const euro = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

const search = document.getElementById("search");
const products = document.getElementById("products");
const loading = document.getElementById("loading");
const lines = document.getElementById("lines");
const total = document.getElementById("total");
const status = document.getElementById("status");
const order = new Map(); // productId -> { product, quantity }

async function loadProducts(q) {
  loading.hidden = false;
  const res = await fetch(`/api/products?q=${encodeURIComponent(q)}`, { headers });
  const list = await res.json();
  loading.hidden = true;
  products.innerHTML = list
    .map((p) => `<li><span>${p.name}</span> · ${euro.format(p.price)} · available ${p.stock} <button type="button" data-id="${p.id}">Add</button></li>`)
    .join("");
  products.querySelectorAll("button").forEach((b) => {
    b.addEventListener("click", () => add(list.find((p) => String(p.id) === b.dataset.id)));
  });
}

search.addEventListener("input", () => loadProducts(search.value));

function add(product) {
  const line = order.get(product.id) || { product, quantity: 0 };
  line.quantity += 1;
  order.set(product.id, line);
  renderOrder();
}

function renderOrder() {
  lines.innerHTML = "";
  let sum = 0;
  for (const { product, quantity } of order.values()) {
    sum += product.price * quantity;
    const li = document.createElement("li");
    li.textContent = `${product.name} × ${quantity} `;
    const remove = document.createElement("span");
    remove.className = "remove";
    remove.textContent = "✕";
    remove.title = "Remove";
    remove.addEventListener("click", () => {
      order.delete(product.id);
      renderOrder();
    });
    li.append(remove);
    lines.append(li);
  }
  total.value = euro.format(sum);
}

document.getElementById("order").addEventListener("submit", async (e) => {
  e.preventDefault();
  const lines = [...order.values()].map(({ product, quantity }) => ({ productId: product.id, quantity }));
  status.textContent = "Sending…";
  const res = await fetch("/api/orders", { method: "POST", headers, body: JSON.stringify({ lines }) });
  const body = await res.json();
  status.textContent = `Order ${body.id} created: ${euro.format(body.total)}.`;
  order.clear();
  renderOrder();
  loadOrders();
});

async function loadOrders() {
  const res = await fetch("/api/orders", { headers });
  const list = await res.json();
  document.getElementById("orders").innerHTML = list
    .map((o) => `<li>#${o.id} · ${moment(o.created_at).locale("en-gb").format("D MMM, HH:mm")} · ${o.status} · ${euro.format(o.total)}</li>`)
    .join("");
}

loadProducts("");
loadOrders();
