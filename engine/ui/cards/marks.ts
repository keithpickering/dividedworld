/**
 * The pure parts of a post's marks (Marks.tsx; marks-and-the-lens design, section 1): which kinds a post carries and in
 * what order, how many marks a strip draws before it ends in "+N", and the words a mark is named by. Kept apart from the
 * screen so the order and the names are tested under plain node.
 */
import type { Tally } from '../data/api.ts';
import type { GimmickEffect } from '../../rules/cards.ts';
import type { Span } from '../../rules/types.ts';
import type { CardPlay, Opening } from './types.ts';
import { dayAndTime } from '../characters/format.ts';
import { orbs } from './faces.ts';
import { shareWords } from '../copy-words.ts';
import { STATUS_MAX_WORDS } from './lens-words.ts';

/** The most marks a strip draws on a desktop, before the "+N" mark. */
export const MARKS_WIDE = 4;
/**
 * The most under the thread's 40em breakpoint (cards/Effects.tsx `useNarrow`). Two and "+N", not three: the strip's tiles are 2.25rem
 * (glass/meta-tile.css), and three marks and "+N" leave a phone's 390px date bar 100px for a 140px date, which the bar would cut with an
 * ellipsis (e2e/glass-layout.spec.ts, the Lens story's post #41). The "+N" mark opens the Lens on the first kind left out.
 */
export const MARKS_NARROW = 2;

/**
 * The card kinds of a post's plays in billing order: a kind's place is the place of its first play in `billed` (the
 * most drawn of its plays, since billing puts the most drawn first, and a play that arrives live after them). Billing
 * is the plays store's, set when the page is read, so this order moves only when the page is read again.
 */
export function kindsOf(billed: readonly CardPlay[]): readonly string[] {
  return [...new Set(billed.map((p) => p.card))];
}

/** The sum of a tally: how many public reactions an Act has drawn. */
export function sumOf(tally: Tally): number {
  let sum = 0;
  for (const count of Object.values(tally)) sum += count;
  return sum;
}

/** "1 play" or "3 plays". */
export const playsPhrase = (n: number): string => (n === 1 ? '1 play' : `${n} plays`);

/**
 * A mark's accessible name: the card, its plays, and the card's state in plain words, then what pressing it does, then
 * what the corner sign and the notch say. The state is the card's own sentence, so any stop it ended with is dropped
 * before the name's; a card that has no more to say than its name (its view is the default's) is not named twice.
 */
export function markName(m: { readonly card: string; readonly plays: number; readonly state: string; readonly more: boolean; readonly yours: boolean; readonly where?: string }): string {
  const state = m.state.trim().replace(/[.\s]+$/u, '');
  const said = state === '' || state === m.card ? '' : `, ${state}`;
  return [
    `${m.card}, ${playsPhrase(m.plays)}${said}. Opens the cards on this ${m.where ?? 'post'}.`,
    m.more ? 'One has more reactions than the post.' : '',
    m.yours ? 'Yours to act on.' : '',
  ].filter((s) => s !== '').join(' ');
}

/** The "+N" mark's name: it begins with its visible text, so a voice command for what is seen finds it. */
export const moreName = (hidden: number): string => `+${hidden} more ${hidden === 1 ? 'card' : 'cards'} played on this post`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Nov 5": a day in UTC, as the log says its days. */
export const utcDate = (iso: string): string => { const d = new Date(iso); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`; };
/** "Nov 5": a day in the reader's zone, as a back's words say when it was set and when it sprang. */
const localDate = (iso: string): string => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const DAY = 86_400_000;
export const spanMs = (s: Span): number => s.count * (s.unit === 'minute' ? 60_000 : s.unit === 'hour' ? 3_600_000 : s.unit === 'day' ? DAY : s.unit === 'week' ? 7 * DAY : 30 * DAY);
const article = (name: string) => `${/^[aeiou]/iu.test(name) ? 'an' : 'a'} ${name}`;

/**
 * A card back's words (the card mechanic's design, section 3): the same for every card face down, so a reader cannot tell one card's back
 * from another's. Its `state` is the engine's alone ("Face down on this post", the Lens's status); who set it and when is its play's
 * `note`, and when it ends is its `ends`, in the reader's zone. Once it has sprung, the card is public, and its name is said.
 * The end is the one the server stored when the card was set (`back.endsAt`), the same span for every Set, so it names no card either; a back
 * with none (a read from before 0156 carried no end) says only that its end is not shown, which is true where nothing else is known. `cardName` is asked only of a back that sprang.
 * A back that sprang into a lockout says when the lockout ends, or that it ended and how; an admin's reversal says so instead.
 */
export function backWords(back: CardPlay, setter: string, cardName: (key: string) => string, now: number): { readonly name: string; readonly state: string; readonly note: string; readonly ends: string } {
  if (back.revealed) {
    const card = cardName(back.revealed.card);
    const until = back.revealed.until;
    const ends = back.reversed && until !== undefined ? 'It sprang, and an admin ended its lockout.'
      : until !== undefined && Date.parse(until) > now ? `Its lockout ends ${dayAndTime(until)}.`
      : until !== undefined ? `It sprang, and its lockout ended ${dayAndTime(until)}.`
      : 'It has sprung, and ended.';
    return { name: `${card}, set face down by ${setter}`, state: `Sprang on ${localDate(back.revealed.at)}`, note: `${article(card).replace(/^a/u, 'A')} set face down by ${setter}.`, ends };
  }
  if (back.takenBack) return { name: `A card set face down by ${setter}`, state: `Taken back on ${localDate(back.takenBack.at)}`, note: `Set face down by ${setter} on ${localDate(back.playedAt)}, and taken back.`, ends: 'It was taken back, and ended.' };
  const ends = back.endsAt ? `${endsWords(back.endsAt, now)}, unless it springs first.` : 'Its end is not shown here.';
  return { name: `A card set face down by ${setter}`, state: 'Face down on this post', note: `Set face down by ${setter} on ${localDate(back.playedAt)}.`, ends };
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const list = (words: readonly string[]): string => (words.length <= 2 ? words.join(' and ') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

/**
 * A use card's words, as the Lens's status for a live one: what it does while it is up, and when it ends (or ended), the end in the
 * reader's zone. They are read from the effect's own numbers: a ward says everything it turns away (a card by the name `nameOf` gives), a price what a cast
 * costs more, an earn how much more a reaction earns (an earn's `by` is a share: 0.1 is 10%) or, for a flat earn, whose votes count, a cushion only that it softens losses, a ride the share of a vote's price it pays its
 * author for a card another player casts there, a no-quote only that the post cannot be quoted, and a pierce that its character's next Move spends it. The card's summary
 * stands above them, under the Lens's tab bar, so a report never says again what the summary says the card does (a flat earn's or a cushion's size, what a pierce gets past). It is said only of a live gimmick: a spent one is the Lens's `ENDED_STATE`, and `now` only says "Ends" or "Ended" of the end (`endsWords`).
 */
export function gimmickWords(effect: GimmickEffect, ends: string | undefined, now: Date, nameOf: (key: string) => string = (key) => key): { readonly state: string; readonly ends?: string; readonly report?: string } {
  const finish = (state: string, report?: string) => ({ state, ...(ends !== undefined ? { ends: endsWords(ends, now.getTime()) } : {}), ...(report !== undefined ? { report } : {}) });
  if (effect.kind === 'price') return finish(`${list(effect.flavors.map(capital))} cards cost ${orbs(effect.add)} more here`);
  if (effect.kind === 'earn') {
    /* A flat earn pays a share of a vote for each vote it names, to any class: the heading is the short status, and the report says whose votes count, the one rule the card's summary above it leaves out. */
    return 'flat' in effect ? finish('Pays more for some reactions', 'It counts votes from players who first react while it is up.') : finish(`Earns ${Math.round(effect.by * 100)}% more from some reactions`);
  }
  /* A cushion's heading is the short status; how much it gives back is the card's summary, under the tab bar, and is not said again. */
  if (effect.kind === 'cushion') return finish('Softens losses from reactions');
  /* A no-quote stops a quote of its post while it is up; the heading says so and the end is the Lens's own line. */
  if (effect.kind === 'noQuote') return finish('Cannot be quoted');
  /* A ride pays the post's author, from the cards others cast on it: the heading is the short status, and the report says how much, from the effect's own share. */
  if (effect.kind === 'ride') return finish('Pays its author for votes here', `Each vote on a card another player casts here pays its author ${shareWords(effect.share)}.`);
  /* A pierce gets its character's next Move past the cards no rarer than its own rarity, and that Move spends it: the heading is the short status, what it gets past is the card's summary, and the report says only that the Move spends it. */
  if (effect.kind === 'pierce') return finish('Next Move slips past defenses', 'That Move uses it up.');
  /* A ward turns away a card that meets any one of its conditions, so it says every one, in the order the rules read them. When that is more than a heading may run, the heading is the short "some cards" and the whole list is the detail. */
  const away = [...(effect.upTo !== undefined ? [`cards up to ${effect.upTo}`] : []), ...(effect.flavors?.length ? [`${list(effect.flavors.map(capital))} cards`] : []), ...(effect.cards?.map(nameOf) ?? [])];
  const full = `Turns away ${away.length > 0 ? list(away) : 'some cards'}`;
  return full.split(/\s+/u).length <= STATUS_MAX_WORDS ? finish(full) : finish('Turns away some cards', `${full}.`);
}

/**
 * When a play beyond a post ends, as its Lens line says it: on its timer, in the reader's zone. It is "Ends Nov 7, 9:14 PM" while the end is ahead
 * of `now` (ms) and "Ended Nov 7, 9:14 PM" at it and after. `now` is required so that a caller cannot forget the tense: a line that says
 * "Ends" of a time already gone is a lie the reader can see.
 */
export const endsWords = (ends: string, now: number): string => `${Date.parse(ends) > now ? 'Ends' : 'Ended'} ${dayAndTime(ends)}`;

/** The way out of a card that keeps, once its time is up: the posts written while it was up keep what it did (`CardRules.keeps`), in the reader's zone. */
export const keptEndedWords = (ends: string, now: number): string => `${endsWords(ends, now)}. Posts written while it was up keep it.`;

/**
 * A caught play's note: what caught it, where the trap has been revealed (it always is, once it caught something). The card is spent unless the spring says
 * a player took it (`fate.taken`, the setter's character): a play caught before the face-down Moves, and one a staff catching set card caught, were spent.
 */
/** Where the card went is said only once the spring is read (`readCaughtFate`): `{ taken }` went to a player's hand, `{}` is spent; unread, nothing is claimed. */
export const caughtWords = (trap: string | null, fate?: { readonly taken?: string }): string =>
  `Caught by ${trap ? article(trap) : 'a trap'}. It did nothing${fate === undefined ? '' : `, and its card ${fate.taken ? `went to ${fate.taken}` : 'is spent'}`}.`;

/** The Lens's state for a play an admin ended: plain words, never in character. Its layer is off for everyone and nothing was refunded. */
export const endedWords = (): string => 'Ended by an admin';
/** The names `openedWords` says: the box's post's author and its giver, and the instance's own words for a card and for a gear by key (the engine names none); a function returns undefined for a key the instance no longer has, and `openedWords` says so in its place of the key. */
export interface OpenedNames {
  readonly author: string;
  readonly giver: string;
  readonly card: (key: string) => string | undefined;
  readonly gear: (key: string) => string | undefined;
}

/** The open Act's `why` for a gift whose card left the game while the box waited (open_gift, 0463): its words say the card had left, and claim no "went back", since nothing of it was written. */
export const CARD_GONE_WHY = 'that card has left the game';
/**
 * The Lens's state for a present its post's author opened (gear in the giftbox design, section 4): in the glass's plain voice, what the box held and how it came out, whichever it was: public from the open.
 * An open from before the Act named what was inside has no `opening`, and says only who opened it. No admin ended it, whatever the words.
 */
export function openedWords(opening?: Opening, names?: OpenedNames): string {
  if (!opening || !names) return 'Opened by the post\'s author';
  const by = `Opened by ${names.author}, ${dayAndTime(opening.at)}`;
  if ('gear' in opening.inside) return `${by}: it held ${names.gear(opening.inside.gear) ?? 'a piece of gear no longer in the game'}, given to ${names.author}.`;
  const card = names.card(opening.inside.card) ?? 'a card no longer in the game';
  if (opening.did === 'given') {
    /* A card given that was renamed while the box waited: what it held, and what the opener was given. A new card the instance cannot name is left out rather than guessed. */
    const became = opening.inside.became === undefined ? undefined : names.card(opening.inside.became);
    return `${by}: it held ${card}, given to ${names.author}${became === undefined ? '' : ` as ${became}`}.`;
  }
  if (opening.did === 'returned' && opening.why === CARD_GONE_WHY) return `${by}: it held ${card}, which had left the game.`;
  if (opening.did === 'returned') return `${by}: it held ${card}, which could not land${opening.why ? `: ${opening.why.replace(/\.$/u, '')}` : ''}. It went back to ${names.giver}.`;
  return `${by}: it held ${card}, played on this post.`;
}
/**
 * The Lens's words for a play whose first generation failed: it did not take, so its text never arrived and it is not in effect on the post.
 * Plain and true for every reader, in the glass's voice: it names no card and claims nothing about a hand or an Aura (a Mod Bot's play has none).
 */
export const UNTAKEN_STATE = 'Didn\'t take';
export const untakenWords = (): string => 'Didn\'t take. Its text never arrived, so it is not in effect on this post.';
/** The Lens's heading for a kind whose every play ran out of time (spent-marks design, section 3): plain words, the same for every card, so a spent gimmick, a ward or an effect that forgot its own end all read it. */
export const ENDED_STATE = 'Ended';
/** The state for a kind whose plays are all over, some ended by an admin and some not taken: true of both. */
export const OVER_STATE = 'Over';
/** The Lens's heading for a kind whose plays a trap caught: a short status, the same for every kind; what caught it is each play's note (`caughtWords`). */
export const CAUGHT_STATE = 'Caught, did nothing';

/**
 * The mark of a kind on the post a host sits in (Marks.tsx draws it): an effect whose words go inert sends focus here, where
 * the mark names the state and opens the cards on the post. The search is within the nearest post, and the kind is compared
 * as an attribute value, never spliced into a selector. A host in an ORIGIN box (`.kb-origin`, whose head holds the box's own strip beside its
 * content area) is shown in the box, not in the post the box may stand inside, so the nearest of the two is the one searched: the box's marks, and
 * none where it has none, never the opening post's.
 */
export function markOf(host: Element, kind: string): HTMLElement | null {
  const post = host.closest('.kb-origin, .kb-act');
  if (!post) return null;
  for (const mark of post.querySelectorAll<HTMLElement>('button.kb-mark[data-kb-card]')) {
    if (mark.getAttribute('data-kb-card') === kind) return mark;
  }
  return null;
}
