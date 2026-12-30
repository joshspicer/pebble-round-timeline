// The trips' forecasts (src/pkjs/trips.js) and the phone app that fetches them (index.js), against made-up
// answers: node tests/trips.test.js.
var assert = require('assert');
var trips = require('../src/pkjs/trips');

function codes(title, home) { return trips.named(title, home).map(function (a) { return a.as + '=' + a.id; }).join(' '); }

// Which codes in a title are airports.
assert.strictEqual(codes('Fly KPAE-KBOI', 'KPAE'), 'KPAE=KPAE KBOI=KBOI');
assert.strictEqual(codes('SEA to BOI', ''), 'SEA=KSEA BOI=KBOI');
assert.strictEqual(codes('KPAE → KYKM → KBOI', ''), 'KPAE=KPAE KYKM=KYKM KBOI=KBOI');
assert.strictEqual(codes('EGLL/LFPG', 'KPAE'), 'EGLL=EGLL LFPG=LFPG');
assert.strictEqual(codes('Lunch at KBOI', 'KPAE'), 'KBOI=KBOI');
['Lunch at KBOI', 'Ski trip SAT-SUN', 'JAN - MAR review', 'fly kpae-kboi', 'CEO/CFO sync'].forEach(function (t) {
  assert.strictEqual(codes(t, ''), '', t);
});
['Miami HEAT game', 'SAVE THE DATE', 'WILL and SAM', 'Call SEA'].forEach(function (t) {
  assert.strictEqual(codes(t, 'KPAE'), '', t);
});

// Each airport's window: the start for the first, the end for the last, all of it for the only one.
var H = 3600, plan = trips.list([[0, 'KPAE-KSEA', H], [2 * H, 'KPAE-KBOI', 5 * H], [6 * H, 'KBOI lesson', 7 * H]], 'KPAE', 0);
assert.deepStrictEqual(plan.map(function (t) { return t.legs.map(function (l) { return [l.id, l.from / H, l.to / H]; }); }),
  [[['KPAE', 1, 3], ['KBOI', 4, 6]], [['KBOI', 5, 8]]]);
assert.deepStrictEqual(trips.ids(plan), ['KBOI', 'KPAE']);

// The worst of the window; no forecast unless the periods cover it.
var reports = { KPAE: [{ start: 0, end: 2 * H, category: 'VFR' }, { start: 2 * H, end: 9 * H, category: 'MVFR', possible: 'IFR' }],
  KBOI: [{ start: 0, end: 5 * H, category: 'IFR' }] };
var known = trips.forecasts(plan, reports, 0);
assert.deepStrictEqual(trips.lines(known), [[2 * H, 'KPAE:MVFR/IFR KBOI:']]);
assert.deepStrictEqual(trips.lines(trips.forecasts(plan, {}, 0)), []);
function around(gap) { // KBOI's 5h to 8h, with a gap at 6h
  return trips.lines(trips.forecasts(plan.slice(1), { KBOI: [{ start: 0, end: 6 * H, category: 'VFR' },
    { start: 6 * H + gap, end: 9 * H, category: 'IFR' }] }, 0)).length;
}
assert.deepStrictEqual([around(240), around(H)], [1, 0]);

// Worse is worse than last time; a forecast that didn't come changes nothing.
var before = trips.categories(known, {});
assert.deepStrictEqual(before, { '7200 KPAE': 'MVFR' });
assert.strictEqual(trips.worsened({}, before), false);
assert.strictEqual(trips.worsened(before, { '7200 KPAE': 'IFR' }), true);
assert.strictEqual(trips.worsened(before, { '7200 KPAE': 'VFR' }), false);
assert.deepStrictEqual(trips.categories(trips.forecasts(plan, {}, 0), before), before);

// The phone app, end to end: the calendar arrives after the first refresh, the arrival goes from VFR to IFR,
// the network goes, and an airport with no METAR.
var now = Math.floor(Date.now() / 1000), vis = 6, online = true, sent = [], urls = [], handlers = {}, source;
function reply(url) {
  urls.push(url);
  var asked = /ids=([^&]*)/.exec(url), list = asked ? asked[1].split(',') : [];
  if (url.indexOf('/metar?') > 0) {
    return JSON.stringify(list.filter(function (id) { return id !== 'KAWO'; }).map(function (id) {
      return { icaoId: id, name: id + ' Fld', obsTime: now - 600, visib: 10, clouds: [] };
    }));
  }
  if (url.indexOf('/taf?') > 0) {
    return JSON.stringify(list.map(function (id) {
      return { icaoId: id, validTimeTo: now + 24 * H, fcsts: [{ timeFrom: now - H, timeTo: now + 24 * H,
        visib: id === 'KBOI' ? vis : 6, clouds: [] }] };
    }));
  }
  return '{}';
}
global.XMLHttpRequest = function () {};
XMLHttpRequest.prototype.open = function (m, url) { this.url = url; };
XMLHttpRequest.prototype.send = function () {
  if (!online) { this.onerror(); return; }
  this.responseText = reply(this.url);
  this.status = this.responseText === '[]' ? 204 : 200;
  if (this.status === 204) this.responseText = '';
  this.onload();
};
var store = {};
global.localStorage = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = v; } };
Object.defineProperty(global, 'navigator', { configurable: true, value: { geolocation: {
  getCurrentPosition: function (ok, fail) { fail(); } } } });
global.Pebble = { addEventListener: function (n, f) { handlers[n] = f; }, getActiveWatchInfo: function () { return { model: 'x' }; },
  sendAppMessage: function (m, ok) { sent.push(m); ok(); }, subscribeToSource: function (o) { source = o; },
  openURL: function (u) { Pebble.page = decodeURIComponent(u); } };
console.log = (function (log) { return function (s) { if (!/^Round Timeline: /.test(s)) log(s); }; })(console.log);
var config = require('../src/pkjs/config');
function set(airport) { config.save(encodeURIComponent(JSON.stringify({ airport: airport, trip_alert: true }))); }
function latest() { return sent[sent.length - 1]; }
set('KPAE');
require('../src/pkjs/index');
handlers.ready();
assert.strictEqual(latest().TRIPS, '');
var start = now + 3 * H;
source.onData({ instances: [{ properties: { name: { shortText: { text: 'Secret client KPAE-KBOI' } },
  starts_at: { timestamp: { value: start } }, ends_at: { timestamp: { value: start + 2 * H } } } }] });
assert.strictEqual(latest().TRIPS, start + '\tKPAE:VFR KBOI:VFR\n');
assert.ok(urls.some(function (u) { return u.indexOf('ids=KBOI,KPAE&') > 0; }));
assert.ok(urls.every(function (u) { return !/secret|client/i.test(u); }), 'only the codes leave the phone');
assert.strictEqual(latest().WORSE, undefined);
vis = 2;
urls.length = 0;
handlers.appmessage({ payload: { REFRESH: 2 } }); // BLE nudge reuses cached METAR/TAF
assert.strictEqual(urls.length, 0, 'nudge reuses cached reports');
assert.strictEqual(latest().TRIPS, start + '\tKPAE:VFR KBOI:VFR\n');
handlers.appmessage({ payload: { REFRESH: 1 } });
assert.strictEqual(latest().TRIPS, start + '\tKPAE:VFR KBOI:IFR\n');
assert.strictEqual(latest().WORSE, 1);
handlers.appmessage({ payload: { REFRESH: 1 } });
assert.strictEqual(latest().WORSE, undefined, 'once');
online = false;
handlers.appmessage({ payload: { REFRESH: 1 } });
assert.strictEqual(latest().TRIPS, start + '\tKPAE:VFR KBOI:IFR\n');
online = true;
handlers.showConfiguration();
assert.ok(Pebble.page.indexOf('KPAE Fld · METAR and TAF') > 0);
set('KAWO');
handlers.appmessage({ payload: { REFRESH: 1 } });
handlers.showConfiguration();
assert.ok(Pebble.page.indexOf('No reports from here') > 0);

console.log('trips: all passed');
