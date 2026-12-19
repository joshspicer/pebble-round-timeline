// Data from the Pebble app's built-in plugin sources (Pebble mobile app 2.0 and later, manifest version 2):
// Pebble.subscribeToSource({ category, item, properties, limit, onData, onError }), where onData gets
// { instances: [{ instanceId, properties: { <name>: { <shape>: … } } }] }
// (developer.repebble.com/guides/communication/using-pebblekit-js "Plugins", /guides/plugins/preview).
//   calendar/event   the ring's events (needs the Calendar permission; the next 10 by default)
// Property shapes as the SDK emulator's model of the Pebble app serves them (pypkjs/plugins/builtin.py):
//   calendar/event   name {shortText}, starts_at and ends_at {timestamp: {value: epoch s}}, all_day {boolean: {value}}
// Older Pebble apps don't have subscribeToSource: then nothing here runs and the calendar lane stays empty.
var schedule = require('./schedule');

var EVENT_TITLE = 36;   // characters kept per title: the watch cuts it to fit ("…"); values must fit 255 bytes

var state = { events: null };

function text(p) { return p && (p.shortText || p.longText) ? (p.shortText || p.longText).text : null; }
function time(p) { return p && p.timestamp ? p.timestamp.value : null; }
function flag(p) { return !!(p && p.boolean && p.boolean.value); }

// calendar/event instances → [start, title, end]: timed events not yet over, soonest first.
function events(instances, now) {
  var out = [];
  (instances || []).forEach(function (inst) {
    var p = inst.properties || {}, start = time(p.starts_at), end = time(p.ends_at) || start;
    if (flag(p.all_day) || !start || end <= now) return; // all-day: no time on the ring
    out.push([start, String(text(p.name) || 'Event').replace(/[\t\n]/g, ' ').substring(0, EVENT_TITLE), end]);
  });
  out.sort(function (a, b) { return a[0] - b[0]; });
  return out;
}

function subscribe(onChange) {
  if (typeof Pebble === 'undefined' || typeof Pebble.subscribeToSource !== 'function') return false;
  Pebble.subscribeToSource({
    category: 'calendar', item: 'event', properties: ['name', 'starts_at', 'ends_at', 'all_day'],
    onData: function (env) { state.events = events(env && env.instances, Date.now() / 1000); onChange('events'); },
    onError: function (e) { console.log('Round Timeline: calendar: ' + (e && (e.code + ' ' + e.message))); }
  });
  return true;
}

// For the watch: the titles of events still to start (EVENTS) and every event's block (BUSY); null while
// the source hasn't answered.
function eventsText(now) {
  return state.events ? schedule.encode(state.events.filter(function (e) { return e[0] > now; })) : null;
}
function busyText() { return state.events ? schedule.encode(schedule.busy(state.events)) : null; }

module.exports = { subscribe: subscribe, eventsText: eventsText, busyText: busyText, events: events };
