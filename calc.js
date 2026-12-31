// The calculations: reading the data file, trends, yearly lines and the shaded band.
// Nothing here affects how the page looks.

const STABLE_CM = 1;           // a change up to and including this counts as stable
const MAX_GAP_LINE = 45;       // yearly lines break where readings are further apart (days)
const MAX_GAP_BAND = 120;      // the same, for the shaded band
const BAND_CM_PER_DAY = 5;     // the band's edges change at most 10 cm in two days
const BAND_FILL_DAYS = 9;      // slits in the band narrower than about twice this are filled
const BAND_ROUND_DAYS = 8;     // how softly the corners are rounded (at most BAND_FILL_DAYS)

const DAY = 86400000;
const toTime = iso => Date.parse(iso + "T00:00:00Z");
const toIso = time => new Date(time).toISOString().slice(0, 10);

// Position in the year, 0-365. 29 February always has its own place, so that
// the same date lines up in every year.
const dayOfYear = iso => (toTime("2024" + iso.slice(4)) - toTime("2024-01-01")) / DAY;

function parseCsv(text) {
  return text.trim().split(/\r?\n/).slice(1).map(row => {
    const [date, level] = row.split(",");
    return { date: date.trim(), level: Number(level) };
  }).filter(r => /^\d{4}-\d\d-\d\d$/.test(r.date) && r.level > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

// Change from an earlier reading to the latest one. `offsets` are the numbers
// of days back to look, best first.
function change(readings, offsets) {
  const latest = readings[readings.length - 1];
  for (const days of offsets) {
    const date = toIso(toTime(latest.date) - days * DAY);
    const earlier = readings.find(r => r.date === date);
    if (earlier) {
      const cm = Math.round((latest.level - earlier.level) * 1000) / 10;
      const direction = cm > STABLE_CM ? "up" : cm < -STABLE_CM ? "down" : "stable";
      return { cm, direction, from: earlier, days };
    }
  }
  return null;
}

// Level for every day, by year: { 2024: [ {level, measured} or undefined, ... ] }.
// Days between two readings are filled with a straight line, unless the gap is too long.
function dailyLevels(readings, maxGap) {
  const years = {};
  const put = (iso, level, measured) => {
    const year = iso.slice(0, 4);
    (years[year] ||= new Array(366))[dayOfYear(iso)] = { level, measured };
  };
  readings.forEach((r, i) => {
    put(r.date, r.level, true);
    const next = readings[i + 1];
    if (!next) return;
    const gap = Math.round((toTime(next.date) - toTime(r.date)) / DAY);
    if (gap > maxGap) return;
    for (let d = 1; d < gap; d++) {
      put(toIso(toTime(r.date) + d * DAY), r.level + (next.level - r.level) * d / gap, false);
    }
  });
  // Close the 29 February hole in normal years.
  for (const days of Object.values(years)) {
    if (!days[59] && days[58] && days[60]) {
      days[59] = { level: (days[58].level + days[60].level) / 2, measured: false, filler: true };
    }
  }
  return years;
}

// Lowest and highest level for each day of the year, over all years before `currentYear`.
// `low` and `high` are the smoothed edges to draw. Smoothing only goes outwards, so the
// band always contains every real reading. `lowest` and `highest` are the exact values.
function historicBand(readings, currentYear) {
  const years = dailyLevels(readings.filter(r => r.date < currentYear), MAX_GAP_BAND);
  const low = new Array(366).fill(Infinity);
  const high = new Array(366).fill(-Infinity);
  for (const days of Object.values(years)) {
    days.forEach((d, i) => {
      low[i] = Math.min(low[i], d.level);
      high[i] = Math.max(high[i], d.level);
    });
  }
  const step = BAND_CM_PER_DAY / 100;
  const at = (edge, i) => edge[(i + 366) % 366];                      // 31 Dec is next to 1 Jan
  const spread = (edge, pick, days) => edge.map((_, i) => {           // most extreme value nearby
    let value = edge[i];
    for (let d = -days; d <= days; d++) value = pick(value, at(edge, i + d));
    return value;
  });
  const average = (edge, days) => edge.map((_, i) => {                // nearby days count the most
    let sum = 0, total = 0;
    for (let d = -days; d <= days; d++) {
      const weight = 1 + Math.cos(Math.PI * d / (days + 1));
      sum += weight * at(edge, i + d);
      total += weight;
    }
    return sum / total;
  });
  const limitSlope = (edge, pick, sign) => edge.map((_, i) => {
    let value = edge[i];
    for (let j = 0; j < 366; j++) {
      const apart = Math.min(Math.abs(i - j), 366 - Math.abs(i - j));
      value = pick(value, edge[j] + sign * step * apart);
    }
    return value;
  });
  // Limit the slope, fill the slits, then round the corners.
  const smooth = (edge, outwards, inwards, sign) => average(
    spread(spread(limitSlope(edge, outwards, sign), outwards, BAND_FILL_DAYS),
      inwards, BAND_FILL_DAYS - BAND_ROUND_DAYS), BAND_ROUND_DAYS);
  return {
    low: smooth(low, Math.min, Math.max, 1), high: smooth(high, Math.max, Math.min, -1),
    lowest: low, highest: high,
  };
}
