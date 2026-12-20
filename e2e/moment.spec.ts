import { expect, test } from '@playwright/test';

/**
 * A play's moment on its post (engine/ui/cards/Moment.tsx, MomentPlate.tsx; docs/plans/2026-11-03-effect-history-plan.md, Task 5; docs/plans/2026-12-19-moment-plate-plan.md, Task 3), laid out
 * in the browser: the frame's plate stands above the post's row on its own room, and covers no words outside it. A moment shown in a play-spun ORIGIN box has no Back to now, so words it covered there would stay covered for every
 * reader (the final review of #167, F2); this holds the frame to it, on #41 of the boards fixture at a desktop's width and a phone's.
 */
for (const { story, size } of [
  { story: 'boards-01-marks--as-it-landed', size: { width: 1440, height: 1120 } },
  { story: 'boards-01-marks--as-it-landed-phone', size: { width: 390, height: 844 } },
]) {
  test(`the moment's plate covers no words outside the post, and the post draws no list or tag (${story})`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto(`/?fixture=boards&story=${story}`);
    const moment = page.locator('#post-41 .kb-moment');
    await expect(moment).toBeVisible({ timeout: 15_000 });
    /* The plate is the frame's small print and no part of the post's content area: it stands above the row, out of the area an effect fills; the old list, tag and ring are not drawn. */
    const plate = page.locator('#post-41 .kb-moment-plate');
    await expect(plate).toBeVisible();
    expect(await plate.evaluate((el) => el.closest('[data-kb-content-area]'))).toBeNull();
    await expect(page.locator('#post-41 .kb-moment-list, #post-41 .kb-moment-tag, #post-41 .kb-moment-ring')).toHaveCount(0);
    /* "As it landed" replays the landing, then the card thrown (docs/plans/2026-12-16-play-landing-plan.md, Task 7). The thrown card (`.kb-landing-layer`, aria-hidden, no pointer) carries its own words and is over the post while it flies: measure once the landing has ended. */
    await page.waitForFunction(() => document.querySelector('.kb-landing-layer, .kb-landing-flood') === null, null, { timeout: 15_000 });
    const covered = await page.evaluate(() => {
      const box = document.querySelector('#post-41')!;
      const plateEl = document.querySelector<HTMLElement>('#post-41 .kb-moment-plate')!;
      const hung = [plateEl.getBoundingClientRect()];
      const meets = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      /* Every run of words on the page outside the post and outside the floating Lens, by the box of its text. */
      const out: string[] = [];
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const el = n.parentElement;
        if (!el || !n.textContent?.trim() || box.contains(el) || el.closest('.kb-float, [hidden], .kb-visually-hidden')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (r.width > 0 && hung.some((h) => meets(h, r))) out.push(n.textContent.trim().slice(0, 40));
      }
      /* And nothing of the post's own date bar or words is under the plate: it is above the row, not over it. */
      const row = document.querySelector<HTMLElement>('#post-41 [data-kb-post-row]')!.getBoundingClientRect();
      if (hung[0]!.bottom > row.top + 1) out.push('the plate runs down into the row');
      return out;
    });
    expect(covered).toEqual([]);
  });
}

/**
 * The moment is not masked (docs/plans/2026-12-19-moment-plate-design.md, 2.5): in the thread the post's body is the live post's own box, its effect drawn as it was live, with no ring over it and nothing cutting what an
 * effect draws in the moment, the pieces in the body's band layers included. Held on #41 with Whoops!'s moment shown, at a desktop's width and a phone's.
 */
const INK = '#post-41 .kb-act-main > [data-kb-band] > [data-kb-band-slot] [data-kb-effect-ink]';
for (const { story, size } of [
  { story: 'boards-01-lens--washed-clean-as-it-landed', size: { width: 1440, height: 1120 } },
  { story: 'boards-01-lens--washed-clean-as-it-landed-phone', size: { width: 390, height: 844 } },
]) {
  test(`the moment draws its effect with no ring and no mask (${story})`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto(`/?fixture=boards&story=${story}`);
    const moment = page.locator('#post-41 .kb-moment');
    await expect(moment).toBeVisible({ timeout: 15_000 });
    /* An effect drawn in the moment lays its ink in a band layer of the body (engine/ui/cards/effect-bands.ts), outside the moment's own element, while the moment shows in place of the live body. */
    await expect(page.locator(INK).first()).toBeAttached();
    const read = () => page.evaluate((sel) => {
      const out: string[] = [];
      const cell = document.querySelector<HTMLElement>('#post-41 .kb-act-main')!;
      const words = document.querySelector<HTMLElement>('#post-41 .kb-moment-body')!;
      if (document.querySelector('#post-41 .kb-moment-ring')) out.push('the moment draws a ring');
      if (getComputedStyle(words).clipPath !== 'none') out.push('the moment masks the words');
      if (cell.hasAttribute('data-kb-moment-clipped')) out.push('the body is marked clipped');
      const inks = [...document.querySelectorAll<HTMLElement>(sel)];
      if (inks.length === 0) out.push('no effect\'s ink is drawn in the moment');
      for (const ink of inks) {
        /* The layer is the slot's parent: Whoops!'s own canvases carry a numeric `data-kb-band` of their own (its bands of ink), which is not a layer. */
        const layer = ink.closest<HTMLElement>('[data-kb-band-slot]')?.parentElement ?? null;
        if (!layer || layer.parentElement !== cell) { out.push('the ink is not in a band layer of the body'); continue; }
        if (getComputedStyle(layer).clipPath !== 'none') out.push(`the moment masks the ${layer.dataset['kbBand']} band`);
        for (let el = ink.parentElement; el && el !== cell; el = el.parentElement) {
          const st = getComputedStyle(el);
          if (st.clipPath !== 'none') out.push(`${el.className} clips the effect with a clip-path`);
          if (st.overflow !== 'visible' && st.overflow !== 'visible visible') out.push(`${el.className} clips the effect (overflow ${st.overflow})`);
        }
      }
      return [...new Set(out)];
    }, INK);
    await expect.poll(read, { timeout: 5_000 }).toEqual([]);
  });
}

/**
 * On a phone the Lens's sheet is held low while a moment shows (the owner, 2026-11-21: at its full height the sheet "takes up about 75% of the
 * screen", and a quick effect plays out of sight): the moment's whole content area stands in the window above it.
 */
test('on a phone the sheet is held low under a shown moment, and the moment stands whole above it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?fixture=boards&story=boards-01-marks--as-it-landed-phone');
  await expect(page.locator('#post-41 .kb-moment')).toBeVisible({ timeout: 15_000 });
  const read = () => page.evaluate(() => {
    const area = document.querySelector<HTMLElement>('#post-41 .kb-act-main')!.getBoundingClientRect();
    const sheet = document.querySelector<HTMLElement>('.kb-float-box')!.getBoundingClientRect();
    const out: string[] = [];
    if (area.top < 0) out.push(`the moment's top is ${Math.round(area.top)}, above the window`);
    if (area.bottom > sheet.top + 1) out.push(`the moment's foot is at ${Math.round(area.bottom)}, under the sheet's top at ${Math.round(sheet.top)}`);
    if (sheet.height > window.innerHeight * 0.3) out.push(`the sheet is ${Math.round(sheet.height)}px, more than 30% of the window`);
    return out;
  });
  await expect.poll(read, { timeout: 5_000 }).toEqual([]);
});

/**
 * The plate takes room of its own above the row and none from the post's words (the owner, 2026-11-06: the label should not "reflow the post"; docs/plans/2026-12-19-moment-plate-design.md, 2.1): the post's
 * words begin at the body's own padding, as on a post with no moment shown, and the plate stands clear of the date bar's marks and permalink, at a desktop's width and a phone's.
 */
for (const { story, size } of [
  { story: 'boards-01-lens--washed-clean-as-it-landed', size: { width: 1440, height: 1120 } },
  { story: 'boards-01-lens--washed-clean-as-it-landed-phone', size: { width: 390, height: 844 } },
  { story: 'boards-01-marks--as-it-landed-phone', size: { width: 390, height: 844 } },
]) {
  test(`the plate stands above the row and the words begin at the body's padding (${story})`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto(`/?fixture=boards&story=${story}`);
    await expect(page.locator('#post-41 .kb-moment')).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const problems = await page.evaluate(() => {
      const out: string[] = [];
      const plate = document.querySelector<HTMLElement>('#post-41 .kb-moment-plate')!;
      const cell = document.querySelector<HTMLElement>('#post-41 .kb-act-main')!;
      const body = document.querySelector<HTMLElement>('#post-41 .kb-moment-body')!;
      const t = plate.getBoundingClientRect(), c = cell.getBoundingClientRect(), b = body.getBoundingClientRect();
      if (t.bottom > c.top + 1) out.push(`the plate's foot is at ${Math.round(t.bottom)}, the body's top at ${Math.round(c.top)}`);
      /* The words begin at the body's own padding, as on a post with no moment shown. */
      const pad = parseFloat(getComputedStyle(cell).paddingTop) + cell.clientTop;
      if (Math.abs(b.top - (c.top + pad)) > 1) out.push(`the words start ${Math.round(b.top - c.top)}px into the body, not ${Math.round(pad)}px`);
      /* The strip's anchor is drawn through boxless wrappers (thread/fold.tsx `FoldedRow`), so it is named: a direct child of the row would be the wrapper, which has no box. */
      for (const other of document.querySelectorAll<HTMLElement>('#post-41 .kb-act-meta > *, #post-41 .kb-act-meta .kb-marks-anchor')) {
        const o = other.getBoundingClientRect();
        if (o.width > 0 && t.right > o.left && t.left < o.right && t.top < o.bottom && o.top < t.bottom) out.push(`the plate runs into ${other.className || other.tagName}`);
      }
      return out;
    });
    expect(problems).toEqual([]);
  });
}

/**
 * Reset is in the plate before Back to now (docs/plans/2026-11-16-playable-moments-design.md, section 4, the plate in the tag's place), and the plate stays inside the page, at a desktop's width and a phone's.
 */
for (const { story, size } of [
  { story: 'boards-01-marks--as-it-landed', size: { width: 1440, height: 1120 } },
  { story: 'boards-01-marks--as-it-landed-phone', size: { width: 390, height: 844 } },
  { story: 'boards-01-lens--washed-clean-as-it-landed', size: { width: 1440, height: 1120 } },
  { story: 'boards-01-lens--washed-clean-as-it-landed-phone', size: { width: 390, height: 844 } },
]) {
  test(`Reset is in the plate before Back to now, and the plate stays inside the page (${story})`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto(`/?fixture=boards&story=${story}`);
    await expect(page.locator('#post-41 .kb-moment')).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const plate = page.locator('#post-41 .kb-moment-plate');
    const reset = plate.getByRole('button', { name: 'Reset', exact: true });
    const back = plate.getByRole('button', { name: 'Back to now', exact: true });
    await expect(reset).toBeVisible();
    await expect(back).toBeVisible();
    const problems = await page.evaluate(() => {
      const out: string[] = [];
      const el = document.querySelector<HTMLElement>('#post-41 .kb-moment-plate')!;
      const t = el.getBoundingClientRect();
      const [r, b] = [...el.querySelectorAll('.kb-moment-plate-link')].map((x) => x.getBoundingClientRect()) as [DOMRect, DOMRect];
      if (r.right > b.left + 1 && r.top < b.bottom && b.top < r.bottom) out.push('Reset is not before Back to now');
      if (t.left < -1 || t.right > window.innerWidth + 1) out.push(`the plate runs off the page (${Math.round(t.left)} to ${Math.round(t.right)} of ${window.innerWidth})`);
      return out;
    });
    expect(problems).toEqual([]);
  });
}

/**
 * The page's anchor does not stack on the plate's own correction (issue #2048, F1): with the viewport's top inside the row, Chromium's scroll anchoring moves the page by the plate's height as the plate
 * comes and goes, and the plate's `keep` scrolls by the same, so the row moved by the plate's height. The plate holds `overflow-anchor` off on the scroller while it is mounted (MomentPlate.tsx), so
 * Back to now and As it landed again leave the row's top where it was. Poison: the plate without that hold (`git stash` of MomentPlate.tsx's `holdAnchor`) misses by the plate's height.
 */
test('Back to now and As it landed again leave the row where it was with the viewport\'s top inside the row (#2048 F1)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1120 });
  await page.goto('/?fixture=boards&story=boards-01-lens--washed-clean-as-it-landed');
  const post = page.locator('#post-41');
  await expect(post.locator('.kb-moment')).toBeAttached({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForFunction(() => document.querySelector('.kb-landing-layer, .kb-landing-flood') === null, null, { timeout: 20_000 });
  const frames = () => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))));
  /* Scrolled so the viewport's top is inside #post-41's row: 80px below the row's top. */
  await page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('#post-41 [data-kb-post-row]')!;
    window.scrollBy({ top: row.getBoundingClientRect().top + 80, behavior: 'instant' });
  });
  await frames();
  /* The Lens docked beside the post brings the post into the window itself when its room changes (glass/Float.tsx, `scrollBy(0, y)`), which is its own and not under test: only the plate's own call, `scrollBy({ top, behavior })`, is let through. */
  await page.evaluate(() => {
    const scrollBy = window.scrollBy.bind(window);
    window.scrollBy = ((...args: unknown[]) => (typeof args[0] === 'object' ? (scrollBy as (...a: unknown[]) => void)(...args) : undefined)) as typeof window.scrollBy;
  });
  const rowTop = () => post.locator('[data-kb-post-row]').first().evaluate((r) => r.getBoundingClientRect().top);
  const inside = await rowTop();
  expect(inside, "the viewport's top is inside the row").toBeLessThan(-40);
  /* Back to now, then As it landed pressed again in the Lens: the row's top is where it was within 1px each time, once the plate has come or gone. */
  /* The plate is above the viewport, so the press is made on the button itself (a click of the test's would scroll it into view first). */
  await post.getByRole('button', { name: 'Back to now', exact: true }).evaluate((b: HTMLElement) => b.click());
  await expect(post.locator('.kb-moment')).toHaveCount(0);
  await frames();
  expect(Math.abs((await rowTop()) - inside), 'after Back to now').toBeLessThanOrEqual(1);
  const lens = page.getByRole('dialog');
  await lens.getByRole('button', { name: 'As it landed' }).first().click();
  await expect(post.locator('.kb-moment-plate')).toBeVisible();
  await page.waitForFunction(() => document.querySelector('.kb-landing-layer, .kb-landing-flood') === null, null, { timeout: 20_000 });
  await frames();
  expect(Math.abs((await rowTop()) - inside), 'after As it landed again').toBeLessThanOrEqual(1);
});

/**
 * The plate's buttons take the glass's focus ring (issue #2048): the plate stands in a post, outside any `.kb-glass` element, so the ring is the plate's own, drawn from the glass's token (`--kb-glass-focus`) at its 3px offset.
 */
test('the plate\'s buttons show the glass focus ring when the keyboard is on them (#2048)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1120 });
  await page.goto('/?fixture=boards&story=boards-01-lens--washed-clean-as-it-landed');
  const plate = page.locator('#post-41 .kb-moment-plate');
  await expect(plate).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.keyboard.press('Shift');
  const ring = await page.evaluate(() => {
    const out: Record<string, string> = {};
    for (const b of document.querySelectorAll<HTMLElement>('#post-41 .kb-moment-plate-link')) {
      b.focus();
      const s = getComputedStyle(b);
      out[b.textContent!] = b.matches(':focus-visible') ? `${s.outlineStyle} ${s.outlineWidth} ${s.outlineOffset}` : 'not focus-visible';
    }
    return out;
  });
  expect(ring).toEqual({ Reset: expect.stringMatching(/^solid [1-9]/u), 'Back to now': expect.stringMatching(/^solid [1-9]/u) });
  for (const v of Object.values(ring)) expect(v).toMatch(/ 3px$/u);
});
