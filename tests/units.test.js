// node tests/units.test.js — the temperature, in either unit, from the forecast to what the watch gets, with the phone side
// (index.js) started afresh each time, as after a restart.
var assert = require('assert');
var kept = {}, sent, online, asked, on, passed = 0, failed = 0;

function test(name, fn) {
  try { fn(); passed++; console.log('ok ' + (passed + failed) + ' ' + name); } catch (e) { failed++; console.log('not ok ' + (passed + failed) + ' ' + name + '\n  ' + e.message); }
}

// Open-Meteo's answer: the temperature now, then each hour's.
function forecast(current, hourly) {
  var start = Math.floor(Date.now() / 3600000) * 3600, time = function (h) { return new Date((start + h * 3600) * 1000).toISOString().slice(0, 16); };
  var none = hourly.map(function () { return 0; });
  return JSON.stringify({ utc_offset_seconds: 0, current: { temperature_2m: current }, hourly: { time: none.map(function (z, i) { return time(i); }),
    temperature_2m: hourly, wind_speed_10m: none, cloud_cover: none, uv_index: none } });
}

global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); } };
Object.defineProperty(global, 'navigator', { configurable: true, value: { geolocation: { getCurrentPosition: function (ok) {
  ok({ coords: { latitude: 47.9, longitude: -122.3 } });
} } } });
global.Pebble = { addEventListener: function (n, f) { on[n] = f; }, sendAppMessage: function (m, ok) { sent = m; ok(); } };
global.XMLHttpRequest = function () {};
XMLHttpRequest.prototype = { open: function (m, url) { this.url = url; }, send: function () {
  asked.push(this.url);
  if (!online || !/\/v1\/forecast/.test(this.url)) { this.onerror(); return; }
  this.status = 200;
  this.responseText = online;
  this.onload();
} };

// Starts the phone side; what it sends is in `sent`.
function start(answer) {
  on = {}; sent = null; asked = []; online = answer;
  delete require.cache[require.resolve('../src/pkjs/index')];
  var log = console.log;
  console.log = function () {};
  require('../src/pkjs/index');
  on.ready();
  console.log = log;
}

// Saves the settings as the page does.
function save(settings) {
  var log = console.log;
  console.log = function () {};
  on.webviewclosed({ response: encodeURIComponent(JSON.stringify(settings)) });
  console.log = log;
}

// The temperatures the watch has: the row's, then the high's and the low's.
function shown() {
  var icon = function (c) { return (sent.PINS.match(new RegExp('\t' + c + '(-?\\d+)\n')) || [])[1]; };
  return [sent.TEMP.split('\n')[0].split('\t')[1], icon('H'), icon('L')];
}

test('Fahrenheit until Celsius is picked, then every temperature changes, and back', function () {
  start(forecast(6.2, [6, 7, 10, 3, 5]));
  assert.deepStrictEqual(shown(), ['43°', '50', '37']);
  save({ fahrenheit: false });
  assert.deepStrictEqual(shown(), ['6°', '10', '3']);
  save({ fahrenheit: true });
  assert.deepStrictEqual(shown(), ['43°', '50', '37']);
});

test('a kept forecast changes unit with no network, and the choice outlasts a restart', function () {
  start(forecast(6.2, [6, 7, 10, 3, 5]));
  start(null);
  save({ fahrenheit: false });
  assert.deepStrictEqual(shown(), ['6°', '10', '3']);
  start(null);
  assert.deepStrictEqual(shown(), ['6°', '10', '3']);
  assert.ok(asked.every(function (u) { return u.indexOf('temperature_unit') < 0; })); // one forecast for both units
  save({ fahrenheit: true });
  assert.deepStrictEqual(shown(), ['43°', '50', '37']);
});

test('below zero, about zero and three figures', function () {
  [[-40, [-40, -30, -45], ['-40°', '-22', '-49'], ['-40°', '-30', '-45']], [-0.4, [0, 4, -0.4], ['31°', '39', '31'], ['0°', '4', '0']],
    [40.6, [40, 45, 38], ['105°', '113', '100'], ['41°', '45', '38']]].forEach(function (c) {
    start(forecast(c[0], c[1]));
    save({ fahrenheit: true });
    assert.deepStrictEqual(shown(), c[2]);
    save({ fahrenheit: false });
    assert.deepStrictEqual(shown(), c[3]);
  });
});

test('the temperature hides three hours after it was fetched, however late a kept forecast is used', function () {
  var clock = Date.now, fetched = Math.floor(clock() / 1000), hides = function () { return +sent.TEMP.split('\n')[1].split('\t')[0]; };
  var later = function (hours) { Date.now = function () { return (fetched + hours * 3600) * 1000; }; };
  try {
    later(0);
    start(forecast(6.2, [6, 7]));
    assert.strictEqual(hides(), fetched + 3 * 3600);
    [2, 20].forEach(function (h) { // no network: from the refresh a restart brings, and one the watch asks for
      later(h);
      start(null);
      assert.strictEqual(hides(), fetched + 3 * 3600);
      on.appmessage({ payload: { REFRESH: 1 } });
      assert.strictEqual(hides(), fetched + 3 * 3600);
    });
    start(forecast(8, [8, 9])); // back online
    assert.strictEqual(hides(), fetched + 23 * 3600);
  } finally { Date.now = clock; }
});

test('the settings page has both units, Fahrenheit first, and either is kept', function () {
  var config = require('../src/pkjs/config');
  var s = [].concat.apply([], config.SECTIONS.map(function (x) { return x.settings; })).filter(function (x) { return x.id === 'fahrenheit'; })[0];
  assert.deepStrictEqual(s.options.map(function (o) { return o.name; }), ['Fahrenheit', 'Celsius']);
  assert.strictEqual(config.defaults().fahrenheit, true);
  [true, false].forEach(function (f) {
    kept['round-timeline-settings'] = JSON.stringify({ fahrenheit: f });
    assert.strictEqual(config.load().fahrenheit, f);
  });
});

console.log(failed ? failed + ' failed' : 'all ' + passed + ' passed');
process.exit(failed ? 1 : 0);
