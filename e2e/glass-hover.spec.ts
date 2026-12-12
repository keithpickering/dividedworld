import { expect, test, type ElementHandle, type Page } from '@playwright/test';
import { armCard } from './focus.ts';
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
    /* The controls are taken once, as elements: a locator's nth(i) queries again on every call, so a control that arrives while the loop
       runs (a card's cue and its Close tip, 1.5s after its Mark is in view) would shift every later index onto its neighbor, and a hover
       would be read off one element and pointed at another. */
    const controls = (await page.locator(CONTROLS).elementHandles()) as ElementHandle<Element>[];
    const silent: string[] = [];
    let judged = 0;
    for (const control of controls) {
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

/* A tone is lit in its own color (the glass screens plan, Task 1): a `ready` primary is a gold border and gold ink at rest, and under the pointer the gold fill with its dark ink. */
test('hovering a ready primary changes its fill', async ({ page }) => {
  await openParts(page);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const ready = page.locator('.kb-glass-page .kb-glass-button[data-kb-kind="primary"][data-kb-tone="ready"]:not(:disabled):not([aria-busy])').first();
  await ready.scrollIntoViewIfNeeded();
  await expect(ready).toBeVisible();
  await unhovered(page);
  const read = () => ready.evaluate((el) => ({ ink: getComputedStyle(el).color, fill: getComputedStyle(el, '::before').backgroundImage, bloom: getComputedStyle(el, '::after').backgroundColor }));
  const before = await read();
  expect(before.fill, 'a ready primary has no fill at rest').toBe('none');
  const box = (await ready.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const after = await read();
  expect(after.fill).not.toBe(before.fill);
  expect(after.fill).not.toBe('none');
  expect(after.ink).not.toBe(before.ink);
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
    /* Not vacuous: the control under the pointer was found, and it is the one that changed (so the pointer did reach it and light it). */
    expect(under, 'the control under the pointer is one of the page\'s buttons').toBeGreaterThanOrEqual(0);
    expect(changed, 'the control under the pointer changed').toContain(under);
    expect(changed.filter((i) => i !== under), 'a control other than the one under the pointer changed').toEqual([]);
  }
});

/*
 * The lit state's cascade (the review of Task 6). A control's resting face, solid under the high key and where the browser cannot blur
 * (`data-kb-pane-solid`), never outranks the two states drawn over it: a disabled control takes no fill in any key, and a lit one drops
 * the face for its ::before's fill in every key, forced colors included. A hover is lit only where the device hovers; a touch screen's
 * sticky :hover is not. Each reads the computed style of the control as the page draws it.
 */
const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const noMotion = (page: Page) => page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
const faceOf = (el: Element) => { const cs = getComputedStyle(el); return { image: cs.backgroundImage, color: cs.backgroundColor, shadow: cs.boxShadow }; };
const KEYS = [['the high key', 'data-kb-contrast', 'high'], ['solid panes', 'data-kb-pane-solid', '']] as const;

for (const [label, attr, value] of KEYS) {
  for (const kind of ['secondary', 'primary']) {
    test(`a disabled ${kind} control takes no fill under ${label}`, async ({ page }) => {
      await openParts(page);
      await page.evaluate(([a, v]) => document.documentElement.setAttribute(a!, v!), [attr, value]);
      await settle(page);
      const disabled = page.locator(`.kb-glass-page .kb-glass-button[data-kb-kind="${kind}"]:disabled`).first();
      await expect(disabled).toBeVisible();
      const face = await disabled.evaluate(faceOf);
      expect(face.image, 'a disabled control has no background image').toBe('none');
      expect(face.color, 'a disabled control has no background color').toBe('rgba(0, 0, 0, 0)');
      await disabled.hover({ force: true });
      await settle(page);
      expect((await disabled.evaluate(faceOf)).image, 'nor under the pointer').toBe('none');
    });
  }
}

for (const [label, attr, value] of [['solid panes', 'data-kb-pane-solid', ''], ['the page as it is', 'data-kb-x', '']] as const) {
  for (const forced of [false, true]) {
    test(`a lit control drops its resting face under ${label}${forced ? ' in forced colors' : ''}`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: forced ? 'active' : 'none' });
      await openParts(page);
      await noMotion(page);
      await page.evaluate(([a, v]) => document.documentElement.setAttribute(a!, v!), [attr, value]);
      const primary = page.locator('.kb-glass-page .kb-glass-button[data-kb-kind="primary"]:not(:disabled):not([aria-busy])').first();
      const box = (await primary.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await settle(page);
      const face = await primary.evaluate(faceOf);
      /* Forced colors computes each layer of an image it will not draw to `none` and keeps the layers, so a face of two reads "none, none". */
      expect(face.image.split(', ').every((layer) => layer === 'none'), `the resting face is gone while lit (${face.image})`).toBe(true);
      if (forced) {
        const highlight = await page.evaluate(() => { const p = document.createElement('i'); p.style.backgroundColor = 'Highlight'; document.body.append(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; });
        expect(face.color, 'forced colors draws the system highlight').toBe(highlight);
      }
      else expect(await primary.evaluate((el) => getComputedStyle(el, '::before').content), 'the neon fill is drawn').toBe('""');
    });
  }
}

/** A device that cannot hover (a touch screen) keeps the browser's sticky :hover after a tap; lit is for what the next press does, so it is not lit by it. */
test.describe('a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('is not lit by a sticky :hover, but is by the keys', async ({ page }) => {
    await openParts(page);
    await noMotion(page);
    expect(await page.evaluate(() => matchMedia('(hover: none)').matches), 'the page is emulated as a device that cannot hover').toBe(true);
    const secondary = page.locator('.kb-glass-page .kb-glass-button[data-kb-kind="secondary"]:not(:disabled):not([aria-busy])').first();
    await secondary.scrollIntoViewIfNeeded();
    const box = (await secondary.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await settle(page);
    expect(await secondary.evaluate((el) => el.matches(':hover')), 'the browser keeps :hover on it').toBe(true);
    expect(await secondary.evaluate((el) => getComputedStyle(el, '::before').content), 'but it is not lit').toBe('none');
    await page.mouse.move(0, 0);
    await page.keyboard.press('Tab');
    await secondary.focus();
    await page.keyboard.press('Shift');
    await settle(page);
    expect(await secondary.evaluate((el) => getComputedStyle(el, '::before').content), 'a key focus lights it').toBe('""');
  });
});

/*
 * A control that owns its face (`data-kb-own-face`; the pack opening's gold button now) is not given the neon fill: gold is for the ready and earned, and Salty pink is for a
 * press that costs (the design's section 8), so the cyan fill (the lit state of an ordinary control) would paint over the color that says so. The
 * control's own CSS gives it a brighter form when lit.
 */
const OWN_FACE: readonly { name: string; open: (page: Page) => Promise<void>; control: string }[] = [
  {
    name: 'the pack opening\'s gold button',
    open: async (page) => {
      await page.goto('/?fixture=boards&story=boards-booster-packs--machine');
      await page.getByRole('button', { name: /^Buy Booster, 3\.00 orbs/ }).click();
      await page.getByRole('button', { name: 'Buy Booster · 3.00' }).click();
      await expect(page.getByRole('dialog', { name: 'Opening a Booster' })).toBeVisible();
    },
    control: '.kb-opening-gold',
  },
];
for (const c of OWN_FACE) {
  test(`${c.name} is lit in its own colors, not given the neon fill`, async ({ page }) => {
    test.setTimeout(60_000);
    await c.open(page);
    await noMotion(page);
    const control = page.locator(c.control).first();
    await expect(control).toBeEnabled({ timeout: 15_000 });
    await control.scrollIntoViewIfNeeded();
    await unhovered(page);
    const rest = await control.evaluate(faceOf);
    const box = (await control.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await settle(page);
    const pseudos = await control.evaluate((el) => ['::before', '::after'].map((p) => getComputedStyle(el, p).content));
    expect(pseudos, 'no neon fill and no cyan bloom under it').toEqual(['none', 'none']);
    const lit = await control.evaluate(faceOf);
    expect(`${lit.color}|${lit.shadow}`, 'it still answers the pointer, in its own colors').not.toBe(`${rest.color}|${rest.shadow}`);
  });
}

/*
 * The play form's Play (the glass screens plan, Task 7a) is a Salty spend, the part's own tone and no face of its own: filled at rest, and lit it takes the light's shine in Salty and
 * the Salty bloom, never the neon.
 */
test('the play form\'s Play lights in Salty, filled at rest, not in the neon', async ({ page }) => {
  await page.goto('/?fixture=boards&moment=05-cards');
  await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
  await armCard(page, /^Whoops!, Salty\b/);
  await page.getByRole('button', { name: /^Play Whoops! on post \d+$/u }).last().click();
  await expect(page.getByRole('dialog', { name: 'Whoops!' })).toBeVisible();
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const play = page.locator('.kb-play-dialog .kb-glass-button[data-kb-kind="primary"]').first();
  await expect(play).toBeEnabled({ timeout: 15_000 });
  await expect(play).toHaveAttribute('data-kb-tone', 'salty');
  await play.scrollIntoViewIfNeeded();
  await unhovered(page);
  const read = () => play.evaluate((el) => ({ fill: getComputedStyle(el, '::before').backgroundImage, background: getComputedStyle(el).backgroundColor }));
  const rest = await read();
  const token = (name: string) => page.evaluate((n) => { const probe = document.createElement('span'); probe.style.color = `var(${n})`; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; }, name);
  expect(rest.background, 'a spend is filled at rest, in Salty\'s fill').toBe(await token('--kb-glass-salty'));
  const box = (await play.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const lit = await read();
  expect(lit.fill).not.toBe(rest.fill);
  expect(lit.fill).not.toBe('none');
  const salty = await page.evaluate(() => { const probe = document.createElement('span'); probe.style.color = 'var(--kb-glass-lit-salty-hi)'; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; });
  expect(lit.fill, 'the fill is Salty\'s').toContain(salty);
});

/*
 * The Vending Machine (the glass screens plan, Task 9): Buy is a Salty primary, filled at rest (a spend stays filled), and lit it takes the light's shine in Salty and the
 * Salty bloom, not the neon; a stocked slot lights its code and price plate, under the pointer anywhere on the slot and under the keys.
 */
async function openMachine(page: Page) {
  await page.goto('/?fixture=boards&moment=07-vending');
  await page.getByRole('button', { name: 'Buy Whoops!, 1.00 orb, common Move' }).click({ timeout: 10_000 });
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
}

test('hovering the Vending Machine\'s Buy lights it in Salty, not the neon', async ({ page }) => {
  await openMachine(page);
  const buy = page.locator('.kb-vending-buy');
  await expect(buy).toBeEnabled({ timeout: 15_000 });
  await unhovered(page);
  const read = () => buy.evaluate((el) => ({ fill: getComputedStyle(el, '::before').backgroundImage, bloom: getComputedStyle(el, '::after').backgroundColor, ink: getComputedStyle(el).color, background: getComputedStyle(el).backgroundColor }));
  const rest = await read();
  expect(rest.background, 'a spend is filled at rest').not.toMatch(/rgba\(0, 0, 0, 0\)/u);
  const box = (await buy.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const lit = await read();
  expect(lit.fill).not.toBe(rest.fill);
  expect(lit.fill).not.toBe('none');
  const salty = await page.evaluate(() => { const probe = document.createElement('span'); probe.style.color = 'var(--kb-glass-lit-salty-hi)'; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; });
  expect(lit.fill, 'the fill is Salty\'s').toContain(salty);
});

test('a Vending Machine slot lights its code and price plate under the pointer anywhere on it and under the keys', async ({ page }) => {
  await openMachine(page);
  const slot = page.locator('button.kb-vending-slot').first();
  const plate = slot.locator('.kb-vending-slot-code');
  await unhovered(page);
  const read = () => plate.evaluate((el) => getComputedStyle(el, '::before').backgroundImage);
  expect(await read(), 'the plate is not lit at rest').toBe('none');
  const box = (await slot.boundingBox())!;
  /* On the slot's art, well above the plate. */
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await read(), 'a pointer on the slot lights the plate').not.toBe('none');
  await unhovered(page);
  expect(await read()).toBe('none');
  await slot.focus();
  await page.keyboard.press('Shift');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await read(), 'a key focus on the slot lights the plate').not.toBe('none');
});

test('a lit Vending Machine plate keeps its words and its width under the pointer, the keys and a press', async ({ page }) => {
  await openMachine(page);
  const slot = page.locator('button.kb-vending-slot').first();
  const plate = slot.locator('.kb-vending-slot-code');
  await unhovered(page);
  /* What a sighted reader sees on the plate: its own and its descendants' text and the content their pseudo-elements write, outside the lit fill (a lit ::before is the fill, whose content is empty). */
  const read = () => plate.evaluate((el) => {
    const words = (n: Element): string => `${getComputedStyle(n, '::before').content.replace(/^"|"$|^none$|^normal$/gu, '')}${[...n.childNodes].map((c) => (c.nodeType === 3 ? c.textContent : c instanceof Element ? words(c) : '')).join('')}${getComputedStyle(n, '::after').content.replace(/^"|"$|^none$|^normal$/gu, '')}`;
    const text = words(el);
    return { text: text.trim(), width: Math.round(el.getBoundingClientRect().width) };
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const rest = await read();
  expect(rest.text, 'the plate says its code and price at rest').toMatch(/^A1 · \d+\.\d\d$/u);
  const box = (await slot.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await frames();
  expect(await read(), 'hovered').toEqual(rest);
  await unhovered(page);
  await slot.focus();
  await page.keyboard.press('Shift');
  await frames();
  expect(await read(), 'key-focused').toEqual(rest);
  await unhovered(page);
  await slot.focus();
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await frames();
  expect(await read(), 'pressed').toEqual(rest);
  await page.mouse.up();
});
