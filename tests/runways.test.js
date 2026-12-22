// node tests/runways.test.js — runway headings, and the crosswind now and over time.
var assert = require('assert');
var runways = require('../src/pkjs/runways');
var taf = require('../src/pkjs/taf');

function airport(magdec, list) {
  return { magdec: magdec, runways: list.map(function (r) { return { id: r[0], dimension: r[1], alignment: r[2] }; }) };
}
function headings(a) { return runways.ends(a).map(function (e) { return e.id + ' ' + e.heading; }); }

// The API's own answers. True alignments (Paine Field, St Maarten) are taken as they are; magnetic ones (Haneda,
// Auckland, São Paulo) get the variation; without one (Vancouver) the runway's number does.
var KPAE = runways.ends(airport('16E', [['16L/34R', '3004x75', 180], ['16R/34L', '9010x150', 179]]));
assert.deepStrictEqual(KPAE.map(function (e) { return e.id + ' ' + e.heading; }), ['16L 180', '34R 0', '16R 179', '34L 359']);
assert.deepStrictEqual(headings(airport('14W', [['10/28', '7546x148', 82]])), ['10 82', '28 262']);
assert.deepStrictEqual(headings(airport('8W', [['16R/34L', '9843x197', 157]])), ['16R 149', '34L 329']);
assert.deepStrictEqual(headings(airport('19E', [['05R/23L', '11926x148', 51]])), ['05R 70', '23L 250']);
assert.deepStrictEqual(headings(airport('21W', [['09L/27R', '12140x148', 95]])), ['09L 74', '27R 254']);
assert.deepStrictEqual(headings(airport('19E', [['13/31', '7300x200', null]])), ['13 149', '31 329']);
assert.deepStrictEqual(headings(airport('0', [['09L/27R', '12802x164', 89]])), ['09L 89', '27R 269']);
// Helipads, water lanes, and an airport whose variation isn't given.
assert.deepStrictEqual(headings(airport('16E', [['H1', '50x50', null], ['N/S', '1930x200', null], ['04W/22W', '5000x300', 51]])), []);
assert.deepStrictEqual(headings(airport('--', [['10/28', '10056x197', 104]])), []);
assert.deepStrictEqual(runways.ends(undefined), []);

// The favoured runway is the one most into the wind, and the longest of parallels.
function on(ends, direction, speed, gust) {
  var f = runways.favoured(ends, { direction: direction, speed: speed, gust: gust || null });
  return f && [f.id, f.cross, f.gust, f.head];
}
assert.deepStrictEqual(on(KPAE, 209, 20), ['16R', 10, null, 17]); // 30 degrees off: half across
assert.deepStrictEqual(on(KPAE, 179, 20, 30), ['16R', 0, 0, 20]);
assert.deepStrictEqual(on(KPAE, 329, 20, 30), ['34L', 10, 15, 17]);
assert.deepStrictEqual(on(KPAE, null, 5), [null, 5, null, 0]);    // variable: all of it may be across
assert.deepStrictEqual([209, 149, 329, 29].map(function (d) {
  return runways.favoured(KPAE, { direction: d, speed: 20, gust: null }).from;
}), ['RIGHT', 'LEFT', 'LEFT', 'RIGHT']);
assert.strictEqual(on(KPAE, 0, 0), null);                         // calm
assert.strictEqual(on([], 180, 10), null);
var crossing = runways.ends(airport('14E', [['01R/19L', '8650x200', 28], ['10L/28R', '11870x200', 118]]));
assert.deepStrictEqual(on(crossing, 298, 12), ['28R', 0, null, 12]);
assert.deepStrictEqual(on(crossing, 28, 12), ['01R', 0, null, 12]);

// Over time: the METAR's hour, then the TAF; a BECMG's change by its timeBec, its worse case until then; a
// TEMPO without a wind changes nothing, one with gusts is possible.
var H = 3600, forecast = { validTimeTo: 20 * H, fcsts: [
  { timeFrom: 0, timeTo: 5 * H, wdir: 179, wspd: 10 },
  { timeFrom: 5 * H, timeTo: 20 * H, timeBec: 7 * H, fcstChange: 'BECMG', wdir: 269, wspd: 16 },
  { timeFrom: 8 * H, timeTo: 9 * H, fcstChange: 'TEMPO', visib: 2 },
  { timeFrom: 10 * H, timeTo: 11 * H, fcstChange: 'TEMPO', wdir: 269, wspd: 16, wgst: 25 },
  { timeFrom: 12 * H, timeTo: 20 * H, timeBec: 13 * H, fcstChange: 'BECMG', wdir: 179, wspd: 5 }] };
assert.deepStrictEqual(runways.timeline(KPAE, { obsTime: 0, wdir: 209, wspd: 12 }, forecast), [
  { start: 0, end: H, knots: 6 }, { start: H, end: 5 * H, knots: 0 }, { start: 5 * H, end: 10 * H, knots: 16 },
  { start: 10 * H, end: 11 * H, knots: 16, possible: 25 }, { start: 11 * H, end: 13 * H, knots: 16 },
  { start: 13 * H, end: 20 * H, knots: 0 }]);
assert.deepStrictEqual(runways.timeline([], { obsTime: 0, wdir: 209, wspd: 12 }, forecast), []);
assert.deepStrictEqual(runways.timeline(KPAE, null, null), []);

// Fog's vertical visibility is a ceiling, though the TAF gives its layer no base.
assert.strictEqual(taf.periods({ validTimeTo: 9, fcsts: [{ timeFrom: 0, timeTo: 9, visib: 4, vertVis: 300,
  clouds: [{ cover: 'OVX', base: null }] }] })[0].category, 'LIFR');

console.log('runways: all passed');
