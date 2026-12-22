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

var MAIN = ['FM', 'BECMG', null, undefined, '']; // the main line's groups; TEMPO and PROB are only possible

// The worse of two categories.
function worse(a, b) { return CATEGORIES.indexOf(a) > CATEGORIES.indexOf(b) ? a : b; }

// Adds a period, joining it to the last when they meet alike.
function add(out, start, end, cat, possible) {
  var last = out[out.length - 1];
  if (end <= start) return;
  if (last && last.end === start && last.category === cat && last.possible === possible) { last.end = end; return; }
  var p = { start: start, end: end, category: cat };
  if (possible) p.possible = possible;
  out.push(p);
}

// The TAF as { main, possible }, each [{start, end, category}]. The main line is the base forecast, FM and
// BECMG until the TAF ends; possible is TEMPO and PROB. A BECMG, TEMPO or PROB group lists only what
// changes, so what it leaves out carries on from the main line; and a BECMG change comes "at an unspecified
// time during this period" (WMO-No. 306, FM 51 TAF), so until its timeTo the worse of before and after stands.
function groups(taf) {
  if (!taf || !taf.fcsts) return { main: [], possible: [] };
  var all = taf.fcsts.slice().sort(function (a, b) { return a.timeFrom - b.timeFrom; });
  var main = all.filter(function (p) { return MAIN.indexOf(p.fcstChange) >= 0; });
  var clouds = [], vis = null, out = [], states = [];
  main.forEach(function (p, i) {
    var becmg = p.fcstChange === 'BECMG', before = out.length ? out[out.length - 1].category : null;
    if (!becmg || (p.clouds && p.clouds.length)) clouds = p.clouds || [];
    if (!becmg || miles(p.visib) !== null) vis = miles(p.visib);
    states.push({ start: p.timeFrom, clouds: clouds, vis: vis });
    var cat = category(ceiling(clouds), vis), end = i + 1 < main.length ? main[i + 1].timeFrom : taf.validTimeTo || p.timeTo;
    var settled = becmg && before ? Math.min(Math.max(p.timeTo || p.timeFrom, p.timeFrom), end) : p.timeFrom;
    add(out, p.timeFrom, settled, before && worse(before, cat));
    add(out, settled, end, cat);
  });
  var possible = all.filter(function (p) { return MAIN.indexOf(p.fcstChange) < 0; }).map(function (p) {
    var st = states.filter(function (x) { return x.start <= p.timeFrom; }).pop() || { clouds: [], vis: null };
    var cl = p.clouds && p.clouds.length ? p.clouds : st.clouds, v = miles(p.visib);
    return { start: p.timeFrom, end: p.timeTo, category: category(ceiling(cl), v === null ? st.vis : v) };
  });
  return { main: out, possible: possible };
}

function periods(taf) { return groups(taf).main; }

// Main periods split where TEMPO or PROB groups start and end, each with `possible`: the worst they give,
// where it's worse than the main line's.
function maybe(main, possible) {
  var cuts = [];
  main.concat(possible).forEach(function (p) { cuts.push(p.start, p.end); });
  cuts.sort(function (a, b) { return a - b; });
  var out = [];
  main.forEach(function (p) {
    var at = [p.start].concat(cuts.filter(function (t) { return t > p.start && t < p.end; }), [p.end]);
    for (var i = 0; i + 1 < at.length; i++) {
      var mid = (at[i] + at[i + 1]) / 2, worst = null;
      possible.forEach(function (q) { if (q.start <= mid && mid < q.end) worst = worst ? worse(worst, q.category) : q.category; });
      add(out, at[i], at[i + 1], p.category, worst && worse(worst, p.category) !== p.category ? worst : undefined);
    }
  });
  return out;
}

// The METAR's category from its observation for the hour it stands; null for none.
function observed(m) {
  if (!m || typeof m.obsTime !== 'number') return null;
  var cat = CATEGORIES.indexOf(m.fltCat) >= 0 ? m.fltCat : category(ceiling(m.clouds || []), miles(m.visib));
  return { start: m.obsTime, end: m.obsTime + METAR_FOR, category: cat };
}

// The track's periods: the METAR's hour, then the TAF's from where it ends (all the TAF without one), with
// what TEMPO and PROB groups make possible.
function timeline(metar, taf) {
  var now = observed(metar), g = groups(taf), out = now ? [now] : [];
  g.main.forEach(function (p) { add(out, now ? Math.max(p.start, now.end) : p.start, p.end, p.category); });
  return maybe(out, g.possible);
}

// ICAO identifiers are four letters or digits; a three-letter US one gets its K. Anything else: none.
function airport(id) {
  var s = String(id || '').trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(s)) s = 'K' + s;
  return /^[A-Z0-9]{4}$/.test(s) ? s : '';
}

module.exports = { timeline: timeline, worse: worse, observed: observed, periods: periods, category: category, airport: airport };
