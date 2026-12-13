/**
 * Acceptance: the door has no mark, no legend, a centered block and the new line
 * (docs/plans/2026-12-12-phone-hud-tab-plan.md, Task 2). Written from the plan's Spec before the code; laid in
 * unchanged by the build.
 *
 * The board stories of the end-to-end build open with reduced motion, `.kb-hud` visible. Boxes are
 * getBoundingClientRect() in the window's pixels; a text's own box is the union of the client rects of a Range over
 * the element's contents; the tolerance is 1px unless given. `title` is `.kb-hud-door-title`, `line` is
 * `.kb-hud-door-line`, `join` is `.kb-hud-door-join`, `signIn` is `.kb-hud-door-in`, `note` is `.kb-hud-door-note`,
 * `words` is `.kb-hud-door-words`.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const DOOR = '/?fixture=boards&story=boards-00-front-door--front-door';
const DOOR_PHONE = '/?fixture=boards&story=boards-00-front-door--front-door-phone';
const CAP = '/?fixture=boards&story=boards-00-hud-past-the-cap--past-the-cap';
const DESK = { width: 1440, height: 1000 };
const PHONE = { width: 390, height: 844 };
const LINE = 'Divided World: a forum and a fighting game all-in-one.';

async function open(page: Page, url: string, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto(url);
  await expect(page.locator('.kb-hud')).toBeVisible();
}

type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number };
const need = <T,>(b: T | null | undefined, what: string): T => { expect(b, `${what} is drawn`).toBeTruthy(); return b as T; };

/** The page-side helpers every measurement uses, as one string evaluated into the page. */
const HELPERS = `
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  const textRects = (e) => { const r = document.createRange(); r.selectNodeContents(e); return Array.from(r.getClientRects()).filter((c) => c.width > 0 && c.height > 0); };
  const textBox = (e) => { const rs = textRects(e); if (!rs.length) return null; return { left: Math.min(...rs.map((c) => c.left)), right: Math.max(...rs.map((c) => c.right)) }; };
  const lines = (e) => { const rs = textRects(e); const tops = new Map(); for (const c of rs) { const k = Math.round(c.top); const t = tops.get(k) ?? { left: Infinity, right: -Infinity }; t.left = Math.min(t.left, c.left); t.right = Math.max(t.right, c.right); tops.set(k, t); } return Array.from(tops.values()); };
  const q = (s) => document.querySelector(s);
`;

/** Runs `body` in the page, with the helpers in scope. */
function inPage<T>(page: Page, body: string): Promise<T> {
  return page.evaluate(`(() => { ${HELPERS} ${body} })()`) as Promise<T>;
}

for (const [name, url, size] of [['DOOR', DOOR, DESK], ['DOOR_PHONE', DOOR_PHONE, PHONE]] as const) {
  test(`${name}: no door mark is drawn`, async ({ page }) => {
    await open(page, url, size);
    expect(await page.locator('.kb-hud-door-mark').count()).toBe(0);
  });

  test(`${name}: the empty aura holds no legend and no "Aura" word before the sockets`, async ({ page }) => {
    await open(page, url, size);
    const r = await inPage<{ aura: boolean; legends: number; before: string }>(page, `
      const aura = q('.kb-hud-aura--empty');
      if (!aura) return { aura: false, legends: 0, before: '' };
      const sockets = aura.querySelector('.kb-hud-sockets');
      const range = document.createRange();
      range.setStart(aura, 0);
      if (sockets) range.setEndBefore(sockets); else range.setEnd(aura, aura.childNodes.length);
      return { aura: true, legends: aura.querySelectorAll('.kb-hud-aura-legend').length, before: range.toString() };
    `);
    expect(r.aura, 'the empty aura is drawn').toBe(true);
    expect(r.legends, 'no legend inside it').toBe(0);
    expect(r.before, 'no "Aura" word before the sockets').not.toMatch(/\bAura\b/);
  });

  test(`${name}: the line reads the new line`, async ({ page }) => {
    await open(page, url, size);
    const text = (await page.locator('.kb-hud-door-line').textContent()) ?? '';
    expect(text.trim()).toBe(LINE);
  });

  test(`[holds] ${name}: the title reads "Who will you play?"`, async ({ page }) => {
    await open(page, url, size);
    expect(((await page.locator('.kb-hud-door-title').textContent()) ?? '').trim()).toBe('Who will you play?');
  });

  test(`${name}: the words, title and line are centered and as wide as the words' content box`, async ({ page }) => {
    await open(page, url, size);
    const r = await inPage<{ align: string[]; words: { left: number; width: number } | null; title: Box | null; line: Box | null }>(page, `
      const w = q('.kb-hud-door-words'), t = q('.kb-hud-door-title'), l = q('.kb-hud-door-line');
      if (!w || !t || !l) return { align: [], words: null, title: null, line: null };
      const cs = getComputedStyle(w);
      const pl = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth), pr = parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth);
      const wb = box(w);
      return { align: [cs.textAlign, getComputedStyle(t).textAlign, getComputedStyle(l).textAlign], words: { left: wb.left + pl, width: wb.width - pl - pr }, title: box(t), line: box(l) };
    `);
    expect(r.align, 'text-align of words, title and line').toEqual(['center', 'center', 'center']);
    const words = need(r.words, 'words'), title = need(r.title, 'title'), line = need(r.line, 'line');
    expect(Math.abs(title.width - words.width), 'the title is as wide as the words').toBeLessThanOrEqual(1);
    expect(Math.abs(line.width - words.width), 'the line is as wide as the words').toBeLessThanOrEqual(1);
  });

  test(`${name}: the title's text and the line's text are centered on the words' center`, async ({ page }) => {
    await open(page, url, size);
    const r = await inPage<{ words: Box | null; title: { left: number; right: number } | null; line: { left: number; right: number } | null }>(page, `
      return { words: box(q('.kb-hud-door-words')), title: textBox(q('.kb-hud-door-title')), line: textBox(q('.kb-hud-door-line')) };
    `);
    const words = need(r.words, 'words'), title = need(r.title, 'title text'), line = need(r.line, 'line text');
    const center = (words.left + words.right) / 2;
    expect(Math.abs((title.left + title.right) / 2 - center), 'the title').toBeLessThanOrEqual(1);
    expect(Math.abs((line.left + line.right) / 2 - center), 'the line').toBeLessThanOrEqual(1);
  });
}

test('[holds] CAP: the aura legend is drawn and starts with "Aura"', async ({ page }) => {
  await open(page, CAP, DESK);
  const r = await inPage<{ height: number; text: string } | null>(page, `
    const e = q('.kb-hud-aura-legend');
    return e ? { height: e.getBoundingClientRect().height, text: (e.textContent || '').trim() } : null;
  `);
  const legend = need(r, 'the legend');
  expect(legend.height, 'drawn').toBeGreaterThan(0);
  expect(legend.text.startsWith('Aura'), 'its text starts with Aura').toBe(true);
});

test('DOOR_PHONE: the words span the sheet and are centered on the window', async ({ page }) => {
  await open(page, DOOR_PHONE, PHONE);
  const w = need(await inPage<Box | null>(page, `return box(q('.kb-hud-door-words'));`), 'words');
  expect(w.left, 'left at most 17').toBeLessThanOrEqual(17 + 1);
  expect(w.right, 'right at least 373').toBeGreaterThanOrEqual(373 - 1);
  expect(Math.abs((w.left + w.right) / 2 - 195), 'centered on the window').toBeLessThanOrEqual(1);
});

test('DOOR_PHONE: sockets, title, line and join run down the sheet in order', async ({ page }) => {
  await open(page, DOOR_PHONE, PHONE);
  const r = await inPage<{ sockets: number | null; title: number | null; line: number | null; join: number | null }>(page, `
    const b = (s) => { const e = q(s); return e ? e.getBoundingClientRect() : null; };
    return { sockets: b('.kb-hud-sockets')?.bottom ?? null, title: b('.kb-hud-door-title')?.top ?? null, line: b('.kb-hud-door-line')?.top ?? null, join: b('.kb-hud-door-join')?.top ?? null };
  `);
  const s = need(r.sockets, 'sockets'), t = need(r.title, 'title'), l = need(r.line, 'line'), j = need(r.join, 'join');
  expect(t, 'title below the sockets').toBeGreaterThanOrEqual(s - 1);
  expect(l, 'line below the title').toBeGreaterThanOrEqual(t - 1);
  expect(j, 'join below the line').toBeGreaterThanOrEqual(l - 1);
});

test('DOOR_PHONE: Register and Sign in share a row, Register on the left and wider', async ({ page }) => {
  await open(page, DOOR_PHONE, PHONE);
  const r = await inPage<{ join: Box | null; signIn: Box | null }>(page, `return { join: box(q('.kb-hud-door-join')), signIn: box(q('.kb-hud-door-in')) };`);
  const join = need(r.join, 'join'), signIn = need(r.signIn, 'signIn');
  expect(Math.abs((join.top + join.bottom) / 2 - (signIn.top + signIn.bottom) / 2), 'vertical centers').toBeLessThanOrEqual(1);
  expect((join.left + join.right) / 2, 'join is left of sign in').toBeLessThan((signIn.left + signIn.right) / 2);
  expect(join.width, 'join is wider').toBeGreaterThan(signIn.width);
});

test('DOOR_PHONE: the note sits under the buttons, centered', async ({ page }) => {
  await open(page, DOOR_PHONE, PHONE);
  const r = await inPage<{ note: Box | null; join: Box | null; align: string }>(page, `
    const n = q('.kb-hud-door-note');
    return { note: box(n), join: box(q('.kb-hud-door-join')), align: n ? getComputedStyle(n).textAlign : '' };
  `);
  const note = need(r.note, 'note'), join = need(r.join, 'join');
  expect(note.top, 'the note is at or below the join button bottom less 1').toBeGreaterThanOrEqual(join.bottom - 1 - 1);
  expect(r.align, 'the note is centered').toBe('center');
});

test('DOOR_PHONE: the line is on one line', async ({ page }) => {
  await open(page, DOOR_PHONE, PHONE);
  const n = await inPage<number>(page, `return lines(q('.kb-hud-door-line')).length;`);
  expect(n, 'one distinct top among the line\'s client rects').toBe(1);
});

test('DOOR_PHONE at 320 by 700: the line is on two lines, balanced', async ({ page }) => {
  await open(page, DOOR_PHONE, { width: 320, height: 700 });
  const ls = await inPage<{ left: number; right: number }[]>(page, `return lines(q('.kb-hud-door-line'));`);
  expect(ls.length, 'two lines').toBe(2);
  const widths = ls.map((l) => l.right - l.left).sort((a, b) => a - b);
  expect(widths[0], 'the shorter is at least 60% of the longer').toBeGreaterThanOrEqual((widths[1] ?? 0) * 0.6);
});

test('[holds] DOOR_PHONE at 320 by 700: the page does not scroll sideways', async ({ page }) => {
  await open(page, DOOR_PHONE, { width: 320, height: 700 });
  expect(await page.evaluate(() => (document.scrollingElement as HTMLElement).scrollWidth)).toBeLessThanOrEqual(320);
});

test('[holds] DOOR: the title is on one line', async ({ page }) => {
  await open(page, DOOR, DESK);
  expect(await inPage<number>(page, `return lines(q('.kb-hud-door-title')).length;`)).toBe(1);
});

test('DOOR: the title\'s font size is 1.6 to 2 times the line\'s', async ({ page }) => {
  await open(page, DOOR, DESK);
  const r = await inPage<{ title: number; line: number }>(page, `
    return { title: parseFloat(getComputedStyle(q('.kb-hud-door-title')).fontSize), line: parseFloat(getComputedStyle(q('.kb-hud-door-line')).fontSize) };
  `);
  expect(r.title, 'at least 1.6 times the line').toBeGreaterThanOrEqual(r.line * 1.6);
  expect(r.title, 'at most twice the line').toBeLessThanOrEqual(r.line * 2);
});

test('[holds] DOOR: the HUD is 212px tall', async ({ page }) => {
  await open(page, DOOR, DESK);
  const h = await page.evaluate(() => document.querySelector('.kb-hud')!.getBoundingClientRect().height);
  expect(Math.abs(h - 212)).toBeLessThanOrEqual(1);
});

test('[holds] DOOR: the door block is inside the plate\'s inner box', async ({ page }) => {
  await open(page, DOOR, DESK);
  const r = await inPage<{ door: Box | null; plate: Box | null }>(page, `return { door: box(q('.kb-hud-door')), plate: box(q('.kb-hud-plate--door > .kb-hud-plate-in')) };`);
  const door = need(r.door, 'door'), plate = need(r.plate, 'plate');
  expect(door.left, 'left').toBeGreaterThanOrEqual(plate.left - 1);
  expect(door.right, 'right').toBeLessThanOrEqual(plate.right + 1);
  expect(door.top, 'top').toBeGreaterThanOrEqual(plate.top - 1);
  expect(door.bottom, 'bottom').toBeLessThanOrEqual(plate.bottom + 1);
});
