// node tests/again.test.js — an answer that doesn't come is asked for again soon: the phone side whole, with a pretend network and clock.
var assert = require('assert'), index = require.resolve('../src/pkjs/index'), modules = require('path').dirname(index);
var kept, on, sent, asked, timers, now, down, place, log = console.log, clock = Date.now, BEGAN = 1798480800000;

console.log = function () {};
global.setTimeout = function (f, ms) { timers.push({ f: f, at: now + (ms || 0) }); return timers.length; };
global.clearTimeout = function (n) { if (timers[n - 1]) timers[n - 1].f = null; };
Date.now = function () { return BEGAN + now; };
global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); } };
Object.defineProperty(global, 'navigator', { configurable: true, value: { geolocation: { getCurrentPosition: function (ok, no) {
  if (place) ok({ coords: { latitude: 40, longitude: -100 } }); else no({ code: 1 });
} } } });

function time(s) { return new Date(BEGAN + s * 1000).toISOString().slice(0, 16); }
function answer(url) {
  if (/open-meteo/.test(url)) return { latitude: 40, longitude: -100, utc_offset_seconds: 0, current: { temperature_2m: 6, weather_code: 3 },
    daily: { sunrise: [time(3600)], sunset: [time(30000)], temperature_2m_max: [9], temperature_2m_min: [2], precipitation_probability_max: [0] } };
  if (/\/metar/.test(url)) return [{ icaoId: 'KBOI', name: 'Boise Arpt, ID, US', obsTime: BEGAN / 1000 - 600, fltCat: 'VFR', wdir: 210, wspd: 12, visib: '10+', clouds: [] }];
  return [];
}
global.XMLHttpRequest = function () {};
XMLHttpRequest.prototype = { open: function (m, url) { this.url = url; }, send: function () {
  asked.push(Math.round(now / 1000));
  if (down && down.test(this.url)) { this.onerror(); return; }
  this.status = 200;
  this.responseText = JSON.stringify(answer(this.url));
  this.onload();
} };
global.Pebble = { addEventListener: function (n, f) { on[n] = f; }, getActiveWatchInfo: function () { return { model: 'x' }; },
  sendAppMessage: function (m, ok) { sent.push(m); ok(); } };

function pass(seconds) {
  for (var until = now + seconds * 1000; ;) {
    var due = timers.filter(function (t) { return t.f && t.at <= until; }).sort(function (a, b) { return a.at - b.at; })[0], f = due && due.f;
    if (!f) { now = until; return; }
    now = Math.max(now, due.at);
    due.f = null;
    f();
  }
}
function start() {
  kept = {}; on = {}; sent = []; asked = []; timers = []; now = 0;
  Object.keys(require.cache).forEach(function (k) { if (k.indexOf(modules) === 0) delete require.cache[k]; });
  require('../src/pkjs/config').save(encodeURIComponent(JSON.stringify({ airport: 'KBOI', tracks: 'one', track1: 'taf', layout: { top: 'airport', wide: 'temp', card: 'event' } })));
  require('../src/pkjs/index');
  on.ready();
}
function at() { return asked.filter(function (t, i) { return asked.indexOf(t) === i; }); }
function test(name, fn) {
  down = null; place = true;
  try { fn(); log('ok ' + name); } catch (e) { process.exitCode = 1; log('not ok ' + name + '\n  ' + e.stack); }
}

test('everything came: nothing is asked for until the watch does', function () {
  start();
  pass(7200);
  assert.deepStrictEqual([at(), sent.length], [[0], 1]);
});

test('several missed in a row: less and less often, then no more', function () {
  down = /./;
  start();
  pass(7200);
  assert.deepStrictEqual(at(), [0, 60, 180, 420, 900]);
  on.appmessage({ payload: { REFRESH: 1 } }); // still down: the watch's own asking goes on as it was
  pass(1800);
  assert.deepStrictEqual(at().slice(5), [7200]);
});

test('it comes back: the watch gets what it lacked, and that\'s the end of it; the next one missed is asked for soon again', function () {
  down = /./;
  start();
  pass(100);
  assert.ok(!sent.some(function (m) { return m.SUN; }));
  down = null;
  pass(7200);
  assert.ok(sent[sent.length - 1].SUN);
  assert.deepStrictEqual(at(), [0, 60, 180]);
  down = /metar/;
  on.appmessage({ payload: { REFRESH: 1 } });
  down = null;
  var whole = sent.length;
  pass(7200);
  assert.deepStrictEqual(at().slice(3), [7300, 7360]);
  assert.strictEqual(sent.length, whole + 1);
});

test('one answer of several, or the position, is enough to ask again', function () {
  down = /open-meteo/;
  start();
  down = null;
  pass(7200);
  assert.deepStrictEqual([at(), Boolean(sent[sent.length - 1].SUN)], [[0, 60], true]);
  place = null;
  start();
  place = true;
  pass(7200);
  assert.deepStrictEqual([at(), Boolean(sent[sent.length - 1].SUN)], [[0, 60], true]);
});

test('the watch asking meanwhile takes the place of the one that waits', function () {
  down = /./;
  start();
  pass(30);
  down = null;
  on.appmessage({ payload: { REFRESH: 1 } });
  pass(7200);
  assert.deepStrictEqual(at(), [0, 30]);
});
