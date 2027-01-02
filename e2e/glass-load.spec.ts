import { expect, test, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';

/**
 * The glass-load design's end to end (docs/plans/2026-11-07-glass-load-plan.md, Task 16): the demo world with every api answer 300 ms
 * late (`?latency=`, web/src/data/backend.ts), so a screen's wait can be watched. A glass screen opens only once its data is in, over
 * the screen the player pressed from; the control pressed spins meanwhile, and a failed load says so and can be tried again
 * (`?fail=<rpc>`, which fails that call's first answer only, in the same builds as the latency).
 */
test.use({ deviceScaleFactor: 1, viewport: { width: 1440, height: 900 } });

const LATENCY = 'latency=300';
const menu = (page: Page) => page.getByRole('navigation', { name: 'Menu' });
const logTab = (page: Page) => menu(page).getByRole('link', { name: 'Log' });
/* A tab's wait is the bar's one spinner in its upper right corner; the tab itself keeps its shape. */
const corner = (page: Page) => menu(page).locator('.kb-glass-menu-corner[data-kb-on]');
const roster = (page: Page) => page.locator('.kb-roster-card');
const logLines = (page: Page) => page.locator('.kb-glass-screen tr[data-kb-kind]');
type E2eWindow = typeof globalThis & { readonly __kbFake: Fake };

async function openRoster(page: Page, query = LATENCY) {
  await page.goto(`/characters?${query}`);
  await expect(roster(page).first()).toBeVisible();
}

/** The avatar is a menu button: My characters is its first item. */
async function toMyCharacters(page: Page) {
  await page.locator('.kb-hud-avatar').click();
  await page.getByRole('menuitem', { name: 'My characters' }).click();
}

test('from a board, the HUD avatar spins and the board stays until My characters lands, over a complete roster', async ({ page }) => {
  await page.goto(`/b/general?${LATENCY}`);
  const avatar = page.locator('.kb-hud-avatar');
  await expect(avatar).toBeVisible();
  await expect(page.locator('.kb-thread-list')).toBeVisible();
  /* The frame the glass mounts in: are the roster's panels already in it? */
  await page.evaluate(() => {
    const w = window as unknown as { __mount: { cards: number } | null };
    w.__mount = null;
    new MutationObserver(() => {
      if (w.__mount === null && document.querySelector('[data-kb-world="glass"] .kb-glass-page') !== null) {
        w.__mount = { cards: document.querySelectorAll('[data-kb-world="glass"] .kb-roster-card').length };
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  await toMyCharacters(page);
  await expect(avatar.locator('.kb-spinner')).toBeVisible();
  await expect(page.locator('.kb-thread-list')).toBeVisible();
  await expect(page.locator('.kb-glass-page')).toHaveCount(0);
  await expect(roster(page).first()).toBeVisible();
  const mount = await page.evaluate(() => (window as unknown as { __mount: { cards: number } | null }).__mount);
  expect(mount).not.toBeNull();
  expect(mount!.cards).toBeGreaterThan(0);
  await expect(avatar.locator('.kb-spinner')).toHaveCount(0);
});

test('from My characters, the Log tab keeps the roster and spins, and the Log has its lines when its entrance starts', async ({ page }) => {
  await openRoster(page);
  await page.evaluate(() => {
    const w = window as unknown as { __entered: { lines: number } | null };
    w.__entered = null;
    new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) {
        if (w.__entered === null && n instanceof HTMLElement && n.matches('.kb-glass-screen') && n.querySelector('.kb-roster-card') === null) {
          w.__entered = { lines: n.querySelectorAll('tr[data-kb-kind]').length };
        }
      }
    }).observe(document.querySelector('main')!, { childList: true, subtree: true });
  });
  await logTab(page).click();
  await expect(logTab(page)).toHaveAttribute('data-kb-pending', '');
  await expect(corner(page).locator('.kb-spinner')).toBeVisible();
  await expect(logTab(page).locator('.kb-spinner')).toHaveCount(0);
  await expect(roster(page).first()).toBeVisible();
  await expect(logLines(page).first()).toBeVisible();
  const entered = await page.evaluate(() => (window as unknown as { __entered: { lines: number } | null }).__entered);
  expect(entered).not.toBeNull();
  expect(entered!.lines).toBeGreaterThan(0);
  await expect(logTab(page)).not.toHaveAttribute('data-kb-pending', '');
});

test('a hover on the Log tab and then a press shows no spinner: the load was read ahead', async ({ page }) => {
  await openRoster(page);
  await logTab(page).hover();
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const w = window as unknown as { __spun: boolean };
    w.__spun = false;
    const look = () => { if (document.querySelector('.kb-glass-menu .kb-spinner, .kb-glass-menu [data-kb-pending]') !== null) w.__spun = true; requestAnimationFrame(look); };
    look();
  });
  await logTab(page).click();
  await expect(logLines(page).first()).toBeVisible({ timeout: 250 });
  expect(await page.evaluate(() => (window as unknown as { __spun: boolean }).__spun)).toBe(false);
});

test('Escape during a load leaves the old screen', async ({ page }) => {
  await page.goto(`/b/general?${LATENCY}`);
  await expect(page.locator('.kb-thread-list')).toBeVisible();
  await toMyCharacters(page);
  await expect(page.locator('.kb-hud-avatar .kb-spinner')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  await expect(page.locator('.kb-glass-page')).toHaveCount(0);
  await expect(page.locator('.kb-thread-list')).toBeVisible();
  await expect(page.locator('.kb-hud-avatar .kb-spinner')).toHaveCount(0);
  await expect(page).toHaveURL((u) => u.pathname === '/b/general');
});

test('the reveal overlay opens with its boards, with no wait', async ({ page }) => {
  await openRoster(page);
  await page.getByRole('button', { name: /^Reveal .+'s class$/ }).first().click();
  const dialog = page.locator('.kb-reveal-dialog');
  await expect(dialog).toBeVisible({ timeout: 150 });
  expect(await dialog.locator('option').count()).toBeGreaterThan(0);
});

test('a failed load says so, and Try again loads it', async ({ page }) => {
  await page.goto(`/log?${LATENCY}&fail=log_page`);
  await expect(page.getByRole('heading', { name: 'Error' })).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(logLines(page).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Error' })).toHaveCount(0);
});

test('a Try again that fails too says so under the buttons, in the panel, and keeps focus', async ({ page }) => {
  await page.goto(`/log?${LATENCY}&fail=log_page`);
  const again = page.getByRole('button', { name: 'Try again' });
  await expect(again).toBeVisible();
  await page.evaluate(() => { (globalThis as E2eWindow).__kbFake.logPage = () => Promise.reject(new Error('down')); });
  await again.click();
  await expect(again).toHaveAttribute('aria-busy', 'true');
  const said = page.locator('.kb-glass-unavailable-panel').getByRole('alert');
  await expect(said).toBeVisible();
  await expect(again).toBeFocused();
  expect(await said.evaluate((e) => {
    const probe = e.parentElement!.appendChild(document.createElement('span'));
    probe.style.color = 'var(--kb-glass-over)';
    const same = getComputedStyle(probe).color === getComputedStyle(e).color;
    probe.remove();
    return same;
  }), 'in the color the glass says a failure in').toBe(true);
  const [button, line, panel] = [(await again.boundingBox())!, (await said.boundingBox())!, (await page.locator('.kb-glass-unavailable-panel').boundingBox())!];
  expect(line.y - (button.y + button.height), 'a gap under the buttons').toBeGreaterThan(4);
  expect(line.y - (button.y + button.height), 'and no more than one').toBeLessThan(40);
  expect(line.y + line.height, 'inside the panel').toBeLessThan(panel.y + panel.height - 4);
});

/* The spinner's bars exist only while the load is out, so the wait is long and every read of them is one evaluate. */
const SLOW = 'latency=1500';
const barsNow = (page: Page) => corner(page).locator('.kb-spinner > i').evaluateAll((els) => els.map((e) => ({ name: getComputedStyle(e).animationName, running: e.getAnimations().length })));

for (const motion of ['reduce', 'full'] as const) {
  test(`with Motion ${motion === 'reduce' ? 'Off' : 'on'}, the spinner's bars ${motion === 'reduce' ? 'stand still' : 'move'}`, async ({ page }) => {
    await page.goto(`/characters?${SLOW}`);
    await page.waitForFunction(() => '__kbFake' in globalThis);
    await page.evaluate(async (m) => { await (globalThis as E2eWindow).__kbFake.setPreferences({ motion: m }); }, motion);
    await page.reload();
    await expect(roster(page).first()).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-kb-motion', motion);
    await logTab(page).click();
    await expect(corner(page).locator('.kb-spinner > i')).toHaveCount(4);
    const bars = await barsNow(page);
    expect(bars).toHaveLength(4);
    for (const b of bars) {
      if (motion === 'reduce') { expect(b.name).toBe('none'); expect(b.running).toBe(0); } else { expect(b.name).not.toBe('none'); expect(b.running).toBeGreaterThan(0); }
    }
  });
}

/* The HUD's Menu and Alerts keep their shape while they wait, and the spinner sits at the center of each (base.css's upright wrapper once left it at the corner). */
for (const [layout, viewport] of [['Main', { width: 1440, height: 900 }], ['Phone', { width: 390, height: 800 }]] as const) {
  for (const control of ['.kb-hud-menu', '.kb-hud-alerts']) {
    test(`on the ${layout} board, ${control} keeps its size and centers its spinner while it waits`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(`/b/general?${SLOW}`);
      const button = page.locator(control);
      await expect(button).toBeVisible();
      const before = await button.boundingBox();
      await button.click();
      const spinner = button.locator('.kb-spinner');
      await expect(spinner).toBeVisible();
      const [box, bars] = await Promise.all([button.boundingBox(), spinner.boundingBox()]);
      expect(box!.width).toBeCloseTo(before!.width, 0);
      expect(box!.height).toBeCloseTo(before!.height, 0);
      expect(bars!.x + bars!.width / 2).toBeCloseTo(box!.x + box!.width / 2, 0);
      expect(bars!.y + bars!.height / 2).toBeCloseTo(box!.y + box!.height / 2, 0);
    });
  }
}

/* The box the plate slides in is still and clips it, so the plate itself is read: slid in it lies over the box, and with motion off nothing slides. */
test('the corner plate slides over its box, and with motion off it is there at once', async ({ page }) => {
  await openRoster(page, 'latency=2000');
  const press = async () => {
    await logTab(page).evaluate((e) => (e as HTMLElement).click());
    await expect(corner(page)).toBeVisible();
  };
  const plate = corner(page).locator('.kb-glass-menu-plate');
  const read = () => plate.evaluate((e) => ({
    off: Math.round(e.getBoundingClientRect().left - e.parentElement!.getBoundingClientRect().left),
    takes: getComputedStyle(e).transitionDuration,
  }));
  await press();
  await expect.poll(read).toEqual({ off: 0, takes: '0.22s' });
  await page.evaluate(async () => { await (globalThis as unknown as E2eWindow).__kbFake.setPreferences({ motion: 'reduce' }); });
  await openRoster(page, 'latency=2000');
  await expect(page.locator('html')).toHaveAttribute('data-kb-motion', 'reduce');
  await press();
  expect(await read()).toEqual({ off: 0, takes: '0s' });
});

/* The HUD's waits past loading-hud.acceptance.spec.ts: the rail, forced colors, a wallet that has just filled, a board that is leaving, and a row. */
const orbs = (page: Page) => page.locator('.kb-hud-orbs .kb-orb');
/** Opens a board and presses with no pointer near, so nothing is read ahead and no lit state is drawn. */
async function hudAt(page: Page, query: string) {
  await page.goto(`/b/general?${query}`);
  await expect(page.locator('.kb-thread-list')).toBeVisible();
  await expect(orbs(page)).toHaveCount(6);
}
const pressed = (page: Page, selector: string) => page.locator(selector).evaluate((e) => (e as HTMLElement).click());

test('in the rail of a phone held sideways, the orbs wave through both rows in reading order', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await hudAt(page, SLOW);
  await expect(page.locator('html')).toHaveAttribute('data-kb-hud', 'side');
  /* Where each orb stands, before it moves. */
  const at = await orbs(page).evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), r.left] as const; }));
  expect(new Set(at.map(([top]) => top)).size, 'the orbs stand in two rows').toBe(2);
  await pressed(page, '.kb-hud-orbs');
  await expect(page.locator('.kb-hud-orbs')).toHaveAttribute('data-kb-waiting', 'box');
  const delays = await orbs(page).evaluateAll((all) => all.map((e) => parseFloat(getComputedStyle(e).animationDelay) * 1000));
  const reading = at.map((place, i) => ({ place, delay: delays[i]! })).sort((a, b) => a.place[0] - b.place[0] || a.place[1] - b.place[1]);
  reading.forEach(({ delay }, i) => expect(delay).toBeCloseTo(i * 90, 3));
});

test('in forced colors, which drops the orbs\' colors, the waiting orbs have the line too', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await hudAt(page, SLOW);
  await pressed(page, '.kb-hud-orbs');
  await expect(page.locator('.kb-hud-orbs > .kb-wait-line')).toBeVisible();
});

test('an orb a settlement filled does not flash again as the wave ends', async ({ page }) => {
  await hudAt(page, SLOW);
  const flashes = await page.evaluate(async () => {
    const orb = [...document.querySelectorAll('.kb-hud-orbs .kb-orb')].at(-1)!;
    const started: string[] = [];
    orb.addEventListener('animationstart', (e) => { started.push((e as AnimationEvent).animationName); });
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    orb.classList.add('kb-orb--flash');
    await wait(800);
    document.querySelector<HTMLElement>('.kb-hud-orbs')!.click();
    /* The wave reaches the last orb 450 ms after it is shown. */
    await wait(900);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await wait(400);
    return { started, waiting: document.querySelector('.kb-hud-orbs')!.hasAttribute('data-kb-waiting') };
  });
  expect(flashes.waiting).toBe(false);
  expect(flashes.started.filter((name) => name === 'kb-orb-flash')).toHaveLength(1);
  expect(flashes.started, 'the wave ran between').toContain('kb-hud-orb-wave');
});

test('a board that leaves before the meter is due never shows it', async ({ page }) => {
  await hudAt(page, 'latency=60');
  const shown = await page.evaluate(async () => {
    const menu = document.querySelector<HTMLElement>('.kb-hud-menu')!;
    let meters = 0;
    new MutationObserver(() => { if (menu.querySelector('.kb-spinner')) meters += 1; }).observe(menu, { childList: true, subtree: true });
    menu.click();
    const until = performance.now() + 5000;
    while (menu.isConnected && performance.now() < until) await new Promise((done) => requestAnimationFrame(done));
    return { meters, gone: !menu.isConnected };
  });
  expect(shown).toEqual({ meters: 0, gone: true });
});

test('the account menu opened again during a load has the line at the foot of the row chosen, which keeps its box', async ({ page }) => {
  await hudAt(page, SLOW);
  const row = page.getByRole('menuitem', { name: 'My characters' });
  await pressed(page, '.kb-hud-avatar');
  const before = (await row.boundingBox())!;
  await row.evaluate((e) => (e as HTMLElement).click());
  await pressed(page, '.kb-hud-avatar');
  const line = row.locator('.kb-wait-line');
  await expect(line).toBeVisible();
  const [box, at] = [(await row.boundingBox())!, (await line.boundingBox())!];
  expect(box).toEqual(before);
  expect(at.y + at.height).toBeCloseTo(box.y + box.height, 0);
  expect(at.width).toBeCloseTo(box.width, 0);
  await expect(page.locator('.kb-account-item .kb-wait-line')).toHaveCount(1);
});

for (const [name, viewport] of [['foot', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }], ['rail', { width: 844, height: 390 }]] as const) {
  test(`with motion off the ${name} HUD's wait line stands clear under the orbs and their figures`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(`/b/general?${SLOW}`);
    await page.waitForFunction(() => '__kbFake' in globalThis);
    await page.evaluate(async () => { await (globalThis as E2eWindow).__kbFake.setPreferences({ motion: 'reduce' }); });
    await hudAt(page, SLOW);
    await expect(page.locator('html')).toHaveAttribute('data-kb-motion', 'reduce');
    await pressed(page, '.kb-hud-orbs');
    await expect(page.locator('.kb-hud-orbs > .kb-wait-line')).toBeVisible();
    const gap = await page.locator('.kb-hud-orbs').evaluate((e) => {
      const feet = [...e.querySelectorAll('.kb-orb, .kb-orbs-figures, .kb-orbs-pending')].map((part) => part.getBoundingClientRect().bottom);
      return e.querySelector('.kb-wait-line')!.getBoundingClientRect().top - Math.max(...feet);
    });
    expect(gap).toBeGreaterThanOrEqual(0);
  });
}

test('a device that asks for less motion stills the waiting orbs and gives them the line, unless the player turned motion on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const waiting = async () => {
    await hudAt(page, SLOW);
    await pressed(page, '.kb-hud-orbs');
    await expect(page.locator('.kb-hud-orbs')).toHaveAttribute('data-kb-waiting', 'box');
    return {
      motion: await page.locator('html').getAttribute('data-kb-motion'),
      moving: await orbs(page).evaluateAll((all) => all.filter((e) => getComputedStyle(e).animationName !== 'none').length),
      line: await page.locator('.kb-hud-orbs > .kb-wait-line').isVisible(),
    };
  };
  expect(await waiting()).toEqual({ motion: null, moving: 0, line: true });
  await page.evaluate(async () => { await (globalThis as E2eWindow).__kbFake.setPreferences({ motion: 'full' }); });
  expect(await waiting()).toEqual({ motion: 'full', moving: 6, line: false });
});
