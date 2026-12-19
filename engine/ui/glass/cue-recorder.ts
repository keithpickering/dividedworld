/**
 * What a glass screen's test needs to hear the cues it plays through the real `useCue` path: a mixer that records every `play`, a cue map
 * in which every cue's key is its own name (so a recorded key says which cue and which variant sounded), and the slots those keys name.
 * A test file mocks the mixer with `wrapMixer` (vi.mock is hoisted, so the call is made inside the factory) and passes `CUE_WORLD` to the world.
 */
import type { SoundSlot } from '../audio/types.ts';
import { FILL_CUES, GLASS_CUES } from './cues.ts';

/** Every play the mixer was asked for, in order. */
export const recorded: { key: string; opts: unknown; at: number }[] = [];
/** Every key the mixer was asked to warm, in order. */
export const warmedKeys: string[] = [];

export function wrapMixer<M extends { createMixer: (deps: never) => { play: (...a: never[]) => unknown } }>(real: M): M {
  return {
    ...real,
    createMixer: (deps: never) => {
      const mixer = real.createMixer(deps) as unknown as { play: (slot: { key: string }, opts: unknown) => unknown; warm: (slots: never) => unknown };
      const play = mixer.play.bind(mixer);
      const warm = mixer.warm.bind(mixer);
      return { ...mixer, warm: (slots: readonly { key: string }[]) => { for (const s of slots) warmedKeys.push(s.key); return warm(slots as never); }, play: (slot: { key: string }, opts: unknown) => { recorded.push({ key: slot.key, opts, at: Date.now() }); return play(slot, opts); } };
    },
  } as unknown as M;
}

const names: string[] = [];
for (const cue of GLASS_CUES) {
  names.push(cue);
  for (let n = 0; n < 16; n++) names.push(`${cue}:${n}`);
  for (const flavor of ['sweet', 'salty', 'pepperoni']) names.push(`${cue}:${flavor}`);
  for (const feel of ['smooth', 'snappy', 'still']) {
    names.push(`${cue}:${feel}`);
    for (const side of ['left', 'right']) names.push(`${cue}:${feel}:${side}`);
  }
}

/* The fills' names too, by step. */
for (const cue of FILL_CUES) { names.push(cue); for (let n = 0; n < 16; n++) names.push(`${cue}:${n}`); }

/** Every cue name, the key it names being itself. */
export const CUE_MAP: Readonly<Record<string, string>> = Object.fromEntries(names.map((n) => [n, n]));
const SLOTS: readonly SoundSlot[] = names.map((key) => ({ key, src: `/${key}.mp3`, bus: 'interface', caption: key, captionKind: 'incidental' }));
/** The world options that give a screen these cues. */
export const CUE_WORLD = { sounds: { slots: SLOTS }, glassSounds: { cues: CUE_MAP } } as const;

/** The keys heard since the last call to `heard`, then forgotten. */
export function heard(): string[] {
  return recorded.splice(0).map((p) => p.key);
}

/** The keys the mixer was asked to warm since the last call, once each, then forgotten. */
export function warmed(): string[] {
  return [...new Set(warmedKeys.splice(0))];
}

/** Like `heard`, but each key comes with `Date.now()` as the play was asked for (the fake clock's, under fake timers), not as a test got round to collecting it. */
export function heardAt(): { key: string; at: number }[] {
  return recorded.splice(0).map((p) => ({ key: p.key, at: p.at }));
}
