import { expect, test } from '@playwright/test';
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Every button glyph's ink, measured in a real browser: each SVG is rasterized at 10 pixels to the viewBox unit, and the box of the
 * pixels it painted (strokes and caps included) is read back. Its center must be (8, 8) within half a unit on each axis, so the drawing
 * sits in the middle of its disc, and it must keep 1.5 units clear of the viewBox's edge, so it cannot touch a disc's ring.
 */
const SCALE = 10;
const CENTER_TOLERANCE = 0.5;
const MARGIN = 1.5;

test('each glyph\'s ink is centered on (8, 8) and clear of the edge', async ({ page }) => {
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
    const out: Record<string, { x0: number; x1: number; y0: number; y1: number }> = {};
    for (const [name, svg] of Object.entries(svgs)) {
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await img.decode();
      ctx.clearRect(0, 0, 160, 160);
      ctx.drawImage(img, 0, 0, 160, 160);
      const { data } = ctx.getImageData(0, 0, 160, 160);
      let x0 = 160, x1 = -1, y0 = 160, y1 = -1;
      for (let y = 0; y < 160; y++) for (let x = 0; x < 160; x++) {
        if (data[(y * 160 + x) * 4 + 3]! > 100) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
      }
      out[name] = { x0: x0 / scale, x1: x1 / scale, y0: y0 / scale, y1: y1 / scale };
    }
    return out;
  }, { svgs, scale: SCALE });
  const bad: string[] = [];
  for (const n of GLYPH_NAMES) {
    const b = boxes[n]!;
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const note = `${n}: ink x ${b.x0}..${b.x1}, y ${b.y0}..${b.y1}, center (${cx}, ${cy})`;
    if (b.x1 < 0 || Math.abs(cx - 8) > CENTER_TOLERANCE || Math.abs(cy - 8) > CENTER_TOLERANCE) bad.push(`off center: ${note}`);
    else if (b.x0 < MARGIN || b.y0 < MARGIN || b.x1 > 16 - MARGIN || b.y1 > 16 - MARGIN) bad.push(`too close to the edge: ${note}`);
  }
  expect(bad).toEqual([]);
});
