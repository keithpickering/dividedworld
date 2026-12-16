/*
 * Writes title-slide.html, one file with nothing to fetch: the snapshot the glass entrances bench's capture.cjs takes (the screens' markup,
 * the rules that style them, the haze as a still), the glass's own fonts, the engine's entrance bundled from its files (engine.entry.ts),
 * and the bench (bench.css, bench.js).
 *
 *   node docs/research/2026-12-16-title-slide/build.mjs <folder capture.cjs wrote to>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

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

/* The engine's reader, beats and moves, as they stand in the repository. */
const engine = buildSync({ entryPoints: [join(here, 'engine.entry.ts')], bundle: true, format: 'iife', write: false, minify: true, target: 'es2022' }).outputFiles[0].text;

const attrs = Object.entries(snap.rootAttrs).filter(([k]) => k !== 'class').map(([k, v]) => ` ${k}="${v.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('');
const json = JSON.stringify({ screens: snap.screens, haze, hazeOf }).replace(/</g, '\\u003c');
const set = (k, v, label) => `<button type="button" data-set="${k}=${v}" aria-pressed="false">${label}</button>`;

const html = `<!doctype html>
<html${attrs}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The page title's entrance: a bench</title>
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
  <fieldset><legend>Title</legend>${set('title', 'rise', 'Rise (today)')}${set('title', 'slide', 'Slide')}${set('title', 'drift', 'Drift')}${set('title', 'wipe', 'Wipe')}${set('title', 'slam', 'Slam')}</fieldset>
  <fieldset><legend>Motion</legend>${set('feel', 'smooth', 'Smooth')}${set('feel', 'snappy', 'Snappy')}${set('feel', 'off', 'Off')}</fieldset>
  <fieldset><legend>Visit</legend>${set('visit', 'full', 'First')}${set('visit', 'brief', 'Return')}</fieldset>
  <fieldset><legend>Speed</legend>${set('speed', '1', '1×')}${set('speed', '0.5', '½×')}${set('speed', '0.25', '¼×')}</fieldset>
  <button type="button" class="go">Replay</button>
  <output id="bench-out"></output>
</div>
<script id="snap" type="application/json">${json}</script>
<script>
${engine.replace(/<\/script/g, '<\\/script')}
</script>
<script>
${readFileSync(join(here, 'bench.js'), 'utf8')}
</script>
</body>
</html>
`;
writeFileSync(join(here, 'title-slide.html'), html);
console.log(`title-slide.html: ${(html.length / 1024).toFixed(0)} KB, ${faces.length} faces, ${Object.keys(haze).length} hazes, ${Object.keys(snap.screens).length} screens`);
