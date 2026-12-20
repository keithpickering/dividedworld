/**
 * The phone HUD's buttons (issue #2018, and the owner's answer on it): Alerts and Menu are exactly equal in width, the wider of what
 * the two need, and Hand takes the rest. Where the buttons share the controls' one row with the Posting-as picker (100% text), the
 * three are one cluster as wide as its widest state needs, the default one or the card-armed one, and no wider; it keeps that width
 * when a card is armed or put back, and the picker takes the rest of the row. Where they have a row of their own (past 100% text),
 * Hand takes the rest of that row. Held at phone widths from 320px, at each text size, with and without a count on the bell.
 *
 * Boxes are read with each button's skew taken off for the moment of the reading: the skew is a transform, so it moves no layout,
 * and a skewed box's bounding rectangle is wider than the box by its lean.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

/** Two layout units: Chrome snaps layout boxes to 1/64 px, and an edge read against a sum of two can be one unit off each way. */
const NEAR = 2 / 64;
/** The armed Hand's widest, the 8rem its label wraps in (frame.css; the owner's answer on #2018, which took it from 9rem), at the root's 16px at 100% text. */
const ARMED_CAP = 128;

const PAGES = {
  'no count on the bell': '/?fixture=boards&story=boards-00-hud-past-the-cap--within-the-cap-phone',
  'a count on the bell': '/?fixture=boards&moment=02-phone',
} as const;

type Box = { left: number; right: number; width: number };
type Read = { alerts: Box | null; menu: Box; hand: Box; picker: Box; handNeeds: number; hold: number | null; gap: number; start: number; end: number; armed: boolean; count: boolean };

const read = (page: Page): Promise<Read> =>
  page.evaluate(() => {
    const box = (e: HTMLElement): Box => {
      const was = e.style.transform;
      e.style.transform = 'none';
      const r = e.getBoundingClientRect();
      e.style.transform = was;
      return { left: r.left, right: r.right, width: r.width };
    };
    const one = (s: string) => document.querySelector<HTMLElement>(s)!;
    const alerts = one('.kb-hud-alerts');
    const hand = one('.kb-hud-hand');
    const bar = one('.kb-hud-bar');
    const b = bar.getBoundingClientRect();
    const cs = getComputedStyle(bar);
    /* What the default Hand needs: its own width with nothing stretching it. */
    const was = hand.style.width;
    hand.style.width = 'max-content';
    const handNeeds = box(hand).width;
    hand.style.width = was;
    const hold = document.querySelector<HTMLElement>('.kb-hud-hand-hold');
    return {
      hold: hold ? box(hold).width : null,
      alerts: getComputedStyle(alerts).visibility === 'visible' && getComputedStyle(alerts).display !== 'none' ? box(alerts) : null,
      menu: box(one('.kb-hud-menu')),
      picker: box(one('.kb-hud-swap')),
      hand: box(hand),
      handNeeds,
      gap: parseFloat(cs.columnGap),
      start: b.left + parseFloat(cs.paddingLeft),
      end: b.right - parseFloat(cs.paddingRight),
      armed: hand.hasAttribute('data-kb-armed'),
      count: alerts.querySelector('.kb-hud-alerts-count') !== null,
    };
  });

async function open(page: Page, url: string, width: number, size: string) {
  await page.setViewportSize({ width, height: 844 });
  await page.goto(url);
  await expect(page.locator('.kb-hud-hand')).toBeVisible();
  await expect(page.locator(':root')).toHaveAttribute('data-kb-layout', 'phone');
  if (size !== '100') await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', s), size);
  /* Every face loaded before a box is read, so no reading is taken across a font's swap. */
  await page.evaluate(() => document.fonts.ready);
}

/** Arms the hand's card of this name: the phone puts the sheet away and the Hand button holds the card's name. */
async function arm(page: Page, name: string) {
  await page.locator('.kb-hud-hand').click();
  await page.locator('.kb-hand-card', { hasText: name }).locator('> button').click();
  await expect(page.locator('.kb-hud-hand[data-kb-armed]')).toContainText(name);
}

/** Puts the armed card back: one press of the Hand button. */
async function putBack(page: Page) {
  await page.locator('.kb-hud-hand[data-kb-armed]').click();
  await expect(page.locator('.kb-hud-hand[data-kb-armed]')).toHaveCount(0);
}

function equalPair(r: Read, where: string) {
  expect(r.alerts, `${where}: the bell is shown`).not.toBeNull();
  expect(Math.abs(r.alerts!.width - r.menu.width), `${where}: Alerts ${r.alerts!.width}px and Menu ${r.menu.width}px are one width`).toBeLessThanOrEqual(NEAR);
}

function near(actual: number, expected: number, what: string) {
  expect(Math.abs(actual - expected), `${what}: ${actual} against ${expected}`).toBeLessThanOrEqual(NEAR);
}

for (const width of [320, 360, 412, 768]) {
  for (const [what, url] of Object.entries(PAGES)) {
    test(`phone ${width}px, 100% text, ${what}: Alerts and Menu are one width, and Hand takes the rest of a cluster as wide as its widest state needs`, async ({ page }) => {
      await open(page, url, width, '100');
      const r = await read(page);
      expect(r.count, 'the page has the count it is named for').toBe(what === 'a count on the bell');
      const where = `${width}px, ${what}`;
      equalPair(r, where);
      const e = r.menu.width;
      /* In order, one gap apart, the cluster ending at the bar's content edge. */
      near(r.menu.left - r.alerts!.right, r.gap, `${where}: Alerts to Menu`);
      near(r.hand.left - r.menu.right, r.gap, `${where}: Menu to Hand`);
      near(r.hand.right, r.end, `${where}: Hand ends at the bar's content edge`);
      /* The picker takes everything else in the row: it reaches the cluster, one gap short. */
      near(r.alerts!.left - r.picker.right, r.gap, `${where}: the picker reaches the cluster`);
      /* As wide as the wider of the two states needs, and no wider: the default (Alerts, Menu and Hand at its own width) or the armed (Menu and the armed Hand at its widest). */
      const cluster = r.hand.right - r.alerts!.left;
      near(cluster, Math.max(2 * e + 2 * r.gap + r.handNeeds, e + r.gap + ARMED_CAP), `${where}: the cluster's width`);
      expect(r.hand.width, `${where}: Hand is at least what it needs`).toBeGreaterThanOrEqual(r.handNeeds - NEAR);
      /* The unseen hold that keeps the default Hand's need while a card is armed is exactly that need, so the two cannot drift apart. */
      expect(r.hold, `${where}: the Hand's hold is drawn`).not.toBeNull();
      near(r.hold!, r.handNeeds, `${where}: the hold is the default Hand's width`);
    });
  }

  test(`phone ${width}px, 100% text: arming a card and putting it back keeps the cluster's width; armed, Hand takes the bell's room`, async ({ page }) => {
    await open(page, PAGES['a count on the bell'], width, '100');
    const at = await read(page);
    const left = at.alerts!.left;
    /* Stick Around's armed words are wider than the 8rem they wrap in, the case that could widen the cluster. */
    const name = 'Stick Around';
    await arm(page, name);
    const r = await read(page);
    expect(r.armed).toBe(true);
    expect(r.alerts, `${name} armed: the bell steps aside`).toBeNull();
    near(r.menu.width, at.menu.width, `${name} armed: Menu keeps its width`);
    near(r.menu.left, left, `${name} armed: the cluster starts where it did`);
    near(r.hand.left - r.menu.right, r.gap, `${name} armed: Menu to Hand`);
    near(r.hand.right, r.end, `${name} armed: Hand ends at the bar's content edge`);
    await putBack(page);
    const back = await read(page);
    near(back.alerts!.left, left, `${name} put back: the cluster starts where it did`);
    near(back.hand.right, at.hand.right, `${name} put back: Hand ends where it did`);
  });

  for (const size of ['125', '150', '200']) {
    for (const [what, url] of Object.entries(PAGES)) {
      test(`phone ${width}px, ${size}% text, ${what}: the buttons' own row is Menu and Alerts at one width, and Hand takes the rest`, async ({ page }) => {
        await open(page, url, width, size);
        const r = await read(page);
        const where = `${width}px, ${size}%, ${what}`;
        equalPair(r, where);
        near(r.menu.left, r.start, `${where}: Menu starts the row`);
        near(r.alerts!.left - r.menu.right, r.gap, `${where}: Menu to Alerts`);
        near(r.hand.left - r.alerts!.right, r.gap, `${where}: Alerts to Hand`);
        near(r.hand.right, r.end, `${where}: Hand ends the row`);
      });
    }

    test(`phone ${width}px, ${size}% text: armed, Hand takes the rest of the buttons' row from Menu on`, async ({ page }) => {
      await open(page, PAGES['a count on the bell'], width, size);
      const at = await read(page);
      await arm(page, 'Stick Around');
      const r = await read(page);
      expect(r.alerts, 'the bell steps aside').toBeNull();
      near(r.menu.width, at.menu.width, 'Menu keeps its width');
      near(r.menu.left, r.start, 'Menu starts the row');
      near(r.hand.left - r.menu.right, r.gap, 'Menu to Hand');
      near(r.hand.right, r.end, 'Hand ends the row');
    });
  }
}

/*
 * The cluster is as wide as its armed state, so the picker beside it is what is left of the row: at every phone width the demo's
 * longest mask name, Pipewrench, still stands whole in it, with a card armed and without (the owner's answer on #2018 took the
 * armed cap to 8rem for this). Read every 2px from 320 to 430 (issue #2043): the avatar is drawn from 372px up, and the picker is narrowest
 * at 320 and at 372 (96px).
 */
async function brokenName(page: Page, name: string) {
  await expect(page.locator('.kb-hud-picked')).toHaveText(name);
  return page.evaluate((shown) => {
    const drawn = document.querySelector<HTMLElement>('.kb-hud-picked')!;
    const text = drawn.firstChild as Text;
    const range = document.createRange();
    const lines: string[] = [];
    let current = '';
    let top = Number.NaN;
    for (let i = 0; i < text.length; i += 1) {
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      const t = Math.round(range.getBoundingClientRect().top);
      if (t !== top) { if (current !== '') lines.push(current); current = ''; top = t; }
      current += text.data.charAt(i);
    }
    if (current !== '') lines.push(current);
    const broken = shown.split(' ').filter((w) => !lines.some((l) => l.includes(w)));
    return { broken, lines, cut: drawn.scrollWidth > drawn.clientWidth };
  }, name);
}

for (const armed of [false, true]) {
  test(`phones 320px to 430px, 100% text${armed ? ', a card armed' : ''}: Pipewrench stands whole in the picker beside the cluster`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/b/general');
    const picker = page.getByRole('region', { name: 'Game HUD' }).getByRole('combobox', { name: 'Posting as' });
    await picker.selectOption({ label: 'Pipewrench' });
    await page.evaluate(() => document.fonts.ready);
    if (armed) await arm(page, 'Stick Around');
    for (let width = 320; width <= 430; width += 2) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const r = await brokenName(page, 'Pipewrench');
      expect(r.broken, `${width}px: a word is broken inside (${r.lines.join(' / ')})`).toEqual([]);
      expect(r.cut, `${width}px: the name's element is clipped`).toBe(false);
    }
  });
}

/*
 * The bell and Menu are 48px square on every phone (the least width of a finger's target; Hand keeps 60), and where the avatar is not
 * drawn (below 372px) the picker starts at the bar's content edge, taking the empty avatar column (issue #2043).
 */
for (const size of ['100', '200'] as const) {
  test(`phone 360px, ${size}% text: the bell and Menu are 48 by 48, and the picker starts at the bar content edge where the avatar is hidden`, async ({ page }) => {
    await open(page, PAGES['a count on the bell'], 360, size);
    const r = await read(page);
    expect(r.alerts, 'the bell is shown').not.toBeNull();
    near(r.alerts!.width, 48, 'the bell is 48px wide');
    near(r.menu.width, 48, 'Menu is 48px wide');
    expect(await page.locator('.kb-hud-avatar').evaluate((e) => getComputedStyle(e).display)).toBe('none');
    near(r.picker.left, r.start, "the picker's left edge is the bar's content edge");
  });
}
