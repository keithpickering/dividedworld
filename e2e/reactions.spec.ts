import { expect, test } from '@playwright/test';

/* Whether an element of the picker lies whole in the part of the picker that scrolls (the frame's scroller), as it is scrolled now. */
const wholeInScroll = (el: Element) => {
  const [r, s] = [el.getBoundingClientRect(), el.closest('.kb-glass-dialog-scroll')!.getBoundingClientRect()];
  return r.width > 0 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1 && r.left >= s.left - 1 && r.right <= s.right + 1;
};

/* The reaction picker on a phone: a sheet above the HUD, the width of the screen, with the page not scrolling sideways. A touch device, which has no
 * keyboard, so it has no control hint (engine/ui/glass/ControlHints.tsx). */
test.describe('a phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test('the picker opens as a sheet above the HUD, with no horizontal scroll at 320px wide', async ({ page }) => {
    await page.goto('/b/general');
    await page.getByRole('link', { name: 'The long one', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
    const post = page.locator('#post-5'); // another player's character: your own posts have no React button
    await expect(post).toBeVisible();
    await post.getByRole('button', { name: 'React' }).click();
    const picker = page.getByRole('dialog', { name: /^React to / });
    await expect(picker).toBeVisible();
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    await expect(picker.locator('.kb-control-hints')).toHaveCount(0);
    const hud = page.getByRole('region', { name: 'Game HUD' });
    await expect(hud).toBeVisible();
    /* The sheet slides in; wait for it to settle before measuring. */
    await expect.poll(async () => {
      const [p, h] = [await picker.boundingBox(), await hud.boundingBox()];
      return p && h ? Math.round(h.y - (p.y + p.height)) : null;
    }).toBeGreaterThanOrEqual(0);
    const [p, h] = [(await picker.boundingBox())!, (await hud.boundingBox())!];
    expect(p.y + p.height).toBeLessThanOrEqual(h.y + 1);
    expect(p.x).toBeGreaterThanOrEqual(-1);
    expect(p.x + p.width).toBeLessThanOrEqual(321);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    /* Every kind is a button the size of a thumb, in view. */
    const kinds = picker.locator('.kb-picker-kind');
    expect(await kinds.count()).toBeGreaterThan(0);
    for (const k of await kinds.all()) {
      const box = (await k.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(321);
      expect(box.width).toBeGreaterThanOrEqual(24);
    }
  });
});

/* On the Phone board's phone the picker is the sheet standing on the HUD: its bottom edge is the HUD's top edge. */
test.describe('the Phone board\'s phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the picker\'s sheet stands on the HUD\'s top edge', async ({ page }) => {
    await page.goto('/b/general');
    await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
    await page.locator('#post-3').getByRole('button', { name: 'React' }).click();
    const picker = page.getByRole('dialog', { name: /^React to / });
    await expect(picker).toHaveAttribute('data-kb-place', 'sheet');
    const hud = page.getByRole('region', { name: 'Game HUD' });
    /* The sheet slides in; wait for it to settle before measuring. */
    await expect.poll(async () => {
      const [p, h] = [await picker.boundingBox(), await hud.boundingBox()];
      return p && h ? Math.abs(h.y - (p.y + p.height)) : null;
    }).toBeLessThanOrEqual(1);
  });
});

/*
 * A 1000px window has the popover's room (Picker.tsx's POPOVER_ROOM), though it is below the switch to
 * the Phone board's HUD: the picker is a popover by its post, as the React board draws it in a 900px
 * window. It must stay inside the window and clear of the HUD, even for a post at the page's foot, and
 * every kind must be reachable where the room is short.
 */
test.describe('a short desktop window', () => {
  test.use({ viewport: { width: 1000, height: 500 } });

  test('the picker opened on the last post lies inside the window, above the HUD', async ({ page }) => {
    await page.goto('/b/general');
    await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
    const posts = page.getByRole('article');
    await expect(posts.first()).toBeVisible();
    /* The last post another player's character wrote has a React button; scroll to the very foot of the page first. */
    const last = posts.filter({ has: page.getByRole('button', { name: 'React' }) }).last();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await last.getByRole('button', { name: 'React' }).click();
    const picker = page.getByRole('dialog', { name: /^React to / });
    await expect(picker).toBeVisible();
    const hud = page.getByRole('region', { name: 'Game HUD' });
    const [p, h] = [(await picker.boundingBox())!, (await hud.boundingBox())!];
    expect(p.y).toBeGreaterThanOrEqual(-1);
    expect(p.y + p.height).toBeLessThanOrEqual(h.y + 1);
    expect(p.x).toBeGreaterThanOrEqual(-1);
    expect(p.x + p.width).toBeLessThanOrEqual(1001);
    /* It is above the HUD in stacking too: its middle is not covered by the HUD or anything else. */
    expect(await picker.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 10));
      return !!top && el.contains(top);
    })).toBe(true);
    /* And every kind can be reached: where the room is short the popover scrolls, so each, scrolled to, lies inside its box. */
    for (const k of await picker.locator('.kb-picker-kind').all()) {
      await k.scrollIntoViewIfNeeded();
      const box = (await k.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(p.y - 1);
      expect(box.y + box.height).toBeLessThanOrEqual(p.y + p.height + 1);
    }
  });
});

/* With the room, the picker opens by its post, as the React board draws it: below the reactions row, its left edge at the row's, or above it where below would run under the HUD. */
test.describe('a wide window', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the picker opens by the post\'s reactions, inside the window and clear of the HUD', async ({ page }) => {
    await page.goto('/b/general');
    await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
    const post = page.locator('#post-3');
    await post.getByRole('button', { name: 'React' }).click();
    const picker = page.getByRole('dialog', { name: /^React to / });
    await expect(picker).toBeVisible();
    await expect(picker).toHaveAttribute('data-kb-place', /^(below|above)$/u);
    const row = (await post.locator('.kb-reactions').boundingBox())!;
    const [p, h] = [(await picker.boundingBox())!, (await page.getByRole('region', { name: 'Game HUD' }).boundingBox())!];
    expect(Math.abs(p.x - row.x)).toBeLessThanOrEqual(1);
    if ((await picker.getAttribute('data-kb-place')) === 'below') expect(p.y).toBeGreaterThan(row.y + row.height);
    else expect(p.y + p.height).toBeLessThan(row.y);
    expect(p.y + p.height).toBeLessThanOrEqual(h.y + 1);
    expect(p.x + p.width).toBeLessThanOrEqual(1441);
    /* The control hints stand at its foot, once, and whole inside what the picker scrolls. */
    const hints = picker.locator('.kb-control-hints');
    await expect(hints).toHaveCount(1);
    await expect(hints).toContainText('Arrow keys: Move. Enter: React.');
    await hints.scrollIntoViewIfNeeded();
    expect(await hints.evaluate(wholeInScroll)).toBe(true);
  });
});

/* A tablet with a keyboard is found by its use: no hint until an arrow key, and then the taller picker still holds the focused kind in view. */
test.describe('a touch device with a keyboard', () => {
  test.use({ viewport: { width: 768, height: 600 }, hasTouch: true, isMobile: true });

  test('the first arrow press brings the control hints, and the focused kind stays in view', async ({ page }) => {
    await page.goto('/b/general');
    await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
    await page.locator('#post-3').getByRole('button', { name: 'React' }).click();
    const picker = page.getByRole('dialog', { name: /^React to / });
    await expect(picker).toBeVisible();
    /* End takes focus to the last kind without an arrow, so the arrow that follows is the first. */
    await picker.locator('.kb-picker-kind').first().focus();
    await page.keyboard.press('End');
    await expect(picker.locator('.kb-control-hints')).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    await expect(picker.locator('.kb-control-hints')).toHaveCount(1);
    await expect(picker.locator('.kb-picker-kind').last()).not.toBeFocused();
    await expect.poll(() => picker.locator('.kb-picker-kind:focus').evaluate(wholeInScroll)).toBe(true);
  });
});

/*
 * A press is held on the presser's screen for REACTION_GRACE_MS (5 seconds) before it is sent: a pending tile shows the chip and the count
 * one more, a second press on it undoes the hold, the stamp plays only at the send, and a press on the kind you have sent says it can't be
 * taken back. The clock is installed before the page loads and run forward 5000 ms, so the send happens without a wait.
 */
test.describe('a reaction press is held before it is sent', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('a press is pending until it is sent or undone, the stamp plays at the send, and a sent kind says it can\'t be taken back', async ({ page }) => {
    await page.clock.install();
    await page.goto('/?fixture=boards&moment=03-react');
    const tile = page.locator('#post-41 button.kb-reaction:not([aria-disabled="true"]):not(.kb-react-button)').first();
    await expect(tile).toBeVisible();
    const key = (await tile.getAttribute('data-kb-reaction'))!;
    const same = page.locator(`#post-41 [data-kb-reaction="${key}"]`);
    const count = async () => Number((await same.locator('.kb-reaction-count').textContent())!.trim());
    const n = await count();

    /* Pressed: pending, the chip counts it one more, and nothing is stamped yet. */
    await same.click();
    await expect(same).toHaveAttribute('data-kb-pending', '');
    await expect.poll(count).toBe(n + 1);
    await expect(same).not.toHaveAttribute('data-kb-landed');

    /* Pressed again on the pending tile: an undo, and the count is back. */
    await same.click();
    await expect(same).not.toHaveAttribute('data-kb-pending');
    await expect.poll(count).toBe(n);
    /* And past the grace nothing lands: the undone reaction was never sent. */
    await page.clock.runFor(5000);
    await expect(same).not.toHaveAttribute('data-kb-landed');
    await expect.poll(count).toBe(n);

    /* Pressed and left for the grace: the send lands, the stamp plays, and the count stays one more. */
    await same.click();
    await page.clock.runFor(5000);
    await expect(same).toHaveAttribute('data-kb-landed', /.*/u);
    await expect.poll(count).toBe(n + 1);

    /* Pressed again, as your own sent kind: the tooltip says it can't be taken back. */
    /* `force` only because Playwright holds an aria-disabled control not enabled; a person's click reaches it and opens the tooltip. */
    await same.click({ force: true });
    await expect(page.getByRole('tooltip')).toContainText("Reactions can't be taken back.");
  });
});
