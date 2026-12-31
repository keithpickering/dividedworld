/**
 * Acceptance: the HUD as a rail, and what clears it (docs/plans/2026-12-30-landscape-phone-plan.md, Task 2). A is 844 by 390 and
 * B 667 by 375; the rail is `.kb-hud` while the root is marked for the side HUD. Lengths hold within 1px. A part is "inside the
 * rail" by its box with its own slant taken off; the slant may reach up to 12px past the rail's right edge.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

type Size = { readonly width: number; readonly height: number };
const A: Size = { width: 844, height: 390 };
const B: Size = { width: 667, height: 375 };

const settle = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});

async function textSize(page: Page, size: number): Promise<void> {
  await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
  await settle(page);
}

/** An element's box, as drawn. */
const box = (page: Page, selector: string) => page.locator(selector).first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
});

/** Waits for the side HUD: the root's mark, and the HUD standing at the left, the window's height. */
async function expectRail(page: Page): Promise<void> {
  await expect(page.locator(':root')).toHaveAttribute('data-kb-hud', 'side');
  const height = page.viewportSize()!.height;
  await expect.poll(async () => {
    const r = await box(page, '.kb-hud');
    return Math.abs(r.left) <= 1 && Math.abs(r.top) <= 1 && Math.abs(r.height - height) <= 1 && r.width < page.viewportSize()!.width / 2;
  }, { message: 'the HUD stands at the left, as tall as the window' }).toBe(true);
}

const UPRIGHT: Size = { width: 390, height: 844 };
const SIZES = [A, B] as const;
const PINNED = ['.kb-hud-alerts', '.kb-hud-menu', '.kb-hud-hand'] as const;
const PAST_CAP = '/?fixture=boards&story=boards-00-hud-past-the-cap--past-the-cap-phone';
const DOOR = '/?fixture=boards&story=boards-00-front-door--front-door-phone';

async function open(page: Page, window: Size, size = 100, url = '/b/general', ready = '.kb-hud'): Promise<void> {
  await page.setViewportSize(window);
  await page.goto(url);
  await expect(page.locator(ready).first()).toBeVisible();
  await textSize(page, size);
}

async function openRail(page: Page, window: Size, size = 100, url = '/b/general', ready = '.kb-hud-hand'): Promise<void> {
  await open(page, window, size, url, ready);
  await expectRail(page);
}

/** A root custom property resolved to px; null where it is not set. */
const rootPx = (page: Page, name: string) => page.evaluate((n) => {
  if (getComputedStyle(document.documentElement).getPropertyValue(n).trim() === '') return null;
  const probe = document.createElement('div');
  probe.style.cssText = `position:fixed;visibility:hidden;width:var(${n})`;
  document.body.appendChild(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width;
}, name);

/** An element's layout box, with its own transform off for the reading. */
const flat = (page: Page, selector: string) => page.locator(selector).first().evaluate((e) => {
  const el = e as HTMLElement;
  const was = el.style.transform;
  el.style.transform = 'none';
  const r = el.getBoundingClientRect();
  el.style.transform = was;
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
});

const scrollRail = (page: Page, share: number) => page.evaluate((at) => {
  const rail = document.querySelector('.kb-hud')!;
  for (const e of [rail, ...rail.querySelectorAll('*')]) {
    if (e.scrollHeight > e.clientHeight) e.scrollTop = (e.scrollHeight - e.clientHeight) * at;
  }
}, share);

/** The pinned buttons that are not whole in the window, inside the rail and 48 by 48. */
async function pinnedWrong(page: Page, window: Size): Promise<string[]> {
  const rail = await box(page, '.kb-hud');
  const wrong: string[] = [];
  for (const selector of PINNED) {
    const r = await flat(page, selector);
    if (r.width < 47.9 || r.height < 47.9) wrong.push(`${selector} is ${r.width} by ${r.height}`);
    if (r.left < -1 || r.top < -1 || r.right > window.width + 1 || r.bottom > window.height + 1) wrong.push(`${selector} is not whole in the window`);
    if (r.left < rail.left - 1 || r.right > rail.right + 1 || r.top < rail.top - 1 || r.bottom > rail.bottom + 1) wrong.push(`${selector} is not inside the rail`);
  }
  return wrong;
}

for (const [size, wide] of [[100, 120], [200, 168]] as const) {
  for (const window of SIZES) {
    test(`${window.width}px at ${size}% text: the rail is ${wide} wide, at the left, and the root says so`, async ({ page }) => {
      await openRail(page, window, size);
      const rail = await box(page, '.kb-hud');
      expect(Math.abs(rail.width - wide), `the rail is ${rail.width} wide`).toBeLessThanOrEqual(1);
      await expect.poll(() => rootPx(page, '--kb-hud-side')).toBeCloseTo(wide, 0);
      await expect.poll(() => rootPx(page, '--kb-hud-measured')).toBe(0);
    });
  }
}

test('[holds] upright the HUD spans the window with its foot at the window\'s foot, and takes nothing from the side', async ({ page }) => {
  await open(page, UPRIGHT, 100, '/b/general', '.kb-hud-hand');
  const hud = await box(page, '.kb-hud');
  expect(Math.abs(hud.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(hud.width - UPRIGHT.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(hud.bottom - UPRIGHT.height)).toBeLessThanOrEqual(1);
  expect([null, 0]).toContain(await rootPx(page, '--kb-hud-side'));
});

for (const window of SIZES) {
  test(`${window.width}px: Alerts, Menu and Hand stay whole in the rail at 100, 150 and 200% text, wherever it is scrolled`, async ({ page }) => {
    test.setTimeout(90_000);
    await openRail(page, window);
    for (const size of [100, 150, 200]) {
      await textSize(page, size);
      await expectRail(page);
      for (const share of [0, 1]) {
        await scrollRail(page, share);
        expect(await pinnedWrong(page, window), `${size}% text, scrolled ${share}`).toEqual([]);
      }
      const [alerts, menu, hand] = [await flat(page, PINNED[0]), await flat(page, PINNED[1]), await flat(page, PINNED[2])];
      expect(Math.abs((alerts.top + alerts.bottom) / 2 - (menu.top + menu.bottom) / 2), `${size}%: Alerts and Menu share a row`).toBeLessThanOrEqual(1);
      expect(hand.top, `${size}%: Hand is under them`).toBeGreaterThanOrEqual(Math.max(alerts.bottom, menu.bottom) - 1);
    }
  });

  test(`${window.width}px: everything above the pinned buttons scrolls whole into view, and never covers them`, async ({ page }) => {
    test.setTimeout(90_000);
    await openRail(page, window, 100, PAST_CAP);
    await expect(page.locator('.kb-hud-orbs-note')).toBeVisible();
    for (const size of [100, 200]) {
      await textSize(page, size);
      await expectRail(page);
      const hidden = await page.evaluate((pinned) => {
        const rail = document.querySelector('.kb-hud')!;
        const above = [...rail.querySelectorAll<HTMLElement>('.kb-hud-orbs-note, a[href], button, select, input, [tabindex]:not([tabindex="-1"])')]
          .filter((e) => !pinned.some((s) => e.closest(s)) && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 1);
        return above.filter((e) => !(['start', 'center', 'nearest', 'end'] as const).some((block) => {
          e.scrollIntoView({ block });
          const top = Math.min(...pinned.slice(0, 2).map((s) => rail.querySelector(s)!.getBoundingClientRect().top));
          const r = e.getBoundingClientRect();
          return r.top >= rail.getBoundingClientRect().top - 1 && r.bottom <= top + 1 && r.left >= -1 && r.right <= rail.getBoundingClientRect().right + 12;
        })).map((e) => e.getAttribute('class') ?? e.tagName);
      }, [...PINNED]);
      expect(hidden, `${size}% text: cannot be scrolled whole above the pinned buttons`).toEqual([]);
      for (const share of [0, 0.5, 1]) {
        await scrollRail(page, share);
        for (const selector of PINNED) {
          const own = await page.locator(selector).evaluate((e) => {
            const r = e.getBoundingClientRect();
            return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
          });
          expect(own, `${size}%, scrolled ${share}: the middle of ${selector} is its own`).toBe(true);
        }
      }
    }
  });

  test(`${window.width}px: a 40-letter mask name shows whole`, async ({ page }) => {
    test.setTimeout(90_000);
    await openRail(page, window);
    for (const size of [100, 200]) {
      await textSize(page, size);
      await expectRail(page);
      await page.evaluate(() => {
        document.querySelector('.kb-hud-picked')!.textContent = 'The Extraordinarily Long Name of Gloomba';
        dispatchEvent(new Event('resize'));
      });
      await settle(page);
      const wrong = () => page.evaluate(() => {
        const rail = document.querySelector('.kb-hud')!.getBoundingClientRect();
        const picked = document.querySelector('.kb-hud-picked')!;
        const pick = document.querySelector('.kb-hud-pick')!;
        const range = document.createRange();
        range.selectNodeContents(picked);
        const lines = () => [...range.getClientRects()].filter((r) => r.width > 0);
        const out: string[] = [];
        const outer = pick.getBoundingClientRect();
        if (outer.left < rail.left - 1 || outer.right > rail.right + 1) out.push('the picker\'s box leaves the rail');
        for (const r of lines()) {
          if (r.left < outer.left - 1 || r.right > outer.right + 1 || r.top < outer.top - 1 || r.bottom > outer.bottom + 1) out.push('a line leaves the picker\'s box');
        }
        const scrollers: Element[] = [];
        for (let e: Element | null = picked.parentElement; e && e !== document.body; e = e.parentElement) {
          if (/auto|scroll/u.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight) scrollers.push(e);
        }
        for (const which of [0, -1]) {
          for (const e of scrollers) e.scrollTop += lines().at(which)!.top - e.getBoundingClientRect().top - 4;
          const r = lines().at(which)!;
          const foot = Math.min(...['.kb-hud-alerts', '.kb-hud-menu'].map((s) => document.querySelector(s)!.getBoundingClientRect().top));
          if (r.top < rail.top - 1 || r.bottom > foot + 1) out.push(`the ${which === 0 ? 'first' : 'last'} line cannot be scrolled whole above the pinned buttons`);
        }
        return out;
      });
      await expect.poll(wrong, { message: `${size}% text` }).toEqual([]);
    }
  });

  test(`${window.width}px: "Posting as" is whole in the rail, and stays the picker's name at 200%`, async ({ page }) => {
    await openRail(page, window);
    const label = page.locator('.kb-hud-swap-label');
    const [r, rail] = [await box(page, '.kb-hud-swap-label'), await box(page, '.kb-hud')];
    expect(r.width).toBeGreaterThan(1);
    expect(r.left).toBeGreaterThanOrEqual(rail.left - 1);
    expect(r.right).toBeLessThanOrEqual(rail.right + 1);
    expect(r.top).toBeGreaterThanOrEqual(rail.top - 1);
    expect(r.bottom).toBeLessThanOrEqual(rail.bottom + 1);
    expect(await label.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    await textSize(page, 200);
    await expectRail(page);
    await expect(page.locator('.kb-hud').getByRole('combobox')).toHaveAccessibleName('Posting as');
  });
}

test('at A the avatar, picker, orbs and Alerts stand top to bottom, whole in the rail', async ({ page }) => {
  await openRail(page, A);
  const rail = await box(page, '.kb-hud');
  const middles: number[] = [];
  for (const selector of ['.kb-hud-avatar', '.kb-hud-select', '.kb-hud-orbs', '.kb-hud-alerts']) {
    await expect(page.locator(selector)).toBeVisible();
    const r = await flat(page, selector);
    middles.push((r.top + r.bottom) / 2);
    if (selector === '.kb-hud-select' || selector === '.kb-hud-orbs') {
      expect(r.left, selector).toBeGreaterThanOrEqual(rail.left - 1);
      expect(r.right, selector).toBeLessThanOrEqual(rail.right + 1);
      expect(r.top, selector).toBeGreaterThanOrEqual(-1);
      expect(r.bottom, selector).toBeLessThanOrEqual(A.height + 1);
    }
  }
  expect(middles).toEqual([...middles].sort((a, b) => a - b));
});

for (const window of SIZES) {
  test(`${window.width}px: no control of the rail reaches more than 12px past it, at 100, 150 and 200% text`, async ({ page }) => {
    test.setTimeout(60_000);
    await openRail(page, window);
    for (const size of [100, 150, 200]) {
      await textSize(page, size);
      await expectRail(page);
      const past = await page.evaluate(() => {
        const rail = document.querySelector('.kb-hud')!;
        const edge = rail.getBoundingClientRect().right;
        return [...rail.querySelectorAll<HTMLElement>('a[href], button, select, input, [tabindex]:not([tabindex="-1"])')]
          .filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().right > edge + 12)
          .map((e) => e.getAttribute('class') ?? e.tagName);
      });
      expect(past, `${size}% text`).toEqual([]);
    }
  });

  test(`${window.width}px: the board stands right of the rail and nothing scrolls sideways, at 100, 150 and 200% text`, async ({ page }) => {
    test.setTimeout(60_000);
    await openRail(page, window);
    for (const size of [100, 150, 200]) {
      await textSize(page, size);
      await expectRail(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${size}%: sideways`).toBeLessThanOrEqual(0);
      const edge = (await box(page, '.kb-hud')).right;
      for (const selector of ['.kb-page', '.kb-titlebar', '.kb-tb']) {
        await expect.poll(async () => (await box(page, selector)).left, { message: `${size}%: ${selector}` }).toBeGreaterThanOrEqual(edge - 1);
      }
    }
  });
}

test('turning upright and back keeps the same HUD and the mask picked', async ({ page }) => {
  await openRail(page, A);
  const picker = page.locator('.kb-hud').getByRole('combobox', { name: 'Posting as' });
  const other = await picker.evaluate((s) => [...(s as HTMLSelectElement).options].find((o) => !o.selected)!.value);
  await picker.selectOption(other);
  await page.locator('.kb-hud').evaluate((e) => { (e as unknown as { kept: number }).kept = 7; });
  await page.setViewportSize(UPRIGHT);
  await expect(page.locator(':root')).not.toHaveAttribute('data-kb-hud', /.*/u);
  await page.setViewportSize(A);
  await expectRail(page);
  expect(await page.locator('.kb-hud').evaluate((e) => (e as unknown as { kept?: number }).kept)).toBe(7);
  await expect(picker).toHaveValue(other);
});

/** The rail's controls in the order Tab reaches them, from the top of the document. */
async function tabbed(page: Page): Promise<string[]> {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
  const seen: string[] = [];
  for (let i = 0; i < 400; i += 1) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const e = document.activeElement;
      return e?.closest('.kb-hud') ? `${e.tagName} ${e.getAttribute('class') ?? ''} ${e.getAttribute('aria-label') ?? ''}` : null;
    });
    if (at !== null) {
      if (seen.includes(at)) break;
      seen.push(at);
    } else if (seen.length > 0) break;
  }
  return seen;
}

test('Tab moves through the rail in the order it moves through the HUD upright', async ({ page }) => {
  test.setTimeout(90_000);
  await openRail(page, A);
  const side = await tabbed(page);
  await page.setViewportSize(UPRIGHT);
  await expect(page.locator(':root')).not.toHaveAttribute('data-kb-hud', /.*/u);
  await settle(page);
  const upright = await tabbed(page);
  expect(upright.length).toBeGreaterThan(3);
  expect(side).toEqual(upright);
});

test('at A the account menu opens whole in the window, right of the avatar', async ({ page }) => {
  await openRail(page, A);
  const avatar = page.locator('.kb-hud-avatar');
  const right = (await flat(page, '.kb-hud-avatar')).right;
  await avatar.press('Enter');
  await expect(avatar).toHaveAttribute('aria-expanded', 'true');
  const id = (await avatar.getAttribute('aria-controls')) ?? 'kb-hud-account';
  const menu = `[id="${id}"]`;
  await expect(page.locator(menu)).toBeVisible();
  await settle(page);
  const r = await box(page, menu);
  expect(r.left, 'starts right of the avatar').toBeGreaterThanOrEqual(right - 1);
  expect(r.top).toBeGreaterThanOrEqual(-1);
  expect(r.right).toBeLessThanOrEqual(A.width + 1);
  expect(r.bottom).toBeLessThanOrEqual(A.height + 1);
});

for (const [size, wide] of [[100, 176], [200, 248]] as const) {
  for (const window of SIZES) {
    test(`signed out at ${window.width}px, ${size}% text: the rail is ${wide} wide with Register and Sign in whole`, async ({ page }) => {
      await openRail(page, window, size, DOOR, '.kb-hud-door-actions');
      const rail = await box(page, '.kb-hud');
      expect(Math.abs(rail.width - wide), `the rail is ${rail.width} wide`).toBeLessThanOrEqual(1);
      for (const name of ['Register', 'Sign in']) {
        const link = page.locator('.kb-hud-door-actions').getByRole('link', { name });
        await expect(link).toBeVisible();
        const r = await link.evaluate((e) => {
          const el = e as HTMLElement;
          const was = el.style.transform;
          el.style.transform = 'none';
          const b = el.getBoundingClientRect();
          el.style.transform = was;
          return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
        });
        expect(r.left, name).toBeGreaterThanOrEqual(-1);
        expect(r.right, name).toBeLessThanOrEqual(rail.right + 1);
        expect(r.top, name).toBeGreaterThanOrEqual(-1);
        expect(r.bottom, name).toBeLessThanOrEqual(window.height + 1);
      }
    });
  }
}

/** A settlement job that stopped days ago, seeded before the boot reads it (e2e/hud-late-note.spec.ts). */
const seedLate = (page: Page) => page.addInitScript(() => {
  let demo: unknown;
  Object.defineProperty(globalThis, '__kbDemo', {
    configurable: true,
    get: () => demo,
    set: (v: unknown) => {
      demo = v;
      (globalThis as unknown as { __kbFake: { seed: { job(name: string, row: { lastOkAt: string }): void } } }).__kbFake.seed.job('kayfabb-settle', { lastOkAt: new Date(Date.now() - 3 * 86_400_000).toISOString() });
    },
  });
});

test('the late settlement\'s note stands at the window\'s foot, right of the rail, and its height is measured', async ({ page }) => {
  await seedLate(page);
  await openRail(page, A);
  const note = page.locator('.kb-hud-late');
  await expect(note).toBeVisible();
  await settle(page);
  const [r, rail] = [await box(page, '.kb-hud-late'), await box(page, '.kb-hud')];
  expect(Math.abs(r.bottom - A.height), `the note's foot is at ${r.bottom}`).toBeLessThanOrEqual(1);
  expect(r.left).toBeGreaterThanOrEqual(rail.right - 1);
  await expect.poll(async () => Math.abs((await rootPx(page, '--kb-hud-measured'))! - r.height)).toBeLessThanOrEqual(1);
});

test('with the visual viewport 200 tall the room\'s foot is 190px, and 0px when zoomed', async ({ page }) => {
  await page.addInitScript(() => {
    const view = Object.assign(new EventTarget(), { width: 844, height: 200, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => view });
  });
  await openRail(page, A);
  await page.evaluate(() => visualViewport!.dispatchEvent(new Event('resize')));
  await expect.poll(() => rootPx(page, '--kb-room-foot')).toBe(190);
  await page.evaluate(() => {
    (visualViewport as unknown as { scale: number }).scale = 2;
    visualViewport!.dispatchEvent(new Event('resize'));
  });
  await expect.poll(() => rootPx(page, '--kb-room-foot')).toBe(0);
});
