import { expect, test, type Page } from '@playwright/test';
import { OVERLAYS, PAGES, STORIES, open, type Probe } from './glass-screens.ts';
import { armCard } from './focus.ts';
import { openWithBack } from './back-world.ts';
import { luminance, parseColor } from './glass-text.ts';
import { frames } from './boxes.ts';

/**
 * A lit card's words keep their colors and read on the tint. A lit element (`kb-glass-lit`, parts.css) is the neon edge and an opaque tint of the neon over the field
 * (its own background color) with the sheen on its ::before; it hands its words no ink, so a word inside it that carries a color of its own keeps it. This reads the page as drawn: with the
 * pointer on each lit card of the roster, the Turn dialog's class cards and the wardrobe, every word inside the lit element is held to 4.5:1 against the tint it stands on, so a
 * line added to a card later is held to it without anyone listing it. (Named for the lit ink it first held; it holds what replaced it, so the file keeps its name.)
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

interface Word {
  readonly text: string;
  readonly color: string;
  readonly ground: string | null;
  readonly where: string;
  /** The word's color is the same all the way up to the lit element: it is shown to inherit the card's. */
  readonly inherits: boolean;
  /** The word is drawn in a color the contrast guard exempts from the pressed tint (web/src/contrast.test.ts, MID_EXEMPT): the hurt, the ban and a class's large ink. */
  readonly exempt: boolean;
}
interface Lit { readonly label: string; readonly fill: string; readonly words: Word[] }

const readLit = (page: Page, which: string = LIT, mode: 'hover' | 'any' = 'hover') => page.evaluate(([sel, how]) => [...document.querySelectorAll<HTMLElement>(sel!)].filter((el) => how === 'any' || el.matches(':hover')).map((el): Lit => {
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
    const color = getComputedStyle(p).color;
    let inherits = true;
    for (let a: Element | null = p; a && a !== el; a = a.parentElement) if (getComputedStyle(a).color !== getComputedStyle(a.parentElement!).color) inherits = false;
    /* The exempt colors, as the page draws them: each token written on a probe in the word's own place, so a class's large ink is the one the word's card or chip sets. */
    const probe = document.createElement('i');
    p.appendChild(probe);
    const drawn = (token: string) => { probe.style.color = `var(${token}, transparent)`; return getComputedStyle(probe).color; };
    const exempt = ['--kb-glass-hurt', '--kb-glass-ban-text', '--kb-class-large'].some((t) => drawn(t) === color);
    probe.remove();
    words.push({ text: text.slice(0, 30), color, ground, where: `${p.localName}.${String(p.className).trim().split(/\s+/u).join('.')}`, inherits, exempt });
  }
  return { label: `${el.className}`, fill: getComputedStyle(el).backgroundColor, words };
}), [which, mode] as const);

/** The opaque colors a lit element's tint names: its own background color, which the page draws opaque (the neon's soft or mid step over the field). */
const stops = (image: string): number[][] => [...image.matchAll(/(?:rgba?|color)\([^)]*\)/gu)].map((m) => parseColor(m[0])).filter((c): c is NonNullable<typeof c> => c !== null && c[3] >= 1).map((c) => [...c]);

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
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      /* Each word's color at rest, before the pointer lights the card: the lit state hands down no ink, so lit it must be the same. */
      const cardColor = () => card.evaluate((el) => getComputedStyle(el).color);
      const restCard = await cardColor();
      const resting = new Map<string, { color: string; inherits: boolean }>();
      for (const r of (await readLit(page, LIT, 'any'))[i]?.words ?? []) resting.set(`${r.where}|${r.text}`, { color: r.color, inherits: r.inherits });
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const litCard = await cardColor();
      for (const lit of await readLit(page)) {
        const fills = stops(lit.fill);
        expect(fills.length, `${lit.label} is lit with an opaque fill`).toBeGreaterThan(0);
        for (const w of lit.words) {
          const was = resting.get(`${w.where}|${w.text}`);
          /* A word with a color of its own keeps it; a word that takes the card's color takes the lit card's neon words with it (only a word shown to inherit the card's color at rest, all the way up to the card, may do either). */
          if (was !== undefined) expect(was.inherits && was.color === restCard ? [was.color, litCard] : [was.color], `${w.where} "${w.text}" keeps its resting color when lit, or takes the card's`).toContain(w.color);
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
 * A lit card held pressed (the mid tint; the owner's answer on #1653, 2026-12-13). The Turn dialog's class cards are held with the button down, and every word in them reads at 4.5:1 on the
 * mid tint, except the words the contrast guard exempts there (web/src/contrast.test.ts, MID_EXEMPT: the hurt, the ban and a class's large ink, the "Now" chip's). The exemption is the press only: the
 * same card hovered is held above, with those words included.
 */
test('the Turn dialog\'s class cards held pressed: every word but the exempt ones reads on the mid tint', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, find('The Turn modal, from My characters'));
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const cards = page.locator('.kb-class-card.kb-glass-lit');
  const total = await cards.count();
  expect(total, 'the dialog has class cards').toBeGreaterThan(0);
  const low: string[] = [];
  let judged = 0;
  let exempt = 0;
  for (let i = 0; i < total; i++) {
    const card = cards.nth(i);
    if (!(await card.isVisible())) continue;
    await card.scrollIntoViewIfNeeded();
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await card.evaluate((el) => el.matches(':active')), `class card ${i} is held pressed`).toBe(true);
    const [lit] = await readLit(page, '.kb-class-card.kb-glass-lit', 'hover');
    /* Away from the card before the button comes up, so the press selects nothing. */
    await page.mouse.move(0, 0);
    await page.mouse.up();
    expect(lit, `class card ${i} is read`).toBeDefined();
    const fills = stops(lit!.fill);
    expect(fills.length, `${lit!.label} is pressed with an opaque fill`).toBeGreaterThan(0);
    for (const w of lit!.words) {
      const ink = parseColor(w.color);
      if (!ink) continue;
      if (w.exempt) { exempt++; continue; }
      judged++;
      const own = w.ground === null ? null : parseColor(w.ground);
      const worst = Math.min(...(own ? [own] : fills).map((f) => ratio(ink, f)));
      if (worst < 4.5) low.push(`${w.where} "${w.text}" ${worst.toFixed(2)}:1`);
    }
  }
  expect([...new Set(low)]).toEqual([]);
  expect(judged, 'the pressed class cards hold words').toBeGreaterThan(0);
  expect(exempt, 'the current class card shows its "Now" chip in the exempt large ink').toBeGreaterThan(0);
});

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
 * With the pointer on each stocked slot of the machine, the plate keeps its card's own ink on its card's own color, as at rest, and the pair is held to 4.5:1.
 */
test('the Vending Machine\'s lit plates keep their card\'s ink and read on their card\'s color', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, find('The Vending Machine'));
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const slots = page.locator('button.kb-vending-slot.kb-glass-lit-host');
  const total = await slots.count();
  expect(total, 'the machine has stocked slots').toBeGreaterThan(2);
  const read = (slot: import('@playwright/test').Locator) => slot.evaluate((el) => { const p = el.querySelector('.kb-vending-slot-code')!; return { color: getComputedStyle(p).color, ground: getComputedStyle(p).backgroundColor, hover: p.matches(':hover') }; });
  const low: string[] = [];
  for (let i = 0; i < Math.min(total, 8); i++) {
    const slot = slots.nth(i);
    await slot.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    const rest = await read(slot);
    const box = (await slot.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 12);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const lit = await read(slot);
    expect(lit.hover, `a pointer on slot ${i} is on its plate`).toBe(true);
    expect(lit.color, `slot ${i}'s plate keeps its card's ink`).toBe(rest.color);
    expect(lit.ground, `slot ${i}'s plate keeps its card's color`).toBe(rest.ground);
    const worst = ratio(parseColor(lit.color)!, parseColor(lit.ground)!);
    if (worst < 4.5) low.push(`slot ${i}: ink ${lit.color} on ${lit.ground}, ${worst.toFixed(2)}:1`);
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
    words.push({ text: text.slice(0, 30), color: getComputedStyle(p).color, ground, where: `${p.localName}.${String(p.className).trim().split(/\s+/u).join('.')}`, inherits: false, exempt: false });
  }
  return { label: `${el.className}`, fill: getComputedStyle(el).backgroundColor, words };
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
 * Forced colors (the Task 8 review): the HUD's lit controls (Menu, Alerts, Hand, the orbs' link, the Turn's lit tag) are drawn in Canvas and CanvasText under the pointer, with a Highlight frame, by the base lit
 * rules (parts.css) alone (#1631: Chromium's text backplate is Canvas, so HighlightText on Highlight was a blank block): hovered, each one's computed background is `Canvas`, its color `CanvasText` and its outline `Highlight`.
 * What a player can read is held by the pixel reads below.
 */
test.describe('forced colors', () => {
  test.use({ forcedColors: 'active', viewport: { width: 1440, height: 900 } });
  test('the HUD\'s lit controls are Canvas and CanvasText with a Highlight frame under the pointer', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, find("The HUD, on the Main board's moment"));
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    const sys = await page.evaluate(() => {
      const probe = (prop: 'color' | 'backgroundColor', v: string) => { const el = document.createElement('i'); el.style[prop] = v; document.body.append(el); const c = getComputedStyle(el)[prop]; el.remove(); return c; };
      return { highlight: probe('color', 'Highlight'), canvas: probe('backgroundColor', 'Canvas'), text: probe('color', 'CanvasText') };
    });
    const seen: string[] = [];
    for (const sel of ['.kb-hud-menu', '.kb-hud-hand', '.kb-hud-alerts', '.kb-hud-orbs', '.kb-hud-turn .kb-glass-lit']) {
      const el = page.locator(sel).first();
      if (!(await el.isVisible())) continue;
      const box = (await el.boundingBox())!;
      await page.mouse.move(0, 0);
      /* Canvas and CanvasText are also what a control is at rest in forced colors, so only the frame tells lit from rest: it is read at rest first. */
      const rest = await el.evaluate((e) => `${getComputedStyle(e).outlineStyle} ${getComputedStyle(e).outlineWidth}`);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const got = await el.evaluate((e) => ({ hover: e.matches(':hover'), bg: getComputedStyle(e).backgroundColor, color: getComputedStyle(e).color, frame: getComputedStyle(e).outlineColor, lit: `${getComputedStyle(e).outlineStyle} ${getComputedStyle(e).outlineWidth}` }));
      if (!got.hover) continue;
      seen.push(sel);
      expect(got.lit, `${sel} has a 3px solid frame when lit`).toBe('solid 3px');
      expect(rest, `${sel} has no such frame at rest`).not.toBe(got.lit);
      expect(got.bg, `${sel} fills with Canvas`).toBe(sys.canvas);
      expect(got.color, `${sel} is inked CanvasText`).toBe(sys.text);
      expect(got.frame, `${sel} is framed in Highlight`).toBe(sys.highlight);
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
 * a pressed tile and the ghost mark each carry a color of their own at rest, and under the pointer, the keys or a press they keep it: the lit state hands down no ink, so the words stay their own
 * colors on the tint. Every word inside one, and the tab's bar, is held to 4.5:1 against the opaque stops of the fill, with the pointer on it, and again with the keys on it.
 */
const LENS_CONTROLS_LIT = '.kb-lens [role="tab"][aria-selected="true"], .kb-lens .kb-lens-all[aria-expanded], .kb-lens .kb-lens-fold, .kb-lens .kb-lens-compact, .kb-lens .kb-kit-tile[data-kb-lit], .kb-lens .kb-kit-tile[aria-pressed="true"], .kb-lens .kb-lens-kind, .kb-ghost-mark, .kb-visit-mark';
/** The Lens stories' tabs are marks now, and a few fit the dock, so All is not offered; a strip held narrower than two tabs brings it, as a post with many kinds does. */
const narrowTabs = async (page: Page) => {
  await page.addStyleTag({ content: '.kb-lens-tabstrip { max-width: 90px; }' });
  await page.locator('.kb-lens .kb-lens-all').first().waitFor();
};
const LENS_SCREENS = [
  { name: 'The Lens with five kinds, its tabs one row that scrolls, in its story' },
  { name: 'The Lens on Whoops!, Who unfolded, in its story' },
  { name: "The author's Lens on Whoops!, in its story" },
  { name: 'The armed ghost mark, in its story', path: '/?fixture=boards&story=boards-01-marks--armed' },
  { name: "Stick Around's ended play, in its story", path: '/?fixture=boards&story=boards-01-lens--ended-row' },
  { name: "A visit's mark, live", path: '/?fixture=boards&story=boards-01-lens-a-visit--quiz' },
  { name: "A visit's mark, filed", path: '/?fixture=boards&story=boards-01-lens-a-visit--filed' },
  { name: "A visit's mark, talked down", path: '/?fixture=boards&story=boards-01-lens-a-visit--talked-down' },
  { name: "A visit's mark, trapped", path: '/?fixture=boards&story=boards-01-lens-a-visit--trapped' },
] as const;
/** What the visit's mark draws that is not a word: its stopwatch's strokes and fills, and the kinds' up-now square. A graphic that carries a meaning is held to 3:1 (non-text), a word to 4.5:1. */
const ICON_RATIO = 3;
const readLens = (page: Page, how: 'hover' | 'focus', controls: string = LENS_CONTROLS_LIT) => page.evaluate(([sel, mode]) => [...document.querySelectorAll<HTMLElement>(sel!)].filter((el) => el.matches(mode === 'hover' ? ':hover' : ':focus-visible')).map((el) => {
  const words: { text: string; color: string; ground: string | null; where: string }[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? '').trim();
    const p = n.parentElement;
    if (!text || !p || p.closest('.kb-visually-hidden, script, style')) continue;
    const r = p.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || getComputedStyle(p).visibility === 'hidden') continue;
    /* A word on a ground of its own (an avatar's field) stands on that, not on the lit fill. */
    let ground: string | null = null;
    for (let a: Element | null = p; a && a !== el; a = a.parentElement) {
      const bg = getComputedStyle(a).backgroundColor;
      if (/^rgb\(/u.test(bg) || /,\s*1\)$/u.test(bg)) { ground = bg; break; }
    }
    words.push({ text: text.slice(0, 30), color: getComputedStyle(p).color, ground, where: `${p.localName}.${String(p.className).trim().split(/\s+/u).join('.')}` });
  }
  const icons: { color: string; where: string }[] = [];
  /* A tab's bar is a word's color on the lit state's glass tabs; the Lens's tab is a mark's twin, so its bar is a graphic that carries a meaning (which tab is open), held as a mark's edge is. */
  for (const bar of el.querySelectorAll<HTMLElement>('.kb-glass-tab-bar')) {
    const color = getComputedStyle(bar).backgroundColor;
    if (el.closest('.kb-lens')) icons.push({ color, where: 'span.kb-glass-tab-bar' });
    else words.push({ text: 'the bar', color, ground: null, where: 'span.kb-glass-tab-bar' });
  }
  for (const part of el.querySelectorAll<SVGElement>('svg *')) {
    const cs = getComputedStyle(part);
    const where = `${part.localName}.${part.getAttribute('class') ?? ''}`;
    if (cs.stroke !== 'none') icons.push({ color: cs.stroke, where: `${where} stroke` });
    if (cs.fill !== 'none') icons.push({ color: cs.fill, where: `${where} fill` });
  }
  for (const up of el.querySelectorAll<HTMLElement>('.kb-lens-kind-up')) icons.push({ color: getComputedStyle(up).backgroundColor, where: 'span.kb-lens-kind-up' });
  /* A landed mark's notch and corner sign are squares and triangles of ink on the tile; its edge is a gradient whose first stop is the ink. */
  for (const part of el.querySelectorAll<HTMLElement>('.kb-mark-notch, .kb-mark-sign')) icons.push({ color: getComputedStyle(part).backgroundColor, where: `span.${part.className}` });
  for (const edge of el.querySelectorAll<HTMLElement>('.kb-mark-edge')) icons.push({ color: /rgba?\([^)]*\)|color\([^)]*\)/u.exec(getComputedStyle(edge).backgroundImage)?.[0] ?? 'transparent', where: 'span.kb-mark-edge' });
  const kind = el.matches('.kb-picker-kind') ? 'picker' : el.matches('.kb-reaction') ? 'reaction' : el.matches('.kb-mark:not(.kb-ghost-mark):not(.kb-visit-mark)') ? 'mark' : el.matches('.kb-lens-fold') ? 'fold' : el.matches('.kb-visit-mark') ? 'visit' : el.matches('.kb-lens-kind') ? 'kind' : el.matches('[role="tab"]') ? 'tab' : el.matches('.kb-lens-all') ? 'all' : el.matches('.kb-lens-compact') ? 'compact' : el.matches('.kb-ghost-mark') ? 'ghost' : el.hasAttribute('data-kb-lit') ? 'held' : 'pressed';
  return { kind, fill: getComputedStyle(el).backgroundColor, words, icons };
}), [controls, how] as const);

for (const how of ['hover', 'focus'] as const) {
  test(`the Lens's open tab, open All, held and pressed tiles and the ghost mark read on the lit fill under the ${how === 'hover' ? 'pointer' : 'keys'}`, async ({ page }) => {
    test.setTimeout(150_000);
    const seen = new Set<string>();
    const low: string[] = [];
    let icons = 0;
    for (const s of LENS_SCREENS) {
      await open(page, 'path' in s ? { name: s.name, path: s.path } : [...PAGES, ...OVERLAYS, ...STORIES].find((p) => p.name === s.name)!);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
      /* The five-kinds story opens All once its tabs overflow (`narrowTabs`); press it so the open state is read. */
      const all = page.locator('.kb-lens .kb-lens-all');
      if (s.name.includes('five kinds')) {
        await narrowTabs(page);
        await all.first().click();
      }
      /* A visit story opens its Lens on its own; it is closed so the mark in the post's row can be reached. */
      if (s.name.startsWith("A visit")) await page.keyboard.press('Escape');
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
            const own = w.ground === null ? null : parseColor(w.ground);
            const worst = Math.min(...(own ? [own] : fills).map((f) => ratio(ink, f)));
            if (worst < 4.5) low.push(`${lit.kind} ${w.where} "${w.text}" ${worst.toFixed(2)}:1`);
          }
          for (const i of lit.icons) {
            const ink = parseColor(i.color);
            if (!ink || ink[3] === 0) continue;
            icons++;
            const worst = Math.min(...fills.map((f) => ratio(ink, f)));
            if (worst < ICON_RATIO) low.push(`${lit.kind} ${i.where} ${worst.toFixed(2)}:1`);
          }
        }
      }
    }
    expect([...new Set(low)]).toEqual([]);
    expect(icons, 'the lit marks and kinds hold graphics').toBeGreaterThan(8);
    expect([...seen].sort(), 'each kind of control was lit and read').toEqual(expect.arrayContaining(['all', 'compact', 'fold', 'ghost', 'held', 'kind', 'pressed', 'tab', 'visit']));
  });
}

/*
 * The reaction picker's kinds, the reaction tiles and the landed marks (Task 7c; #1630): each is lit by the pointer and by the keys, and what it draws on the lit fill is read against it, words at 4.5:1
 * and the notch, the corner sign and the edge at 3:1. The kinds' emoji are glyphs with their own colors and are not read; the words are the count of a tile and a mark.
 */
/** A free reaction tile pressed, so it waits out its grace (5 s of real time: the reads below take well under that): its count, its seconds (shown under reduced motion, which this file sets) and their divider are read on the lit fill. */
async function openPendingTile(page: Page): Promise<void> {
  await page.goto('/?fixture=boards&moment=03-react');
  const tile = page.locator('#post-41 button.kb-reaction:not([aria-disabled="true"]):not(.kb-react-button)').first();
  await tile.waitFor();
  await tile.click();
  await expect(page.locator('#post-41 button.kb-reaction[data-kb-pending]')).toHaveCount(1);
}
const OVER_LIT = [
  { name: 'The React picker, from a post', sel: '.kb-picker-kind.kb-glass-lit', want: 'picker' },
  { name: 'the reaction tiles', path: '/?fixture=boards&moment=03-react', sel: 'button.kb-reaction.kb-glass-lit', want: 'reaction' },
  { name: 'the landed marks', path: '/?fixture=boards&moment=01-main', sel: '.kb-mark.kb-glass-lit:not(.kb-ghost-mark):not(.kb-visit-mark)', want: 'mark' },
  /* Named, not sampled: the "+N" mark and a spent mark, which the first dozen of a page may not reach. */
  { name: 'the "+N" mark', path: '/?fixture=boards&story=boards-01-marks--six-kinds', sel: '.kb-mark-more.kb-glass-lit', want: 'mark' },
  { name: 'a pending reaction tile', open: openPendingTile, sel: 'button.kb-reaction[data-kb-pending].kb-glass-lit', want: 'reaction' },
  { name: 'a face-down back', open: openWithBack, sel: '.kb-mark[data-kb-back="down"].kb-glass-lit', want: 'mark' },
  { name: 'a spent mark', path: '/?fixture=boards&story=boards-01-marks--spent', sel: '.kb-mark[data-kb-spent="true"].kb-glass-lit', want: 'mark' },
] as const;
for (const how of ['hover', 'focus'] as const) {
  test(`the picker's kinds, the reaction tiles and the landed marks read on the lit fill under the ${how === 'hover' ? 'pointer' : 'keys'}`, async ({ page }) => {
    test.setTimeout(150_000);
    const seen = new Set<string>();
    const low: string[] = [];
    const named: string[] = [];
    let words = 0;
    let spentIcons = 0;
    for (const s of OVER_LIT) {
      if ('open' in s) await s.open(page);
      else await open(page, 'path' in s ? { name: s.name, path: s.path } : [...PAGES, ...OVERLAYS, ...STORIES].find((p) => p.name === s.name)!);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
      const controls = page.locator(s.sel);
      const total = await controls.count();
      expect(total, `${s.want}s are lit controls on their screen`).toBeGreaterThan(0);
      for (let i = 0; i < Math.min(total, 12); i++) {
        const c = controls.nth(i);
        if (!(await c.isVisible())) continue;
        await c.scrollIntoViewIfNeeded();
        if (how === 'hover') {
          const box = (await c.boundingBox())!;
          await page.mouse.move(0, 0);
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        } else {
          await page.mouse.move(0, 0);
          await page.keyboard.press('Shift');
          await c.evaluate((el) => (el as HTMLElement).focus());
        }
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        for (const lit of await readLens(page, how, s.sel)) {
          const fills = stops(lit.fill);
          expect(fills.length, `${lit.kind} is lit with an opaque fill`).toBeGreaterThan(0);
          seen.add(lit.kind);
          if (s.name === 'a spent mark' || s.name === 'the "+N" mark' || s.name === 'a face-down back' || s.name === 'a pending reaction tile') {
            if (!named.includes(s.name)) named.push(s.name);
            /* A spent mark's icon is drawn gray and faint (marks.css), on the lit fill: it is a graphic that carries a meaning, so it is held to 3:1 by pixels. */
            const icon = c.locator('.kb-mark-icon, .kb-mark-swatch').first();
            if (s.name === 'a spent mark' && (await icon.count()) > 0) {
              const r = (await icon.boundingBox())!;
              const read = await clipContrast(page, { x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) });
              if (read.ratio < ICON_RATIO) low.push(`spent mark icon ${read.ratio.toFixed(2)}:1`);
              spentIcons++;
            }
          }
          for (const w of lit.words) {
            const ink = parseColor(w.color);
            if (!ink) continue;
            words++;
            const own = w.ground === null ? null : parseColor(w.ground);
            const worst = Math.min(...(own ? [own] : fills).map((f) => ratio(ink, f)));
            if (worst < 4.5) low.push(`${lit.kind} ${w.where} "${w.text}" ${worst.toFixed(2)}:1`);
          }
          for (const i of lit.icons) {
            const ink = parseColor(i.color);
            if (!ink || ink[3] === 0) continue;
            const worst = Math.min(...fills.map((f) => ratio(ink, f)));
            if (worst < ICON_RATIO) low.push(`${lit.kind} ${i.where} ${worst.toFixed(2)}:1`);
          }
        }
      }
    }
    expect([...new Set(low)]).toEqual([]);
    expect(words, 'the tiles and marks hold words').toBeGreaterThan(0);
    expect([...seen].sort(), 'each kind of control was lit and read').toEqual(['mark', 'picker', 'reaction']);
    expect(named.sort(), 'the "+N" mark and a spent mark were each lit and read').toEqual(['a face-down back', 'a pending reaction tile', 'a spent mark', 'the "+N" mark']);
    expect(spentIcons, 'the spent mark\'s icon was measured').toBeGreaterThan(0);
  });
}

/*
 * The open tab is a mark, larger (docs/plans/2026-12-19-lens-marks-design.md, section 1): its border and its bar are the card's ink at rest, its border is the lit state's neon when it has the keys (as a lit mark's is) and its bar keeps the ink, and
 * it is filled with a tint of that ink; a kit tile that is pressed does not move under the press. Read by computed style on the Lens's own story: the tab's border and its bar are the same color, the
 * fill is not the plain field, and the tile's box is the same before the mouse goes down on it, while it is down and after it is up.
 */
test("the Lens's open tab is a mark in the card's ink: its border and bar the same at rest, the lit neon on its border when focused, and a press moves no tile", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, STORIES.find((p) => p.name === "The author's Lens on Whoops!, in its story")!);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const tab = page.locator('.kb-lens [role="tab"][aria-selected="true"]');
  await expect(tab).toBeVisible();
  const colors = () => tab.evaluate((el) => {
    const probe = (name: string, host: Element) => { const s = document.createElement('span'); s.style.backgroundColor = `var(${name})`; host.append(s); const c = getComputedStyle(s).backgroundColor; s.remove(); return c; };
    const own = getComputedStyle(el);
    return { border: own.borderTopColor, fill: own.backgroundColor, bar: getComputedStyle(el.querySelector('.kb-glass-tab-bar')!).backgroundColor, field: probe('--kb-glass-field', el), neon: probe('--kb-glass-neon', el) };
  });
  await page.mouse.move(0, 0);
  /* The open tab holds the focus when the Lens opens; at rest it is not focused. */
  await tab.evaluate((el) => (el as HTMLElement).blur());
  const rest = await colors();
  expect(rest.bar, 'its bar is the same color as its border, the card\'s ink').toBe(rest.border);
  expect(rest.fill, 'it is filled with a tint of its ink, not the plain field').not.toBe(rest.field);
  await page.keyboard.press('Shift');
  await tab.focus();
  const lit = await colors();
  expect(lit.border, 'focused, its border is the lit state\'s neon, as a lit mark\'s is').toBe(lit.neon);
  expect(lit.bar, 'and its bar keeps the card\'s ink').toBe(rest.bar);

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

/*
 * A control cut by `clip-path` (a kind in the kinds grid, an ended row's compact button, which stands in a cut row) clips its own outline, so a ring offset outward is never painted.
 * Their ring stands inside the box (a negative offset), in the lit ink on the fill, and is still a solid line of the focus ring's width.
 */
for (const [name, story, open_, selector] of [
  ['a kind in the kinds grid', 'boards-01-lens--five-kinds', async (p: Page) => { await narrowTabs(p); await p.locator('.kb-lens .kb-lens-all').click(); }, '.kb-lens .kb-lens-kind'],
  ["an ended row's compact button", 'boards-01-lens--ended-row', async () => {}, '.kb-lens .kb-lens-compact'],
] as const) {
  test(`${name} has its focus ring inside its cut, solid and dark on the lit fill`, async ({ page }) => {
    await page.goto(`/?fixture=boards&story=${story}`);
    await page.getByRole('dialog', { name: 'Cards on this post' }).waitFor();
    await page.waitForLoadState('networkidle');
    await open_(page);
    const target = page.locator(selector).first();
    await expect(target).toBeVisible();
    await target.scrollIntoViewIfNeeded();
    await page.keyboard.press('Shift');
    await target.focus();
    const ring = await target.evaluate((el) => { const cs = getComputedStyle(el); return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), offset: parseFloat(cs.outlineOffset), color: cs.outlineColor }; });
    expect(ring.style).toBe('solid');
    expect(ring.width).toBeGreaterThanOrEqual(3);
    expect(ring.offset, 'the ring stands inside the clipped box').toBeLessThan(0);
    expect(Math.abs(ring.offset), 'and its whole width inside').toBeGreaterThanOrEqual(ring.width);
    const ink = await page.evaluate(() => { const s = document.createElement('span'); s.style.color = 'var(--kb-glass-ink-neon)'; document.body.append(s); const c = getComputedStyle(s).color; s.remove(); return c; });
    expect(ring.color, 'the ring is the lit ink, dark on the neon').toBe(ink);
    const box = (await target.boundingBox())!;
    await page.screenshot({ path: `test-results/ring-${selector.split('-').pop()}.png`, clip: { x: box.x - 12, y: box.y - 12, width: box.width + 24, height: box.height + 24 } });
  });
}

/*
 * Forced colors: a pressed toggle tile says on or off by its square. Computed style does not report the forced paint, so this reads the pixels: an on tile's square and an off tile's
 * square (the same place in each tile) are photographed and told apart, at rest and with each lit by the keys in turn. Off is an outline over the fill; on is a filled square.
 */
test.describe('forced colors', () => {
  test.use({ forcedColors: 'active', deviceScaleFactor: 1 });
  test('a pressed kit toggle shows on against off at rest and lit', async ({ page }) => {
    await open(page, STORIES.find((p) => p.name === "The author's Lens on Whoops!, in its story")!);
    const on = page.locator('.kb-lens .kb-kit-tile[aria-pressed="true"]').first();
    const off = page.locator('.kb-lens .kb-kit-tile[aria-pressed="false"]').first();
    await expect(on).toBeVisible();
    await expect(off).toBeVisible();
    await on.scrollIntoViewIfNeeded();
    /* The square's center: the mean of the 4x4 pixels around it. */
    const square = async (tile: typeof on) => {
      const at = await tile.locator('.kb-kit-tile-label').evaluate((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el, '::before'); return { x: r.left + parseFloat(cs.width) / 2, y: r.top + r.height / 2 }; });
      const png = await page.screenshot({ clip: { x: Math.round(at.x) - 2, y: Math.round(at.y) - 2, width: 4, height: 4 } });
      return page.evaluate(async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, img.width, img.height).data;
        const n = d.length / 4;
        return [0, 1, 2].map((k) => Math.round([...Array(n).keys()].reduce((sum, i) => sum + d[i * 4 + k]!, 0) / n));
      }, png.toString('base64'));
    };
    await page.mouse.move(0, 0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const rest = { on: await square(on), off: await square(off) };
    expect(rest.on, `at rest the on square (${rest.on}) is not the off square (${rest.off})`).not.toEqual(rest.off);
    await page.keyboard.press('Shift');
    await on.focus();
    const litOn = await square(on);
    await off.focus();
    const litOff = await square(off);
    expect(litOn, `lit, the on square (${litOn}) is not the off square (${litOff})`).not.toEqual(litOff);
  });
});

/*
 * The compact button's ring stands inside its box, so what it draws (the chevron, the avatar and name line, the second line) stops short of every edge of the box by the ring's width: no glyph is
 * under the ring. The ring is read as drawn, with the keys on the button, at 1440 and on a phone.
 */
test("an ended row's compact button keeps its content clear of its inside ring, on every edge", async ({ page }) => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/?fixture=boards&story=boards-01-lens--ended-row');
    await page.getByRole('dialog', { name: 'Cards on this post' }).waitFor();
    await page.waitForLoadState('networkidle');
    const button = page.locator('.kb-lens .kb-lens-compact').first();
    await page.keyboard.press('Shift');
    await button.focus();
    const m = await button.evaluate((el) => {
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const parts = [...el.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
      return {
        style: cs.outlineStyle,
        ring: parseFloat(cs.outlineWidth),
        inside: -parseFloat(cs.outlineOffset),
        top: Math.min(...parts.map((r) => r.top)) - box.top,
        bottom: box.bottom - Math.max(...parts.map((r) => r.bottom)),
        start: Math.min(...parts.map((r) => r.left)) - box.left,
        end: box.right - Math.max(...parts.map((r) => r.right)),
        height: box.height,
      };
    });
    expect(m.style, 'the focused button has its ring').toBe('solid');
    expect(m.ring).toBeGreaterThanOrEqual(3);
    expect(m.inside, 'inside its box').toBeGreaterThanOrEqual(m.ring);
    for (const edge of ['top', 'bottom', 'start', 'end'] as const) expect(m[edge], `at ${viewport.width} the content is ${m[edge]}px from the ${edge} edge; the ring is ${m.ring}px`).toBeGreaterThanOrEqual(m.ring);
    expect(m.height, 'two lines stay under 64px').toBeLessThan(64);
  }
});

/*
 * Forced colors, the words (#1631): under `forcedColors: 'active'` a lit control's words must still be drawn against their ground. Computed style does not report the forced paint, so
 * this reads pixels: each word's rectangle is photographed with the control lit by the pointer and again by the keys, the ground is the commonest pixel in it, and the word is the pixel
 * farthest from the ground in luminance; the pair is held to 4.5:1. A blank block (the word drawn in its ground's own color) is one flat color and reads 1:1.
 */
const FORCED_LIT: readonly { readonly name: string; readonly probe: Probe; readonly sel: string; readonly host?: string; readonly min?: number; readonly glyphs?: string; readonly frame?: boolean }[] = [
  { name: 'a roster plate on My characters', probe: find('My characters'), sel: '.kb-roster-plate.kb-glass-lit', host: '.kb-roster-card' },
  { name: "the Lens's open tab", probe: STORIES.find((p) => p.name === "The author's Lens on Whoops!, in its story")!, sel: '.kb-lens [role="tab"][aria-selected="true"]' },
  { name: "the Lens's All button", probe: STORIES.find((p) => p.name === 'The Lens on Whoops!, Who unfolded, in its story')!, sel: '.kb-lens .kb-lens-all' },
  { name: 'a class card', probe: find('The Turn modal, from My characters'), sel: '.kb-class-card.kb-glass-lit', host: '.kb-class-card > input', frame: true },
  { name: 'a picker kind', probe: OVERLAYS.find((p) => p.name === 'The React picker, from a post')!, sel: '.kb-picker-kind.kb-glass-lit', glyphs: ':scope > span', min: 2 },
  { name: 'a reaction tile', probe: { name: 'the reaction tiles', path: '/?fixture=boards&moment=03-react' }, sel: 'button.kb-reaction.kb-glass-lit', glyphs: '.kb-reaction-emoji, .kb-reaction-count', min: 2 },
  { name: 'a landed mark', probe: { name: 'the landed marks', path: '/?fixture=boards&moment=01-main' }, sel: '.kb-mark.kb-glass-lit:not(.kb-ghost-mark):not(.kb-visit-mark)', glyphs: '.kb-mark-icon, .kb-mark-swatch, .kb-mark-count', min: 1.5 },
  { name: 'a Log filter (Task 5)', probe: { name: 'My log, on the Log board\'s moment', path: '/?fixture=boards&moment=12-log' }, sel: '.kb-log .kb-tabs .kb-glass-tab[aria-pressed="false"]' },
  { name: 'a toast\'s dismiss (Task 5)', probe: { name: 'the toasts', path: '/?fixture=boards&moment=01-board-toasts' }, sel: '.kb-toast-x', glyphs: 'svg', min: 3 },
  { name: 'the toasts\' "+N more" (Task 5)', probe: { name: 'the toasts', path: '/?fixture=boards&moment=01-board-toasts' }, sel: '.kb-toasts-more' },
];

const wordRects = (page: Page, sel: string, glyphs?: string) => page.evaluate(([s, g]) => {
  const el = document.querySelector<HTMLElement>(s!)!;
  el.scrollIntoView({ block: 'center' });
  const out: { text: string; x: number; y: number; w: number; h: number }[] = [];
  /* A control whose face is hidden from a screen reader (an emoji, a count, an icon) is read by the box of each glyph it draws. */
  if (g) {
    for (const part of el.querySelectorAll<HTMLElement>(g)) { const r = part.getBoundingClientRect(); if (r.width >= 4 && r.height >= 4) out.push({ text: (part.textContent ?? part.className).trim().slice(0, 24) || 'icon', x: r.x, y: r.y, w: r.width, h: r.height }); }
    return out;
  }
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? '').trim();
    const p = n.parentElement;
    if (!text || !p || p.closest('[aria-hidden="true"], script, style')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (r.width >= 4 && r.height >= 4) out.push({ text: text.slice(0, 24), x: r.x, y: r.y, w: r.width, h: r.height });
  }
  return out;
}, [sel, glyphs] as const);

/** The contrast of the farthest pixel from the commonest one in a clip of the page. */
const clipContrast = async (page: Page, whole: { x: number; y: number; width: number; height: number }) => {
  /* Two pixels in from the word's box on each side, so the edge of a backplate or a frame beside it is not read as the word. */
  const inset = whole.width > 10 && whole.height > 10 ? 2 : 0;
  const clip = { x: whole.x + inset, y: whole.y + inset, width: whole.width - 2 * inset, height: whole.height - 2 * inset };
  const png = await page.screenshot({ clip });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    const lum = (r: number, gg: number, b: number) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(gg) + 0.0722 * f(b); };
    const count = new Map<string, number>();
    for (let i = 0; i < d.length; i += 4) { const k = `${d[i]},${d[i + 1]},${d[i + 2]}`; count.set(k, (count.get(k) ?? 0) + 1); }
    const [ground] = [...count.entries()].sort((a, b) => b[1] - a[1])[0]!;
    const gl = lum(...(ground.split(',').map(Number) as [number, number, number]));
    /* The contrast the top 3% of the pixels reach: a word or a glyph covers more than that, and a stray pixel does not make a flat block read. */
    const ratios: number[] = [];
    for (const [k, n] of count) { const [r, gg, b] = k.split(',').map(Number) as [number, number, number]; const l = lum(r, gg, b); const q = (Math.max(l, gl) + 0.05) / (Math.min(l, gl) + 0.05); for (let i = 0; i < n; i++) ratios.push(q); }
    ratios.sort((x, y) => y - x);
    return { ground, ratio: ratios[Math.max(0, Math.ceil(ratios.length * 0.03) - 1)] ?? 1 };
  }, png.toString('base64'));
};

/* The pixel read can fail and can pass: a flat block (a word drawn in its ground's own color) reads 1:1, and a word in CanvasText on Canvas reads far above 4.5:1. */
test('the pixel read reports a flat block, or a flat block with one stray pixel, as 1:1 and a readable word above 4.5:1', async ({ page }) => {
  await page.setContent('<body style="margin:0;background:#fff"><div id="flat" style="position:absolute;left:10px;top:10px;width:60px;height:30px;background:#fff;color:#fff;font:20px sans-serif">Blank</div><div id="speck" style="position:absolute;left:10px;top:100px;width:60px;height:30px;background:#fff"><i style="position:absolute;left:5px;top:5px;width:1px;height:1px;background:#000"></i></div><div id="word" style="position:absolute;left:10px;top:60px;width:60px;height:30px;background:#fff;color:#000;font:20px sans-serif">Word</div></body>');
  /* A page built by setContent has never navigated, and 'load' does not wait for its first frame: a capture that comes before the view has a frame to copy fails in Chromium with
     "Unable to capture screenshot" (#1891). Two frames mean the renderer has drawn one, so the view has a surface to copy. */
  await frames(page, 2);
  const rect = (id: string) => page.locator(`#${id}`).boundingBox().then((b) => ({ x: b!.x, y: b!.y, width: b!.width, height: b!.height }));
  expect((await clipContrast(page, await rect('flat'))).ratio, 'a flat block').toBeCloseTo(1, 1);
  expect((await clipContrast(page, await rect('word'))).ratio, 'a readable word').toBeGreaterThan(4.5);
  /* One contrasting pixel in a flat block is no word. */
  expect((await clipContrast(page, await rect('speck'))).ratio, 'a single stray pixel').toBeCloseTo(1, 1);
});

test.describe('forced colors, the words', () => {
  test.use({ forcedColors: 'active', deviceScaleFactor: 1, viewport: { width: 1440, height: 900 } });
  for (const how of ['the pointer', 'the keys'] as const) {
    for (const c of FORCED_LIT) {
      test(`${c.name} reads under ${how}`, async ({ page }) => {
        test.setTimeout(120_000);
        await open(page, c.probe);
        await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
        if (c.sel === '.kb-lens .kb-lens-all') await narrowTabs(page);
        const el = page.locator(c.sel).first();
        await expect(el).toBeVisible();
        await el.scrollIntoViewIfNeeded();
        await page.mouse.move(0, 0);
        if (how === 'the pointer') {
          const box = (await el.boundingBox())!;
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          expect(await el.evaluate((e) => e.matches(':hover')), 'the pointer is on it').toBe(true);
        } else {
          await page.keyboard.press('Shift');
          await (c.host ? page.locator(c.host).first() : el).focus();
          expect(await page.evaluate(() => document.activeElement?.matches(':focus-visible')), 'the keys are on it').toBe(true);
        }
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        /* A control the keys light through a radio inside it is drawn in the lit frame (Canvas, CanvasText, a 3px Highlight outline), which its words alone would not show. */
        if (c.frame) expect(await el.evaluate((e) => `${getComputedStyle(e).outlineStyle} ${getComputedStyle(e).outlineWidth}`), 'the control is framed as lit').toBe('solid 3px');
        const rects = await wordRects(page, c.sel, c.glyphs);
        expect(rects.length, 'the control has words').toBeGreaterThan(0);
        const bad: string[] = [];
        for (const r of rects) {
          const read = await clipContrast(page, { x: Math.max(0, Math.floor(r.x)), y: Math.max(0, Math.floor(r.y)), width: Math.ceil(r.w), height: Math.ceil(r.h) });
          if (read.ratio < (c.min ?? 4.5)) bad.push(`"${r.text}" ${read.ratio.toFixed(2)}:1 on ${read.ground}`);
        }
        expect(bad, 'each lit word is drawn against its ground').toEqual([]);
      });
    }
  }
});

/*
 * Forced colors, the Rankings row and the `yours` tag (#1631's other two Highlight/HighlightText pairs): a resting `yours` tag's words (green on the old code, so tabs.css's rule is untouched), and a lit row's words with the row's own `Yours` tag inside it, are each
 * read by pixels against their ground, as above, with the row lit by the pointer and by the keys. A lit row and an unlit one stay told apart (the lit row's edge is a Highlight line), and
 */
const RANKINGS: Probe = { name: "Rankings, on the Rankings board's moment", path: '/?fixture=boards&moment=13-rankings' };
test.describe('forced colors, the rankings', () => {
  test.use({ forcedColors: 'active', deviceScaleFactor: 1, viewport: { width: 1440, height: 2000 } });
  const prepare = async (page: Page) => {
    await open(page, RANKINGS);
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    await expect(page.locator('.kb-rankings-table [data-kb-tone="yours"]').first()).toBeVisible();
    await page.mouse.move(0, 0);
  };
  const reads = async (page: Page, sel: string) => {
    const bad: string[] = [];
    const rects = await wordRects(page, sel);
    expect(rects.length, 'there are words').toBeGreaterThan(0);
    for (const r of rects) {
      const read = await clipContrast(page, { x: Math.max(0, Math.floor(r.x)), y: Math.max(0, Math.floor(r.y)), width: Math.ceil(r.w), height: Math.ceil(r.h) });
      if (read.ratio < 4.5) bad.push(`"${r.text}" ${read.ratio.toFixed(2)}:1 on ${read.ground}`);
    }
    return bad;
  };
  const YOURS = '.kb-rankings-table .kb-glass-tag[data-kb-tone="yours"]';

  test('a resting yours tag reads', async ({ page }) => {
    await prepare(page);
    expect(await reads(page, YOURS)).toEqual([]);
  });

  for (const how of ['the pointer', 'the keys'] as const) {
    test(`a row lit by ${how} reads, with its yours tag, and stands apart from an unlit row`, async ({ page }) => {
      await prepare(page);
      const yoursRow = page.locator('.kb-rankings-table tbody > tr', { has: page.locator('[data-kb-tone="yours"]') }).first();
      const at = await yoursRow.evaluate((tr) => [...tr.parentElement!.children].indexOf(tr));
      const sel = `.kb-rankings-table tbody > tr:nth-child(${at + 1})`;
      await yoursRow.scrollIntoViewIfNeeded();
      const frame = () => yoursRow.evaluate((tr) => getComputedStyle(tr.querySelector('.kb-rankings-name')!, '::after').backgroundColor);
      const restFrame = await frame();
      if (how === 'the pointer') {
        const box = (await yoursRow.boundingBox())!;
        await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
      } else {
        await page.keyboard.press('Shift');
        await yoursRow.locator('a.kb-rankings-link').focus();
      }
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      expect(await reads(page, sel), 'each word of the lit row is drawn against its ground').toEqual([]);
      expect(await frame(), 'the lit row has an edge the unlit row does not').not.toBe(restFrame);
    });
  }
});

/*
 * Forced colors, states that must not look like lit (the quality review of 7c): lit is a single solid 3px Highlight outline, flush against the control. The states drawn near it, an open Lens's mark, your own reaction and the chosen
 * Present For You tile, each say what they are with a double line (a double border or a double outline), which lit never uses. A border and an outline are drawn as they compute, forced colors included (it is the text, not
 * the lines, that Chromium repaints), so each is read from the page; a pixel read of the strip across a control's edge was tried first and is too noisy on these pages' grounds to hold a count of lines.
 */
const lines = (el: import('@playwright/test').Locator) => el.evaluate((e) => { const c = getComputedStyle(e); return { outline: `${c.outlineStyle} ${c.outlineWidth}`, border: c.borderTopStyle }; });
const litLines = async (page: Page, el: import('@playwright/test').Locator) => {
  await el.scrollIntoViewIfNeeded();
  const box = (await el.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const now = await lines(el);
  await page.mouse.move(0, 0);
  return now;
};
test.describe('forced colors, lit apart from expanded, own and chosen', () => {
  test.use({ forcedColors: 'active', deviceScaleFactor: 1, viewport: { width: 1440, height: 1400 } });
  const still = (page: Page) => page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });

  test('an open Lens\'s mark and your own reaction are double lines where a lit control is one solid outline', async ({ page }) => {
    await page.goto('/?fixture=boards&story=boards-01-marks-a-famous-post--lens-first');
    await still(page);
    const open = page.locator('.kb-mark[aria-expanded="true"]').first();
    const other = page.locator('.kb-mark[aria-expanded="false"]').first();
    await expect(open).toBeVisible();
    await expect(other).toBeVisible();
    await page.mouse.move(0, 0);
    expect(await litLines(page, other), 'a lit mark is a solid 3px outline on a plain border').toEqual({ outline: 'solid 3px', border: 'solid' });
    expect((await lines(open)).border, 'an open mark has a double border').toBe('double');
    await page.goto('/?fixture=boards&moment=03-react');
    await still(page);
    const own = page.locator('#post-42 button.kb-reaction[data-kb-own]');
    const free = page.locator('#post-41 button.kb-reaction.kb-glass-lit').first();
    await page.mouse.move(0, 0);
    expect((await litLines(page, free)).outline, 'a lit tile is a solid 3px outline').toBe('solid 3px');
    expect((await lines(own)).outline.split(' ')[0], 'your own reaction has a double outline').toBe('double');
  });

  test('the chosen Present For You tile has a double border where a lit one has a solid outline', async ({ page }) => {
    await page.addInitScript(() => {
      let demo: unknown;
      Object.defineProperty(globalThis, '__kbDemo', { configurable: true, get: () => demo, set(v: { me: string }) {
        demo = v;
        const fake = (globalThis as unknown as import('./glass-screens.ts').E2eWindow).__kbFake;
        fake.seed.cards(v.me, { 'present-for-you': 1, whoops: 1 });
        fake.seed.gear(v.me, { 'baseball-cap': 1 });
        fake.seed.wallet(v.me, 900);
        for (const card of ['present-for-you', 'whoops', 'stick-around']) void fake.closeCue(card);
      } });
    });
    await page.goto('/b/general');
    await page.waitForFunction(() => '__kbFake' in globalThis);
    await page.evaluate(() => { const t = (globalThis as unknown as import('./glass-screens.ts').E2eWindow).__kbDemo.thread; history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); });
    await page.locator('article').first().waitFor();
    await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
    await armCard(page, /^Present For You\b/);
    await page.getByRole('button', { name: /^Play Present For You on post \d+$/u }).last().click();
    const dialog = page.getByRole('dialog', { name: 'Present For You' });
    await dialog.waitFor();
    await still(page);
    await dialog.getByRole('radio', { name: 'Whoops!' }).check({ force: true });
    const chosen = dialog.locator('.dw-present-tile[data-kb-chosen]').first();
    await page.mouse.move(0, 0);
    expect((await lines(chosen)).border, 'the chosen tile has a double border').toBe('double');
    await dialog.getByRole('tab', { name: /^Your wardrobe/u }).click();
    const gear = dialog.locator('.dw-present-tile').first();
    expect((await litLines(page, gear)).outline, 'a lit tile is a solid 3px outline').toBe('solid 3px');
  });
});


/*
 * A label that wraps its hidden radio (#1636): the keys are on the radio inside the label, not on the label, and the glass's lit rules wrote only the label's own `:focus-visible`. A class card, a wardrobe
 * facing swatch (read in its own story below: press Mustache in Worn now and the Facing row is drawn) and a Present For You tile each wear `kb-glass-lit` and wrap a radio; with the keys on the radio each is drawn lit (the fill, the lit ink on every word), as a pointer on it draws it.
 */
async function openPresentForm(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let demo: unknown;
    Object.defineProperty(globalThis, '__kbDemo', { configurable: true, get: () => demo, set(v: { me: string }) {
      demo = v;
      const fake = (globalThis as unknown as import('./glass-screens.ts').E2eWindow).__kbFake;
      fake.seed.cards(v.me, { 'present-for-you': 1, whoops: 1 });
      fake.seed.gear(v.me, { 'baseball-cap': 1 });
      fake.seed.wallet(v.me, 900);
      for (const card of ['present-for-you', 'whoops', 'stick-around']) void fake.closeCue(card);
    } });
  });
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(() => { const t = (globalThis as unknown as import('./glass-screens.ts').E2eWindow).__kbDemo.thread; history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); });
  await page.locator('article').first().waitFor();
  await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
  await armCard(page, /^Present For You\b/);
  await page.getByRole('button', { name: /^Play Present For You on post \d+$/u }).last().click();
  await page.getByRole('dialog', { name: 'Present For You' }).waitFor();
}

test.describe('a label that wraps a hidden radio lights under the keys', () => {
  const CASES = [
    { name: 'a class card', probe: find('The Turn modal, from My characters'), sel: '.kb-class-card.kb-glass-lit' },
  ] as const;
  const keysOnRadio = async (page: Page, label: import('@playwright/test').Locator) => {
    await label.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    await page.keyboard.press('Shift');
    await label.locator('> input').focus();
    expect(await label.locator('> input').evaluate((el) => el.matches(':focus-visible')), 'the keys are on the radio').toBe(true);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  };
  const litRead = async (page: Page, label: import('@playwright/test').Locator, tag: string) => {
    const fill = await label.evaluate((el) => ({ content: getComputedStyle(el, '::before').content, image: getComputedStyle(el, '::before').backgroundImage, own: getComputedStyle(el).backgroundImage, bloom: getComputedStyle(el, '::after').content }));
    expect(fill.content, `${tag} is drawn lit: its sheen is the ::before`).toBe('""');
    expect(fill.bloom, `${tag} has no bloom: lit draws a tint and a sheen only`).toBe('none');
    const id = await label.evaluate((el) => { el.setAttribute('data-kb-reading', ''); return true; });
    expect(id).toBe(true);
    const lit = (await readLit(page, '[data-kb-reading]', 'any'))[0]!;
    const fills = stops(lit.fill);
    expect(fills.length, `${tag} is lit with an opaque fill`).toBeGreaterThan(0);
    const low: string[] = [];
    for (const w of lit.words) {
      const ink = parseColor(w.color);
      if (!ink) continue;
      const own = w.ground === null ? null : parseColor(w.ground);
      const worst = Math.min(...(own ? [own] : fills).map((f) => ratio(ink, f)));
      if (worst < 4.5) low.push(`${w.where} "${w.text}" ${worst.toFixed(2)}:1`);
    }
    await label.evaluate((el) => el.removeAttribute('data-kb-reading'));
    expect(low, `${tag}'s words read on the lit fill`).toEqual([]);
  };
  for (const c of CASES) {
    test(`${c.name} is lit when the keys are on its radio`, async ({ page }) => {
      test.setTimeout(120_000);
      await open(page, c.probe);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
      const label = page.locator(c.sel).first();
      await expect(label).toBeVisible();
      await keysOnRadio(page, label);
      await litRead(page, label, c.name);
      expect(await label.evaluate((el) => `${getComputedStyle(el).outlineStyle} ${getComputedStyle(el).outlineWidth}`), `${c.name} shows the focus ring`).toBe('solid 3px');
    });
  }
  test('a Present For You tile is lit when the keys are on its radio, and shows one focus ring', async ({ page }) => {
    test.setTimeout(120_000);
    await openPresentForm(page);
    const dialog = page.getByRole('dialog', { name: 'Present For You' });
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    const label = dialog.locator('.dw-present-tile').first();
    await keysOnRadio(page, label);
    await litRead(page, label, 'a Present For You tile');
    /* One ring: the part's, on the label; Present's own outline for the tile is gone. */
    const ring = await label.evaluate((el) => ({ own: `${getComputedStyle(el).outlineStyle} ${getComputedStyle(el).outlineWidth} ${getComputedStyle(el).outlineOffset}`, before: getComputedStyle(el, '::before').outlineStyle, after: getComputedStyle(el, '::after').outlineStyle }));
    expect(ring, 'one inside ring of 3px, drawn on the label alone').toEqual({ own: 'solid 3px -3px', before: 'none', after: 'none' });
  });
});


/*
 * The picker's last row (the final review of 7c): the lit frame (3px, flush) and the focus ring (3px at an offset) of every kind stand inside what clips them. The picker is opened from a post's React button at 1440 x 900, and each kind's line (its width and
 * its offset past the kind's box) must lie inside the client box of every ancestor that clips (an overflow that is not visible, or a clip-path). Two ways of reaching the kinds, both at the scroller's edge where the kind is brought into view:
 * the pointer's, which brings each kind in with the page's own scroll (Playwright's `scrollIntoViewIfNeeded`, which honors `scroll-margin`); and the keys', the picker's own path (Picker.tsx: an arrow key calls `focus()` on the next kind, and the browser's scroll to it is what
 * the kind's `scroll-margin` is for), with no scroll of the test's own. The keys' half goes back from the last kind to the first with the arrow keys.
 */
const cutBy = (k: import('@playwright/test').Locator) => k.evaluate((el) => {
  const c = getComputedStyle(el);
  const reach = c.outlineStyle === 'none' ? 0 : (parseFloat(c.outlineWidth) || 0) + Math.max(0, parseFloat(c.outlineOffset) || 0);
  const r = el.getBoundingClientRect();
  const box = { l: r.left - reach, t: r.top - reach, r: r.right + reach, b: r.bottom + reach };
  const out: string[] = [];
  for (let a = el.parentElement; a; a = a.parentElement) {
    const s = getComputedStyle(a);
    if (s.overflowX === 'visible' && s.overflowY === 'visible' && s.clipPath === 'none') continue;
    const q = a.getBoundingClientRect();
    const bl = parseFloat(s.borderLeftWidth);
    const bt = parseFloat(s.borderTopWidth);
    const inner = { l: q.left + bl, t: q.top + bt, r: q.left + bl + a.clientWidth, b: q.top + bt + a.clientHeight };
    const side = { left: inner.l - box.l, top: inner.t - box.t, right: box.r - inner.r, bottom: box.b - inner.b };
    for (const [name, v] of Object.entries(side)) if (v > 0.5) out.push(`${name} ${v.toFixed(1)}px by ${a.className.toString().slice(0, 30)}`);
  }
  return out;
});
for (const forced of [false, true] as const) {
  test.describe(`the picker's kinds keep their line whole, ${forced ? 'forced colors' : 'plain'}`, () => {
    test.use({ forcedColors: forced ? 'active' : 'none', deviceScaleFactor: 1, viewport: { width: 1440, height: 900 } });
    const openPicker = async (page: Page) => {
      await page.goto('/?fixture=boards&moment=03-react');
      await page.locator('.kb-react-button').first().click();
      await page.locator('.kb-picker-kind').first().waitFor();
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    };
    test("the pointer's line round each kind, brought into view by the page, ends inside what clips it", async ({ page }) => {
      test.setTimeout(150_000);
      await openPicker(page);
      const kinds = page.locator('.kb-picker-kind');
      const total = await kinds.count();
      expect(total).toBeGreaterThan(8);
      const cut: string[] = [];
      for (let i = 0; i < total; i++) {
        const k = kinds.nth(i);
        await k.scrollIntoViewIfNeeded();
        await page.mouse.move(0, 0);
        const b = (await k.boundingBox())!;
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const over = await cutBy(k);
        if (over.length) cut.push(`kind ${i}: ${over.join('; ')}`);
      }
      expect(cut, 'no kind has its line cut').toEqual([]);
    });
    test("the keys' ring round each kind, reached by the arrow keys with no scroll of the test's own, ends inside what clips it", async ({ page }) => {
      test.setTimeout(150_000);
      await openPicker(page);
      const kinds = page.locator('.kb-picker-kind');
      const total = await kinds.count();
      expect(total).toBeGreaterThan(8);
      await page.mouse.move(0, 0);
      await page.keyboard.press('Shift');
      await kinds.first().focus();
      await page.keyboard.press('End');
      const cut: string[] = [];
      const seen = new Set<number>();
      /* A serpentine over the grid as it is drawn: along a row with Left, up with Up, back along the next with Right, until every kind has had the keys. */
      let way: 'ArrowLeft' | 'ArrowRight' = 'ArrowLeft';
      for (let step = 0; step < 80 && seen.size < total; step++) {
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const at = await page.evaluate(() => [...document.querySelectorAll('.kb-picker-kind')].indexOf(document.activeElement as Element));
        expect(at, 'the arrow keys keep focus on the kinds').toBeGreaterThanOrEqual(0);
        if (!seen.has(at)) { seen.add(at); const over = await cutBy(kinds.nth(at)); if (over.length) cut.push(`kind ${at}: ${over.join('; ')}`); }
        const before = at;
        await page.keyboard.press(way);
        const after = await page.evaluate(() => [...document.querySelectorAll('.kb-picker-kind')].indexOf(document.activeElement as Element));
        if (after === before) { await page.keyboard.press('ArrowUp'); way = way === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft'; }
      }
      expect(seen.size, 'every kind had the keys').toBe(total);
      expect(cut, 'no kind has its ring cut').toEqual([]);
    });
  });
}

/*
 * A lit face-down back shows the lit tint over its cloud (#1633; the flat controls plan, Task 5): the cloud is a child under the tile's own background (marks.css z-index -3), so the lit tint is laid on the cloud itself. A pixel inside the tile, off its
 * icon and its count, reads brighter lit than at rest, and still not a solid block. Without the tint on the cloud the cloud paints over the tile's tint and lit reads as rest.
 */
test('a lit face-down back shows the lit tint over its cloud', async ({ page }) => {
  test.setTimeout(120_000);
  await openWithBack(page);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const back = page.locator('.kb-mark[data-kb-back="down"]').first();
  await back.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  const at = async () => { const r = (await back.boundingBox())!; const x = Math.round(r.x + r.width / 2); const y = Math.round(r.y + 5); const png = await page.screenshot({ clip: { x: x - 3, y, width: 7, height: 1 } }); return page.evaluate(async (b64) => { const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = 1; const g = c.getContext('2d')!; g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, img.width, 1).data; let l = 0; for (let i = 0; i < img.width; i++) l += 0.2126 * d[i * 4]! + 0.7152 * d[i * 4 + 1]! + 0.0722 * d[i * 4 + 2]!; return l / img.width; }, png.toString('base64')); };
  const rest = await at();
  const b = (await back.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const lit = await at();
  /* Relative, so the exact brightness of the cloud may move. The flat design's lit state is a tint of the neon (the flat controls plan, Task 5), no longer a solid block, so a lit back is the cloud under that tint: clearly brighter than at rest, and not a flat fill. */
  expect(lit - rest, `lit (${lit.toFixed(0)}) is the neon tint over the cloud, brighter than the cloud alone (${rest.toFixed(0)} at rest)`).toBeGreaterThan(25);
  expect(lit, `lit (${lit.toFixed(0)}) is a tint, not a solid block: the cloud still shows through it`).toBeLessThan(230);
});


/*
 * The wardrobe's facing swatches (#1636; the second delta review of #1637): press Mustache in Worn now on the wardrobe's story and the Facing row is drawn. With the keys on a swatch's radio the swatch is lit (its fill and bloom) and
 * shows the part's one ring, inside its edge, plainly and under forced colors; after a pointer press it shows no ring at all (the old `:focus-within` ring drew a 2px one outside on a press).
 */
for (const forced of [false, true] as const) {
  test(`a wardrobe facing swatch is lit with one ring under the keys and has no ring after a pointer press${forced ? ', in forced colors' : ''}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ forcedColors: forced ? 'active' : 'none' });
    await page.goto('/?fixture=boards&story=boards-00-wardrobe--arranging');
    await page.getByRole('button', { name: /Mustache/u }).first().click();
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    const faces = page.locator('.kb-wardrobe-face');
    await expect(faces.first()).toBeVisible();
    const face = faces.nth(1);
    const ring = (l: import('@playwright/test').Locator) => l.evaluate((el) => ({ style: getComputedStyle(el).outlineStyle, width: getComputedStyle(el).outlineWidth, offset: getComputedStyle(el).outlineOffset, fill: getComputedStyle(el, '::before').content, bloom: getComputedStyle(el, '::after').content }));
    /* A pointer press: no ring (the radio is focused, but not by the keys). */
    await page.mouse.move(0, 0);
    const b = (await face.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    /* The press may re-draw the row; the radio holds the focus either way, as a pointer's (not the keys'). */
    await faces.nth(1).locator('> input').focus();
    await page.mouse.move(0, 0);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect((await ring(faces.nth(1))).style, 'a pointer press leaves no ring').toBe('none');
    /* The keys: lit, with the part's one inside ring. */
    await page.keyboard.press('Shift');
    await faces.nth(2).locator('> input').focus();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await faces.nth(2).locator('> input').evaluate((el) => el.matches(':focus-visible')), 'the keys are on the radio').toBe(true);
    const keyed = await ring(faces.nth(2));
    expect(keyed, 'lit, with one 3px ring inside its edge').toMatchObject({ style: 'solid', width: '3px', offset: '-3px', fill: '""', bloom: 'none' });
  });
}

/*
 * The log, the Settlement, the alerts and the toasts (the glass screens plan, Task 5): the character filters (`Tabs` as toggles) and a toast's controls are lit by the pointer and by the keys, and what they
 * draw on the lit fill is read against it, words at 4.5:1 and the dismiss button's cross at 3:1. A toast's dismiss and "+N more" had no lit state before this task, so the toast's reads fail on the old code (no
 * opaque lit fill to read against).
 */
const TASK5_LIT = [
  { name: 'the Log\'s character filters', probe: { name: 'My log, on the Log board\'s moment', path: '/?fixture=boards&moment=12-log' } as Probe, controls: '.kb-log .kb-tabs .kb-glass-tab', min: 2 },
  { name: 'the Alerts\' character filters', probe: find('Alerts'), controls: '.kb-alerts .kb-tabs .kb-glass-tab', min: 2 },
  { name: 'the Settlement\'s character tabs', probe: { name: 'the settlement', path: '/?fixture=boards&moment=09-settlement' } as Probe, controls: '.kb-settled .kb-tabs .kb-glass-tab', min: 2 },
  { name: 'a toast\'s dismiss and "+N more"', probe: { name: 'the toasts', path: '/?fixture=boards&moment=01-board-toasts' } as Probe, controls: '.kb-toast-x, .kb-toasts-more', min: 3 },
] as const;
for (const how of ['hover', 'focus'] as const) {
  test(`the Task 5 filters and the toasts' controls read on the lit fill under the ${how === 'hover' ? 'pointer' : 'keys'}`, async ({ page }) => {
    test.setTimeout(150_000);
    const low: string[] = [];
    for (const s of TASK5_LIT) {
      await open(page, s.probe);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
      const controls = page.locator(s.controls);
      await expect(controls.first(), `${s.name} are drawn`).toBeVisible({ timeout: 15_000 });
      const total = await controls.count();
      expect(total, `${s.name} are more than ${s.min - 1}`).toBeGreaterThanOrEqual(s.min);
      let judged = 0;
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
          await page.keyboard.press('Shift');
          await c.evaluate((el) => (el as HTMLElement).focus());
        }
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        for (const lit of await readLens(page, how, s.controls)) {
          const fills = stops(lit.fill);
          if (fills.length === 0) { low.push(`${s.name}: "${lit.words[0]?.text ?? lit.kind}" is not lit with an opaque fill`); continue; }
          judged++;
          for (const w of lit.words) {
            const ink = parseColor(w.color);
            if (!ink) continue;
            const worst = Math.min(...fills.map((f) => ratio(ink, f)));
            if (worst < 4.5) low.push(`${s.name} ${w.where} "${w.text}" ${worst.toFixed(2)}:1`);
          }
          for (const i of lit.icons) {
            const ink = parseColor(i.color);
            if (!ink || ink[3] === 0) continue;
            const worst = Math.min(...fills.map((f) => ratio(ink, f)));
            if (worst < ICON_RATIO) low.push(`${s.name} ${i.where} ${worst.toFixed(2)}:1`);
          }
        }
      }
      expect(judged, `${s.name} were lit and read`).toBeGreaterThan(0);
    }
    expect([...new Set(low)]).toEqual([]);
  });
}

/**
 * The section being read is cyan ink at rest, and lit it is the lit state's line and tint with its words reading on the tint (the glass screens plan, Task 6; the
 * glass's flat controls design, section 4): the Guide's contents link and the Updates archive's. The current mark is a color of its own, so lit it must still read
 * on the tint the lit state lays under it; this reads the cascade as drawn.
 */
for (const [name, path, current] of [
  ['the Guide\'s contents link', '/guide', '.kb-guide-toc a[aria-current="location"]'],
  ['the Updates archive\'s link', '/?fixture=boards&story=boards-03-updates--newest', '.kb-updates-archive a[aria-current="page"]'],
] as const) {
  for (const how of ['pointer', 'keys'] as const) {
    test(`${name}, the one being read, is cyan ink at rest and reads on the lit tint under the ${how}`, async ({ page }) => {
      await open(page, { name, path } as Probe);
      const link = page.locator(current).first();
      await link.scrollIntoViewIfNeeded();
      await page.mouse.move(0, 0);
      const ink = () => link.evaluate((el) => getComputedStyle(el.matches('.kb-updates-archive a') ? el.querySelector('b')! : el).color);
      const rest = await ink();
      const neon = await page.evaluate(() => { const p = document.createElement('i'); p.style.color = 'var(--kb-glass-neon-text)'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; });
      expect(rest, 'cyan ink at rest').toBe(neon);
      if (how === 'pointer') {
        const b = (await link.boundingBox())!;
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      } else {
        await page.keyboard.press('Shift');
        await link.focus();
      }
      const lit = await link.evaluate((el) => { const cs = getComputedStyle(el); return { fill: cs.backgroundColor, bar: cs.boxShadow, lit: el.matches(':hover, :focus-visible') }; });
      expect(lit.bar, 'the side bar stays when the link is lit').toMatch(/inset/u);
      expect(lit.lit, `the link is lit by the ${how}`).toBe(true);
      const fill = parseColor(lit.fill);
      expect(fill && fill[3] >= 1, `the lit tint ${lit.fill} is opaque`).toBe(true);
      const [read] = await readLit(page, current, 'any');
      expect(read!.words.length, 'the link has words').toBeGreaterThan(0);
      for (const w of read!.words) {
        const c = parseColor(w.color)!;
        const under = parseColor(w.ground ?? lit.fill)!;
        expect(ratio(c, under), `"${w.text}" (${w.where}) ${w.color} on ${w.ground ?? lit.fill}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
}
