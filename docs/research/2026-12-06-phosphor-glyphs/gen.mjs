// The Phosphor glyphs mockup (design session, 2026-12-06): every board button glyph as drawn today beside Phosphor's Regular, Bold,
// Fill and Duotone weights, on real buttons in each theme that shows glyphs (Blue Steel, Hot Debate, Midnight), plus a sheet at 64px.
// Run from the repository root after `npm ci`, with Phosphor's core package unpacked at PHOSPHOR (its `assets/` folder):
//   PHOSPHOR=/path/to/package node docs/research/2026-12-06-phosphor-glyphs/gen.mjs
// It writes one HTML page per theme beside itself, screenshots each with Playwright, and prints each Phosphor drawing's ink box
// against the rule e2e/chrome-button-glyphs.spec.ts holds (centered on the middle within half a unit, 1.5 units clear of the edge).
import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const HERE = resolve('docs/research/2026-12-06-phosphor-glyphs');
const PH = process.env.PHOSPHOR;
if (!PH) throw new Error('Set PHOSPHOR to the unpacked @phosphor-icons/core package folder');

/* Our glyph, the Phosphor drawing proposed for it, an alternative where the first is a judgment call, and a label it is used with. */
const MAP = [
  ['start', 'plus', null, 'Start a thread'],
  ['send', 'arrow-bend-up-left', 'paper-plane-right', 'Post reply'],
  ['quote', 'quotes', null, 'Quote'],
  ['spin', 'arrow-clockwise', 'arrows-split', 'Spin thread'],
  ['edit', 'pencil-simple', null, 'Edit'],
  ['history', 'clock-counter-clockwise', null, 'History'],
  ['report', 'flag', null, 'Report'],
  ['save', 'check', null, 'Save'],
  ['cancel', 'x', null, 'Cancel'],
  ['preview', 'eye', null, 'Preview'],
  ['refresh', 'arrows-clockwise', null, 'Try again'],
  ['down', 'arrow-down', null, 'Show older ballots'],
  ['follow', 'bell', null, 'Follow'],
  ['unfollow', 'bell-slash', null, 'Unfollow'],
  ['search', 'magnifying-glass', null, 'Search'],
  ['boards', 'squares-four', null, 'Boards'],
  ['play', 'play', null, 'Play'],
  ['appeal', 'chat-centered-text', 'scales', 'Appeal'],
  ['vote', 'check-square-offset', 'envelope-simple', 'Vote'],
  ['embed', 'code', null, 'Embed'],
  ['go', 'arrow-right', null, 'See the move'],
  ['sound', 'speaker-high', null, 'Sound: on'],
];
const WEIGHTS = ['regular', 'bold', 'fill', 'duotone'];
const THEMES = [['blue-steel', 'Blue Steel'], ['hot-rod', 'Hot Debate'], ['midnight', 'Midnight']];

/* Today's glyphs, rendered with React as the e2e spec renders them. */
const out = await build({ entryPoints: ['engine/ui/button/glyphs.tsx'], bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime'] });
const tmp = join(mkdtempSync(join(tmpdir(), 'kb-ph-')), 'glyphs.mjs');
writeFileSync(tmp, out.outputFiles[0].text.replace(/from "react(\/jsx-runtime)?"/g, (_, s) => `from "${pathToFileURL(resolve('node_modules/react' + (s ?? '') + (s ? '.js' : '/index.js'))).href}"`));
const { GLYPHS } = await import(pathToFileURL(tmp).href);
const { renderToStaticMarkup } = await import('react-dom/server');
const ours = (n) => renderToStaticMarkup(GLYPHS[n]).replace(/ (width|height)="100%"/g, '');

const ph = (name, weight) => {
  const file = weight === 'regular' ? `${name}.svg` : `${name}-${weight}.svg`;
  return readFileSync(join(PH, 'assets', weight, file), 'utf8').replace('<svg ', '<svg focusable="false" aria-hidden="true" ');
};

const button = (svg, label, small) =>
  `<span class="kb-button"${small ? ' data-kb-size="small"' : ''}><span class="kb-button-glyph" aria-hidden="true">${svg}</span><span class="kb-button-label">${label}</span></span>`;

const fonts = `
@font-face { font-family: Silkscreen; src: url(../../../instances/divided-world/ui/fonts/Silkscreen-Regular.woff2); }
@font-face { font-family: Fredoka; font-weight: 700; src: url(../../../instances/divided-world/ui/fonts/Fredoka-Bold.woff2); }`;

const page = (theme, title) => {
  const rows = MAP.map(([g, p, alt, label]) => `<tr><th scope="row"><code>${g}</code><br><small>${p}${alt ? `<br>alt: ${alt}` : ''}</small></th>`
    + `<td>${button(ours(g), label, true)}</td>`
    + WEIGHTS.map((w) => `<td>${button(ph(p, w), label, true)}${alt ? `<br>${button(ph(alt, w), label, true)}` : ''}</td>`).join('') + '</tr>').join('\n');
  const bar = (draw) => ['quote', 'edit', 'report', 'spin', 'history'].map((g) => button(draw(g), MAP.find((m) => m[0] === g)[3], true)).join(' ');
  const pick = (w) => (g) => ph(MAP.find((m) => m[0] === g)[1], w);
  const composer = (draw) => [['send', true], ['preview', false], ['cancel', false]].map(([g, primary]) => button(draw(g), MAP.find((m) => m[0] === g)[3], false).replace('class="kb-button"', primary ? 'class="kb-button" data-kb-primary=""' : 'class="kb-button"')).join(' ');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Phosphor glyphs: ${title}</title>
<link rel="stylesheet" href="../../../engine/ui/base.css">
<link rel="stylesheet" href="../../../instances/divided-world/ui/themes/${theme}.css">
<style>${fonts}
body { padding: 16px 20px; }
h1 { font-size: 16px; margin: 0 0 4px; } p.note { margin: 0 0 12px; font-size: 12px; }
table.m { border-collapse: collapse; }
table.m th, table.m td { padding: 5px 10px; border-bottom: 1px solid color-mix(in srgb, var(--kb-fg) 20%, transparent); text-align: left; vertical-align: middle; font-size: 11px; }
table.m td .kb-button { margin: 2px 0; }
table.m thead th { font-size: 12px; }
.ctx { display: grid; grid-template-columns: 90px auto; gap: 8px 14px; align-items: center; margin: 0 0 18px; font-size: 12px; }
.ctx > div { display: flex; gap: 6px; flex-wrap: wrap; }
</style></head><body>
<h1>Board button glyphs, ${title}: today and Phosphor</h1>
<p class="note">Real buttons: engine/ui/base.css with themes/${theme}.css. The post's action bar and the composer's buttons first, then every glyph.</p>
<div class="ctx">
<b>Today</b><div>${bar(ours)}</div><span></span><div>${composer(ours)}</div>
${WEIGHTS.map((w) => `<b>Phosphor ${w}</b><div>${bar(pick(w))}</div><span></span><div>${composer(pick(w))}</div>`).join('\n')}
</div>
<table class="m"><thead><tr><th>glyph</th><th>Today</th>${WEIGHTS.map((w) => `<th>Phosphor ${w}</th>`).join('')}</tr></thead><tbody>
${rows}
</tbody></table></body></html>`;
};

const sheet = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Phosphor glyphs: the drawings at 64px</title><style>
body { font: 11px Verdana, sans-serif; padding: 16px; background: #fff; color: #222; }
table { border-collapse: collapse; } th, td { padding: 6px 10px; border-bottom: 1px solid #ddd; text-align: center; }
th[scope=row] { text-align: left; } svg { width: 48px; height: 48px; display: block; margin: auto; }
.box { outline: 1px dashed #c9d6e0; outline-offset: 0; display: inline-block; }
</style></head><body><table><thead><tr><th>glyph</th><th>Today</th>${WEIGHTS.map((w) => `<th>${w}</th>`).join('')}</tr></thead><tbody>
${MAP.map(([g, p, alt]) => `<tr><th scope="row"><code>${g}</code><br>${p}</th><td><span class="box">${ours(g).replace('<svg ', '<svg width="48" height="48" ')}</span></td>${WEIGHTS.map((w) => `<td><span class="box">${ph(p, w)}</span></td>`).join('')}</tr>`
  + (alt ? `<tr><th scope="row">alt<br>${alt}</th><td></td>${WEIGHTS.map((w) => `<td><span class="box">${ph(alt, w)}</span></td>`).join('')}</tr>` : '')).join('\n')}
</tbody></table></body></html>`;

writeFileSync(join(HERE, '00-sheet.html'), sheet());
THEMES.forEach(([t, title], i) => writeFileSync(join(HERE, `0${i + 1}-${t}.html`), page(t, title)));

const browser = await chromium.launch();
const shot = async (file, png, width) => {
  const p = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 2 });
  await p.goto(pathToFileURL(join(HERE, file)).href);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(HERE, png), fullPage: true });
  await p.close();
};
await shot('00-sheet.html', '00-sheet.png', 560);
for (const [i, [t]] of THEMES.entries()) await shot(`0${i + 1}-${t}.html`, `0${i + 1}-${t}.png`, 1100);

/* Each Phosphor drawing's ink against the e2e rule, in 16 units: rasterized at 160px, the painted box read back. */
const p = await browser.newPage();
await p.setContent('<canvas id="c" width="160" height="160"></canvas>');
const svgs = {};
for (const [, name, alt] of MAP) for (const n of [name, alt].filter(Boolean)) for (const w of WEIGHTS) svgs[`${n} ${w}`] = ph(n, w).replace(/currentColor/g, '#000').replace('<svg ', '<svg width="160" height="160" ');
const boxes = await p.evaluate(async (svgs) => {
  const ctx = document.getElementById('c').getContext('2d', { willReadFrequently: true });
  const out = {};
  for (const [k, svg] of Object.entries(svgs)) {
    const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await img.decode();
    ctx.clearRect(0, 0, 160, 160); ctx.drawImage(img, 0, 0, 160, 160);
    const { data } = ctx.getImageData(0, 0, 160, 160);
    let x0 = 160, x1 = -1, y0 = 160, y1 = -1;
    for (let y = 0; y < 160; y++) for (let x = 0; x < 160; x++) if (data[(y * 160 + x) * 4 + 3] > 100) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
    out[k] = [x0 / 10, x1 / 10, y0 / 10, y1 / 10];
  }
  return out;
}, svgs);
const report = Object.entries(boxes).map(([k, [x0, x1, y0, y1]]) => {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const off = Math.abs(cx - 8) > 0.5 || Math.abs(cy - 8) > 0.5, edge = x0 < 1.5 || y0 < 1.5 || x1 > 14.5 || y1 > 14.5;
  return `${(off || edge) ? 'FAIL' : 'ok  '} ${k.padEnd(34)} ink x ${x0}..${x1} y ${y0}..${y1} center (${cx}, ${cy})${off ? ' off-center' : ''}${edge ? ' near-edge' : ''}`;
}).join('\n');
writeFileSync(join(HERE, 'ink.txt'), report + '\n');
console.log(report);
await browser.close();
