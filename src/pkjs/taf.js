// An airport's METAR and TAF as flight categories over time, for the METAR + TAF track (tracks.js): what
// the METAR saw for the hour it stands, then what the TAF forecasts. Both come from the aviationweather.gov
// Data API: /api/data/metar?format=json (obsTime, fltCat, visib, clouds [{cover, base}]) and
// /api/data/taf?format=json (fcsts [{timeFrom, timeTo, fcstChange, visib, clouds}], validTimeTo); unix
// seconds, ft, statute miles. Pure functions (no Pebble APIs): tests/schedule.test.js runs them in node.

// Routine METARs are hourly (Federal Meteorological Handbook No. 1), so one stands for an hour.
var METAR_FOR = 3600;
var CATEGORIES = ['VFR', 'MVFR', 'IFR', 'LIFR'];

// The flight categories as aviationweather.gov draws them: LIFR, ceiling below 500 ft or visibility below
// 1 SM; IFR below 1,000 ft or 3 SM; MVFR 1,000 to 3,000 ft or 3 to 5 SM; VFR above both.
function category(ceiling, vis) {
  var c = ceiling === null ? Infinity : ceiling, v = vis === null ? 10 : vis;
  if (c < 500 || v < 1) return 'LIFR';
  if (c < 1000 || v < 3) return 'IFR';
  if (c <= 3000 || v <= 5) return 'MVFR';
  return 'VFR';
}

// The ceiling: the lowest broken, overcast or obscured (vertical visibility) layer; null for none.
function ceiling(clouds) {
  var best = null;
  clouds.forEach(function (c) {
    if (['BKN', 'OVC', 'OVX'].indexOf(c.cover) >= 0 && typeof c.base === 'number' && (best === null || c.base < best)) {
      best = c.base;
    }
  });
  return best;
}

// visib is a number of miles, or "6+" (more than 6); null when the period doesn't give one.
function miles(visib) {
  if (typeof visib === 'number') return visib;
  var v = parseFloat(String(visib === undefined || visib === null ? '' : visib).replace('+', ''));
  return isNaN(v) ? null : v;
}

// The worse of two categories.
function worse(a, b) { return CATEGORIES.indexOf(a) > CATEGORIES.indexOf(b) ? a : b; }

// Adds a period, joining it to the last when they meet with one category.
function add(out, start, end, cat) {
  var last = out[out.length - 1];
  if (end <= start) return;
  if (last && last.end === start && last.category === cat) last.end = end;
  else out.push({ start: start, end: end, category: cat });
}

// The TAF's main line (the base forecast, FM and BECMG; not TEMPO or PROB, which are only possible) as
// [{start, end, category}] until the TAF ends. A BECMG group lists only what changes, so what it leaves out
// carries on from before it; and the change comes "at an unspecified time during this period" (WMO-No. 306,
// FM 51 TAF), so until its timeTo the worse of before and after stands.
function periods(taf) {
  if (!taf || !taf.fcsts) return [];
  var main = taf.fcsts.filter(function (p) { return ['FM', 'BECMG', null, undefined, ''].indexOf(p.fcstChange) >= 0; })
    .sort(function (a, b) { return a.timeFrom - b.timeFrom; });
  var clouds = [], vis = null, out = [];
  main.forEach(function (p, i) {
    var becmg = p.fcstChange === 'BECMG', before = out.length ? out[out.length - 1].category : null;
    if (!becmg || (p.clouds && p.clouds.length)) clouds = p.clouds || [];
    if (!becmg || miles(p.visib) !== null) vis = miles(p.visib);
    var cat = category(ceiling(clouds), vis), end = i + 1 < main.length ? main[i + 1].timeFrom : taf.validTimeTo || p.timeTo;
    var settled = becmg && before ? Math.min(Math.max(p.timeTo || p.timeFrom, p.timeFrom), end) : p.timeFrom;
    add(out, p.timeFrom, settled, before && worse(before, cat));
    add(out, settled, end, cat);
  });
  return out;
}

// The METAR's category from its observation for the hour it stands; null for none.
function observed(m) {
  if (!m || typeof m.obsTime !== 'number') return null;
  var cat = CATEGORIES.indexOf(m.fltCat) >= 0 ? m.fltCat : category(ceiling(m.clouds || []), miles(m.visib));
  return { start: m.obsTime, end: m.obsTime + METAR_FOR, category: cat };
}

// The track's periods: the METAR's hour, then the TAF's from where it ends (all the TAF without one).
function timeline(metar, taf) {
  var now = observed(metar), out = now ? [now] : [];
  periods(taf).forEach(function (p) {
    var start = now ? Math.max(p.start, now.end) : p.start;
    add(out, start, p.end, p.category);
  });
  return out;
}

// ICAO identifiers are four letters or digits; a three-letter US one gets its K. Anything else: none.
function airport(id) {
  var s = String(id || '').trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(s)) s = 'K' + s;
  return /^[A-Z0-9]{4}$/.test(s) ? s : '';
}

module.exports = { timeline: timeline, observed: observed, periods: periods, category: category, airport: airport };
