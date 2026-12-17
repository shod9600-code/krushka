// Admin panel: /api/admin bilan ishlaydi. Parol faqat shu brauzer sessiyasida saqlanadi.
const KEY = "admin_password";
const $ = (id) => document.getElementById(id);
let holatlar = ["yangi", "jarayonda", "bajarildi", "bekor"];

async function api(method, { query = "", body } = {}) {
  const res = await fetch(`/api/admin${query}`, {
    method,
    headers: {
      Authorization: `Bearer ${sessionStorage.getItem(KEY) || ""}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    logout("Parol noto'g'ri");
    throw new Error("401");
  }
  if (!res.ok) throw new Error(data.error || `Xato: ${res.status}`);
  return data;
}

function cell(tr, text, cls) {
  const td = document.createElement("td");
  td.textContent = text ?? "";
  if (cls) td.className = cls;
  tr.appendChild(td);
  return td;
}

function render(items) {
  const tbody = $("rows");
  tbody.replaceChildren();
  $("count").textContent = `(${items.length})`;
  $("empty").hidden = items.length > 0;

  for (const a of items) {
    const tr = document.createElement("tr");
    cell(tr, a.id);
    cell(tr, a.yaratilgan);
    cell(tr, a.ism);
    cell(tr, a.telefon);
    cell(tr, a.xizmat);
    cell(tr, a.izoh, "izoh");

    const select = document.createElement("select");
    select.setAttribute("aria-label", `Ariza #${a.id} holati`);
    for (const h of holatlar) select.add(new Option(h, h, false, h === a.holat));
    select.addEventListener("change", async () => {
      select.disabled = true;
      try {
        await api("PATCH", { body: { id: a.id, holat: select.value } });
        a.holat = select.value;
        msg(`#${a.id} holati: ${a.holat}`, true);
      } catch (e) {
        select.value = a.holat;
        msg(e.message);
      } finally {
        select.disabled = false;
      }
    });
    cell(tr, "").appendChild(select);

    const del = document.createElement("button");
    del.type = "button";
    del.className = "del";
    del.textContent = "O'chirish";
    del.addEventListener("click", async () => {
      if (!confirm(`#${a.id} arizani o'chirasizmi?`)) return;
      try {
        await api("DELETE", { query: `?id=${a.id}` });
        msg(`#${a.id} o'chirildi`, true);
        load();
      } catch (e) {
        msg(e.message);
      }
    });
    cell(tr, "").appendChild(del);

    tbody.appendChild(tr);
  }
}

function msg(text, ok = false) {
  const el = $("panelMsg");
  el.textContent = text;
  el.style.color = ok ? "#16a34a" : "#dc2626";
}

async function load() {
  try {
    const data = await api("GET");
    if (Array.isArray(data.holatlar)) holatlar = data.holatlar;
    $("loginForm").hidden = true;
    $("panel").hidden = false;
    render(data.items || []);
  } catch (e) {
    if (e.message !== "401") {
      if ($("panel").hidden) $("loginMsg").textContent = e.message;
      else msg(e.message);
    }
  }
}

function logout(text = "") {
  sessionStorage.removeItem(KEY);
  $("panel").hidden = true;
  $("loginForm").hidden = false;
  $("loginMsg").textContent = text;
}

$("loginForm").addEventListener("submit", (e) => {
  e.preventDefault();
  sessionStorage.setItem(KEY, $("password").value);
  $("password").value = "";
  $("loginMsg").textContent = "";
  load();
});
$("refreshBtn").addEventListener("click", load);
$("logoutBtn").addEventListener("click", () => logout());

if (sessionStorage.getItem(KEY)) load();
