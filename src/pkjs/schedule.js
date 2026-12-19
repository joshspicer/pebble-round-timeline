// The ring's schedules: "unix\ttext\n" lines the watch reads by time (src/c/data.c). The ring's lanes are
// spans: a line starts one, the next line ends it, and a line with no text is a gap.
// Pure functions (no Pebble APIs), so tests/schedule.test.js runs them in node.

// [{ start, end, text }] in time order → schedule lines; touching spans stay apart, so the watch can mark
// where one ends and the next begins. A span with no end runs until the next.
function spans(list) {
  var out = [];
  list.forEach(function (s, i) {
    out.push([s.start, s.text]);
    var next = list[i + 1];
    if (s.end && (!next || next.start > s.end)) out.push([s.end, '']);
  });
  return out;
}

// Rain windows (rainWindows) as the sky lane's spans: "rain" or "snow".
function rain(windows) {
  return spans(windows.map(function (w) { return { start: w.start, end: w.end, text: w.snow ? 'snow' : 'rain' }; }));
}

// Calendar events [start, title, end] as the calendar lane's blocks, "e"; overlapping ones join into one.
function busy(events) {
  var blocks = [];
  events.slice().sort(function (a, b) { return a[0] - b[0]; }).forEach(function (e) {
    var end = e[2] || e[0], last = blocks[blocks.length - 1];
    if (last && e[0] < last.end) last.end = Math.max(last.end, end);
    else if (end > e[0]) blocks.push({ start: e[0], end: end, text: 'e' });
  });
  return spans(blocks);
}

// Open-Meteo minutely_15 slots [{start, mm, snowCm}] → up to `limit` spells of `min` mm or more a slot
// (0.1 unless given).
function rainWindows(slots, now, limit, min) {
  limit = limit || 3;
  min = min || 0.1;
  var ahead = slots.filter(function (s) { return s.start + 900 > now; }), out = [], from = 0;
  while (out.length < limit) {
    var first = -1, i, j;
    for (i = from; i < ahead.length; i++) if (ahead[i].mm >= min) { first = i; break; }
    if (first < 0) break;
    var end = -1;
    for (j = first + 1; j < ahead.length; j++) {
      if (ahead[j].mm < min && (j + 1 === ahead.length || ahead[j + 1].mm < min)) { end = j; break; }
    }
    var water = 0, snow = 0;
    for (i = first; i < (end < 0 ? ahead.length : end); i++) { water += ahead[i].mm; snow += ahead[i].snowCm; }
    out.push({ start: ahead[first].start, end: end < 0 ? null : ahead[end].start, snow: snow > 0 && snow >= water / 3 });
    if (end < 0) break;
    from = end + 1;
  }
  return out;
}

// A schedule as the watch stores it: "unix\ttext\n" lines, whole entries only, under 256 bytes
// (PERSIST_STRING_MAX_LENGTH, with room for the terminator). Later entries are dropped first: the phone
// sends a fresh schedule long before they'd show.
function encode(schedule) {
  var out = '';
  for (var i = 0; i < schedule.length; i++) {
    var line = Math.max(0, Math.floor(schedule[i][0])) + '\t' + schedule[i][1] + '\n';
    if (utf8Length(out + line) > 255) break;
    out += line;
  }
  return out;
}

function utf8Length(s) { return unescape(encodeURIComponent(s)).length; }

module.exports = { spans: spans, rain: rain, busy: busy, rainWindows: rainWindows, encode: encode,
  utf8Length: utf8Length };
