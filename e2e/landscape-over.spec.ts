/**
 * What speaks over the page beside the side HUD, beyond its acceptance cases (landscape-over.acceptance.spec.ts;
 * docs/plans/2026-12-30-landscape-phone-plan.md, Task 7): toasts by a Lens and taller than the room, captions, the hand, the account
 * menu under a Lens that covers the room, the menu bar's tabs and Tag Up's dock. A is 844 by 390 and B 667 by 375.
 */
import { expect, test, type Page } from '@playwright/test';
import { menuEntries } from '../engine/ui/glass/menu.ts';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

type Size = { readonly width: number; readonly height: number };
const A: Size = { width: 844, height: 390 };
const B: Size = { width: 667, height: 375 };
const TOASTS = '/?fixture=boards&moment=01-board-toasts';
const LENS = '/?fixture=boards&story=boards-01-lens--lens-whoops-who';
const TIPS = '/?fixture=boards&story=boards-14-tips--tour-hand-phone';
const DRAWING = '/?fixture=boards&story=boards-01-graffiti-wall--drawing';

const settle = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});
async function textSize(page: Page, size: number): Promise<void> {
  await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
  await settle(page);
}
const box = (page: Page, selector: string) => page.locator(selector).first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
});
async function open(page: Page, window: Size, url: string, ready: string, size = 100): Promise<void> {
  await page.setViewportSize(window);
  await page.goto(url);
  await expect(page.locator(ready).first()).toBeVisible();
  await textSize(page, size);
}
/** Whether the element is what a press at its middle lands on. */
const onTop = (page: Page, selector: string) => page.locator(selector).first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
});
const root = (page: Page) => page.locator(':root');
/** The toasts of the boards, then the Lens opened on post 41 beside or over them. */
async function toastsWithLens(page: Page, window: Size, size: number): Promise<void> {
  await open(page, window, TOASTS, '.kb-toast', size);
  await page.locator('#post-41 .kb-mark[data-kb-card="whoops"]').evaluate((e) => (e as HTMLElement).click());
  await expect(page.locator('.kb-float')).toBeVisible();
  await settle(page);
}

for (const [window, size] of [[A, 200], [B, 200], [B, 100]] as const) {
  test(`${window.width}px at ${size}%: a column of toasts stays in the window, and each dismiss button can be brought into view`, async ({ page }) => {
    await open(page, window, TOASTS, '.kb-toast', size);
    await expect.poll(async () => (await box(page, '.kb-toasts')).top).toBeGreaterThanOrEqual(-1);
    /* It rests at its foot, where the newest toast is. */
    expect(await onTop(page, '.kb-toasts .kb-toast:last-child .kb-toast-x')).toBe(true);
    const buttons = page.locator('.kb-toasts button, .kb-toasts-more');
    const n = await buttons.count();
    expect(n).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < n; i += 1) {
      await buttons.nth(i).focus();
      await settle(page);
      expect(await buttons.nth(i).evaluate((e) => {
        const r = e.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }), `button ${i}`).toBe(true);
    }
  });
}

test('beside a Lens the toasts are 8 left of it, and over one they stand on it', async ({ page }) => {
  await toastsWithLens(page, A, 100);
  await expect(root(page)).toHaveAttribute('data-kb-float', 'beside');
  await expect.poll(async () => Math.round((await box(page, '.kb-float')).left - (await box(page, '.kb-toasts')).right)).toBe(8);
  expect(await onTop(page, '.kb-toasts .kb-toast:last-child .kb-toast-x')).toBe(true);
  await textSize(page, 200);
  await expect(root(page)).toHaveAttribute('data-kb-float', 'over');
  await expect.poll(() => onTop(page, '.kb-toasts .kb-toast:last-child .kb-toast-x')).toBe(true);
});

for (const size of [100, 200]) {
  test(`the open hand stands over the toasts and the Lens at ${size}%`, async ({ page }) => {
    await toastsWithLens(page, A, size);
    await page.locator('.kb-hud-hand').press('Enter');
    await expect(page.locator('.kb-hand-drawer')).toBeVisible();
    const z = await page.evaluate(() => ['.kb-hand-drawer', '.kb-toasts', '.kb-float'].map((s) => Number(getComputedStyle(document.querySelector(s)!).zIndex) || 0));
    expect(z[0]!).toBeGreaterThan(Math.max(z[1]!, z[2]!));
  });
}

/** Opens the hand from the HUD and picks a card. */
async function pickCard(page: Page): Promise<void> {
  await page.locator('.kb-hud-hand').press('Enter');
  await expect(page.locator('.kb-hand-drawer')).toBeVisible();
  await page.locator('.kb-hand-drawer .kb-hand-card > button:not(.kb-hand-pack-button)').first().press('Enter');
  await expect(page.locator('.kb-hand-drawer')).toBeHidden();
}

test('picking a card closes a Lens that covers the room, with the card armed and focus on the Hand button', async ({ page }) => {
  await toastsWithLens(page, A, 200);
  await expect(root(page)).toHaveAttribute('data-kb-float', 'over');
  await pickCard(page);
  await expect(page.locator('.kb-float')).toHaveCount(0);
  await expect(page.locator('.kb-hud-hand')).toHaveAttribute('data-kb-armed', /.*/);
  await expect(page.locator('.kb-hud-hand')).toBeFocused();
  expect(await page.locator('.kb-page').evaluate((e) => e.closest('[inert]') !== null)).toBe(false);
});

test('picking a card leaves a Lens beside the page open', async ({ page }) => {
  await toastsWithLens(page, A, 100);
  await expect(root(page)).toHaveAttribute('data-kb-float', 'beside');
  await pickCard(page);
  await expect(page.locator('.kb-hud-hand')).toHaveAttribute('data-kb-armed', /.*/);
  await settle(page);
  await expect(page.locator('.kb-float')).toBeVisible();
});

test('a card picked while a moment holds the Lens low leaves the moment playing, and the Lens goes as it would cover the room again', async ({ page }) => {
  await toastsWithLens(page, A, 200);
  await page.locator('.kb-float').getByRole('button', { name: 'As it landed' }).first().press('Enter');
  await expect(root(page)).toHaveAttribute('data-kb-float', 'low');
  await pickCard(page);
  await settle(page);
  await expect(page.locator('.kb-float')).toBeVisible();
  await expect(page.locator('#post-41 .kb-moment')).toBeVisible();
  await page.locator('#post-41').getByRole('button', { name: 'Back to now' }).press('Enter');
  await expect(page.locator('.kb-float')).toHaveCount(0);
  await expect(page.locator('.kb-hud-hand')).toHaveAttribute('data-kb-armed', /.*/);
});

test('picking a card leaves a report open while it has words typed in it', async ({ page }) => {
  await open(page, A, TOASTS, '.kb-hud-hand', 200);
  await page.locator('#post-42').getByRole('button', { name: /^Report/ }).first().press('Enter');
  const words = page.locator('.kb-float textarea');
  await expect(root(page)).toHaveAttribute('data-kb-float', 'over');
  await words.fill('He splatted my post.');
  await pickCard(page);
  await settle(page);
  await expect(words).toHaveValue('He splatted my post.');
  await words.fill('');
  /* Its first press puts the armed card back. */
  await page.locator('.kb-hud-hand').press('Enter');
  await pickCard(page);
  await expect(page.locator('.kb-float')).toHaveCount(0);
});

test('captions center on what a Lens beside leaves, and stand on it when it covers', async ({ page }) => {
  await toastsWithLens(page, A, 100);
  await page.evaluate(() => {
    const e = document.createElement('div');
    e.className = 'kb-captions';
    e.id = 'probe';
    e.innerHTML = '<div class="kb-captions-bar"><span class="kb-captions-text">a crowd laughs at the thing that was just said and keeps on going well past</span></div>';
    document.body.appendChild(e);
  });
  await settle(page);
  const [probe, float, hud] = [await box(page, '#probe'), await box(page, '.kb-float'), await box(page, '.kb-hud')];
  expect(probe.right).toBeLessThanOrEqual(float.left + 1);
  expect(Math.abs((probe.left + probe.right) / 2 - (hud.right + (await page.evaluate(() => innerWidth)) - (await page.evaluate(() => parseFloat(document.documentElement.style.getPropertyValue('--kb-float-right'))))) / 2)).toBeLessThanOrEqual(1);
  await textSize(page, 200);
  await expect(root(page)).toHaveAttribute('data-kb-float', 'over');
  expect(await page.locator('#probe').evaluate((e) => Number(getComputedStyle(e).zIndex))).toBeGreaterThan(40);
  await page.locator('#probe').evaluate((e) => e.setAttribute('data-over-scrim', 'true'));
  expect(await page.locator('#probe').evaluate((e) => Number(getComputedStyle(e).zIndex))).toBe(55);
});

test('under a Lens that covers the room the account menu is on top, and Esc closes the menu first, then the Lens', async ({ page }) => {
  await open(page, A, LENS, '.kb-float', 200);
  await expect(root(page)).toHaveAttribute('data-kb-float', 'over');
  await page.locator('.kb-hud-avatar').press('Enter');
  const items = page.locator('.kb-account-pop [role="menuitem"]');
  await expect(items.first()).toBeVisible();
  for (let i = 0; i < await items.count(); i += 1) {
    expect(await items.nth(i).evaluate((e) => {
      e.scrollIntoView({ block: 'nearest' });
      const r = e.getBoundingClientRect();
      return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }), `item ${i}`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.kb-account-pop')).toHaveCount(0);
  await expect(page.locator('.kb-float')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.kb-float')).toHaveCount(0);
});

for (const [window, size] of [[A, 100], [A, 200], [B, 100], [B, 200]] as const) {
  test(`${window.width}px at ${size}%: the hand tip's arrow points at the rail from its panel's left edge`, async ({ page }) => {
    await open(page, window, TIPS, '.kb-tips-panel', size);
    await page.evaluate(() => dispatchEvent(new Event('resize')));
    await expect(page.locator('.kb-tips')).toHaveAttribute('data-kb-tips-place', 'right');
    await expect.poll(async () => {
      const [rail, panel, arrow, target] = [await box(page, '.kb-hud'), await box(page, '.kb-tips-panel'), await box(page, '.kb-tips-arrow'), await box(page, '.kb-hud-hand')];
      const middle = (arrow.top + arrow.bottom) / 2;
      const wanted = Math.min(Math.max((target.top + target.bottom) / 2, panel.top + 28), panel.bottom - 28);
      return Math.abs(panel.left - rail.right - 16) <= 1 && arrow.left >= rail.right - 1 && Math.abs(arrow.right - panel.left - 1) <= 1 && Math.abs(middle - wanted) <= 2;
    }).toBe(true);
  });
}

const TABS = menuEntries({ market: 'Market', vending: 'Vending Machine', trading: 'Trading Post' }, false);

for (const [window, size] of [[B, 200], [A, 100]] as const) {
  test(`${window.width}px at ${size}%: every tab, as the current one, is whole in the strip on Back's row`, async ({ page }) => {
    test.setTimeout(90_000);
    const cut: string[] = [];
    for (const tab of TABS) {
      await open(page, window, tab.to, '.kb-glass-menu-tab[aria-current="page"]', size);
      await page.waitForTimeout(150);
      const [list, current, back] = [await box(page, '.kb-glass-menu-list'), await box(page, '.kb-glass-menu-tab[aria-current="page"]'), await box(page, '.kb-glass-menu-back')];
      if (current.left < list.left - 1 || current.right > list.right + 1) cut.push(`${tab.key} ${current.width} in ${list.width}`);
      expect(Math.abs((back.top + back.bottom) / 2 - (current.top + current.bottom) / 2), tab.key).toBeLessThanOrEqual(4);
      const head = await page.locator('.kb-glass-menu-head').evaluate((e) => getComputedStyle(e).display);
      expect(head).toBe('contents');
      if (tab.pages.length > 0) {
        const strip = await box(page, '.kb-glass-menu-strip');
        expect(strip.top, tab.key).toBeGreaterThanOrEqual(current.bottom - 1);
      }
    }
    expect(cut).toEqual([]);
  });
}

for (const [window, size] of [[B, 100], [B, 200], [A, 200]] as const) {
  test(`${window.width}px at ${size}%: Tag Up's dock spans the room at its foot, and its controls are in reach`, async ({ page }) => {
    await open(page, window, DRAWING, '.kb-graffiti-dock', size);
    await expect(root(page)).toHaveAttribute('data-kb-hud', 'side');
    await expect.poll(async () => {
      const [dock, rail] = [await box(page, '.kb-graffiti-dock'), await box(page, '.kb-hud')];
      const right = await page.evaluate(() => innerWidth - (parseFloat(document.documentElement.style.getPropertyValue('--kb-float-right')) || 0));
      return Math.abs(dock.left - rail.right) <= 1 && Math.abs(dock.right - right) <= 1 && Math.abs(dock.bottom - window.height) <= 1 && dock.top >= -1;
    }).toBe(true);
    const controls = page.locator('.kb-graffiti-dock button:visible');
    for (let i = 0; i < await controls.count(); i += 1) {
      const ok = await controls.nth(i).evaluate((e) => {
        e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const r = e.getBoundingClientRect();
        return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      });
      expect(ok, `control ${i}`).toBe(true);
    }
  });
}


/** Draws an empty piece of the class at the end of the body, tall enough to have a box. */
const probe = (page: Page, id: string, classes: string) => page.evaluate(([i, c]) => {
  const e = document.createElement('div');
  e.id = i!;
  e.className = c!;
  e.innerHTML = '<div style="width: 60px; height: 20px"></div>';
  document.body.appendChild(e);
}, [id, classes]);

/** What a keyboard 150 tall and a Lens 200 wide publish on the root. */
async function keyboardAndLens(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--kb-room-foot', '150px');
    document.documentElement.style.setProperty('--kb-float-right', '200px');
  });
  await settle(page);
}

test('the toasts and captions stand on a low strip, and on a keyboard; the dock stands on the keyboard and ends at a Lens', async ({ page }) => {
  await toastsWithLens(page, A, 200);
  await probe(page, 'caption', 'kb-captions');
  await page.locator('.kb-float').getByRole('button', { name: 'As it landed' }).first().press('Enter');
  await expect(root(page)).toHaveAttribute('data-kb-float', 'low');
  await settle(page);
  const strip = (await box(page, '.kb-float')).top;
  expect(Math.abs((await box(page, '.kb-toasts')).bottom - (strip - 8))).toBeLessThanOrEqual(1);
  expect(Math.abs((await box(page, '#caption')).bottom - (strip - 10))).toBeLessThanOrEqual(1);

  await open(page, A, TOASTS, '.kb-toast');
  await probe(page, 'caption', 'kb-captions');
  await keyboardAndLens(page);
  expect(Math.abs((await box(page, '.kb-toasts')).bottom - (A.height - 158))).toBeLessThanOrEqual(1);
  expect(Math.abs((await box(page, '#caption')).bottom - (A.height - 160))).toBeLessThanOrEqual(1);
  await open(page, A, DRAWING, '.kb-graffiti-dock');
  await keyboardAndLens(page);
  const dock = await box(page, '.kb-graffiti-dock');
  expect([dock.bottom, dock.right].map(Math.round)).toEqual([A.height - 150, A.width - 200]);
});

test('a refused tip setting\'s line starts past the rail', async ({ page }) => {
  await open(page, A, TOASTS, '.kb-toast');
  await probe(page, 'refusal', 'kb-glass-pane kb-tips-refusal');
  expect((await box(page, '#refusal')).left).toBeGreaterThanOrEqual((await box(page, '.kb-hud')).right + 8);
});

test('the focus ring of "+N more" is whole inside the column', async ({ page }) => {
  await open(page, A, TOASTS, '.kb-toasts-more');
  await page.locator('.kb-toasts').evaluate((e) => { e.scrollTop = -e.scrollHeight; });
  const [more, column] = [await box(page, '.kb-toasts-more'), await box(page, '.kb-toasts')];
  expect(more.top - column.top).toBeGreaterThanOrEqual(5);
  expect(column.right - more.right).toBeGreaterThanOrEqual(4);
});
