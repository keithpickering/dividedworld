/**
 * The talk's rules (docs/plans/2026-12-28-staff-meeting-design.md, section 3): who has a seat when the staff talk before the Boss decides, who speaks next,
 * and what of a model's answer is kept as a post. Pure: no clock, no model, no instance's name. Nothing calls it yet.
 */
import { keepOdds } from './pool.ts';

export const TALK_SEATS = 4; // the Boss and three
export const TALK_STOP = 12; // the most posts of a talk
export const TALK_KEEP = 0.8; // the odds a talk's back and forth keeps, each post after the first of the open floor
export const TALK_POST_MOST = 800;

export type Floor = 'settled' | 'more' | 'disagree';

/** One post of a talk. `floor` and `with` are the speaker's private choice: whether it is done, and whom it wants to hear from. */
export interface TalkTurn {
  readonly staff: string;
  readonly body: string;
  readonly floor: Floor;
  readonly with: string | null;
}

/**
 * The keys that attend: the Boss, then the Mods, then the members, each group by when it last talked, the longest ago first (never, before any time) and ties in
 * roster order, cut to `seats` with the Boss counted. Any other office, and a key off the roster, has no seat.
 */
export function talkSeats(o: {
  boss: string;
  roster: readonly string[];
  offices: Readonly<Record<string, string>>;
  lastTalked: Readonly<Record<string, number | null>>;
  seats?: number;
}): string[] {
  const at = (key: string) => o.lastTalked[key] ?? -Infinity;
  const group = (office: string) =>
    o.roster.filter((key) => key !== o.boss && o.offices[key] === office).sort((a, b) => (at(a) === at(b) ? 0 : at(a) < at(b) ? -1 : 1));
  return [o.boss, ...group('mod'), ...group('member')].slice(0, o.seats ?? TALK_SEATS);
}

export type Next =
  | { readonly staff: string; readonly because: 'opens' | 'round' | 'disagree' | 'more'; readonly from: string | null }
  | { readonly staff: null; readonly because: 'settled' | 'faded' | 'stopped' };

/**
 * Who speaks next: the first seat opens, each other seat speaks once in seat order, and then the floor is open to claims. A seat's claim is its latest turn where
 * that is not `settled`, of the seat it named (else the first other seat), until that one has spoken after it. The oldest disagreement is taken first and does not
 * fade; else the oldest wish for more, with `keepOdds` of the turns since the round, rolled once.
 */
export function nextSpeaker(turns: readonly TalkTurn[], seats: readonly string[], rng: () => number, o: { keep?: number; stop?: number } = {}): Next {
  if (turns.length >= (o.stop ?? TALK_STOP)) return { staff: null, because: 'stopped' };
  // Every seat may have been dropped (a call that failed), leaving nobody to ask.
  if (seats.length === 0) return { staff: null, because: 'settled' };
  const unheard = seats.find((seat) => !turns.some((turn) => turn.staff === seat));
  if (unheard !== undefined) return { staff: unheard, because: turns.length === 0 ? 'opens' : 'round', from: null };

  const claims: { readonly from: string; readonly of: string; readonly floor: Floor }[] = [];
  turns.forEach((turn, i) => {
    const later = turns.slice(i + 1);
    if (turn.floor === 'settled' || !seats.includes(turn.staff) || later.some((t) => t.staff === turn.staff)) return;
    const of = turn.with !== null && turn.with !== turn.staff && seats.includes(turn.with) ? turn.with : seats.find((seat) => seat !== turn.staff);
    if (of !== undefined && !later.some((t) => t.staff === of)) claims.push({ from: turn.staff, of, floor: turn.floor });
  });

  const disagreement = claims.find((c) => c.floor === 'disagree');
  if (disagreement) return { staff: disagreement.of, because: 'disagree', from: disagreement.from };
  const wish = claims[0];
  if (!wish) return { staff: null, because: 'settled' };
  // `keepOdds` gives certain odds below 1, so a count under 0 needs no floor of its own.
  if (rng() < keepOdds(turns.length - seats.length, o.keep ?? TALK_KEEP)) return { staff: wish.of, because: 'more', from: wish.from };
  return { staff: null, because: 'faded' };
}

/**
 * A body cut to `TALK_POST_MOST` at the end of its last whole sentence that fits (a . ! or ? with any closing quote or bracket, before a space or the end of the
 * whole text), or at the bound where none does, never leaving half a surrogate pair. Not chatter's `cutAtSentence`: that one passes over a sentence shorter than a
 * fifth of the room, and a talk's post has no such floor.
 */
function cutBody(text: string): string {
  const head = text.slice(0, TALK_POST_MOST).replace(/[\uD800-\uDBFF]$/, '');
  if (text.length <= TALK_POST_MOST) return head.trimEnd();
  let end = 0;
  for (const m of head.matchAll(/[.!?]["'”’»)\]}]*/g)) {
    const at = m.index + m[0].length;
    if (/\s/.test(text.charAt(at))) end = at;
  }
  return end > 0 ? head.slice(0, end) : head.trimEnd();
}

/**
 * A model's answer as the speaker's turn, or null where it holds no words. A floor off the list is `settled`, and `with` is kept only for another seat on a floor
 * that is not settled.
 */
export function repairTurn(raw: unknown, o: { speaker: string; seats: readonly string[] }): TalkTurn | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const given = raw as Record<string, unknown>;
  const body = typeof given['body'] === 'string' ? cutBody(given['body'].trim()) : '';
  if (body === '') return null;
  const floor: Floor = given['floor'] === 'more' || given['floor'] === 'disagree' ? given['floor'] : 'settled';
  const to = given['with'];
  const named = floor !== 'settled' && typeof to === 'string' && to !== o.speaker && o.seats.includes(to) ? to : null;
  return { staff: o.speaker, body, floor, with: named };
}
