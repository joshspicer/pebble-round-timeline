// Phone side of Round Timeline (PebbleKit JS): sunrise, sunset, the temperature and the next 12 hours of rain
// from Open-Meteo (no key), events from the phone's calendar (sources.js), sent to the watch as the ring's
// schedules (schedule.js), with the settings (config.js). Sent on start, when the calendar changes, and whenever the face asks (REFRESH: every 30
// minutes, with More Info, on reconnect). README.md lists every message key.
var schedule = require('./schedule');
var sources = require('./sources');
var demo = require('./demo');
var config = require('./config');

var TEMP_FOR = 3 * 3600; // the temperature hides this long after it was fetched
var RAIN_MM = { any: 0.1, steady: 0.5 }; // config.js "rain": mm in 15 minutes that count

var POSITION = 'position'; // localStorage: the last position the phone gave, for when it won't

function get(url, done) {
  var x = new XMLHttpRequest();
  x.open('GET', url, true);
  x.timeout = 20000;
  x.onload = function () {
    var body = null;
    try { body = x.status === 200 && x.responseText ? JSON.parse(x.responseText) : null; } catch (e) { body = null; }
    done(body);
  };
  x.onerror = x.ontimeout = function () { done(null); };
  x.send();
}

// `only` sends just the keys msg has (the watch keeps each key on its own), for a calendar update between
// refreshes; otherwise every key, so a cleared schedule clears what the watch stored.
function send(msg, only) {
  var out = {};
  ['EVENTS', 'BUSY', 'SUN', 'RAIN', 'TEMP'].forEach(function (k) {
    if (!only || msg[k] !== undefined) out[k] = msg[k] === undefined || msg[k] === null ? '' : msg[k];
  });
  out.OPTIONS = config.options(config.load());
  Pebble.sendAppMessage(out, function () { console.log('Round Timeline: sent'); },
    function (e) { console.log('Round Timeline: send failed ' + JSON.stringify(e)); });
}

// Open-Meteo gives local times ("2026-12-16T14:15") plus utc_offset_seconds for the place.
function unix(local, offset) {
  var p = local.split(/[-T:]/).map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2], p[3] || 0, p[4] || 0) / 1000 - offset;
}

// The day ahead: the temperature now, sunrise and sunset for two days, and rain in 15-minute steps for the
// ring's 12 hours.
function weatherURL(lat, lon, fahrenheit) {
  return 'https://api.open-meteo.com/v1/forecast?latitude=' + (Math.round(lat * 100) / 100) +
    '&longitude=' + (Math.round(lon * 100) / 100) +
    '&current=temperature_2m&daily=sunrise,sunset&minutely_15=precipitation,snowfall&forecast_minutely_15=48' +
    '&timezone=auto&forecast_days=2&temperature_unit=' + (fahrenheit ? 'fahrenheit' : 'celsius');
}

function weather(w, msg, settings) {
  var now = Date.now() / 1000, off = w.utc_offset_seconds || 0, sun = [];
  (w.daily.sunrise || []).forEach(function (r, i) {
    sun.push([unix(r, off), 'Sunrise']);
    if (w.daily.sunset && w.daily.sunset[i]) sun.push([unix(w.daily.sunset[i], off), 'Sunset']);
  });
  sun.sort(function (a, b) { return a[0] - b[0]; });
  msg.SUN = schedule.encode(sun.filter(function (e) { return e[0] > now; }));
  if (w.current) msg.TEMP = schedule.encode([[0, Math.round(w.current.temperature_2m) + '\u00b0'], [now + TEMP_FOR, '']]);
  var m = w.minutely_15;
  if (m) {
    var slots = m.time.map(function (t, i) {
      return { start: unix(t, off), mm: m.precipitation[i] || 0, snowCm: (m.snowfall && m.snowfall[i]) || 0 };
    });
    msg.RAIN = schedule.encode(schedule.rain(schedule.rainWindows(slots, now, 6, RAIN_MM[settings.rain])));
  }
}

// The phone's position; if it won't give one, the last it gave.
function position(done) {
  var fallback = function () {
    var last = null;
    try { last = JSON.parse(localStorage.getItem(POSITION)); } catch (e) { last = null; }
    done(last ? last.lat : null, last ? last.lon : null);
  };
  navigator.geolocation.getCurrentPosition(function (p) {
    localStorage.setItem(POSITION, JSON.stringify({ lat: p.coords.latitude, lon: p.coords.longitude }));
    done(p.coords.latitude, p.coords.longitude);
  }, fallback, { timeout: 15000, maximumAge: 30 * 60 * 1000 });
}

// The sample day: when the settings ask for it, and always in the SDK emulator (its model is
// "qemu_platform_…").
function sample() {
  var w = Pebble.getActiveWatchInfo && Pebble.getActiveWatchInfo();
  return config.load().sample || !!(w && /^qemu/.test(w.model || ''));
}

function refresh() {
  if (sample()) { send(demo.message(Date.now() / 1000)); return; }
  var msg = {};
  var done = function () {
    msg.EVENTS = sources.eventsText(Date.now() / 1000);
    msg.BUSY = sources.busyText();
    send(msg);
  };
  position(function (lat, lon) {
    if (lat === null) { done(); return; }
    var settings = config.load();
    get(weatherURL(lat, lon, settings.fahrenheit), function (w) {
      if (w && w.daily) weather(w, msg, settings);
      done();
    });
  });
}

// The calendar pushes its changes: they go straight to the watch.
function sourceChanged() {
  if (sample()) return;
  send({ EVENTS: sources.eventsText(Date.now() / 1000), BUSY: sources.busyText() }, true);
}

Pebble.addEventListener('ready', function () {
  if (!sources.subscribe(sourceChanged)) console.log('Round Timeline: no plugin sources (Pebble app before 2.0)');
  refresh();
});
Pebble.addEventListener('appmessage', function (e) { if (e.payload && e.payload.REFRESH) refresh(); });
Pebble.addEventListener('showConfiguration', function () { Pebble.openURL(config.pageURL()); });
Pebble.addEventListener('webviewclosed', function (e) { if (config.save(e && e.response)) refresh(); });
