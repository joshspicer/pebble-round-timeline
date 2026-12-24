// Sample data for screenshots and the emulator: a December day with rain falling now, a coffee under way,
// a flight in five hours and ground school after it, a windy afternoon and a clearing sky, and a TAF of low
// cloud lifting by evening under a METAR lower than it forecast, with fog where the flight's going. It goes
// through the same tracks, trips and icons as the real thing (index.js build).
var taf = require('./taf');
var runways = require('./runways');

// The local time `hours` from today's midnight, in the phone's zone.
function at(now, hours) {
  var d = new Date(now * 1000);
  d.setHours(0, 0, 0, 0);
  return Math.floor(d.getTime() / 1000 + hours * 3600);
}

// The same shape as index.js's context, from made-up weather.
function context(now) {
  now = Math.floor(now);
  var sun = [], slots = [], hourly = [], air = [];
  [0, 24].forEach(function (day) { sun.push([at(now, day + 7.88), 'Sunrise'], [at(now, day + 16.32), 'Sunset']); });
  for (var i = 0; i < 96; i++) {
    var t = Math.floor(now / 900) * 900 + i * 900;
    slots.push({ start: t, mm: t < now + 6000 ? 0.4 + (i === 2 ? 1.2 : 0) : 0, snowCm: 0 });
  }
  var start = Math.floor(now / 3600) * 3600;
  for (var h = 0; h < 26; h++) {
    var t2 = start + h * 3600, local = new Date(t2 * 1000).getHours();
    hourly.push({ start: t2, temp: 4 + 6 * Math.cos((local - 15) / 24 * 2 * Math.PI),
      wind: local >= 12 && local <= 18 ? 30 + 6 * (local - 12) : 12, cloud: h < 4 ? 90 : h < 8 ? 50 : 20,
      uv: local >= 11 && local <= 13 ? 3 : 1 });
    air.push({ start: t2, aqi: 30 + (local >= 16 && local <= 19 ? 40 : 0) });
  }
  // MVFR under a 2,500 ft ceiling, IFR at 800 ft from 1h 30m, becoming MVFR between 3h 30m and 4h (IFR at
  // times till 5h), VFR from 5h.
  // The wind veers across the runway, to 18 kt in the gusts, and drops as it clears.
  var from = Math.floor(now / 3600) * 3600 - 3600, ovc = function (ft) { return [{ cover: 'OVC', base: ft }]; };
  var report = { validTimeTo: from + 24 * 3600, fcsts: [
    { timeFrom: from, timeTo: now + 5400, visib: '6+', clouds: ovc(2500), wdir: 210, wspd: 12 },
    { timeFrom: now + 5400, timeTo: now + 12600, fcstChange: 'FM', visib: 4, clouds: ovc(800), wdir: 250, wspd: 13, wgst: 19 },
    { timeFrom: now + 12600, timeTo: now + 18000, timeBec: now + 14400, fcstChange: 'BECMG', clouds: ovc(2000) },
    { timeFrom: now + 14400, timeTo: now + 18000, fcstChange: 'TEMPO', visib: 2, clouds: ovc(600) },
    { timeFrom: now + 18000, timeTo: from + 24 * 3600, fcstChange: 'FM', visib: '6+', clouds: [{ cover: 'SCT', base: 4000 }],
      wdir: 220, wspd: 8 }] };
  var metar = { obsTime: now - 1200, visib: '6+', clouds: [{ cover: 'BKN', base: 500 }], wdir: 200, wspd: 9 };
  var here = taf.timeline(metar, report);
  var paine = runways.ends({ magdec: '16E', runways: [{ id: '16R/34L', dimension: '9010x150', alignment: 179 }] });
  var there = taf.timeline(null, { validTimeTo: from + 24 * 3600, fcsts: [
    { timeFrom: from, timeTo: from + 24 * 3600, visib: 2, clouds: ovc(700) }] });
  return {
    now: now, fetched: now, airport: 'KPAE', taf: here, crosswinds: runways.timeline(paine, metar, report), sunsets: [at(now, 16.32)],
    light: [0, 24].map(function (day) { return { start: at(now, day + 7.3), end: at(now, day + 16.9) }; }), reports: { KPAE: here, KBOI: there }, sun: sun.filter(function (e) { return e[0] > now; }),
    slots: slots, hourly: hourly, air: air, current: 6,
    events: [[now - 1200, 'Coffee with Sam', now + 1500], [now + 5 * 3600 + 1200, 'Fly KPAE-KBOI', now + 6 * 3600 + 3000],
      [now + 9 * 3600 + 1800, 'Ground school', now + 11 * 3600 + 1800]]
  };
}

module.exports = { context: context };
