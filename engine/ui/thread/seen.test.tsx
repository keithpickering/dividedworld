/**
 * Whether one post draws its eye (thread/seen.tsx), held to each thing that takes it away by itself: the stand-in it is signed by, a veil in force, a persona or an author not yet read. The page around it
 * is seen-live.test.tsx's.
 */
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ok, type CardRules } from '../../rules/cards.ts';
import { createPlays } from '../cards/plays.ts';
import type { Act, Seen } from '../data/api.ts';
import { createFake } from '../data/fake.ts';
import type { PostbitPerson } from '../postbit/Postbit.tsx';
import { renderIn, testInstance } from '../test-world.tsx';
import { SeenEye, mergeSeen, seenOf } from './seen.tsx';

const T0 = Date.UTC(2026, 9, 30, 10);
const mask = { key: 'mask', name: 'Mask', playPrice: () => 0, validateConfig: (c: unknown) => ok(c ?? {}), alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], veil: 'author', canApply: () => ({ ok: true }) } as unknown as CardRules;
const instance = { ...testInstance, cards: [mask] };
const row = (id: string, by: string, at = T0): Seen => ({ act: id, post: 'p', by, at: new Date(at).toISOString() });
const author = { office: undefined } as unknown as PostbitPerson['character'];
const standIn = { office: 'anonymous' } as unknown as PostbitPerson['character'];
const names: Readonly<Record<string, string>> = { m1: 'Mod One', m2: 'Mod Two' };

beforeEach(() => vi.useFakeTimers({ now: T0 }));
afterEach(() => { cleanup(); vi.useRealTimers(); });

const eye = () => screen.queryByRole('button')?.getAttribute('aria-label') ?? null;
function draw({ person = author, rows = [row('s1', 'm1')], veil }: { person?: PostbitPerson['character'] | undefined | null; rows?: readonly Seen[]; veil?: number }) {
  const plays = createPlays();
  if (veil !== undefined) plays.add([{ id: 'v', kind: 'card', character: 'c', thread: 't', targetActId: 'p', seq: null, createdAt: new Date(T0 - 1000).toISOString(), payload: { card: 'mask', layer: 1, message: '', config: {}, ends: new Date(veil).toISOString() }, currentPayload: {}, editedAt: null, shownEditedAt: null } as Act]);
  renderIn(createFake({ instance, now: () => Date.now() }), <SeenEye plays={plays} post="p" rows={rows} person={person ?? undefined} nameOf={(by) => names[by]} />, { path: '/', instance });
}

test('draws the personas in the order they passed, less one not read yet', () => {
  draw({ rows: [row('s1', 'm2'), row('s2', 'nobody-read'), row('s3', 'm1')] });
  expect(eye()).toBe('Seen by Mod Two and Mod One');
});
test('draws none where only unread personas passed, or the author is not read', () => {
  draw({ rows: [row('s1', 'nobody-read')] });
  expect(eye()).toBeNull();
  cleanup();
  draw({ person: null });
  expect(eye()).toBeNull();
});
test('draws none on a post signed by the stand-in, though no veil stands on it now (a rewind to when one did)', () => {
  draw({ person: standIn });
  expect(eye()).toBeNull();
});
test('is back the moment the veil\'s own time passes, with nothing else drawing the post again', () => {
  draw({ veil: T0 + 60_000 });
  expect(eye()).toBeNull();
  act(() => { vi.advanceTimersByTime(60_100); });
  expect(eye()).toBe('Seen by Mod One');
});

test('rows are merged oldest first, a tie by the Act\'s id, one for each Act; nothing new gives the held list itself', () => {
  const held = [row('b', 'm1', T0 + 5)];
  expect(mergeSeen(held, [row('c', 'm2', T0 + 5), row('a', 'm2', T0 + 5), row('d', 'm1', T0)]).map((r) => r.act)).toEqual(['d', 'a', 'b', 'c']);
  expect(mergeSeen(held, [row('b', 'm1', T0 + 5)])).toBe(held);
});
test('a live Act with no post or no persona is no row', () => {
  const a = { id: 's', kind: 'seen', character: 'm1', targetActId: 'p', createdAt: 'then' } as Act;
  expect(seenOf(a)).toEqual({ act: 's', post: 'p', by: 'm1', at: 'then' });
  expect(seenOf({ ...a, targetActId: null })).toBeNull();
  expect(seenOf({ ...a, character: null })).toBeNull();
});
