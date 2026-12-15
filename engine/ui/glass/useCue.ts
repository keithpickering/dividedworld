/**
 * The glass's cue player: the one way a screen asks for a sound of the glass (engine/ui/glass/cues.ts). `useCue()` returns a function that
 * is the same on every render; each call asks the cue table what the instance's `glassSounds.cues` names for the cue and plays that key with
 * the cue's group, voices, fade and lateness, captioned (the slot's caption) only where the cue is, and says nothing where the instance names
 * no sound. A named key with no slot throws in development, as `useSound` does. `useWarmCues` fetches the sounds the map names for some cues,
 * only while the interface bus is on and each time it turns on. Outside a KayfaProvider every cue is silent and nothing warms.
 *
 * Engine code: it names no card and no instance.
 */
import { useEffect, useRef } from 'react';
import { useKayfaIfAny } from '../context.tsx';
import { useSound, useWarmSoundsWhenInterfaceOn } from '../audio/sound.ts';
import { cuePlay, type CueVariant, type GlassCue } from './cues.ts';

export function useCue(): (cue: GlassCue, variant?: CueVariant) => void {
  /* Outside a KayfaProvider there is no cue map, and every cue is silent. */
  const cues = useKayfaIfAny()?.ui.glassSounds?.cues;
  const sound = useSound();
  /* The latest of both, read at the call, so the function the screens hold never changes. */
  const latest = useRef({ cues, sound });
  latest.current = { cues, sound };
  const play = useRef((cue: GlassCue, variant?: CueVariant): void => {
    const p = cuePlay(latest.current.cues, cue, variant);
    if (!p) return;
    void latest.current.sound.play(p.key, {
      group: p.group, voices: p.voices, fadeMs: p.fadeMs, lateMs: p.lateMs,
      ...(p.captioned ? {} : { caption: null }),
    });
  });
  return play.current;
}

/** Every key the map names for these cues, variants included (`cue` and `cue:...`), once each. */
const keysFor = (cues: Readonly<Record<string, string>> | undefined, wanted: readonly GlassCue[]): readonly string[] => {
  if (!cues) return [];
  const out = new Set<string>();
  for (const [name, key] of Object.entries(cues)) {
    if (typeof key === 'string' && key !== '' && wanted.some((c) => name === c || name.startsWith(`${c}:`))) out.add(key);
  }
  return [...out];
};

/* A literal `cues` array argument is safe: the shared hook keys its effect on the joined key string, so `cues` must not be added to a deps list. */
export function useWarmCues(cues: readonly GlassCue[]): void {
  useWarmSoundsWhenInterfaceOn(keysFor(useKayfaIfAny()?.ui.glassSounds?.cues, cues));
}
