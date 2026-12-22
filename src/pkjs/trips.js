// Trips: events whose titles name airports ("Fly KPAE-KBOI", "SEA to BOI"), with each airport's forecast
// flight category (taf.js) for when the event needs it. The watch colours the codes in the title and spells
// them out in More Info (src/c/trip.c). Titles are read here on the phone: only the codes are looked up.
// Pure functions (no Pebble APIs): tests/trips.test.js runs them in node.
var airports = require('./airports');
var taf = require('./taf');

var AHEAD = 24 * 3600;  // trips starting within this: TAFs run 24 to 30 hours
var MAX_TRIPS = 3;
// The worst from an hour before to an hour after: the window the FAA uses to decide whether a flight needs an
// alternate (14 CFR 91.169(b)(2)).
var MARGIN = 3600;
var GAP = 900;          // a new TAF can start minutes after the METAR's hour ends: no gap in the forecast

var JOIN = /^\s*(-|–|—|→|>|\/|to)\s*$/i; // what's between two airports of a route
var DATES = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN', 'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL',
  'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

// The airports a title names, in order: [{ id: 'KBOI', as: 'BOI' }], `as` being how it's written. Many codes
// are also words (SAVE, HEAT), so a code counts in a route, where its neighbour is an airport too, or on its
// own when it starts as `home` does (the airport in the settings: KPAE's K). A US code may leave out the K
// in a route, unless both are days or months ("SAT-SUN").
function named(title, home) {
  var found = [], re = /[A-Za-z0-9]+/g, m;
  while ((m = re.exec(title))) {
    var id = /^[A-Z][A-Z0-9]{3}$/.test(m[0]) ? m[0] : /^[A-Z0-9]{3}$/.test(m[0]) ? 'K' + m[0] : '';
    if (id && airports.has(id)) found.push({ id: id, as: m[0], from: m.index, to: m.index + m[0].length });
  }
  var date = function (a) { return DATES.indexOf(a.as) >= 0; };
  var joined = function (a, b) {
    return !!(a && b) && JOIN.test(title.substring(a.to, b.from)) && !(date(a) && date(b));
  };
  return found.filter(function (a, i) {
    var alone = a.as.length === 4 && !!home && a.id.charAt(0) === home.charAt(0);
    return alone || joined(found[i - 1], a) || joined(a, found[i + 1]);
  }).map(function (a) { return { id: a.id, as: a.as }; });
}

// Events [start, title, end] still to start → [{ start, legs: [{ id, as, from, to }] }]: where it leaves from,
// around the start, and where it ends up, around the end; the only airport, all the way through.
function list(events, home, now) {
  var out = [];
  (events || []).forEach(function (e) {
    if (e[0] <= now || e[0] > now + AHEAD || out.length >= MAX_TRIPS) return;
    var a = named(e[1], home), end = e[2] || e[0], last = a[a.length - 1];
    if (!a.length) return;
    var leg = function (p, from, to) { return { id: p.id, as: p.as, from: from - MARGIN, to: to + MARGIN }; };
    out.push({ start: e[0], legs: a.length === 1 || a[0].id === last.id ? [leg(a[0], e[0], end)] :
      [leg(a[0], e[0], e[0]), leg(last, end, end)] });
  });
  return out;
}

// The ICAO codes to look up for some trips, each once, in order.
function ids(trips) {
  var out = [];
  trips.forEach(function (t) { t.legs.forEach(function (l) { if (out.indexOf(l.id) < 0) out.push(l.id); }); });
  return out.sort();
}

// The worst of a leg's hours in an airport's periods (taf.js timeline): { category, possible }; null when
// they don't cover all of it, since what's missing could be worse.
function forecast(periods, leg, now) {
  var from = Math.max(leg.from, now), at = from, cat = null, maybe = null;
  (periods || []).forEach(function (p) {
    if (p.end <= from || p.start >= leg.to || p.start > at + GAP) return;
    at = Math.max(at, p.end);
    cat = cat ? taf.worse(cat, p.category) : p.category;
    if (p.possible) maybe = maybe ? taf.worse(maybe, p.possible) : p.possible;
  });
  if (!cat || at < leg.to) return null;
  return { category: cat, possible: maybe && taf.worse(maybe, cat) !== cat ? maybe : null };
}

// Each trip with its legs' forecasts, from `reports` ({ KBOI: periods }).
function forecasts(trips, reports, now) {
  return trips.map(function (t) {
    return { start: t.start, legs: t.legs.map(function (l) {
      return { id: l.id, as: l.as, forecast: forecast(reports[l.id], l, now) };
    }) };
  });
}

// For the watch: a line per trip with any forecast, at the event's start: "KPAE:VFR KBOI:MVFR/IFR" (MVFR,
// maybe IFR), nothing after the colon when there's none.
function lines(trips) {
  return trips.filter(function (t) { return t.legs.some(function (l) { return l.forecast; }); }).map(function (t) {
    return [t.start, t.legs.map(function (l) {
      var f = l.forecast;
      return l.as + ':' + (f ? f.category + (f.possible ? '/' + f.possible : '') : '');
    }).join(' ')];
  });
}

// Each leg's category, to compare with the next: { '<start> KBOI': 'IFR' }. A leg with no forecast this time
// keeps the one it had in `before`.
function categories(trips, before) {
  var out = {};
  trips.forEach(function (t) {
    t.legs.forEach(function (l) {
      var key = t.start + ' ' + l.id, cat = l.forecast ? l.forecast.category : before[key];
      if (cat) out[key] = cat;
    });
  });
  return out;
}

// Whether any leg is worse than it was.
function worsened(before, after) {
  return Object.keys(after).some(function (k) {
    return !!before[k] && before[k] !== after[k] && taf.worse(before[k], after[k]) === after[k];
  });
}

module.exports = { named: named, list: list, ids: ids, forecasts: forecasts, lines: lines, categories: categories,
  worsened: worsened };
