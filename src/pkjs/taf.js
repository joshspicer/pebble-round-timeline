// An airport's METAR and TAF over time: what the METAR saw for the hour it stands, then what the TAF
// forecasts, as flight categories or (runways.js) crosswinds. Both come from the aviationweather.gov Data API
// (aviationweather.gov/data/schema/openapi.yaml): /api/data/metar?format=json (obsTime, fltCat, visib, clouds
// [{cover, base}], wdir, wspd, wgst) and /api/data/taf?format=json (validTimeTo, fcsts [{timeFrom, timeTo,
// timeBec, fcstChange} and the same weather]); unix seconds, ft, statute miles, knots. Pure functions (no
// Pebble APIs), so the tests run them in node.

var schedule = require('./schedule');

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

// A group's or METAR's clouds; an obscured sky's height is apart from them, in vertVis ("VV003": 300 ft).
function layers(p) {
  return (p.clouds || []).map(function (c) {
    return c.cover === 'OVX' && typeof c.base !== 'number' ? { cover: c.cover, base: p.vertVis } : c;
  });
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

// What a timeline follows. state(p, from): a group's own values, with what it leaves out from `from`;
// value(state): what they come to; worse(a, b); observed(metar): a METAR's value, null for none.
var FLIGHT = {
  state: function (p, from) {
    var v = miles(p.visib);
    return { clouds: p.clouds && p.clouds.length ? layers(p) : from.clouds || [],
      vis: v === null && from.vis !== undefined ? from.vis : v };
  },
  value: function (s) { return category(ceiling(s.clouds), s.vis); },
  worse: worse,
  observed: function (m) {
    return CATEGORIES.indexOf(m.fltCat) >= 0 ? m.fltCat : FLIGHT.value(FLIGHT.state(m, {}));
  }
};

// Adds a period, joining it to the last when they meet alike.
function add(out, start, end, value, possible) {
  var last = out[out.length - 1];
  if (end <= start) return;
  if (last && last.end === start && last.category === value && last.possible === possible) { last.end = end; return; }
  var p = { start: start, end: end, category: value };
  if (possible !== undefined) p.possible = possible;
  out.push(p);
}

// The TAF as { main, possible }, each [{start, end, category}]. The main line is the base forecast, FM and
// BECMG until the TAF ends; possible is TEMPO and PROB. A BECMG, TEMPO or PROB group lists only what
// changes, so what it leaves out carries on from the main line; and a BECMG change comes "at an unspecified
// time during this period" (WMO-No. 306, FM 51 TAF), so until that ends (timeBec; timeTo is when the changed
// weather does) the worse of before and after stands.
function groups(taf, kind) {
  if (!taf || !taf.fcsts) return { main: [], possible: [] };
  var all = taf.fcsts.slice().sort(function (a, b) { return a.timeFrom - b.timeFrom; });
  var main = all.filter(function (p) { return MAIN.indexOf(p.fcstChange) >= 0; });
  var state = {}, out = [], states = [];
  main.forEach(function (p, i) {
    var becmg = i > 0 && p.fcstChange === 'BECMG', before = becmg ? kind.value(state) : null;
    state = kind.state(p, becmg ? state : {});
    states.push({ start: p.timeFrom, state: state });
    var value = kind.value(state), end = i + 1 < main.length ? main[i + 1].timeFrom : taf.validTimeTo || p.timeTo;
    var settled = becmg ? Math.min(Math.max(p.timeBec || p.timeFrom, p.timeFrom), end) : p.timeFrom;
    add(out, p.timeFrom, settled, kind.worse(before, value));
    add(out, settled, end, value);
  });
  var possible = all.filter(function (p) { return MAIN.indexOf(p.fcstChange) < 0; }).map(function (p) {
    var st = states.filter(function (x) { return x.start <= p.timeFrom; }).pop() || { state: {} };
    return { start: p.timeFrom, end: p.timeTo, category: kind.value(kind.state(p, st.state)) };
  });
  return { main: out, possible: possible };
}

function periods(taf) { return groups(taf, FLIGHT).main; }

// Main periods split where TEMPO or PROB groups start and end, each with `possible`: the worst they give,
// where it's worse than the main line's.
function maybe(main, possible, worse) {
  var cuts = [];
  main.concat(possible).forEach(function (p) { cuts.push(p.start, p.end); });
  cuts.sort(function (a, b) { return a - b; });
  var out = [];
  main.forEach(function (p) {
    var at = [p.start].concat(cuts.filter(function (t) { return t > p.start && t < p.end; }), [p.end]);
    for (var i = 0; i + 1 < at.length; i++) {
      var mid = (at[i] + at[i + 1]) / 2, worst = p.category;
      possible.forEach(function (q) { if (q.start <= mid && mid < q.end) worst = worse(worst, q.category); });
      add(out, at[i], at[i + 1], p.category, worst === p.category ? undefined : worst);
    }
  });
  return out;
}

// The METAR's value from its observation for the hour it stands; null for none.
function observed(m, kind) {
  var value = m && typeof m.obsTime === 'number' ? (kind || FLIGHT).observed(m) : null;
  return value === null ? null : { start: m.obsTime, end: m.obsTime + METAR_FOR, category: value };
}

// [{start, end, category, possible}]: the METAR's hour, then the TAF's from where it ends (all the TAF
// without one), with what TEMPO and PROB groups make possible. Flight categories, unless `kind` is given.
function timeline(metar, taf, kind) {
  kind = kind || FLIGHT;
  var now = observed(metar, kind), g = groups(taf, kind), out = now ? [now] : [];
  g.main.forEach(function (p) { add(out, now ? Math.max(p.start, now.end) : p.start, p.end, p.category); });
  return maybe(out, g.possible, kind.worse);
}

// A flight category timeline as the airport's row: "KPAE MVFR" from each change on, nothing once it ends.
function lines(id, timeline, now) {
  return schedule.spans(timeline.filter(function (p) { return p.end > now; }).map(function (p) {
    return { start: p.start, end: p.end, text: id + ' ' + p.category };
  }));
}

// ICAO identifiers are four letters or digits; a three-letter US one gets its K. Anything else: none.
function airport(id) {
  var s = String(id || '').trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(s)) s = 'K' + s;
  return /^[A-Z0-9]{4}$/.test(s) ? s : '';
}

module.exports = { timeline: timeline, lines: lines, worse: worse, MAIN: MAIN, layers: layers, observed: observed, periods: periods, category: category,
  airport: airport };
