// The readings the wearer picked in the Pebble app (Settings, Plugins, Complications), up to five, of any plugin, for the spots set to
// show them. preferences/complications lists them in order, and each is then read from its own source, an instance by its place in
// it (developer.repebble.com/guides/plugins). One that can't be read or shown gives its place to the next. And what the spots that choose
// for themselves show besides: how many flashcards are due (flashcards/due), and the date and UTC the way the wearer has them (clock/format),
// if they have a plugin with those. This file is the same in Pilot Briefing GMT and Round Timeline (README.md), and knows nothing of either face.
var KEY = 'picks';           // localStorage: the last ones shown, until this time's have all answered
var ANSWER_BY = 8000;        // ms
var GOOD_FOR = 3600;         // seconds one stands once its source's word on it is over or an error came; the watch hides what it has then too
var MOST = 60;               // bytes of a text
var MOST_ALL = 255;          // and of the message (src/c/data.h SLOT_LEN)
var MOMENT = '\u0001';       // before a time, which the watch writes its own way
var FORMAT = '\u0002';       // before one of a clock's formats (src/c/clock.h), which the watch says by its own
var DENIED = 'PERMISSION_DENIED', MISSING = 'PLUGIN_UNAVAILABLE', ENDED = 'UNKNOWN';
var SOON_MS = 5000, AGAIN_MS = 60000;
// What a number is of, after it, where its property's own name doesn't say or says too much; "85%" could be of anything.
var OF = { battery_level: 'phone', uv_index: 'UV', precipitation: 'rain' };

var list = null, open = [];  // each { name, text (undefined until it answers, '' if there's nothing to show), until, denied }; the subscriptions to them
var besides = {};            // the cards and the clock: each { text, until }

function bytes(s) { return unescape(encodeURIComponent(s)).length; }
function shorter(s) { return s.slice(0, -1).replace(/[\ud800-\udbff]$/, ''); }
function clean(s) {
  s = String(s).replace(/[\u0000-\u001f]+/g, ' ').trim();
  while (bytes(s) > MOST) s = shorter(s);
  return s;
}

// A property as a line of text, whichever shapes it has: the short one if it can, as some spots are narrow. `name` is the property's, and
// `title` what the thing it's of is called: a time alone doesn't say.
function words(p, name, title) {
  if (!p) return '';
  var text = p.shortText || p.longText, n = p.numericValue, when = p.timestamp, out;
  title = title && name !== 'name' ? ' ' + title : '';
  if (when && !(text && !/\d/.test(text.text))) return MOMENT + clean(Math.floor(when.value) + title); // else it's "All day"
  if (text) out = clean(text.text) + (when ? title : '');
  else if (n) out = Math.round(n.value * 10) / 10 + (!n.unit ? '' : /^[%\u00b0]/.test(n.unit) ? n.unit : ' ' + n.unit);
  else return p.boolean ? (p.boolean.value ? 'On' : 'Off') : '';
  return clean(out + (n && name && /^-?[\d.,]+%?$/.test(out) ? ' ' + (OF[name] || name.replace(/_/g, ' ')) : ''));
}
function format(p) { return p && p.shortText ? FORMAT + clean(p.shortText.text) : ''; }

// Follows a source for as long as the face runs. Pebble looks for a plugin once, as it's asked, and ends what it has once the plugin is
// updated or removed ("subscribe again": coredevices/mobileapp, JsPlugin.kt): after either this asks anew. onError also gets how many
// times in a row it has been asked for in vain.
function keep(request) {
  var sub, timer, misses = 0, ask = {};
  for (var k in request) ask[k] = request[k];
  ask.onData = function (env) { misses = 0; request.onData(env); };
  ask.onError = function (e) {
    var code = (e && e.code) || ENDED, lost = code === MISSING || code === ENDED;
    clearTimeout(timer);
    if (lost) timer = setTimeout(subscribe, misses++ ? AGAIN_MS : SOON_MS);
    else misses = 0;
    request.onError(code, misses);
  };
  function subscribe() {
    if (sub) sub.unsubscribe();
    sub = Pebble.subscribeToSource(ask);
  }
  subscribe();
  return { unsubscribe: function () { clearTimeout(timer); if (sub) sub.unsubscribe(); } };
}

// Until when an answer good until `validUntil` (ms) is shown: GOOD_FOR past that, or with nothing said until the next.
function stands(validUntil) { return validUntil ? Math.max(validUntil, Date.now()) / 1000 + GOOD_FOR : Infinity; }
function saved(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }

function readings(changed) {
  if (list) return;
  list = [];
  list.waiting = true;
  Pebble.subscribeToSource({ category: 'preferences', item: 'complications', onError: function () { if (list.waiting) read([]); },
    onData: function (env) { read((env && env.instances) || []); } });

  function read(slots) {
    open.forEach(function (s) { if (s) s.unsubscribe(); });
    var mine = list = slots.map(function (slot) {
      var p = slot.properties || {};
      return { name: p.property ? p.property.shortText.text.replace(/_/g, ' ') : '' };
    });
    function set(one, text, validUntil) {
      if (mine !== list) return;
      var was = one.text;
      one.text = text;
      one.until = stands(validUntil);
      if (was !== text) changed();
    }
    open = slots.map(function (slot, i) {
      var p = slot.properties || {}, name = p.property && p.property.shortText.text, at = p.index ? p.index.numericValue.value : 0;
      if (!name || !p.category || !p.item) { mine[i].text = ''; return null; }
      var category = p.category.shortText.text, item = p.item.shortText.text, clock = category === 'clock' && item === 'now';
      return keep({ category: category, item: clock ? 'format' : item, properties: [name, 'name'], limit: at + 1,
        onData: function (env) {
          var one = (env && env.instances && env.instances[at]) || {}, all = one.properties || {}, called = all.name && (all.name.shortText || all.name.longText);
          mine[i].denied = false;
          set(mine[i], clock ? format(all[name]) : words(all[name], name, called && called.text), env && env.validUntilMs);
        },
        onError: function (code) { // late isn't gone
          var late = mine[i].text !== undefined && !/DENIED|UNAVAILABLE/.test(code);
          mine[i].denied = code === DENIED;
          if (!late) set(mine[i], '');
          else mine[i].until = Math.min(mine[i].until, stands(1));
        } });
    });
    setTimeout(function () { mine.forEach(function (one) { if (one.text === undefined) set(one, ''); }); }, ANSWER_BY);
    if (!slots.length) changed();
  }
}

// The first `n` there are; null while one of them may still answer.
function first(n) {
  var out = [], now = Date.now() / 1000;
  if (!list || list.waiting) return null;
  for (var i = 0; i < list.length && out.length < n; i++) {
    if (list[i].text === undefined) return null;
    if (list[i].text && list[i].until > now) out.push(list[i].text);
  }
  return out;
}

// The ones this face may not read, by name.
function denied() { return (list || []).filter(function (one) { return one.denied; }).map(function (one) { return one.name; }); }

// Follows one of what's besides: `read` has its text from its property. What it was last time stands until it answers.
function beside(key, category, item, property, read, changed) {
  if (besides[key]) return;
  var one = besides[key] = saved('picks-' + key) || { text: '', until: 0 };
  function set(text, until) {
    var was = one.text;
    one.text = text;
    one.until = until;
    if (was !== text) changed();
  }
  keep({ category: category, item: item, properties: [property],
    onData: function (env) {
      var first = ((env && env.instances) || [])[0];
      set(first ? read((first.properties || {})[property]) : '', stands(env && env.validUntilMs));
    },
    onError: function (code, misses) { // late isn't gone, nor is one that may be loading still
      if (code === DENIED || (code === MISSING && misses > 1)) set('', 0);
      else one.until = Math.min(one.until, stands(1));
    } });
}

function due(p) {
  var n = p && p.numericValue ? Math.floor(p.numericValue.value) : 0;
  return n > 0 ? String(Math.min(n, 9999)) : '';
}

// `want` is what the settings ask for: { picks: whether each spot shows one, in order, auto: whether any chooses for itself, dated: whether
// one of those may show the date and UTC, own: the face's own word for the watch on how they choose, every:
// how often the watch asks for new data, if that's not each half hour (seconds) }, or null for none of it.
function follow(want, changed) {
  if (!want || typeof Pebble.subscribeToSource !== 'function') return;
  if (want.picks.some(Boolean)) readings(changed);
  if (want.auto) beside('cards', 'flashcards', 'due', 'due', due, changed);
  if (want.dated) beside('clock', 'clock', 'format', 'date_and_zulu', function (p) { return format(p).slice(1); }, changed);
}

// PICKS for the watch (src/c/picks.h): until when the picks stand; until when the cards do, and how many are due; the format of the date and
// UTC if it isn't the watch's own; the face's own word; then each spot's text.
function encode(want) {
  var good = Math.max(GOOD_FOR, (want.every || 0) + GOOD_FOR / 2); // past the next time it asks
  var n = want.picks.filter(Boolean).length, now = Math.floor(Date.now() / 1000), kept = null, got = n ? first(n) : null;
  if (got) {
    kept = { at: now, texts: got };
    localStorage.setItem(KEY, JSON.stringify(kept));
  } else if (n) kept = saved(KEY);
  if (kept && (!kept.texts.length || kept.at + good <= now)) kept = null;
  var next = 0, texts = want.picks.map(function (p) { return p && kept ? kept.texts[next++] || '' : ''; });
  var cards = (want.auto && besides.cards) || { text: '', until: 0 }, clock = (want.dated && besides.clock) || { text: '' };
  var until = cards.text ? Math.floor(Math.min(cards.until || 0, now + good)) : 0;
  if (until <= now) until = 0;
  if (besides.cards) localStorage.setItem('picks-cards', JSON.stringify({ text: besides.cards.text, until: until }));
  if (besides.clock) localStorage.setItem('picks-clock', JSON.stringify({ text: besides.clock.text, until: 0 }));
  function all() { return [kept ? kept.at + good : 0, until, until ? cards.text : '', clock.text, want.own].concat(texts).join('\t'); }
  while (bytes(all()) > MOST_ALL) { // the longest gives way; half a format says nothing
    var longest = texts.reduce(function (a, t, i) { return bytes(t) > bytes(texts[a]) ? i : a; }, 0);
    texts[longest] = texts[longest][0] === FORMAT ? '' : shorter(texts[longest]);
  }
  return all();
}

module.exports = { follow: follow, encode: encode, denied: denied, words: words };
