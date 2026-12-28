// node tests/schedule.test.js — the ring's schedules and the calendar source.
var assert = require('assert');
var schedule = require('../src/pkjs/schedule');
var sources = require('../src/pkjs/sources');
var passed = 0, failed = 0;

function test(name, fn) {
  try { fn(); passed++; console.log('ok ' + (passed + failed) + ' ' + name); } catch (e) { failed++; console.log('not ok ' + (passed + failed) + ' ' + name + '\n  ' + e.message); }
}

test('spans: touching ones stay apart, gaps get an empty line', function () {
  assert.deepStrictEqual(schedule.spans([{ start: 10, end: 20, text: 'a' }, { start: 20, end: 30, text: 'b' },
    { start: 40, end: 50, text: 'c' }]), [[10, 'a'], [20, 'b'], [30, ''], [40, 'c'], [50, '']]);
  assert.deepStrictEqual(schedule.spans([{ start: 10, end: null, text: 'a' }]), [[10, 'a']]);
});

test('calendar blocks: overlaps join, zero-length events are left out', function () {
  assert.deepStrictEqual(schedule.busy([[100, 'B', 300], [0, 'A', 150], [400, 'C', 400], [500, 'D', 600]]),
    [[0, 'e'], [300, ''], [500, 'e'], [600, '']]);
});

test('rain: wet slots become spells', function () {
  var slots = [0, 0.4, 0.5, 0, 0, 0.2].map(function (mm, i) { return { start: i * 900, mm: mm, snowCm: 0 }; });
  assert.deepStrictEqual(schedule.rainWindows(slots, 0, 6),
    [{ start: 900, end: 2700, snow: false }, { start: 4500, end: null, snow: false }]);
});

test('encode keeps whole lines under 256 bytes', function () {
  var long = [];
  for (var i = 0; i < 40; i++) long.push([1797480000 + i, 'rain']);
  var s = schedule.encode(long);
  assert.ok(schedule.utf8Length(s) <= 255 && /\n$/.test(s));
});

test('calendar source: events in progress stay on the ring, only future ones get titles', function () {
  var subs = {}, changes = 0, now = 1797480000;
  global.Pebble = { subscribeToSource: function (c) { subs[c.category + '/' + c.item] = c; return {}; } };
  assert.ok(sources.subscribe(function () { changes++; }));
  var ev = function (start, end, title, extra) {
    var p = { name: { shortText: { text: title } }, starts_at: { timestamp: { value: start } },
      ends_at: { timestamp: { value: end } } };
    for (var k in extra) p[k] = extra[k];
    return { properties: p };
  };
  var real = Date.now;
  Date.now = function () { return now * 1000; };
  subs['calendar/event'].onData({ instances: [ev(now + 3600, now + 7200, 'Standup'), ev(now - 600, now + 600, 'Coffee'),
    ev(now - 7200, now - 3600, 'Over'), ev(now, now + 86400, 'Holiday', { all_day: { boolean: { value: true } } })] });
  Date.now = real;
  assert.strictEqual(changes, 1);
  assert.strictEqual(sources.eventsText(now), (now + 3600) + '\tStandup\n');
  assert.strictEqual(schedule.encode(schedule.busy(sources.list())), (now - 600) + '\te\n' + (now + 600) + '\t\n' + (now + 3600) + '\te\n' + (now + 7200) + '\t\n');
  delete global.Pebble;
});

test('settings: defaults, unknown values, and the watch\'s OPTIONS (src/c/options.h)', function () {
  var store = {};
  global.localStorage = { getItem: function (k) { return store[k] || null; }, setItem: function (k, v) { store[k] = String(v); } };
  var config = require('../src/pkjs/config');
  var fs = require('fs'), h = fs.readFileSync(__dirname + '/../src/c/options.h', 'utf8');
  var upper = function (id) { return id.toUpperCase(); };
  // The watch's fields are the watch settings, in order, each choice's values its options (a group's share one list).
  var fields = h.match(/OPT_[A-Z_]+(?=[,\s])/g).filter(function (n) { return n !== 'OPT_COUNT' && n !== 'OPT_DEFAULT'; });
  fields = fields.filter(function (n, i) { return fields.indexOf(n) === i; });
  assert.deepStrictEqual(fields, config.WATCH.map(function (s) { return 'OPT_' + upper(s.id); }));
  config.WATCH.forEach(function (s) {
    if (s.kind !== 'choice') return;
    var enums = (h.match(/typedef enum \{[^}]*\}/g) || []).join(' ');
    var re = new RegExp('\\b' + upper(s.group || s.id) + '_([A-Z0-9_]+)', 'g'), names = [], m;
    while ((m = re.exec(enums))) names.push(m[1].toLowerCase());
    assert.deepStrictEqual(names, s.options.map(function (o) { return o.id; }), s.id + ' choices');
  });
  var d = config.defaults();
  assert.strictEqual(config.options(d), h.match(/#define OPT_DEFAULT "(.*)"/)[1]);
  // Saving keeps known values and puts unknown ones back to their defaults.
  assert.ok(config.save(encodeURIComponent(JSON.stringify({ ring: 'spiral', seconds: 'more', track2: 'tides', fahrenheit: 'yes' }))));
  var s = config.load();
  assert.deepStrictEqual([s.ring, s.seconds, s.track2, s.fahrenheit, s.pin_sun], ['full', 'more', 'calendar', true, true]);
  assert.ok(!config.save('%7Bbroken'));
  // The page is a data URL whose script parses.
  var html = decodeURIComponent(config.pageURL().split(',').slice(1).join(','));
  assert.doesNotThrow(function () { new Function(html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'))); });
  delete global.localStorage;
});

test('rain: the threshold picks which slots count', function () {
  var slots = [0.2, 0.6, 0.2].map(function (mm, i) { return { start: i * 900, mm: mm, snowCm: 0 }; });
  assert.deepStrictEqual(schedule.rainWindows(slots, 0, 6, 0.5), [{ start: 900, end: 1800, snow: false }]);
});

test('tracks: layers overlay, neighbours of one colour join, gaps stay gaps', function () {
  var tracks = require('../src/pkjs/tracks');
  assert.deepStrictEqual(tracks.overlay([[{ start: 30, end: 40, text: 'B' }], [{ start: 0, end: 100, text: 'A' }]], 0, 100),
    [{ start: 0, end: 30, text: 'A' }, { start: 30, end: 40, text: 'B' }, { start: 40, end: 100, text: 'A' }]);
  assert.deepStrictEqual(tracks.overlay([[{ start: 0, end: 10, text: 'A' }, { start: 10, end: 20, text: 'A' },
    { start: 20, end: 30, text: '' }]], 0, 30), [{ start: 0, end: 20, text: 'A' }]);
  // Day from each sunrise to the next sunset, and from now when the next is a sunset.
  assert.deepStrictEqual(tracks.daylight([[100, 'Sunset'], [200, 'Sunrise'], [300, 'Sunset']], 0),
    [{ start: 0, end: 100 }, { start: 200, end: 300 }]);
  // Colours are GColor8 (0b11RRGGBB) in hex, at rest then lit.
  assert.strictEqual(tracks.code(tracks.rgb(2, 1, 0), tracks.rgb(3, 2, 0)), 'E4F8');
  // Every kind on the sample day: spans of colours (or calendar blocks), each track one message value.
  var ctx = require('../src/pkjs/demo').context(1797480000);
  ctx.theme = 'amber';
  ctx.rainMin = 0.1;
  ctx.limit = 15;
  tracks.KINDS.forEach(function (k) {
    var lines = tracks.track(k, ctx);
    assert.ok(lines.length, k);
    lines.forEach(function (l) { assert.ok(/^([0-9A-F]{4}){0,2}$|^e$/.test(l[1]), k + ': ' + l[1]); });
    assert.ok(schedule.utf8Length(schedule.encode(lines)) <= 255);
  });
  var sky = tracks.track('sky', ctx);
  assert.strictEqual(sky[0][1], tracks.code(tracks.rgb(0, 1, 2), tracks.rgb(1, 1, 3))); // raining now
});

test('tracks: nothing to see is a blank track, as the calendar is with no events', function () {
  var tracks = require('../src/pkjs/tracks'), now = 1797480000, hourly = [], air = [];
  for (var h = 0; h < 26; h++) {
    hourly.push({ start: now + h * 3600, temp: 18, wind: 10, cloud: 10, uv: 1 });
    air.push({ start: now + h * 3600, aqi: 30 });
  }
  // A dry, mild, calm, clear night with good air, the sun not up for the next day.
  var ctx = { now: now, theme: 'amber', rainMin: 0.1, sun: [], slots: [{ start: now, mm: 0, snowCm: 0 }],
    hourly: hourly, air: air, events: [] };
  tracks.KINDS.forEach(function (k) { assert.deepStrictEqual(tracks.track(k, ctx), [], k); });
});

test('TAF: flight categories along the main line, BECMG carrying on what it leaves out', function () {
  var taf = require('../src/pkjs/taf');
  assert.deepStrictEqual([[400, 5], [900, 5], [2000, 5], [null, 4], [null, 2.5], [null, 0.5], [null, 10]].map(function (c) {
    return taf.category(c[0], c[1]);
  }), ['LIFR', 'IFR', 'MVFR', 'MVFR', 'IFR', 'LIFR', 'VFR']);
  var report = { validTimeTo: 400, fcsts: [
    { timeFrom: 0, timeTo: 100, visib: '6+', clouds: [{ cover: 'BKN', base: 2500 }, { cover: 'FEW', base: 300 }] },
    { timeFrom: 100, timeTo: 300, fcstChange: 'BECMG', visib: 2 },          // the ceiling carries on: IFR
    { timeFrom: 150, timeTo: 200, fcstChange: 'TEMPO', visib: 0.5 },        // only possible
    { timeFrom: 300, timeTo: 400, fcstChange: 'FM', visib: '6+', clouds: [] }] };
  assert.deepStrictEqual(taf.periods(report), [{ start: 0, end: 100, category: 'MVFR' },
    { start: 100, end: 300, category: 'IFR' }, { start: 300, end: 400, category: 'VFR' }]);
  assert.deepStrictEqual(taf.periods(undefined), []);
  // A BECMG group's change comes some time in its window: the worse of before and after until it ends.
  assert.deepStrictEqual(taf.periods({ validTimeTo: 300, fcsts: [
    { timeFrom: 0, timeTo: 300, visib: 2, clouds: [] },
    { timeFrom: 100, timeTo: 300, timeBec: 200, fcstChange: 'BECMG', visib: '6+' }] }),
  [{ start: 0, end: 200, category: 'IFR' }, { start: 200, end: 300, category: 'VFR' }]);
  // A TEMPO or PROB group takes what it leaves out from the main line; one no worse than it adds nothing.
  var tempo = { validTimeTo: 300, fcsts: [{ timeFrom: 0, timeTo: 300, visib: '6+', clouds: [{ cover: 'OVC', base: 2000 }] },
    { timeFrom: 0, timeTo: 100, fcstChange: 'TEMPO', clouds: [{ cover: 'SCT', base: 5000 }] },
    { timeFrom: 100, timeTo: 200, fcstChange: 'PROB', visib: 2 }] };
  assert.deepStrictEqual(taf.timeline(null, tempo), [{ start: 0, end: 100, category: 'MVFR' },
    { start: 100, end: 200, category: 'MVFR', possible: 'IFR' }, { start: 200, end: 300, category: 'MVFR' }]);
  assert.deepStrictEqual(require('../src/pkjs/tracks').track('taf', { now: 0, taf: [{ start: 0, end: 100, category: 'VFR',
    possible: 'IFR' }] }).map(function (l) { return l[1]; }), ['0000E0F0', '']);
  // The METAR's hour comes first, its category given or worked out; the TAF carries on after it.
  assert.deepStrictEqual(taf.timeline({ obsTime: 50, fltCat: 'LIFR' }, report).map(function (p) {
    return [p.start, p.end, p.category];
  }), [[50, 3650, 'LIFR']]);
  assert.deepStrictEqual(taf.timeline({ obsTime: -3550, clouds: [{ cover: 'OVC', base: 700 }] }, report)[0],
    { start: -3550, end: 50, category: 'IFR' });
  assert.deepStrictEqual(taf.timeline({ obsTime: -3550 }, report)[1], { start: 50, end: 100, category: 'MVFR' });
  // TEMPO and PROB are only possible: kept apart from the main line, where they're worse than it.
  assert.deepStrictEqual(taf.timeline(null, report), [{ start: 0, end: 100, category: 'MVFR' },
    { start: 100, end: 150, category: 'IFR' }, { start: 150, end: 200, category: 'IFR', possible: 'LIFR' },
    { start: 200, end: 300, category: 'IFR' }, { start: 300, end: 400, category: 'VFR' }]);
  // The airport's row changes as they do, and is empty once the TAF ends.
  assert.deepStrictEqual(taf.lines('KPAE', taf.periods(report), 150), [[100, 'KPAE IFR'], [300, 'KPAE VFR'], [400, '']]);
  assert.deepStrictEqual(['kpae', ' sea ', 'EGLL', 'K1', 'KPAE!'].map(taf.airport), ['KPAE', 'KSEA', 'EGLL', '', '']);
  // On the track VFR is a gap; settings clean the airport.
  var lines = require('../src/pkjs/tracks').track('taf', { now: 0, taf: taf.periods(report) });
  assert.deepStrictEqual(lines.map(function (l) { return l[1]; }), ['C7CB', 'E0F0', '']);
  global.localStorage = { store: {}, getItem: function (k) { return this.store[k] || null; },
    setItem: function (k, v) { this.store[k] = v; } };
  var config = require('../src/pkjs/config');
  config.save(encodeURIComponent(JSON.stringify({ airport: 'pae', track1: 'taf' })));
  assert.strictEqual(config.load().airport, 'KPAE');
  // The page shows the phone's note on the airport only while it's still the one set.
  var page = function () { return decodeURIComponent(config.pageURL({ airport: { value: 'KPAE', text: 'Paine Fld · METAR and TAF' } })); };
  assert.ok(page().indexOf('Paine Fld · METAR and TAF') > 0);
  config.save(encodeURIComponent(JSON.stringify({ airport: 'KSEA' })));
  assert.strictEqual(page().indexOf('Paine Fld'), -1);
  config.save(encodeURIComponent(JSON.stringify({ airport: 'nope!' })));
  assert.strictEqual(config.load().airport, '');
  delete global.localStorage;
});

test('icons: sun, rain starting, events, the high and low, and flight categories', function () {
  var pins = require('../src/pkjs/pins');
  var ctx = { now: 0, rainMin: 0.1, sun: [[3600, 'Sunrise'], [7200, 'Sunset']], events: [[-60, 'Now', 600], [1800, 'Later', 2400]],
    slots: [0, 0, 0.5, 0.5].map(function (mm, i) { return { start: i * 900, mm: mm, snowCm: 0 }; }),
    hourly: [0, 1, 2, 3].map(function (h) { return { start: h * 3600, temp: [5, 2, 10, 8][h] }; }) };
  var on = { sun: true, rain: true, events: true, temp: true, fahrenheit: false };
  assert.deepStrictEqual(pins.pins(ctx, on), [[1800, 'D'], [1800, 'E'], [3600, 'R'], [3600, 'L2'], [7200, 'S'], [7200, 'H10']]);
  assert.deepStrictEqual(pins.pins(ctx, { temp: true, fahrenheit: true }), [[3600, 'L36'], [7200, 'H50']]);
  assert.deepStrictEqual(pins.pins(ctx, {}), []);
  // The crosswind's in the middle of its stretch over the limit, with the most it gets to; the moon's an hour after sunset, even just after.
  ctx.limit = 15;
  ctx.crosswinds = [[0, 14], [3600, 15], [7200, 21], [10800, 9], [14400, 16]].map(function (p) {
    return { start: p[0], end: p[0] + 3600, knots: p[1] };
  });
  assert.deepStrictEqual(pins.pins(ctx, { crosswind: true }), [[7200, 'X21'], [16200, 'X16']]);
  ctx.sunsets = [-1800, 7200, -7200];
  assert.deepStrictEqual(pins.pins(ctx, { night: true }), [[1800, 'N'], [10800, 'N']]);
  // A flight category icon where it changes, not where it stands already.
  ctx.taf = [{ start: -600, end: 1800, category: 'IFR' }, { start: 1800, end: 5400, category: 'MVFR' },
    { start: 5400, end: 9000, category: 'VFR' }];
  assert.deepStrictEqual(pins.pins(ctx, { flight: true }), [[1800, 'CMVFR'], [5400, 'CVFR']]);
});

test('civil twilight: either side of the day, as the US Naval Observatory has it', function () {
  // Seattle, 2026-12-22 PST (aa.usno.navy.mil/data/api): 07:19 to 16:57, sunrise 07:55, sunset 16:21.
  var sun = require('../src/pkjs/sun'), tracks = require('../src/pkjs/tracks'), midnight = Date.UTC(2026, 11, 22, 8) / 1000;
  var light = sun.light(47.6, -122.33, midnight, midnight + 86400);
  assert.strictEqual(light.length, 1);
  assert.ok(Math.abs(light[0].start - (midnight + 439 * 60)) <= 120 && Math.abs(light[0].end - (midnight + 1017 * 60)) <= 120);
  assert.deepStrictEqual(sun.light(80, 20, midnight, midnight + 86400), []); // polar night
  var day = tracks.track('daylight', { now: midnight, theme: 'amber', light: light,
    sun: [[midnight + 475 * 60, 'Sunrise'], [midnight + 981 * 60, 'Sunset']] });
  assert.deepStrictEqual(day.map(function (l) { return l[1]; }), ['D2E7', 'E4F8', 'D2E7', '']);
});

test('crosswind track: red from the limit, yellow from two thirds, what is possible as a stripe', function () {
  var ctx = { now: 0, limit: 15, crosswinds: [[9], [10], [15], [9, 20], [10, 14]].map(function (k, i) {
    return { start: i * 100, end: i * 100 + 100, knots: k[0], possible: k[1] };
  }) };
  assert.deepStrictEqual(require('../src/pkjs/tracks').track('crosswind', ctx),
    [[100, 'E8FC'], [200, 'E0F0'], [300, '0000E0F0'], [400, 'E8FC'], [500, '']]);
});

test('settings: the track count hides the tracks past it', function () {
  global.localStorage = { getItem: function () { return null; }, setItem: function () {} };
  var config = require('../src/pkjs/config'), d = config.defaults();
  assert.deepStrictEqual(config.trackKinds(d), ['sky', 'calendar', null, null]);
  d.tracks = 'four';
  assert.deepStrictEqual(config.trackKinds(d), ['sky', 'calendar', 'temperature', 'wind']);
  delete global.localStorage;
});

test('settings: what the rows want of the wearer\'s complications, and nothing until they\'re picked', function () {
  global.localStorage = { getItem: function () { return null; }, setItem: function () {} };
  var config = require('../src/pkjs/config'), d = config.defaults();
  function want(top, bottom, topElse, bottomElse) { d.top = top; d.bottom = bottom; d.top_else = topElse || 'day_utc'; d.bottom_else = bottomElse || 'day_utc'; return config.picks(d); }
  assert.strictEqual(want('day', 'none'), null);
  assert.strictEqual(config.options(config.defaults()).length, config.WATCH.length);
  assert.deepStrictEqual(want('picks', 'day'), { picks: [true, false], auto: false, dated: false, own: ';0', every: 1800 });
  assert.deepStrictEqual(want('day', 'auto'), { picks: [false, false], auto: true, dated: true, own: '03', every: 1800 });
  assert.deepStrictEqual(want('auto', 'picks', 'picks'), { picks: [true, true], auto: true, dated: false, own: ';;', every: 1800 });
  assert.ok(want('auto', 'none', 'airport') && config.row(d, 'airport'), 'fetched for what it may show');
  assert.ok(want('day', 'none', 'airport') === null && !config.row(d, 'airport'));
  d.update = '2_h';
  assert.strictEqual(want('picks', 'none').every, 7200);
  delete global.localStorage;
});

console.log(failed ? failed + ' failed' : 'all ' + passed + ' passed');
process.exit(failed ? 1 : 0);
