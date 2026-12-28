import { expect, test } from '@playwright/test';

test.use({
  channel: 'chromium',
  bypassCSP: true,
  reducedMotion: 'no-preference',
  viewport: { width: 1707, height: 928 },
  deviceScaleFactor: 1.5,
  launchOptions: {
    args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb', '--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader',
      '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--force-gpu-mem-available-mb=256'],
  },
});

/*
 * The flicker itself (#1505), made on a machine with no flicker: a GPU whose tile memory runs short drops whole tiles of what is on the screen, and brings them back a frame
 * later, which is what the owner recorded (the dialog's face, its left column and the menu bar's band gone for single frames, mostly on the first open of the Turn modal).
 * Chromium on a software GPU (SwiftShader through ANGLE, GPU rasterization on) given 256 MB to work in (`--force-gpu-mem-available-mb`) draws the same frames: with the haze as it was
 * (a paused animation keeps each layer on the GPU, so the modal's own window asked for four full-size layers and four masks as it opened) every run of the first open dropped them,
 * and without it, none. Each run is a fresh page, since it is the first open that fails. The frames are the screencast's; each region of each frame, once the dialog is on the
 * screen, is held against the same region of the last frame; all that the pointer's moves change is where the light falls on the one card it is on.
 */
test.describe('the first open of the Turn modal on a GPU with little tile memory', () => {
  const RUNS = 3;

  for (let run = 1; run <= RUNS; run++) {
    test(`drops no layer of the dialog or the menu bar (fresh page ${run} of ${RUNS})`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.goto('/characters');
      await page.getByRole('navigation', { name: 'Menu' }).waitFor();
      await page.getByRole('tablist', { name: /^Roster, /u }).getByRole('tab', { name: /^Pipewrench/u }).click();
      /* The pointer waits where one class's card will be and stays on it: a card lights under the pointer, so a path that came to one late, or left it, would make some frames differ from the last (#2367). */
      await page.mouse.move(600, 500);
      await page.getByRole('button', { name: 'Turn Pipewrench' }).focus();
      await page.waitForTimeout(1500);
      const cdp = await page.context().newCDPSession(page);
      const frames: string[] = [];
      cdp.on('Page.screencastFrame', (f: { data: string; sessionId: number }) => { frames.push(f.data); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); });
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 40, everyNthFrame: 1 });
      await page.keyboard.press('Enter');
      await page.getByRole('dialog', { name: 'Turn Pipewrench' }).waitFor();
      for (let i = 0; i < 20; i++) { await page.mouse.move(600 + i * 5, 500 + (i % 3) * 7); await page.waitForTimeout(60); }
      await cdp.send('Page.stopScreencast');
      expect(frames.length, 'screencast frames').toBeGreaterThan(8);
      const { dropped, judged } = await page.evaluate(async (jpegs) => {
        const W = 190, H = 95;
        const canvas = new OffscreenCanvas(W, H);
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        const small: Uint8ClampedArray[] = [];
        for (const b64 of jpegs) {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
          ctx.drawImage(bmp, 0, 0, W, H);
          small.push(ctx.getImageData(0, 0, W, H).data);
        }
        const regions = {
          'the menu bar': [0, 5, 0, W],
          'the dialog\'s left column': [Math.floor(H * 0.3), Math.floor(H * 0.7), Math.floor(W * 0.06), Math.floor(W * 0.14)],
          'the dialog\'s face': [Math.floor(H * 0.15), Math.floor(H * 0.9), Math.floor(W * 0.17), Math.floor(W * 0.45)],
        } as const;
        const last = small[small.length - 1]!;
        const away = (frame: Uint8ClampedArray, [y0, y1, x0, x1]: readonly number[]) => {
          let sum = 0, n = 0;
          for (let y = y0!; y < y1!; y++) for (let x = x0!; x < x1!; x++) for (let c = 0; c < 3; c++) { const i = (y * W + x) * 4 + c; sum += Math.abs(frame[i]! - last[i]!); n++; }
          return sum / n;
        };
        const face = small.map((f) => away(f, regions['the dialog\'s face']));
        /* The dialog is on the screen from the first frame whose face is the last frame's. */
        const open = face.findIndex((d) => d < 8);
        const out: string[] = [];
        for (let i = open + 1; i < small.length; i++) {
          for (const [name, box] of Object.entries(regions)) { const d = away(small[i]!, box); if (d > 8) out.push(`frame ${i}: ${name} (${d.toFixed(1)})`); }
        }
        return { dropped: out, judged: small.length - open - 1 };
      }, frames);
      expect(judged, 'frames judged after the dialog was open').toBeGreaterThan(frames.length / 2);
      expect(dropped, 'regions that were missing from a frame').toEqual([]);
    });
  }
});

/*
 * The same first open over a windowed board (the board-window plan, Task 5): the desktop's haze is under the window and the dialog over it, and the screen is
 * 1920 by 1080 at 1.5. The React picker's box, once it is on the screen, is held against the same box of the last frame.
 */
test.describe('the first open of the React picker over a windowed board', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  test('drops no layer of the dialog', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/b/general');
    await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
    await page.locator('#post-3').getByRole('button', { name: 'React' }).waitFor();
    await expect(page.locator('.kb-desktop')).toHaveCount(1);
    await page.waitForTimeout(1500);
    /* The desktop's haze layers (and the calm, where there is one) are what the hold hides under a modal; a modal that opened without hiding them would draw each as another layer. */
    const hazeSeen = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.kb-desktop .kb-smoke > .kb-smoke-layers, .kb-desktop .kb-smoke > .kb-smoke-calm')].map((el) => getComputedStyle(el).visibility));
    const before = await hazeSeen();
    expect(before.length, 'the desktop draws its haze layers').toBeGreaterThan(0);
    expect(before.every((v) => v === 'visible'), 'shown before the dialog opens').toBe(true);
    const cdp = await page.context().newCDPSession(page);
    const frames: string[] = [];
    cdp.on('Page.screencastFrame', (f: { data: string; sessionId: number }) => { frames.push(f.data); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 40, everyNthFrame: 1 });
    await page.locator('#post-3').getByRole('button', { name: 'React' }).click();
    const dialog = page.getByRole('dialog', { name: /^React to / });
    await dialog.waitFor();
    for (let i = 0; i < 20; i++) { await page.mouse.move(700 + i * 5, 500 + (i % 3) * 7); await page.waitForTimeout(60); }
    await cdp.send('Page.stopScreencast');
    expect(await hazeSeen(), 'the desktop\'s haze layers are hidden while the dialog is open').toEqual(before.map(() => 'hidden'));
    const box = (await dialog.boundingBox())!;
    expect(frames.length, 'screencast frames').toBeGreaterThan(8);
    const { dropped, judged } = await page.evaluate(async ({ jpegs, box, view }) => {
      const W = 192, H = 108;
      const canvas = new OffscreenCanvas(W, H);
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      const small: Uint8ClampedArray[] = [];
      for (const b64 of jpegs) {
        const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }));
        ctx.drawImage(bmp, 0, 0, W, H);
        small.push(ctx.getImageData(0, 0, W, H).data);
      }
      const x0 = Math.ceil((box.x / view.w) * W) + 1, x1 = Math.floor(((box.x + box.width) / view.w) * W) - 1;
      const y0 = Math.ceil((box.y / view.h) * H) + 1, y1 = Math.floor(((box.y + box.height) / view.h) * H) - 1;
      const last = small[small.length - 1]!;
      const away = (frame: Uint8ClampedArray) => {
        let sum = 0, n = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) { const i = (y * W + x) * 4 + c; sum += Math.abs(frame[i]! - last[i]!); n++; }
        return n === 0 ? 0 : sum / n;
      };
      const face = small.map(away);
      const open = face.findIndex((d) => d < 8);
      const out: string[] = [];
      for (let i = open + 1; i < small.length; i++) if (face[i]! > 8) out.push(`frame ${i}: the dialog (${face[i]!.toFixed(1)})`);
      return { dropped: out, judged: small.length - open - 1 };
    }, { jpegs: frames, box, view: { w: 1920, h: 1080 } });
    expect(judged, 'frames judged after the dialog was open').toBeGreaterThan(frames.length / 2);
    expect(dropped, 'frames where the dialog was missing').toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect.poll(hazeSeen, { message: 'the haze is shown again once the dialog has closed' }).toEqual(before);
  });
});
