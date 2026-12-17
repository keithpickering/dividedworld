/**
 * Acceptance: the picker draws the layout and moves by it (docs/plans/2026-12-16-picker-stretch-plan.md, Task 2). Written from
 * the plan's Spec before the code; laid in unchanged by the build.
 *
 * In jsdom's default window the picker opens as the popover and nothing is measured, so every quadrant's width is 222.
 * `I` is the test world's instance with four kinds in each quadrant and a card that adds a reaction. The row's tally and the
 * reader's own reactions are kept in stores the row reads through a small interface, and the post's plays in one of the same
 * kind: they are written here as plain objects of that shape, since the stores' own modules are not this task's boundary.
 */
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { Reactions, useReactionRow } from './Reactions.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';

const ok = <T,>(value: T) => ({ ok: true as const, value });
const KINDS = {
  excitedNegative: ['tomato', 'rage', 'boo', 'rant'],
  excitedPositive: ['fire', 'cheer', 'wow', 'party'],
  boredNegative: ['zzz', 'yawn', 'sigh', 'meh'],
  calmPositive: ['tea', 'sleep', 'zen', 'chill'],
} as const;
const reactions = (Object.entries(KINDS) as [keyof typeof KINDS, readonly string[]][]).flatMap(([quadrant, keys]) => keys.map((key) => ({ key, emoji: key.slice(0, 1).toUpperCase(), quadrant })));
const I = {
  ...testInstance,
  reactions,
  cards: [
    ...testInstance.cards,
    { key: 'overreaction', name: 'Overreaction', alignment: 'pepperoni' as const, rarity: 'common' as const, stack: 3, reaction: true as const, playPrice: () => 0, validateConfig: (c: unknown) => ok(c ?? {}), canApply: () => ok(undefined), reaches: ['post' as const] },
  ],
} as typeof testInstance;

const LABELS = { excitedNegative: 'Heat', excitedPositive: 'Hype', boredNegative: 'Groan', calmPositive: 'Calm' } as const;
const EMOJI = ['\u{1F480}', '\u{1F389}', '\u{1F921}', '\u{1F47B}', '\u{1F438}', '\u{1F984}', '\u{1F32E}'];

afterEach(() => { localStorage.clear(); });

function tallyStore() {
  const counts = new Map<string, Record<string, number>>();
  const listeners = new Map<string, Set<() => void>>();
  const none = Object.freeze({});
  return {
    get: (id: string) => counts.get(id) ?? none,
    listening: () => listeners.size,
    merge(id: string, tally: Record<string, number>) {
      counts.set(id, { ...(counts.get(id) ?? {}), ...tally });
      for (const l of [...(listeners.get(id) ?? [])]) l();
      return true;
    },
    subscribe(id: string, l: () => void) {
      const set = listeners.get(id) ?? new Set<() => void>();
      listeners.set(id, set.add(l));
      return () => { set.delete(l); };
    },
  };
}

function mineStore() {
  const none = Object.freeze([]);
  return { pending: () => none, hold: () => false, release: () => null, get: () => none, add: () => false, merge: () => false, subscribe: () => () => {} };
}

/** A play of the reaction card on a post that adds `emoji` to `quadrant`; `ended` is one an admin ended. */
const playOf = (post: string, n: number, emoji: string, quadrant: string, ended = false) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, card: 'overreaction', layer: 1, caster: null, message: '', config: { emoji, quadrant },
  playedAt: '2026-10-29T12:00:00Z', post, ...(ended ? { reversed: true } : {}),
});

/** A plays store of the shape the row reads: the post's plays, and nothing else on it. */
function playsOf(post: string, plays: readonly object[]) {
  const here = { plays, billed: [], states: {}, released: new Set<string>(), read: 0, faces: {}, surfaces: {}, counts: new Map(), rewinds: [] };
  return { get: (id: string) => (id === post ? here : { ...here, plays: [] }), subscribe: () => () => {}, view: () => null };
}

function world() {
  const fake = buildWorld(undefined, I);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { act: theirs } = fake.seed.thread('general', spritey, 'A thread', 'their post');
  fake.signInAs(me);
  return { fake, theirs, spritey, pipe };
}

/** The post's row, with the card plays given (`[emoji, quadrant, ended?]`), and the picker opened from its React button. */
async function opened(cards: readonly (readonly [string, string, boolean?])[] = []) {
  const w = world();
  const tallies = tallyStore();
  const plays = playsOf(w.theirs, cards.map(([e, q, ended], i) => playOf(w.theirs, i + 1, e, q, ended === true)));
  renderIn(w.fake, <Reactions act={w.theirs} author={w.spritey} authorName="Spritey" tallies={tallies as never} mine={mineStore() as never} plays={plays as never} />, { instance: I });
  act(() => { tallies.merge(w.theirs, {}); });
  await userEvent.click(await screen.findByRole('button', { name: 'React' }));
  return screen.getByRole('dialog', { name: /^React to / });
}

/** Opens the picker with `onlyNew`, as a card that draws the reactions does, on a post that holds `held` kinds. */
async function openedNew(held: Record<string, number>) {
  const w = world();
  const tallies = tallyStore();
  const mine = mineStore();
  const Opener = () => {
    const row = useReactionRow({ act: w.theirs, author: w.spritey, tallies: tallies as never, mine: mine as never });
    const ref = useRef<HTMLButtonElement>(null);
    return <><button ref={ref} type="button" onClick={() => row.picker.open(ref, true)}>Open new</button>{row.picker.node}</>;
  };
  renderIn(w.fake, <Opener />, { instance: I });
  act(() => { tallies.merge(w.theirs, held); });
  await userEvent.click(await screen.findByRole('button', { name: 'Open new' }));
  return screen.getByRole('dialog', { name: /^React to / });
}

const group = (dialog: HTMLElement, q: keyof typeof LABELS) => within(dialog).getByRole('group', { name: LABELS[q] });
const names = (el: HTMLElement) => within(el).queryAllByRole('button').map((b) => b.getAttribute('aria-label'));
const nameOf = (q: keyof typeof LABELS, i: number) => `${KINDS[q][i]!.replace(/^./, (c) => c.toUpperCase())}, ${LABELS[q]}`;

describe('a post with no card kinds', () => {
  test('four groups, each laid as columns', async () => {
    const dialog = await opened();
    for (const q of Object.keys(LABELS) as (keyof typeof LABELS)[]) expect(group(dialog, q)).toHaveAttribute('data-kb-layout', 'columns');
  });

  test('each group holds its four buttons in the instance\'s order, named for the kind and the quadrant [holds]', async () => {
    const dialog = await opened();
    for (const q of Object.keys(LABELS) as (keyof typeof LABELS)[]) expect(names(group(dialog, q))).toEqual([0, 1, 2, 3].map((i) => nameOf(q, i)));
  });

  test('no button carries data-kb-card', async () => {
    const dialog = await opened();
    expect(dialog.querySelectorAll('button[data-kb-card]')).toHaveLength(0);
    // The attribute is how a card kind is told apart, so the picker must have drawn the layout for this to mean anything.
    expect(group(dialog, 'excitedPositive')).toHaveAttribute('data-kb-layout');
  });
});

describe('a post with card kinds', () => {
  test('one live card kind in a quadrant: columns, five buttons, the card kind last and marked, the instance\'s four not', async () => {
    const dialog = await opened([[EMOJI[0]!, 'excitedPositive']]);
    const hype = group(dialog, 'excitedPositive');
    expect(hype).toHaveAttribute('data-kb-layout', 'columns');
    const buttons = within(hype).getAllByRole('button');
    expect(buttons).toHaveLength(5);
    expect(buttons.map((b) => b.hasAttribute('data-kb-card'))).toEqual([false, false, false, false, true]);
    expect(names(hype).slice(0, 4)).toEqual([0, 1, 2, 3].map((i) => nameOf('excitedPositive', i)));
    for (const q of ['excitedNegative', 'boredNegative', 'calmPositive'] as const) expect(group(dialog, q)).toHaveAttribute('data-kb-layout', 'columns');
  });

  test('five live card kinds in one quadrant: that group is rows', async () => {
    const dialog = await opened(EMOJI.slice(0, 5).map((e) => [e, 'excitedPositive'] as const));
    const hype = group(dialog, 'excitedPositive');
    expect(hype).toHaveAttribute('data-kb-layout', 'rows');
    expect(within(hype).getAllByRole('button')).toHaveLength(9);
    expect(group(dialog, 'excitedNegative')).toHaveAttribute('data-kb-layout', 'columns');
  });

  test('a card kind whose play an admin ended is not a button [holds]', async () => {
    const dialog = await opened([[EMOJI[0]!, 'excitedPositive'], [EMOJI[1]!, 'excitedPositive', true]]);
    const hype = group(dialog, 'excitedPositive');
    expect(within(hype).getAllByRole('button')).toHaveLength(5);
    expect(within(hype).queryByRole('button', { name: new RegExp(EMOJI[1]!, 'u') })).toBeNull();
  });
});

describe('the keys', () => {
  test('on a post with no card kinds they move as the sixteen tiles lie [holds]', async () => {
    const dialog = await opened();
    const at = (q: keyof typeof LABELS, i: number) => within(dialog).getByRole('button', { name: nameOf(q, i) });
    const focused = () => document.activeElement;
    const press = async (from: HTMLElement, key: string) => { act(() => from.focus()); await userEvent.keyboard(`{${key}}`); return focused(); };
    expect(await press(at('excitedNegative', 1), 'ArrowRight')).toBe(at('excitedPositive', 0));
    expect(await press(at('excitedNegative', 3), 'ArrowDown')).toBe(at('boredNegative', 1));
    expect(await press(at('excitedNegative', 0), 'ArrowLeft')).toBe(at('excitedNegative', 0));
    expect(await press(at('excitedNegative', 0), 'ArrowUp')).toBe(at('excitedNegative', 0));
    expect(await press(at('boredNegative', 2), 'ArrowUp')).toBe(at('boredNegative', 0));
    expect(await press(at('calmPositive', 0), 'ArrowLeft')).toBe(at('boredNegative', 1));
  });

  test('with one card kind in the top-right quadrant: Right from Heat\'s second kind reaches the card kind, Right again Hype\'s first, and Down from the card kind Calm\'s first', async () => {
    const dialog = await opened([[EMOJI[0]!, 'excitedPositive']]);
    const hype = group(dialog, 'excitedPositive');
    const card = hype.querySelector<HTMLElement>('button[data-kb-card]')!;
    expect(card).not.toBeNull();
    act(() => within(dialog).getByRole('button', { name: nameOf('excitedNegative', 1) }).focus());
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(card);
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: nameOf('excitedPositive', 0) }));
    act(() => card.focus());
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: nameOf('calmPositive', 0) }));
  });
});

describe('opened for only the kinds not yet on the post', () => {
  test('a post that holds three of a quadrant\'s four kinds: that group holds one button, the others are unchanged', async () => {
    const dialog = await openedNew({ fire: 1, cheer: 1, wow: 1 });
    const hype = group(dialog, 'excitedPositive');
    expect(names(hype)).toEqual([nameOf('excitedPositive', 3)]);
    expect(hype).toHaveAttribute('data-kb-layout', 'columns');
    for (const q of ['excitedNegative', 'boredNegative', 'calmPositive'] as const) {
      expect(names(group(dialog, q))).toEqual([0, 1, 2, 3].map((i) => nameOf(q, i)));
      expect(group(dialog, q)).toHaveAttribute('data-kb-layout', 'columns');
    }
  });

  test('a post that holds all four of a quadrant\'s kinds: that group holds no button and still shows its label', async () => {
    const dialog = await openedNew({ fire: 1, cheer: 1, wow: 1, party: 1 });
    const hype = group(dialog, 'excitedPositive');
    expect(within(hype).queryAllByRole('button')).toHaveLength(0);
    expect(hype).toHaveTextContent('Hype');
    expect(hype).toHaveAttribute('data-kb-layout', 'columns');
    expect(names(group(dialog, 'excitedNegative'))).toHaveLength(4);
  });
});
