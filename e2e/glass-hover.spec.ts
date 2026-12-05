import { expect, test, type Page } from '@playwright/test';
import { OVERLAYS, PAGES, open } from './glass-screens.ts';

/**
 * Every control on the glass screens answers a hover: for each button, link, tab, radio card and summary a screen draws, a pointer
 * resting on it changes a computed style of it, of its parts or of its backing (color, fill, border, shadow, filter, decoration or
 * outline), so a player can see what is under the pointer. engine/ui/glass/parts.test.tsx reads the stylesheets for the glass's own
 * button variants from a list written by hand; this reads the controls as the pages draw them, so a control added later is held to it
 * without anyone adding it to a list. Judged are the glass's controls (inside the glass page, a dialog, a float, the HUD or the hand) that
 * are a box: a button, a link drawn as a button (not an inline link in a line of prose), a tab, a radio card and a summary. Not asked:
 * a disabled control, the menu's tab for the page the player is on (it is the current one, `aria-current`, and shows that instead), and one
 * a pointer cannot reach (something is drawn over its middle).
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1, viewport: { width: 1440, height: 900 } });

const CONTROLS = 'button:not(:disabled), a[href], [role="tab"]:not([aria-disabled="true"]), label:has(> input[type="radio"]:not(:disabled)), summary';



async function unhovered(page: Page) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** The look of an element, its pseudo-elements and everything inside it, as one string. */
const lookOf = (el: Element) => {
  const props = ['color', 'backgroundColor', 'backgroundImage', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'boxShadow', 'filter', 'textDecorationLine', 'outlineStyle', 'opacity', 'transform', 'clipPath'] as const;
  const one = (e: Element, pseudo?: string) => { const cs = getComputedStyle(e, pseudo); return props.map((p) => cs[p]).join('|'); };
  return [el, ...el.querySelectorAll('*')].map((e) => `${one(e)}~${one(e, '::before')}~${one(e, '::after')}`).join('/');
};

const SCREENS = [...PAGES, ...OVERLAYS];

for (const s of SCREENS) {
  test(`${s.name.replace(' › ', ' > ')}: every control answers a hover`, async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, s);
    /* No transition is waited for: a hover is read as it settles. */
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    const total = await page.locator(CONTROLS).count();
    const silent: string[] = [];
    let judged = 0;
    for (let i = 0; i < total; i++) {
      const control = page.locator(CONTROLS).nth(i);
      if (!(await control.isVisible())) continue;
      const asked = await control.evaluate((el) => {
        const inGlass = el.closest('.kb-glass, .kb-glass-overlay, .kb-float, .kb-hud, .kb-hand-drawer') !== null;
        const prose = el.localName === 'a' && getComputedStyle(el).display === 'inline';
        const current = el.getAttribute('aria-current') !== null;
        return inGlass && !prose && !current;
      });
      if (!asked) continue;
      await control.scrollIntoViewIfNeeded();
      const box = await control.boundingBox();
      if (!box || box.width < 2 || box.height < 2) continue;
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      /* A control a pointer cannot reach (something is drawn over its middle) is not judged. */
      const reachable = await control.evaluate((el, p) => { const top = document.elementFromPoint(p.x, p.y); return top !== null && (el === top || el.contains(top)); }, point);
      if (!reachable) continue;
      await unhovered(page);
      const before = await control.evaluate(lookOf);
      await page.mouse.move(point.x, point.y);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const after = await control.evaluate(lookOf);
      judged++;
      if (before === after) silent.push(await control.evaluate((el) => `${el.tagName.toLowerCase()}.${String(el.className).trim().split(/\s+/u).join('.')} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`));
    }
    expect(judged, 'the screen has controls to hover').toBeGreaterThan(0);
    expect(silent).toEqual([]);
  });
}

/*
 * The lit state (the glass language design, section 8): the control under the pointer is lit, and nothing else moves. Hovering a primary
 * changes its fill (the lit fill is drawn on its ::before, so the face is read there) and its ink; and moving the pointer from one control
 * to another leaves every third button as it was before the pointer came (the owner's condition, section 2 item 8).
 */
const LOOK_PROPS = ['color', 'backgroundColor', 'backgroundImage', 'borderTopColor', 'boxShadow', 'filter', 'backdropFilter', 'opacity'] as const;
/** The glass parts' story, which draws every kind of button (and busy ones on purpose, so `open`, which waits for no busy control, is not used). */
const openParts = async (page: Page) => {
  await page.goto('/?fixture=boards&story=boards-glass-parts--main');
  await expect(page.locator('.kb-glass-page .kb-glass-button').first()).toBeVisible();
};
const buttonLooks = (page: Page) => page.evaluate((props) => [...document.querySelectorAll('.kb-glass-page .kb-glass-button')].map((el) => {
  const one = (pseudo?: string) => { const cs = getComputedStyle(el, pseudo); return props.map((p) => cs[p]).join('|'); };
  return `${one()}~${one('::before')}~${one('::after')}`;
}), [...LOOK_PROPS]);

test('hovering a primary changes its fill and its ink', async ({ page }) => {
  await openParts(page);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const primary = page.locator('.kb-glass-page .kb-glass-button[data-kb-kind="primary"]:not(:disabled):not([aria-busy])').first();
  await expect(primary).toBeVisible();
  await unhovered(page);
  const read = () => primary.evaluate((el) => ({ ink: getComputedStyle(el).color, fill: getComputedStyle(el, '::before').backgroundImage, face: getComputedStyle(el).backgroundColor }));
  const before = await read();
  const box = (await primary.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const after = await read();
  expect(after.ink).not.toBe(before.ink);
  expect(after.fill).not.toBe(before.fill);
  expect(after.fill).not.toBe('none');
});

test('moving the pointer from one control to another leaves no third control changed', async ({ page }) => {
  await openParts(page);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const buttons = page.locator('.kb-glass-page .kb-glass-button:not(:disabled):not([aria-busy])');
  expect(await buttons.count(), 'the page has three buttons to compare').toBeGreaterThanOrEqual(3);
  await unhovered(page);
  const rest = await buttonLooks(page);
  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const centers: { x: number; y: number }[] = [];
  const total = await buttons.count();
  for (let i = 0; i < total && centers.length < 2; i++) {
    const b = buttons.nth(i);
    if (!(await b.isVisible())) continue;
    await b.scrollIntoViewIfNeeded();
    const box = await b.boundingBox();
    if (!box) continue;
    const p = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    if (await b.evaluate((el, q) => { const t = document.elementFromPoint(q.x, q.y); return t !== null && el.contains(t); }, p)) centers.push(p);
  }
  expect(centers).toHaveLength(2);
  for (const c of centers) {
    await page.mouse.move(c.x, c.y);
    await settle();
    const now = await buttonLooks(page);
    const changed = now.map((look, i) => (look === rest[i] ? -1 : i)).filter((i) => i >= 0);
    const under = await page.evaluate((cc) => [...document.querySelectorAll('.kb-glass-page .kb-glass-button')].findIndex((el) => el.contains(document.elementFromPoint(cc.x, cc.y))), c);
    expect(changed.filter((i) => i !== under), 'a control other than the one under the pointer changed').toEqual([]);
  }
});
