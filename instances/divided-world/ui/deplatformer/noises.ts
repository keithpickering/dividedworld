/**
 * What a Deplatformer climb sounds like (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): each thing that happens, as the
 * noises to play for it. The scene plays nothing itself; whoever listens does. Pure: no three.js, no DOM, chance passed in.
 * The rates and gains are the bench's, as a factor of the slot's own level.
 */
import type { RunEvent } from './run.ts';

/** The names of Task 6's slots without their `deplatformer.`, and the game's three own (`hit`, `clang`, `peel`: `slotOf` has which). */
export type Noise = 'jump' | 'land' | 'step' | 'fall' | 'flop' | 'slip' | 'hose' | 'get' | 'send' | 'away' | 'bell' | 'chair' | 'squash' | 'shove' | 'star' | 'rise' | 'gears' | 'tune' | 'fanfare' | 'hit' | 'clang' | 'peel';

/** One noise, said once. `rate` is the playback rate and `gain` is 0 to 1 of the slot's own. */
export interface Heard { readonly noise: Noise; readonly rate: number; readonly gain: number }

/** The three noises the game already has, and the sound slot of each. */
const OWN: Partial<Record<Noise, string>> = { hit: 'steel-chair.hit', clang: 'steel-chair.settle-1', peel: 'autocorrect.peel' };
export const slotOf = (noise: Noise): string => OWN[noise] ?? `deplatformer.${noise}`;

/** A run event, or one of the two things the tower does that is not one: a body going far down, and a block about to turn. */
export type Happening = RunEvent | { readonly is: 'falling' } | { readonly is: 'warns' };

export interface Context {
  readonly chance: () => number;
  /** How many reactions the climber holds, the one just taken included. */
  readonly held: number;
  /** Whether an ad was heard sliding a moment ago, so a long push is not a noise a step. */
  readonly rubbing: boolean;
}

/** A jump is a little higher in pitch for each of a run of three. */
const JUMPS = { double: 1.14, triple: 1.32, flip: 1.24, kick: 1.18 } as const;
/** A fall this far is heard as it lands. */
const HEARD = 0.5;

export function noisesOf(event: Happening, c: Context): readonly Heard[] {
  const one = (noise: Noise, rate = 1, gain = 1): Heard => ({ noise, rate, gain: Math.min(1, Math.max(0, gain)) });
  /** The same noise, never quite the same twice. */
  const vary = (noise: Noise, gain = 1, spread = 0.08): Heard => one(noise, 1 + (c.chance() - 0.5) * 2 * spread, gain * (0.85 + c.chance() * 0.3));
  switch (event.is) {
    case 'jump': {
      const out = [one('jump', event.how === 'jump' ? 0.97 + c.chance() * 0.06 : JUMPS[event.how])];
      if (event.how === 'triple' || event.how === 'flip') out.push(vary('away', 0.3));
      if (event.how === 'kick') out.push(one('land', 1.3, 0.7));
      return out;
    }
    case 'skid': return [one('shove', 1.5, 0.7)];
    case 'slip': return [vary('slip')];
    case 'step': return [vary('step', 1, 0.14)];
    case 'warns': return [one('step', 0.6, 2)];
    case 'falling': return [one('fall')];
    case 'land': return event.fell > HEARD ? [vary('land', Math.min(1.2, 0.5 + event.fell * 0.2))] : [];
    case 'fall': return [vary('flop')];
    case 'take': return [one('get', 1 + c.held * 0.06)];
    case 'loose': return [vary('away')];
    case 'back': return [];
    case 'shove': return c.rubbing ? [] : [vary('shove')];
    case 'off': return [vary('away')];
    case 'shut': return [vary('squash')];
    case 'called': return [one('bell')];
    case 'thrown': return [vary('chair')];
    case 'clang': return [one('clang', 1, 0.45)];
    case 'hit': return [one('hit', 1, 0.8)];
    case 'peel': return [one('peel', 1, 0.6)];
    case 'star': return [one('star')];
  }
}
