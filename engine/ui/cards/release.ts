/**
 * A reader's release from a play's effect, as a hook: the one place `EffectProps.release` and `CoverProps.release` are made. It asks the server for the release, and on yes
 * puts it in the page's store, so the post draws it at once. A staged page (the front door's sample) releases nothing. Engine code: it names no card and no instance.
 */
import { useCallback } from 'react';
import { useKayfa } from '../context.tsx';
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
