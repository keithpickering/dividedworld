/**
 * Acceptance, Task 3: the card's line under the tab bar (docs/plans/2026-12-11-lens-fit-and-about-plan.md). `lensAbout` answers from
 * the cards' own summaries; the Lens draws it as the first paragraph of a card's tab.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LENS_BACK_ABOUT, lensAbout } from './lens-words.ts';
import { CARD_BACK } from './plays.ts';
import type { CardPlay, CardUi } from './types.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { ThreadScreen } from '../thread/Thread.tsx';

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
const entry = (key: string): Pick<CardUi, 'key' | 'summary'> => ({ key, summary: `Summary of ${key}.` });
const entries = [entry('k1'), entry('k2'), entry('k4')];
const play = (card: string, extra: Partial<CardPlay> = {}): CardPlay => ({ id: `play-${card}`, card, layer: 1, caster: 'c1', message: '', config: {}, playedAt: '2026-10-01T00:00:00Z', post: 'p1', ...extra });
const sprungPlay = (spring: string, becameKey: string) => play(`${CARD_BACK}:${spring}`, { faceDown: true, revealed: { card: becameKey, spring, at: '2026-10-02T00:00:00Z' } });

describe('lensAbout', () => {
  test('LENS_BACK_ABOUT is the back\'s line', () => {
    expect(LENS_BACK_ABOUT).toBe('A card set face down. It shows itself if something on this post springs it.');
  });

  test('a card key with an entry gives that entry\'s summary, whatever the plays', () => {
    expect(lensAbout(entries, 'k1', [])).toBe('Summary of k1.');
    expect(lensAbout(entries, 'k2', [play('k1'), play('k2')])).toBe('Summary of k2.');
  });

  test('a card key with no entry gives null', () => {
    expect(lensAbout(entries, 'k9', [play('k9')])).toBeNull();
  });

  test('a live back (CARD_BACK) gives LENS_BACK_ABOUT, and never the summary of a card a live back hides', () => {
    expect(lensAbout(entries, CARD_BACK, [play(CARD_BACK, { faceDown: true })])).toBe(LENS_BACK_ABOUT);
    /* Another back on the post has sprung into k2: that one is a different kind, and k2's summary is not the live back's. */
    expect(lensAbout(entries, CARD_BACK, [play(CARD_BACK, { faceDown: true }), sprungPlay('s1', 'k2')])).toBe(LENS_BACK_ABOUT);
    expect(lensAbout(entries, CARD_BACK, [])).toBe(LENS_BACK_ABOUT);
  });

  test('a sprung back\'s kind gives the summary of the card it revealed', () => {
    expect(lensAbout(entries, `${CARD_BACK}:s1`, [play(CARD_BACK, { faceDown: true }), sprungPlay('s1', 'k4')])).toBe('Summary of k4.');
  });

  test('a sprung back\'s kind with no revealed play among the post\'s plays (taken back) gives LENS_BACK_ABOUT', () => {
    expect(lensAbout(entries, `${CARD_BACK}:s1`, [play('k1'), sprungPlay('s2', 'k4')])).toBe(LENS_BACK_ABOUT);
    expect(lensAbout(entries, `${CARD_BACK}:s1`, [])).toBe(LENS_BACK_ABOUT);
  });

  test('a sprung back whose revealed card has no entry gives null', () => {
    expect(lensAbout(entries, `${CARD_BACK}:s1`, [sprungPlay('s1', 'k9')])).toBeNull();
  });

  test.each(['visit', 'report', 'appeal'])('the %s kind is no card and gives null', (kind) => {
    expect(lensAbout(entries, kind, [play('k1')])).toBeNull();
  });
});

/* The Lens, opened from a post's mark in a thread drawn by the thread screen. */
const KEYS = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'] as const;
const instance = { ...testInstance, cards: KEYS.map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}` })) };
const cardUi = (key: string): CardUi => ({ key, describe: () => 'Does a thing. And more.', summary: `Summary of ${key}.`, status: `Status of ${key}`, art });
const cards = KEYS.map(cardUi);

function world() {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const third = fake.seed.account('third');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const gloomba = fake.seed.character(third, 'Gloomba', 'heel');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  fake.signInAs(me);
  const play = (kind: string) => { fake.clock.advance(60_000); return fake.seed.card(spritey, second, kind, { message: `${kind} by ${spritey}` }); };
  return { fake, spritey, gloomba, thread, second, play };
}
type World = ReturnType<typeof world>;

async function show(w: World) {
  const doc = (await w.fake.threadPage(w.thread, { page: null, seq: null }, null, []))!;
  renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards, boot: await w.fake.boot() });
}
const article = (seq: number) => screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
const markOf = async (card: string) => within(await article(2)).findByRole('button', { name: new RegExp(`^${card}, \\d plays?`, 'u') });
const lens = () => screen.getByRole('dialog', { name: 'Cards on this post' });
const panel = () => within(lens()).getByRole('tabpanel');
const aboutOf = () => panel().querySelector('.kb-lens-about');
const tab = (name: string) => within(lens()).getByRole('tab', { name });
/** A world with k1 and k2 played on post 2, shown, with the Lens open on Card 1. */
async function opened() {
  const w = world();
  w.play('k1'); w.play('k2');
  await show(w);
  await userEvent.click(await markOf('Card 1'));
  return w;
}

describe('the Lens\'s line under the tab bar', () => {
  test('on a card\'s tab the tabpanel\'s first paragraph is the card\'s summary, before the State line', async () => {
    await opened();
    const first = panel().querySelector('p')!;
    expect(first).toHaveTextContent('Summary of k1.');
    expect(first).toHaveClass('kb-lens-about');
    const state = panel().querySelector('.kb-lens-line')!;
    expect(state).toHaveTextContent('Status of k1');
    expect(first.compareDocumentPosition(state) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  test('moving to another tab by the arrow keys shows that tab\'s summary in its place', async () => {
    await opened();
    expect(aboutOf()).toHaveTextContent('Summary of k1.');
    tab('Card 1').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('Card 2')).toHaveAttribute('aria-selected', 'true');
    expect(panel().querySelectorAll('.kb-lens-about')).toHaveLength(1);
    expect(aboutOf()).toHaveTextContent('Summary of k2.');
    expect(panel()).not.toHaveTextContent('Summary of k1.');
  });

  test('moving to another tab by a press shows that tab\'s summary in its place', async () => {
    await opened();
    await userEvent.click(tab('Card 2'));
    expect(panel().querySelectorAll('.kb-lens-about')).toHaveLength(1);
    expect(aboutOf()).toHaveTextContent('Summary of k2.');
    await userEvent.click(tab('Card 1'));
    expect(aboutOf()).toHaveTextContent('Summary of k1.');
  });

  test('a live back\'s tab says LENS_BACK_ABOUT, and the hidden card\'s summary is nowhere in the Lens', async () => {
    const w = world();
    w.play('k1');
    w.fake.clock.advance(60_000);
    w.fake.seed.set(w.spritey, w.second, 'k3', { at: w.fake.clock.now() });
    await show(w);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /set face down/u }));
    await userEvent.click(tab('Card back'));
    expect(aboutOf()).toHaveTextContent(LENS_BACK_ABOUT);
    expect(aboutOf()!.textContent).toBe('A card set face down. It shows itself if something on this post springs it.');
    expect(lens()).not.toHaveTextContent('Summary of k3.');
  });

  test('a sprung back\'s tab says the summary of the card it became', async () => {
    const w = world();
    w.play('k1');
    w.fake.clock.advance(60_000);
    const set = w.fake.seed.set(w.spritey, w.second, 'k4', { at: w.fake.clock.now() });
    w.fake.clock.advance(1_000);
    w.fake.seed.spring(set, { trigger: 'quote', by: w.gloomba });
    await show(w);
    await userEvent.click(await markOf('Card 1'));
    await userEvent.click(tab('Card 4'));
    expect(aboutOf()).toHaveTextContent('Summary of k4.');
  });

  test('while the All grid shows no line is drawn, and the card\'s tab has it again after', async () => {
    await opened();
    expect(aboutOf()).not.toBeNull();
    const row = within(lens()).getByRole('tablist');
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 330 });
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 700 });
    fireEvent.scroll(row);
    await userEvent.click(await within(lens()).findByRole('button', { name: 'All 2' }));
    expect(lens().querySelector('.kb-lens-kinds')).not.toBeNull();
    expect(lens().querySelector('.kb-lens-about')).toBeNull();
    await userEvent.click(within(lens()).getByRole('button', { name: 'All 2' }));
    expect(lens().querySelector('.kb-lens-kinds')).toBeNull();
    expect(aboutOf()).not.toBeNull();
  });

  test('on the visit\'s tab no line is drawn, and a card\'s tab beside it has one', async () => {
    const w = world();
    w.play('k1');
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
    w.fake.seed.visit(clerk, w.second, { at: w.fake.clock.now(), endsInMs: 161 * 60_000, line: 'Routine inspection.' });
    await show(w);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
    const visit = screen.getByRole('dialog', { name: /^Visit/u });
    expect(visit.querySelector('.kb-lens-about')).toBeNull();
    await userEvent.click(within(visit).getByRole('tab', { name: 'Card 1' }));
    expect(visit.querySelector('.kb-lens-about')).toHaveTextContent('Summary of k1.');
    await userEvent.click(within(visit).getAllByRole('tab')[0]!);
    expect(visit.querySelector('.kb-lens-about')).toBeNull();
  });

  test('[holds] the State line still shows the card\'s status', async () => {
    await opened();
    expect(panel().querySelector('.kb-lens-line')).toHaveTextContent('Status of k1');
    await userEvent.click(tab('Card 2'));
    expect(panel().querySelector('.kb-lens-line')).toHaveTextContent('Status of k2');
  });
});
