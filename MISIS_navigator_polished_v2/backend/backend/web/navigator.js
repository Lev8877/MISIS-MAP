import {floorName, optionName, searchLocations, resolveLocation} from "./search.js";

const $ = id => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const fromInput = $("from-input"), toInput = $("to-input"), svg = $("map-svg"), container = $("map-container");
const modeInputs = [...document.querySelectorAll('input[name="travel-mode"]')];
let floors = [], locations = [], current = 1, pick = "to", route = null, revision = 0, controller = null;
let view = [0,0,900,1280], factor = 1, drag = null;

function make(tag, attributes = {}, text = null) {
  const element = document.createElementNS(NS, tag);
  for (const [name,value] of Object.entries(attributes)) element.setAttribute(name,String(value));
  if (text !== null) element.textContent = text;
  return element;
}
function resolve(input) { return resolveLocation(locations, input.value, input.dataset.locationId); }
function status(text,error = false) { $("status").textContent = text; $("status").classList.toggle("error",error); }
function setPick(value) {
  pick = value;
  for (const key of ["from","to"]) $("pick-"+key).setAttribute("aria-pressed",String(key === value));
}
function travelMode() { return modeInputs.find(input => input.checked)?.value || null; }
function needsTransition() {
  const from = resolve(fromInput), to = resolve(toInput);
  return Boolean(from && to && from.position.z !== to.position.z);
}
function updateTravelChoice(reset = false) {
  if (reset) for (const input of modeInputs) input.checked = false;
  $("travel-choice").hidden = !needsTransition();
}
function invalidate(resetMode = false) {
  revision++; controller?.abort(); route = null;
  $("route-result").hidden = true; $("route-floors").hidden = true;
  $("build-route").disabled = false; $("build-route").textContent = "Построить маршрут";
  updateTravelChoice(resetMode); drawRoute(); drawTabs();
}
function setupSearch(input, results) {
  let matches = [], active = -1;
  function close() {
    results.hidden = true; input.setAttribute("aria-expanded","false");
    input.removeAttribute("aria-activedescendant"); active = -1;
  }
  function choose(item) {
    input.value = optionName(item); input.dataset.locationId = item.id;
    close(); invalidate(true); drawLocations();
    status(needsTransition() ? "Выберите, как перейти между этажами: по лестнице или на лифте." : "Точка выбрана. Постройте маршрут.");
  }
  function highlight(index) {
    active = index;
    for (const [i,option] of [...results.querySelectorAll('[role="option"]')].entries()) {
      option.setAttribute("aria-selected",String(i === active));
      if (i === active) {
        input.setAttribute("aria-activedescendant",option.id);
        option.scrollIntoView({block:"nearest"});
      }
    }
  }
  function open() {
    matches = searchLocations(locations,input.value);
    if (!input.value.trim()) matches = matches.filter(item => item.position.z === current);
    matches = matches.slice(0,60); active = -1;
    const options = matches.map((item,index) => {
      const option = document.createElement("button");
      option.type = "button"; option.role = "option"; option.tabIndex = -1;
      option.id = `${input.id}-option-${index}`; option.textContent = optionName(item);
      option.setAttribute("aria-selected","false");
      option.addEventListener("pointerdown",event => event.preventDefault());
      option.addEventListener("click",() => choose(item));
      return option;
    });
    if (!options.length) {
      const note = document.createElement("p"); note.className = "search-empty";
      note.textContent = "Ничего не найдено. Попробуйте номер, название или этаж.";
      options.push(note);
    }
    results.replaceChildren(...options); results.hidden = false;
    input.setAttribute("aria-expanded","true"); input.removeAttribute("aria-activedescendant");
  }
  input.addEventListener("input",() => {
    delete input.dataset.locationId;
    invalidate(true); drawLocations(); open();
    status("Выберите подходящую точку из списка.");
  });
  input.addEventListener("focus",() => { setPick(input === fromInput ? "from" : "to"); if (locations.length) open(); });
  input.addEventListener("blur",() => setTimeout(close,100));
  input.addEventListener("keydown",event => {
    if (event.key === "Escape") { close(); return; }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault(); if (results.hidden) open();
      if (matches.length) highlight(active < 0 ? (event.key === "ArrowDown" ? 0 : matches.length-1)
        : (active + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
    } else if (event.key === "Enter" && !results.hidden) {
      if (active >= 0) { event.preventDefault(); choose(matches[active]); }
      else if (matches.length === 1) { event.preventDefault(); choose(matches[0]); }
      else if (!resolve(input)) {
        event.preventDefault(); status("Найдено несколько точек. Выберите нужную в списке.",true);
      } else close();
    }
  });
  return {close,choose};
}
const searches = new Map([
  [fromInput,setupSearch(fromInput,$("from-results"))],
  [toInput,setupSearch(toInput,$("to-results"))]
]);

function select(item) {
  const input = pick === "from" ? fromInput : toInput;
  searches.get(input).choose(item);
  if (pick === "from") setPick("to");
}
function drawTabs() {
  const visited = new Set(route?.points.map(point => point.z) || []);
  $("floor-tabs").replaceChildren(...floors.slice().sort((a,b) => a.id-b.id).map(floor => {
    const button = document.createElement("button"); button.type = "button";
    button.textContent = floor.id === -1 ? "−1" : String(floor.id);
    button.className = [floor.id === current ? "active" : "",visited.has(floor.id) ? "on-route" : ""].join(" ");
    button.setAttribute("aria-label",floorName(floor.id)); button.setAttribute("aria-pressed",String(floor.id === current));
    button.addEventListener("click",() => showFloor(floor.id)); return button;
  }));
}
function applyView() { svg.setAttribute("viewBox",view.join(" ")); $("zoom-value").textContent = `${Math.round(factor*100)}%`; }
function fit() {
  const floor = floors.find(item => item.id === current); if (!floor) return;
  factor = 1; view = [0,0,floor.width,floor.height]; applyView();
}
function zoom(multiplier) {
  const floor = floors.find(item => item.id === current); if (!floor) return;
  const next = Math.max(1,Math.min(5,factor*multiplier));
  const cx = view[0]+view[2]/2, cy = view[1]+view[3]/2; factor = next;
  view = [cx-floor.width/factor/2,cy-floor.height/factor/2,floor.width/factor,floor.height/factor];
  if (factor === 1) fit(); else applyView();
}
function focusPortraitPlan() {
  if (!container.classList.contains("portrait")) return;
  const floor = floors.find(item => item.id === current);
  const point = route?.points.find(item => item.z === current)
    || [resolve(fromInput)?.position,resolve(toInput)?.position].find(item => item?.z === current);
  const x = point?.x ?? floor.width/2, y = point?.y ?? 0;
  container.scrollTo({left:Math.max(0,x/floor.width*svg.clientWidth-container.clientWidth/2),
    top:Math.max(0,y/floor.height*svg.clientHeight-container.clientHeight/2)});
}
function showFloor(number) {
  const floor = floors.find(item => item.id === number); if (!floor) return;
  current = number;
  $("map-title").replaceChildren(document.createTextNode(floorName(number)),Object.assign(document.createElement("span"),{className:"title-dot",textContent:"."}));
  $("floor-chip").textContent = `Б / ${number === -1 ? "−1" : String(number).padStart(2,"0")}`;
  $("floor-image").setAttribute("href",floor.imageUrl);
  $("floor-image").setAttribute("width",floor.width); $("floor-image").setAttribute("height",floor.height);
  svg.setAttribute("width",floor.width); svg.setAttribute("height",floor.height);
  svg.setAttribute("aria-label",`Корпус Б, ${floorName(number)}`);
  const portrait = floor.height > floor.width;
  container.classList.toggle("portrait",portrait);
  $("fit-map").setAttribute("aria-label",portrait ? "Сбросить масштаб по ширине карты" : "Показать весь этаж");
  svg.style.aspectRatio = `${floor.width} / ${floor.height}`;
  $("map-pan-hint").textContent = portrait ? "Крупный план: прокручивайте внутри карты или перетаскивайте фон" : "Перетаскивайте фон для перемещения";
  $("floor-description").textContent = number === -1 ? "Гардероб и переходы" : number === 1 ? "Вход и библиотека" : number === 2 ? "Аудитории второго этажа" : "Типовая планировка";
  $("location-count").textContent = `${locations.filter(item => item.position.z === number).length} объектов на этаже`;
  $("plan-note").textContent = number < 3
    ? "Схематичный план по предоставленному рисунку. Расположение и размеры приблизительные. Лестница A и лифты L1–L4 соединяют все этажи."
    : "Типовой план этажей 3–10. Лестница A и лифты L1–L4 соединяют все этажи; лестница B — этажи 3–10. Помещения без исходного номера отмечены знаком «?».";
  $("source-link").href = number === -1 ? "/source-plans/basement.png" : number === 1 ? "/source-plans/floor1.png" : number === 2 ? "/source-plans/floor2.png" : "/source-plans/floor3.png";
  fit(); drawTabs(); drawLocations(); drawRoute(); drawRouteFloors();
  requestAnimationFrame(focusPortraitPlan);
}
function drawLocations() {
  const from = resolve(fromInput)?.id, to = resolve(toInput)?.id;
  $("location-layer").replaceChildren(...locations.filter(item => item.position.z === current).map(item => {
    const {x,y} = item.position;
    const group = make("g",{class:["map-location",item.type,item.id === from ? "selected-from" : "",item.id === to ? "selected-to" : ""].join(" "),role:"button",tabindex:0,"aria-label":optionName(item),"data-id":item.id});
    group.append(make("title",{},optionName(item)),make("circle",{cx:x,cy:y,r:16,class:"hit"}),make("circle",{cx:x,cy:y,r:5,class:"dot"}));
    group.addEventListener("click",() => select(item));
    group.addEventListener("keydown",event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(item); } });
    return group;
  }));
}
function drawRoute() {
  const layer = $("route-layer"); layer.replaceChildren(); if (!route) return;
  let segment = [];
  const flush = () => {
    if (segment.length > 1) {
      const points = segment.map(point => `${point.x},${point.y}`).join(" ");
      layer.append(make("polyline",{points,class:"path-shadow"}),make("polyline",{points,class:"path-line"}));
    }
    segment = [];
  };
  for (const point of route.points) { if (point.z === current) segment.push(point); else flush(); }
  flush();
  for (const [point,label,fill] of [[route.points[0],"А","#087b67"],[route.points.at(-1),"Б","#b77d2a"]]) {
    if (point.z === current) layer.append(make("circle",{cx:point.x,cy:point.y,r:12,fill,class:"route-endpoint"}),make("text",{x:point.x,y:point.y,class:"marker-label"},label));
  }
  for (let index = 1; index < route.points.length; index++) {
    const a = route.points[index-1], b = route.points[index]; if (a.z === b.z) continue;
    const point = a.z === current ? a : b.z === current ? b : null;
    if (point) layer.append(make("circle",{cx:point.x,cy:point.y,r:9,fill:"#087b67",stroke:"white","stroke-width":2}),make("text",{x:point.x,y:point.y,class:"marker-label"},"↕"));
  }
}
function drawRouteFloors() {
  const nav = $("route-floors"); if (!route) { nav.hidden = true; return; }
  const caption = Object.assign(document.createElement("span"),{className:"route-caption",textContent:"Ваш путь:"});
  nav.replaceChildren(caption,...[...new Set(route.points.map(point => point.z))].map(number => {
    const button = document.createElement("button"); button.type = "button"; button.textContent = floorName(number);
    button.classList.toggle("active",number === current); button.addEventListener("click",() => showFloor(number)); return button;
  }));
  nav.hidden = false;
}
async function api(path,options = {}) {
  const response = await fetch("/api"+path,options), value = await response.json();
  if (!response.ok) throw new Error(value.message || "Ошибка сервера"); return value;
}
async function buildRoute() {
  for (const search of searches.values()) search.close();
  const from = resolve(fromInput), to = resolve(toInput);
  invalidate(); drawLocations();
  if (!from || !to) {
    status("Выберите конкретную точку из подсказок: один этаж может содержать несколько объектов.",true);
    (!from ? fromInput : toInput).focus(); return;
  }
  if (needsTransition() && !travelMode()) {
    status("Как добраться на другой этаж? Выберите лестницу или лифт.",true);
    modeInputs[0].focus(); return;
  }
  fromInput.value = optionName(from); fromInput.dataset.locationId = from.id;
  toInput.value = optionName(to); toInput.dataset.locationId = to.id;
  const mode = needsTransition() ? travelMode() : "auto", version = revision;
  controller = new AbortController(); $("build-route").disabled = true; $("build-route").textContent = "Строим маршрут…";
  try {
    const result = await api("/route",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({from:from.id,to:to.id,mode}),signal:controller.signal});
    if (version !== revision) return;
    route = result;
    const names = new Map(locations.filter(item => ["stairs","elevator"].includes(item.type)).map(item => [`${item.position.x},${item.position.y},${item.position.z}`,item.name]));
    const steps = [{floor:from.position.z,text:`${floorName(from.position.z)} · ${from.name}`}];
    for (let index = 1; index < route.points.length; index++) {
      const a = route.points[index-1], b = route.points[index];
      if (a.z !== b.z) steps.push({floor:b.z,text:`${names.get(`${a.x},${a.y},${a.z}`) || "Переход"}: ${floorName(a.z)} — ${floorName(b.z)}`});
    }
    if (from.id !== to.id) steps.push({floor:to.position.z,text:`${floorName(to.position.z)} · ${to.name}`});
    $("route-summary").textContent = from.id === to.id ? "Вы уже в нужной точке" : `${from.name} — ${to.name}${mode === "stairs" ? " · по лестнице" : mode === "elevator" ? " · на лифте" : ""}`;
    $("route-steps").replaceChildren(...steps.map(step => {
      const li = document.createElement("li"), button = document.createElement("button");
      button.type = "button"; button.textContent = step.text; button.addEventListener("click",() => showFloor(step.floor)); li.append(button); return li;
    }));
    $("route-result").hidden = false; showFloor(from.position.z);
    status(from.id === to.id ? "Начало и конец совпадают." : "Маршрут построен. Переключайте этажи, чтобы увидеть каждый участок.");
  } catch (error) {
    if (error.name !== "AbortError" && version === revision) status(error.message,true);
  } finally {
    if (version === revision) { $("build-route").disabled = false; $("build-route").textContent = "Построить маршрут"; }
  }
}

$("route-form").addEventListener("submit",event => { event.preventDefault(); buildRoute(); });
$("pick-from").addEventListener("click",() => setPick("from")); $("pick-to").addEventListener("click",() => setPick("to"));
for (const input of modeInputs) input.addEventListener("change",() => { invalidate(); status("Способ перехода выбран. Постройте маршрут."); });
$("swap").addEventListener("click",() => {
  [fromInput.value,toInput.value] = [toInput.value,fromInput.value];
  const id = fromInput.dataset.locationId; fromInput.dataset.locationId = toInput.dataset.locationId || ""; toInput.dataset.locationId = id || "";
  invalidate(true); drawLocations();
});
$("clear-route").addEventListener("click",() => {
  fromInput.value = ""; toInput.value = ""; delete fromInput.dataset.locationId; delete toInput.dataset.locationId;
  invalidate(true); drawLocations(); setPick("from"); status("Выберите новое начало маршрута.");
});
$("zoom-in").addEventListener("click",() => zoom(1.3)); $("zoom-out").addEventListener("click",() => zoom(1/1.3)); $("fit-map").addEventListener("click",fit);
svg.addEventListener("pointerdown",event => {
  if (event.button !== 0 || event.pointerType === "touch" || event.target.closest(".map-location")) return;
  if (container.classList.contains("portrait") && factor === 1) drag = {kind:"scroll",x:event.clientX,y:event.clientY,left:container.scrollLeft,top:container.scrollTop};
  else { const matrix = svg.getScreenCTM(); if (!matrix) return; drag = {kind:"view",x:event.clientX,y:event.clientY,view:[...view],sx:matrix.a,sy:matrix.d}; }
  svg.setPointerCapture(event.pointerId);
});
svg.addEventListener("pointermove",event => {
  if (!drag) return;
  if (drag.kind === "scroll") container.scrollTo({left:drag.left-(event.clientX-drag.x),top:drag.top-(event.clientY-drag.y)});
  else { view[0] = drag.view[0]-(event.clientX-drag.x)/drag.sx; view[1] = drag.view[1]-(event.clientY-drag.y)/drag.sy; applyView(); }
});
for (const event of ["pointerup","pointercancel","lostpointercapture"]) svg.addEventListener(event,() => drag = null);

try {
  [floors,locations] = await Promise.all([api("/floors"),api("/locations")]);
  for (const [input,id] of [[fromInput,"entrance-b"],[toInput,"b301"]]) {
    const item = locations.find(location => location.id === id); input.value = optionName(item); input.dataset.locationId = id;
  }
  $("build-route").disabled = false; showFloor(1); updateTravelChoice();
  status("Выберите, как перейти между этажами: по лестнице или на лифте.");
  const savedId = new URLSearchParams(location.search).get("saved");
  if (savedId) {
    const saved = await api("/db/saved-routes/" + encodeURIComponent(savedId));
    for (const [input,id] of [[fromInput,saved.from_id],[toInput,saved.to_id]]) {
      const item = locations.find(row => row.id === id);
      if (!item) throw new Error("Объект сохранённого маршрута отсутствует на карте");
      searches.get(input).choose(item);
    }
    for (const input of modeInputs) input.checked = input.value === saved.mode;
    await buildRoute();
  }
} catch (error) { status(`Не удалось загрузить сайт: ${error.message}`,true); }
