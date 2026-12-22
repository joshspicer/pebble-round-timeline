// The icons on the ring, at the spot where something happens: "unix\tCODE" lines (src/c/pins.c draws them).
//   R  sunrise          S  sunset
//   D  rain starts      F  snow starts
//   E  an event starts   N  night landings start to count
//   H43 / L28           the high and the low of the hours the ring shows, in the settings' unit
//   CIFR                the flight category changing (taf.js: MVFR, IFR, LIFR, or back to VFR)
//   X18                 the crosswind at the settings' limit or over, and the most it gets to: in the middle of the
//                       stretch, clear of the flight category, which often changes as it starts
// Which kinds come is the settings' (config.js "Icons"). Pure functions: tests/schedule.test.js runs them.
var schedule = require('./schedule');

var AHEAD = 24 * 3600;
// Landings count for night currency from an hour after sunset (14 CFR 61.57(b)(1)).
var NIGHT = 3600;
var TEMP_SPREAD = 3;    // ...and only when they're at least this far apart, in the unit shown

function degrees(c, fahrenheit) { return Math.round(fahrenheit ? c * 9 / 5 + 32 : c); }

// The stretches of `crosswinds` at `limit` or more, [{ start, end, knots: the most }].
function over(crosswinds, limit) {
  var out = [];
  crosswinds.forEach(function (p) {
    var last = out[out.length - 1];
    if (p.knots < limit) return;
    if (last && last.end === p.start) { last.end = p.end; last.knots = Math.max(last.knots, p.knots); }
    else out.push({ start: p.start, end: p.end, knots: p.knots });
  });
  return out;
}

// ctx as tracks.js, and sunsets: [t], those just past too; on: { sun, night, rain, events, temp, flight, crosswind, fahrenheit, hours (the high and low's and the crosswind's, default 11) }.
function pins(ctx, on) {
  var now = ctx.now, out = [], until = now + (on.hours || 11) * 3600;
  var soon = function (t) { return t > now && t <= now + AHEAD; };
  if (on.sun) ctx.sun.forEach(function (e) { if (soon(e[0])) out.push([e[0], e[1] === 'Sunrise' ? 'R' : 'S']); });
  if (on.night) (ctx.sunsets || []).forEach(function (t) { if (soon(t + NIGHT)) out.push([t + NIGHT, 'N']); });
  if (on.rain) {
    schedule.rainWindows(ctx.slots, now, 8, ctx.rainMin).forEach(function (w) {
      if (soon(w.start)) out.push([w.start, w.snow ? 'F' : 'D']);
    });
  }
  if (on.events) (ctx.events || []).forEach(function (e) { if (soon(e[0])) out.push([e[0], 'E']); });
  if (on.flight) {
    (ctx.taf || []).forEach(function (p, i, all) {
      if (i && soon(p.start) && p.category !== all[i - 1].category) out.push([p.start, 'C' + p.category]);
    });
  }
  if (on.crosswind) {
    over(ctx.crosswinds || [], ctx.limit).forEach(function (w) {
      var from = Math.max(w.start, now), to = Math.min(w.end, until);
      if (from < to) out.push([Math.round((from + to) / 2), 'X' + w.knots]);
    });
  }
  if (on.temp) {
    var hours = ctx.hourly.filter(function (h) { return h.start > now && h.start <= until && h.temp !== null; });
    if (hours.length) {
      var hi = hours[0], lo = hours[0];
      hours.forEach(function (h) { if (h.temp > hi.temp) hi = h; if (h.temp < lo.temp) lo = h; });
      var h = degrees(hi.temp, on.fahrenheit), l = degrees(lo.temp, on.fahrenheit);
      if (h - l >= TEMP_SPREAD) out.push([hi.start, 'H' + h], [lo.start, 'L' + l]);
    }
  }
  return out.sort(function (a, b) { return a[0] - b[0]; });
}

module.exports = { pins: pins, degrees: degrees };
