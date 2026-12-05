/**
 * Makes an instance's baked email assets from its glass, and the record of what they were made from.
 *
 *   node tools/make-mail-assets.mjs <instance ui folder>
 *   (for an instance: node tools/make-mail-assets.mjs instances/<name>/ui)
 *
 * The design is docs/plans/2026-11-07-glass-mail-design.md. The ui folder holds `glass.json`, `icon/coin.svg`
 * and `fonts/`; the instance's email theme is `<ui>/../mail/index.ts`. This writes, to `<ui>/public/mail/`:
 *
 * - `smoke.jpg`: 1200 by 360 (600 by 180 at 2x). The field's wide layers in the `page` recipe's colors and
 *   opacities, each an element masked by the haze engine/ui/glass/haze.ts draws (`drawHaze`, the one definition of
 *   how a layer is drawn: its source is handed to the page, never copied), over the ground, as Smoke.tsx composites
 *   them (a layer at opacity 0 draws nothing, so none is placed). The field is drawn at the story's 1440 by 900,
 *   shrunk to the image's width, so the image is the top of the field; the layers lit from the top stand under the top
 *   light's envelope (`smoke.field.lights`), as Smoke.tsx stands them. A linear fade to the ground covers the lower 60%.
 *   The JPEG quality is the highest, from 90 down, that keeps the file at or under 60KB;
 * - `cut-panel.png` and `cut-button.png`: 24 by 24 (12 at 2x), every pixel opaque. The panel's corner is the
 *   cut-away triangle in the ground over `--kb-glass-field`, with the diagonal edge in `--kb-glass-neon`, top
 *   right; the button's is the ground over `--kb-glass-neon`, bottom right;
 * - `coin.png`: 80 by 80, `icon/coin.svg` drawn on the ground, opaque;
 * - `fonts/`: the fonts the email theme names (the basenames of its `fonts[].url`s), copied byte for byte
 *   from `<ui>/fonts/`, and `OFL.txt` beside them, since the SIL Open Font License asks that its text go with every
 *   copy of the fonts. Reading the theme keeps this tool free of any instance's list;
 *
 * and `<ui>/../mail/assets.json`, the SHA-256 of each output and of each source (tools/mail-assets.mjs's
 * `sourceSlices` as canonical JSON, the coin vector and each font), keys sorted, which tools/check-mail.mjs
 * reads against the committed files. The record holds the inputs that come from the glass, the ones a
 * change to the instance's look would move. The bake's own constants here (the fade's 40%, the corner's
 * geometry and edge width) are not hashed: a change to them is a change to this tool, made with a re-bake
 * in the same commit, and the record then reads the new outputs.
 *
 * It is run by hand, never by the build: it draws in Chromium, and the build has no browser
 * (tools/build.mjs, OUTSIDE_THE_BUILD). It uses the Chromium the environment provides and never downloads
 * one. Node reads haze.ts and the theme directly (type stripping), and the page is handed `drawHaze`'s source and its three
 * neighbors' (the shaders and `hazeUniforms`). A rerun on unchanged sources writes the
 * same files when Chromium draws the same pixels; another version may draw them a shade apart, which rewrites
 * the outputs and the record with no source changed. That is allowed: the check reads the record against the
 * files. It names no instance.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { COIN, CORNER, SMOKE, sha256, sorted, sourceSlices, glassColor } from './mail-assets.mjs';

const DPR = 2;

/** The field the email's smoke is the top of: the board's size, drawn at the image's pixel ratio and shrunk to its width. */
const FIELD = { width: 1440, height: 900 };

/** The top light's envelope across the width as a CSS mask: engine/ui/glass/base.css's `.kb-smoke-top`, with the light's numbers in place. */
function envelope({ at, spread }) {
  const stops = [[-2, 0.018], [-1.5, 0.105], [-1, 0.37], [-0.5, 0.78], [0, 1], [0.5, 0.78], [1, 0.37], [1.5, 0.105], [2, 0.018]]
    .map(([d, a]) => `rgb(0 0 0 / ${a}) ${((at + d * spread) * 100).toFixed(3)}%`);
  return `linear-gradient(to right, transparent ${((at - 2 * spread) * 100).toFixed(3)}%, ${stops.join(', ')}, transparent ${((at + 2 * spread) * 100).toFixed(3)}%)`;
}

/** The smoke's page: the wide layers over the ground, each masked by its haze, the foot faded to the ground. The masks are set by `drawSmoke`. */
function smokeHtml({ layers, colors, ground, lights }) {
  const w = SMOKE.width / DPR;
  const h = SMOKE.height / DPR;
  const fieldH = (FIELD.height / FIELD.width) * w;
  const place = `position:absolute;left:0;top:0;width:${w}px;height:${fieldH}px`;
  const divs = layers.map((layer, i) => ({ layer, c: colors[i], i })).filter(({ c }) => c && c.opacity).map(({ layer, c, i }) => {
    const div = `<div class="haze" data-layer="${i}" style="${place};background-color:${c.color};opacity:${c.opacity};-webkit-mask-size:100% 100%;mask-size:100% 100%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat"></div>`;
    return { top: layer.lit === 'top', div };
  });
  const mask = envelope(lights.top);
  const body = `<div style="${place};-webkit-mask-image:${mask};mask-image:${mask};-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat">${divs.filter((d) => d.top).map((d) => d.div).join('')}</div>${divs.filter((d) => !d.top).map((d) => d.div).join('')}`;
  return `<!doctype html><html><body style="margin:0"><div id="b" style="position:relative;width:${w}px;height:${h}px;background:${ground};overflow:hidden">${body}<div style="position:absolute;inset:0;background:linear-gradient(to bottom, transparent 40%, ${ground} 100%)"></div></div></body></html>`;
}

/** The smoke at the highest JPEG quality that fits. */
async function drawSmoke(browser, input) {
  const page = await browser.newPage({ deviceScaleFactor: DPR, viewport: { width: SMOKE.width / DPR, height: SMOKE.height / DPR } });
  try {
    await page.setContent(smokeHtml(input));
    /*
     * Each layer is drawn in the page by the engine's own `drawHaze`, whose source is handed over with the two shaders and `hazeUniforms`
     * (it is written with no import and no closure over anything else), to a canvas at the image's pixels, and kept as the layer's mask.
     * The masks are then decoded, and two frames let them paint: a screenshot taken before is a smoke without its clouds that still fits the
     * size, and a fixed sleep would race a slow machine.
     */
    const source = `const HAZE_FRAGMENT = ${JSON.stringify(input.haze.HAZE_FRAGMENT)};\nconst HAZE_VERTEX = ${JSON.stringify(input.haze.HAZE_VERTEX)};\n${input.haze.hazeUniforms.toString()}\n${input.haze.drawHaze.toString()}\nreturn drawHaze;`;
    await page.evaluate(async ({ source, layers, field, ratio }) => {
      const drawHaze = new Function(source)();
      const size = { width: field.width, height: field.height };
      const pixels = { width: Math.round(field.width * ratio), height: Math.round(field.height * ratio) };
      const els = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('#b .haze')]);
      for (const el of els) {
        const canvas = document.createElement('canvas');
        drawHaze(canvas, layers[Number(el.dataset.layer)], size, pixels);
        const url = canvas.toDataURL('image/png');
        el.style.webkitMaskImage = `url(${url})`;
        el.style.maskImage = `url(${url})`;
        await new Promise((ok, no) => { const i = new Image(); i.onload = ok; i.onerror = () => no(new Error('a haze mask did not decode')); i.src = url; });
        /* As `rasterize` does: the context is lost once the PNG is made, so the bake holds no more contexts than one. */
        canvas.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext();
        canvas.width = canvas.height = 0;
      }
      if (els.length === 0) throw new Error('found no layers to draw');
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, { source, layers: input.layers, field: FIELD, ratio: (SMOKE.width / FIELD.width) });
    for (let quality = 90; quality >= 30; quality -= 2) {
      const jpg = await page.locator('#b').screenshot({ type: 'jpeg', quality });
      if (jpg.length <= SMOKE.maxBytes) return jpg;
    }
    throw new Error(`smoke.jpg does not fit ${SMOKE.maxBytes} bytes even at quality 30`);
  } finally {
    await page.close();
  }
}

/** A corner: 12 CSS pixels at 2x, the cut-away triangle in the ground over `fill`, the edge along the diagonal when `edge`. */
async function drawCorner(browser, { fill, ground, edge, where }) {
  const s = CORNER / DPR;
  const page = await browser.newPage({ deviceScaleFactor: DPR, viewport: { width: s, height: s } });
  try {
    const top = where === 'top-right';
    const pts = top ? `0,0 ${s},${s} ${s},0` : `${s},0 ${s},${s} 0,${s}`;
    const line = top ? `M0 0.5 L${s - 0.5} ${s}` : `M${s} 0.5 L0.5 ${s}`;
    await page.setContent(`<body style="margin:0"><svg id="s" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" style="display:block;background:${fill}"><polygon points="${pts}" fill="${ground}"/>${edge ? `<path d="${line}" stroke="${edge}" stroke-width="1.4" fill="none"/>` : ''}</svg></body>`);
    return await page.locator('#s').screenshot({ type: 'png' });
  } finally {
    await page.close();
  }
}

/** The vector on the ground, at 80 pixels. */
async function drawCoin(browser, svg, ground) {
  const page = await browser.newPage({ deviceScaleFactor: 1, viewport: { width: COIN, height: COIN } });
  try {
    await page.setContent(`<body style="margin:0;background:${ground}"><img id="i" style="display:block;width:${COIN}px;height:${COIN}px" src="data:image/svg+xml;base64,${svg.toString('base64')}"></body>`);
    await page.locator('#i').evaluate((img) => /** @type {HTMLImageElement} */ (img).decode());
    return await page.locator('#i').screenshot({ type: 'png' });
  } finally {
    await page.close();
  }
}

async function main() {
  const [ui] = process.argv.slice(2);
  if (!ui) {
    console.error('usage: node tools/make-mail-assets.mjs <instance ui folder>');
    process.exit(2);
  }
  const need = (f) => {
    if (!fs.existsSync(f)) throw new Error(`${f} is missing`);
    return f;
  };
  const glass = JSON.parse(fs.readFileSync(need(path.join(ui, 'glass.json')), 'utf8'));
  const svg = fs.readFileSync(need(path.join(ui, 'icon', 'coin.svg')));
  const mailDir = path.join(ui, '..', 'mail');
  const theme = (await import(pathToFileURL(path.resolve(need(path.join(mailDir, 'index.ts')))).href)).mailTheme;
  const fontFiles = [...new Set(theme.fonts.map((f) => path.posix.basename(new URL(f.url).pathname)))].sort();
  const haze = await import(pathToFileURL(path.resolve('engine/ui/glass/haze.ts')).href);

  const slices = sourceSlices(glass);
  const [ground, field, neon] = ['--kb-glass-ground', '--kb-glass-field', '--kb-glass-neon'].map((t) => glassColor(glass, t));
  const layers = glass.smoke.field.layers;
  const colors = glass.smoke.recipes.page.colors;

  const browser = await chromium.launch();
  let smoke, panel, button, coin;
  try {
    smoke = await drawSmoke(browser, { layers, colors, ground, lights: glass.smoke.field.lights, haze });
    panel = await drawCorner(browser, { fill: field, ground, edge: neon, where: 'top-right' });
    button = await drawCorner(browser, { fill: neon, ground, edge: null, where: 'bottom-right' });
    coin = await drawCoin(browser, svg, ground);
    console.log(`  drawn in Chromium ${browser.version()}`);
  } finally {
    await browser.close();
  }

  const out = path.join(ui, 'public', 'mail');
  fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
  const images = { 'smoke.jpg': smoke, 'cut-panel.png': panel, 'cut-button.png': button, 'coin.png': coin };
  const outputs = {};
  const sources = {};
  for (const [name, bytes] of Object.entries(images)) {
    fs.writeFileSync(path.join(out, name), bytes);
    outputs[name] = sha256(bytes);
  }
  for (const f of [...fontFiles, 'OFL.txt']) {
    const bytes = fs.readFileSync(need(path.join(ui, 'fonts', f)));
    fs.writeFileSync(path.join(out, 'fonts', f), bytes);
    outputs[`fonts/${f}`] = sha256(bytes);
    sources[`fonts/${f}`] = sha256(bytes);
  }
  for (const [name, text] of Object.entries(slices)) sources[name] = sha256(Buffer.from(text));
  sources['icon/coin.svg'] = sha256(svg);
  const recordText = Buffer.from(JSON.stringify({ outputs: sorted(outputs), sources: sorted(sources) }, null, 2) + '\n');
  const recordFile = path.join(mailDir, 'assets.json');
  fs.writeFileSync(recordFile, recordText);
  for (const [name, bytes] of Object.entries(images)) console.log(`  wrote ${path.join(out, name)} (${bytes.length} bytes)`);
  console.log(`  copied ${fontFiles.length} fonts and their OFL.txt to ${path.join(out, 'fonts')}`);
  console.log(`  wrote ${recordFile} (${recordText.length} bytes)`);
}

try {
  await main();
} catch (e) {
  console.error(`  make-mail-assets: ${e.message}`);
  process.exit(1);
}
