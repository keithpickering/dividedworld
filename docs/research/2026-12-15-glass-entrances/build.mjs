/*
 * Writes pause-menu.html, one file with nothing to fetch: the snapshot capture.cjs took (the screens' markup, the rules that style them,
 * the haze as a still), the glass's own fonts, and the bench (bench.css, bench.js).
 *
 *   node docs/research/2026-12-15-glass-entrances/build.mjs <folder capture.cjs wrote to>
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const from = process.argv[2];
if (!from) { console.error('usage: node build.mjs <snapshot folder>'); process.exit(1); }

const snap = JSON.parse(readFileSync(join(from, 'snapshot.json'), 'utf8'));
const glass = JSON.parse(readFileSync(join(repo, 'instances/divided-world/ui/glass.json'), 'utf8'));

/* The faces the screens were drawn in, from the instance's own files. */
const used = new Set(snap.fonts);
const faces = glass.fonts.filter((f) => used.has(`${f.family}|${f.weight}|${f.style}`)).map((f) => {
  const data = readFileSync(join(repo, 'instances/divided-world/ui', f.file)).toString('base64');
  return `@font-face { font-family: "${f.family}"; font-weight: ${f.weight}; font-style: ${f.style}; src: url(data:font/woff2;base64,${data}) format("woff2"); }`;
});
if (faces.length !== used.size) { console.error(`fonts: the screens use ${[...used].join(', ')}; glass.json gave ${faces.length} of them`); process.exit(1); }

/* The haze: one still for each look, shared by the screens that have the same one. */
const haze = {}, hazeOf = {};
for (const name of Object.keys(snap.screens)) {
  const bytes = readFileSync(join(from, `haze-${name}.jpg`));
  const key = createHash('sha1').update(bytes).digest('hex').slice(0, 8);
  haze[key] ??= `data:image/jpeg;base64,${bytes.toString('base64')}`;
  hazeOf[name] = key;
}

/* The stage is drawn 1440 wide and scaled to the window (bench.js), so a length measured against the window is measured against 1440. */
const css = snap.css.replaceAll('100vw', '1440px');

const attrs = Object.entries(snap.rootAttrs).filter(([k]) => k !== 'class').map(([k, v]) => ` ${k}="${v.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('');
/* The interface sounds the bench plays as they are: the files #1725 builds (sounds/, copied from its branch), not a re-synthesis. */
const sounds = Object.fromEntries(readdirSync(join(here, 'sounds')).filter((f) => f.endsWith('.wav')).map((f) => [f.slice(0, -4), readFileSync(join(here, 'sounds', f)).toString('base64')]));
const json = JSON.stringify({ screens: snap.screens, haze, hazeOf, sounds }).replace(/</g, '\\u003c');
const set = (k, v, label) => `<button type="button" data-set="${k}=${v}" aria-pressed="false">${label}</button>`;

const html = `<!doctype html>
<html${attrs}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pause menu entrances: a bench</title>
<style>
${faces.join('\n')}
</style>
<style>
${css}
</style>
<style>
${readFileSync(join(here, 'bench.css'), 'utf8')}
</style>
</head>
<body>
<div id="stage"></div>
<div id="bench" role="group" aria-label="Bench controls">
  <fieldset><legend>Entrance</legend>${set('mode', 'today', 'Today')}${set('mode', 'staged', 'Staged')}</fieldset>
  <fieldset><legend>Motion</legend>${set('feel', 'smooth', 'Smooth')}${set('feel', 'snappy', 'Snappy')}${set('feel', 'off', 'Off')}</fieldset>
  <fieldset><legend>Speed</legend>${set('speed', '1', '1×')}${set('speed', '0.5', '½×')}${set('speed', '0.25', '¼×')}</fieldset>
  <fieldset><legend>Sound</legend>${set('sound', 'off', 'Off')}${set('sound', 'panes', 'Built set')}${set('sound', 'fill', 'Set + fill')}</fieldset>
  <fieldset><legend>Fill</legend>${set('voice', 'type', 'Type')}${set('voice', 'data', 'Data')}${set('voice', 'relay', 'Relay')}</fieldset>
  <button type="button" class="go">Replay</button>
  <output id="bench-out"></output>
</div>
<script id="snap" type="application/json">${json}</script>
<script>
${readFileSync(join(here, 'bench.js'), 'utf8')}
</script>
</body>
</html>
`;
writeFileSync(join(here, 'pause-menu.html'), html);
console.log(`pause-menu.html: ${(html.length / 1024).toFixed(0)} KB, ${faces.length} faces, ${Object.keys(haze).length} hazes, ${Object.keys(snap.screens).length} screens`);
