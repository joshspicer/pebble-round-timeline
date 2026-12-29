// Settings (localStorage on the phone). The settings page (settings_page.js) returns them through
// pebblejs://close#<json>, the PebbleKit JS configuration flow (developer.repebble.com guides: app
// configuration).
//
// SECTIONS is every setting, once: the page draws from it, and the watch's settings go from it into OPTIONS,
// one character each in the order listed (src/c/options.h has the same fields and choices in the same
// order; tests/schedule.test.js checks they match). A choice's first option is its default unless `def`
// says otherwise. `phone: true` settings stay on the phone, and one with `last: true` comes after the others in OPTIONS. `needs: [id, n]` shows a setting only while
// choice `id` is at its nth option or later (a track past the count is hidden), and
// `unless: [id, option]` hides it while choice `id` is at that option. A text setting is cleaned
// by its `clean` (empty if it isn't valid). Settings in one `group` (the tracks, the rows) are warned on the page
// when they repeat each other: the same option (unless it's `blank`), or one whose `covers` has the other's. An option that
// `requires` [setting, words] is warned while that setting is empty, and what one `means` shows while it's picked.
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

// What a track can show (tracks.js KINDS, which has the bands), and what its colours mean.
var AIRPORT = ['airport', 'Set the airport below'];
var KINDS = [
  ['sky', 'Sky and rain', undefined, { covers: ['daylight', 'rain'],
    means: 'Daylight in the colour below, twilight purple, rain blue, snow white' }],
  ['daylight', 'Daylight', undefined, { means: 'In the colour below, twilight purple' }],
  ['rain', 'Rain and snow', undefined, { means: 'Blue, brighter as it gets heavier. Snow is white.' }],
  ['calendar', 'Calendar', undefined, { means: 'Now and next are bright, later events dim' }],
  ['temperature', 'Temperature', undefined, { means: 'Blue below 50\u00b0F (10\u00b0C), yellow from 77\u00b0F (25\u00b0C), then orange and red' }],
  ['wind', 'Wind', undefined, { means: 'White from 11 kt, yellow 21, orange 34, red 48' }],
  ['clouds', 'Cloud cover', undefined, { means: 'Grey from scattered, white when overcast' }],
  ['uv', 'UV index', undefined, { means: 'Yellow from 3, orange 6, red 8, violet 11' }],
  ['air', 'Air quality', undefined, { means: 'US AQI: yellow from 51, orange 101, red 151, violet 201' }],
  ['taf', 'METAR + TAF', undefined, { requires: AIRPORT, means: 'MVFR blue, IFR red, LIFR magenta. A thin stripe is only possible.' }],
  ['crosswind', 'Crosswind', undefined, { requires: AIRPORT, means: 'Yellow from two thirds of your limit, red from it' }]];
// What the top and bottom rows can show (src/c/rows.c), as they look there.
var ROWS = [['day', 'SAT 19', undefined, { covers: ['date', 'month'] }], ['date', '19 DEC', undefined, { covers: ['month'] }],
  ['month', 'DEC 19'], ['day_utc', 'SAT 19 · 18:10Z', undefined, { covers: ['day', 'date', 'month', 'utc'] }],
  ['utc', '18:10Z'], ['weather', '43\u00b0 · SET 16:19', undefined, { covers: ['temp', 'sun'] }], ['temp', '43\u00b0'],
  ['sun', 'SUNSET 16:19'], ['airport', 'KPAE MVFR', undefined, { requires: AIRPORT }],
  ['battery', 'BATTERY 80%'], ['none', 'Nothing', undefined, { blank: true }],
  ['picks', 'My picks', undefined, { blank: true, means: 'Chosen in the Pebble app: Settings, Plugins, Complications' }],
  ['auto', 'Automatic', undefined, { blank: true, means: 'Flashcards if any are due, or else:' }]];
var AUTO = ROWS.length - 1;
var EVERY = { '15_min': 900, '30_min': 1800, '1_h': 3600, '2_h': 7200 }; // the updates setting, in seconds
// What a row that chooses for itself shows otherwise.
function otherwise(row) {
  return choice(row + '_else', 'Otherwise', ROWS.slice(0, AUTO), { phone: true, def: 'day_utc', needs: [row, AUTO], sub: 'Less what the other row has' });
}
var LIMITS = [5, 8, 10, 12, 15, 20, 25, 30]; // knots
var TRACK_DEFAULTS = ['sky', 'calendar', 'temperature', 'wind'];

function trackSetting(i) {
  return choice('track' + (i + 1), i ? 'Track ' + (i + 1) : 'Track 1, outside', KINDS,
    { phone: true, def: TRACK_DEFAULTS[i], needs: ['tracks', i], group: 'track', short: 'Track ' + (i + 1) });
}

var SECTIONS = [
  { title: 'Time', settings: [
    choice('time', '', [['analog', 'Hands'], ['digital', 'Digital', 'Big digits, quicker to read']]),
    choice('hands', 'Colour', [['white', 'White'], ['amber', 'Amber'], ['ice', 'Ice blue']],
      { sub: 'White is easiest to see with the light off' }),
    toggle('bold', 'Bolder hands', '', false, { unless: ['time', 'digital'] }),
    choice('seconds', 'Second hand', [['always', 'Always'], ['more', 'In More Info'], ['off', 'Off']],
      { unless: ['time', 'digital'], sub: 'Off saves battery' })] },
  { title: 'Ring', settings: [
    choice('ring', '', [
      ['full', 'The next 12 hours', 'All the way round, from now'],
      ['ahead', 'Look-ahead', 'Only the next 6 hours, tapering as they get further away']]),
    choice('tracks', 'Tracks', [['one', '1'], ['two', '2'], ['three', '3'], ['four', '4']],
      { def: 'two', sub: 'More make the dial a little smaller. A gap is nothing to note: VFR, calm, mild, dry.' }),
    trackSetting(0), trackSetting(1), trackSetting(2), trackSetting(3),
    toggle('guides', 'Track guides', 'A hairline where a track has nothing to show. Off, the others take its room.', true),
    choice('marks', 'Hour marks', [['all', 'Every hour'], ['quarters', '12, 3, 6 and 9'], ['none', 'None']]),
    choice('theme', 'Daylight colour', [['amber', 'Amber'], ['green', 'Green'], ['rose', 'Rose']])] },
  { title: 'Icons on the ring', settings: [
    toggle('pin_sun', 'Sunrise and sunset', '', true, { phone: true }),
    toggle('pin_night', 'Night landings count', 'A moon an hour after sunset (14 CFR 61.57)', false, { phone: true }),
    toggle('pin_rain', 'Rain or snow starting', '', true, { phone: true }),
    toggle('pin_events', 'Events starting', '', false, { phone: true }),
    toggle('pin_temp', 'High and low', 'Of the hours on the ring', true, { phone: true }),
    toggle('pin_flight', 'Flight category changes', 'At the airport set below', true, { phone: true }),
    toggle('pin_crosswind', 'Crosswind over your limit', 'And how strong it gets', true, { phone: true })] },
  { title: 'Text', settings: [
    choice('top', 'Top row', ROWS, { group: 'row', short: 'the top row', sub: '18:10Z is the time in UTC' }),
    otherwise('top'),
    choice('bottom', 'Bottom row', ROWS, { group: 'row', def: 'none', sub: 'The next event takes its place' }),
    otherwise('bottom'),
    choice('event', 'Next event', [['both', '14:12 in 5h 20m'], ['time', '14:12'], ['countdown', 'in 5h 20m'],
      ['off', 'Hidden']]),
    choice('near', 'An event is near', [1, 3, 6, 12].map(function (h) { return [h + '_h', h + (h > 1 ? ' hours' : ' hour') + ' before']; }),
      { def: '12_h', last: true, unless: ['event', 'off'], sub: 'Farther off, it isn\u2019t shown' }),
    toggle('trips', 'Airports in the title', 'KPAE-KBOI in the colours of their forecasts. Only the codes leave the phone.',
      true, { phone: true }),
    toggle('bright', 'Bright at rest', 'Easier to read with the light off, but the time stands out less')] },
  { title: 'Status icons', settings: [
    choice('icons', 'Above the top row', [
      ['problems', 'Problems only', undefined, { means: 'Watch battery low, phone disconnected' }],
      ['all', 'All', undefined, { means: 'Watch battery low, phone disconnected, Quiet Time, alarm, charging' }],
      ['off', 'Off']])] },
  { title: 'More Info', settings: [
    choice('gesture', '', [
      ['two_flicks', 'Two wrist flicks', 'The first lights the screen; flick again right after'],
      ['three_flicks', 'Three wrist flicks', 'Once more after the second'],
      ['off', 'Off']]),
    choice('more_for', 'Lasts', [['1_min', 'A minute'], ['30_s', '30 seconds'], ['2_min', '2 minutes'],
      ['5_min', '5 minutes']])] },
  { title: 'Buzz (never in Quiet Time)', settings: [
    choice('alert', 'Before an event', [['off', 'Off'], ['at_start', 'As it starts'], ['5_min', '5 min before'],
      ['15_min', '15 min before']]),
    toggle('trip_alert', 'When a trip\u2019s forecast gets worse', 'And More Info shows it', false, { phone: true }),
    toggle('chime', 'On the hour', ''),
    toggle('disconnect', 'When the phone disconnects', '')] },
  { title: 'Weather', settings: [
    text('airport', 'Airport', 'ICAO code, such as KPAE', taf.airport, { phone: true, placeholder: 'ICAO' }),
    choice('limit', 'Your crosswind limit', LIMITS.map(function (k) { return [k + '_kt', k + ' kt']; }), { phone: true,
      def: '15_kt', sub: 'The crosswind track turns red from it, gusts included' }),
    choice('fahrenheit', 'Temperature', [[true, 'Fahrenheit'], [false, 'Celsius']], { phone: true }),
    choice('rain', 'Rain on the ring', [['any', 'Any'], ['steady', 'Steady']],
      { phone: true, sub: 'Steady leaves out drizzle' }),
    choice('update', 'Updates', [['30_min', 'Every 30 min'], ['15_min', 'Every 15 min'], ['1_h', 'Hourly'],
      ['2_h', 'Every 2 hours']])] },
  { title: 'Other', settings: [
    toggle('sample', 'Sample data', 'A made-up day, for screenshots', false, { phone: true })] }
];

var ALL = [].concat.apply([], SECTIONS.map(function (s) { return s.settings; }));
var WATCH = ALL.filter(function (s) { return !s.phone && !s.last; }).concat(ALL.filter(function (s) { return s.last; }));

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

// Whether settings were ever saved.
function saved() { return localStorage.getItem(KEY) !== null; }

function save(response) {
  if (!response) return false;
  var v;
  try { v = JSON.parse(decodeURIComponent(response)); } catch (e) { return false; }
  localStorage.setItem(KEY, JSON.stringify(checked(v)));
  return true;
}

// The watch's OPTIONS: a character for each watch setting, '0' plus its value (a switch's 0/1, a choice's index).
function options(v) {
  return WATCH.map(function (s) {
    var n = s.kind === 'switch' ? (v[s.id] ? 1 : 0) : s.options.map(function (o) { return o.id; }).indexOf(v[s.id]);
    return String.fromCharCode(48 + Math.max(0, n));
  }).join('');
}

// What each row may show, the top one first: what one that chooses for itself does otherwise.
function rows(v) { return ['top', 'bottom'].map(function (r) { return v[r] === 'auto' ? v[r + '_else'] : v[r]; }); }
// Whether the top or the bottom row may show `id`.
function row(v, id) { return rows(v).indexOf(id) >= 0; }

// What the rows want of the wearer's complications (picks.js follow); null for nothing.
function picks(v) {
  var auto = v.top === 'auto' || v.bottom === 'auto', each = rows(v);
  if (!auto && !row(v, 'picks')) return null;
  return { picks: each.map(function (id) { return id === 'picks'; }), auto: auto,
    dated: ['top', 'bottom'].some(function (r) { return v[r] === 'auto' && v[r + '_else'] === 'day_utc'; }),
    own: each.map(function (id) { return String.fromCharCode(48 + ROWS.map(function (o) { return o[0]; }).indexOf(id)); }).join(''), every: EVERY[v.update] };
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

module.exports = { KINDS: KINDS, trackKinds: trackKinds, row: row, rows: rows, picks: picks, load: load, save: save, saved: saved, options: options, pageURL: pageURL, SECTIONS: SECTIONS, WATCH: WATCH,
  defaults: function () { return checked(null); } };
