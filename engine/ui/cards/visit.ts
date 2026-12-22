/**
 * The pure parts of a visit's mark and its Lens tab (the Mod Bots design, section 9; Visit.tsx): its state from what the page and its Acts
 * say, the time left as the mark shows it, and the glass's plain words for each state. Kept apart from the screen so the words and the
 * arithmetic are tested under plain node.
 *
 * The words are the glass's own voice: plain and true, out of character. What a Mod said (its arrival line, its filing line, a verdict's line,
 * a quiz's question) is quoted by the screen as the Mod's words and never written here.
 */
import type { PronounSet } from '../../rules/pronouns.ts';
import { words } from '../../rules/pronouns.ts';
import type { Visit, VisitBand, VisitCharge, VisitEnd, VisitInfraction, VisitOutcome } from '../data/api.ts';
import type { UiCopy } from '../types.ts';
import { figure } from '../characters/format.ts';

/** The Lens tab a visit takes: a pseudo-kind ahead of the card kinds, which no card key can be (a card key has no space). */
export const VISIT_KIND = 'visit';

/** What an instance that names no role word for a Mod calls one. */
export const DEFAULT_MOD_ROLE = 'A Mod';

/** A Mod's role as an instance words it ("A Moderator"), or the engine's plain word. */
export const modRole = (copy: Pick<UiCopy, 'modRole'>): string => copy.modRole ?? DEFAULT_MOD_ROLE;

/** A visit's state: open until it ends, then how it ended. */
export type VisitState = 'open' | VisitOutcome;

export const visitState = (visit: Visit, end: VisitEnd | null = visit.end): VisitState => end?.outcome ?? 'open';

/** The time left as the mark shows it, "2:41": whole minutes rounded up, so it reads 0:00 only when the time is up. */
export function timeLeft(endsAt: string, now: number): string {
  const minutes = Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 60_000));
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

/** The time left in words for a screen reader: "2 hours 41 minutes". */
export function timeLeftWords(endsAt: string, now: number): string {
  const minutes = Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  return h > 0 ? [part(h, 'hour'), m > 0 ? part(m, 'minute') : ''].filter((x) => x !== '').join(' ') : part(m, 'minute');
}

/** What the mark's stopwatch draws for a state. An ended mark has no words: its outcome is in the mark's name and the Lens tab. */
export type VisitIcon = 'watch' | 'bang' | 'slash' | 'teeth' | 'stop' | 'dashed';

/** The icon the mark draws for a state; the open mark's time is `timeLeft(endsAt, now)`, which the screen shows itself. */
export function markIcon(state: VisitState): VisitIcon {
  switch (state) {
    case 'open': return 'watch';
    case 'filed': return 'bang';
    case 'intercepted': return 'slash';
    case 'trapped': return 'teeth';
    case 'reversed': return 'stop';
    case 'dropped': return 'dashed';
  }
}

/** The Lens tab's name. */
export function tabName(state: VisitState): string {
  switch (state) {
    case 'open': return 'On a visit';
    case 'filed': return 'Filed';
    case 'intercepted': return 'Talked down';
    case 'trapped': return 'Trapped';
    case 'reversed': return 'Ended';
    case 'dropped': return 'Dropped';
  }
}

/** Which post a visit's mark is on: the post the visit was made to (`post`), or a Mod's outcome post that answers it (`answer`). */
export type MarkOn = 'post' | 'answer';

/**
 * The mark's name for a screen reader: the Mod, the time left or how it ended, and that it opens the visit. The open tile's visible words ("2:41") are in its name, so a voice command that says what it reads finds it (WCAG 2.5.3); an ended tile has none.
 * The mark on a Mod's outcome post is the same mark and says which post it is on ("the post this answers"). The two maps hold the same outcomes (tools/check-visit-outcome-words.mjs).
 */
export function markLabel(mod: string, pronouns: PronounSet, state: VisitState, endsAt: string, now: number, on: MarkOn = 'post'): string {
  const post = {
    open: `${mod} is on a visit to this post, ${timeLeft(endsAt, now)} left, ${timeLeftWords(endsAt, now)}`,
    filed: `${mod} filed ${words(pronouns).their} visit to this post`,
    intercepted: `${mod}'s visit to this post was talked down`,
    trapped: `${mod}'s visit to this post was trapped, ended by a trap`,
    reversed: `${mod}'s visit to this post was ended by an admin`,
    dropped: `${mod}'s visit to this post could not be filed and was dropped`,
  };
  const answer = {
    open: `${mod} is on a visit to the post this answers, ${timeLeft(endsAt, now)} left, ${timeLeftWords(endsAt, now)}`,
    filed: `${mod} filed ${words(pronouns).their} visit to the post this answers`,
    intercepted: `${mod}'s visit to the post this answers was talked down`,
    trapped: `${mod}'s visit to the post this answers was trapped, ended by a trap`,
    reversed: `${mod}'s visit to the post this answers was ended by an admin`,
    dropped: `${mod}'s visit to the post this answers could not be filed and was dropped`,
  };
  return `${(on === 'answer' ? answer : post)[state]}. Opens the visit.`;
}

const BAND_ORDER: Record<VisitBand, number> = { minor: 1, moderate: 2, severe: 3 };

/** The charge a visit files on: the heaviest band, the first named among equals (`file_visit`). */
export function topCharge(charges: readonly VisitCharge[]): VisitCharge | null {
  let top: VisitCharge | null = null;
  for (const c of charges) if (top === null || BAND_ORDER[c.band] > BAND_ORDER[top.band]) top = c;
  return top;
}

export const pointsWords = (n: number): string => `${n} warn point${n === 1 ? '' : 's'}`;

/** A charge in words: "Rule 2: No double posting (minor, 2 warn points)". A charge that names no rule is the board's premise. */
export function chargeWords(c: VisitCharge, points: number): string {
  return `${c.rule ?? (c.ruleNumber === null ? 'the board\'s premise' : `Rule ${c.ruleNumber}`)} (${c.band}, ${pointsWords(points)})`;
}

/** What the post is marked as breaking if the visit files: "Rule 2", or the charge's own words where it has no number. */
export const markedAs = (c: VisitCharge): string => (c.ruleNumber === null ? c.rule ?? 'the board\'s premise' : `Rule ${c.ruleNumber}`);

/** "Nov 13", in the reader's zone as the Lens's other dates are. */
export const shortDate = (iso: string): string => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** An Aura price in hundredths, as the glass says it: "0.50 Aura". */
export const auraWords = (hundredths: number): string => `${figure(hundredths)} Aura`;

/** An appeal's ruling in a plain clause: what the Mod did with the appeal. */
export function rulingWords(verdict: string): string {
  switch (verdict) {
    case 'overturned': return 'overturned it, so the points are gone';
    case 'upheld': return 'upheld it, so nothing changed';
    case 'reduced': return 'reduced it, so fewer points stand';
    case 'increased': return 'increased it, so more points landed';
    default: return 'ruled on it';
  }
}

/** The terms of an appeal, in the glass's plain words. */
export function appealTerms(mod: string, pronouns: PronounSet | null, infraction: Pick<VisitInfraction, 'points'>): string {
  return `${mod} hears it, or whoever has ${pronouns === null ? 'taken over' : `taken ${words(pronouns).their} place`}. It is refunded if overturned. It may be upheld, reduced, or increased by up to ${pointsWords(infraction.points)}. One appeal per filing, and your plea is public.`;
}

/** The terms of a try at talking a visit down, for the mask making it. */
export function tryTerms(mod: string, mask: string, tailHours: number, tailPoints: number): string {
  return `One try, for whichever of your masks answers first. An answer other than ${mod}'s, and ${mod} visits ${mask}'s next post within ${tailHours} hours, charging Obstruction (minor, ${pointsWords(tailPoints)}). There is no timer.`;
}

export const pointsPlain = (n: number): string => `${n} point${n === 1 ? '' : 's'}`;

/** Whether the infraction's points are still on the bar. */
export const stillCounts = (i: VisitInfraction, now: number): boolean => Date.parse(i.expiresAt) > now;


/**
 * The notice a filed visit leaves on its post, in the board's world: "This post was found in violation of Rule 2: No double posting." (the design, section 9). It names the heaviest
 * charge's rule as the catalog says it ("Rule 2: No double posting"), the rule's number with the plain words where only the words came, the board's premise where the charge named
 * no rule, and Obstruction for a tail's. A charge a report's backfire drew says what it was. Null where there is no charge to name. A finding an appeal overturned says so.
 */
export function noticeWords(charges: readonly VisitCharge[], ruling?: string): string | null {
  const top = topCharge(charges);
  if (top === null) return null;
  if (top.cause === 'backfire') return 'This post was found to be a waste of the staff\'s time.';
  const words = top.rule ?? (top.cause === 'tail' ? 'Obstruction' : top.ruleNumber === null ? 'the board\'s premise' : `Rule ${top.ruleNumber}`);
  const named = top.ruleNumber !== null && !/^(House )?Rule \d/iu.test(words) ? `Rule ${top.ruleNumber}: ${words}` : words;
  const found = `This post was found in violation of ${named}.`;
  /* An appeal that overturned the finding says so beside it; the post's words stay, and an upheld, reduced or increased finding is the notice as it was. */
  return ruling === 'overturned' ? `${found} On appeal, that finding was overturned.` : found;
}
