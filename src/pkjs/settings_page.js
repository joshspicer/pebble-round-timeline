// The settings page the Pebble app opens for the face. It's drawn from config.js SECTIONS: a switch is a
// checkbox, a text setting a field, a choice whose options have notes is a list to tick, any other choice a menu,
// which warns when it repeats another of its group or needs a setting that's empty (config.js `group`, `covers`,
// `requires`). Save returns every value (settings_shell.js). A text setting or a menu can carry a note from the phone about
// the value it last used (`note`: { value, text, warn }), shown under it until the value changes.
var shell = require('./settings_shell');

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
    if (s.name) group.appendChild(el('div', 'label', s.name));
    group.appendChild(rows);
    draw();
  }
  var warns = {}, means = {};
  function menu(group, s) {
    var row = el('label', 'row'), sel = el('select');
    label(row, s.name, s.sub);
    means[s.id] = row.firstChild.appendChild(el('div', 'sub'));
    warns[s.id] = row.firstChild.appendChild(el('div', 'warn'));
    s.options.forEach(function (o) {
      var opt = el('option', '', o.name);
      opt.value = o.id;
      sel.appendChild(opt);
    });
    sel.value = v[s.id];
    var note = s.note && s.note.text && row.firstChild.appendChild(el('div', s.note.warn ? 'warn' : 'note', s.note.text));
    sel.onchange = function () {
      v[s.id] = s.options[sel.selectedIndex].id;
      if (note) note.style.display = v[s.id] === s.note.value ? '' : 'none';
    }; // an id needn't be text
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
          if ((v[p.id] === v[s.id] && !o.blank) || covers(option(p), v[s.id]) || covers(o, v[p.id])) words = 'Repeats ' + p.short;
        });
        seen.push(s);
      }
      if (on(s) && !words && o.requires && !String(v[o.requires[0]] || '').trim()) words = o.requires[1];
      warns[id].textContent = words;
      warns[id].style.display = words ? '' : 'none';
    });
  }
  function shown() {
    Object.keys(means).forEach(function (id) { means[id].textContent = option(all[id]).means || ''; });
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
    finish(v);
  };
}

function url(settings, sections) {
  return shell.url('Round Timeline', '', '<div id="settings"></div>', [pageScript], [sections, settings]);
}

module.exports = { url: url };
