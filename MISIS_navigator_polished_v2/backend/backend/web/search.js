export const floorName = floor => floor === -1 ? "−1 этаж" : `${floor} этаж`;
export const optionName = item => `${item.name} · ${floorName(item.position.z)}`;

export function words(value) {
  return String(value).normalize("NFKC").toLowerCase().replace(/ё/g, "е")
    .replace(/[−–—‐‑]/g, "-")
    .replace(/(этаж[аеу]?)\s*(-?\d+)/g, "$1 $2").replace(/(-?\d+)\s*(этаж[аеу]?)/g, "$1 $2")
    .replace(/(^|\s)[бb]\s*-?\s*(\d+[аa]?)/g, "$1б$2")
    .replace(/(\d)a(?=\s|$|[·,])/g, "$1а")
    .replace(/(^|\s)a(?=\s|$)/g, "$1а")
    .replace(/л(?=\d)/g, "l")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/).filter(Boolean).map(word => {
      if (/^этаж[аеу]?$/.test(word)) return "этаж";
      if (/^лифт(?:а|е|ом|ы)?$/.test(word)) return "лифт";
      if (/^лестниц/.test(word)) return "лестница";
      if (/^аудитори/.test(word)) return "аудитория";
      if (/^кабинет/.test(word)) return "кабинет";
      if (/^библиотек/.test(word)) return "библиотека";
      if (/^гардероб/.test(word)) return "гардероб";
      if (/^вход/.test(word)) return "вход";
      return word;
    });
}

function parse(query) {
  const tokens = words(query);
  let floor = null;
  const floorIndex = tokens.indexOf("этаж");
  if (floorIndex !== -1) {
    const numberIndex = /^-?\d{1,2}$/.test(tokens[floorIndex + 1] || "") ? floorIndex + 1
      : /^-?\d{1,2}$/.test(tokens[floorIndex - 1] || "") ? floorIndex - 1 : -1;
    if (numberIndex !== -1) {
      floor = Number(tokens[numberIndex]);
      tokens.splice(Math.max(numberIndex, floorIndex), 1);
      tokens.splice(Math.min(numberIndex, floorIndex), 1);
    }
  } else if (tokens.includes("-1")) {
    floor = -1;
    tokens.splice(tokens.indexOf("-1"), 1);
  }
  const ignored = new Set(["на", "в", "во", "к", "по", "корпус", "корпуса", "этаж"]);
  return {floor, tokens: tokens.filter(token => !ignored.has(token))};
}

const aliases = {
  room: "аудитория кабинет комната", entrance: "вход проход выход", cloakroom: "гардероб",
  library: "библиотека", stairs: "лестница", elevator: "лифт", toilet: "туалет санузел", canteen: "столовая буфет"
};

export function searchLocations(locations, query) {
  const exactId = locations.find(item => item.id === query.trim());
  if (exactId) return [exactId];
  const {floor, tokens} = parse(query);
  return locations.filter(item => {
    if (floor !== null && item.position.z !== floor) return false;
    const nameTokens = words(item.name);
    const candidates = [...nameTokens, ...words(aliases[item.type] || ""), String(item.position.z), "б", "этаж"];
    for (const token of nameTokens) if (/^б\d/.test(token)) candidates.push(token.slice(1));
    return tokens.every(token => candidates.some(candidate => candidate.startsWith(token)));
  }).sort((a,b) => a.position.z - b.position.z || a.name.localeCompare(b.name, "ru", {numeric:true}));
}

export function resolveLocation(locations, query, selectedId = null) {
  if (selectedId) {
    const selected = locations.find(item => item.id === selectedId);
    if (selected && query === optionName(selected)) return selected;
  }
  const exact = locations.find(item => query === optionName(item) || query === item.id);
  if (exact) return exact;
  const matches = searchLocations(locations, query);
  return matches.length === 1 ? matches[0] : null;
}
