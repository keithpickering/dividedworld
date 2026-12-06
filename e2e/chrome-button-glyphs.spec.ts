import { expect, test } from '@playwright/test';
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { GlyphName } from '../engine/ui/button/glyphs.tsx';

/**
 * Every button glyph's ink, measured in a real browser: each SVG is rasterized at 10 pixels to the viewBox unit (alpha over 100 is ink).
 * Its center must be (8, 8) within half a unit on each axis, by the box of its ink (strokes and caps included), or, for the glyphs in
 * WEIGHT_CENTERED, by the weight of its ink. Drawn at the default glyph size, no ink may reach past RING_REACH of the disc's width from
 * its center, so it cannot touch a disc's ring.
 */
const SCALE = 10;
const CENTER_TOLERANCE = 0.5;
/** The default `--kb-button-glyph-size` (engine/ui/tokens.css): the glyph's box as a share of the disc's width. */
const GLYPH_SIZE = 0.8;
/**
 * The most of the disc's width, from its center, that any ink may reach (measured to each pixel's far corner). A round disc's ring sits at
 * 0.5, and 0.45 keeps about a pixel clear of it on the discs the themes draw.
 */
const RING_REACH = 0.45;
/** Glyphs centered by the alpha-weighted mean of every painted pixel (alpha over 0) rather than by the box of their ink. */
const WEIGHT_CENTERED: readonly GlyphName[] = ['play'];

test('each glyph\'s ink is centered on (8, 8) and stays inside the disc\'s ring', async ({ page }) => {
  await page.setContent('<canvas id="c" width="160" height="160"></canvas>');
  // Playwright's own JSX transform makes plain objects, not React elements, so the glyphs are bundled with the real one and rendered in Node.
  const out = await build({ entryPoints: ['engine/ui/button/glyphs.tsx'], bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime'] });
  const file = join(mkdtempSync(join(process.cwd(), 'test-results', 'kb-glyphs-')), 'glyphs.mjs');
  writeFileSync(file, out.outputFiles[0]!.text);
  const { GLYPHS, GLYPH_NAMES } = (await import(pathToFileURL(file).href)) as typeof import('../engine/ui/button/glyphs.tsx');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const svgs = Object.fromEntries(GLYPH_NAMES.map((n) => [n, renderToStaticMarkup(GLYPHS[n] as never).replace(/currentColor/g, '#000').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/ (width|height)="100%"/g, '').replace('<svg ', '<svg width="160" height="160" ')]));
  const boxes = await page.evaluate(async ({ svgs, scale }) => {
    const canvas = document.getElementById('c') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const out: Record<string, { x0: number; x1: number; y0: number; y1: number; reach: number; wx: number; wy: number }> = {};
    for (const [name, svg] of Object.entries(svgs)) {
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await img.decode();
      ctx.clearRect(0, 0, 160, 160);
      ctx.drawImage(img, 0, 0, 160, 160);
      const { data } = ctx.getImageData(0, 0, 160, 160);
      let x0 = 160, x1 = -1, y0 = 160, y1 = -1, far = 0, sa = 0, sx = 0, sy = 0;
      for (let y = 0; y < 160; y++) for (let x = 0; x < 160; x++) {
        const a = data[(y * 160 + x) * 4 + 3]!;
        if (a > 0) { sa += a; sx += a * (x + 0.5); sy += a * (y + 0.5); }
        if (a > 100) {
          x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
          far = Math.max(far, Math.hypot(Math.max(Math.abs(x - 80), Math.abs(x + 1 - 80)), Math.max(Math.abs(y - 80), Math.abs(y + 1 - 80))));
        }
      }
      out[name] = { x0: x0 / scale, x1: x1 / scale, y0: y0 / scale, y1: y1 / scale, reach: far / scale, wx: sa ? sx / sa / scale : -1, wy: sa ? sy / sa / scale : -1 };
    }
    return out;
  }, { svgs, scale: SCALE });
  const bad: string[] = [];
  for (const n of GLYPH_NAMES) {
    const b = boxes[n]!;
    const reach = (b.reach * GLYPH_SIZE) / 16;
    if (b.x1 < 0) { bad.push(`${n}: no ink`); continue; }
    if (WEIGHT_CENTERED.includes(n)) {
      if (Math.abs(b.wx - 8) > CENTER_TOLERANCE || Math.abs(b.wy - 8) > CENTER_TOLERANCE) bad.push(`off center by weight: ${n}: weight center (${b.wx}, ${b.wy})`);
    } else {
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      if (Math.abs(cx - 8) > CENTER_TOLERANCE || Math.abs(cy - 8) > CENTER_TOLERANCE) {
        bad.push(`off center: ${n}: ink x ${b.x0}..${b.x1}, y ${b.y0}..${b.y1}, center (${cx}, ${cy})`);
        continue;
      }
    }
    if (reach > RING_REACH) bad.push(`past the ring: ${n}: reach ${reach.toFixed(3)} of the disc's width, over ${RING_REACH}`);
  }
  expect(bad).toEqual([]);
});
