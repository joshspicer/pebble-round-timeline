// Settings (localStorage on the phone). The settings page (settings_page.js) returns them through
// pebblejs://close#<json>, the PebbleKit JS configuration flow (developer.repebble.com guides: app
// configuration).
//
// SECTIONS is every setting, once: the page draws from it, and the watch's settings are packed from it into
// OPTIONS, one field each in the order listed (src/c/options.h has the same fields and choices in the same
// order; tests/schedule.test.js checks they match). A choice's first option is its default unless `def`
// says otherwise. `phone: true` settings stay on the phone. `needs: [id, n]` shows a setting only while
// choice `id` is at its nth option or later (a track past the count is hidden), and
// `unless: [id, option]` hides it while choice `id` is at that option. A text setting is cleaned
// by its `clean` (empty if it isn't valid). Settings in one `group` (the tracks) are warned on the page when
// they repeat each other: the same option, or one whose `covers` has the other's. An option that
// `requires` [setting, words] is warned while that setting is empty.
var page = require('./settings_page');
var taf = require('./taf');

var KEY = 'round-timeline-settings';

function choice(id, name, options, extra) {
  var s = { id: id, kind: 'choice', name: name, options: options.map(function (o) {
    var out = { id: o[0], name: o[1], sub: o[2] };
    for (var k in o[3]) out[k] = o[3][k];
    return out;
  }) };
  for (var k in extra) s[k] = extra[k];
  s.def = s.def || s.options[0].id;
  return s;
}

function toggle(id, name, sub, def, extra) {
  var s = { id: id, kind: 'switch', name: name, sub: sub, def: !!def };
  for (var k in extra) s[k] = extra[k];
  return s;
}

function text(id, name, sub, clean, extra) {
  var s = { id: id, kind: 'text', name: name, sub: sub, def: '', clean: clean };
  for (var k in extra) s[k] = extra[k];
  return s;
}

// What a track can show (tracks.js KINDS).
var KINDS = [['sky', 'Sky and rain', undefined, { covers: ['daylight', 'rain'] }], ['daylight', 'Daylight'],
  ['rain', 'Rain and snow'], ['calendar', 'Calendar'], ['temperature', 'Temperature'], ['wind', 'Wind'],
  ['clouds', 'Cloud cover'], ['uv', 'UV index'], ['air', 'Air quality'],
  ['taf', 'METAR + TAF', undefined, { requires: ['airport', 'Set the airport below'] }],
  ['crosswind', 'Crosswind', undefined, { requires: ['airport', 'Set the airport below'] }]];
var LIMITS = [5, 8, 10, 12, 15, 20, 25, 30]; // knots
var TRACK_DEFAULTS = ['sky', 'calendar', 'temperature', 'wind'];

function trackSetting(i) {
  return choice('track' + (i + 1), i ? 'Track ' + (i + 1) : 'Track 1, outside', KINDS,
    { phone: true, def: TRACK_DEFAULTS[i], needs: ['tracks', i], group: 'track', short: 'Track ' + (i + 1) });
}

var SECTIONS = [
  { title: 'Ring', settings: [
    choice('ring', 'Style', [
      ['full', 'The next 12 hours', 'All the way round, from the hour hand'],
      ['ahead', 'Look-ahead', 'Only the next 6 hours, tapering as they get further away']]),
    choice('tracks', 'Tracks', [['one', '1'], ['two', '2'], ['three', '3'], ['four', '4']],
      { def: 'two', sub: 'More tracks make the dial inside a little smaller' }),
    trackSetting(0), trackSetting(1), trackSetting(2), trackSetting(3),
    text('airport', 'Airport', 'For the METAR + TAF and crosswind tracks and icons: its ICAO code, such as KPAE', taf.airport,
      { phone: true, placeholder: 'ICAO' }),
    choice('limit', 'Your crosswind limit', LIMITS.map(function (k) { return [k + '_kt', k + ' kt']; }), { phone: true,
      def: '15_kt', sub: 'Red from it, yellow from two thirds of it, gusts and all, on the runway the wind favours' }),
    choice('theme', 'Daylight colour', [['amber', 'Amber'], ['green', 'Green'], ['rose', 'Rose']])] },
  { title: 'Icons on the ring', settings: [
    toggle('pin_sun', 'Sunrise and sunset', '', true, { phone: true }),
    toggle('pin_night', 'Night landings count', 'A moon an hour after sunset, when they start to (14 CFR 61.57)', false,
      { phone: true }),
    toggle('pin_rain', 'Rain or snow starting', '', true, { phone: true }),
    toggle('pin_events', 'Events starting', '', false, { phone: true }),
    toggle('pin_temp', 'High and low', 'Of the hours on the ring', true, { phone: true }),
    toggle('pin_flight', 'Flight category changes', 'At the airport set above', true, { phone: true }),
    toggle('pin_crosswind', 'Crosswind over your limit', 'How strong it gets, while it is', true, { phone: true })] },
  { title: 'Readability', settings: [
    toggle('bright', 'Bright at rest', 'Full colour and white text all the time: easier to read with the ' +
      'backlight off, but the hands no longer stand out as much'),
    choice('hands', 'Hand colour', [['white', 'White'], ['amber', 'Amber'], ['ice', 'Ice blue']],
      { sub: 'And the digits\u2019, with a digital time' }),
    toggle('bold', 'Bolder hands', 'Wider hour and minute hands', false, { unless: ['time', 'digital'] }),
    toggle('guides', 'Track guides', 'A hairline along each track, so one with nothing to show still shows ' +
      'where it is', true)] },
  { title: 'Dial', settings: [
    choice('time', 'The time', [['analog', 'Hands'], ['digital', 'Digital', 'Big digits in the middle, easier at a ' +
      'glance; the ring\u2019s pointer still marks now. Redraws once a minute.']]),
    choice('marks', 'Hour marks', [['all', 'Every hour'], ['quarters', '12, 3, 6 and 9'], ['none', 'None']]),
    choice('seconds', 'Second hand', [['always', 'Always'], ['more', 'In More Info'], ['off', 'Off']],
      { unless: ['time', 'digital'], sub: 'Without it the face redraws once a minute, which saves battery' })] },
  { title: 'Text', settings: [
    choice('top', 'Above the hub', [['day', 'SAT 19'], ['date', '19 DEC'], ['month', 'DEC 19'],
      ['weather', 'Weather'], ['none', 'Nothing']],
      { sub: 'Weather is the temperature and the next sunrise or sunset; More Info shows the other' }),
    choice('event', 'Next event', [['both', '14:12 in 5h 20m'], ['time', '14:12'], ['countdown', 'in 5h 20m'],
      ['off', 'Hidden']], { sub: 'Within 12 hours, with its title under it' }),
    toggle('trips', 'Airports in the title', 'KPAE-KBOI is coloured by each airport\u2019s forecast for then, and ' +
      'More Info spells it out. Only the codes leave the phone.', true, { phone: true })] },
  { title: 'More Info', settings: [
    choice('gesture', 'Gesture', [
      ['two_flicks', 'Two wrist flicks', 'The first lights the screen as usual; flick again right after'],
      ['three_flicks', 'Three wrist flicks', 'Once more after the second'],
      ['off', 'Off', 'The face stays as it is at rest']]),
    choice('more_for', 'Lasts', [['1_min', 'A minute'], ['30_s', '30 seconds'], ['2_min', '2 minutes'],
      ['5_min', '5 minutes']])] },
  { title: 'Buzz (never in Quiet Time)', settings: [
    choice('alert', 'Before an event', [['off', 'Off'], ['at_start', 'As it starts'], ['5_min', '5 min before'],
      ['15_min', '15 min before']], { sub: 'A double buzz' }),
    toggle('trip_alert', 'When a trip\u2019s forecast gets worse', 'A double buzz, and More Info shows it', false,
      { phone: true }),
    toggle('chime', 'On the hour', 'A short buzz'),
    toggle('disconnect', 'When the phone disconnects', 'A long buzz')] },
  { title: 'Data', settings: [
    choice('update', 'Updates', [['30_min', 'Every 30 min'], ['15_min', 'Every 15 min'], ['1_h', 'Hourly'],
      ['2_h', 'Every 2 hours']], { sub: 'Weather and calendar from the phone; the calendar also updates as it changes' }),
    toggle('fahrenheit', 'Fahrenheit', 'Off for Celsius', true, { phone: true }),
    choice('rain', 'Rain on the ring', [['any', 'Any'], ['steady', 'Steady']],
      { phone: true, sub: 'Any is 0.1 mm or more in 15 minutes; steady is 0.5 mm' }),
    toggle('sample', 'Sample data', 'A made-up day, for screenshots', false, { phone: true })] }
];

var ALL = [].concat.apply([], SECTIONS.map(function (s) { return s.settings; }));
var WATCH = ALL.filter(function (s) { return !s.phone; });

// A field's width in OPTIONS: enough bits for its choices.
function width(s) {
  if (s.kind === 'switch') return 1;
  var w = 1;
  while ((1 << w) < s.options.length) w++;
  return w;
}

function valid(s, v) {
  if (s.kind === 'switch') return typeof v === 'boolean';
  if (s.kind === 'text') return typeof v === 'string';
  return s.options.some(function (o) { return o.id === v; });
}

// Anything missing or unknown goes back to its default; text is cleaned.
function checked(v) {
  var out = {};
  ALL.forEach(function (s) {
    var x = v && valid(s, v[s.id]) ? v[s.id] : s.def;
    out[s.id] = s.kind === 'text' ? s.clean(x) : x;
  });
  return out;
}

function load() {
  var s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = null; }
  return checked(s);
}

function save(response) {
  if (!response) return false;
  var v;
  try { v = JSON.parse(decodeURIComponent(response)); } catch (e) { return false; }
  localStorage.setItem(KEY, JSON.stringify(checked(v)));
  return true;
}

// The watch's OPTIONS: each watch setting's value (a switch's 0/1, a choice's index) in its field.
function options(v) {
  var bits = 0, shift = 0;
  WATCH.forEach(function (s) {
    var n = s.kind === 'switch' ? (v[s.id] ? 1 : 0) : s.options.map(function (o) { return o.id; }).indexOf(v[s.id]);
    bits |= Math.max(0, n) << shift;
    shift += width(s);
  });
  return bits;
}

// What each of the watch's tracks shows: the track settings up to the count, null past it.
function trackKinds(v) {
  var count = ALL.filter(function (s) { return s.id === 'tracks'; })[0];
  var n = count.options.map(function (o) { return o.id; }).indexOf(v.tracks) + 1;
  return TRACK_DEFAULTS.map(function (d, i) { return i < n ? v['track' + (i + 1)] : null; });
}

// The page, with notes from the phone on the values it last used ({ id: { value, text, warn } }), each shown
// while its setting still has that value.
function pageURL(notes) {
  var v = load(), sections = SECTIONS.map(function (sec) {
    return { title: sec.title, settings: sec.settings.map(function (s) {
      var n = notes && notes[s.id];
      if (!n || n.value !== v[s.id]) return s;
      var out = {};
      Object.keys(s).forEach(function (k) { out[k] = s[k]; });
      out.note = n;
      return out;
    }) };
  });
  return page.url(v, sections);
}

module.exports = { KINDS: KINDS, trackKinds: trackKinds, load: load, save: save, options: options, pageURL: pageURL, SECTIONS: SECTIONS, WATCH: WATCH,
  width: width, defaults: function () { return checked(null); } };
