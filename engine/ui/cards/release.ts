/**
 * A reader's release from a play's effect, as a hook: the one place `EffectProps.release` and `CoverProps.release` are made (a takeover under a rewind has its own, `useRewoundRelease`). It asks the server for the release, and on yes
 * puts it in the page's store, so the post draws it at once. A staged page (the front door's sample) releases nothing. Engine code: it names no card and no instance.
 */
import { useCallback } from 'react';
import { useKayfa } from '../context.tsx';
import type { Id } from '../data/api.ts';
import type { Plays } from './plays.ts';
import { useStaged } from '../staged.ts';
import type { EffectProps } from './types.ts';

/** What a staged page's effect is answered with: it saves nothing and releases nothing, without asking anyone (staged.ts). */
export const SAMPLE = 'this is a sample post';

export function useReleaseEffect(plays: Plays): EffectProps['release'] {
  const { api } = useKayfa();
  const staged = useStaged();
  return useCallback<EffectProps['release']>(async (play) => {
    if (staged) return { ok: false, error: SAMPLE };
    const released = await api.releaseEffect(play);
    if (released.ok) plays.setReleased([play]);
    return released;
  }, [api, plays, staged]);
}

/**
 * The release of a takeover drawn from a live rewind's picture (docs/plans/2026-12-23-rewind-tape-plan.md, Task 3). The rewind is a play of its own, so letting go of the rewind is a release of the rewind's play, kept as every release is; no
 * takeover's own play is released, so once the rewind ends the reader is held by the card as if it had never been rewound. Each box checked is kept by the page (`Plays.letGo`) until every takeover of the picture has been let go of, and only then is the
 * server asked, once: a reader who reloads before that starts from the first box. Where it refuses, the answer is the refusal and that takeover is not let go of. A reader who has already let go of the rewind is answered without asking.
 */
export function useRewoundRelease(plays: Plays, post: Id, rewind: Id | undefined, takeovers: readonly Id[]): EffectProps['release'] {
  const { api } = useKayfa();
  const staged = useStaged();
  return useCallback<EffectProps['release']>(async (play) => {
    if (staged || rewind === undefined) return { ok: false, error: SAMPLE };
    const here = plays.get(post);
    const done = here.released.has(rewind);
    if (!done && takeovers.every((id) => id === play || here.letGo.get(rewind)?.has(id))) {
      const released = await api.releaseEffect(rewind);
      if (!released.ok) return released;
      plays.setReleased([rewind]);
      plays.letGo(rewind, play);
      return { ok: true, value: { play, releasedAt: released.value.releasedAt } };
    }
    plays.letGo(rewind, play);
    return { ok: true, value: { play, releasedAt: new Date(api.now()).toISOString() } };
  }, [api, plays, staged, post, rewind, takeovers]);
}
