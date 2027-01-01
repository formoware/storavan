// Shows the figures and draws the graph. The calculations are in calc.js,
// colors and sizes in style.css.

const TEXT = {
  up: "Stiger", down: "Sjunker", stable: "Stabilt",
  noData: "Mätvärde saknas",
  months: ["jan", "feb", "mars", "apr", "maj", "juni", "juli", "aug", "sep", "okt", "nov", "dec"],
  many: "Valda tidigare år",
  outside: "I år utanför tidigare nivåer",
  band: "Lägsta–högsta, tidigare år",
};
const ARROW = { up: "↑", down: "↓", stable: "→" };
const LOWER_LIMIT = 418, UPPER_LIMIT = 420;
const COLORS = 7;                        // with more years than this, all get the same color
const OLD_AFTER_DAYS = 5;
const TABLE_DAYS = 7;

const $ = id => document.getElementById(id);
let readings, years, band, thisYear;
let compared = [];                       // e.g. ["2025", null, "2020"]: the place decides the color
let highlight = () => {};                // set by drawChart: makes one year stand out

const longDate = iso => `${+iso.slice(8)} ${TEXT.months[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
const comma = number => String(number).replace(".", ",");      // Swedish decimals: 419,14
const metres = level => comma(level.toFixed(2));

function el(name, attributes = {}, text) {
  const node = document.createElement(name);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
  if (text != null) node.textContent = text;
  return node;
}
function svgEl(parent, name, attributes, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
  if (text != null) node.textContent = text;
  parent.append(node);
  return node;
}

function showFigures() {
  const latest = readings.at(-1);
  $("level").textContent = metres(latest.level);
  const age = Math.floor((Date.now() - toTime(latest.date)) / DAY);
  $("updated").textContent = `Senaste mätvärde ${longDate(latest.date)}` +
    (age > OLD_AFTER_DAYS ? ` – inga nya mätvärden på ${age} dagar` : "");
  $("updated").classList.toggle("old", age > OLD_AFTER_DAYS);

  for (const [id, offsets] of [["day", [1]], ["week", [7, 6, 8]]]) {
    const c = change(readings, offsets);
    if (!c) { $(id).textContent = TEXT.noData; continue; }
    const cm = Math.abs(c.cm);
    const sign = c.cm > 0 ? "+" : c.cm < 0 ? "−" : "";
    $(id).textContent = `${ARROW[c.direction]} ${TEXT[c.direction]}`;
    $(id + "-note").textContent = `${sign}${comma(cm)} cm sedan ${longDate(c.from.date).slice(0, -5)}`;
  }
}

// The lines on show: this year first, then the chosen earlier years.
function shownYears() {
  return [{ year: thisYear, color: "var(--this-year)", now: true },
    ...compared.map((year, i) => ({ year, color: many() ? "var(--many)" : `var(--compare-${i + 1})` })).filter(s => s.year)];
}
const many = () => compared.filter(Boolean).length > COLORS;

function chooseYear(year) {
  const place = compared.indexOf(year);
  if (place >= 0) compared[place] = null;
  else {
    const free = compared.indexOf(null);
    compared[free < 0 ? compared.length : free] = year;
  }
  // Back to few enough years for separate colors: move up those without one.
  if (!many() && compared.length > COLORS) compared = compared.filter(Boolean);
  update();
}

const earlierYears = () => Object.keys(years).filter(y => y < thisYear).reverse();
function chooseAll() { compared = earlierYears(); update(); }
function chooseNone() { compared = []; update(); }

function update() {
  showYears();
  drawChart();
}

function showYears() {
  if (!$("years").children.length) {
    for (const year of earlierYears()) {
      const button = el("button", { type: "button" }, year);
      button.onclick = () => { chooseYear(year); highlight(year); };
      button.onpointerenter = button.onfocus = () => highlight(year);
      button.onpointerleave = button.onblur = () => highlight(null);
      $("years").append(button);
    }
  }
  for (const button of $("years").children) {
    const place = compared.indexOf(button.textContent);
    button.setAttribute("aria-pressed", place >= 0);
    button.style.setProperty("--key", place < 0 ? "transparent" : many() ? "var(--many)" : `var(--compare-${place + 1})`);
  }
  const chosen = compared.filter(Boolean).length;
  $("all").disabled = chosen === earlierYears().length;
  $("none").disabled = chosen === 0;

  const legendItem = (color, label, area) => {
    const item = el("span");
    const key = el("i", { class: area ? "key area" : "key" });
    key.style.setProperty("--key", color);
    item.append(key, label);
    return item;
  };
  $("legend").replaceChildren(
    ...(many()
      ? [legendItem("var(--this-year)", thisYear), legendItem("var(--many)", TEXT.many)]
      : shownYears().map(s => legendItem(s.color, s.year))),
    legendItem("var(--band)", TEXT.band, true));
  if (outsideBand(years[thisYear], band).length) {
    const item = legendItem("var(--outside)", TEXT.outside, true);
    item.firstChild.classList.add("outside-key");
    $("legend").append(item);
  }

  const table = $("table");
  const head = el("tr");
  head.append(el("th", {}, "Datum"), el("th", {}, "Nivå (m ö.h.)"));
  const firstDay = toIso(toTime(readings.at(-1).date) - (TABLE_DAYS - 1) * DAY);
  table.replaceChildren(head, ...readings.filter(r => r.date >= firstDay).reverse().map(r => {
    const row = el("tr");
    row.append(el("td", {}, longDate(r.date)), el("td", {}, metres(r.level)));
    return row;
  }));
}

function drawChart() {
  const box = $("chart");
  const width = box.clientWidth, narrow = width < 560;
  const height = narrow ? 320 : 420;
  const left = 48, right = 16, top = 26, bottom = 30;
  const x = day => left + day / 365 * (width - left - right);
  const y = level => top + (UPPER_LIMIT + 0.05 - level) / (UPPER_LIMIT - LOWER_LIMIT + 0.1) * (height - top - bottom);

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  box.replaceChildren(svg);
  const label = `Vattenståndet under ${thisYear}, jämfört med tidigare år. Använd piltangenterna för att läsa av värden.`;
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${width} ${height}`, height, tabindex: 0, role: "img", "aria-label": label })) svg.setAttribute(k, v);

  // Shaded band
  const edge = (values, reverse) => {
    const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    return (reverse ? points.reverse() : points).join("L");
  };
  svgEl(svg, "path", { class: "band", d: `M${edge(band.high)}L${edge(band.low, true)}Z` });

  // Horizontal lines and the legal limits
  for (const level of [418, 418.5, 419, 419.5, 420]) {
    const limit = level === LOWER_LIMIT || level === UPPER_LIMIT;
    svgEl(svg, "line", { class: limit ? "limit" : "gridline", x1: left, x2: width - right, y1: y(level), y2: y(level) });
    svgEl(svg, "text", { x: left - 8, y: y(level) + 4, "text-anchor": "end" }, comma(level.toFixed(1)));
  }
  svgEl(svg, "text", { x: width - right, y: y(UPPER_LIMIT) - 7, "text-anchor": "end" }, "Övre gräns 420 m");
  svgEl(svg, "text", { x: width - right, y: y(LOWER_LIMIT) - 7, "text-anchor": "end" }, "Nedre gräns 418 m");

  // Red areas where this year is outside the band
  for (const area of outsideBand(years[thisYear], band)) {
    const point = (day, level) => `${x(day).toFixed(1)},${y(level).toFixed(1)}`;
    const there = area.map(p => point(p.day, p.line)), back = area.map(p => point(p.day, p.edge)).reverse();
    svgEl(svg, "path", { class: "outside", d: `M${[...there, ...back].join("L")}Z` });
  }

  // Months
  TEXT.months.forEach((month, i) => {
    const start = dayOfYear(`2024-${String(i + 1).padStart(2, "0")}-01`);
    svgEl(svg, "text", { x: x(start + 15), y: height - 9, "text-anchor": "middle" }, narrow ? month[0].toUpperCase() : month);
  });

  // Yearly lines, with this year on top
  const groups = {};
  for (const s of shownYears().reverse()) {
    const group = groups[s.year] = svgEl(svg, "g", s.now || !many() ? { style: `--key:${s.color}` } : { class: "many" });
    if (s.now) group.classList.add("now");
    const days = years[s.year];
    let path = "", previous = false;
    for (let i = 0; i < 366; i++) {
      const d = days[i];
      if (d) path += `${previous ? "L" : "M"}${x(i).toFixed(1)},${y(d.level).toFixed(1)}`;
      if (d && !days[i - 1] && !days[i + 1]) {     // a lone reading
        svgEl(group, "circle", { class: "dot", cx: x(i), cy: y(d.level), r: 4 });
      }
      previous = !!d;
    }
    svgEl(group, "path", { class: "line", d: path });
  }
  let lit = null;
  highlight = year => {
    if (groups[lit]) groups[lit].classList.remove("lit");
    lit = year !== thisYear && groups[year] ? year : null;
    if (lit) {
      groups[lit].classList.add("lit");
      groups[thisYear].before(groups[lit]);          // on top of the other earlier years
    }
  };
  const latest = readings.at(-1), last = dayOfYear(latest.date);
  svgEl(svg, "circle", { class: "dot", cx: x(last), cy: y(latest.level), r: 6, style: "--key:var(--this-year)" });
  svgEl(svg, "text", { class: "end-label", x: x(last) + (last > 300 ? -10 : 10), y: y(latest.level) + 22,
    "text-anchor": last > 300 ? "end" : "start" }, metres(latest.level));

  // Pointing at the graph
  const cross = svgEl(svg, "line", { class: "crosshair", y1: y(UPPER_LIMIT), y2: height - bottom, visibility: "hidden" });
  const tip = el("div", { class: "tooltip", hidden: "" });
  box.append(tip);
  let day = last;
  const show = (wanted, level) => {
    day = Math.max(0, Math.min(365, wanted));
    // Highlight the year closest to the pointer.
    const here = shownYears().filter(s => years[s.year][day] && !years[s.year][day].filler);
    if (level != null) {
      const distance = s => Math.abs(years[s.year][day].level - level);
      highlight(here.length ? here.reduce((a, b) => distance(b) < distance(a) ? b : a).year : null);
    }
    // With many years, only list this year and the highlighted one.
    const listed = shownYears().filter(s => !many() || s.now || s.year === lit);
    cross.setAttribute("x1", x(day)); cross.setAttribute("x2", x(day));
    cross.setAttribute("visibility", "visible");
    const row = (color, value, name) => {
      const div = el("div"), key = el("i", { class: "key" });
      key.style.setProperty("--key", color);
      div.append(key, el("b", {}, value), name);
      return div;
    };
    tip.replaceChildren(
      el("div", { class: "date" }, longDate(toIso(toTime("2024-01-01") + day * DAY)).slice(0, -5)),
      ...listed.map(s => {
        const d = years[s.year][day];
        const value = !d || d.filler ? "–" : (d.measured ? "" : "≈ ") + metres(d.level);
        return row(many() && !s.now ? "var(--many-lit)" : s.color, value, s.year);
      }),
      row("var(--band)", `${metres(band.lowest[day])}–${metres(band.highest[day])}`, "tidigare år"));
    tip.hidden = false;
    const gap = 12, w = tip.offsetWidth;
    const besideRight = x(day) + gap + w <= width;
    tip.style.left = Math.max(0, besideRight ? x(day) + gap : x(day) - gap - w) + "px";
  };
  const hide = () => { highlight(null); tip.hidden = true; cross.setAttribute("visibility", "hidden"); };
  svg.onpointermove = svg.onpointerdown = e => {
    const frame = svg.getBoundingClientRect();
    show(Math.round((e.clientX - frame.left - left) / (width - left - right) * 365),
      UPPER_LIMIT + 0.05 - (e.clientY - frame.top - top) / (height - top - bottom) * (UPPER_LIMIT - LOWER_LIMIT + 0.1));
  };
  svg.onpointerleave = hide;
  svg.onblur = hide;
  svg.onkeydown = e => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -30, PageUp: 30 }[e.key];
    if (step) { e.preventDefault(); show(day + (tip.hidden ? 0 : step)); }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {       // step through the years
      e.preventDefault();
      const list = shownYears().filter(s => !s.now).map(s => s.year);
      const move = e.key === "ArrowDown" ? 1 : -1;
      const at = lit ? list.indexOf(lit) + move : move > 0 ? 0 : list.length - 1;
      highlight(list[(at + list.length) % list.length]);
      show(day);
    }
    if (e.key === "Escape") hide();
  };
}

async function start() {
  try {
    const response = await fetch("storavan.csv", { cache: "no-cache" });
    if (!response.ok) throw new Error(response.status);
    readings = parseCsv(await response.text());
    thisYear = readings.at(-1).date.slice(0, 4);
    years = dailyLevels(readings, MAX_GAP_LINE);
    band = historicBand(readings, thisYear);
    compared = earlierYears().slice(0, 1);
    $("all").onclick = chooseAll;
    $("none").onclick = chooseNone;
    showFigures();
    update();
    let width = $("chart").clientWidth;
    new ResizeObserver(() => {
      if ($("chart").clientWidth !== width) { width = $("chart").clientWidth; drawChart(); }
    }).observe($("chart"));
  } catch (error) {
    console.error(error);
    $("updated").textContent = "Vattenståndet kunde inte laddas.";
  }
}
start();
