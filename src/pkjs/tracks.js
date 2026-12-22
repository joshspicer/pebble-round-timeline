// The ring's tracks: each kind of data as coloured spans for the watch to draw (src/c/ring.c). A span's
// text is its colour at rest then lit, as two GColor8 bytes in hex ("E4F8"), and may have a second such
// pair for what's only possible, drawn as a stripe along the track's inner edge ("C7CBE0F0"; "00" is
// clear, for none under it); "e" is a calendar block,
// which the watch colours itself (what's next, what's close); no text is a gap. The tracks are worked out
// here, so a new kind needs nothing on the watch. Pure functions (no Pebble APIs): tests/schedule.test.js
// runs them in node.
var schedule = require('./schedule');

var SPAN = 24 * 3600; // tracks cover the next day, so the ring keeps going with the phone away a while

// GColor8 (PebbleOS gcolor_definitions.h): 0b11RRGGBB, two bits a channel. The reflective screen shows
// only bright colours with the backlight off, so even the colours at rest keep a channel at 2 or more.
function rgb(r, g, b) { return 0xC0 | r << 4 | g << 2 | b; }
function hex(v) { return (v < 16 ? '0' : '') + v.toString(16).toUpperCase(); }
function code(rest, lit) { return hex(rest) + hex(lit); }

var DAY = { amber: code(rgb(2, 1, 0), rgb(3, 2, 0)), green: code(rgb(0, 2, 0), rgb(1, 3, 1)),
  rose: code(rgb(2, 1, 1), rgb(3, 2, 2)) };
// Civil twilight, either side of the day.
var DUSK = code(rgb(1, 0, 2), rgb(2, 1, 3));
var RAIN = code(rgb(0, 1, 2), rgb(1, 1, 3)), SNOW = code(rgb(2, 2, 2), rgb(3, 3, 3));
var YELLOW = code(rgb(2, 2, 0), rgb(3, 3, 0)), ORANGE = code(rgb(2, 1, 0), rgb(3, 1, 0));
var RED = code(rgb(2, 0, 0), rgb(3, 0, 0)), VIOLET = code(rgb(2, 0, 2), rgb(3, 0, 3));

// The first band whose `upTo` is above v (bands in rising order; the last has none).
function band(bands, v) {
  for (var i = 0; i < bands.length; i++) if (bands[i].upTo === undefined || v < bands[i].upTo) return bands[i].code;
  return '';
}

// Rain in 15 minutes (mm), from light to heavy, brighter as it gets heavier; snow is white.
var RAIN_BANDS = [{ upTo: 1, code: RAIN }, { upTo: 2.5, code: code(rgb(0, 2, 3), rgb(1, 2, 3)) },
  { code: code(rgb(1, 2, 3), rgb(2, 3, 3)) }];
// Temperature (°C): freezing and cold in blues, mild (10-25) a gap, warm to hot in yellow, orange, red.
var TEMP_BANDS = [{ upTo: 0, code: code(rgb(0, 2, 3), rgb(2, 3, 3)) }, { upTo: 10, code: code(rgb(1, 2, 2), rgb(1, 3, 3)) },
  { upTo: 25, code: '' }, { upTo: 28, code: YELLOW }, { upTo: 32, code: ORANGE }, { code: RED }];
// Wind (km/h) by the Beaufort scale (Met Office): up to a gentle breeze (force 3) is a gap, then moderate
// and fresh (4-5), strong (6-7), gale (8-9), storm (10+).
var WIND_BANDS = [{ upTo: 20, code: '' }, { upTo: 39, code: code(rgb(2, 2, 2), rgb(3, 3, 3)) },
  { upTo: 62, code: YELLOW }, { upTo: 89, code: ORANGE }, { code: RED }];
// Cloud cover (%), as oktas: up to 2 clear (a gap), scattered (3-4), broken (5-7), overcast (8).
var CLOUD_BANDS = [{ upTo: 25, code: '' }, { upTo: 62, code: code(rgb(1, 1, 1), rgb(2, 2, 2)) },
  { upTo: 88, code: code(rgb(2, 2, 2), rgb(2, 2, 2)) }, { code: code(rgb(2, 2, 2), rgb(3, 3, 3)) }];
// UV index in the WHO's colours (Global Solar UV Index, 2002): low is a gap, then moderate (3-5),
// high (6-7), very high (8-10), extreme (11+).
var UV_BANDS = [{ upTo: 3, code: '' }, { upTo: 6, code: YELLOW }, { upTo: 8, code: ORANGE }, { upTo: 11, code: RED },
  { code: VIOLET }];
// US AQI in the EPA's colours (AirNow, "AQI Basics"): good is a gap, then moderate, unhealthy for
// sensitive groups, unhealthy, very unhealthy, hazardous.
var AIR_BANDS = [{ upTo: 51, code: '' }, { upTo: 101, code: YELLOW },
  { upTo: 151, code: ORANGE }, { upTo: 201, code: RED }, { upTo: 301, code: VIOLET },
  { code: code(rgb(2, 0, 1), rgb(2, 0, 1)) }];

// Flight categories (taf.js: the METAR's hour, then the TAF) in aviationweather.gov's colours: MVFR blue, IFR
// red, LIFR magenta; VFR is a gap.
var FLIGHT = { MVFR: code(rgb(0, 1, 3), rgb(0, 2, 3)), IFR: RED, LIFR: VIOLET, VFR: '' };
var CLEAR = '0000'; // GColorClear at rest and lit: nothing drawn under a stripe

// A crosswind (knots) against the settings' limit: red from it, yellow from two thirds of it, else a gap.
function crosswind(knots, limit) { return knots >= limit ? RED : knots * 3 >= limit * 2 ? YELLOW : ''; }

// A period's colour with, in its stripe, that of the worse one that's possible (none: undefined or the same).
function striped(main, possible) { return possible && possible !== main ? (main || CLEAR) + possible : main; }

// Layers of intervals [{start, end, text}], the first on top, as one track's spans from..to: each piece
// takes the top layer under it; neighbours of one colour join.
function overlay(layers, from, to) {
  var cuts = [from, to];
  layers.forEach(function (l) {
    l.forEach(function (s) { [s.start, s.end].forEach(function (t) { if (t > from && t < to) cuts.push(t); }); });
  });
  cuts.sort(function (a, b) { return a - b; });
  var out = [];
  for (var i = 0; i + 1 < cuts.length; i++) {
    var a = cuts[i], b = cuts[i + 1], mid = (a + b) / 2, text = '';
    if (b <= a) continue;
    for (var j = 0; j < layers.length && !text; j++) {
      for (var k = 0; k < layers[j].length; k++) {
        var s = layers[j][k];
        if (s.start <= mid && mid < s.end) { text = s.text; break; }
      }
    }
    var last = out[out.length - 1];
    if (last && last.end === a && last.text === text) last.end = b;
    else if (text) out.push({ start: a, end: b, text: text });
  }
  return out;
}

// Daylight: each sunrise to the sunset after it, and from now if the next is a sunset.
function daylight(sun, now) {
  var out = [];
  sun.forEach(function (e, i) {
    if (e[1] === 'Sunset' && i === 0) out.push({ start: now, end: e[0] });
    if (e[1] !== 'Sunrise') return;
    var set = sun.slice(i + 1).filter(function (x) { return x[1] === 'Sunset'; })[0];
    out.push({ start: e[0], end: set ? set[0] : e[0] + SPAN });
  });
  return out;
}

function paint(list, text) { return list.map(function (s) { return { start: s.start, end: s.end, text: text }; }); }

// Rain spells (schedule.rainWindows) as intervals, rain or snow.
function rainSpells(ctx) {
  var last = ctx.slots.length ? ctx.slots[ctx.slots.length - 1].start + 900 : ctx.now;
  return schedule.rainWindows(ctx.slots, ctx.now, 8, ctx.rainMin).map(function (w) {
    return { start: w.start, end: w.end || last, text: w.snow ? SNOW : RAIN };
  });
}

// A value a step (hourly: 3600 s, or 15-minute slots: 900 s), banded.
function steps(rows, key, step, bands) {
  return rows.filter(function (r) { return r[key] !== null && r[key] !== undefined; }).map(function (r) {
    return { start: r.start, end: r.start + step, text: band(bands, r[key]) };
  });
}

// Each kind shows only what's worth a look; the rest (night, mild, calm, clear, good air, VFR) is a gap, as a
// calendar track is between events.
// ctx: { now, theme, rainMin, limit, sun: [[t, 'Sunrise'|'Sunset']], light: [{start, end}] (sun.js),
//        slots: [{start, mm, snowCm}],
//        hourly: [{start, temp, wind, cloud, uv}], air: [{start, aqi}], events: [[start, title, end]],
//        taf: [{start, end, category, possible}], crosswinds: [{start, end, knots, possible}] (runways.js) }
var KINDS = {
  sky: function (ctx) {
    return [rainSpells(ctx)].concat(KINDS.daylight(ctx));
  },
  daylight: function (ctx) {
    return [paint(daylight(ctx.sun, ctx.now), DAY[ctx.theme] || DAY.amber), paint(ctx.light || [], DUSK)];
  },
  rain: function (ctx) {
    return [ctx.slots.filter(function (s) { return s.mm >= ctx.rainMin; }).map(function (s) {
      return { start: s.start, end: s.start + 900, text: s.snowCm > 0 && s.snowCm >= s.mm / 3 ? SNOW : band(RAIN_BANDS, s.mm) };
    })];
  },
  temperature: function (ctx) { return [steps(ctx.hourly, 'temp', 3600, TEMP_BANDS)]; },
  wind: function (ctx) { return [steps(ctx.hourly, 'wind', 3600, WIND_BANDS)]; },
  clouds: function (ctx) { return [steps(ctx.hourly, 'cloud', 3600, CLOUD_BANDS)]; },
  uv: function (ctx) { return [steps(ctx.hourly, 'uv', 3600, UV_BANDS)]; },
  air: function (ctx) { return [steps(ctx.air, 'aqi', 3600, AIR_BANDS)]; },
  taf: function (ctx) {
    return [(ctx.taf || []).map(function (p) {
      return { start: p.start, end: p.end, text: striped(FLIGHT[p.category] || '', FLIGHT[p.possible]) };
    })];
  },
  crosswind: function (ctx) {
    return [(ctx.crosswinds || []).map(function (p) {
      return { start: p.start, end: p.end, text: striped(crosswind(p.knots, ctx.limit), crosswind(p.possible, ctx.limit)) };
    })];
  }
};

// One track's schedule lines, for its kind (config.js track choices).
function track(kind, ctx) {
  if (kind === 'calendar') return schedule.busy(ctx.events || []);
  var layers = KINDS[kind] ? KINDS[kind](ctx) : [];
  return schedule.spans(overlay(layers, ctx.now, ctx.now + SPAN));
}

module.exports = { track: track, overlay: overlay, daylight: daylight, band: band, rgb: rgb, code: code,
  KINDS: Object.keys(KINDS).concat('calendar') };
