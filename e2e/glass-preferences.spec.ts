import { expect, test, type Page } from '@playwright/test';
import { screenAtRest, settled } from './settled.ts';
import type { Fake } from '../engine/ui/data/fake.ts';
import type { PreferencesPatch } from '../engine/ui/data/api.ts';

/**
 * The glass's three preferences in the real browser (the web plan's glass amendment to Task 11):
 * each persists across a fresh load, smoke off draws no smoke element, high contrast puts every
 * line of glass text on solid ground with the `high` key on the root, and 200% text at 1280px wide
 * is one column with no sideways scroll and nothing cut off, on the glass and on the board.
 *
 * The demo world starts over on each load and keeps the account's preferences for the tab
 * (web/src/demo.ts), so a reload is a fresh load that keeps them, as the account would.
 *
 * "On solid ground" is read from the page's own structure: a line stands on it when some element
 * between its text and its surface (the glass page, the HUD's glass, the hand, an overlay's dialog)
 * paints an opaque background, so the surface's smoke, drawn behind its content, is under that
 * background; or when the surface itself is opaque and draws no smoke. The pixels are
 * e2e/glass-text.spec.ts's (the glass build's Task 2.5). The check is driven red first by a line
 * planted on a glass page's smoke.
 */
type E2eWindow = typeof globalThis & { readonly __kbFake: Fake };

async function prefer(page: Page, path: string, prefs: PreferencesPatch) {
  await page.goto(path);
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(async (p) => { await (globalThis as E2eWindow).__kbFake.setPreferences(p); }, prefs);
  await page.reload();
}

const ready = (page: Page, glass: boolean) => (glass ? page.getByRole('navigation', { name: 'Menu' }) : page.getByRole('region', { name: 'Game HUD' }));

/** Every visible line of text on the page's glass surfaces that stands on no solid ground, by its words. */
async function linesOffGround(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const SURFACES = '.kb-glass-page, .kb-hud-glass, .kb-hand-drawer, .kb-glass-dialog';
    const opaque = (el: Element) => {
      const c = getComputedStyle(el).backgroundColor;
      const m = /rgba?\(([^)]+)\)/.exec(c);
      if (!m) return false;
      const parts = m[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
      return (parts[3] ?? 1) === 1;
    };
    const smokeDrawn = (surface: Element) => [...surface.querySelectorAll(':scope > .kb-smoke .kb-smoke-layers, :scope > * > .kb-smoke .kb-smoke-layers')]
      .some((l) => getComputedStyle(l).display !== 'none' && l.getClientRects().length > 0);
    const off: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent?.trim();
      const el = n.parentElement;
      if (!text || !el || el.closest('[aria-hidden="true"], .kb-smoke, .kb-visually-hidden, script, style')) continue;
      const surface = el.closest(SURFACES);
      if (!surface || el.getClientRects().length === 0 || getComputedStyle(el).visibility === 'hidden') continue;
      let ground = false;
      for (let a: Element | null = el; a && a !== surface; a = a.parentElement) if (opaque(a)) { ground = true; break; }
      /* With its smoke not drawn, a surface's own ground shows: its background, or its smoke's opaque ground layer. */
      if (!ground && !smokeDrawn(surface) && (opaque(surface) || [...surface.querySelectorAll('.kb-smoke-ground')].some(opaque))) ground = true;
      if (!ground) off.push(text.slice(0, 60));
    }
    return off;
  });
}

/**
 * Every line of text cut off: past the window's sides, or past an ancestor that clips it. The menu bar's tab strip is left out only where it scrolls sideways
 * by design (the one-column layout, shell.css, overflow auto), where with the Alerts and Updates tabs it is wider than a 1280px window at 200% text. A `.kb-tabs` row that scrolls
 * sideways and hides its overflow down (Settings' sections on the phone) is judged as a box, once: its tabs' words are reached by scrolling, but the row itself must stand in the window
 * and clear of every box that clips it. A box that scrolls up and down only is no such row, though its overflow-x computes to auto.
 * Text meant for a screen reader alone is left out too: `.kb-visually-hidden`, and any box drawn as it is drawn (`clip-path: inset(50%)`, which clips the
 * box to nothing), such as It's Curtains' label, the curtain's name for a reader who does not see the cloth (its-curtains/curtains.css). It is not cut off:
 * it is not drawn at all, by design. Such a label once read as cut whenever the curtain's effect had loaded before the check ran (#1541).
 * A glass screen is read once its entrance has ended (`screenAtRest`): a part mid-entrance stands off its rest, a heading drifting in from
 * the left past the window's side, which is no text cut off.
 */
async function clipped(page: Page): Promise<string[]> {
  await screenAtRest(page);
  return page.evaluate(async () => {
    await document.fonts.ready;
    const out: string[] = [];
    const judged = new Set<Element>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const width = document.documentElement.clientWidth;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent?.trim();
      const el = n.parentElement;
      if (!text || !el || el.closest('[aria-hidden="true"], .kb-visually-hidden, script, style, option, [hidden]')) continue;
      let unseen = false;
      for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).clipPath === 'inset(50%)') { unseen = true; break; }
      if (unseen) continue;
      /* The menu's tab strip is left out only where it scrolls on its own (the one-column layout's, overflow auto); on the desk layout it is checked like any text. */
      const strip = el.closest('.kb-glass-menu-list');
      if (strip && ['auto', 'scroll'].includes(getComputedStyle(strip).overflowX)) continue;
      /* A designed sideways row (a `.kb-tabs` row that scrolls across and hides its overflow down: Settings' sections on the phone) shows the rest of its tabs by scrolling, so its tabs' words past its sides are not cut. The row's own box is what is judged, once, against the window and against every box that clips it. A box that scrolls only up and down computes its overflow-x to auto as well, and is no such row. */
      let row: Element | null = null;
      for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (a.classList.contains('kb-tabs') && ['auto', 'scroll'].includes(s.overflowX) && s.overflowY === 'hidden') { row = a; break; }
      }
      /* Each axis that clips, alone; a box that scrolls on its own (the phone's menu strip) shows the rest by scrolling, which is not cut. */
      const clips = (o: string) => o === 'hidden' || o === 'clip';
      /* Whether `r` is cut by a box from `from` up to, not including, `stop`. */
      const cutBy = (r: DOMRect, from: Element | null, stop: Element | null) => {
        for (let a: Element | null = from; a && a !== document.body && a !== stop; a = a.parentElement) {
          const s = getComputedStyle(a);
          const b = a.getBoundingClientRect();
          const margin = 0.5 + (s.overflowClipMargin ? parseFloat(s.overflowClipMargin) || 0 : 0);
          if (clips(s.overflowX) && (r.left < b.left - margin || r.right > b.right + margin)) return true;
          if (clips(s.overflowY) && (r.top < b.top - margin || r.bottom > b.bottom + margin)) return true;
        }
        return false;
      };
      const range = document.createRange();
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((r) => r.width !== 0);
      if (row) {
        /* Inside the row a word is judged against the boxes between it and the row (a tab that hides its own overflow); the row's own box once, against the window and what clips it. */
        /* The row itself shows what lies past its sides by scrolling, not what it hides at its top and bottom. */
        const rb = row.getBoundingClientRect();
        const inner = rects.some((r) => cutBy(r, el, row) || r.top < rb.top - 0.5 || r.bottom > rb.bottom + 0.5);
        if (inner) { out.push(`${text.slice(0, 40)}: cut by a box that clips it`); continue; }
        if (judged.has(row)) continue;
        judged.add(row);
      }
      for (const r of row ? [row.getBoundingClientRect()] : rects) {
        if (r.width === 0) continue;
        if (r.left < -0.5 || r.right > width + 0.5) { out.push(`${text.slice(0, 40)}: past the window (${Math.round(r.left)} to ${Math.round(r.right)})`); break; }
        if (cutBy(r, row ? row.parentElement : el, null)) { out.push(`${text.slice(0, 40)}: cut by a box that clips it`); break; }
      }
    }
    return out;
  });
}

test.describe('each preference persists across a fresh load', () => {
  test('smoke, contrast and text size, chosen in Settings, are still chosen and applied after a reload', async ({ page }) => {
    await page.goto('/settings');
    /* By keyboard, as e2e/account.spec.ts chooses: the scaled column's zoom leaves a pointer's hit test to Chromium's zoom handling. */
    for (const [group, name] of [['Smoke', 'Low'], ['Contrast', 'High'], ['Text size', '125%']] as const) {
      await page.getByRole('radiogroup', { name: group }).getByRole('radio', { name }).focus();
      await page.keyboard.press('Space');
    }
    await expect(page.getByText('Saved to your account.')).toBeVisible();
    await page.reload();
    for (const [group, name] of [['Smoke', 'Low'], ['Contrast', 'High'], ['Text size', '125%']] as const) {
      await expect(page.getByRole('radiogroup', { name: group }).getByRole('radio', { name })).toBeChecked();
    }
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-kb-smoke-level', 'low');
    await expect(root).toHaveAttribute('data-kb-glass-key', 'high');
    await expect(root).toHaveAttribute('data-kb-text-size', '125');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('20px');
  });
});

test.describe('smoke off', () => {
  for (const [path, glass] of [['/settings', true], ['/b/general', false]] as const) {
    test(`${path} draws no smoke element, and keeps its ground`, async ({ page }) => {
      await prefer(page, path, { smoke: 'off' });
      await expect(ready(page, glass)).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-kb-smoke-level', 'off');
      await expect(page.locator('[data-kb-smoke]')).toHaveCount(0);
      expect(await page.locator('[data-kb-ground]').count()).toBeGreaterThan(0);
    });
  }
});

test.describe('high contrast', () => {
  const GLASS_PAGES = ['/settings', '/settings?section=account', '/characters', '/characters/new'];

  for (const path of GLASS_PAGES) {
    test(`${path}: every line of glass text stands on solid ground, and the high key is on the root`, async ({ page }) => {
      await prefer(page, path, { contrast: 'high' });
      await expect(ready(page, true)).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-kb-glass-key', 'high');
      const high = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kb-glass-text').trim());
      expect(high).toBe('#ffffff');
      /* The page's own smoke stays, in the gutters. */
      expect(await page.locator('.kb-glass-page > .kb-smoke .kb-smoke-layers').evaluate((l) => getComputedStyle(l).display)).toBe('block');
      expect(await linesOffGround(page)).toEqual([]);
    });
  }

  /*
   * Signed out no account's preference applies; the screens are read under high contrast's mark as
   * Settings would set it, so a player who signs out and back in meets the same ground.
   */
  for (const [path, name] of [['/sign-in', 'Sign in'], ['/register', 'Register']] as const) {
    test(`${path}, signed out: every line of glass text stands on solid ground under high contrast`, async ({ page }) => {
      await page.goto('/');
      await page.waitForFunction(() => '__kbFake' in globalThis);
      await page.evaluate(() => (globalThis as E2eWindow).__kbFake.signInAs(null));
      /* The page has seen the sign-out when it asks for a sign-in: a navigation pushed before that is lost to the session change. */
      await expect(page.getByRole('region', { name: 'Game HUD' }).getByRole('link', { name: 'Sign in' })).toBeVisible();
      await page.evaluate((p) => { history.pushState(null, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
      /* The page asked for, by its own title: the first page's h1 is there before the pushed one is drawn. */
      await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
      await page.evaluate(() => document.documentElement.setAttribute('data-kb-contrast', 'high'));
      expect(await linesOffGround(page)).toEqual([]);
    });
  }

  test('a board page\'s Game HUD: every line stands on solid ground', async ({ page }) => {
    await prefer(page, '/b/general', { contrast: 'high' });
    await expect(ready(page, false)).toBeVisible();
    await expect(page.locator('.kb-hud-orbs .kb-orb').first()).toBeVisible();
    expect(await linesOffGround(page)).toEqual([]);
  });

  /* The glass over the board and over a glass page: the React picker on a post, the Turn modal on My characters, and the hand. */
  test('the React picker over a post: every line stands on solid ground', async ({ page }) => {
    await prefer(page, '/b/general', { contrast: 'high' });
    await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
    await page.locator('#post-3').getByRole('button', { name: 'React' }).click();
    await expect(page.getByRole('dialog', { name: /^React to / })).toBeVisible();
    expect(await page.locator('.kb-glass-dialog').count()).toBeGreaterThan(0);
    expect(await linesOffGround(page)).toEqual([]);
  });

  test('the Turn modal over My characters: every line stands on solid ground', async ({ page }) => {
    await prefer(page, '/characters', { contrast: 'high' });
    await page.getByRole('tablist', { name: /^Roster, /u }).getByRole('tab', { name: /^Pipewrench/u }).click();
    await page.getByRole('button', { name: 'Turn Pipewrench' }).click();
    await expect(page.getByRole('dialog', { name: 'Turn Pipewrench' })).toBeVisible();
    expect(await linesOffGround(page)).toEqual([]);
  });

  test('the hand, open over the board: every line stands on solid ground', async ({ page }) => {
    await prefer(page, '/b/general', { contrast: 'high' });
    await page.getByRole('region', { name: 'Game HUD' }).getByRole('button', { name: /^Hand, / }).click();
    /* The hand is a modal dialog on both layouts (Hud.tsx). */
    await expect(page.getByRole('dialog', { name: 'Your hand' })).toBeVisible();
    expect(await linesOffGround(page)).toEqual([]);
  });

  test('the check finds a line left on the smoke (its poison)', async ({ page }) => {
    await prefer(page, '/settings', { contrast: 'high' });
    await expect(page.getByRole('radiogroup', { name: 'Contrast' })).toBeVisible();
    await page.evaluate(() => {
      const stray = document.createElement('p');
      stray.textContent = 'A line left on the smoke';
      stray.style.cssText = 'position:absolute;left:4px;top:400px;margin:0';
      document.querySelector('.kb-glass-page')!.append(stray);
    });
    expect(await linesOffGround(page)).toEqual(['A line left on the smoke']);
  });
});

test.describe('200% text at 1280px wide', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const [path, glass] of [['/settings', true], ['/settings?section=account', true], ['/characters', true], ['/', false], ['/b/general', false]] as const) {
    test(`${path} is one column with no sideways scroll and no text cut off`, async ({ page }) => {
      await prefer(page, path, { textSize: 200 });
      await expect(ready(page, glass)).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-kb-text-size', '200');
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('32px');
      /* From 150% up the glass is the Phone board's one column, however wide the window. */
      await expect(page.locator('html')).toHaveAttribute('data-kb-layout', 'phone');
      await settled(page, { loops: true });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      expect(await clipped(page)).toEqual([]);
    });
  }

  for (const [path, name] of [['/sign-in', 'Sign in'], ['/register', 'Register'], ['/b/general', 'Look At My Wiggler Sprites']] as const) {
    test(`${path}, signed out, read at 200%: one column, no sideways scroll, no text cut off`, async ({ page }) => {
      await page.goto('/');
      await page.waitForFunction(() => '__kbFake' in globalThis);
      await page.evaluate(() => (globalThis as E2eWindow).__kbFake.signInAs(null));
      /* The page has seen the sign-out when it asks for a sign-in: a navigation pushed before that is lost to the session change. */
      await expect(page.getByRole('region', { name: 'Game HUD' }).getByRole('link', { name: 'Sign in' })).toBeVisible();
      await page.evaluate((p) => { history.pushState(null, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
      /* The page asked for, by its own title: the first page's h1 is there before the pushed one is drawn, and a check run then reads the wrong screen. */
      await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
      /* Signed out no account's text size applies; it is set on the root as Settings sets it. */
      await page.evaluate(() => document.documentElement.setAttribute('data-kb-text-size', '200'));
      await expect(page.locator('html')).toHaveAttribute('data-kb-layout', 'phone');
      /* The posts' effects load on first use: the check reads the page once they have landed (a post's content area says data-kb-settling until then), not whatever had loaded by chance. */
      await settled(page, { loops: true });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      expect(await clipped(page)).toEqual([]);
    });
  }
});

/*
 * Settings' sections on the phone are a row that scrolls sideways, and the Tabs part keeps the current section's tab in it (#1595 final review). A font that
 * arrives late changes the tabs' widths and not the row's, so the tab must be brought in again when it lands. The fonts are held back here so the row is
 * first placed with the fallback face, then the webfonts land.
 */
test.describe('Settings\' sections row on a phone at 200% text', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const section of ['accessibility', 'sound', 'board', 'notifications']) {
    test(`the ${section} tab lies inside the row and the window once the fonts have arrived late`, async ({ page }) => {
      await page.route(/\.woff2?(\?.*)?$/, async (route) => { await new Promise((r) => setTimeout(r, 900)); await route.continue(); });
      await prefer(page, `/settings?section=${section}`, { textSize: 200 });
      await expect(page.getByRole('navigation', { name: 'Settings sections' })).toBeVisible();
      const facts = await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const row = document.querySelector<HTMLElement>('nav.kb-settings-nav')!;
        const tab = row.querySelector<HTMLElement>('[aria-current]')!;
        const r = row.getBoundingClientRect();
        const t = tab.getBoundingClientRect();
        return { overflows: row.scrollWidth > row.clientWidth, fade: row.getAttribute('data-kb-fade'), window: document.documentElement.clientWidth, row: { left: r.left, right: r.right }, tab: { left: t.left, right: t.right } };
      });
      expect(facts.overflows).toBe(true);
      /* A row that overflows fades at the edge where more wait. */
      expect(['start', 'end', 'both']).toContain(facts.fade);
      expect(facts.tab.left).toBeGreaterThanOrEqual(Math.max(0, facts.row.left) - 0.5);
      expect(facts.tab.right).toBeLessThanOrEqual(Math.min(facts.window, facts.row.right) + 0.5);
    });
  }
});

/* The check `clipped` is trusted only if it is red on a planted defect: the menu strip is skipped where it scrolls on its own, and nowhere else. */
test.describe('the clipped-text check and the menu\'s tab strip', () => {
  test('a desk-layout strip planted with overflow hidden and too narrow for its tabs is reported', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prefer(page, '/settings', {});
    await expect(ready(page, true)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-kb-layout', 'main');
    await page.evaluate(() => { const l = document.querySelector<HTMLElement>('.kb-glass-menu-list')!; l.style.cssText += ';width:200px;overflow:hidden;flex-wrap:nowrap'; });
    expect((await clipped(page)).length).toBeGreaterThan(0);
  });

  test('a label drawn for a screen reader alone (clipped to nothing) is not reported; the same box that only hides its overflow is', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prefer(page, '/settings', {});
    await expect(ready(page, true)).toBeVisible();
    const plant = (css: string) => page.evaluate((style) => {
      document.querySelector('[data-planted]')?.remove();
      const box = document.createElement('span');
      box.setAttribute('data-planted', '');
      box.style.cssText = style;
      box.textContent = 'A label planted for the check';
      document.querySelector('.kb-glass-page')!.append(box);
    }, css);
    await plant('position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap');
    expect(await clipped(page)).toEqual([]);
    await plant('position:absolute;width:1px;height:1px;overflow:hidden;white-space:nowrap');
    expect(await clipped(page)).toEqual(['A label planted for the check: cut by a box that clips it']);
  });

  /* The row planted the way a designed sideways row is made: a `.kb-tabs` row (Tabs) that scrolls across and hides its overflow down. */
  const plantRow = (page: Page, rowStyle: string, outer = '') => page.evaluate(([row, wrap]) => {
    document.querySelector('[data-planted]')?.remove();
    const holder = document.createElement('div');
    holder.setAttribute('data-planted', '');
    holder.style.cssText = wrap ?? '';
    const r = document.createElement('div');
    r.className = 'kb-tabs';
    r.style.cssText = `display:flex;flex-wrap:nowrap;white-space:nowrap;${row}`;
    for (const word of ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth']) { const s = document.createElement('span'); s.style.cssText = 'flex:none;width:120px'; s.textContent = `${word} planted`; r.append(s); }
    holder.append(r);
    document.querySelector('.kb-glass-page')!.append(holder);
  }, [rowStyle, outer] as const);
  const planted = async (page: Page) => (await clipped(page)).filter((l) => l.includes('planted'));

  test('a tab row that scrolls sideways on its own, inside the window, reports nothing past the window; the same row that does not scroll is reported', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prefer(page, '/settings', {});
    await expect(ready(page, true)).toBeVisible();
    await plantRow(page, 'width:300px;overflow-x:auto;overflow-y:hidden');
    expect(await planted(page)).toEqual([]);
    await plantRow(page, 'width:300px;overflow:visible');
    expect((await planted(page)).length).toBeGreaterThan(0);
  });

  test('a box that scrolls only up and down, with a line of words running past the window, is reported: its overflow-x computes to auto, which is no sideways row', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prefer(page, '/settings', {});
    await expect(ready(page, true)).toBeVisible();
    await page.evaluate(() => {
      document.querySelector('[data-planted]')?.remove();
      const box = document.createElement('div');
      box.setAttribute('data-planted', '');
      box.style.cssText = 'width:300px;height:60px;overflow-y:auto;white-space:nowrap';
      box.textContent = 'A vertical scroller whose planted line runs well past the right side of the window';
      document.querySelector('.kb-glass-page')!.append(box);
    });
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-planted]')!).overflowX)).toBe('auto');
    expect((await planted(page)).length).toBeGreaterThan(0);
  });

  test('a tab row that scrolls sideways is still cut where a box around it clips it: the row itself is judged against what clips it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prefer(page, '/settings', {});
    await expect(ready(page, true)).toBeVisible();
    await plantRow(page, 'width:300px;overflow-x:auto;overflow-y:hidden', 'width:150px;overflow:hidden');
    expect(await planted(page)).toEqual(['First planted: cut by a box that clips it']);
    await plantRow(page, 'width:300px;overflow-x:auto;overflow-y:hidden', 'width:340px;overflow:hidden');
    expect(await planted(page)).toEqual([]);
  });

  test('inside a tab row that scrolls sideways, a word cut by a box of its own within the row is still reported', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prefer(page, '/settings', {});
    await expect(ready(page, true)).toBeVisible();
    await plantRow(page, 'width:300px;overflow-x:auto;overflow-y:hidden');
    /* The second tab's own box is narrower than its words and hides the rest: they are cut, whatever the row does. */
    await page.evaluate(() => { const tab = document.querySelectorAll<HTMLElement>('[data-planted] .kb-tabs > span')[1]!; tab.style.cssText += ';width:40px;overflow:hidden'; });
    expect(await planted(page)).toEqual(['Second planted: cut by a box that clips it']);
  });

  test('a tab row that scrolls sideways but is too short for its words cuts them at its top and bottom, and that is reported', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prefer(page, '/settings', {});
    await expect(ready(page, true)).toBeVisible();
    /* Only words past the row's sides are reached by scrolling; a row 8px high hides the rest of every line, which no scroll shows. */
    await plantRow(page, 'width:300px;height:8px;overflow-x:auto;overflow-y:hidden');
    expect((await planted(page)).length).toBeGreaterThan(0);
    expect((await planted(page)).every((l) => l.endsWith('cut by a box that clips it'))).toBe(true);
  });

  test('a one-column strip that scrolls on its own, wider than the window, reports nothing', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prefer(page, '/settings', {});
    await expect(ready(page, true)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-kb-layout', 'phone');
    const strip = await page.evaluate(() => { const l = document.querySelector<HTMLElement>('.kb-glass-menu-list')!; return { overflowX: getComputedStyle(l).overflowX, scrolls: l.scrollWidth > l.clientWidth }; });
    expect(strip).toEqual({ overflowX: 'auto', scrolls: true });
    expect(await clipped(page)).toEqual([]);
  });
});
