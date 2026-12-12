import { expect, test, type Page } from '@playwright/test';
import { OVERLAYS, PAGES, STORIES, open, type Probe } from './glass-screens.ts';
import { luminance, parseColor } from './glass-text.ts';

/**
 * A lit card's words are readable on the lit fill. A lit element (`kb-glass-lit`, parts.css) takes the neon fill on its ::before and writes the ink as
 * `--kb-glass-lit-ink`; a word inside it that carries a color of its own says `color: var(--kb-glass-lit-ink, <its color>)`, and one that forgot the
 * fallback stays its resting color on the neon (the roster's rank, Turn and ban lines were 1.19:1 and 1.25:1). This reads the page as drawn: with the
 * pointer on each lit card of the roster, the Turn dialog's class cards and the wardrobe, every word inside the lit element is held to 4.5:1 against
 * the darkest-to-lightest of the fill's opaque stops it stands on, so a line added to a card later is held to it without anyone listing it.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1, viewport: { width: 1440, height: 900 } });

const LIT = '.kb-roster-plate.kb-glass-lit, .kb-class-card.kb-glass-lit, .kb-wardrobe-card.kb-glass-lit';
const find = (name: string) => [...PAGES, ...OVERLAYS].find((s) => s.name === name)!;
/** The wardrobe is read in its board story, where the player holds gear to dress (the demo's player holds none). */
const SCREENS: readonly Probe[] = [find('My characters'), find('The Turn modal, from My characters'), { name: 'The wardrobe, in its story', path: '/?fixture=boards&story=boards-00-wardrobe--arranging' }];

const ratio = (a: readonly number[], b: readonly number[]) => {
  const [hi, lo] = [luminance(a[0]!, a[1]!, a[2]!), luminance(b[0]!, b[1]!, b[2]!)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

interface Word { readonly text: string; readonly color: string; readonly ground: string | null; readonly where: string }
interface Lit { readonly label: string; readonly fill: string; readonly words: Word[] }

const readLit = (page: Page) => page.evaluate((sel) => [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => el.matches(':hover')).map((el): Lit => {
  const words: Word[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? '').trim();
    const p = n.parentElement;
    if (!text || !p || p.closest('[aria-hidden="true"], script, style')) continue;
    const r = p.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || getComputedStyle(p).visibility === 'hidden') continue;
    /* A word on a ground of its own (a mark's solid fill) stands on that, not on the lit fill. */
    let ground: string | null = null;
    for (let a: Element | null = p; a && a !== el; a = a.parentElement) {
      const bg = getComputedStyle(a).backgroundColor;
      if (/^rgb\(/u.test(bg) || /,\s*1\)$/u.test(bg)) { ground = bg; break; }
    }
    words.push({ text: text.slice(0, 30), color: getComputedStyle(p).color, ground, where: `${p.localName}.${String(p.className).trim().split(/\s+/u).join('.')}` });
  }
  return { label: `${el.className}`, fill: getComputedStyle(el, '::before').backgroundImage, words };
}), LIT);

/** The opaque colors a fill's gradient layers name. */
const stops = (image: string): number[][] => [...image.matchAll(/rgba?\([^)]*\)/gu)].map((m) => parseColor(m[0])).filter((c): c is NonNullable<typeof c> => c !== null && c[3] >= 1).map((c) => [...c]);

for (const s of SCREENS) {
  test(`${s.name.replace(' › ', ' > ')}: every word inside a lit card reads on the lit fill`, async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, s);
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    const cards = page.locator(LIT);
    const total = await cards.count();
    expect(total, 'the screen has lit cards').toBeGreaterThan(0);
    const low: string[] = [];
    let judged = 0;
    for (let i = 0; i < Math.min(total, 8); i++) {
      const card = cards.nth(i);
      if (!(await card.isVisible())) continue;
      await card.scrollIntoViewIfNeeded();
      const box = (await card.boundingBox())!;
      await page.mouse.move(0, 0);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      for (const lit of await readLit(page)) {
        const fills = stops(lit.fill);
        expect(fills.length, `${lit.label} is lit with an opaque fill`).toBeGreaterThan(0);
        for (const w of lit.words) {
          const ink = parseColor(w.color);
          if (!ink) continue;
          judged++;
          const own = w.ground === null ? null : parseColor(w.ground);
          const worst = Math.min(...(own ? [own] : fills).map((f) => ratio(ink, f)));
          if (worst < 4.5) low.push(`${w.where} "${w.text}" ${worst.toFixed(2)}:1`);
        }
      }
    }
    expect(judged, 'the lit cards hold words').toBeGreaterThan(0);
    expect([...new Set(low)]).toEqual([]);
  });
}

/**
 * A lit host (`.kb-glass-lit-host`, parts.css; the owner's answer on #1554, 2026-12-11): the roster card is the focusable element and its name plate is inside it, so the
 * keys that reach the card light the plate as a pointer on the plate does. The plate's fill is its ::before's; at rest nothing is drawn.
 */
test('a roster card reached by Tab lights its name plate', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, find('My characters'));
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  await page.mouse.move(0, 0);
  const fills = () => page.evaluate(() => [...document.querySelectorAll('.kb-roster-card .kb-roster-plate')].map((el) => `${getComputedStyle(el, '::before').content}|${getComputedStyle(el, '::before').backgroundImage}|${getComputedStyle(el).color}`));
  const rest = await fills();
  expect(rest.length, 'the roster has cards').toBeGreaterThan(0);
  expect(rest.every((f) => f.startsWith('none|')), `no plate draws a fill at rest (${rest.join(' ; ')})`).toBe(true);
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(() => document.activeElement?.classList.contains('kb-roster-card') ?? false)) break;
  }
  expect(await page.evaluate(() => document.activeElement?.classList.contains('kb-roster-card')), 'Tab reaches a roster card').toBe(true);
  expect(await page.evaluate(() => (document.activeElement as HTMLElement).matches(':focus-visible')), 'the card is under the keys').toBe(true);
  const at = await page.evaluate(() => [...document.querySelectorAll('.kb-roster-card')].indexOf(document.activeElement!));
  const lit = await fills();
  expect(lit[at], 'the plate of the focused card is lit: its fill is drawn and its ink changes').not.toBe(rest[at]);
  expect(lit[at]!.startsWith('""|'), 'its fill is drawn').toBe(true);
  expect(lit.filter((_, i) => i !== at).every((f) => f.startsWith('none|')), 'no other plate is lit').toBe(true);
});

/**
 * A vending slot's code and price plate is a lit plate whose words are printed from an attribute (the stylesheet writes them, so no text node says them), so the loop above never reads them.
 * With the pointer on each stocked slot of the machine, the plate's own ink (what the instance prints with) is held to 4.5:1 against the lit fill's opaque stops, for every card's own ink:
 * the plate takes the lit ink where the instance would keep its card's.
 */
test('the Vending Machine\'s lit plates are printed in the lit ink, readable on the lit fill', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, find('The Vending Machine'));
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  /* Every card prints its plate in a light ink, the case the lit ink exists for: the cards the machine stocks today happen to be inked dark. */
  await page.evaluate(() => { for (const c of document.querySelectorAll<HTMLElement>('.kb-vending-cell')) { c.style.setProperty('--kb-card-ink', '#ffffff'); c.style.setProperty('--kb-slot-ink', '#ffffff'); } });
  const slots = page.locator('button.kb-vending-slot.kb-glass-lit-host');
  const total = await slots.count();
  expect(total, 'the machine has stocked slots').toBeGreaterThan(2);
  const low: string[] = [];
  for (let i = 0; i < Math.min(total, 8); i++) {
    const slot = slots.nth(i);
    await slot.scrollIntoViewIfNeeded();
    const box = (await slot.boundingBox())!;
    await page.mouse.move(0, 0);
    await page.mouse.move(box.x + box.width / 2, box.y + 12);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const read = await slot.evaluate((el) => { const p = el.querySelector('.kb-vending-slot-code')!; return { color: getComputedStyle(p).color, fill: getComputedStyle(p, '::before').backgroundImage, hover: p.matches(':hover') }; });
    expect(read.hover, `a pointer on slot ${i} is on its plate`).toBe(true);
    const fills = stops(read.fill);
    expect(fills.length, 'the plate is lit with an opaque fill').toBeGreaterThan(0);
    const ink = parseColor(read.color)!;
    const worst = Math.min(...fills.map((f) => ratio(ink, f)));
    if (worst < 4.5) low.push(`slot ${i}: ink ${read.color} on ${fills.length} stops, worst ${worst.toFixed(2)}:1`);
  }
  expect(low).toEqual([]);
});

/**
 * The HUD's lit controls (the glass screens plan, Task 8): Menu, Alerts, the orbs' link and the Turn's opener take the lit fill under the pointer, and the hand's Close and Vending Machine link
 * on the phone's sheet are GlassButtons. Every word inside one, the aria-hidden figures and the key cap included (they are drawn, so they are read), is held to 4.5:1 against the opaque stops of
 * the fill it stands on, or against the ground of its own. Hand is a spend, lit in Salty: its ink is the Salty ink, its count has a dark ground of its own.
 */
const HUD_LIT = '.kb-hud-menu, .kb-hud-alerts, .kb-hud-hand, .kb-hud-orbs, .kb-hud-turn .kb-glass-lit, .kb-hand-close, .kb-hand-vending .kb-glass-button';

const readHud = (page: Page) => page.evaluate((sel) => [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => el.matches(':hover')).map((el): Lit => {
  const words: Word[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? '').trim();
    const p = n.parentElement;
    if (!text || !p || p.closest('.kb-visually-hidden, script, style')) continue;
    const r = p.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || getComputedStyle(p).visibility === 'hidden' || getComputedStyle(p).opacity === '0') continue;
    let ground: string | null = null;
    for (let a: Element | null = p; a && a !== el; a = a.parentElement) {
      const bg = getComputedStyle(a).backgroundColor;
      if (/^rgb\(/u.test(bg) || /,\s*1\)$/u.test(bg)) { ground = bg; break; }
    }
    words.push({ text: text.slice(0, 30), color: getComputedStyle(p).color, ground, where: `${p.localName}.${String(p.className).trim().split(/\s+/u).join('.')}` });
  }
  return { label: `${el.className}`, fill: getComputedStyle(el, '::before').backgroundImage, words };
}), HUD_LIT);

for (const [label, viewport, name] of [
  ['1440', { width: 1440, height: 900 }, "The HUD, on the Main board's moment"],
  ['a phone, 390', { width: 390, height: 844 }, "The HUD, on the Main board's moment"],
  ['a phone, 390, hand open', { width: 390, height: 844 }, 'The hand, open'],
] as const) {
  test(`${name} at ${label}: every word inside a lit control of the HUD or the hand reads on the lit fill`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    await open(page, find(name));
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    const controls = page.locator(HUD_LIT);
    const total = await controls.count();
    const low: string[] = [];
    const seen = new Set<string>();
    let judged = 0;
    for (let i = 0; i < total; i++) {
      const c = controls.nth(i);
      if (!(await c.isVisible())) continue;
      const box = (await c.boundingBox())!;
      await page.mouse.move(0, 0);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      for (const lit of await readHud(page)) {
        const fills = stops(lit.fill);
        expect(fills.length, `${lit.label} is lit with an opaque fill`).toBeGreaterThan(0);
        seen.add(lit.label.split(' ')[0]!);
        for (const w of lit.words) {
          const ink = parseColor(w.color);
          if (!ink) continue;
          judged++;
          const own = w.ground === null ? null : parseColor(w.ground);
          const worst = Math.min(...(own ? [own] : fills).map((f) => ratio(ink, f)));
          if (worst < 4.5) low.push(`${lit.label.split(' ')[0]} ${w.where} "${w.text}" ${worst.toFixed(2)}:1`);
        }
      }
    }
    expect(judged, 'the lit controls hold words').toBeGreaterThan(0);
    expect([...seen].length, `the controls lit and read were ${[...seen].join(', ')}`).toBeGreaterThanOrEqual(name === 'The hand, open' ? 1 : 3);
    /* The Turn's lit tag is named where the Main layout shows it: with `kb-glass-lit` off it, this fails instead of the read skipping it. */
    if (name !== 'The hand, open' && label === '1440') expect([...seen], 'the Turn tag was lit and read').toContain('kb-glass-tag');
    expect([...new Set(low)]).toEqual([]);
  });
}

/**
 * Forced colors (the Task 8 review): the HUD's lit controls (Menu, Alerts, Hand, the orbs' link, the Turn's lit tag) take the system highlight under the pointer, with HighlightText ink, by the base lit rules
 * (parts.css) alone: hovered, each one's computed background is `Highlight` and its color `HighlightText`.
 */
test.describe('forced colors', () => {
  test.use({ forcedColors: 'active', viewport: { width: 1440, height: 900 } });
  test('the HUD\'s lit controls take Highlight and HighlightText under the pointer', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, find("The HUD, on the Main board's moment"));
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    const sys = await page.evaluate(() => {
      const probe = (prop: 'color' | 'backgroundColor', v: string) => { const el = document.createElement('i'); el.style[prop] = v; document.body.append(el); const c = getComputedStyle(el)[prop]; el.remove(); return c; };
      return { highlight: probe('backgroundColor', 'Highlight'), text: probe('color', 'HighlightText') };
    });
    const seen: string[] = [];
    for (const sel of ['.kb-hud-menu', '.kb-hud-hand', '.kb-hud-alerts', '.kb-hud-orbs', '.kb-hud-turn .kb-glass-lit']) {
      const el = page.locator(sel).first();
      if (!(await el.isVisible())) continue;
      const box = (await el.boundingBox())!;
      await page.mouse.move(0, 0);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const got = await el.evaluate((e) => ({ hover: e.matches(':hover'), bg: getComputedStyle(e).backgroundColor, color: getComputedStyle(e).color }));
      if (!got.hover) continue;
      seen.push(sel);
      expect(got.bg, `${sel} fills with Highlight`).toBe(sys.highlight);
      expect(got.color, `${sel} is inked HighlightText`).toBe(sys.text);
    }
    expect(seen.length, `lit controls read: ${seen.join(', ')}`).toBeGreaterThanOrEqual(3);
    expect(seen, 'the Turn tag was read').toContain('.kb-hud-turn .kb-glass-lit');
  });
});

/**
 * A touch screen keeps `:hover` on what was last tapped (the Task 8 final review): with `(hover: hover)` false, the Turn's class word must still read after the tap leaves the tag under
 * a stuck `:hover`, forced here over the protocol. Its ink is held to 4.5:1 against the ground it stands on (its own fill, or the plate's when it has none).
 */
test.describe('a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 1280, height: 900 } });
  test('the Turn tag keeps its class word readable under a stuck hover', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, find("The HUD, on the Main board's moment"));
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    expect(await page.evaluate(() => matchMedia('(hover: hover)').matches), 'the device does not hover').toBe(false);
    const tag = page.locator('.kb-hud-turn .kb-glass-lit').first();
    await expect(tag).toBeVisible();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.kb-hud-turn .kb-glass-lit' });
    await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
    const read = await tag.evaluate((el) => {
      const ground = (() => { for (let a: Element | null = el; a; a = a.parentElement) { const c = getComputedStyle(a).backgroundColor; if (!/, 0\)$/u.test(c) && c !== 'transparent') return c; } return 'rgb(0, 0, 0)'; })();
      return { hover: el.matches(':hover'), color: getComputedStyle(el).color, ground, lit: getComputedStyle(el, '::before').content };
    });
    expect(read.hover, 'the hover is stuck on the tag').toBe(true);
    expect(read.lit, 'no lit fill is drawn where the device does not hover').not.toBe('""');
    expect(ratio(parseColor(read.color)!, parseColor(read.ground)!), `the class word ${read.color} on ${read.ground}`).toBeGreaterThanOrEqual(4.5);
  });
});

/**
 * The Lens's and the ghost mark's lit controls (the glass screens plan, Task 7b): the open tab (and its bar, which is its words' color), the open All button, a held tile (`data-kb-lit`),
 * a pressed tile and the ghost mark each carry a color of their own at rest, and under the pointer, the keys or a press the lit state's ink (`--kb-glass-lit-ink`) must win over it. A
 * rule of the control's own at the lit state's specificity, later in the cascade, kept the light words on the neon fill. Every word inside one, and the tab's bar, is held to 4.5:1 against
 * the opaque stops of the fill, with the pointer on it, and again with the keys on it.
 */
const LENS_CONTROLS_LIT = '.kb-lens [role="tab"][aria-selected="true"], .kb-lens .kb-lens-all[aria-expanded], .kb-lens .kb-lens-compact, .kb-lens .kb-kit-tile[data-kb-lit], .kb-lens .kb-kit-tile[aria-pressed="true"], .kb-ghost-mark';
const LENS_SCREENS = [
  { name: 'The Lens with five kinds, its tabs one row that scrolls, in its story' },
  { name: 'The Lens on Whoops!, Who unfolded, in its story' },
  { name: "The author's Lens on Whoops!, in its story" },
  { name: 'The armed ghost mark, in its story', path: '/?fixture=boards&story=boards-01-marks--armed' },
] as const;
const readLens = (page: Page, how: 'hover' | 'focus') => page.evaluate(([sel, mode]) => [...document.querySelectorAll<HTMLElement>(sel!)].filter((el) => el.matches(mode === 'hover' ? ':hover' : ':focus-visible')).map((el) => {
  const words: { text: string; color: string; where: string }[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? '').trim();
    const p = n.parentElement;
    if (!text || !p || p.closest('.kb-visually-hidden, script, style')) continue;
    const r = p.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || getComputedStyle(p).visibility === 'hidden') continue;
    words.push({ text: text.slice(0, 30), color: getComputedStyle(p).color, where: `${p.localName}.${String(p.className).trim().split(/\s+/u).join('.')}` });
  }
  for (const bar of el.querySelectorAll<HTMLElement>('.kb-glass-tab-bar')) words.push({ text: 'the bar', color: getComputedStyle(bar).backgroundColor, where: 'span.kb-glass-tab-bar' });
  const kind = el.matches('[role="tab"]') ? 'tab' : el.matches('.kb-lens-all') ? 'all' : el.matches('.kb-lens-compact') ? 'compact' : el.matches('.kb-ghost-mark') ? 'ghost' : el.hasAttribute('data-kb-lit') ? 'held' : 'pressed';
  return { kind, fill: getComputedStyle(el, '::before').backgroundImage, words };
}), [LENS_CONTROLS_LIT, how] as const);

for (const how of ['hover', 'focus'] as const) {
  test(`the Lens's open tab, open All, held and pressed tiles and the ghost mark read on the lit fill under the ${how === 'hover' ? 'pointer' : 'keys'}`, async ({ page }) => {
    test.setTimeout(150_000);
    const seen = new Set<string>();
    const low: string[] = [];
    for (const s of LENS_SCREENS) {
      await open(page, 'path' in s ? { name: s.name, path: s.path } : [...PAGES, ...OVERLAYS, ...STORIES].find((p) => p.name === s.name)!);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
      /* The five-kinds story opens All once its tabs overflow; press it so the open state is read. */
      const all = page.locator('.kb-lens .kb-lens-all');
      if (s.name.includes('five kinds') && (await all.count())) await all.first().click();
      const controls = page.locator(LENS_CONTROLS_LIT);
      const total = await controls.count();
      for (let i = 0; i < total; i++) {
        const c = controls.nth(i);
        if (!(await c.isVisible())) continue;
        await c.scrollIntoViewIfNeeded();
        if (how === 'hover') {
          const box = (await c.boundingBox())!;
          await page.mouse.move(0, 0);
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        } else {
          await page.mouse.move(0, 0);
          /* A key first, so the focus that follows is the keys' (:focus-visible). */
          await page.keyboard.press('Shift');
          await c.evaluate((el) => (el as HTMLElement).focus());
        }
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        for (const lit of await readLens(page, how)) {
          const fills = stops(lit.fill);
          expect(fills.length, `${lit.kind} is lit with an opaque fill`).toBeGreaterThan(0);
          seen.add(lit.kind);
          for (const w of lit.words) {
            const ink = parseColor(w.color);
            if (!ink) continue;
            const worst = Math.min(...fills.map((f) => ratio(ink, f)));
            if (worst < 4.5) low.push(`${lit.kind} ${w.where} "${w.text}" ${worst.toFixed(2)}:1`);
          }
        }
      }
    }
    expect([...new Set(low)]).toEqual([]);
    expect([...seen].sort(), 'each kind of control was lit and read').toEqual(expect.arrayContaining(['all', 'ghost', 'held', 'pressed', 'tab']));
  });
}

/*
 * The open tab is the card's ink at rest, its bar the same color, and the lit ink when it has the keys; a kit tile that is pressed does not move under the press. Read by computed style
 * on the Lens's own story: the tab's words and its bar are the Lens's ink text token (`--kb-lens-ink-text`) at rest and `--kb-glass-lit-ink` focused, and the tile's box is the same before
 * the mouse goes down on it, while it is down and after it is up.
 */
test("the Lens's open tab and its bar are the card's ink at rest and the lit ink when focused, and a press moves no tile", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, STORIES.find((p) => p.name === "The author's Lens on Whoops!, in its story")!);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const tab = page.locator('.kb-lens [role="tab"][aria-selected="true"]');
  await expect(tab).toBeVisible();
  const colors = () => tab.evaluate((el) => {
    const probe = (name: string, host: Element) => { const s = document.createElement('span'); s.style.color = `var(${name})`; host.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
    return { words: getComputedStyle(el).color, bar: getComputedStyle(el.querySelector('.kb-glass-tab-bar')!).backgroundColor, ink: probe('--kb-lens-ink-text', el.closest('.kb-lens')!), lit: probe('--kb-glass-ink-neon', el) };
  });
  await page.mouse.move(0, 0);
  /* The open tab holds the focus when the Lens opens; at rest it is not focused. */
  await tab.evaluate((el) => (el as HTMLElement).blur());
  const rest = await colors();
  expect(rest.words, 'the open tab is the card\'s ink text at rest').toBe(rest.ink);
  expect(rest.bar, 'its bar is the same color').toBe(rest.ink);
  await page.keyboard.press('Shift');
  await tab.focus();
  const lit = await colors();
  expect(lit.words, 'focused, its words are the lit ink').toBe(lit.lit);
  expect(lit.bar, 'and its bar is too').toBe(lit.lit);

  const tile = page.locator('.kb-lens .kb-kit-tile[aria-pressed="true"]').first();
  await expect(tile).toBeVisible();
  await tile.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  const before = await tile.boundingBox();
  const at = { x: before!.x + before!.width / 2, y: before!.y + before!.height / 2 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  expect(await tile.boundingBox(), 'the box does not move while pressed').toEqual(before);
  await page.mouse.up();
  await page.mouse.move(0, 0);
  expect(await tile.boundingBox(), 'nor after').toEqual(before);
});
