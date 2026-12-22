// The sun's height, for civil twilight (tracks.js daylight). Pure functions (no Pebble APIs), so the tests run
// them in node.

var CIVIL = -6; // degrees: civil twilight is while the sun's centre is less than 6 below the horizon (USNO)
var STEP = 60;  // seconds

// The sun's altitude in degrees at `t` (unix seconds), by the Astronomical Almanac's low-precision formulas
// (USNO, aa.usno.navy.mil/faq/sun_approx), good to about an arcminute.
function altitude(lat, lon, t) {
  var rad = Math.PI / 180, d = t / 86400 - 10957.5; // days since 2000-01-01 12:00
  var g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
  var l = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
  var ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  var sidereal = (280.46062 + 360.98564737 * d + lon) * rad; // Greenwich mean sidereal time, moved to `lon`
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) +
    Math.cos(lat * rad) * Math.cos(dec) * Math.cos(sidereal - ra)) / rad;
}

// [{ start, end }]: when it's light enough for civil twilight or day, in from..to, to the minute.
function light(lat, lon, from, to) {
  var out = [], open = null;
  for (var t = from; t < to; t += STEP) {
    var up = altitude(lat, lon, t) > CIVIL;
    if (up && open === null) open = t;
    if (!up && open !== null) { out.push({ start: open, end: t }); open = null; }
  }
  if (open !== null) out.push({ start: open, end: to });
  return out;
}

module.exports = { altitude: altitude, light: light };
