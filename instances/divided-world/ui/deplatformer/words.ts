/**
 * Deplatformer's climb in words (docs/plans/2027-01-01-deplatformer-plan.md, Task 2): the same tower, one press to a beat.
 * Pure: no DOM, clock or Math.random.
 *
 * Nothing waits on how fast anyone presses. What it asks is what the 3D asks: see where the next platform is, judge where it
 * will be when you come down, and pick the jump for that. Every reader is told the same, so lengths are taken as tower.ts takes them.
 */
import { chance, COLUMN, pose, toEnd, type Kind, type Platform, type Tower } from './tower.ts';

export const BEAT = 0.91;   // seconds of the tower's time to a press
export const AIR = 0.5;     // and to a jump
export const HOP = { off: 3, up: 2 }, LEAP = { off: 6, up: 3 };
export interface Gap { readonly off: number; readonly up: number }
/** A reaction as it is told: its key, and the words it is called by. */
export interface Named { readonly kind: string; readonly name: string }
/** What is on a platform now. `landing` is goop where a jump comes down, `any` goop anywhere on it. `tape` is what a strip of tape on it says, not yet peeled. */
export interface Here { readonly said: string; readonly item: (Named & { readonly near: boolean }) | null; readonly ad: string | null; readonly wet: { readonly landing: boolean; readonly any: boolean }; readonly tape: string | null }
/** The world it is climbed in, which whoever draws it keeps. `can` is whether a kind can be taken; `held` what has been taken and not yet sent, the latest last. */
export interface Around {
  at(platform: number): Here;
  can(kind: string): boolean;
  held(): readonly Named[];
  take(kind: string): void;
  letGo(kind: string): void;
  wash(platform: number): void;
  shut(platform: number): void;
  peel(platform: number): void;
  readonly chairs: 0 | 1 | 2 | 3;
}
export type Key = 'hop' | 'leap' | 'wait' | 'duck' | 'use' | 'letgo' | 'again';
/** `on`: the platform stood on, -1 for the ground. `chair`: the beats until one comes, 0 when it is coming now, and `Infinity` with no chairs. */
export interface State { readonly on: number; readonly slide: boolean; readonly chair: number; readonly falls: number; readonly hits: number; readonly beats: number; readonly won: boolean }
export interface Use { readonly does: 'wash' | 'shove' | 'take'; readonly label: string }
export interface Climb { state(): State; start(): string; press(key: Key): string; use(): Use | null; /** Where the next platform is now. */ gap(): Gap; /** Where it will be when a jump made now comes down. */ comes(): Gap }

const NAMES: Record<Kind | 'top', string> = {
  slab: 'a still one', belt: 'a conveyor belt', lift: 'a lift', slide: 'a slider', sink: 'one that sinks', spin: 'one that turns',
  bridge: 'a bridge of falling blocks', roll: 'a roller with pegs', tick: 'a block that turns over', top: 'the top',
};

/** A platform that drops whoever stays: how many presses there leave them on it, what is said with so many of those to go, and what is said as it drops them. */
interface Drops { readonly stays: number; readonly warns: (left: number) => string; readonly drops: string }
const counts = (does: string) => (left: number) => `${does} ${left > 0 ? `in ${left + 1} beats` : 'next beat'}.`;
const until = (going: string, last: string) => (left: number) => (left > 0 ? going : last);
const DROPS: Record<Kind, Drops | null> = {
  slab: null, lift: null, slide: null, spin: null,
  belt: { stays: 2, warns: counts('The belt drops you'), drops: 'The belt carries you off the end.' },
  sink: { stays: 3, warns: until('You’re sinking.', 'It goes under next beat.'), drops: 'It sinks out from under you.' },
  bridge: { stays: 2, warns: until('The blocks are falling.', 'The last block goes next beat.'), drops: 'The bridge falls out from under you.' },
  roll: { stays: 3, warns: counts('It rolls you off'), drops: 'It rolls you off.' },
  tick: { stays: 3, warns: counts('It turns over'), drops: 'It turns over and tips you off.' },
};

/** A gap is told in these: so far across to one `off`, and so far up to one `up`. */
const STEP_OFF = 0.4, STEP_UP = 0.55;
/** From the ground the next is always this. */
const FROM_GROUND: Gap = { off: 2, up: 2 };
/** With the top reached there is nothing next. */
const NOWHERE: Gap = { off: 0, up: 0 };
/** How far a sinking platform has gone down for each press spent on it. */
const SUNK = 0.5;
const CHAIR_HITS = 'The chair hits you.';
/** Beats to the first chair, and to the first after a fall. */
const FIRST_CHAIR = 6;
/** With so many chairs, the beats to the next: at least `least`, and fewer than `spread` more. */
const NEXT_CHAIR = { 1: { least: 5, spread: 5 }, 2: { least: 4, spread: 4 }, 3: { least: 3, spread: 3 } } as const;
/** Sets the chairs' run of chance apart from the others a tower's seed makes. */
const CHAIR_SALT = 31;

const makes = (jump: Gap, gap: Gap): boolean => gap.off <= jump.off && gap.up <= jump.up;
const flat = (x: number, z: number): number => Math.sqrt(x * x + z * z);

/** Half of how wide a platform is along the way round, at a time. */
function half(p: Platform, t: number): number {
  if (p.kind !== 'spin') return p.w / 2;
  /* How far it has turned from square to the column. */
  const turned = pose(p, t).yaw - (Math.PI / 2 - p.a);
  return (Math.abs(Math.cos(turned)) * p.w + Math.abs(Math.sin(turned)) * p.d) / 2;
}

export function climbInWords(w: Tower, around: Around): Climb {
  const count = w.platforms.length;
  const next = chance(w.seed + CHAIR_SALT);
  const fresh = around.chairs ? FIRST_CHAIR : Infinity;
  /* `time` is the tower's, and `stay` the presses spent on this platform since landing. `on` is `count` at the top. */
  let time = 0, on = -1, stay = 0, slide = false, chair = fresh, falls = 0, hits = 0, beats = 0, won = false;

  /** The next platform at `then`, from where the reader's own stands at the present time. */
  function gapAt(then: number): Gap {
    if (won) return NOWHERE;
    if (on < 0) return FROM_GROUND;
    const p = w.platforms[on]!;
    const here = pose(p, time);
    const height = here.y - (p.kind === 'sink' ? stay * SUNK : 0);
    const q = w.platforms[on + 1];
    let across: number, rise: number;
    if (q) {
      const to = pose(q, then);
      across = flat(here.x - to.x, here.z - to.z) - half(p, time) - half(q, then);
      rise = to.y - height;
    } else {
      across = flat(here.x, here.z) - COLUMN - p.d / 2;
      rise = w.top - height;
    }
    return { off: Math.max(1, Math.round(across / STEP_OFF)), up: Math.max(0, Math.round(rise / STEP_UP)) };
  }
  const gap = () => gapAt(time);
  const comes = () => gapAt(time + AIR);

  function nextPlatform(): string {
    const now = gap(), then = comes();
    const way = [
      then.off < now.off ? 'coming closer' : then.off > now.off ? 'moving away' : '',
      then.up > now.up ? 'rising' : then.up < now.up ? 'dropping' : '',
    ].filter(Boolean).join(' and ');
    const name = NAMES[w.platforms[on + 1]?.kind ?? 'top'];
    return `Next, ${name}: ${now.off} off, ${now.up} up${way && `, ${way}`}.`;
  }

  /** How the platform stood on drops whoever stays, if it does. */
  const drops = () => (on < 0 ? null : DROPS[w.platforms[on]!.kind]);

  /** A reaction on this platform that could be taken now. */
  function there(): Here['item'] {
    const { item } = around.at(on);
    return item && around.can(item.kind) && !around.held().some((h) => h.kind === item.kind) ? item : null;
  }

  const reads = (): string[] => {
    const { said } = around.at(on);
    return said ? [`It reads: “${said}”`] : [];
  };

  /** What is about to happen, then the next platform, then with `all` what is on this one. */
  function look(all: boolean): string[] {
    const out: string[] = [];
    if (chair === 0) out.push('A chair is coming at you!');
    if (slide) out.push('You’re sliding!');
    const d = drops();
    if (d) out.push(d.warns(d.stays - stay));
    out.push(nextPlatform());
    if (!all || on < 0) return out;
    const { ad } = around.at(on);
    if (ad !== null) out.push(`An ad is in your way: “${ad}”`);
    const item = there();
    if (item) out.push(`${item.name} is on the other side.`);
    return [...out, ...reads()];
  }

  /** The one thing that can be done where the reader stands, what would stop or drop them first. */
  function use(): Use | null {
    if (on < 0 || won) return null;
    const wash: Use = { does: 'wash', label: 'Wash the goop' };
    if (slide) return wash;
    const here = around.at(on);
    if (here.ad !== null) return { does: 'shove', label: 'Shove the ad' };
    if (here.wet.any) return wash;
    const item = there();
    return item ? { does: 'take', label: `Take ${item.name}` } : null;
  }

  function take(item: Named): string {
    around.take(item.kind);
    return `${item.name} is circling you. It sends in 5 seconds.`;
  }

  function act(does: Use['does']): string {
    if (does === 'wash') {
      around.wash(on);
      slide = false;
      return 'You wash the goop away.';
    }
    if (does === 'shove') {
      around.shut(on);
      return 'You shove the ad over the edge.';
    }
    return take(there()!);
  }

  function fall(why: string): string[] {
    falls++;
    on = -1;
    slide = false;
    chair = fresh;
    /* A copy, since letting go takes from what is held. */
    const lost = [...around.held()];
    for (const item of lost) around.letGo(item.kind);
    return [why, 'You fall to the ground.', ...lost.map((item) => `${item.name} got away.`)];
  }

  /** What has happened on the platform just landed on, by the jump that came down. */
  function land(key: 'hop' | 'leap'): string[] {
    const said: string[] = [];
    const { ad } = around.at(on);
    if (ad !== null && key === 'leap') {
      around.shut(on);
      said.push(`You land on an ad and it shuts: “${ad}”`);
    }
    if (around.at(on).wet.landing) {
      slide = true;
      said.push('You land in goop.');
    }
    const { tape } = around.at(on);
    if (tape !== null) {
      around.peel(on);
      said.push(`Tape peels off: it said “${tape}”.`);
    }
    const item = there();
    /* A hop comes down on the near side, a leap on the far one. */
    if (item && item.near === (key === 'hop')) said.push(`You run into it: ${take(item)}`);
    return said;
  }

  function jump(key: 'hop' | 'leap'): string[] {
    if (on >= 0 && around.at(on).ad !== null) return ['You bounce off the ad.'];
    const reach = key === 'hop' ? HOP : LEAP;
    const gap = comes();
    if (!makes(reach, gap)) {
      const high = gap.up > reach.up;
      const why = `It was ${high ? `${gap.up} up` : `${gap.off} off`} by the time you got there, too ${high ? 'high' : 'far'} for a ${key}.`;
      /* Only a duck or a jump that lands gets away from a chair. Both are told, in one fall. */
      if (chair !== 0) return fall(why);
      hits++;
      return fall(`${why} ${CHAIR_HITS}`);
    }
    const skids = key === 'leap' && makes(HOP, gap);
    const said = chair === 0 ? ['The chair hits where you were standing.'] : [];
    on++;
    stay = 0;
    slide = false;
    if (on === count) {
      won = true;
      return [...said, 'You made the top. The star is yours!'];
    }
    said.push(`Platform ${on + 1} of ${count}, ${NAMES[w.platforms[on]!.kind]}.`);
    if (skids) {
      time += BEAT;
      said.push('You come in too fast, skid to the far edge and lose a beat.');
    }
    return [...said, ...land(key)];
  }

  function press(key: Key): string {
    if (won) return '';
    if (key === 'again') return look(true).join(' ');
    if (key === 'letgo') {
      const item = around.held().at(-1);
      if (!item) return 'You aren’t holding anything.';
      around.letGo(item.kind);
      return `You let go of ${item.name}.`;
    }
    const stood = on, fell = falls, chaired = chair === 0, slid = slide;
    const offered = key === 'use' ? use() : null;
    beats++;
    let said: string[] = [];
    if (key === 'hop' || key === 'leap') said = jump(key);
    else if (key === 'duck') said = [chaired ? 'You duck. The chair goes over your head.' : 'You duck.'];
    else if (offered) said = [act(offered.does)];
    time += BEAT;
    /* Still on the same platform: whatever had to be answered has now not been. */
    if (on === stood && on >= 0) {
      stay++;
      const d = drops();
      if (chaired && key !== 'duck') {
        hits++;
        said.push(...fall(CHAIR_HITS));
      } else if (slid && slide) said.push(...fall('You slide off the edge.'));
      else if (d && stay > d.stays) said.push(...fall(d.drops));
    }
    if (falls === fell) {
      if (chaired) {
        const { least, spread } = NEXT_CHAIR[around.chairs as 1 | 2 | 3];
        chair = least + Math.floor(next() * spread);
      } else if (on > 0 && !won) {
        /* It waits while the reader is lower than the second platform, where only the start and a fall leave them, so it is FIRST_CHAIR there. And it never comes on the press that has to answer a slide or a drop. */
        const d = drops();
        const forced = slide || (d !== null && stay >= d.stays);
        chair = Math.max(forced ? 1 : 0, chair - 1);
      }
    }
    if (won) return said.join(' ');
    said.push(...look(on > stood));
    if (offered?.does === 'wash' && on === stood) said.push(...reads());
    return said.join(' ');
  }

  return {
    state: () => ({ on, slide, chair, falls, hits, beats, won }),
    start: () => `You’re on the ground, ${count} platforms below the star. ${nextPlatform()}`,
    press, use, gap, comes,
  };
}

/** A platform with nothing on it, and a world of them. */
const BARE: Here = { said: '', item: null, ad: null, wet: { landing: false, any: false }, tape: null };
const NOBODY: Around = {
  at: () => BARE,
  can: () => false,
  held: () => [],
  take: () => {},
  letGo: () => {},
  wash: () => {},
  shut: () => {},
  peel: () => {},
  chairs: 0,
};

/** How many of the reader's presses between the places where a run of it may be left. */
const SLICE_PRESSES = 32;

/** `readsUp` a slice at a time. */
export function* readingUp(w: Tower): Generator<void, number | null> {
  const climb = climbInWords(w, NOBODY);
  for (let presses = 1; presses <= 6 * w.platforms.length; presses++) {
    const gap = climb.comes();
    climb.press(makes(HOP, gap) ? 'hop' : makes(LEAP, gap) ? 'leap' : 'wait');
    if (climb.state().won) return presses;
    if (presses % SLICE_PRESSES === 0) yield;
  }
  return null;
}

/** How many presses a reader takes who hops or leaps whenever `comes` says it will do and waits otherwise, or null past six to a platform. */
export function readsUp(w: Tower): number | null {
  return toEnd(readingUp(w));
}
