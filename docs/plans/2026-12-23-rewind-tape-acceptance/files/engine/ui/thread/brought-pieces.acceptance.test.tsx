/**
 * Acceptance, Task 1: the engine says which pieces a rewind brought back (docs/plans/2026-12-23-rewind-tape-plan.md). The rewind's own card (`clock`) records
 * what it is given; the other cards are test cards that fold, cover and fill the row.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../data/fake.ts';
import { renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import { ThreadScreen } from './Thread.tsx';

const MINUTE = 60_000;
type Rules = (typeof testInstance.cards)[number];
type CardUi = NonNullable<WorldOptions['cards']>[number];
type EffectProps = ComponentProps<NonNullable<CardUi['Effect']>>;
type CoverProps = ComponentProps<NonNullable<CardUi['Cover']>>;
interface Piece { readonly kind: 'bar' | 'cover' | 'fill' | 'view'; readonly over: HTMLElement; readonly line: HTMLElement | null; readonly shut: boolean }
const broughtOf = (p: EffectProps) => (p as unknown as { readonly brought?: readonly Piece[] }).brought;

const rules = (key: string, name: string, extra: Partial<Rules> = {}): Rules => ({
  key, name, alignment: 'salty', rarity: 'common', reaches: ['post'], playPrice: () => 0,
  validateConfig: (c) => ({ ok: true, value: c ?? {} }), canApply: () => ({ ok: true, value: undefined }), lasts: { unit: 'minute', count: 10 }, ...extra,
});
const KEYS = ['bend', 'shade', 'veil', 'paint', 'wash', 'mask', 'chips', 'clock'];
const instance = {
  ...testInstance,
  cards: [
    rules('bend', 'Bend'), rules('shade', 'Shade'), rules('veil', 'Veil'), rules('paint', 'Paint'), rules('wash', 'Wash'), rules('mask', 'Mask'), rules('chips', 'Chips'),
    rules('clock', 'Clock', { rarity: 'rare', lasts: { unit: 'minute', count: 30 }, rewind: { upTo: 'rare' } }),
  ],
};

/* What the rewind's card was handed at each draw (live, then in a moment), and what every other card was. */
let live: (readonly Piece[] | undefined)[] = [];
let inMoment: (readonly Piece[] | undefined)[] = [];
let others: { card: string; brought: readonly Piece[] | undefined }[] = [];
const Clock = (p: EffectProps) => {
  (p.moment === null ? live : inMoment).push(broughtOf(p));
  return <div data-kb-wrap="clock">{p.children}</div>;
};
const Wrap = (key: string) => function Effect(p: EffectProps) {
  others.push({ card: key, brought: broughtOf(p) });
  return <div data-kb-wrap={key}>{p.children}</div>;
};
const Cover = ({ cover, plays }: CoverProps) => (
  <div data-cover={plays[0]!.card}><button type="button" onClick={cover.open}>open {plays[0]!.card}</button></div>
);
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const ui = (key: string, Effect: CardUi['Effect'], extra: Partial<CardUi> = {}): CardUi => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, Effect, ...extra });
const cards: CardUi[] = [
  ui('bend', Wrap('bend'), { foldsRow: true }), ui('shade', Wrap('shade'), { coversRow: true, Cover }), ui('veil', Wrap('veil'), { coversRow: true, Cover }),
  ui('paint', Wrap('paint'), { fillsRow: true }), ui('wash', Wrap('wash'), { fillsRow: true }), ui('mask', Wrap('mask')), ui('chips', Wrap('chips')), ui('clock', Clock),
];

beforeEach(() => {
  live = []; inMoment = []; others = [];
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

/**
 * Ana's post. The cards in `before` are up for ten minutes each and have worn off by the time Bo rewinds to the second version; those in `after` are
 * played after the rewind. With `rewound` false there is no rewind.
 */
async function world(before: readonly string[], after: readonly string[] = [], { rewound = true } = {}) {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const cy = fake.seed.account('cy');
  const boss = fake.seed.account('boss', { admin: true });
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const { thread, act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.seed.cards(bo, { clock: 3 });
  const wait = (minutes: number) => { fake.clock.advance(minutes * MINUTE); };
  const play = (card: string) => fake.seed.card(boFace, post, card, { message: '', ends: new Date(fake.clock.now() + 10 * MINUTE).toISOString() });
  const edit = async (words: string) => { fake.signInAs(ana); expect((await fake.edit(post, anaFace, words)).ok).toBe(true); return (await fake.history(post)).at(-1)!; };
  wait(1);
  before.forEach(play);
  wait(3);
  const point = await edit('The second words.');
  wait(1);
  await edit('The third words.');
  wait(12);
  let clock = '';
  if (rewound) {
    fake.signInAs(bo);
    const played = await fake.playCard('clock', boFace, post, { to: point.id }, '');
    if (!played.ok) throw new Error(`the rewind was refused: ${played.error}`);
    clock = played.value.id;
  }
  wait(1);
  after.forEach(play);
  return { fake, thread, post, ana, bo, cy, boss, boFace, clock };
}
type World = Awaited<ReturnType<typeof world>>;

type Doc = NonNullable<Awaited<ReturnType<World['fake']['threadPage']>>>;
async function open(w: World, account: string = w.cy, change: (doc: Doc) => Doc = (d) => d) {
  w.fake.signInAs(account);
  const read = w.fake.threadPage.bind(w.fake);
  w.fake.threadPage = async (...asked) => { const page = await read(...asked); return page && change(page); };
  const doc = (await w.fake.threadPage(w.thread, {}, 20, KEYS))!;
  renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards });
  return screen.findByRole('article', { name: /^Post 1 /u });
}

const given = () => live.at(-1);
const kinds = () => (given() ?? []).map((p) => p.kind).sort();
const piece = (kind: Piece['kind']) => (given() ?? []).find((p) => p.kind === kind);
/** Waits for the rewind's card to be handed exactly these kinds of piece. */
const handed = (...expected: Piece['kind'][]) => waitFor(() => {
  expect(given(), 'what the rewind’s card is handed').toBeDefined();
  expect(kinds()).toEqual([...expected].sort());
});
const bare = (el: HTMLElement) => { expect(el.isConnected).toBe(true); expect(el.childNodes).toHaveLength(0); };

describe('the pieces a rewind brought back', () => {
  test('a card that folds gives a bar, with its two empty elements in the fold bar and the line after the number, and shut follows the press', async () => {
    const w = await world(['bend']);
    const post = await open(w);
    await handed('bar');
    const bar = piece('bar')!;
    const foldBar = post.querySelector<HTMLElement>('.kb-fold-bar')!;
    expect(foldBar.contains(bar.over)).toBe(true);
    expect(foldBar.contains(bar.line)).toBe(true);
    expect(foldBar.querySelector('.kb-fold-seq')!.compareDocumentPosition(bar.line!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    bare(bar.over);
    bare(bar.line!);
    expect(bar.shut).toBe(true);
    await userEvent.click(within(post).getByRole('button', { name: /^Show post #/u }));
    await waitFor(() => expect(piece('bar')!.shut).toBe(false));
    await userEvent.click(within(post).getByRole('button', { name: /^Hide post #/u }));
    await waitFor(() => expect(piece('bar')!.shut).toBe(true));
  });

  test('covering cards give one cover, the drawn one’s, then the one under it, and none once all are open, when the fill comes', async () => {
    const w = await world(['shade', 'veil', 'paint']);
    const post = await open(w);
    await handed('cover');
    const coverOf = () => piece('cover')!.over.closest<HTMLElement>('.kb-row-cover')!.querySelector('[data-cover]')!.getAttribute('data-cover');
    const drawn = () => post.querySelector('.kb-row-cover [data-cover]')!.getAttribute('data-cover')!;
    const first = drawn();
    expect(coverOf()).toBe(first);
    expect(piece('cover')!.line).toBeNull();
    expect(piece('cover')!.shut).toBe(true);
    bare(piece('cover')!.over);
    await userEvent.click(within(post).getByRole('button', { name: `open ${first}` }));
    await waitFor(() => expect(drawn()).not.toBe(first));
    await handed('cover');
    expect(coverOf()).toBe(drawn());
    await userEvent.click(within(post).getByRole('button', { name: `open ${drawn()}` }));
    await handed('fill');
  });

  test('a card that fills the row gives a fill with its empty element in the card’s layer, and two such cards give only one', async () => {
    const w = await world(['paint']);
    const post = await open(w);
    await handed('fill');
    const fill = piece('fill')!;
    expect(fill.over.closest('.kb-row-layer')!.querySelector('[data-kb-wrap="paint"]')).not.toBeNull();
    expect(post.contains(fill.over)).toBe(true);
    expect(fill.line).toBeNull();
    expect(fill.shut).toBe(true);
    bare(fill.over);
    cleanup();
    live = [];
    const two = await open(await world(['paint', 'wash']));
    await handed('fill');
    await waitFor(() => expect(two.querySelectorAll('.kb-row-layer')).toHaveLength(2));
    expect(piece('fill')!.over.closest('.kb-row-layer')).not.toBeNull();
  });

  test('fold, cover and fill together give a bar and a cover, never a fill with them, and never a view', async () => {
    const w = await world(['bend', 'shade', 'paint']);
    await open(w);
    await handed('bar', 'cover');
  });

  test('only the rewind’s own card is handed the pieces', async () => {
    const w = await world(['bend', 'mask'], ['chips']);
    await open(w);
    await handed('bar');
    await waitFor(() => expect(new Set(others.map((o) => o.card))).toEqual(new Set(['bend', 'mask', 'chips'])));
    expect(others.filter((o) => o.brought !== undefined)).toEqual([]);
  });

  test('a cover played after the rewind is no piece: the element is in the one under it, and nothing is added to the later cover', async () => {
    const w = await world(['shade'], ['veil']);
    const post = await open(w);
    await handed('cover');
    const under = piece('cover')!.over.closest<HTMLElement>('.kb-row-under')!;
    expect(under).not.toBeNull();
    expect(under.querySelector('[data-cover="shade"]')).not.toBeNull();
    const later = post.querySelector<HTMLElement>('.kb-row-cover')!;
    expect(later.querySelector('[data-cover="veil"]')).not.toBeNull();
    expect(later.childElementCount).toBe(1);
  });

  test('cards that fold, cover and fill the row, played after the rewind, give no piece and have nothing added', async () => {
    /* The fold bar of the same card with no rewind, to count what a bar holds by itself. */
    const plain = await open(await world([], ['bend'], { rewound: false }));
    const barSize = (await waitFor(() => { const bar = plain.querySelector('.kb-fold-bar'); expect(bar).not.toBeNull(); return bar!; })).childElementCount;
    cleanup();

    const w = await world([], ['bend', 'shade', 'paint']);
    const post = await open(w);
    await waitFor(() => expect(post.querySelector('.kb-row-layer [data-kb-wrap="paint"]')).not.toBeNull());
    await handed();
    expect(post.querySelector('.kb-fold-bar')!.childElementCount).toBe(barSize);
    expect(post.querySelector('.kb-row-cover')!.childElementCount).toBe(1);
    expect(post.querySelector('.kb-row-layer')!.childElementCount).toBe(1);
  });

  test('a fill played after the rewind leaves the piece with the fill the rewind brought back', async () => {
    const w = await world(['paint'], ['wash']);
    const post = await open(w);
    await waitFor(() => expect(post.querySelector('.kb-row-layer [data-kb-wrap="wash"]')).not.toBeNull());
    await handed('fill');
    expect(piece('fill')!.over.closest('.kb-row-layer')!.querySelector('[data-kb-wrap="paint"]')).not.toBeNull();
  });

  test('a rewind that brought back no such card, and one with no picture, hand an empty list', async () => {
    await open(await world(['mask']));
    await handed();
    cleanup();
    live = [];
    const old = await world(['bend', 'shade', 'paint']);
    await open(old, old.cy, (doc) => ({ ...doc, rewinds: doc.rewinds.map((r) => ({ ...r, picture: null })) }));
    await handed();
  });

  test('the list is the same array while its pieces are the same, though the post is drawn again', async () => {
    /* A card already over the post since the rewind, so another play of it draws the post again without moving anything in the tree. */
    const w = await world(['bend'], ['chips']);
    await open(w);
    await handed('bar');
    await waitFor(() => expect(others.some((o) => o.card === 'chips')).toBe(true));
    const before = given();
    const drawn = others.length;
    act(() => { w.fake.seed.card(w.boFace, w.post, 'chips', { message: '', live: true }); });
    await waitFor(() => expect(others.length).toBeGreaterThan(drawn));
    expect(given()).toBe(before);
  });

  test('the present takes the elements out of the page', async () => {
    const w = await world(['bend', 'shade']);
    const post = await open(w);
    await handed('bar', 'cover');
    const held = given()!.flatMap((p) => [p.over, ...(p.line ? [p.line] : [])]);
    await userEvent.click(within(post).getByRole('button', { name: /^Clock, /u }));
    await userEvent.click(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByRole('button', { name: 'Return to present' }));
    await waitFor(() => expect(held.filter((el) => el.isConnected)).toEqual([]));
  });

  test('the rewind’s end takes the elements out of the page', async () => {
    const w = await world(['bend', 'paint']);
    await open(w, w.boss);
    await handed('bar', 'fill');
    const held = given()!.flatMap((p) => [p.over, ...(p.line ? [p.line] : [])]);
    await act(async () => { w.fake.signInAs(w.boss); expect((await w.fake.reverseCard(w.clock)).ok).toBe(true); });
    await waitFor(() => expect(held.filter((el) => el.isConnected)).toEqual([]));
  });

  test('the rewind’s card in a moment is handed none, though live it is', async () => {
    const w = await world(['bend']);
    const post = await open(w);
    await handed('bar');
    await userEvent.click(within(post).getByRole('button', { name: /^Show post #/u }));
    await userEvent.click(within(post).getByRole('button', { name: /^Clock, /u }));
    await userEvent.click(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByRole('button', { name: 'As it landed' }));
    await waitFor(() => expect(inMoment.length).toBeGreaterThan(0));
    expect(inMoment.filter((b) => b !== undefined)).toEqual([]);
  });
});
