/**
 * The release of a takeover under a rewind (release.ts `useRewoundRelease`), as the hook is drawn again: a post's rewind is read after the post is, another rewind may take its place, and a picture's takeovers may change, so
 * what is asked for is always the release of the rewind drawn now. What the page then shows is `engine/ui/thread/rewound-takeover.test.tsx`'s.
 */
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import type { Id } from '../data/api.ts';
import { buildWorld, testInstance } from '../test-world.tsx';
import type { Plays } from './plays.ts';
import { useRewoundRelease } from './release.ts';

test('the release is of the rewind and the takeovers drawn now, not of those it was first drawn with', async () => {
  const api = buildWorld({}, testInstance);
  const asked = vi.spyOn(api, 'releaseEffect').mockImplementation(async (play) => ({ ok: true, value: { play, releasedAt: '2026-12-24T00:00:00.000Z' } }));
  const kayfa = { api, instance: testInstance, ui: { cards: [], glass: {} }, settings: {} } as unknown as Kayfa;
  const plays = { get: () => ({ released: new Set<Id>(), letGo: new Map<Id, ReadonlySet<Id>>() }), letGo: vi.fn(), setReleased: vi.fn() };
  const store = plays as unknown as Plays;
  const wrapper = ({ children }: { readonly children: ReactNode }) => <KayfaProvider value={kayfa}>{children}</KayfaProvider>;
  const { result, rerender } = renderHook(({ rewind, takeovers }: { readonly rewind: Id | undefined; readonly takeovers: readonly Id[] }) => useRewoundRelease(store, 'post', rewind, takeovers), { wrapper, initialProps: { rewind: undefined as Id | undefined, takeovers: ['hold'] as readonly Id[] } });

  /* No rewind is drawn: there is nothing to let go of. */
  expect((await result.current('hold')).ok).toBe(false);
  expect(asked).not.toHaveBeenCalled();

  rerender({ rewind: 'first', takeovers: ['hold'] });
  expect(await result.current('hold')).toMatchObject({ ok: true, value: { play: 'hold' } });
  expect(asked.mock.calls.map(([play]) => play)).toEqual(['first']);
  expect(plays.setReleased).toHaveBeenLastCalledWith(['first']);

  /* A second takeover in the picture is still to be let go of, so the page keeps the first and asks no one. */
  rerender({ rewind: 'second', takeovers: ['hold', 'other'] });
  expect((await result.current('hold')).ok).toBe(true);
  expect(plays.letGo).toHaveBeenCalledWith('second', 'hold');
  expect(asked).toHaveBeenCalledTimes(1);
});
