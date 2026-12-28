import { buildSync } from 'esbuild';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';
import type { Demo } from '../web/src/demo.ts';
import { contrastOn, luminance, OPAQUE, parseColor } from './glass-text.ts';
import type * as Gatherer from './glass-text-page.ts';
import { settled } from './settled.ts';

/**
 * The spin form takes the colors of the surface it is on (#2348). It is the board's own small form, drawn in the board's tokens, and My log and Updates open it on
 * the glass, whose ground is near black whatever the board's mode is: there its counter and the note under its Board picker were in the board's muted ink, about 2:1.
 * axe calls text over the smoke's art "incomplete", never a violation, so each line's ink is measured here against the pixels under it. Whatever the form still took
 * from the board would change with the board's light and dark, which the glass does not have, so every color of it, each control's focus ring
 * among them, is read in both modes and must not move. The buttons' own colors are left out: each is the board's Chrome button on a face of its own, held by
 * engine/ui/contrast.ts; their focus ring stands on the glass and is held here.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1 });

type E2eWindow = typeof globalThis & { readonly __kbFake: Fake; readonly __kbDemo: Demo };
type Bundled = typeof globalThis & { kbGlassText: typeof Gatherer };

const GATHERER = buildSync({
  entryPoints: [new URL('./glass-text-page.ts', import.meta.url).pathname],
  bundle: true, format: 'iife', globalName: 'kbGlassText', target: 'es2022', write: false,
}).outputFiles[0]!.text;

const SIZES = [['1280 wide', { width: 1280, height: 1000 }], ['a phone, 390 wide', { width: 390, height: 844 }]] as const;
const MODES = ['light', 'dark'] as const;

/** An answered appeal for the log to offer a spin from, an update to spin from, and the player's characters barred from General, so the form shows its note. */
async function seed(page: Page): Promise<void> {
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(() => {
    const { __kbFake: f, __kbDemo: demo } = globalThis as E2eWindow;
    const mod = f.seed.staff('e2e-ruler', 'Kassie', 'mod');
    const { hooligan } = demo.characters;
    const post = f.seed.thread('general', hooligan, 'Appealed words', 'A post that was visited.').act;
    f.seed.ruling(f.seed.appeal(hooligan, f.seed.infraction(f.seed.visit(mod, post, {})), 'I was only joking.'), mod, 'upheld', { line: 'It stays.' });
    f.seed.update({ title: 'Washes 20% faster', body: 'Because you asked nicely.' });
    for (const character of Object.values(demo.characters)) f.seed.groupMove('e2e-ruler', { character, group: 'trialMembers', board: 'general', expiresAt: Date.now() + 86_400_000 });
  });
}

/** By the router's own history: a load starts the demo world over. */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState(null, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);

const OPEN: Readonly<Record<'My log' | 'Updates' | 'the board', (page: Page) => Promise<void>>> = {
  'My log': async (page) => { await go(page, '/log'); await page.getByRole('button', { name: /^Spin thread/u }).first().click(); },
  Updates: async (page) => { await go(page, '/updates'); await page.getByRole('button', { name: 'Spin a thread on the board' }).click(); },
  'the board': async (page) => {
    await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
    await page.locator('#post-3').getByRole('button', { name: /^Spin thread/u }).click();
  },
};

/** The form open on `where`, its boards read and its note shown. */
async function openForm(page: Page, where: keyof typeof OPEN): Promise<Locator> {
  await seed(page);
  await OPEN[where](page);
  const form = page.getByRole('form', { name: /^Spin a thread/u });
  await expect(form.getByText(/is barred from posting on General until/u)).toBeVisible();
  return form;
}

/** Has the form refused: a spin while offline. The note goes with the pick. */
async function refuse(page: Page, form: Locator): Promise<void> {
  await form.getByLabel('Board').selectOption({ index: 2 });
  await form.getByLabel('Thread title').fill('A title');
  await page.evaluate(() => (globalThis as E2eWindow).__kbFake.seed.offline(true));
  await form.getByRole('button', { name: 'Spin thread' }).click();
  await expect(form.locator('.kb-notice[data-kb-tone="refusal"]')).toBeVisible();
  await page.evaluate(() => (globalThis as E2eWindow).__kbFake.seed.offline(false));
}

const PARTS = '.kb-spin-form, .kb-spin-form *:not(.kb-button, .kb-button *, option)';

/** Every color each part of a form is drawn in, but the spin form's buttons': a border's only where one is drawn, a caret's only where one is typed at. */
const colorsOf = (form: Locator, which = PARTS): Promise<Record<string, string>> => form.evaluate((el, parts) => {
  const out: Record<string, string> = {};
  [el, ...el.querySelectorAll('*')].filter((e) => e.matches(parts)).forEach((e, i) => {
    const s = getComputedStyle(e);
    const name = `${i} ${e.localName}.${e.className}`;
    out[`${name}: ink`] = s.color;
    out[`${name}: ground`] = s.backgroundColor;
    if (parseFloat(s.borderTopWidth) > 0) out[`${name}: border`] = s.borderTopColor;
    if (e.matches('input, textarea')) out[`${name}: caret`] = s.caretColor;
  });
  return out;
}, which);

/** The color of the focus ring of each control that can take one, its buttons' among them. The focus is put back where it was; the caller has pressed a key, so a ring is drawn. */
const ringsOf = (form: Locator): Promise<Record<string, string>> => form.evaluate((el) => {
  const out: Record<string, string> = {};
  const before = document.activeElement as HTMLElement | null;
  el.querySelectorAll<HTMLElement>(':is(input, select, textarea, button):enabled, a[href]').forEach((e, i) => {
    e.focus();
    const s = getComputedStyle(e);
    if (!e.matches(':focus-visible') || s.outlineStyle !== 'solid') throw new Error(`no focus ring is drawn on ${e.localName}.${e.className}`);
    out[`${i} ${e.localName}.${e.className}: ring`] = s.outlineColor;
  });
  before?.focus();
  return out;
});

/** The form's three fields: the select, the title and the opening post. */
async function fieldsOf(form: Locator): Promise<Locator[]> {
  const fields = form.locator('.kb-input, .kb-textarea');
  await expect(fields).toHaveCount(3);
  return fields.all();
}

/** A form's colors and its controls' focus rings with the board in light and in dark, the board's own ink shown to have moved between them. */
async function inBothModes(page: Page, form: Locator, which = PARTS): Promise<[Record<string, string>, Record<string, string>]> {
  await page.keyboard.press('Tab');
  const read = async (colorScheme: (typeof MODES)[number]) => {
    await page.emulateMedia({ colorScheme });
    return { board: await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kb-fg').trim()), colors: { ...await colorsOf(form, which), ...await ringsOf(form) } };
  };
  const [light, dark] = [await read('light'), await read('dark')];
  expect(light.board, 'the board has changed its mode').not.toBe(dark.board);
  return [light.colors, dark.colors];
}

/** An ink's luminance. A see-through one has none of its own: `contrastOn` measures it on its ground. */
const lum = (color: string) => { const c = parseColor(color); if (c === null || c[3] < OPAQUE) throw new Error(`no opaque color: ${color}`); return luminance(c[0], c[1], c[2]); };
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Each line of the form's words but its buttons' with its ink's contrast against the brightest pixel under it, the text itself made transparent for the photograph. */
async function linesOf(page: Page, form: Locator): Promise<{ readonly name: string; readonly ratio: number }[]> {
  await settled(page);
  await page.addScriptTag({ content: GATHERER });
  const lines = await form.evaluate((el, parts) => {
    el.scrollIntoView({ block: 'center' });
    const out: { name: string; color: string; opacity: number; box: { x: number; y: number; width: number; height: number } }[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement!;
      if (!n.textContent!.trim() || !p.matches(parts)) continue;
      let opacity = 1;
      for (let a: Element | null = p; a; a = a.parentElement) opacity *= Number(getComputedStyle(a).opacity);
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const { x, y, width, height } of range.getClientRects()) out.push({ name: p.textContent!.trim(), color: getComputedStyle(p).color, opacity, box: { x, y, width, height } });
    }
    return out;
  }, PARTS);
  const view = page.viewportSize()!;
  for (const l of lines) {
    expect(l.opacity, `${l.name} is drawn whole`).toBe(1);
    expect(l.box.y >= 0 && l.box.y + l.box.height <= view.height, `${l.name} is in the window`).toBe(true);
  }
  await page.evaluate(() => (globalThis as Bundled).kbGlassText.hideText(true));
  const png = (await page.screenshot({ animations: 'disabled', caret: 'hide' })).toString('base64');
  await page.evaluate(() => (globalThis as Bundled).kbGlassText.hideText(false));
  const under = await page.evaluate(([shot, boxes]) => (globalThis as Bundled).kbGlassText.pixels(shot, boxes), [png, lines.map((l) => l.box)] as const);
  return lines.map((l, i) => ({ name: l.name, ratio: ratio(lum(l.color), under[i]!.brightest) }));
}

for (const where of ['My log', 'Updates'] as const) {
  for (const [label, viewport] of SIZES) {
    test.describe(`on ${where}, at ${label}`, () => {
      test.use({ viewport, colorScheme: 'light' });

      test('every line of the form reads at 4.5:1 on the glass under it', async ({ page }) => {
        /* Two photographs of the window, and the smoke's drawing before each: 90s, as e2e/glass-text.spec.ts gives a read. */
        test.setTimeout(90_000);
        const form = await openForm(page, where);
        const asked = await linesOf(page, form);
        await refuse(page, form);
        const refused = await linesOf(page, form);
        /* The lines the defect was in, and the refusal, were read. */
        for (const [lines, words] of [[asked, 'of 20000'], [asked, 'is barred'], [refused, 'of 20000'], [refused, 'offline']] as const) expect(lines.some((l) => l.name.includes(words)), words).toBe(true);
        expect([...asked, ...refused].filter((l) => l.ratio < 4.5).map((l) => `${l.name}: ${l.ratio.toFixed(2)}`)).toEqual([]);
      });

      test('no color of the form is the board\'s: none moves with the board\'s light and dark', async ({ page }) => {
        const form = await openForm(page, where);
        const [light, dark] = await inBothModes(page, form);
        expect(light).toEqual(dark);
        await refuse(page, form);
        const [lightRefused, darkRefused] = await inBothModes(page, form);
        expect(lightRefused).toEqual(darkRefused);
      });

      test('what is typed, its caret and each field\'s edge read on the field, and the buttons\' focus ring on the glass', async ({ page }) => {
        const form = await openForm(page, where);
        for (const field of await fieldsOf(form)) {
          const s = await field.evaluate((el) => { const c = getComputedStyle(el); return { ink: c.color, ground: c.backgroundColor, caret: c.caretColor, edge: c.borderTopColor }; });
          /* `contrastOn` refuses a see-through ground, so the field has one of its own. */
          expect(contrastOn(s.ink, s.ground), 'the ink').toBeGreaterThanOrEqual(4.5);
          expect(contrastOn(s.caret, s.ground), 'the caret').toBeGreaterThanOrEqual(3);
          expect(contrastOn(s.edge, s.ground), 'the edge').toBeGreaterThanOrEqual(3);
        }
        const ground = await page.evaluate(() => { const i = document.createElement('i'); i.style.color = 'var(--kb-glass-ground)'; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; });
        await form.getByLabel(/^Your opening post/u).focus();
        await page.keyboard.press('Tab');
        await expect(form.getByRole('button', { name: 'Cancel' })).toBeFocused();
        const ring = await form.getByRole('button', { name: 'Cancel' }).evaluate((el) => { const c = getComputedStyle(el); return { style: c.outlineStyle, color: c.outlineColor }; });
        expect(ring.style).toBe('solid');
        expect(contrastOn(ring.color, ground), 'the ring').toBeGreaterThanOrEqual(3);
      });
    });
  }
}

/* The form's spacing, on every surface it is on (#2363). */
for (const where of ['My log', 'Updates', 'the board'] as const) {
  for (const [label, viewport] of SIZES) {
    test.describe(`the form's spacing on ${where}, at ${label}`, () => {
      test.use({ viewport, colorScheme: 'light' });

      const boxOf = async (l: Locator) => { const b = await l.boundingBox(); if (b === null) throw new Error('not drawn'); return b; };

      test('the Board label stands clear of its select, and the select ends inside the form\'s edge', async ({ page }) => {
        const form = await openForm(page, where);
        const select = form.getByLabel('Board');
        /* A barred board's option is the longest, and a select is as wide as its longest. */
        await expect(select.locator('option', { hasText: 'barred until' })).not.toHaveCount(0);
        const clear = async () => {
          const [name, box, title] = await Promise.all([boxOf(form.getByText('Board', { exact: true })), boxOf(select), boxOf(form.getByLabel('Thread title'))]);
          /* Beside it, or on the line above it where the select has no room on the label's. */
          const above = box.y - (name.y + name.height);
          if (above < 0) expect(box.x - (name.x + name.width), 'the space beside the label').toBeGreaterThanOrEqual(5);
          /* The title field is as wide as the form's own room. */
          expect(box.x + box.width, 'the select\'s end').toBeLessThanOrEqual(title.x + title.width + 0.5);
        };
        await clear();
        await select.selectOption({ index: 2 });
        await clear();
      });

      test('a refusal stands clear of the buttons under it', async ({ page }) => {
        const form = await openForm(page, where);
        await refuse(page, form);
        const [refusal, button] = await Promise.all([boxOf(form.locator('.kb-notice[data-kb-tone="refusal"]')), boxOf(form.getByRole('button', { name: 'Spin thread' }))]);
        expect(button.y - (refusal.y + refusal.height)).toBeGreaterThanOrEqual(6);
      });
    });
  }
}

/* The other form the log opens on the glass: a ban's "Appeal to the Boss", whose field is the glass's own. */
test('the ban appeal the log opens takes no color from the board, its caret and its refusal\'s rule among them', async ({ page }) => {
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(() => {
    const { __kbFake: f, __kbDemo: demo } = globalThis as E2eWindow;
    const { hooligan } = demo.characters;
    f.seed.staff('e2e-boss', 'The Boss', 'boss');
    f.seed.wallet(demo.me, 600);
    const post = f.seed.thread('general', hooligan, 'Banned words', 'A post that was visited.').act;
    const infraction = f.seed.infraction(f.seed.visit(f.seed.staff('e2e-ruler', 'Kassie', 'mod'), post, {}), { points: 10, band: 'severe' });
    f.seed.ban(hooligan, Date.now() + 3 * 86_400_000, { days: 3, infraction });
  });
  await go(page, '/log');
  await page.getByRole('button', { name: /^Appeal to the Boss/u }).click();
  const form = page.getByRole('form', { name: 'Appeal' });
  await form.getByLabel('Your plea (public)').fill('Please.');
  await page.evaluate(() => (globalThis as E2eWindow).__kbFake.seed.offline(true));
  await form.getByRole('button', { name: /^Appeal/u }).click();
  await expect(form.locator('.kb-notice[data-kb-tone="refusal"]')).toBeVisible();
  await settled(page);
  const [light, dark] = await inBothModes(page, form, '*');
  expect(light).toEqual(dark);
});

for (const colorScheme of MODES) {
  test(`on the board, in ${colorScheme} mode, the form is in the board's own colors`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const form = await openForm(page, 'the board');
    /* Read on the root, where no surface has changed them. */
    const board = await page.evaluate(() => {
      const i = document.createElement('i');
      document.documentElement.append(i);
      const at = (t: string) => { i.style.color = `var(${t})`; return getComputedStyle(i).color; };
      const got = { ink: at('--kb-fg'), ground: at('--kb-bg'), muted: at('--kb-muted'), rule: at('--kb-rule') };
      i.remove();
      return got;
    });
    const css = (l: Locator, p: 'color' | 'background-color' | 'border-top-color' | 'caret-color') => l.evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), p);
    expect(await css(form.locator('.kb-num'), 'color')).toBe(board.muted);
    expect(await css(form.getByText(/is barred from posting/u), 'color')).toBe(board.muted);
    expect(await css(form, 'border-top-color')).toBe(board.rule);
    for (const field of await fieldsOf(form)) {
      expect(await css(field, 'color')).toBe(board.ink);
      expect(await css(field, 'background-color')).toBe(board.ground);
      expect(await css(field, 'border-top-color')).toBe(board.rule);
      expect(await css(field, 'caret-color')).toBe(board.ink);
    }
  });
}
