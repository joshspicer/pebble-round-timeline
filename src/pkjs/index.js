// Phone side of Round Timeline (PebbleKit JS). It gathers the day ahead (sunrise and sunset, rain, the
// hourly weather and air quality from Open-Meteo, no key; an airport's METAR, TAF and runways from
// aviationweather.gov, no key, taf.js and runways.js; events from the phone's calendar, sources.js),
// works out the ring's tracks (tracks.js) and icons (pins.js) as the settings say (config.js), and sends
// them as schedules (schedule.js). Sent on start, when the calendar changes, and whenever the face asks
// (REFRESH: as often as the settings say, with More Info, on reconnect). README.md lists every message key.
var schedule = require('./schedule');
var sources = require('./sources');
var tracks = require('./tracks');
var pins = require('./pins');
var demo = require('./demo');
var config = require('./config');
var taf = require('./taf');
var trips = require('./trips');
var runways = require('./runways');
var sun = require('./sun');
var picks = require('./picks');
var again = require('./again');

var TRACKS = 4;           // TRACK0..TRACK3 (package.json messageKeys)
var TEMP_FOR = 3 * 3600;  // the temperature hides this long after it was fetched
var RAIN_MM = { any: 0.1, steady: 0.5 }; // config.js "rain": mm in 15 minutes that count
var POSITION = 'position'; // localStorage: the last position the phone gave, for when it won't
var TRIPS = 'trips';      // localStorage: the trips' last categories, to tell when one gets worse
var NOTES = 'notes';      // localStorage: notes for the settings page (config.pageURL)
var KEPT_FOR = 24 * 3600;  // a kept answer stands in this long (tracks.js SPAN: what's past is cut off)
var WEATHER_FOR = 15 * 60; // seconds Open-Meteo stands, so frequent BLE nudges don't refetch every minute
var REPORTS_FOR = 5 * 60;
var FORECAST_FOR = 10 * 60;
var RUNWAYS_FOR = 7 * KEPT_FOR; // an airport's runways aren't asked for again within this

var TOGETHER_MS = 1000;   // the complications' answers within this go in one message

var last = null; // the last day gathered, so a calendar change can be sent with the weather it had

function get(url, done) {
  var x = new XMLHttpRequest();
  x.open('GET', url, true);
  x.timeout = 20000;
  // 204 is aviationweather.gov's "none": no METAR from there.
  x.onload = function () { done(x.status === 200 ? x.responseText : x.status === 204 ? '[]' : null); };
  x.onerror = x.ontimeout = function () { done(null); };
  x.send();
}

function parse(text) {
  try { return text ? JSON.parse(text) : null; } catch (e) { return null; }
}

// An object kept in localStorage; {} for none.
function stored(name) { return parse(localStorage.getItem(name)) || {}; }

// `url`'s answer, kept in localStorage under `name`; when one doesn't come (no signal, a server down) the
// last kept for the same URL stands in for a day, so the ring keeps what it had rather than going blank.
// `done` gets the answer and when it was fetched. With `fresh` (seconds), one kept less than that long ago is
// used without asking.
function answer(name, url, done, fresh) {
  var had = parse(localStorage.getItem(name));
  if (fresh && had && had.url === url && Date.now() / 1000 - had.at < fresh) { done(parse(had.text), had.at); return; }
  get(url, function (text) {
    var body = parse(text), now = Date.now() / 1000;
    if (body) {
      localStorage.setItem(name, JSON.stringify({ url: url, at: now, text: text }));
      done(body, now);
      return;
    }
    again.miss();
    if (had && had.url === url && now - had.at < KEPT_FOR) done(parse(had.text), had.at);
    else done(null);
  });
}

// Open-Meteo gives local times ("2026-12-16T14:15") plus utc_offset_seconds for the place.
function unix(local, offset) {
  var p = local.split(/[-T:]/).map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2], p[3] || 0, p[4] || 0) / 1000 - offset;
}

function where(lat, lon) {
  return 'latitude=' + (Math.round(lat * 100) / 100) + '&longitude=' + (Math.round(lon * 100) / 100) + '&timezone=auto';
}

// The next day: the temperature now, sunrise and sunset, rain in 15-minute steps, and the hourly weather.
// Always Celsius and km/h: the tracks' bands are in those, and the watch's unit is converted (pins.js).
function weatherURL(lat, lon) {
  return 'https://api.open-meteo.com/v1/forecast?' + where(lat, lon) + '&current=temperature_2m' +
    '&daily=sunrise,sunset&forecast_days=2&minutely_15=precipitation,snowfall&forecast_minutely_15=96' +
    '&hourly=temperature_2m,wind_speed_10m,cloud_cover,uv_index&forecast_hours=26';
}

function airURL(lat, lon) {
  return 'https://air-quality-api.open-meteo.com/v1/air-quality?' + where(lat, lon) + '&hourly=us_aqi&forecast_days=2';
}

// The latest METARs or TAFs, or the details, of some airports (aviationweather.gov Data API, `kind` metar, taf
// or airport; JSON, a list with one entry each), by ICAO code.
function reportURL(kind, ids) { return 'https://aviationweather.gov/api/data/' + kind + '?ids=' + ids + '&format=json'; }

// Those lists as each airport's periods: { KBOI: taf.timeline(...) }.
function timelines(ids, metars, tafs) {
  var out = {};
  ids.forEach(function (id) {
    var of = function (list) { return (list || []).filter(function (r) { return r.icaoId === id; })[0]; };
    out[id] = taf.timeline(of(metars), of(tafs));
  });
  return out;
}

// The answers (Open-Meteo's weather and air; the airport's METAR, TAF and details lists, as `airport`) as the
// context tracks.js and pins.js take.
function context(now, w, a, airport) {
  var off = (w && w.utc_offset_seconds) || 0, ctx = { now: now, sun: [], slots: [], hourly: [], air: [] };
  if (w && w.daily) {
    (w.daily.sunrise || []).forEach(function (r, i) {
      ctx.sun.push([unix(r, off), 'Sunrise']);
      if (w.daily.sunset && w.daily.sunset[i]) ctx.sun.push([unix(w.daily.sunset[i], off), 'Sunset']);
    });
    ctx.sunsets = ctx.sun.filter(function (e) { return e[1] === 'Sunset'; }).map(function (e) { return e[0]; });
    ctx.sun = ctx.sun.filter(function (e) { return e[0] > now; }).sort(function (x, y) { return x[0] - y[0]; });
  }
  var m = w && w.minutely_15, h = w && w.hourly;
  if (m) {
    ctx.slots = m.time.map(function (t, i) {
      return { start: unix(t, off), mm: m.precipitation[i] || 0, snowCm: (m.snowfall && m.snowfall[i]) || 0 };
    });
  }
  if (h) {
    ctx.hourly = h.time.map(function (t, i) {
      return { start: unix(t, off), temp: h.temperature_2m[i], wind: h.wind_speed_10m[i], cloud: h.cloud_cover[i],
        uv: h.uv_index[i] };
    });
  }
  if (a && a.hourly) {
    var aoff = a.utc_offset_seconds || 0;
    ctx.air = a.hourly.time.map(function (t, i) { return { start: unix(t, aoff), aqi: a.hourly.us_aqi[i] }; });
  }
  if (w && w.current) ctx.current = w.current.temperature_2m;
  if (w && typeof w.latitude === 'number') ctx.light = sun.light(w.latitude, w.longitude, now, now + KEPT_FOR);
  var metar = airport.metar && airport.metar[0], forecast = airport.taf && airport.taf[0];
  ctx.taf = taf.timeline(metar, forecast);
  ctx.crosswinds = runways.timeline(runways.ends(airport.details && airport.details[0]), metar, forecast);
  return ctx;
}

// The icons' high and low are of the hours they can show: the ring's, less the last hour of the full ring
// (src/c/pins.c BEHIND).
var PIN_HOURS = { full: 11, ahead: 6 };

// The trips in a day's events, with their forecasts.
function planned(events, s, now) { return s.trips ? trips.list(events, s.airport, now) : []; }
function plans(ctx, s) { return trips.forecasts(planned(ctx.events, s, ctx.now), ctx.reports || {}, ctx.now); }

// The whole message for a day: events, trips, sun, temperature, every track and the icons.
function build(ctx, s) {
  ctx.theme = s.theme;
  ctx.rainMin = RAIN_MM[s.rain];
  ctx.limit = parseInt(s.limit, 10); // "15_kt"
  var msg = {
    EVENTS: schedule.encode((ctx.events || []).filter(function (e) { return e[0] > ctx.now; })),
    TRIPS: schedule.encode(trips.lines(plans(ctx, s))),
    SUN: schedule.encode(ctx.sun),
    TEMP: ctx.current === undefined ? '' :
      schedule.encode([[0, pins.degrees(ctx.current, s.fahrenheit) + '°'], [ctx.fetched + TEMP_FOR, '']]),
    AIRPORT: config.row(s, 'airport') ? schedule.encode(taf.lines(ctx.airport || s.airport, ctx.taf, ctx.now)) : '',
    PINS: schedule.encode(pins.pins(ctx, { sun: s.pin_sun, night: s.pin_night, rain: s.pin_rain, events: s.pin_events, temp: s.pin_temp,
      flight: s.pin_flight, crosswind: s.pin_crosswind, fahrenheit: s.fahrenheit, hours: PIN_HOURS[s.ring] }))
  };
  config.trackKinds(s).forEach(function (k, i) { msg['TRACK' + i] = k ? schedule.encode(tracks.track(k, ctx)) : ''; });
  return msg;
}

// `only` sends just the keys msg has (the watch keeps each key on its own); otherwise every key, so a
// cleared schedule clears what the watch stored. `sent` runs once the watch has it.
function send(msg, only, sent) {
  var out = {}, keys = ['EVENTS', 'TRIPS', 'SUN', 'TEMP', 'PINS', 'AIRPORT'];
  for (var i = 0; i < TRACKS; i++) keys.push('TRACK' + i);
  keys.forEach(function (k) {
    if (!only || msg[k] !== undefined) out[k] = msg[k] === undefined || msg[k] === null ? '' : msg[k];
  });
  if (msg.WORSE) out.WORSE = 1;
  var s = config.load(), want = config.picks(s);
  if (want) out.PICKS = picks.encode(want);
  out.OPTIONS = config.options(s);
  Pebble.sendAppMessage(out, function () { console.log('Round Timeline: sent'); if (sent) sent(); },
    function (e) { console.log('Round Timeline: send failed ' + JSON.stringify(e)); });
}

// Sends the last day gathered, with the calendar as it is now, and WORSE (a buzz) if a trip's forecast has
// got worse since the watch last heard. A trip whose airports weren't asked about yet starts a refresh.
function deliver(s) {
  last.now = Date.now() / 1000;
  last.events = sources.list();
  var before = stored(TRIPS), after = trips.categories(plans(last, s), before), msg = build(last, s);
  if (s.trip_alert && trips.worsened(before, after)) msg.WORSE = 1;
  send(msg, false, function () { localStorage.setItem(TRIPS, JSON.stringify(after)); });
  var asked = Object.keys(last.reports);
  if (trips.ids(planned(last.events, s, last.now)).some(function (id) { return asked.indexOf(id) < 0; })) refresh();
}

// The phone's position; if it won't give one, the last it gave.
function position(done) {
  var fallback = function () {
    again.miss();
    var p = null;
    try { p = JSON.parse(localStorage.getItem(POSITION)); } catch (e) { p = null; }
    done(p ? p.lat : null, p ? p.lon : null);
  };
  navigator.geolocation.getCurrentPosition(function (p) {
    localStorage.setItem(POSITION, JSON.stringify({ lat: p.coords.latitude, lon: p.coords.longitude }));
    done(p.coords.latitude, p.coords.longitude);
  }, fallback, { timeout: 15000, maximumAge: 30 * 60 * 1000 });
}

// The sample day: when the settings ask for it, and in the SDK emulator (its model is "qemu_platform_…") until
// some are saved.
function sample() {
  var w = Pebble.getActiveWatchInfo && Pebble.getActiveWatchInfo();
  return config.load().sample || (!config.saved() && !!(w && /^qemu/.test(w.model || '')));
}

// What the airport's reports showed, for the settings page: its name, whether it has a TAF, and if its
// crosswind can't be told (`details` asked for, and no runway headings in them).
function found(metar, tafs, details) {
  if (!metar.length) return { text: 'No reports from here', warn: true };
  var name = metar[0].name || metar[0].icaoId;
  if (!tafs) return { text: name }; // the TAF didn't come this time: nothing to say about it
  if (!tafs.length) return { text: name + ' · METAR only, no TAF', warn: true };
  if (details && !runways.ends(details[0]).length) return { text: name + ' · METAR and TAF, no runway headings', warn: true };
  return { text: name + ' · METAR and TAF' };
}

// Keeps a note for the settings page on setting `id` at `value`.
function note(id, value, n) {
  var all = stored(NOTES);
  n.value = value;
  all[id] = n;
  localStorage.setItem(NOTES, JSON.stringify(all));
}

// Every answer it needs at once, then the day from them all; one it doesn't need stays null.
// With `nudge` (REFRESH=2), cached weather/reports stand while the BLE wake lets plugins refresh.
function refresh(nudge) {
  again.begin();
  var s = config.load(), kinds = config.trackKinds(s);
  if (sample()) { send(build(demo.context(Date.now() / 1000), s)); return; }
  var got = {}, fetched = {}, waiting = 1, away = trips.ids(planned(sources.list(), s, Date.now() / 1000));
  var settle = function () {
    if (--waiting) return;
    if (got.metar) note('airport', s.airport, found(got.metar, got.taf, across && got.details));
    last = context(Date.now() / 1000, got.weather, got.air, { metar: got.metar, taf: got.taf,
      details: got.details });
    last.fetched = fetched.weather;
    last.reports = timelines(away, got.tripMetars, got.tripTafs);
    deliver(s);
    again.end(refresh);
  };
  var ask = function (name, url, fresh) {
    waiting++;
    answer(name, url, function (b, at) { got[name] = b; fetched[name] = at; settle(); }, fresh);
  };
  var across = kinds.indexOf('crosswind') >= 0 || s.pin_crosswind;
  if (s.airport && across) ask('details', reportURL('airport', s.airport), RUNWAYS_FOR);
  if (s.airport && (across || kinds.indexOf('taf') >= 0 || s.pin_flight || config.row(s, 'airport'))) {
    ask('metar', reportURL('metar', s.airport), nudge ? REPORTS_FOR : 0);
    ask('taf', reportURL('taf', s.airport), nudge ? FORECAST_FOR : 0);
  }
  if (away.length) {
    ask('tripMetars', reportURL('metar', away.join(',')), nudge ? REPORTS_FOR : 0);
    ask('tripTafs', reportURL('taf', away.join(',')), nudge ? FORECAST_FOR : 0);
  }
  waiting++;
  position(function (lat, lon) {
    if (lat !== null) {
      ask('weather', weatherURL(lat, lon), nudge ? WEATHER_FOR : 0);
      if (kinds.indexOf('air') >= 0) ask('air', airURL(lat, lon), nudge ? WEATHER_FOR : 0);
    }
    settle();
  });
  settle();
}

// The calendar pushes its changes. With a day already gathered, everything goes again with the new events;
// before that, only what the calendar alone decides (the events and the calendar tracks).
function sourceChanged() {
  if (sample()) return;
  var s = config.load(), now = Date.now() / 1000;
  if (last) { deliver(s); return; }
  var msg = { EVENTS: sources.eventsText(now) };
  config.trackKinds(s).forEach(function (k, i) {
    if (k === 'calendar') msg['TRACK' + i] = schedule.encode(schedule.busy(sources.list() || []));
  });
  send(msg, true);
}

// The wearer's complications, if a row shows them; their changes go to the watch by themselves.
var repick;
function followPicks() {
  picks.follow(config.picks(config.load()), function () {
    clearTimeout(repick);
    repick = setTimeout(function () {
      var no = picks.denied(), s = config.load();
      ['top', 'bottom'].forEach(function (r) {
        var id = s[r] === 'auto' ? r + '_else' : r;
        note(id, s[id], { text: s[id] === 'picks' && no.length ? 'This face may not read ' + no.join(', ') : '', warn: true });
      });
      send({}, true);
    }, TOGETHER_MS);
  });
}

Pebble.addEventListener('ready', function () {
  if (!sources.subscribe(sourceChanged)) console.log('Round Timeline: no plugin sources (Pebble app before 2.0)');
  followPicks();
  refresh();
});
Pebble.addEventListener('appmessage', function (e) { if (e.payload && e.payload.REFRESH) refresh(e.payload.REFRESH === 2); });
Pebble.addEventListener('showConfiguration', function () { Pebble.openURL(config.pageURL(stored(NOTES))); });
Pebble.addEventListener('webviewclosed', function (e) { if (config.save(e && e.response)) { followPicks(); refresh(); } });
