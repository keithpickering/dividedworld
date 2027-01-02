/**
 * The picture of a post (docs/plans/2027-01-01-deplatformer-plan.md, Task 5; instances/divided-world/ui/deplatformer/picture.ts) in a real browser, on the built site under its own policy (web/headers.ts): a full
 * post of the boards fixture is pictured, looks as the row does, is given to WebGL with no error and reports no violation. Nothing in the app imports the picture yet, so it is bundled here and brought in with
 * `page.evaluate`, which the policy does not hold to (a script tag it would). Its sheets, fetches and canvases are the builder's tests (picture.test.ts).
 */
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { effectsLoaded, settled } from './settled.ts';
import type * as Module from '../instances/divided-world/ui/deplatformer/picture.ts';

const PICTURE = `${buildSync({
  entryPoints: [fileURLToPath(new URL('../instances/divided-world/ui/deplatformer/picture.ts', import.meta.url))],
  bundle: true, write: false, format: 'iife', globalName: 'kbPicture',
}).outputFiles[0]!.text};globalThis.kbPicture = kbPicture;`;

type Picturing = typeof globalThis & { kbPicture: typeof Module; kbViolations: string[] };

/* A post of the gear board: an avatar with a hat on it, trophies, a group bar, its words and its buttons. Whoops!'s codeword board: a canvas of ink over its words. */
const GEAR = 'boards-01-postbit-gear--gear-and-trophies';
const INKED = 'boards-01-whoops-codeword--inked';

test.use({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });

/** Opens a story and brings in the picture, with the policy's violations gathered. */
async function open(page: Page, story: string, index: number, effect?: string): Promise<string[]> {
  const said: string[] = [];
  page.on('console', (m) => { if (/content security policy/iu.test(m.text())) said.push(m.text()); });
  page.on('pageerror', (e) => said.push(e.message));
  await page.goto(`/?fixture=boards&story=${story}`);
  const row = page.locator('[data-kb-post-row]').nth(index);
  await row.scrollIntoViewIfNeeded();
  /* The row's pictures and faces are in before it is pictured and compared with. */
  await page.waitForFunction((i) => [...document.querySelectorAll('[data-kb-post-row]')[i]!.querySelectorAll('img')].every((img) => img.complete), index);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  /* A card's effect is drawn once its code and its pictures are in. */
  if (effect) await effectsLoaded(page, effect);
  await settled(page, { smoke: false });
  await page.evaluate(PICTURE);
  await page.evaluate(() => {
    const w = globalThis as Picturing;
    w.kbViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => w.kbViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return said;
}

/** The picture of row `index`, what WebGL says of it, and its pixels. */
async function pictured(page: Page, index: number) {
  return page.evaluate(async (i) => {
    const row = document.querySelectorAll<HTMLElement>('[data-kb-post-row]')[i]!;
    const picture = await (globalThis as Picturing).kbPicture.pictureOf(row);
    if (!picture) return null;
    const gl = document.createElement('canvas').getContext('webgl')!;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture.canvas);
    const error = gl.getError();
    const rect = row.getBoundingClientRect();
    return {
      w: picture.w, h: picture.h, scale: picture.scale, width: picture.canvas.width, height: picture.canvas.height, error, rect: { w: rect.width, h: rect.height },
      url: picture.canvas.toDataURL(), violations: (globalThis as Picturing).kbViolations,
    };
  }, index);
}

const png = (url: string) => PNG.sync.read(Buffer.from(url.split(',')[1]!, 'base64'));

/**
 * The share of 8 by 8 blocks (in device px) whose mean color differs between two pictures of a row, at the best of the few px the one may lie from the other: the row stands at a whole device pixel or between two,
 * which the screenshot keeps and the picture (which starts at the row's corner) does not. A lost style, a missing picture or a wrong face moves a block's mean a lot, and no shift of a few px mends it.
 */
const apart = (a: PNG, b: PNG): number => Math.min(...[-3, -2, -1, 0, 1, 2, 3].map((dy) => apartBy(a, b, dy)));

function apartBy(a: PNG, b: PNG, dy: number): number {
  const w = Math.min(a.width, b.width), h = Math.min(a.height, b.height);
  let blocks = 0, differing = 0;
  for (let y = 8; y + 16 <= h; y += 8) {
    for (let x = 0; x + 8 <= w; x += 8) {
      let diff = 0;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) sum += a.data[((y + v) * a.width + x + u) * 4 + c]! - b.data[((y + v + dy) * b.width + x + u) * 4 + c]!;
        diff += Math.abs(sum / 64);
      }
      blocks++;
      if (diff > 36) differing++;
    }
  }
  return differing / blocks;
}

/** The px across which the color jumps: a glyph, a rule and an icon's edge each make many, so a picture that lost its words, its pictures or its borders has fewer, wherever on a pixel each one stands. */
function edges(a: PNG): number {
  let n = 0;
  for (let i = 0; i + 4 < a.data.length; i += 4) if (Math.abs(a.data[i]! - a.data[i + 4]!) + Math.abs(a.data[i + 1]! - a.data[i + 5]!) + Math.abs(a.data[i + 2]! - a.data[i + 6]!) > 90) n++;
  return n;
}

for (const { name, story, index, width, dark, effect } of [
  { name: 'a full post', story: GEAR, index: 0, width: 1000, dark: false },
  { name: 'a full post on a phone in the dark', story: GEAR, index: 0, width: 390, dark: true },
  { name: 'a post under ink', story: INKED, index: 1, width: 1000, dark: false, effect: '.kb-whoops[data-kb-pictures="1"]' },
]) {
  test(`${name} is pictured as it stands, and WebGL takes it`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' });
    const said = await open(page, story, index, effect);
    const shot = PNG.sync.read(await page.locator('[data-kb-post-row]').nth(index).screenshot({ scale: 'device' }));
    const made = await pictured(page, index);
    expect(made).not.toBeNull();
    const { w, h, scale, url } = made!;
    /* The row's own size, twice over: a layout size is a whole number and a box's may not be. */
    expect(Math.abs(w - made!.rect.w)).toBeLessThan(1);
    expect(Math.abs(h - made!.rect.h)).toBeLessThan(1);
    expect(scale).toBe(2);
    expect([made!.width, made!.height]).toEqual([Math.round(w * 2), Math.round(h * 2)]);
    expect(made!.error).toBe(0);
    const picture = png(url);
    await info.attach('picture', { body: PNG.sync.write(picture), contentType: 'image/png' });
    await info.attach('row', { body: PNG.sync.write(shot), contentType: 'image/png' });
    /* Not blank: a picture of one color would have one. */
    const colors = new Set<number>();
    for (let i = 0; i < picture.data.length; i += 4 * 97) colors.add(picture.data.readUInt32BE(i));
    expect(colors.size).toBeGreaterThan(8);
    expect(apart(picture, shot)).toBeLessThan(0.04);
    expect(edges(picture) / edges(shot)).toBeGreaterThan(0.92);
    expect(edges(picture) / edges(shot)).toBeLessThan(1.08);
    expect(made!.violations).toEqual([]);
    expect(said).toEqual([]);
  });
}
