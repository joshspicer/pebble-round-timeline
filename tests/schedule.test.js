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

test('rain: windows become rain and snow spans', function () {
  assert.deepStrictEqual(schedule.rain([{ start: 0, end: 900, snow: false }, { start: 1800, end: null, snow: true }]),
    [[0, 'rain'], [900, ''], [1800, 'snow']]);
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
  assert.strictEqual(sources.busyText(), (now - 600) + '\te\n' + (now + 600) + '\t\n' + (now + 3600) + '\te\n' + (now + 7200) + '\t\n');
  delete global.Pebble;
});

test('settings: defaults, unknown values, and the watch\'s OPTIONS (src/c/options.h)', function () {
  var store = {};
  global.localStorage = { getItem: function (k) { return store[k] || null; }, setItem: function (k, v) { store[k] = String(v); } };
  var config = require('../src/pkjs/config');
  var fs = require('fs'), h = fs.readFileSync(__dirname + '/../src/c/options.h', 'utf8');
  var c = fs.readFileSync(__dirname + '/../src/c/options.c', 'utf8');
  var upper = function (id) { return id.toUpperCase(); };
  // The watch's fields are the watch settings, in order, each as wide as config.js says.
  var fields = h.match(/OPT_[A-Z_]+(?=[,\s])/g).filter(function (n) { return n !== 'OPT_COUNT' && n !== 'OPT_DEFAULT'; });
  fields = fields.filter(function (n, i) { return fields.indexOf(n) === i; });
  assert.deepStrictEqual(fields, config.WATCH.map(function (s) { return 'OPT_' + upper(s.id); }));
  config.WATCH.forEach(function (s) {
    assert.ok(c.indexOf('[OPT_' + upper(s.id) + '] = ' + config.width(s) + ',') >= 0, s.id + ' width');
    if (s.kind !== 'choice') return;
    var re = new RegExp('\\b' + upper(s.id) + '_([A-Z0-9_]+)', 'g'), names = [], m;
    while ((m = re.exec(h))) names.push(m[1].toLowerCase());
    assert.deepStrictEqual(names, s.options.map(function (o) { return o.id; }), s.id + ' choices');
  });
  var d = config.defaults();
  assert.strictEqual(config.options(d), eval(h.match(/#define OPT_DEFAULT (.*)/)[1].replace(/\(1 << /g, '(1<<')));
  // Saving keeps known values and puts unknown ones back to their defaults.
  assert.ok(config.save(encodeURIComponent(JSON.stringify({ ring: 'spiral', seconds: 'more', sky: false, fahrenheit: 'yes' }))));
  var s = config.load();
  assert.deepStrictEqual([s.ring, s.seconds, s.sky, s.fahrenheit, s.calendar], ['lanes', 'more', false, true, true]);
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

console.log(failed ? failed + ' failed' : 'all ' + passed + ' passed');
process.exit(failed ? 1 : 0);
