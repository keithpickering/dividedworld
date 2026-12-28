/**
 * The trial's judging page (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7): one self-contained file, read on a phone as often as not, on which the owner picks
 * between two meetings without knowing which is which. Pure. Everything in it reaches the reader, source and all, so nothing here may tell one side from the other: the
 * two sides are marked up alike, and the script is given the pairs' ids and nothing else. Every word of a meeting goes through `esc`.
 */
import { createHash } from 'node:crypto';
import { esc } from '../../engine/rehearsal/report.ts';
import { LINE, type Pair, type Shown } from './trial.ts';

const CHOICES = [['left', 'One is better'], ['right', 'Two is better'], ['tie', 'A tie']] as const;

const sideHtml = (name: string, shown: Shown): string => `<section class="side" aria-label="${name}">
<h3>${name}</h3>
<h4>Moves</h4>
${shown.moves.length ? `<ul>${shown.moves.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : '<p>No moves.</p>'}
<h4>Closing post</h4>
${shown.closing === null ? '<p>No post.</p>' : `<div class="post">${esc(shown.closing)}</div>`}
</section>`;

const pairHtml = (pair: Pair, n: number, of: number, about: string): string => `<article id="pair-${esc(pair.id)}">
<h2 id="head-${esc(pair.id)}" tabindex="-1">Pair ${n} of ${of}</h2>
<p class="about">${esc(about)}</p>
<p>The Boss: ${esc(pair.boss)}</p>
<div class="sides">
${sideHtml('One', pair.left)}
${sideHtml('Two', pair.right)}
</div>
<div class="choices" role="group" aria-label="Your pick for pair ${n}">
${CHOICES.map(([value, label]) => `<button type="button" id="pick-${esc(pair.id)}-${value}" aria-pressed="false">${label}</button>`).join('\n')}
</div>
</article>`;

const CSS = `
:root { color-scheme: light dark; --bg: #fff; --fg: #1a1a1a; --edge: #5c5c5c; --accent: #0b4f9c; --on-accent: #fff; --warn: #fff1c2; }
@media (prefers-color-scheme: dark) { :root { --bg: #121212; --fg: #ececec; --edge: #9a9a9a; --accent: #9cc7ff; --on-accent: #08182b; --warn: #3d3000; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }
main, .bar > div { max-width: 72rem; margin: 0 auto; padding: 0 .75rem; }
.bar { position: sticky; top: 0; z-index: 1; background: var(--bg); border-bottom: 1px solid var(--edge); }
.bar > div { display: flex; gap: .75rem; align-items: center; justify-content: space-between; padding-block: .5rem; }
.bar p { margin: 0; font-weight: 600; }
h1 { font-size: 1.5rem; }
h2 { font-size: 1.25rem; margin-bottom: .25rem; }
h3 { font-size: 1.1rem; margin: 0; }
h4 { font-size: 1rem; margin: .75rem 0 .25rem; }
p { margin: .5rem 0; }
article, .end { border-top: 3px solid var(--edge); margin-top: 2rem; scroll-margin-top: 4.5rem; }
.end { padding-bottom: 3rem; }
.about { font-weight: 600; }
.sides { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; }
@media (min-width: 48rem) { .sides { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
.side { border: 1px solid var(--edge); border-radius: .5rem; padding: .75rem; }
ul { margin: 0; padding-left: 1.25rem; }
.post { white-space: pre-wrap; }
.choices { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .75rem; }
.choices button { flex: 1 1 9rem; }
button, input, textarea { font: inherit; color: inherit; background: var(--bg); border: 2px solid var(--edge); border-radius: .5rem; min-height: 44px; padding: .5rem .75rem; }
button { cursor: pointer; }
button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--on-accent); font-weight: 700; }
button[aria-pressed="true"]::before { content: "\\2713  "; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
textarea, input { width: 100%; }
textarea { min-height: 8rem; }
.warn { background: var(--warn); border: 2px solid var(--edge); border-radius: .5rem; padding: .75rem; font-weight: 600; }
[hidden] { display: none; }
`;

/** The page's script. It writes and reads the line by the same rules as `writePicks` and `readPicks` (`LINE`), which its test holds it to. */
const script = (ids: readonly string[]): string => {
  const given = {
    ids,
    // Another page has other ids, so it never loads these picks.
    store: `meeting-picks-${createHash('sha256').update(ids.join(' ')).digest('hex').slice(0, 16)}`,
    values: CHOICES.map(([value]) => value),
    ...LINE,
  };
  return `
var G = ${JSON.stringify(given).replace(/</g, '\\u003c')};
var picks = new Map();
var store = null;
function el(id) { return document.getElementById(id); }
function say(text) { el('said').textContent = text; }
function count(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
function line() {
  return G.ids.filter(function (id) { return picks.has(id); }).map(function (id) { return id + G.sign + picks.get(id); }).join(G.gap);
}
function read(text) {
  var found = [];
  var clean = text.normalize('NFKC').replace(new RegExp(G.unseen, 'g'), '');
  var entry = new RegExp(G.entry, 'gi');
  for (var m = entry.exec(clean); m; m = entry.exec(clean)) {
    var id = m[1].charAt(0).toLowerCase() + m[1].slice(1);
    if (G.ids.indexOf(id) >= 0) found.push([id, m[2].toLowerCase()]);
  }
  return found;
}
function unkept() { store = null; el('lost').hidden = false; el('kept').hidden = true; }
function save() {
  if (!store) return;
  try { store.setItem(G.store, line()); } catch (e) { unkept(); }
}
function show() {
  G.ids.forEach(function (id) {
    G.values.forEach(function (value) { el('pick-' + id + '-' + value).setAttribute('aria-pressed', String(picks.get(id) === value)); });
  });
  var left = G.ids.length - picks.size;
  el('count').textContent = picks.size + ' of ' + G.ids.length + ' picked';
  el('left-over').textContent = left ? count(left, 'pair is', 'pairs are') + ' not picked yet.' : 'Every pair is picked.';
  el('line').value = line();
}
function go(target, focus) {
  el(target).scrollIntoView();
  el(focus).focus({ preventScroll: true });
}
function next() {
  var open = G.ids.filter(function (id) { return !picks.has(id); });
  if (!open.length) return go('end', 'end-head');
  // The first one below what is in view, under the bar; past the last, the first again.
  var below = open.filter(function (id) { return el('pair-' + id).getBoundingClientRect().top > 90; });
  var id = below.length ? below[0] : open[0];
  go('pair-' + id, 'head-' + id);
}
function byHand() {
  var box = el('line');
  box.focus();
  box.select();
  box.setSelectionRange(0, box.value.length);
  var done = false;
  try { done = document.execCommand('copy'); } catch (e) {}
  say(done ? 'Copied.' : 'This page may not copy for you. The line is selected: copy it by hand.');
}
function copy() {
  var text = el('line').value;
  if (!text) return say('No picks yet, so there is nothing to copy.');
  say('');
  try { navigator.clipboard.writeText(text).then(function () { say('Copied.'); }, byHand); } catch (e) { byHand(); }
}
function restore() {
  var found = read(el('paste').value);
  found.forEach(function (f) { picks.set(f[0], f[1]); });
  save();
  show();
  say(found.length ? 'Put back ' + count(found.length, 'pick', 'picks') + '.' : 'That line holds no pick for this page.');
}
try {
  var s = window.localStorage;
  s.setItem(G.store + '-probe', '1');
  if (s.getItem(G.store + '-probe') === '1') store = s;
  s.removeItem(G.store + '-probe');
} catch (e) {}
if (store) {
  el('kept').hidden = false;
  try { read(store.getItem(G.store) || '').forEach(function (f) { picks.set(f[0], f[1]); }); } catch (e) { unkept(); }
} else unkept();
G.ids.forEach(function (id) {
  G.values.forEach(function (value) {
    el('pick-' + id + '-' + value).addEventListener('click', function () {
      if (picks.get(id) === value) picks.delete(id); else picks.set(id, value);
      save();
      show();
    });
  });
});
el('next').addEventListener('click', next);
el('copy').addEventListener('click', copy);
el('restore').addEventListener('click', restore);
show();
`;
};

/** `about` is each situation's sentence, by key; `Pair.boss` is printed as given. */
export function judgingPage(pairs: readonly Pair[], about: Readonly<Record<string, string>>): string {
  const sentence = (key: string): string => (Object.hasOwn(about, key) ? about[key]! : '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Staff meetings, side by side</title>
<style>${CSS}</style>
</head>
<body>
<header class="bar"><div>
<p id="count" role="status">0 of ${pairs.length} picked</p>
<button type="button" id="next">Next unpicked</button>
</div></header>
<main>
<h1>Staff meetings, side by side</h1>
<p>Each pair is one moment on the board, with two meetings the staff could have held. Say which is better, One or Two, or call it a tie. Press a pick again to take it back.</p>
<noscript><p class="warn">The buttons on this page need scripts, and scripts are off here. Open the file in a browser that runs them.</p></noscript>
<p id="kept" hidden>Your picks are kept in this browser as you go.</p>
<p id="lost" class="warn" hidden>This page cannot keep your picks here: they will not survive a reload or closing the page. Copy the line at the end before you leave.</p>
${pairs.map((p, i) => pairHtml(p, i + 1, pairs.length, sentence(p.situation))).join('\n')}
<div class="end" id="end">
<h2 id="end-head" tabindex="-1">Your picks</h2>
<p id="left-over"></p>
<p><label for="line">All your picks in one line, to copy and send back:</label></p>
<textarea id="line" readonly spellcheck="false"></textarea>
<p><button type="button" id="copy">Copy the line</button></p>
<p id="said" role="status"></p>
<p><label for="paste">To carry on from a line you copied before, paste it here:</label></p>
<input id="paste" type="text" autocomplete="off" autocapitalize="off" spellcheck="false">
<p><button type="button" id="restore">Put these picks back</button></p>
</div>
</main>
<script>${script(pairs.map((p) => p.id))}</script>
</body>
</html>
`;
}
