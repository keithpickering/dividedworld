/**
 * Acceptance: the screens offer only offered kinds, draw a retired kind's chip as plain text, and lay the picker out 4x4
 * (docs/plans/2026-12-15-reaction-grid-plan.md, Task 3). Written from the plan's Spec before the code; laid in unchanged by
 * the build.
 *
 * `I` is the test world's instance with a retired kind added. The row's tally and the reader's own reactions are kept in
 * stores the row reads through a small interface; they are written here as plain objects of that shape, since the stores'
 * own modules are not this task's boundary.
 */
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test } from 'vitest';
import { KIND_COLUMNS, cells } from './Picker.tsx';
import { Reactions } from './Reactions.tsx';
import { ReactionGrid } from '../guide/markers.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';

const I = { ...testInstance, reactions: [...testInstance.reactions, { key: 'old-hat', emoji: '🎩', quadrant: 'boredNegative' as const, retired: true as const }] };

afterEach(() => { localStorage.clear(); });

/** A tally store of the shape the row reads: a post's counts, and a listener woken when they change. */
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

/** The reader's own reactions: none, sent or pending. */
function mineStore() {
  const none = Object.freeze([]);
  return {
    pending: () => none,
    hold: () => false,
    release: () => null,
    get: () => none,
    add: () => false,
    merge: () => false,
    subscribe: () => () => {},
  };
}

/** A post another character wrote, which the signed-in reader can react to. */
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

function show(counts: Record<string, number>) {
  const w = world();
  const tallies = tallyStore();
  const view = renderIn(w.fake, <Reactions act={w.theirs} author={w.spritey} authorName="Spritey" tallies={tallies as never} mine={mineStore() as never} />, { instance: I });
  act(() => { tallies.merge(w.theirs, counts); });
  return { ...w, tallies, view };
}

const startsWith = (prefix: string) => (name: string) => name.startsWith(prefix);

describe('the picker\'s layout', () => {
  test('KIND_COLUMNS is two in the popover and two on the sheet', () => {
    expect(KIND_COLUMNS).toEqual({ popover: 2, sheet: 2 });
  });

  test('cells([4, 4, 4, 4], 2) lays each quadrant as a two-by-two block of the four [holds]', () => {
    expect(cells([4, 4, 4, 4], 2)).toEqual([
      [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 0 }, { row: 1, col: 1 }],
      [{ row: 0, col: 2 }, { row: 0, col: 3 }, { row: 1, col: 2 }, { row: 1, col: 3 }],
      [{ row: 2, col: 0 }, { row: 2, col: 1 }, { row: 3, col: 0 }, { row: 3, col: 1 }],
      [{ row: 2, col: 2 }, { row: 2, col: 3 }, { row: 3, col: 2 }, { row: 3, col: 3 }],
    ]);
  });

  test('cells([5, 4, 4, 4], 2) runs a fifth kind on and starts the lower quadrants below it [holds]', () => {
    const laid = cells([5, 4, 4, 4], 2);
    expect(laid[0]![4]).toEqual({ row: 2, col: 0 });
    expect(laid[2]![0]).toEqual({ row: 3, col: 0 });
  });
});

describe('the row', () => {
  test('a retired kind with a count is plain text, "Old hat, 2, retired", and no button', async () => {
    show({ 'old-hat': 2 });
    expect(await screen.findByText('Old hat, 2, retired')).toBeInTheDocument();
    expect(screen.queryAllByRole('button').filter((b) => startsWith('Old hat')(b.getAttribute('aria-label') ?? b.textContent ?? ''))).toEqual([]);
    expect(screen.queryByRole('button', { name: startsWith('Old hat') })).toBeNull();
  });

  test('an offered kind beside it is still a button, "Fire, 1" [holds]', async () => {
    show({ 'old-hat': 2, fire: 1 });
    expect(await screen.findByRole('button', { name: startsWith('Fire, 1') })).toBeInTheDocument();
  });

  test('the picker opened from the React button has no Old hat and offers the four kinds', async () => {
    show({});
    await userEvent.click(await screen.findByRole('button', { name: 'React' }));
    const picker = within(screen.getByRole('dialog', { name: /^React to / }));
    expect(picker.queryByRole('button', { name: startsWith('Old hat') })).toBeNull();
    for (const name of ['Fire, Hype', 'Tomato, Heat', 'Tea, Calm', 'Zzz, Groan']) expect(picker.getByRole('button', { name })).toBeInTheDocument();
  });
});

describe('the guide\'s reaction grid', () => {
  test('lists the offered kinds and not the retired one', () => {
    const { fake } = world();
    renderIn(fake, <ReactionGrid />, { instance: I });
    expect(screen.queryAllByLabelText('Old hat')).toEqual([]);
    expect(screen.queryByRole('img', { name: 'Old hat' })).toBeNull();
    expect(screen.getByRole('img', { name: 'Fire' })).toBeInTheDocument();
  });
});
