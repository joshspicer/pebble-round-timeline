// The settings page the Pebble app opens for the face: a data: URL, so nothing is hosted. It's drawn from
// config.js SECTIONS: a switch is a checkbox, a text setting a field, a choice whose options have notes is a
// list to tick, any other choice a menu, which warns when it repeats another of its group or needs a setting
// that's empty (config.js `group`, `covers`, `requires`). Save returns every value through pebblejs://close#<json> (config.js save). The page sets
// every colour itself, following the phone's light or dark mode, because the Pebble app shows it on its own
// background (sometimes dark). A text setting can carry a note from the phone about the value it last used
// (`note`: { value, text, warn }), shown under it until the value changes.

var STYLE = [
  ':root{color-scheme:light dark;--bg:#f2f2f7;--card:#fff;--fg:#111;--muted:#6e6e73;--line:#d1d1d6;',
  '--accent:#0a84ff}',
  '@media (prefers-color-scheme:dark){:root{--bg:#000;--card:#1c1c1e;--fg:#f2f2f2;--muted:#98989f;',
  '--line:#38383a}}',
  '*{box-sizing:border-box}body{margin:0;font:16px -apple-system,system-ui,sans-serif;background:var(--bg);',
  'color:var(--fg);padding:16px 16px 96px}h1{font-size:22px;margin:4px 0 16px}',
  'h2{font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);',
  'margin:24px 4px 8px}',
  '.group{background:var(--card);border-radius:12px;overflow:hidden}',
  '.row{display:flex;align-items:center;gap:12px;padding:12px 14px;border-top:1px solid var(--line);',
  'cursor:pointer;width:100%;background:none;border-left:0;border-right:0;border-bottom:0;color:inherit;',
  'font:inherit;text-align:left}.group>.row:first-child{border-top:0}',
  '.row .text{flex:1;min-width:0}.row .sub{color:var(--muted);font-size:13px;margin-top:2px}',
  '.check{width:18px;color:var(--accent);font-weight:700}.label{padding:12px 14px 4px;font-weight:600}',
  'select{font:inherit;color:var(--accent);background:none;border:0;max-width:55%;text-align:right}',
  '.warn{color:#ff9f0a;font-size:13px;margin-top:2px}.note{color:#30d158;font-size:13px;margin-top:2px}',
  'input[type=checkbox]{width:22px;height:22px;accent-color:var(--accent)}',
  'input[type=text]{font:inherit;color:var(--accent);background:none;border:0;width:6em;text-align:right;',
  'text-transform:uppercase}',
  '.bar{position:fixed;left:0;right:0;bottom:0;padding:12px 16px calc(12px + env(safe-area-inset-bottom));',
  'background:var(--bg)}#save{width:100%;font:600 17px -apple-system,sans-serif;padding:14px;border:0;',
  'border-radius:12px;background:var(--accent);color:#fff}'
].join('');

// Runs in the page: draws SECTIONS with the saved values and returns them on Save.
function pageScript(SECTIONS, S) {
  var v = {};
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function label(row, name, sub) {
    var text = el('div', 'text');
    text.appendChild(el('div', '', name));
    if (sub) text.appendChild(el('div', 'sub', sub));
    row.appendChild(text);
  }
  function list(group, s) {
    var rows = el('div');
    function draw() {
      rows.innerHTML = '';
      s.options.forEach(function (o) {
        var row = el('button', 'row');
        row.appendChild(el('div', 'check', v[s.id] === o.id ? '\u2713' : ''));
        label(row, o.name, o.sub);
        row.onclick = function () { v[s.id] = o.id; draw(); shown(); };
        rows.appendChild(row);
      });
    }
    group.appendChild(el('div', 'label', s.name));
    group.appendChild(rows);
    draw();
  }
  var warns = {};
  function menu(group, s) {
    var row = el('label', 'row'), sel = el('select');
    label(row, s.name, s.sub);
    warns[s.id] = row.firstChild.appendChild(el('div', 'warn'));
    s.options.forEach(function (o) {
      var opt = el('option', '', o.name);
      opt.value = o.id;
      sel.appendChild(opt);
    });
    sel.value = v[s.id];
    sel.onchange = function () { v[s.id] = sel.value; };
    row.appendChild(sel);
    group.appendChild(row);
  }
  function check(group, s) {
    var row = el('label', 'row'), box = el('input');
    label(row, s.name, s.sub);
    box.type = 'checkbox';
    box.checked = v[s.id];
    box.onchange = function () { v[s.id] = box.checked; };
    row.appendChild(box);
    group.appendChild(row);
  }
  function field(group, s) {
    var row = el('label', 'row'), box = el('input');
    label(row, s.name, s.sub);
    box.type = 'text';
    box.value = v[s.id];
    box.placeholder = s.placeholder || '';
    box.autocapitalize = 'characters';
    box.autocomplete = 'off';
    box.spellcheck = false;
    var note = s.note && el('div', s.note.warn ? 'warn' : 'note', s.note.text);
    if (note) row.firstChild.appendChild(note);
    box.oninput = function () {
      v[s.id] = box.value;
      if (note) note.style.display = box.value.trim().toUpperCase() === s.note.value ? '' : 'none';
    };
    row.appendChild(box);
    group.appendChild(row);
  }
  // Settings shown only while another choice is far enough along (config.js `needs`), or hidden by one (`unless`).
  var needy = [];
  function on(s) {
    if (s.unless && v[s.unless[0]] === s.unless[1]) return false;
    if (!s.needs) return true;
    return all[s.needs[0]].options.map(function (o) { return o.id; }).indexOf(v[s.needs[0]]) >= s.needs[1];
  }
  function option(s) { return s.options.filter(function (o) { return o.id === v[s.id]; })[0] || {}; }
  function covers(o, id) { return (o.covers || []).indexOf(id) >= 0; }
  // Each menu's warning: it repeats one before it in its group, or what it needs is empty.
  function warnings() {
    var seen = [];
    Object.keys(warns).forEach(function (id) {
      var s = all[id], o = option(s), words = '';
      if (on(s) && s.group) {
        seen.forEach(function (p) {
          if (words || p.group !== s.group) return;
          if (v[p.id] === v[s.id] || covers(option(p), v[s.id]) || covers(o, v[p.id])) words = 'Repeats ' + p.short;
        });
        seen.push(s);
      }
      if (on(s) && !words && o.requires && !String(v[o.requires[0]] || '').trim()) words = o.requires[1];
      warns[id].textContent = words;
      warns[id].style.display = words ? '' : 'none';
    });
  }
  function shown() {
    needy.forEach(function (n) { n.els.forEach(function (e) { e.style.display = on(n.s) ? '' : 'none'; }); });
    warnings();
  }
  var all = {};
  SECTIONS.forEach(function (sec) { sec.settings.forEach(function (s) { all[s.id] = s; }); });
  var root = document.getElementById('settings');
  SECTIONS.forEach(function (sec) {
    root.appendChild(el('h2', '', sec.title));
    var group = el('div', 'group');
    sec.settings.forEach(function (s) {
      v[s.id] = S[s.id];
      var before = group.children.length;
      if (s.kind === 'switch') check(group, s);
      else if (s.kind === 'text') field(group, s);
      else if (s.options.some(function (o) { return o.sub; })) list(group, s);
      else menu(group, s);
      if (s.needs || s.unless) needy.push({ s: s, els: [].slice.call(group.children, before) });
    });
    root.appendChild(group);
  });
  root.addEventListener('change', shown);
  root.addEventListener('input', warnings);
  shown();
  document.getElementById('save').onclick = function () {
    location.href = 'pebblejs://close#' + encodeURIComponent(JSON.stringify(v));
  };
}

// JSON safe inside a <script>: no "</script>" can end it early.
function json(v) { return JSON.stringify(v).replace(/</g, '\\u003c'); }

function html(settings, sections) {
  return '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    '<meta name="color-scheme" content="light dark"><title>Round Timeline</title><style>' + STYLE +
    '</style></head><body><h1>Round Timeline</h1><div id="settings"></div>' +
    '<div class="bar"><button id="save">Save</button></div>' +
    '<script>(' + pageScript.toString() + ')(' + json(sections) + ',' + json(settings) + ');' +
    '</script></body></html>';
}

function url(settings, sections) { return 'data:text/html;charset=utf-8,' + encodeURIComponent(html(settings, sections)); }

module.exports = { url: url, html: html };
