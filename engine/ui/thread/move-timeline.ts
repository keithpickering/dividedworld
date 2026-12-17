/**
 * What a move band does, and when (docs/plans/2026-12-17-move-band-design.md): the beats of its entrance, the stings, when the hit lands, and when it all
 * ends. Pure; the band plays it and the story's tests read it. The times are the bench's (docs/research/2026-12-17-move-band/bench.html: `play`, `met`,
 * `drain`, `struck`, `short`, `handover`, `land`, `hit`), kept whole and under five seconds, except that the `short` story's were compressed to stay under
 * five seconds: the bench cuts its chip at S+1750, slides in the chevron at S+2350 and slams the plate at S+2500 (the hit at S+2715, the end at S+3300),
 * and here the cut is at S+1350, the chevron at S+1900, the plate at S+2050, the hit at S+2265 and the end at S+2850. The other five stories' times
 * are the bench's as they stand. The `short` scan's start and length were not compared against the bench's, whose scan runs inside a long keyframe list.
 * Everything that is the story's waits for `STORY` (1200ms), after the window, the star, the eyebrow and the name have settled.
 *
 * Left out, because the spec's parts have no beat for them: the seams' brightening at the hit, the pane's own fade-in (the window's opening carries it),
 * and the air's density. At a pace other than 1, `endsAt` is the rounded default's, so it can differ by a millisecond from the latest rounded end of the
 * beats.
 */
import type { MoveName } from '../glass/moves.ts';
import type { EventCue } from './event-timeline.ts';
import type { MoveStory } from './move-card.ts';

export type MovePart = 'window' | 'seams' | 'star' | 'eyebrow' | 'name' | 'ghost' | 'chip' | 'meter' | 'scan'
  | 'blade' | 'chevron' | 'plate' | 'pane' | 'bloom' | 'glint' | 'line' | 'foot';
export interface MoveBeat { readonly at: number; readonly ms: number; readonly part: MovePart; readonly move: MoveName | 'run' }
export interface MoveTimeline {
  readonly beats: readonly MoveBeat[];
  readonly stings: readonly { readonly at: number; readonly cue: EventCue }[];
  readonly hitAt: number;
  readonly endsAt: number;
}
type Sting = MoveTimeline['stings'][number];

/** When the story begins. */
const S = 1200;
/** How much sooner a turnover's times are: it has no opening, so the story starts at once. */
const TURNOVER = 1100;

const b = (at: number, ms: number, part: MovePart, move: MoveBeat['move']): MoveBeat => ({ at, ms, part, move });
const s = (at: number, cue: EventCue): Sting => ({ at, cue });

/** The hit: the pane punches, the bloom flares, the glint crosses. */
const hit = (h: number): MoveBeat[] => [b(h, 420, 'pane', 'punch'), b(h, 1500, 'bloom', 'flare'), b(h + 120, 700, 'glint', 'glint')];

interface Story { readonly beats: readonly MoveBeat[]; readonly stings: readonly Sting[]; readonly hitAt: number; readonly punch: boolean; readonly end: number }

const STORIES: Readonly<Record<MoveStory, Story>> = {
  land: { beats: [b(S + 200, 300, 'chip', 'slam'), b(S + 515, 700, 'meter', 'wipe')], stings: [s(S + 200, 'arrive'), s(S + 415, 'hit')], hitAt: S + 415, punch: true, end: S + 1115 },
  met: {
    beats: [b(S, 380, 'chip', 'wipe'), b(S + 700, 260, 'meter', 'wipe'), b(S + 1150, 260, 'blade', 'cross'), b(S + 1290, 520, 'chip', 'drain'), b(S + 1750, 300, 'chevron', 'fade'), b(S + 1900, 300, 'plate', 'slam')],
    stings: [s(S + 700, 'latch'), s(S + 1090, 'blade'), s(S + 1900, 'arrive'), s(S + 2115, 'hit')], hitAt: S + 2115, punch: true, end: S + 2700,
  },
  drain: {
    beats: [b(S, 380, 'chip', 'wipe'), b(S + 1300, 900, 'chip', 'drain'), b(S + 1900, 300, 'chevron', 'fade'), b(S + 2050, 600, 'plate', 'wipe')],
    stings: [s(S + 2050, 'latch'), s(S + 2050, 'hit')], hitAt: S + 2050, punch: false, end: S + 2700,
  },
  struck: {
    beats: [b(S, 380, 'chip', 'wipe'), b(S + 1000, 300, 'plate', 'pop'), b(S + 1200, 260, 'blade', 'cross'), b(S + 1260, 300, 'chevron', 'fade'), b(S + 1340, 520, 'chip', 'drain')],
    stings: [s(S + 1000, 'arrive'), s(S + 1140, 'blade'), s(S + 1230, 'hit')], hitAt: S + 1230, punch: true, end: S + 1900,
  },
  short: {
    beats: [b(S, 380, 'chip', 'wipe'), b(S + 400, 1000, 'scan', 'sweep'), b(S + 1350, 260, 'blade', 'cross'), b(S + 1490, 520, 'chip', 'drain'), b(S + 1900, 300, 'chevron', 'fade'), b(S + 2050, 300, 'plate', 'slam')],
    stings: [s(S + 1290, 'blade'), s(S + 2050, 'arrive'), s(S + 2265, 'hit')], hitAt: S + 2265, punch: true, end: S + 2850,
  },
  handover: {
    beats: [b(S, 380, 'chip', 'wipe'), b(S + 600, 700, 'chip', 'drain'), b(S + 1500, 300, 'chevron', 'fade'), b(S + 1600, 500, 'plate', 'wipe')],
    stings: [s(S + 1600, 'latch'), s(S + 1700, 'hit')], hitAt: S + 1700, punch: false, end: S + 2200,
  },
};

/** The opening's beats that a turnover leaves out. */
const OPENING_BEATS: readonly MoveBeat[] = [b(0, 520, 'window', 'open'), b(60, 900, 'seams', 'run'), b(300, 420, 'star', 'wipe'), b(450, 420, 'eyebrow', 'fade'), b(520, 560, 'name', 'rise'), b(500, 2600, 'ghost', 'drift')];
const OPENING_STINGS: readonly Sting[] = [s(0, 'open'), s(560, 'latch')];

const byAt = <T extends { at: number }>(list: T[]): T[] => list.sort((x, y) => x.at - y.at);

/** The band's beats and stings for a story, at a pace (1 is the default; 2 is twice as slow), with or without the opening a turnover has none of. */
export function moveTimeline(story: MoveStory, pace = 1, turnover = false): MoveTimeline {
  if (!Number.isFinite(pace) || pace <= 0) throw new RangeError(`pace must be a finite number above 0, got ${pace}`);
  const row = STORIES[story];
  const beats = [...(turnover ? [] : OPENING_BEATS), ...row.beats, ...(row.punch ? hit(row.hitAt) : []), b(row.end, 520, 'line', 'fade'), b(row.end + 150, 520, 'foot', 'fade')];
  const stings = [...(turnover ? [] : OPENING_STINGS), ...row.stings];
  const shift = turnover ? TURNOVER : 0;
  const t = (n: number): number => Math.round((n - shift) * pace);
  const baseEnd = Math.max(...beats.map((x) => x.at + x.ms)) - shift;
  return {
    beats: byAt([...beats]).map((x) => b(t(x.at), Math.max(1, Math.round(x.ms * pace)), x.part, x.move)),
    stings: byAt([...stings]).map((x) => s(t(x.at), x.cue)),
    hitAt: t(row.hitAt),
    endsAt: Math.round(baseEnd * pace),
  };
}

/** What a band drawn at rest sounds once: the hit, whatever the story. */
export function moveRestCue(_story: MoveStory): EventCue {
  return 'hit';
}
