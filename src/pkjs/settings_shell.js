// What the faces' settings pages share: the look, the Save bar and the way back. A page is a data: URL, so
// nothing is hosted, and it sets every colour itself, following the phone's light or dark mode, because the
// Pebble app shows it on its own background (sometimes dark).
var STYLE = [
  ':root{color-scheme:light dark;--bg:#f2f2f7;--card:#fff;--fg:#111;--muted:#6e6e73;--line:#d1d1d6;--accent:#0a84ff}',
  '@media (prefers-color-scheme:dark){:root{--bg:#000;--card:#1c1c1e;--fg:#f2f2f2;--muted:#98989f;--line:#38383a}}',
  '*{box-sizing:border-box}body{margin:0;font:16px -apple-system,system-ui,sans-serif;background:var(--bg);',
  'color:var(--fg);padding:16px 16px 96px}h1{font-size:22px;margin:4px 0 16px}',
  'h2{font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);',
  'margin:24px 4px 8px}',
  '.group{background:var(--card);border-radius:12px;overflow:hidden}',
  '.row{display:flex;align-items:center;gap:12px;padding:12px 14px;border-top:1px solid var(--line);',
  'cursor:pointer;width:100%;background:none;border-left:0;border-right:0;border-bottom:0;color:inherit;',
  'font:inherit;text-align:left}.group>.row:first-child,.group>:first-child>.row:first-child{border-top:0}',
  '.row .text{flex:1;min-width:0}.row .sub{color:var(--muted);font-size:13px;margin-top:2px}',
  '.check{width:22px;color:var(--accent);font-weight:700;text-align:center}.label{padding:12px 14px 4px;font-weight:600}',
  '.warn{color:#ff9f0a;font-size:13px;margin-top:2px}.note{color:#30d158;font-size:13px;margin-top:2px}',
  'input[type=checkbox]{appearance:none;-webkit-appearance:none;width:51px;height:31px;border-radius:16px;margin:0;',
  'background:var(--line);position:relative;flex:none;transition:background .2s}',
  'input[type=checkbox]:checked{background:#34c759}input[type=checkbox]::after{content:"";position:absolute;',
  'top:2px;left:2px;width:27px;height:27px;border-radius:50%;background:#fff;transition:left .2s;',
  'box-shadow:0 1px 3px rgba(0,0,0,.3)}input[type=checkbox]:checked::after{left:22px}',
  'select{font:inherit;color:var(--fg);background:var(--bg);border:0;border-radius:8px;padding:8px;max-width:55%}',
  'input[type=text]{font:inherit;width:5.5em;text-transform:uppercase;background:var(--bg);color:var(--fg);',
  'border:1px solid var(--line);border-radius:8px;padding:6px 8px;text-align:center}',
  '.bar{position:fixed;left:0;right:0;bottom:0;padding:12px 16px calc(12px + env(safe-area-inset-bottom));',
  'background:var(--bg);border-top:1px solid var(--line)}',
  '#save{width:100%;font:600 17px -apple-system,sans-serif;padding:14px;border:0;border-radius:12px;',
  'background:var(--accent);color:#fff}'
].join('');

// Runs in the page: sends the values back (config.js save), to the Pebble app or, in the emulator, to the
// address it gives as `return_to` (developer.repebble.com guides: app configuration).
function finish(values) {
  var to = /[?&]return_to=([^&]+)/.exec(location.search);
  location.href = (to ? decodeURIComponent(to[1]) : 'pebblejs://close#') + encodeURIComponent(JSON.stringify(values));
}

// JSON safe inside a <script>: no "</script>" can end it early.
function json(v) { return JSON.stringify(v).replace(/</g, '\\u003c'); }

// A page's address: `body` under its title, then `scripts` (functions, sent as source text, so keep them to what
// an older web view understands), the last of them run with `args`. It calls finish(values) when Save is tapped.
function url(title, style, body, scripts, args) {
  var source = [finish].concat(scripts).map(String), main = source.pop();
  return 'data:text/html;charset=utf-8,' + encodeURIComponent('<!DOCTYPE html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    '<meta name="color-scheme" content="light dark"><title>' + title + '</title><style>' + STYLE + style +
    '</style></head><body><h1>' + title + '</h1>' + body + '<div class="bar"><button id="save">Save</button></div>' +
    '<script>' + source.join('') + '(' + main + ')(' + args.map(json).join(',') + ');</script></body></html>');
}

module.exports = { url: url };
