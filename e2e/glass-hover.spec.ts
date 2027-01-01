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
 * The lit state (the glass flat controls design, section 4): the control under the pointer is lit, and nothing else moves. Hovering a primary
 * changes its fill (the lit-high color, flat, on its own background; its ink is the one it has at rest); a secondary, a tab and a `.kb-glass-lit` tile
 * change their border color and their background and keep their box where it was; and moving the pointer from one control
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

test('hovering a primary changes its fill and leaves its ink', async ({ page }) => {
  await openParts(page);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const primary = page.locator('.kb-glass-page .kb-glass-button[data-kb-kind="primary"]:not(:disabled):not([aria-busy]):not([data-kb-tone])').first();
  await expect(primary).toBeVisible();
  await unhovered(page);
  const read = () => primary.evaluate((el) => ({ ink: getComputedStyle(el).color, fill: getComputedStyle(el).backgroundColor, sheen: getComputedStyle(el, '::before').backgroundImage }));
  const before = await read();
  expect(before.sheen, 'no sheen at rest').toBe('none');
  const box = (await primary.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const after = await read();
  expect(after.fill, 'the fill steps to the lit-high color').not.toBe(before.fill);
  expect(after.ink, 'the ink is the primary\'s own').toBe(before.ink);
  expect(after.sheen, 'the sheen is drawn').not.toBe('none');
});

/* A tone is lit in its own color (the glass screens plan, Task 1): a `ready` primary at rest is one flat gold block, and under the pointer its lighter gold, flat, with the sheen. */
test('hovering a ready primary changes its fill', async ({ page }) => {
  await openParts(page);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const ready = page.locator('.kb-glass-page .kb-glass-button[data-kb-kind="primary"][data-kb-tone="ready"]:not(:disabled):not([aria-busy])').first();
  await ready.scrollIntoViewIfNeeded();
  await expect(ready).toBeVisible();
  await unhovered(page);
  const read = () => ready.evaluate((el) => ({ ink: getComputedStyle(el).color, fill: getComputedStyle(el).backgroundColor, sheen: getComputedStyle(el, '::before').backgroundImage }));
  const before = await read();
  expect(before.sheen, 'a ready primary has no sheen at rest').toBe('none');
  const box = (await ready.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const after = await read();
  expect(after.fill).not.toBe(before.fill);
  expect(after.sheen).not.toBe('none');
  expect(after.ink).toBe(before.ink);
});

/** What is not a primary takes the line and the tint: its border color and its background change, and its box stays where it was (the tile draws its edge as an inset outline). */
for (const [name, selector] of [
  ['a secondary', '.kb-glass-page .kb-glass-button[data-kb-kind="secondary"]:not(:disabled):not([aria-busy]):not([data-kb-over])'],
  ['a tab', '.kb-glass-page [role="tab"]:not([aria-disabled="true"])'],
  ['a `.kb-glass-lit` tile', '.kb-glass-page .kb-glass-lit[aria-label="A lit tile"]'],
] as const) {
  test(`hovering ${name} changes its border color and its background and leaves its box where it was`, async ({ page }) => {
    await openParts(page);
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    const el = page.locator(selector).first();
    await el.scrollIntoViewIfNeeded();
    await expect(el).toBeVisible();
    await unhovered(page);
    const read = () => el.evaluate((e) => { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return { border: cs.borderTopColor, outline: `${cs.outlineStyle} ${cs.outlineColor}`, fill: cs.backgroundColor, box: [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 100) / 100) }; });
    const before = await read();
    const box = (await el.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const after = await read();
    expect(after.fill, 'the tint').not.toBe(before.fill);
    if (name === 'a `.kb-glass-lit` tile') expect(`${after.border} ${after.outline}`, 'the edge').not.toBe(`${before.border} ${before.outline}`);
    else expect(after.border, 'the edge').not.toBe(before.border);
    expect(after.box, 'its box').toEqual(before.box);
  });
}

/*
 * The ink (the glass flat controls design, section 5): a press on a lit control leaves `data-kb-ink` on it until its animation ends; with Motion off the ink starts nothing.
 */
test.describe('the ink', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('a press on a button leaves data-kb-ink on it until the animation ends', async ({ page }) => {
    await openParts(page);
    const button = page.locator('.kb-glass-page .kb-glass-button[data-kb-kind="secondary"]:not(:disabled):not([aria-busy]):not([data-kb-over])').first();
    await button.scrollIntoViewIfNeeded();
    await expect(button).not.toHaveAttribute('data-kb-ink', /.*/u);
    const box = (await button.boundingBox())!;
    await page.mouse.move(box.x + 12, box.y + box.height / 2);
    await page.mouse.down();
    await expect(button).toHaveAttribute('data-kb-ink', /^[ab]$/u);
    expect(await button.evaluate((el) => getComputedStyle(el, '::after').content), 'the disc is drawn').toBe('""');
    await page.mouse.up();
    await expect(button).not.toHaveAttribute('data-kb-ink', /.*/u, { timeout: 5000 });
  });
});
/*
 * The ink never clips the control it marks: a roster plate's `.kb-roster-hit` reaches over the whole card (inset -999px), and while the plate is marked (the ink's 380ms) the pointer on the card's
 * art must still be on the plate, so the plate stays lit and a click on the art lands on the card. Judged on the hit element at points on the art outside the plate's own box.
 */
test.describe('the ink and a plate\'s reach', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('while a roster plate is marked, the art outside its box still hits the plate\'s reach', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, [...PAGES, ...OVERLAYS].find((s) => s.name === 'My characters')!);
    const plate = page.locator('.kb-roster-card .kb-roster-plate.kb-glass-lit').first();
    await plate.scrollIntoViewIfNeeded();
    const box = (await plate.boundingBox())!;
    const card = (await plate.locator('xpath=ancestor::*[contains(@class,"kb-roster-card")][1]').boundingBox())!;
    expect(box.y - card.y, 'there is art above the plate').toBeGreaterThan(8);
    /* A point on the art, above the plate's own box. */
    const art = { x: card.x + card.width / 2, y: card.y + 4 };
    const hitsReach = () => page.evaluate(([x, y]) => { const e = document.elementFromPoint(x!, y!); return e?.classList.contains('kb-roster-hit') === true || e?.closest('.kb-roster-plate') !== null && e?.closest('.kb-roster-plate') !== undefined; }, [art.x, art.y]);
    await page.mouse.move(box.x + 12, box.y + box.height / 2);
    expect(await hitsReach(), 'before the press').toBe(true);
    await page.mouse.down();
    await expect(plate).toHaveAttribute('data-kb-ink', /^[ab]$/u);
    expect(await hitsReach(), 'while the plate is marked, the art still hits the plate\'s reach').toBe(true);
    await page.mouse.up();
  });
});
test.describe('with motion off', () => {
  test.use({ reducedMotion: 'reduce' });
  test('a press leaves no data-kb-ink', async ({ page }) => {
    await openParts(page);
    const button = page.locator('.kb-glass-page .kb-glass-button[data-kb-kind="secondary"]:not(:disabled):not([aria-busy]):not([data-kb-over])').first();
    await button.scrollIntoViewIfNeeded();
    const box = (await button.boundingBox())!;
    await page.mouse.move(box.x + 12, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await expect(button).not.toHaveAttribute('data-kb-ink', /.*/u);
    await page.mouse.up();
  });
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
      const frameOf = (el: Element) => `${getComputedStyle(el).outlineStyle} ${getComputedStyle(el).outlineWidth}`;
      const rest = await primary.evaluate(frameOf);
      const box = (await primary.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await settle(page);
      const face = await primary.evaluate(faceOf);
      /* Forced colors computes each layer of an image it will not draw to `none` and keeps the layers, so a face of two reads "none, none". */
      expect(face.image.split(', ').every((layer) => layer === 'none'), `the resting face is gone while lit (${face.image})`).toBe(true);
      if (forced) {
        const canvas = await page.evaluate(() => { const p = document.createElement('i'); p.style.backgroundColor = 'Canvas'; document.body.append(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; });
        expect(face.color, 'forced colors draws Canvas under CanvasText words, in a Highlight frame (#1631)').toBe(canvas);
        /* Canvas is the control's color at rest too: the frame is what says lit. */
        expect(await primary.evaluate(frameOf), 'the lit control has a 3px solid frame').toBe('solid 3px');
        expect(rest, 'and has none at rest').not.toBe('solid 3px');
      }
      else expect(await primary.evaluate((el) => getComputedStyle(el, '::before').content), 'the sheen is drawn').toBe('""');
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
 * The pack opening's gold button (the glass flat controls plan, Task 4) is a `ready` primary and owns no face: gold is for the ready and earned, filled at rest in the gold, and lit it lifts
 * to the gold's lit-high color with the sheen, as any primary does; it is not given the neon.
 */
const GOLD: readonly { name: string; open: (page: Page) => Promise<void>; control: string }[] = [
  {
    name: 'the pack opening\'s gold button',
    open: async (page) => {
      await page.goto('/?fixture=boards&story=boards-booster-packs--machine');
      await page.getByRole('button', { name: /^Buy Booster, 2\.50 orbs/ }).click();
      await page.getByRole('button', { name: 'Buy Booster · 2.50' }).click();
      await expect(page.getByRole('dialog', { name: 'Opening a Booster' })).toBeVisible();
    },
    control: '.kb-opening-gold',
  },
];
for (const c of GOLD) {
  test(`${c.name} is a ready primary: gold at rest, lifted to its lit-high with the sheen when lit`, async ({ page }) => {
    test.setTimeout(60_000);
    await c.open(page);
    await noMotion(page);
    const control = page.locator(c.control).first();
    await expect(control).toBeEnabled({ timeout: 15_000 });
    await expect(control).toHaveAttribute('data-kb-kind', 'primary');
    await expect(control).toHaveAttribute('data-kb-tone', 'ready');
    await expect(control).not.toHaveAttribute('data-kb-own-face', /.*/u);
    await control.scrollIntoViewIfNeeded();
    await unhovered(page);
    const token = (name: string) => page.evaluate((n) => { const probe = document.createElement('span'); probe.style.color = `var(${n})`; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; }, name);
    const rest = await control.evaluate(faceOf);
    expect(rest.color, 'gold at rest').toBe(await token('--kb-glass-ready'));
    expect(rest.shadow, 'no resting glow: the glow is for the just earned alone').toBe('none');
    const box = (await control.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await settle(page);
    const lit = { ...(await control.evaluate(faceOf)), sheen: await control.evaluate((el) => getComputedStyle(el, '::before').content) };
    expect(lit.sheen, 'the sheen is drawn').toBe('""');
    expect(lit.color, 'it lifts to the gold\'s lit-high').toBe(await token('--kb-glass-lit-ready-hi'));
  });
}

/*
 * The play form's Play (the glass screens plan, Task 7a) is a Salty spend, the part's own tone and no face of its own: filled at rest, and lit it takes the light's shine in Salty and
 * its lit-high gold of Salty, never the neon.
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
  const read = () => play.evaluate((el) => ({ fill: getComputedStyle(el).backgroundColor, sheen: getComputedStyle(el, '::before').backgroundImage, background: getComputedStyle(el).backgroundColor }));
  const rest = await read();
  const token = (name: string) => page.evaluate((n) => { const probe = document.createElement('span'); probe.style.color = `var(${n})`; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; }, name);
  expect(rest.background, 'a spend is filled at rest, in Salty\'s fill').toBe(await token('--kb-glass-salty'));
  const box = (await play.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const lit = await read();
  expect(lit.fill).not.toBe(rest.fill);
  expect(lit.sheen, 'the sheen is drawn').not.toBe('none');
  const salty = await page.evaluate(() => { const probe = document.createElement('span'); probe.style.color = 'var(--kb-glass-lit-salty-hi)'; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; });
  expect(lit.fill, 'the fill is Salty\'s lit-high color').toBe(salty);
});

/*
 * The Vending Machine (the glass screens plan, Task 9): Buy is a Salty primary, filled at rest (a spend stays filled), and lit it takes the light's shine in Salty and the
 * Salty lit-high color, not the neon; a stocked slot lights its code and price plate, under the pointer anywhere on the slot and under the keys.
 */
async function openMachine(page: Page) {
  await page.goto('/?fixture=boards&moment=07-vending');
  await page.getByRole('button', { name: 'Buy Whoops!, 0.50 orbs, common Move' }).click({ timeout: 10_000 });
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
}

test('hovering the Vending Machine\'s Buy lights it in Salty, not the neon', async ({ page }) => {
  await openMachine(page);
  const buy = page.locator('.kb-vending-buy');
  await expect(buy).toBeEnabled({ timeout: 15_000 });
  await unhovered(page);
  const read = () => buy.evaluate((el) => ({ fill: getComputedStyle(el).backgroundColor, sheen: getComputedStyle(el, '::before').backgroundImage, ink: getComputedStyle(el).color, background: getComputedStyle(el).backgroundColor }));
  const rest = await read();
  expect(rest.background, 'a spend is filled at rest').not.toMatch(/rgba\(0, 0, 0, 0\)/u);
  const box = (await buy.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const lit = await read();
  expect(lit.fill).not.toBe(rest.fill);
  expect(lit.sheen, 'the sheen is drawn').not.toBe('none');
  const salty = await page.evaluate(() => { const probe = document.createElement('span'); probe.style.color = 'var(--kb-glass-lit-salty-hi)'; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; });
  expect(lit.fill, 'the fill is Salty\'s lit-high color').toBe(salty);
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

/*
 * The play form's "Leave?" asks when a card holds work (a Graffiti drawing, here, left with Escape). Its Stay is a plain primary (it costs nothing, so it is not a Salty
 * spend, and it is no face of its own): the ring and fill at rest, and lit under the pointer and under the keys with the neon fill. A button that stayed marked as owning its face
 * with no rule drawing it would be neither: no fill, no hover, no press (the glass screens plan, Task 7a's final review).
 */
test('the Leave? dialog\'s Stay is a primary that lights under the pointer and under the keys', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    let demo: unknown;
    Object.defineProperty(globalThis, '__kbDemo', {
      configurable: true,
      get: () => demo,
      set(v: { me: unknown }) {
        demo = v;
        const w = globalThis as unknown as { __kbFake: { seed: { cards: (me: unknown, c: Record<string, number>) => void }; closeCue: (c: string) => Promise<unknown> } };
        w.__kbFake.seed.cards(v.me, { graffiti: 2, whoops: 1 });
        for (const card of ['graffiti', 'whoops', 'stick-around']) void w.__kbFake.closeCue(card);
      },
    });
  });
  await page.setViewportSize({ width: 1280, height: 1100 });
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  await expect(page.locator('#post-2')).toBeVisible();
  await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
  await page.getByRole('dialog', { name: 'Your hand' }).getByRole('button', { name: /^Graffiti, / }).first().click();
  await page.locator('#post-2').getByRole('button', { name: 'Play Graffiti on post 2' }).click();
  const surface = page.locator('#post-2 [data-kb-draw-surface]');
  await surface.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const at = (await surface.boundingBox())!;
  await page.mouse.move(at.x + at.width * 0.1, at.y + at.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width * 0.9, at.y + at.height * 0.5, { steps: 14 });
  await page.mouse.up();
  await expect(surface).toHaveAttribute('data-kb-strokes', '1');
  await page.keyboard.press('Escape');
  const dialog = page.getByRole('dialog', { name: 'Leave?' });
  await expect(dialog).toBeVisible();
  await noMotion(page);
  const stay = dialog.getByRole('button', { name: 'Stay' });
  await expect(stay).not.toHaveAttribute('data-kb-own-face', /.*/u);
  await expect(stay).toHaveAttribute('data-kb-kind', 'primary');
  const read = () => stay.evaluate((el) => ({ fill: getComputedStyle(el, '::before').content, border: getComputedStyle(el).borderTopColor, face: getComputedStyle(el).backgroundImage, fillColor: getComputedStyle(el).backgroundColor, shadow: getComputedStyle(el).boxShadow }));
  /* Focus starts on Stay, and the keys light it; the pointer is parked away. */
  await page.mouse.move(0, 0);
  await page.keyboard.press('Shift');
  await settle(page);
  expect(await read(), 'a key focus lights it').toMatchObject({ fill: '""' });
  await dialog.getByRole('button', { name: 'Leave' }).focus();
  await page.mouse.move(0, 0);
  await settle(page);
  const rest = await read();
  expect(rest.fill, 'not lit at rest').toBe('none');
  /* The primary at rest (the flat controls design): one flat block of the neon, the border its own color, no gradient. */
  expect(rest.fillColor, 'a primary: the neon fill at rest').toBe(rest.border);
  expect(rest.border, 'a primary: the border is the fill\'s color').not.toBe('rgba(0, 0, 0, 0)');
  expect(rest.face, 'a primary: no gradient at rest').toBe('none');
  const box = (await stay.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await settle(page);
  expect((await read()).fill, 'the pointer lights it').toBe('""');

  /*
   * The words of Stay and Leave are read against the pixels behind them (the solid sheet that stood behind the dialog's secondary buttons on main is gone; they are
   * control panes now): each button's words are made transparent, the button photographed, and the brightest pixel of its face held against the words' color at 4.5:1.
   */
  /* At rest: the pointer parked away and no key focus, since a lit face is brighter by design. */
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (const name of ['Stay', 'Leave']) {
    const button = dialog.getByRole('button', { name, exact: true });
    const ink = await button.evaluate((el) => getComputedStyle(el).color);
    await button.evaluate((el) => { el.style.setProperty('color', 'transparent', 'important'); el.querySelectorAll<HTMLElement>('*').forEach((e) => e.style.setProperty('color', 'transparent', 'important')); });
    const shot = (await button.screenshot()).toString('base64');
    await button.evaluate((el) => { el.style.removeProperty('color'); el.querySelectorAll<HTMLElement>('*').forEach((e) => e.style.removeProperty('color')); });
    const worst = await page.evaluate(async ([png, color]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      const lum = (r: number, gg: number, b: number) => [r, gg, b].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i]!, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let top = 0;
      /* The border is not behind the words: only the face inside it, 8px in, is read. */
      for (let i = 0; i < d.length; i += 4) { const x = (i / 4) % c.width; const y = Math.floor(i / 4 / c.width); if (x < 8 || y < 8 || x >= c.width - 8 || y >= c.height - 8) continue; top = Math.max(top, lum(d[i]!, d[i + 1]!, d[i + 2]!)); }
      const [r, gg, b] = (color!.match(/\d+(\.\d+)?/gu)!.slice(0, 3).map(Number)) as [number, number, number];
      const ink = lum(r, gg, b);
      return { top, ratio: (Math.max(top, ink) + 0.05) / (Math.min(top, ink) + 0.05) };
    }, [shot, ink] as const);
    expect(worst.ratio, `${name}'s words hold 4.5:1 against the brightest pixel behind them`).toBeGreaterThanOrEqual(4.5);
  }
  /* The press is last: letting go on Stay is the click that closes the dialog. */
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await settle(page);
  expect((await read()).fill, 'a press keeps it lit').toBe('""');
  await page.mouse.up();
});
