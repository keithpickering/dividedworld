/**
 * What a move's band and strip say (the move band design, docs/plans/2026-12-17-move-band-design.md): a move as `moves_now` answers it, read into the
 * card the band draws (its state, story, label, title, chip, plate, ghost, sub, the sentence for a screen reader and the key a play is told apart by), and a
 * `move_end` or `move_keep` Act read into the strip's words. The fiction may lie; the log never does: every word here is the code's own, from the
 * engine's catalogs, so what the band says a move did is what it did.
 * Pure: no clock, no screen, and nothing given is changed.
 */
import { demandKind } from '../../system/demands.ts';
import { moveKind } from '../../system/moves.ts';
import { moveLabel, moveTitle, wayOut } from '../board/move-words.ts';
import type { DemandProgress, MoveNow } from '../data/api.ts';

export type MoveStory = 'land' | 'met' | 'drain' | 'struck' | 'short' | 'handover';
export type MoveCap = 'met' | 'gone' | 'down' | 'hand';
export interface MoveCardInput {
  readonly move: MoveNow;
  /** Who made it, as a sentence begins ("The Boss", "A Moderator"): `officeRole` of the instance's copy and `move.office`. */
  readonly role: string;
  /** The keeper's name where `move.keep` is set and the page knows it, else null. */
  readonly keeper: string | null;
  /** A date in words ("Dec 17"). */
  readonly date: (iso: string) => string;
}
export interface MoveCard {
  readonly state: 'force' | 'ended';
  readonly story: MoveStory;
  readonly label: string;
  /** The band's headline, the kind's short title ("Board renamed"; the move band titles design): the same whoever moved and however the move ended. */
  readonly title: string;
  readonly chip: { readonly text: string; readonly meter: number | null; readonly lit: boolean };
  readonly plate: { readonly word: string; readonly cap: MoveCap; readonly hollow: boolean } | null;
  readonly ghost: string;
  readonly sub: string;
  readonly said: string;
  readonly playKey: string;
}

interface EndWords { readonly story: MoveStory; readonly word: string; readonly cap: MoveCap; readonly hollow: boolean; readonly how: string }

/** An end's words by its `why` (and, for a reversal, its `by`); a `why` not in the table reads as the last row. */
function endWords(why: unknown, by: unknown): EndWords {
  switch (why) {
    case 'met': return { story: 'met', word: 'Demand met', cap: 'met', hollow: false, how: 'its demand was met' };
    case 'expired': return { story: 'drain', word: 'Ran out', cap: 'gone', hollow: false, how: 'it ran out' };
    case 'reversed': return { story: 'struck', word: 'Reversed', cap: 'down', hollow: false, how: by === 'admin' ? 'an admin reversed it' : 'it was reversed' };
    case 'overturned': return { story: 'struck', word: 'Overturned', cap: 'down', hollow: false, how: 'it was overturned on appeal' };
    case 'unmet': return { story: 'short', word: 'Stripped', cap: 'down', hollow: false, how: 'its demand was not met in time' };
    case 'superseded': return { story: 'handover', word: 'Set aside', cap: 'hand', hollow: true, how: 'it ended at the handover' };
    case 'spent': return { story: 'handover', word: 'Used up', cap: 'hand', hollow: true, how: 'it was used up at the handover' };
    default: return { story: 'struck', word: 'Ended', cap: 'down', hollow: false, how: 'it ended' };
  }
}

/** A count: a progress that was checked, carries no error and asks for something. */
type Count = DemandProgress & { readonly checkedAt: string };
const isCount = (p: DemandProgress | null | undefined): p is Count =>
  !!p && typeof p.checkedAt === 'string' && !p.error && Number.isFinite(p.done) && Number.isFinite(p.of) && p.of > 0;

/** What a move's band says: its story, chip, plate, ghost, sub line and screen reader's sentence, from the move as it stands now. */
export function moveCard(input: MoveCardInput): MoveCard {
  const { move, role, keeper, date } = input;
  const end = move.end;
  const state = end == null ? 'force' : 'ended';
  const words = end == null ? null : endWords(end.why, end.by);
  const label = moveLabel(move.kind, role);
  const shown = end == null ? move.progress : end.progress;
  const count = isCount(shown) ? shown : null;

  let chip: MoveCard['chip'];
  if (move.demand) {
    if (count) chip = { text: wayOut(move.demand, count, move.expiresAt), meter: Math.max(0, Math.min(1, count.done / count.of)), lit: count.done >= count.of || end?.why === 'met' };
    else if (end == null) chip = { text: 'WAY OUT: NOT COUNTED YET', meter: null, lit: false };
    else if (end.why === 'met') chip = { text: 'WAY OUT: MET', meter: 1, lit: true };
    else chip = { text: 'WAY OUT: NOT RECORDED', meter: null, lit: false };
  } else if (moveKind(move.kind)?.lasting) chip = { text: 'STAYS UNTIL REVERSED', meter: null, lit: false };
  else if (move.kind === 'nameSuccessor') chip = { text: 'ENDS AT THE HANDOVER', meter: null, lit: false };
  else if (move.expiresAt != null) chip = { text: `RUNS OUT ${date(move.expiresAt).toUpperCase()}`, meter: null, lit: false };
  else chip = { text: 'IN FORCE', meter: null, lit: false };

  const parts = [`Landed ${date(move.landedAt)}`];
  if (move.keep) parts.push(keeper === null ? `Kept ${date(move.keep.at)}` : `Kept by ${keeper} ${date(move.keep.at)}`);
  if (end) parts.push(`Ended ${date(end.at)}`);
  if (count && move.demand) parts.push(`Counted ${date(count.checkedAt)}`);

  let said: string;
  if (words && end) said = `${label}. It has ended: ${words.how}.`;
  else {
    said = `${label}. It is in force.`;
    if (count && move.demand) {
      const unit = demandKind(move.demand.kind)?.unit;
      const noun = unit ? ` ${(count.of === 1 ? unit.one : unit.many).toLowerCase()}` : '';
      said += ` ${count.done} of ${count.of}${noun}, counted ${date(count.checkedAt)}.`;
    }
    if (move.keep) said += keeper === null ? ' It was kept.' : ` ${keeper} kept it.`;
  }

  return {
    state,
    story: words ? words.story : 'land',
    label,
    title: moveTitle(move.kind),
    chip,
    plate: words ? { word: words.word, cap: words.cap, hollow: words.hollow } : null,
    ghost: words ? words.word : 'In force',
    sub: parts.join(' · '),
    said,
    playKey: end ? `${move.act}:${end.act}` : move.act,
  };
}

/** The slim strip a `move_end` or `move_keep` draws in its place in the thread. */
export interface MoveStripCard { readonly kind: 'ended' | 'kept'; readonly tag: string; readonly plate: string; readonly said: string }

/** A strip's words, from the end's or keep's own Act and the keeper's name where the page knows it. */
export function moveStrip(act: { readonly kind: 'move_end' | 'move_keep'; readonly payload: Readonly<Record<string, unknown>> }, keeper: string | null): MoveStripCard {
  if (act.kind === 'move_end') {
    const words = endWords(act.payload['why'], act.payload['by']);
    return { kind: 'ended', tag: 'Move ended', plate: words.word, said: `A move has ended: ${words.how}.` };
  }
  return keeper === null
    ? { kind: 'kept', tag: 'Move kept', plate: 'Kept', said: 'This move was kept.' }
    : { kind: 'kept', tag: 'Move kept', plate: `Kept by ${keeper}`, said: `${keeper} kept this move.` };
}
