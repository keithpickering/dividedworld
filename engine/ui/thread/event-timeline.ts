/**
 * What an event band does, and when (docs/plans/2026-12-14-event-band-design.md, sections 5 and 6): the beats of its
 * entrance, the stings, when the plate lands or the air thickens, and when it all ends. Pure; the band plays it and
 * the story's tests read it. The times are the bench's (docs/research/2026-12-14-event-band/hype-card.html: `play`,
 * `unseal`, `cut`, `slam`, `mount`, `scan`), kept whole and under five seconds. Everything that is the class's story
 * waits for `STORY` (1200ms), after the window, the star, the eyebrow and the name have settled.
 *
 * Left out, because the spec's parts have no beat for them: the unseal plate's shake before its shutters part, the star's
 * white flash, the pane's own fade-in (the window's opening carries it), the seams' brightening at the hit, and the from
 * plate's settle back from its enlarged size. At a pace other than 1, `endsAt` is the rounded default's, per the spec, so it
 * can differ by a millisecond from the latest rounded end of the beats.
 */
import type { MoveName } from '../glass/moves.ts';
import type { EventStory } from './event.ts';

export type EventPart = 'window' | 'seams' | 'star' | 'eyebrow' | 'name' | 'ghost' | 'from' | 'blade' | 'chevron'
  | 'plate' | 'shutters' | 'mount' | 'scan' | 'pane' | 'bloom' | 'glint' | 'air' | 'line' | 'foot';
/** What the band does itself, to the seams and the air, where no element is moved. */
export type StageMove = 'run' | 'turn' | 'thicken';
export type EventCue = 'open' | 'latch' | 'blade' | 'arrive' | 'hit' | 'empty';
export interface Beat { readonly at: number; readonly ms: number; readonly part: EventPart; readonly move: MoveName | StageMove }
export interface Sting { readonly at: number; readonly cue: EventCue }
export interface EventTimeline {
  readonly beats: readonly Beat[];
  readonly stings: readonly Sting[];
  /** When the plate lands, or null where the story names no class to land on. */
  readonly hitAt: number | null;
  /** When the air thickens, in the story that names nothing; else null. */
  readonly thickensAt: number | null;
  readonly endsAt: number;
}

/** When the class's story begins. */
const STORY = 1200;
/** The hit comes this long after a plate starts to land, in the slam (the bench's 215). */
const SLAM_HIT = 215;

const b = (at: number, ms: number, part: EventPart, move: MoveName | StageMove): Beat => ({ at, ms, part, move });
const s = (at: number, cue: EventCue): Sting => ({ at, cue });

/** The hit: the plate lands, the pane punches, the bloom flares, the glint crosses, the air turns. */
function hit(at: number): Beat[] {
  return [b(at, 420, 'pane', 'punch'), b(at, 1500, 'bloom', 'flare'), b(at + 120, 700, 'glint', 'glint'), b(at, 1500, 'air', 'turn')];
}

/** A Turn that names the class it leaves: its plate wipes in, a blade crosses, the halves drain. Returns where the next class starts. */
function cut(beats: Beat[], stings: Sting[]): number {
  const k = STORY + 1000;
  beats.push(b(STORY, 380, 'from', 'wipe'), b(k, 260, 'blade', 'cross'), b(k + 140, 520, 'from', 'drain'), b(k + 700, 300, 'chevron', 'fade'));
  stings.push(s(k - 60, 'blade'));
  return k + 820;
}

function build(story: EventStory): { beats: Beat[]; stings: Sting[]; hitAt: number | null; thickensAt: number | null } {
  const beats: Beat[] = [
    b(0, 520, 'window', 'open'), b(60, 900, 'seams', 'run'), b(300, 420, 'star', 'wipe'), b(450, 420, 'eyebrow', 'fade'),
    ...(story === 'debut' ? [] : [b(520, 560, 'name', 'rise')]),
  ];
  const stings: Sting[] = [s(0, 'open'), s(560, 'latch')];
  let hitAt: number | null = null;
  let thickensAt: number | null = null;
  let end: number;
  if (story === 'unseal') {
    const open = STORY + 1150;
    hitAt = open + 90;
    beats.push(b(STORY, 380, 'plate', 'wipe'), b(open, 300, 'shutters', 'part'), ...hit(hitAt));
    stings.push(s(STORY + 330, 'latch'), s(open - 120, 'blade'), s(hitAt, 'hit'));
    end = open + 700;
  } else if (story === 'cut-slam' || story === 'slam') {
    const at = story === 'slam' ? STORY + 200 : cut(beats, stings);
    hitAt = at + SLAM_HIT;
    beats.push(b(at, 300, 'plate', 'slam'), ...hit(hitAt));
    stings.push(s(at, 'arrive'), s(hitAt, 'hit'));
    end = at + (story === 'slam' ? 800 : 700);
  } else if (story === 'debut') {
    // The name does not rise: it slams, and the hit is the house's less the air (the debut band design, section 4).
    const at = STORY + 200;
    hitAt = at + SLAM_HIT;
    beats.push(b(at, 300, 'name', 'slam'), ...hit(hitAt).filter((x) => x.part !== 'air'));
    stings.push(s(at, 'arrive'), s(hitAt, 'hit'));
    end = hitAt + 700; // the bench's debut ends its story 700ms after the hit
  } else if (story === 'cut-mount') {
    const at = cut(beats, stings) + 260;
    beats.push(b(at, 420, 'mount', 'wipe'));
    stings.push(s(at + 300, 'latch'));
    end = at + 440;
  } else {
    thickensAt = STORY + 1500;
    beats.push(b(STORY, 420, 'mount', 'wipe'), b(STORY + 500, 1000, 'scan', 'sweep'), b(thickensAt, 1200, 'air', 'thicken'));
    stings.push(s(STORY + 300, 'latch'), s(thickensAt, 'empty'));
    end = STORY + 1900;
  }
  if (hitAt !== null) beats.push(b(500, 2600, 'ghost', 'drift'));
  beats.push(b(end, 520, 'line', 'fade'), b(end + 150, 520, 'foot', 'fade'));
  beats.sort((x, y) => x.at - y.at);
  stings.sort((x, y) => x.at - y.at);
  return { beats, stings, hitAt, thickensAt };
}

/** The entrance's beats and stings for a story, at a pace (1 is the default; 2 is twice as slow). */
export function eventTimeline(story: EventStory, pace = 1): EventTimeline {
  if (!Number.isFinite(pace) || pace <= 0) throw new RangeError(`pace must be a finite number above 0, got ${pace}`);
  const base = build(story);
  const t = (n: number): number => Math.round(n * pace);
  const beats = base.beats.map((x) => b(t(x.at), Math.max(1, t(x.ms)), x.part, x.move));
  const baseEnd = Math.max(...base.beats.map((x) => x.at + x.ms));
  return {
    beats,
    stings: base.stings.map((x) => s(t(x.at), x.cue)),
    hitAt: base.hitAt === null ? null : t(base.hitAt),
    thickensAt: base.thickensAt === null ? null : t(base.thickensAt),
    endsAt: t(baseEnd),
  };
}

/** What a band drawn at rest sounds once. */
export function restCue(story: EventStory): EventCue {
  return story === 'scan' ? 'empty' : story === 'cut-mount' ? 'latch' : 'hit';
}
