/**
 * The words of a duel on the card that matched two characters, for the Lens's row (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 10): plain and true, out of the fiction,
 * naming only the two public names. The times are the reader's own zone's, as the Lens says every end; the numbers are the card's rules', not the instance's.
 */
import { dayAndTime } from '../characters/format.ts';

/**
 * The note a duel play's Lens row carries: who is matched, the window and what losing it costs, ahead of the window and in it. Null once the window has closed, when the
 * result is the log's to say, or where the play does not say both of its times (`now` is the Lens's clock).
 */
export function duelNote(duel: { readonly banDays: number; readonly restDays: number }, play: { readonly starts?: string; readonly ends?: string }, names: { readonly caster: string; readonly target: string }, now: number): string | null {
  if (play.starts === undefined || play.ends === undefined) return null;
  const starts = Date.parse(play.starts);
  const ends = Date.parse(play.ends);
  if (!(Number.isFinite(starts) && now < ends)) return null;
  const banned = `is banned for ${duel.banDays === 1 ? '1 day' : `${duel.banDays} days`}. A tie bans both.`;
  if (now < starts) return `${names.caster} against ${names.target}, from the settlement of ${dayAndTime(play.starts)} to the settlement of ${dayAndTime(play.ends)}. Whichever earns less Aura in that window ${banned}`;
  return `${names.caster} against ${names.target}, until the settlement of ${dayAndTime(play.ends)}. Whichever earns less Aura in this window ${banned}`;
}
