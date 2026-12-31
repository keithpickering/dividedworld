import { expect, test, type Page } from '@playwright/test';

/**
 * The hand's two counts, on the big hand (`bigHand`, engine/ui/story.tsx: 31 kinds, one to three copies each). How many of a kind the hand holds (`×3`) stands on the
 * Main board's card under the rarity gem, clear of the gem, the badges and the name, however the card stands (issue #2342). How many cards a chip leaves ("11 of 31
 * shown") stands, on a phone held sideways, on the chips' last line where that leaves it room, and on its own line under them everywhere else; either
 * way its room is kept before it speaks, so the cards do not move as it does (issue #2358). Sideways the chips stand between the heading and Close
 * (docs/plans/2026-12-30-landscape-phone-plan.md, Task 6), so the widths below are those of that narrower strip.
 */
const BIG_HAND = '/?fixture=boards&story=boards-05-cards--phone-salty';
test.use({ bypassCSP: true, reducedMotion: 'reduce' });

async function open(page: Page, width: number, height: number, text: number) {
  await page.setViewportSize({ width, height });
  await page.goto(BIG_HAND);
  const button = page.getByRole('button', { name: /^Hand, \d+ postcards?/ });
  await expect(button).toBeVisible({ timeout: 10_000 });
  if (text !== 100) await page.evaluate((t) => document.documentElement.setAttribute('data-kb-text-size', String(t)), text);
  await button.click();
  const hand = page.getByRole('dialog', { name: 'Your hand' });
  await expect(hand).toBeVisible();
  await expect(hand).not.toHaveAttribute('data-kb-dealing', '', { timeout: 10_000 });
  await page.mouse.move(5, 5);
  return hand;
}

/**
 * On each card that carries a count, how far the count's plate stands under the gem's lowest tip and the badges' foot and over the name's plate, in the card's own
 * pixels. The parts are measured with the card stood upright, since a turned box's bounds are not its edges; they turn and grow with the card, so what is clear upright is clear at any turn.
 */
const clearances = (page: Page) => page.locator('li.kb-hand-card:has(> .kb-hand-times)').evaluateAll((all) => all.map((li) => {
  const card = li as HTMLElement;
  card.style.transition = 'none';
  card.style.transform = 'none';
  const k = card.getBoundingClientRect().width / 150;
  const box = (s: string) => card.querySelector(s)!.getBoundingClientRect();
  const count = box('.kb-hand-times');
  const out = {
    key: card.dataset.kbCard!, row: card.dataset.kbRow!,
    gem: (count.top - box('.kb-postcard-gem').bottom) / k,
    badges: (count.top - box('.kb-postcard-badges').bottom) / k,
    name: (box('.kb-postcard-plate').top - count.bottom) / k,
    inside: count.left >= box('.kb-postcard').left && count.right <= box('.kb-postcard').right,
  };
  card.style.transform = '';
  return out;
}));

for (const text of [100, 125]) {
  test(`on the Main board at ${text}% text a card's count stands under its gem, clear of the badges and the name, in both rows and at two digits`, async ({ page }) => {
    await open(page, 1440, 900, text);
    for (const digits of [1, 2]) {
      if (digits === 2) await page.locator('.kb-hand-times').evaluateAll((all) => { for (const e of all) e.textContent = '×12'; });
      const cards = await clearances(page);
      expect(new Set(cards.map((c) => c.row)), 'the rows with a counted card').toEqual(new Set(['0', '1']));
      for (const c of cards) {
        const at = `${c.key}, row ${c.row}, ${digits} digit(s)`;
        expect(c.gem, `${at}: under the gem`).toBeGreaterThanOrEqual(4);
        expect(c.badges, `${at}: under the badges`).toBeGreaterThanOrEqual(4);
        expect(c.name, `${at}: over the name`).toBeGreaterThanOrEqual(4);
        expect(c.inside, `${at}: inside the card`).toBe(true);
      }
    }
  });

  test(`on the Main board at ${text}% text the count of the last card of each row is uncovered as the card stands in the arc`, async ({ page }) => {
    await open(page, 1440, 900, text);
    await page.addStyleTag({ content: '.kb-hand-times, .kb-postcard-gem { pointer-events: auto !important; }' });
    const covered = await page.locator('ul.kb-hand-cards').evaluate((ul) => ['0', '1'].map((row) => {
      const card = [...ul.querySelectorAll<HTMLElement>(`li[data-kb-row="${row}"]`)].reduce((a, b) => (parseFloat(a.style.getPropertyValue('--kb-fan-x')) > parseFloat(b.style.getPropertyValue('--kb-fan-x')) ? a : b));
      /* A row's last card may be held once, and draws no count: it is given the widest one. */
      let count = card.querySelector<HTMLElement>('.kb-hand-times');
      if (!count) { count = document.createElement('span'); count.className = 'kb-hand-times kb-num'; card.append(count); }
      count.textContent = '×12';
      const r = count.getBoundingClientRect();
      /* The box of a turned plate has corners the plate does not reach, so its middle is asked, in nine places. */
      const hits = [0.2, 0.5, 0.8].flatMap((x) => [0.3, 0.5, 0.7].map((y) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)));
      return { row, by: hits.filter((e) => e !== count).map((e) => e?.className) };
    }));
    expect(covered).toEqual([{ row: '0', by: [] }, { row: '1', by: [] }]);
  });

  test(`on the Main board at ${text}% text a lifted card's count is the topmost thing over all of its plate`, async ({ page }) => {
    await open(page, 1440, 900, text);
    await page.addStyleTag({ content: '.kb-hand-times, .kb-postcard-gem { pointer-events: auto !important; }' });
    const counted = page.locator('li.kb-hand-card:has(> .kb-hand-times)');
    /* One in the back row and one in the front. */
    for (const card of [counted.and(page.locator('[data-kb-row="1"]')).first(), counted.and(page.locator('[data-kb-row="0"]')).last()]) {
      await card.locator('> button').focus();
      await page.keyboard.press('Shift');
      await expect.poll(() => card.evaluate((li) => getComputedStyle(li).transform)).toMatch(/^matrix\(1\.25, 0, 0, 1\.25, 0, -110\)$/);
      const covered = await card.locator('.kb-hand-times').evaluate((count) => {
        const r = count.getBoundingClientRect();
        const hits = [0.05, 0.5, 0.95].flatMap((x) => [0.05, 0.5, 0.95].map((y) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)));
        return hits.filter((e) => e !== count).map((e) => e?.className);
      });
      expect(covered, `over the count of ${await card.getAttribute('data-kb-card')}`).toEqual([]);
    }
  });
}

/** The strip's parts, from the sheet's own top, so a sheet that scrolls or grows reads the same. */
const strip = (page: Page) => page.evaluate(() => {
  const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
  const from = drawer.getBoundingClientRect().top - drawer.scrollTop;
  const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top - from, bottom: r.bottom - from }; };
  const status = document.querySelector('.kb-hand-shown')!;
  const words = document.createRange();
  words.selectNodeContents(status);
  return {
    chips: [...document.querySelectorAll('.kb-hand-finder button')].map(box),
    count: box(status), words: status.textContent ? box(words as unknown as Element) : null,
    cards: box(document.querySelector('.kb-hand-cards')!).top, finder: box(document.querySelector('.kb-hand-finder')!),
  };
});
type Strip = Awaited<ReturnType<typeof strip>>;
/** The chips of the last line they take, and how many lines they take. */
const lastLine = (s: Strip) => { const foot = Math.max(...s.chips.map((c) => c.bottom)); return s.chips.filter((c) => c.bottom > foot - 5); };
const lines = (s: Strip) => new Set(s.chips.map((c) => Math.round((c.top + c.bottom) / 2))).size;
const beside = (s: Strip) => lastLine(s).every((c) => c.top < s.count.bottom && c.bottom > s.count.top && c.right <= s.count.left)
  && s.chips.filter((c) => !lastLine(s).includes(c)).every((c) => c.bottom <= s.count.top);
const below = (s: Strip) => s.chips.every((c) => c.bottom <= s.count.top);

/** With no chip pressed, then with Salty: where the count is, and that the press moved nothing under it. */
async function rested(page: Page) {
  const status = page.locator('.kb-hand-shown');
  const rest = await strip(page);
  expect(await status.ariaSnapshot(), 'what a screen reader hears before it speaks').toBe('- status');
  await page.getByRole('dialog', { name: 'Your hand' }).getByRole('button', { name: 'Salty', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'shown' })).toHaveText(/^\d+ of 31 shown/u);
  const pressed = await strip(page);
  /* The longest words are drawn unseen, and must be unheard too: neither textContent nor toHaveText reads generated content. */
  expect(await status.ariaSnapshot(), 'what a screen reader hears once it speaks').toMatch(/^- status: \d+ of 31 shown$/u);
  expect(pressed.cards, 'the cards, once the count speaks').toBeCloseTo(rest.cards, 0);
  expect(pressed.words!.right, 'the count\'s words end inside the strip').toBeLessThanOrEqual(pressed.finder.right);
  return { rest, pressed };
}

for (const [width, height, text, of] of [[844, 390, 100, 2], [932, 430, 100, 2], [956, 440, 125, 2], [1100, 430, 100, 1]] as const) {
  test(`sideways at ${width} by ${height} and ${text}% text the count stands on the last of the chips' ${of} line(s), pressed or not`, async ({ page }) => {
    await open(page, width, height, text);
    const { rest, pressed } = await rested(page);
    expect(lines(rest), 'lines of chips').toBe(of);
    expect(beside(rest), 'its place before it speaks').toBe(true);
    expect(beside(pressed), 'the count').toBe(true);
    expect(pressed.words!.bottom - pressed.words!.top, 'one line of words').toBeLessThan(40);
    const middle = (b: { top: number; bottom: number }) => (b.top + b.bottom) / 2;
    expect(Math.abs(middle(pressed.words!) - middle(lastLine(pressed)[0]!)), 'the words level with the chips').toBeLessThan(2);
  });
}

for (const [width, height, text, why] of [
  [844, 390, 125, 'the chips leave no room'], [667, 375, 100, 'the chips leave no room'], [667, 375, 125, 'the chips leave no room'],
  [390, 844, 100, 'the phone is upright'], [390, 844, 125, 'the phone is upright'], [360, 740, 100, 'the phone is upright'], [360, 740, 125, 'the phone is upright'],
] as const) {
  test(`at ${width} by ${height} and ${text}% text the count keeps its own line under the chips: ${why}`, async ({ page }) => {
    await open(page, width, height, text);
    const { rest, pressed } = await rested(page);
    expect(below(rest), 'its line before it speaks').toBe(true);
    expect(below(pressed), 'the count').toBe(true);
  });
}

for (const [from, to, of] of [[1236, 1248, 1], [852, 864, 2]] as const) test(`sideways, no press of any chip moves the cards, at the widths where the last of the chips' ${of} line(s) has the least room to spare`, async ({ page }) => {
  await open(page, from, 430, 125);
  const seen = new Set<boolean>();
  /* From a line with no room for the count to one with room, four pixels at a time: at each, every chip is pressed in turn, then let go. */
  for (let width = from; width <= to; width += 4) {
    await page.setViewportSize({ width, height: 430 });
    seen.add(beside(await strip(page)));
    const tops = await page.evaluate(async () => {
      const drawn = () => new Promise<number>((done) => requestAnimationFrame(() => done(document.querySelector('.kb-hand-cards')!.getBoundingClientRect().top)));
      const chips = () => [...document.querySelectorAll<HTMLElement>('.kb-hand-finder button')];
      const out = [await drawn()];
      for (let i = 0; i < chips().length; i++) { chips()[i]!.click(); out.push(await drawn()); }
      const pressed = chips().filter((c) => c.getAttribute('aria-pressed') === 'true').length;
      for (let i = 0; i < chips().length; i++) { chips()[i]!.click(); await drawn(); }
      return { out, pressed, all: chips().length };
    });
    expect(tops.pressed, 'the chips pressed at the end').toBe(tops.all);
    for (const top of tops.out) expect(top, `the cards at ${width}px, chip by chip: ${tops.out.join(', ')}`).toBeCloseTo(tops.out[0]!, 0);
  }
  expect(seen, 'the count both under the chips and beside them').toEqual(new Set([false, true]));
});

for (const [width, text] of [[968, 100], [1108, 125]] as const) {
  test(`sideways at ${width} wide and ${text}% text, where the chips only just fit one line, they keep it, pressed or not`, async ({ page }) => {
    await open(page, width, 390, text);
    const { rest, pressed } = await rested(page);
    for (const s of [rest, pressed]) expect(lines(s), 'lines of chips').toBe(1);
  });
}

for (const width of [844, 600]) test(`sideways at ${width} wide, a count too long for the chips' last line has its own line from the start, so it does not move there as it speaks`, async ({ page }) => {
  await open(page, width, 390, 100);
  /* The words a hand with sealed packs would say (Hand.test.tsx holds that it writes them here). */
  await page.locator('.kb-hand-shown').evaluate((e) => e.setAttribute('data-kb-longest', '31 of 31 shown · 2 sealed packs hidden'));
  const { rest, pressed } = await rested(page);
  expect(below(rest), 'its line before it speaks').toBe(true);
  expect(below(pressed), 'the count').toBe(true);
});

test('upright, a hand with few chips keeps the count under them, though their line has room', async ({ page }) => {
  await open(page, 390, 844, 100);
  await page.evaluate(() => { document.querySelectorAll('.kb-hand-group')[0]!.remove(); document.querySelectorAll('.kb-hand-group button').forEach((b, i) => { if (i > 1) (b as HTMLElement).style.display = 'none'; }); });
  const s = await strip(page);
  const chips = s.chips.filter((c) => c.right > c.left);
  expect(chips).toHaveLength(2);
  expect(chips.every((c) => c.bottom <= s.count.top)).toBe(true);
});
