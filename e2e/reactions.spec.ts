import { expect, test, type Page } from '@playwright/test';

/* The picker on post #42 of the boards fixture, in the whole app: the post stands near the window's middle, so its room is short and the picker scrolls. */
async function openOnBoards(page: Page, textSize = 100) {
  await page.goto('/?fixture=boards&moment=03-react');
  await page.locator('#post-42').waitFor();
  /* The fixture has no account to set it on, so the text's size is set where the setting puts it (engine/ui/appearance.ts). */
  await page.evaluate((t) => { document.documentElement.setAttribute('data-kb-text-size', String(t)); }, textSize);
  await page.locator('#post-42').getByRole('button', { name: 'React', exact: true }).click();
  const picker = page.getByRole('dialog', { name: /^React to / });
  await expect(picker).toHaveAttribute('data-kb-place', /./u);
  const tip = page.getByRole('button', { name: 'Got it' });
  if (await tip.count()) await tip.click();
  await expect(tip).toHaveCount(0);
  return picker;
}

/*
 * What stands wrong with the focused kind, or nothing: it must lie whole under the stuck title row and, while more lies below, over the fade at
 * the scroller's foot (engine/ui/glass/shell.css, whose height is the scroller's `scroll-padding-bottom`).
 */
const covered = (kind: Element) => {
  const scroller = kind.closest<HTMLElement>('.kb-glass-dialog-scroll')!;
  const [k, s, bar] = [kind.getBoundingClientRect(), scroller.getBoundingClientRect(), scroller.querySelector('.kb-glass-dialog-bar')!.getBoundingClientRect()];
  const fade = scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1 ? parseFloat(getComputedStyle(scroller).scrollPaddingBottom) : 0;
  const name = kind.getAttribute('data-kb-reaction');
  if (k.top < Math.max(bar.bottom, s.top) - 0.5) return `${name} under the title row by ${Math.max(bar.bottom, s.top) - k.top}px`;
  if (k.bottom > s.bottom - fade + 0.5) return `${name} under the fade by ${k.bottom - (s.bottom - fade)}px`;
  return null;
};

/* What each drawn key and word of the hints keeps from the dialog's bottom left cut, past the cut and its clearance (glass/shell.css's rule: from the side plus from the foot). */
const fromCut = (dialog: Element) => {
  const box = dialog.getBoundingClientRect();
  const cs = getComputedStyle(dialog);
  const need = parseFloat(cs.getPropertyValue('--kb-cut')) + parseFloat(cs.getPropertyValue('--kb-dialog-chamfer-clear'));
  return Math.min(...[...dialog.querySelectorAll('.kb-key, .kb-control-hint-label')].map((e) => {
    const r = e.getBoundingClientRect();
    return (r.left - box.left) + (box.bottom - r.bottom) - need;
  }));
};

for (const viewport of [{ width: 900, height: 1200 }, { width: 1440, height: 900 }]) {
  test.describe(`the control hints at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test('stand at the foot, outside what scrolls, whole in view at the top and mid-scroll, clear of the cut', async ({ page }) => {
      const picker = await openOnBoards(page);
      const hints = picker.locator('.kb-control-hints');
      await expect(hints).toHaveCount(1);
      const scroller = picker.locator('.kb-glass-dialog-scroll');
      for (const share of [0, 0.5]) {
        await scroller.evaluate((el, at) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * at; }, share);
        const at = await hints.evaluate((el) => {
          const dialog = el.closest('.kb-glass-dialog')!;
          const [h, d, s] = [el.getBoundingClientRect(), dialog.getBoundingClientRect(), dialog.querySelector('.kb-glass-dialog-scroll')!.getBoundingClientRect()];
          const hit = [...el.querySelectorAll('.kb-key')].every((k) => {
            const r = k.getBoundingClientRect();
            return k.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
          });
          return { underScroll: h.top >= s.bottom - 0.5, inBox: h.bottom <= d.bottom && h.bottom <= window.innerHeight, hit };
        });
        expect(at, `scrolled ${share}`).toEqual({ underScroll: true, inBox: true, hit: true });
        expect(await picker.evaluate(fromCut), `scrolled ${share}`).toBeGreaterThanOrEqual(-0.5);
      }
    });

    test('every kind reached by the arrows stands whole between the title row and the fade', async ({ page }) => {
      const picker = await openOnBoards(page);
      const found: string[] = [];
      const reached = new Set<string>();
      const look = async () => {
        const kind = picker.locator('.kb-picker-kind:focus');
        reached.add((await kind.getAttribute('data-kb-reaction'))!);
        const wrong = await kind.evaluate(covered);
        if (wrong) found.push(wrong);
      };
      await picker.locator('.kb-picker-kind').first().focus();
      /* A serpentine over the grid, down and up every column. */
      for (let column = 0; column < 4; column++) {
        for (let i = 0; i < 4; i++) {
          await look();
          if (i < 3) await page.keyboard.press(column % 2 === 0 ? 'ArrowDown' : 'ArrowUp');
        }
        await page.keyboard.press('ArrowRight');
      }
      expect(reached.size).toBe(await picker.locator('.kb-picker-kind').count());
      expect(found).toEqual([]);
    });
  });
}

/* The menu opens with its first reaction focused: larger text and a short window put it far down the menu, and it is brought into view (#2692). */
test.describe('the focused reaction as the menu opens', () => {
  for (const [width, height, textSize] of [[1280, 720, 150], [1440, 700, 150], [1920, 1080, 200], [390, 664, 200], [1440, 600, 100], [1440, 600, 150], [768, 600, 150]] as const) {
    test(`${width}×${height}, text ${textSize}%: it stands whole between the title row and the fade`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const picker = await openOnBoards(page, textSize);
      const kind = picker.locator('.kb-picker-kind:focus');
      await expect(kind).toHaveCount(1);
      await expect.poll(() => kind.evaluate(covered)).toBeNull();
    });
  }
});

/* A wide, short window has room by the post for barely a title and a row: there the hints give their room back to the reactions. (A phone held sideways is shorter still, and the picker is the sheet there: "a short room", below.) */
test.describe('a very short room', () => {
  test.use({ viewport: { width: 1440, height: 600 }, hasTouch: true, isMobile: true });

  test('the control hints take no room from the reactions', async ({ page }) => {
    const picker = await openOnBoards(page);
    const scroller = picker.locator('.kb-glass-dialog-scroll');
    const height = () => scroller.evaluate((el) => el.clientHeight);
    const before = await height();
    await page.keyboard.press('ArrowRight');
    await expect(picker.locator('.kb-control-hints')).toHaveCount(1);
    await expect(picker).toHaveAttribute('data-kb-foot', 'yield');
    expect(await height()).toBe(before);
    /* Its plain line is still there to be read. */
    await expect(picker).toContainText('Arrow keys: Move. Enter: React.');
  });
});

/* Whether an element of the picker lies whole in the part of the picker that scrolls (the frame's scroller), as it is scrolled now. */
const wholeInScroll = (el: Element) => {
  const [r, s] = [el.getBoundingClientRect(), el.closest('.kb-glass-dialog-scroll')!.getBoundingClientRect()];
  return r.width > 0 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1 && r.left >= s.left - 1 && r.right <= s.right + 1;
};

/* A window wide enough for the popover and too short for it (#2689): the picker is the sheet, over the HUD where the room above it is short too, and it can be used. */
for (const [width, height, sizes] of [[844, 390, [100, 150, 200]], [568, 320, [100]], [768, 560, [125]], [768, 600, [200]], [1440, 600, [200]]] as const) {
  test.describe(`a short room, ${width}×${height}`, () => {
    test.use({ viewport: { width, height } });

    for (const size of sizes) test(`at ${size}% text the picker opens with a whole reaction in view, every one can be reached, and Close is pressable`, async ({ page }) => {
      const picker = await openOnBoards(page, size);
      await expect(picker).toHaveAttribute('data-kb-place', 'sheet');
      const [box, close] = [(await picker.boundingBox())!, picker.getByRole('button', { name: 'Close' })];
      expect(box.y).toBeGreaterThanOrEqual(-1);
      expect(box.y + box.height).toBeLessThanOrEqual(height + 1);
      /* Under 480px tall these windows are wide as well: the HUD is a rail, and the sheet stands from it to the window's right edge and foot. */
      if (height < 480) {
        await expect(page.locator(':root')).toHaveAttribute('data-kb-hud', 'side');
        await expect.poll(async () => {
          const [p, h] = [(await picker.boundingBox())!, (await page.locator('.kb-hud').boundingBox())!];
          return [Math.abs(p.x - (h.x + h.width)) <= 1, Math.abs(p.x + p.width - width) <= 1, Math.abs(p.y + p.height - height) <= 1, p.y >= 3];
        }).toEqual([true, true, true, true]);
      }
      await expect.poll(() => picker.locator('.kb-picker-kind:focus').evaluate(covered)).toBeNull();
      for (const kind of await picker.locator('.kb-picker-kind').all()) {
        await kind.evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
        expect(await kind.evaluate(covered)).toBeNull();
      }
      await close.click();
      await expect(picker).toHaveCount(0);
    });
  });
}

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

  test('with no reactions left, the picker\'s sheet still stands on the HUD\'s top edge (#2981)', async ({ page }) => {
    await page.goto('/?fixture=boards&moment=03-react');
    const picker = page.getByRole('dialog', { name: /^React to / });
    const react = page.locator('#post-42').getByRole('button', { name: 'React', exact: true });
    for (const left of ['1 of 3 left', '0 of 3 left']) {
      await react.click();
      const tip = page.getByRole('button', { name: 'Got it' });
      await expect(picker).toHaveAttribute('data-kb-place', 'sheet');
      if (await tip.count()) await tip.click();
      await picker.locator('.kb-picker-kind:not([data-kb-own])').first().click();
      await expect(picker).toHaveCount(0);
      await react.click();
      await expect(picker.getByRole('status')).toHaveText(left);
      if (left !== '0 of 3 left') { await page.keyboard.press('Escape'); await expect(picker).toHaveCount(0); }
    }
    await expect(picker).toContainText('You have left all 3 of your reactions on this post.');
    const hud = page.getByRole('region', { name: 'Game HUD' });
    await expect.poll(async () => {
      const [p, h] = [await picker.boundingBox(), await hud.boundingBox()];
      return p && h ? Math.abs(p.y + p.height - h.y) : null;
    }).toBeLessThanOrEqual(1);
  });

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
    /* The control hints stand at its foot, once, under what the picker scrolls. */
    const hints = picker.locator('.kb-control-hints');
    await expect(hints).toHaveCount(1);
    await expect(hints).toContainText('Arrow keys: Move. Enter: React.');
    await expect(hints).toBeInViewport({ ratio: 1 });
    /* The word on the Enter key has even room at both sides of the wide part, right of the notch (the key's left fifth). The word's box ends in one letter space. */
    const room = await picker.locator('.kb-key-enter').evaluate((key) => {
      const word = key.querySelector('.kb-key-word')!;
      const [k, w] = [key.getBoundingClientRect(), word.getBoundingClientRect()];
      return { left: w.left - (k.left + 0.2 * k.width), right: k.right - (w.right - parseFloat(getComputedStyle(word).letterSpacing)) };
    });
    expect(Math.abs(room.left - room.right), JSON.stringify(room)).toBeLessThanOrEqual(1);
    expect(room.right, JSON.stringify(room)).toBeGreaterThanOrEqual(5);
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
    /* The picker is taller for them, and is placed for its new height: still inside the window and over the HUD. */
    await expect.poll(async () => {
      const [p, h] = [await picker.boundingBox(), await page.getByRole('region', { name: 'Game HUD' }).boundingBox()];
      return p !== null && h !== null && p.y >= -1 && p.y + p.height <= h.y + 1;
    }).toBe(true);
    await expect.poll(() => picker.locator('.kb-picker-kind:focus').evaluate(wholeInScroll)).toBe(true);
    await expect.poll(() => picker.locator('.kb-picker-kind:focus').evaluate(covered)).toBeNull();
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

/* A native button clicks on every repeat of a held Enter: Playwright's `down` on a key already down is that repeat, and Chromium clicks for it as it does for a person's. */
test.describe('a held Enter in the picker', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const repeat = async (page: Page, times: number) => { for (let i = 0; i < times; i++) await page.keyboard.down('Enter'); };

  test('a reaction in the row is left once while Enter is held, and the Enter that chooses in the picker does not open it again (#2698)', async ({ page }) => {
    await page.goto('/?fixture=boards&moment=03-react');
    const tile = page.locator('#post-42 button.kb-reaction:not([aria-disabled="true"]):not(.kb-react-button)').first();
    await tile.focus();
    /* A second press with no release between is a repeat, as a held key's are. */
    await page.keyboard.down('Enter');
    await expect(tile).toHaveAttribute('data-kb-pending', '');
    await page.keyboard.down('Enter');
    await expect(tile).toHaveAttribute('data-kb-pending', '');
    await page.keyboard.up('Enter');
    await page.keyboard.press('Enter');
    await expect(tile).not.toHaveAttribute('data-kb-pending');

    const picker = await openOnBoards(page);
    await picker.locator('.kb-picker-kind:not([aria-disabled="true"])').first().focus();
    await page.keyboard.down('Enter');
    await expect(picker).toHaveCount(0);
    await expect(page.locator('#post-42').getByRole('button', { name: 'React', exact: true })).toBeFocused();
    for (let i = 0; i < 3; i++) await page.keyboard.down('Enter');
    await expect(picker).toHaveCount(0);
    await page.keyboard.up('Enter');
  });

  test('the Enter that opens the picker leaves no reaction while it is held, and does not toggle a pending one', async ({ page }) => {
    const picker = await openOnBoards(page);
    await page.keyboard.press('Escape');
    await expect(picker).toHaveCount(0);
    const pending = page.locator('#post-42 .kb-reaction[data-kb-pending]');
    const react = page.locator('#post-42').getByRole('button', { name: 'React', exact: true });

    /* Opened by the Enter, which stays down: the first kind has focus, and an even and an odd count of repeats leave it alone. */
    await react.focus();
    await page.keyboard.down('Enter');
    const first = picker.locator('.kb-picker-kind').first();
    await expect(first).toBeFocused();
    for (const times of [1, 4]) {
      await repeat(page, times);
      await expect(picker).toBeVisible();
      await expect(first).toBeFocused();
      await expect(pending).toHaveCount(0);
    }

    /* Let go and pressed again, it reacts. */
    await page.keyboard.up('Enter');
    await page.keyboard.press('Enter');
    await expect(picker).toHaveCount(0);
    await expect(pending).toHaveCount(1);

    /* On the pending kind, the held Enter that opened the picker undoes nothing; a fresh one undoes it once, however long it is held. */
    await react.focus();
    await page.keyboard.down('Enter');
    await expect(first).toBeFocused();
    await repeat(page, 3);
    await expect(first).toHaveAttribute('data-kb-pending', '');
    await page.keyboard.up('Enter');
    await page.keyboard.down('Enter');
    await expect(first).not.toHaveAttribute('data-kb-pending');
    await repeat(page, 3);
    await expect(picker).toBeVisible();
    await expect(pending).toHaveCount(0);
    await page.keyboard.up('Enter');
  });
});
