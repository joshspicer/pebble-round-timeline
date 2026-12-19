// Settings (localStorage on the phone). The settings page (settings_page.js) returns them through
// pebblejs://close#<json>, the PebbleKit JS configuration flow (developer.repebble.com guides: app
// configuration).
//
// SECTIONS is every setting, once: the page draws from it, and the watch's settings are packed from it into
// OPTIONS, one field each in the order listed (src/c/options.h has the same fields and choices in the same
// order; tests/schedule.test.js checks they match). A choice's first option is its default unless `def`
// says otherwise. `phone: true` settings stay on the phone.
var page = require('./settings_page');

var KEY = 'round-timeline-settings';

function choice(id, name, options, extra) {
  var s = { id: id, kind: 'choice', name: name, options: options.map(function (o) {
    return { id: o[0], name: o[1], sub: o[2] };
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

var SECTIONS = [
  { title: 'Ring', settings: [
    choice('ring', 'Style', [
      ['lanes', 'The next 12 hours', 'Sky and calendar all the way round, from the hour hand'],
      ['ahead', 'Look-ahead', 'Only the next 6 hours, fading as they get further away']]),
    choice('theme', 'Daylight colour', [['amber', 'Amber'], ['green', 'Green'], ['rose', 'Rose']]),
    toggle('sky', 'Sky lane', 'Daylight, night, rain and snow at the edge', true),
    toggle('calendar', 'Calendar lane', 'Your events as blocks inside the sky', true)] },
  { title: 'Readability', settings: [
    toggle('bright', 'Bright at rest', 'Full colour and white text all the time: easier to read with the ' +
      'backlight off, but the hands no longer stand out as much'),
    choice('hands', 'Hand colour', [['white', 'White'], ['amber', 'Amber'], ['ice', 'Ice blue']]),
    toggle('bold', 'Bolder hands', 'Wider hour and minute hands')] },
  { title: 'Dial', settings: [
    choice('marks', 'Hour marks', [['all', 'Every hour'], ['quarters', '12, 3, 6 and 9'], ['none', 'None']]),
    choice('seconds', 'Second hand', [['always', 'Always'], ['more', 'In More Info'], ['off', 'Off']],
      { sub: 'Without it the face redraws once a minute, which saves battery' })] },
  { title: 'Text', settings: [
    choice('top', 'Above the hub', [['day', 'SAT 19'], ['date', '19 DEC'], ['month', 'DEC 19'],
      ['weather', 'Weather'], ['none', 'Nothing']],
      { sub: 'Weather is the temperature and the next sunrise or sunset; More Info shows the other' }),
    choice('event', 'Next event', [['both', '14:12 in 5h 20m'], ['time', '14:12'], ['countdown', 'in 5h 20m'],
      ['off', 'Hidden']], { sub: 'Within 12 hours, with its title under it' })] },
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
  return s.kind === 'switch' ? typeof v === 'boolean' : s.options.some(function (o) { return o.id === v; });
}

// Anything missing or unknown goes back to its default.
function checked(v) {
  var out = {};
  ALL.forEach(function (s) { out[s.id] = v && valid(s, v[s.id]) ? v[s.id] : s.def; });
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

function pageURL() { return page.url(load(), SECTIONS); }

module.exports = { load: load, save: save, options: options, pageURL: pageURL, SECTIONS: SECTIONS, WATCH: WATCH,
  width: width, defaults: function () { return checked(null); } };
