/**
 * The glass's cue player: the one way a screen asks for a sound of the glass (engine/ui/glass/cues.ts). `useCue()` returns a function that
 * is the same on every render; each call asks the cue table what the instance's `glassSounds.cues` names for the cue and plays that key with
 * the cue's group, voices, fade and lateness, captioned (the slot's caption) only where the cue is, and says nothing where the instance names
 * no sound. A named key with no slot throws in development, as `useSound` does. `useFill` plays an entrance's fills the same way. `useWarmCues` fetches the sounds the map names for some cues (the fill's included),
 * only while the interface bus is on and each time it turns on. Outside a KayfaProvider every cue is silent and nothing warms.
 *
 * Engine code: it names no card and no instance.
 */
import { useEffect, useRef } from 'react';
import { useKayfaIfAny } from '../context.tsx';
import { useSound, useWarmSoundsWhenInterfaceOn } from '../audio/sound.ts';
import { cuePlay, fillPlay, type CueVariant, type FillCue, type GlassCue } from './cues.ts';
import type { EntranceFill } from './entrance.ts';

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

/**
 * The player of an entrance's fills: a function, the same on every render, that plays one `EntranceFill` (the instance's `fill.<kind>` name at the fill's
 * step, in the fill's voice, at the fill's level, never captioned) and says nothing where the map names no sound for it. A named key with no slot throws in development.
 */
export function useFill(): (fill: EntranceFill) => void {
  const cues = useKayfaIfAny()?.ui.glassSounds?.cues;
  const sound = useSound();
  const latest = useRef({ cues, sound });
  latest.current = { cues, sound };
  const play = useRef((fill: EntranceFill): void => {
    const p = fillPlay(latest.current.cues, fill.kind, fill.step);
    if (!p) return;
    void latest.current.sound.play(p.key, { group: p.group, voices: p.voices, fadeMs: p.fadeMs, lateMs: p.lateMs, gain: fill.level, caption: null });
  });
  return play.current;
}

/** Every key the map names for these cues, variants included (`cue` and `cue:...`), once each. */
const keysFor = (cues: Readonly<Record<string, string>> | undefined, wanted: readonly (GlassCue | FillCue)[]): readonly string[] => {
  if (!cues) return [];
  const out = new Set<string>();
  for (const [name, key] of Object.entries(cues)) {
    if (typeof key === 'string' && key !== '' && wanted.some((c) => name === c || name.startsWith(`${c}:`))) out.add(key);
  }
  return [...out];
};

/**
 * Warms the one sound a cue would play now (`cuePlay`'s key for the cue and its variant), while the interface bus is on and each time it turns on, so
 * the part that will ask for the cue has its file before the press or the arrival that plays it: a first play that waits for its file is later than
 * the cue's bound and is dropped (docs/plans/2026-12-17-cold-cues-design.md). `null`, or a cue the map leaves silent, warms nothing. The key is a
 * lookup in the cue map, not a scan of it, since every glass button calls this; the warm itself runs at mount and when the bus turns on, never per render.
 */
export function useWarmCue(cue: GlassCue | null, variant?: CueVariant): void {
  const cues = useKayfaIfAny()?.ui.glassSounds?.cues;
  const key = cue === null ? null : cuePlay(cues, cue, variant)?.key;
  useWarmSoundsWhenInterfaceOn(key ? [key] : undefined);
}

/* A literal `cues` array argument is safe: the shared hook keys its effect on the joined key string, so `cues` must not be added to a deps list. */
export function useWarmCues(cues: readonly (GlassCue | FillCue)[]): void {
  useWarmSoundsWhenInterfaceOn(keysFor(useKayfaIfAny()?.ui.glassSounds?.cues, cues));
}
