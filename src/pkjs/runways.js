// An airport's runways, and the crosswind on the one the wind favours. The runways come from the
// aviationweather.gov Data API, /api/data/airport?format=json: runways [{ id "16R/34L", dimension "9010x150"
// (ft), alignment }] and magdec, the magnetic variation ("16E"). METAR and TAF winds are from true north
// (FMH-1 ch. 5; WMO-No. 306, FM 15 and FM 51), so the headings here are too. Pure functions (no Pebble
// APIs), so the tests run them in node.
var taf = require('./taf');

var PARALLEL = 10; // degrees: runways this close are as good as each other for the wind, so the longest wins

function radians(degrees) { return degrees * Math.PI / 180; }

// The angle between two headings, 0 to 180.
function apart(a, b) { return Math.abs(((a - b) % 360 + 540) % 360 - 180); }

// "16E" → 16, "8W" → -8, "0" → 0; null when it isn't given ("--").
function variation(magdec) {
  var m = /^(\d+)([EW]?)$/.exec(String(magdec || '').trim());
  return m ? (m[2] === 'W' ? -1 : 1) * Number(m[1]) : null;
}

// A runway's true heading, for its first end. `alignment` is true for some airports (KPAE 16R, 179) and
// magnetic for others (RJTT 16R, 157); a runway's number is its magnetic heading in tens of degrees (FAA AIM
// 2-3-3), so whichever reading is nearer to it is right. Without an alignment, the number does. null when
// the variation isn't known: a wrong crosswind is worse than none.
function heading(number, alignment, east) {
  if (east === null) return null;
  var magnetic = number * 10;
  if (typeof alignment !== 'number') return (magnetic + east + 360) % 360;
  return apart(alignment, magnetic) <= apart(alignment, magnetic + east) ? (alignment + east + 360) % 360 : alignment;
}

// The airport's answer → its runways' ends, [{ id, heading, length }]. Helipads and water lanes, which have no
// number ("H1", "N/S") or end in W ("04W/22W"), are left out.
function ends(airport) {
  var out = [], east = variation(airport && airport.magdec);
  ((airport && airport.runways) || []).forEach(function (r) {
    var m = /^(\d{1,2})([LCR]?)\/(\d{1,2})([LCR]?)$/.exec(r.id || '');
    var h = m ? heading(Number(m[1]), r.alignment, east) : null;
    if (h === null) return;
    var length = parseInt(r.dimension, 10) || 0;
    out.push({ id: m[1] + m[2], heading: h, length: length }, { id: m[3] + m[4], heading: (h + 180) % 360, length: length });
  });
  return out;
}

// The wind on the runway it favours, the one most into it: { id, cross, gust, head, from } in knots, cross and
// gust (null for none) across it from its LEFT or RIGHT, head along it. A variable wind favours none (id and
// from null), and all of it may be across. null for calm, no wind given or no runways.
function favoured(ends, wind) {
  if (!ends.length || !wind || !wind.speed) return null;
  if (wind.direction === null) return { id: null, cross: wind.speed, gust: wind.gust, head: 0, from: null };
  var off = function (e) { return apart(e.heading, wind.direction); };
  var least = Math.min.apply(null, ends.map(off)), most = Math.min(least + PARALLEL, 90); // never a tailwind
  var best = ends.filter(function (e) { return off(e) <= most; })
    .sort(function (a, b) { return b.length - a.length || off(a) - off(b); })[0];
  var across = Math.sin(radians(off(best)));
  return { id: best.id, cross: Math.round(wind.speed * across), gust: wind.gust ? Math.round(wind.gust * across) : null,
    head: Math.round(wind.speed * Math.cos(radians(off(best)))),
    from: (wind.direction - best.heading + 360) % 360 < 180 ? 'RIGHT' : 'LEFT' };
}

// A METAR's or TAF group's wind, { direction (null: variable), speed, gust (null: none) }; null when it has none.
function wind(p) {
  if (typeof p.wspd !== 'number') return null;
  return { direction: typeof p.wdir === 'number' ? p.wdir : null, speed: p.wspd,
    gust: typeof p.wgst === 'number' && p.wgst > p.wspd ? p.wgst : null };
}

// The crosswind to plan for, in the gusts if there are any.
function most(f) { return f ? Math.max(f.cross, f.gust || 0) : 0; }

// Crosswinds over time (taf.js timeline): [{ start, end, knots, possible }], in the gusts, on the runway the
// wind favours then. Empty without runways.
function timeline(ends, metar, forecast) {
  if (!ends.length) return [];
  var kind = {
    state: function (p, from) { return { wind: wind(p) || from.wind || null }; },
    value: function (s) { return most(favoured(ends, s.wind)); },
    worse: Math.max,
    observed: function (m) { return wind(m) ? kind.value(kind.state(m, {})) : null; }
  };
  return taf.timeline(metar, forecast, kind).map(function (p) {
    var out = { start: p.start, end: p.end, knots: p.category };
    if (p.possible) out.possible = p.possible;
    return out;
  });
}

module.exports = { ends: ends, favoured: favoured, wind: wind, most: most, timeline: timeline };
