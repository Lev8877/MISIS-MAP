const $ = id => document.getElementById(id);
let notes = [], rooms = [], locations = [], editing = null, postgres = false;

function message(text, error = false) {
  $("message").textContent = text;
  $("message").classList.toggle("error", error);
}

async function api(path, method = "GET", body) {
  const response = await fetch("/api/db" + path, {
    method, headers: body === undefined ? {} : {"Content-Type": "application/json"},
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Ошибка запроса");
  return data;
}

async function action(callback) {
  try { await callback(); } catch (error) { message(error.message, true); }
}

function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function button(text, callback, className = "secondary") {
  const item = element("button", text, className);
  item.type = "button";
  item.onclick = () => action(callback);
  return item;
}

function options(select, rows, value, label) {
  select.replaceChildren(...rows.map(row => new Option(label(row), value(row))));
}

function table(container, rows) {
  if (!rows.length) { container.replaceChildren(element("p", "Нет данных")); return; }
  const fields = Object.keys(rows[0]), result = element("table"), head = element("tr");
  for (const field of fields) head.append(element("th", field));
  const thead = element("thead"); thead.append(head); result.append(thead);
  const body = element("tbody");
  for (const row of rows) {
    const tr = element("tr");
    for (const field of fields) tr.append(element("td", row[field] ?? "—"));
    body.append(tr);
  }
  result.append(body); container.replaceChildren(result);
}

function resetNote() {
  editing = null; $("note-form").reset(); $("note-submit").textContent = "Добавить заметку";
  $("note-cancel").hidden = true;
}

async function loadAudit() { table($("audit"), await api("/audit")); }

async function loadNotes() {
  notes = await api("/notes");
  $("notes").replaceChildren(...notes.map(note => {
    const item = element("article", undefined, "item");
    const room = rooms.find(row => row.id === note.room_id);
    item.append(element("h3", note.title), element("p", `${room?.name || note.room_id} · приоритет ${note.priority}`, "muted"), element("p", note.text));
    const actions = element("div", undefined, "actions");
    actions.append(button("Изменить", () => {
      editing = note.id; $("note-room").value = note.room_id; $("note-title").value = note.title;
      $("note-text").value = note.text; $("note-priority").value = note.priority;
      $("note-submit").textContent = "Сохранить изменения"; $("note-cancel").hidden = false;
      $("note-title").focus();
    }));
    const procedure = button("Приоритет через процедуру", async () => {
      const priority = Number($("note-priority").value);
      await api(`/notes/${note.id}/priority`, "POST", {priority});
      await Promise.all([loadNotes(), loadAudit()]);
      message(`Процедура установила приоритет ${priority}`);
    });
    procedure.disabled = !postgres;
    procedure.title = "Берёт значение из поля «Приоритет» в форме выше";
    actions.append(procedure, button("Удалить", async () => {
      await api(`/notes/${note.id}`, "DELETE");
      if (editing === note.id) resetNote();
      await Promise.all([loadNotes(), loadAudit()]); message("Заметка удалена");
    }, "danger"));
    item.append(actions); return item;
  }));
  if (!notes.length) $("notes").append(element("p", "Заметок пока нет"));
}

$("note-form").onsubmit = event => {
  event.preventDefault();
  action(async () => {
    const data = {room_id: Number($("note-room").value), title: $("note-title").value,
      text: $("note-text").value, priority: Number($("note-priority").value)};
    await api(editing === null ? "/notes" : `/notes/${editing}`, editing === null ? "POST" : "PUT", data);
    resetNote(); await Promise.all([loadNotes(), loadAudit()]); message("Заметка сохранена");
  });
};
$("note-cancel").onclick = resetNote;
$("audit-refresh").onclick = () => action(loadAudit);

async function loadSaved() {
  const [routes, stats] = await Promise.all([api("/saved-routes?order=" + $("saved-order").value), api("/saved-routes/stats")]);
  $("saved-stats").textContent = `Всего: ${stats.total} · Лестница: ${stats.by_mode.stairs} · Лифт: ${stats.by_mode.elevator}`;
  $("saved-list").replaceChildren(...routes.map(route => {
    const item = element("article", undefined, "item");
    const from = locations.find(row => row.id === route.from_id), to = locations.find(row => row.id === route.to_id);
    item.append(element("h3", route.name), element("p", `${from?.name || route.from_id} → ${to?.name || route.to_id}`),
      element("p", `${route.mode === "stairs" ? "По лестнице" : "На лифте"} · ${new Date(route.created_at * 1000).toLocaleString("ru-RU")}`, "muted"));
    const link = element("a", "Открыть на карте"); link.href = "/?saved=" + encodeURIComponent(route.id);
    item.append(link);
    const form = element("form", undefined, "rename"), input = element("input");
    input.value = route.name; input.maxLength = 120; input.required = true; input.setAttribute("aria-label", "Новое название маршрута");
    form.append(input, element("button", "Переименовать"));
    form.onsubmit = event => { event.preventDefault(); action(async () => {
      await api(`/saved-routes/${route.id}`, "PATCH", {name: input.value});
      await loadSaved(); message("Название изменено");
    }); };
    item.append(form, button("Удалить", async () => {
      await api(`/saved-routes/${route.id}`, "DELETE"); await loadSaved(); message("Маршрут удалён");
    }, "danger"));
    return item;
  }));
  if (!routes.length) $("saved-list").append(element("p", "Сохранённых маршрутов пока нет"));
}

$("saved-form").onsubmit = event => {
  event.preventDefault(); action(async () => {
    await api("/saved-routes", "POST", {name: $("saved-name").value, from_id: $("saved-from").value,
      to_id: $("saved-to").value, mode: $("saved-mode").value});
    await loadSaved(); message("Маршрут сохранён в Redis");
  });
};
$("saved-refresh").onclick = () => action(loadSaved);
$("saved-order").onchange = () => action(loadSaved);

async function loadReport() {
  const query = new URLSearchParams({floor: $("report-floor").value, category: $("report-category").value});
  const result = await api(`/reports/${$("report-name").value}?${query}`);
  $("report-sql").textContent = result.sql; table($("report-result"), result.rows);
}
$("report-form").onsubmit = event => { event.preventDefault(); action(loadReport); };

async function init() {
  const [status, roomRows, response] = await Promise.all([api("/status"), api("/rooms"), fetch("/api/locations")]);
  if (!response.ok) throw new Error("Не удалось загрузить объекты карты");
  rooms = roomRows; locations = await response.json(); postgres = status.procedure;
  $("connections").textContent = `${status.sql === "postgresql" ? "PostgreSQL" : "SQLite"} подключена · Redis ${status.redis ? "подключён" : "недоступен"}`;
  options($("note-room"), rooms, row => row.id, row => `${row.name} · ${row.floor} этаж`);
  const label = row => `${row.name} · ${row.position.z} этаж`;
  for (const name of ["saved-from", "saved-to"]) options($(name), locations, row => row.id, label);
  $("saved-from").value = "cloakroom-1"; $("saved-to").value = "b836";
  options($("report-floor"), [-1,1,2,3,4,5,6,7,8,9,10], value => value, value => `${value} этаж`);
  $("report-floor").value = "3";
  await Promise.all([loadNotes(), loadAudit(), loadReport()]);
  if (status.redis) await loadSaved();
  else message("Карта и SQL доступны. Для сохранения маршрутов запустите Redis.", true);
}
action(init);
