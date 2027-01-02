import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { MOVING, readMoving } from '../engine/rules/moving-avatar.ts';
import { webpChunks, webpProblem, webpSize } from '../engine/ui/profile-edit/webp.ts';

/* On the glass a character's Edit profile is in its panel, chosen by its card (the Roster board); before, its table row. */
async function pipewrench(page: Page) {
  await page.getByRole('tablist', { name: /^Roster, /u }).getByRole('tab', { name: /^Pipewrench/u }).click();
  await page.getByRole('tabpanel', { name: 'Pipewrench' }).getByRole('link', { name: 'Edit profile' }).click();
  /* The profile editor loads on first use (web/src/App.tsx): a test reaches for its file input once the screen has landed. */
  await expect(page.locator('input[type="file"]')).toBeAttached();
}

/* Safari's canvas gives a PNG when asked for a WebP; a page can be made to do the same. */
const PNG_ONLY = () => {
  const real = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback, type?: string, q?: number) {
    return real.call(this, cb, type === 'image/webp' ? 'image/png' : type, q);
  };
};

for (const fallback of [false, true]) {
test(`cuts and re-encodes an avatar in the browser, and the files carry no metadata chunk${fallback ? ' (a canvas that gives only PNG: the WebAssembly encoder writes the WebP)' : ''}`, async ({ page }) => {
  const wasm: string[] = [];
  if (fallback) await page.addInitScript(PNG_ONLY);
  page.on('response', (r) => { if (r.url().endsWith('.wasm')) wasm.push(r.url()); });
  await page.goto('/characters');
  await pipewrench(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Edit Pipewrench' })).toBeVisible();

  /* A picture the player owns: 600 by 1500, drawn here, handed to the file input. */
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 1500;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 600, 1500);
    grad.addColorStop(0, '#e33');
    grad.addColorStop(1, '#33e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 600, 1500);
    ctx.fillStyle = '#fff';
    ctx.fillRect(200, 100, 200, 200);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const files = new DataTransfer();
    files.items.add(new File([blob], 'me.png', { type: 'image/png' }));
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByRole('group', { name: 'Portrait frame' })).toBeVisible();
  await expect(page.getByText(/Portrait: 600 by 1200 pixels/u)).toBeVisible();

  /* Move the square a little with the keyboard, then save. */
  await page.getByRole('group', { name: 'Square frame' }).focus();
  await page.keyboard.press('ArrowDown');
  await page.getByRole('button', { name: 'Save the avatar' }).click();
  await expect(page.getByText('Avatar saved.')).toBeVisible();

  const sent = await page.evaluate(() => (globalThis as unknown as { __kbAvatars: { square: number[]; portrait: number[]; keys: string[] }[] }).__kbAvatars.at(-1)!);
  /* The WebAssembly encoder is fetched only where the canvas could not write WebP. */
  expect(wasm.length > 0).toBe(fallback);
  expect(sent.keys.sort()).toEqual(['character', 'portrait', 'portraitFrame', 'square', 'squareFrame']);
  const square = Uint8Array.from(sent.square);
  const portrait = Uint8Array.from(sent.portrait);
  for (const file of [square, portrait]) {
    expect(webpProblem(file)).toBeNull();
    const read = webpChunks(file);
    expect(read.ok).toBe(true);
    const kinds = read.ok ? read.chunks.map((c) => c.kind) : [];
    expect(kinds).not.toContain('EXIF');
    expect(kinds).not.toContain('XMP ');
    expect(kinds).not.toContain('ICCP');
  }
  expect(webpSize(square)).toEqual({ width: 256, height: 256 });
  const p = webpSize(portrait)!;
  expect(p.width).toBeGreaterThanOrEqual(256);
  expect(p.width).toBeLessThanOrEqual(512);
  expect(p.height).toBeGreaterThanOrEqual(p.width);
  expect(p.height).toBeLessThanOrEqual(2 * p.width);
  expect(square.length).toBeLessThanOrEqual(100_000);
  expect(portrait.length).toBeLessThanOrEqual(400_000);
});
}

/* A 48 megapixel photo is opened shrunk, not whole, and an avatar is still cut from it. */
test('opens a 48 megapixel photo at a longest side of 4096 and cuts an avatar from it', async ({ page }) => {
  await page.goto('/characters');
  await pipewrench(page);
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 8000;
    canvas.height = 6000;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 8000, 6000);
    grad.addColorStop(0, '#e33');
    grad.addColorStop(1, '#33e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 8000, 6000);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.8));
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const files = new DataTransfer();
    files.items.add(new File([blob], 'big.jpg', { type: 'image/jpeg' }));
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByRole('group', { name: 'Portrait frame' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Portrait: 3072 by 3072 pixels/u)).toBeVisible();
  await page.getByRole('button', { name: 'Save the avatar' }).click();
  await expect(page.getByText('Avatar saved.')).toBeVisible();
});

/* What the cropper shows is the shrunk picture too: the stage image is never the 48 megapixel original. */
test('shows the shrunk picture, not the original, in the stage', async ({ page }) => {
  await page.goto('/characters');
  await pipewrench(page);
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 8000;
    canvas.height = 6000;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#4a8';
    ctx.fillRect(0, 0, 8000, 6000);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.8));
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const files = new DataTransfer();
    files.items.add(new File([blob], 'big.jpg', { type: 'image/jpeg' }));
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByRole('group', { name: 'Portrait frame' })).toBeVisible({ timeout: 15_000 });
  const stage = page.locator('img[src^="blob:"]').first();
  await expect(stage).toBeVisible();
  await expect.poll(() => stage.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await stage.evaluate((img: HTMLImageElement) => Math.max(img.naturalWidth, img.naturalHeight))).toBeLessThanOrEqual(4096);
});

/* A browser that ignores resizeWidth/resizeHeight would hand back the whole 48 megapixel bitmap, allocated before anything can check its size.
   So the page asks once, on a tiny generated picture, whether the options are honored, and never gives such a browser the player's photo. */
test('a browser whose createImageBitmap ignores the resize is never handed the photo, and the canvas path opens it at no more than 4096', async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.createImageBitmap.bind(window) as (...a: unknown[]) => Promise<ImageBitmap>;
    const asked: string[] = [];
    (window as unknown as { __bitmapAsked: string[] }).__bitmapAsked = asked;
    (window as unknown as { createImageBitmap: unknown }).createImageBitmap = (image: unknown, options?: { imageOrientation?: string }) => {
      asked.push(image instanceof Blob ? image.type : 'other');
      return real(image, { imageOrientation: options?.imageOrientation });
    };
  });
  await page.goto('/characters');
  await pipewrench(page);
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 8000;
    canvas.height = 6000;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#4a8';
    ctx.fillRect(0, 0, 8000, 6000);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.8));
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const files = new DataTransfer();
    files.items.add(new File([blob], 'big.jpg', { type: 'image/jpeg' }));
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByRole('group', { name: 'Portrait frame' })).toBeVisible({ timeout: 15_000 });
  const stage = page.locator('img[src^="blob:"]').first();
  await expect.poll(() => stage.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await stage.evaluate((img: HTMLImageElement) => Math.max(img.naturalWidth, img.naturalHeight))).toBeLessThanOrEqual(4096);
  const asked = await page.evaluate(() => (window as unknown as { __bitmapAsked: string[] }).__bitmapAsked);
  expect(asked, 'the page probed the browser once, on a generated picture').toContain('image/png');
  expect(asked, 'and never gave it the player\'s photo').not.toContain('image/jpeg');
});

/* A phone's photo is stored turned and carries an EXIF orientation; the picture opens as it is meant to be seen. */
for (const orientation of [6, 8]) {
  test(`opens a large JPEG with EXIF orientation ${orientation} at its oriented size, and the frames match it`, async ({ page }) => {
    await page.goto('/characters');
    await pipewrench(page);
    await page.evaluate(async (o) => {
      const canvas = document.createElement('canvas');
      canvas.width = 6000;
      canvas.height = 4500;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#a48';
      ctx.fillRect(0, 0, 6000, 4500);
      const jpeg = new Uint8Array(await (await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.8))).arrayBuffer());
      /* An APP1 EXIF segment holding one tag, Orientation, right after the start of image. */
      const exif = [0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0];
      const withExif = new Uint8Array([...jpeg.subarray(0, 2), ...exif, ...jpeg.subarray(2)]);
      const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
      const files = new DataTransfer();
      files.items.add(new File([withExif], 'phone.jpg', { type: 'image/jpeg' }));
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, orientation);
    await expect(page.getByRole('group', { name: 'Portrait frame' })).toBeVisible({ timeout: 15_000 });
    /* 6000 by 4500 turned a quarter is 4500 by 6000, shrunk to 3072 by 4096; its whole is a portrait of that shape. */
    await expect(page.getByText(/Portrait: 3072 by 4096 pixels/u)).toBeVisible();
    await page.getByRole('button', { name: 'Save the avatar' }).click();
    await expect(page.getByText('Avatar saved.')).toBeVisible();
  });
}

/* A square or a wide picture's portrait starts filled by its square, edge to edge, and so does any portrait dragged to a square. */
test('the portrait\'s corner is the one picked up where the square fills it, and follows a drag to a square, past it and out again; a drag inside moves the two together', async ({ page }) => {
  await page.goto('/characters');
  await pipewrench(page);
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 1000;
    canvas.getContext('2d')!.fillRect(0, 0, 1000, 1000);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const files = new DataTransfer();
    files.items.add(new File([blob], 'me.png', { type: 'image/png' }));
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const frame = page.getByRole('group', { name: 'Portrait frame' });
  await expect(frame).toBeVisible();
  await page.locator('.kb-crop-stage').evaluate((stage) => stage.scrollIntoView({ block: 'center' }));
  const box = async () => (await frame.boundingBox())!;
  const start = await box();
  const [side, x, y] = [start.width, start.x + start.width - 2, start.y + start.height - 2];
  /** The pointer held so that the frame asked for is this many times the picture's sides. */
  const drag = (w: number, h: number) => page.mouse.move(x - side * (1 - w), y - side * (1 - h), { steps: 12 });
  const sides = async () => { const b = await box(); return [Math.round((b.width / side) * 100), Math.round((b.height / side) * 100)]; };
  await page.mouse.move(x, y);
  await page.mouse.down();
  await drag(0.6, 0.9);
  await expect.poll(sides).toEqual([60, 90]);
  await drag(0.6, 0.61);
  await expect.poll(async () => { const b = await box(); return Math.abs(b.width - b.height) < 0.1; }).toBe(true);
  await drag(0.6, 0.4);
  await expect.poll(sides).toEqual([50, 50]);
  await page.mouse.up();
  /* Its square fills it, and a drag inside moves both. */
  await page.mouse.move(start.x + side * 0.25, start.y + side * 0.25);
  await page.mouse.down();
  await page.mouse.move(start.x + side * 0.45, start.y + side * 0.35, { steps: 12 });
  await page.mouse.up();
  const place = async (name: string) => { const b = (await page.getByRole('group', { name }).boundingBox())!; return [Math.round(((b.x - start.x) / side) * 100), Math.round(((b.y - start.y) / side) * 100)]; };
  await expect.poll(() => place('Portrait frame')).toEqual([20, 10]);
  await expect.poll(() => place('Square frame')).toEqual([20, 10]);
  /* Let go at a square, and picked up again by the same corner. */
  const again = await box();
  await page.mouse.move(again.x + again.width - 2, again.y + again.height - 2);
  await page.mouse.down();
  await page.mouse.move(again.x + again.width - 2, again.y + again.height - 2 + side * 0.3, { steps: 12 });
  await page.mouse.up();
  await expect.poll(sides).toEqual([50, 80]);
  await expect(page.getByRole('button', { name: 'Save the avatar' })).toBeEnabled();
});

/* ---- Moving avatars (docs/plans/2027-01-01-moving-avatars-design.md): a GIF built here, through the real cropper. ---- */

/** Transparent, red, green, blue, yellow. */
const PALETTE = [[0, 0, 0], [220, 0, 0], [0, 200, 0], [0, 0, 220], [230, 230, 0]];
interface GifFrame { x: number; y: number; w: number; h: number; disposal: number; ms: number; at: (x: number, y: number) => number }

/** A GIF's LZW without compression: codes stay 9 bits, the table cleared before it could need more. */
function lzw(pixels: number[]): number[] {
  const codes = [256];
  pixels.forEach((p, i) => { codes.push(p); if (i % 250 === 249) codes.push(256); });
  codes.push(257);
  const bytes: number[] = [];
  let held = 0;
  let bits = 0;
  for (const code of codes) {
    held |= code << bits;
    bits += 9;
    while (bits >= 8) { bytes.push(held & 255); held >>= 8; bits -= 8; }
  }
  if (bits) bytes.push(held & 255);
  const blocks: number[] = [8];
  for (let i = 0; i < bytes.length; i += 255) {
    const block = bytes.slice(i, i + 255);
    blocks.push(block.length, ...block);
  }
  return [...blocks, 0];
}

function gifOf(width: number, height: number, frames: readonly GifFrame[]): Buffer {
  const u16 = (n: number) => [n & 255, n >> 8];
  const table = new Array<number>(768).fill(0);
  PALETTE.forEach((c, i) => table.splice(i * 3, 3, ...c));
  const out = [...Buffer.from('GIF89a'), ...u16(width), ...u16(height), 0xf7, 0, 0, ...table];
  for (const f of frames) {
    const pixels: number[] = [];
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) pixels.push(f.at(x, y));
    out.push(0x21, 0xf9, 4, (f.disposal << 2) | 1, ...u16(f.ms / 10), 0, 0);
    out.push(0x2c, ...u16(f.x), ...u16(f.y), ...u16(f.w), ...u16(f.h), 0);
    for (const byte of lzw(pixels)) out.push(byte);
  }
  out.push(0x3b);
  return Buffer.from(out);
}

const box = (x: number, y: number, color: number, disposal: number, ms = 100): GifFrame => ({ x, y, w: 80, h: 80, disposal, ms, at: () => color });
/* A red picture with a see-through corner, then boxes: one cleared after it shows, one put back, two that stay. */
const ANIMATED = gifOf(320, 480, [
  { x: 0, y: 0, w: 320, h: 480, disposal: 1, ms: 100, at: (x, y) => (x >= 240 && y >= 400 ? 0 : 1) },
  box(40, 40, 2, 2),
  box(200, 40, 3, 3, 200),
  box(40, 200, 4, 1),
  box(200, 200, 2, 1),
]);
const POINTS = [[80, 80], [240, 80], [80, 240], [240, 240], [160, 130], [300, 450]] as const;

/** Each frame of a picture as Chromium's ImageDecoder reads it: its size, its length, and the color at each point. */
function decoded(page: Page, bytes: number[], type: string, points: readonly (readonly [number, number])[]) {
  return page.evaluate(async ({ data, type: mime, at }) => {
    const decoder = new ImageDecoder({ data: new Uint8Array(data), type: mime });
    await decoder.tracks.ready;
    await decoder.completed;
    const frames: { width: number; height: number; ms: number; colors: number[][] }[] = [];
    for (let i = 0; i < decoder.tracks.selectedTrack!.frameCount; i++) {
      const { image } = await decoder.decode({ frameIndex: i });
      const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      frames.push({ width: image.displayWidth, height: image.displayHeight, ms: (image.duration ?? 0) / 1000, colors: at.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)) });
      image.close();
    }
    return frames;
  }, { data: bytes, type, at: points });
}

/** Every point of every frame is the source's color, or as see-through. */
function alike(made: Awaited<ReturnType<typeof decoded>>, source: Awaited<ReturnType<typeof decoded>>, points: readonly (readonly [number, number])[]) {
  made.forEach((frame, i) => frame.colors.forEach((color, p) => {
    const truth = source[i]!.colors[p]!;
    const off = truth[3] === 0 ? color[3]! : Math.max(...color.map((v, c) => Math.abs(v - truth[c]!)));
    expect(off, `frame ${i} at ${points[p]!.join(',')}: ${color.join()} for ${truth.join()}`).toBeLessThanOrEqual(60);
  }));
}

const choose = (page: Page, buffer: Buffer) => page.locator('input[type="file"]').setInputFiles({ name: 'me.gif', mimeType: 'image/gif', buffer });
interface Sent { square: number[]; portrait: number[] | null; moving: { square: number[]; portrait: number[] | null } | null; keys: string[] }
const lastSent = (page: Page) => page.evaluate(() => (globalThis as unknown as { __kbAvatars: Sent[] }).__kbAvatars.at(-1)!);

/** The moving file is one the server takes, and Chromium counts its frames. */
async function movingFrames(page: Page, file: number[], size: { width: number; height: number }, points: readonly (readonly [number, number])[] = []) {
  const read = readMoving(Uint8Array.from(file));
  expect(read).toEqual({ ok: true, value: { ...size, frames: 5, ms: 600 } });
  const frames = await decoded(page, file, 'image/webp', points);
  expect(frames).toHaveLength(5);
  return frames;
}

for (const fallback of [false, true]) {
  test(`an animated GIF is cut into moving files${fallback ? ' (a canvas that gives only PNG)' : ''}`, async ({ page }) => {
    if (fallback) await page.addInitScript(PNG_ONLY);
    await page.goto('/characters');
    await pipewrench(page);
    await choose(page, ANIMATED);
    await expect(page.getByText(/Portrait: 320 by 480 pixels/u)).toBeVisible();
    await page.getByRole('button', { name: 'Save the avatar' }).click();
    await expect(page.getByText('Avatar saved.')).toBeVisible({ timeout: 30_000 });

    const sent = await lastSent(page);
    expect(sent.keys).toContain('moving');
    const source = await decoded(page, [...ANIMATED], 'image/gif', POINTS);
    const made = await movingFrames(page, sent.moving!.portrait!, { width: 320, height: 480 }, POINTS);
    await movingFrames(page, sent.moving!.square, { width: MOVING.square.side, height: MOVING.square.side });
    expect(made.map((f) => f.ms)).toEqual(source.map((f) => f.ms));
    alike(made, source, POINTS);
    /* The corner is see-through in the source, so the comparison above has seen alpha. */
    expect(source[0]!.colors.at(-1)![3]).toBe(0);
  });
}

/* Chromium takes a first frame larger than the stated screen as the picture's size; the split keeps the stated one. */
test('a GIF the browser opens at another size than it states stays still, and says so', async ({ page }) => {
  await page.goto('/characters');
  await pipewrench(page);
  await choose(page, gifOf(100, 100, [box(0, 0, 1, 1), box(0, 0, 2, 1)].map((f) => ({ ...f, w: 200, h: 200 }))));
  await expect(page.getByText('This picture\'s frames could not be read, so your avatar will stay still.')).toBeVisible();
  await page.getByRole('button', { name: 'Save the avatar' }).click();
  await expect(page.getByText('Avatar saved.')).toBeVisible();
  expect((await lastSent(page)).keys).not.toContain('moving');
});

test.describe('a recrop from a stored moving portrait', () => {
  /* The demo's stored avatars are on a host of the test's own, which the site's policy would not let the page fetch from. */
  test.use({ bypassCSP: true });

  test('cuts the new square from the moving portrait as well as the still one', async ({ page }) => {
    const stored: { still?: number[]; moving?: number[] } = {};
    await page.route('https://avatars.fake.test/**', (route) => {
      const url = route.request().url();
      const file = url.endsWith('-portrait.moving.webp') ? stored.moving : url.endsWith('-portrait.moves.webp') ? stored.still : undefined;
      return route.fulfill(file ? { body: Buffer.from(file), contentType: 'image/webp', headers: { 'Access-Control-Allow-Origin': '*' } } : { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await page.goto('/characters');
    await pipewrench(page);
    await choose(page, ANIMATED);
    await expect(page.getByText(/Portrait: 320 by 480 pixels/u)).toBeVisible();
    /* The bytes are served from the moment they are sent: the page asks for them as soon as the save answers. */
    await page.evaluate(() => { (globalThis as unknown as { __kbAvatars: unknown[] }).__kbAvatars.length = 0; });
    await page.getByRole('button', { name: 'Save the avatar' }).click();
    await expect(page.getByText('Avatar saved.')).toBeVisible({ timeout: 30_000 });
    const first = await lastSent(page);
    stored.still = first.portrait!;
    stored.moving = first.moving!.portrait!;

    await page.getByRole('button', { name: 'Recrop the square from my stored portrait' }).click();
    await page.getByRole('button', { name: 'Save the new square' }).click();
    await expect.poll(() => page.evaluate(() => (globalThis as unknown as { __kbAvatars: unknown[] }).__kbAvatars.length)).toBe(2);
    const sent = await lastSent(page);
    expect(sent.portrait).toBeNull();
    expect(sent.moving!.portrait).toBeNull();
    await movingFrames(page, sent.moving!.square, { width: MOVING.square.side, height: MOVING.square.side });
  });
});

/** An APNG of a red 320 by 480 picture, then two boxes over it: one cleared after it shows, one that stays. */
function apng(): Buffer {
  const be = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const chunk = (type: string, data: Buffer) => Buffer.concat([be(data.length), Buffer.from(type), data, be(crc32(Buffer.concat([Buffer.from(type), data])))]);
  const pixels = (w: number, h: number, c: number[]) => deflateSync(Buffer.concat(Array.from({ length: h }, () => Buffer.from([0, ...Array.from({ length: w }, () => c).flat()]))));
  /* Sequence number, size, place, a delay of 10 hundredths, dispose, blend over. */
  const control = (n: number, w: number, h: number, x: number, y: number, dispose: number) => chunk('fcTL', Buffer.concat([be(n), be(w), be(h), be(x), be(y), Buffer.from([0, 10, 0, 100, dispose, 1])]));
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', Buffer.concat([be(320), be(480), Buffer.from([8, 6, 0, 0, 0])])), chunk('acTL', Buffer.concat([be(3), be(0)])),
    control(0, 320, 480, 0, 0, 0), chunk('IDAT', pixels(320, 480, [220, 0, 0, 255])),
    control(1, 80, 80, 40, 40, 1), chunk('fdAT', Buffer.concat([be(2), pixels(80, 80, [0, 200, 0, 255])])),
    control(3, 80, 80, 200, 40, 0), chunk('fdAT', Buffer.concat([be(4), pixels(80, 80, [0, 0, 220, 255])])), chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('an animated PNG is cut into moving files that look as the browser plays it', async ({ page }) => {
  await page.goto('/characters');
  await pipewrench(page);
  await page.locator('input[type="file"]').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: apng() });
  await page.getByRole('button', { name: 'Save the avatar' }).click();
  await expect(page.getByText('Avatar saved.')).toBeVisible({ timeout: 30_000 });
  const points = [[80, 80], [240, 80], [160, 300]] as const;
  const source = await decoded(page, [...apng()], 'image/png', points);
  const made = await decoded(page, (await lastSent(page)).moving!.portrait!, 'image/webp', points);
  expect(made).toHaveLength(source.length);
  alike(made, source, points);
});
