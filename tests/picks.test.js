// node tests/picks.test.js — the wearer's complications (src/pkjs/picks.js), with Pebble's plugin sources played by hand. The same in both faces.
var assert = require('assert');
var store = {}, subs, now = 1798480000, real = { now: Date.now, timeout: setTimeout, clear: clearTimeout }, timers;
global.localStorage = { getItem: function (k) { return store[k] || null; }, setItem: function (k, v) { store[k] = String(v); } };
global.Pebble = { subscribeToSource: function (c) {
  var one = { ask: c, open: true };
  subs.push(one);
  return { unsubscribe: function () { one.open = false; } };
} };
Date.now = function () { return now * 1000; };
global.setTimeout = function (fn, ms) { timers.push({ fn: fn, at: now + ms / 1000 }); return timers.length; };
global.clearTimeout = function (id) { if (id && timers[id - 1]) timers[id - 1].fn = null; };

var picks, changes, n = 0;
function test(name, fn) {
  subs = [];
  timers = [];
  changes = 0;
  delete require.cache[require.resolve('../src/pkjs/picks')];
  picks = require('../src/pkjs/picks');
  fn();
  n++;
  console.log('ok ' + n + ' ' + name);
}
function wait(seconds) {
  now += seconds;
  timers.forEach(function (t) { var fn = t.fn; if (fn && t.at <= now) { t.fn = null; fn(); } });
}
function source(name) { return subs.filter(function (s) { return s.open && s.ask.category + '/' + s.ask.item === name; }).pop(); }
function says(name, list, until) { source(name).ask.onData({ instances: list.map(function (p) { return { properties: p }; }), validUntilMs: until && until * 1000 }); }
function text(t) { return { shortText: { text: t } }; }
function slot(category, item, property, index) {
  return { category: text(category), item: text(item), property: text(property), index: { numericValue: { value: index || 0 } } };
}
function changed() { changes++; }
function want(some, extra) {
  var w = { picks: some, auto: false, dated: false, own: 'own' };
  for (var k in extra) w[k] = extra[k];
  return w;
}

test('nothing wanted asks for nothing, nor does a Pebble app without sources', function () {
  picks.follow(null, changed);
  picks.follow(want([false, false]), changed);
  var had = Pebble.subscribeToSource;
  delete Pebble.subscribeToSource;
  picks.follow(want([true], { auto: true, dated: true }), changed);
  Pebble.subscribeToSource = had;
  assert.strictEqual(subs.length, 0);
});
test('each spot has the next of the list; what can\'t be read or shown gives its place', function () {
  var w = want([true, false, true, true]);
  picks.follow(w, changed);
  picks.follow(w, changed); // saving the settings again asks nothing again
  assert.strictEqual(subs.length, 1);
  assert.strictEqual(picks.encode(w), '0\t0\t\t\town\t\t\t\t');
  says('preferences/complications', [slot('health', 'heart', 'rate'), slot('secret', 'thing', 'some_name'), slot('calendar', 'event', 'starts_at', 1), slot('phone', 'phone_state', 'battery_level')]);
  says('health/heart', [{ rate: { numericValue: { value: 72.04, unit: 'bpm' } } }]);
  source('secret/thing').ask.onError({ code: 'PERMISSION_DENIED' });
  says('calendar/event', [{ name: text('One'), starts_at: { timestamp: { value: now + 60 } } }, { name: text('Dinner'), starts_at: { timestamp: { value: now + 7200 } } }]);
  assert.strictEqual(picks.encode(w), '0\t0\t\t\town\t\t\t\t', 'not until all have answered');
  says('phone/phone_state', [{ battery_level: { numericValue: { value: 85, unit: '%' } } }]);
  assert.strictEqual(picks.encode(w), (now + 3600) + '\t0\t\t\town\t72 bpm\t\t\u0001' + (now + 7200) + ' Dinner\t85% phone');
  assert.deepStrictEqual(picks.denied(), ['some name']);
  assert.strictEqual(source('calendar/event').ask.limit, 2);
});
test('one that never answers is let go; the last ones stand till then, for an hour', function () {
  var w = want([true]), before = picks.encode(w);
  assert.ok(/72 bpm$/.test(before), 'from before a restart: ' + before);
  picks.follow(w, changed);
  says('preferences/complications', [slot('slow', 'one', 'x'), slot('quick', 'one', 'x')]);
  says('quick/one', [{ x: text('Quick') }]);
  assert.ok(/72 bpm$/.test(picks.encode(w)));
  wait(9);
  assert.ok(/\tQuick$/.test(picks.encode(w)));
  now += 4000;
  says('preferences/complications', [slot('slow', 'one', 'x')]);
  assert.strictEqual(picks.encode(w), '0\t0\t\t\town\t', 'too old to stand in');
});
test('a list that changes, a plugin that\'s updated, and one that goes', function () {
  var w = want([true]);
  picks.follow(w, changed);
  says('preferences/complications', [slot('a', 'one', 'x')]);
  var old = source('a/one');
  says('preferences/complications', [slot('b', 'one', 'x')]);
  assert.ok(!old.open);
  old.ask.onData({ instances: [{ properties: { x: text('Old') } }] });
  says('b/one', [{ x: text('New') }]);
  assert.ok(/\tNew$/.test(picks.encode(w)));
  source('b/one').ask.onError({ code: 'UNKNOWN' }); // updated: asked for again, and it stands meanwhile
  var asked = subs.length;
  wait(6);
  assert.strictEqual(subs.length, asked + 1);
  assert.ok(/\tNew$/.test(picks.encode(w)));
  source('b/one').ask.onError({ code: 'PLUGIN_UNAVAILABLE' });
  assert.strictEqual(picks.encode(w).split('\t').pop(), '');
  says('preferences/complications', []);
  assert.strictEqual(picks.encode(w), '0\t0\t\t\town\t');
});
test('they stand past the next time the watch asks, however seldom', function () {
  var w = want([true]);
  picks.follow(w, changed);
  says('preferences/complications', [slot('a', 'one', 'x')]);
  says('a/one', [{ x: text('A') }]);
  [[undefined, 3600], [900, 3600], [3600, 5400], [7200, 9000]].forEach(function (c) {
    w.every = c[0];
    assert.strictEqual(+picks.encode(w).split('\t')[0] - now, c[1]);
  });
});
test('cards due and the date and UTC, for spots that choose for themselves', function () {
  var w = want([false, false], { auto: true, dated: true });
  picks.follow(w, changed);
  assert.deepStrictEqual(subs.map(function (s) { return s.ask.category + '/' + s.ask.item; }), ['flashcards/due', 'clock/format']);
  says('flashcards/due', [{ due: { numericValue: { value: 12 } } }], now + 600);
  says('clock/format', [{ date_and_zulu: text('U;L:%a %d') }]);
  assert.strictEqual(picks.encode(w), '0\t' + (now + 3600) + '\t12\tU;L:%a %d\town\t\t');
  now += 3000;
  assert.strictEqual(picks.encode(w), '0\t' + (now + 1200) + '\t12\tU;L:%a %d\town\t\t');
  now += 1300;
  assert.strictEqual(picks.encode(w), '0\t0\t\tU;L:%a %d\town\t\t');
  says('flashcards/due', [], now + 600);
  says('clock/format', []);
  assert.strictEqual(picks.encode(w), '0\t0\t\t\town\t\t');
  assert.ok(changes >= 4);
});
test('no such plugins: nothing, asked for again now and then, and back when one comes', function () {
  var w = want([false], { auto: true });
  picks.follow(w, changed);
  for (var i = 0; i < 4; i++) { source('flashcards/due').ask.onError({ code: 'PLUGIN_UNAVAILABLE' }); wait(61); }
  assert.strictEqual(subs.length, 5);
  says('flashcards/due', [{ due: { numericValue: { value: 1 } } }]);
  assert.strictEqual(picks.encode(w).split('\t')[2], '1');
});
test('it always fits, and stays whole', function () {
  var w = want([true, true, true, true, true], { own: 'airport,12' }), long = 'A very long reading \ud83d\ude00\ud83d\ude00 that goes on and on and on and on\t\n';
  picks.follow(w, changed);
  says('preferences/complications', [0, 1, 2, 3].map(function (i) { return slot('l' + i, 'one', 'x'); }).concat([slot('clock', 'now', 'mine')]));
  for (var i = 0; i < 4; i++) says('l' + i + '/one', [{ x: text(long) }]);
  says('clock/format', [{ mine: text('U;L:%a %d \u00b7 |0:%H:%MZ%+') }]);
  var s = picks.encode(w), f = s.split('\t');
  assert.ok(Buffer.byteLength(s) <= 255 && Buffer.byteLength(s) > 245, Buffer.byteLength(s));
  assert.strictEqual(f.length, 10);
  assert.strictEqual(f[9], '\u0002U;L:%a %d \u00b7 |0:%H:%MZ%+');
  assert.ok(!/[\ud800-\udbff](?![\udc00-\udfff])/.test(s));
});
test('whatever a property is, it says what it\'s of', function () {
  var w = picks.words;
  assert.deepStrictEqual([w(null), w({ numericValue: { value: 3 } }, 'uv_index'), w({ numericValue: { value: 40, unit: '%' } }, 'precipitation'), w({ boolean: { value: false } }),
    w({ timestamp: { value: 100.5 } }, 'starts_at', 'Run'), w({ timestamp: { value: 100 }, shortText: { text: 'All day' } }, 'starts_at', 'Fair'), w({ numericValue: { value: 21.26, unit: '\u00b0C' } }, 'temperature')],
  ['', '3 UV', '40% rain', 'Off', '\u0001100 Run', 'All day Fair', '21.3\u00b0C']);
});
console.log('picks: all ' + n + ' passed');
