/** What a post reads of the thread it is in. */
import { createContext, useContext } from 'react';
import type { PronounSet } from '../../rules/pronouns.ts';
import type { Act, BoardName, Id, MoveNow, PageOrigin, Seen, ThreadSummary, Visit } from '../data/api.ts';
import type { Plays } from '../cards/plays.ts';
import type { PostbitPerson } from '../postbit/Postbit.tsx';
import type { Mine } from '../reactions/mine.ts';
import type { Polls } from '../polls/store.ts';
import type { Tallies } from './tallies.ts';

/** A post of the reader's own that a card's author veil shows under the stand-in: which of their characters wrote it, the veil's play and when it ends (`ThreadPage.veiled`). */
export interface Veiled { readonly character: Id; readonly play: Id; readonly endsAt: string }
/** A reply a play in force draws under a post: the play and the reply as an Act. */
export interface Under { readonly play: Id; readonly act: Act }

export interface ThreadContext {
  readonly thread: Id;
  readonly perPage: number;
  readonly summary: ThreadSummary;
  readonly tallies: Tallies;
  /** The polls on the posts on screen (polls/store.ts), as the page read and heard them. Absent where a post is drawn outside the thread screen (a story's lone post), which then draws none. */
  readonly polls?: Polls;
  /** The player's own reactions on the Acts on screen. */
  readonly mine: Mine;
  /** The card plays on the posts on screen, with what their effects keep (engine/ui/cards/plays.ts). */
  readonly plays: Plays;
  /**
   * The origin of a spun thread as the newest page read carried it (`ThreadPage.origin`): what the ORIGIN box draws from, with no read of its own. Absent where a post is drawn outside the thread
   * screen (a story's lone post); null where no page read has held the thread's first Act yet.
   */
  readonly origin?: PageOrigin | null;
  /** The ORIGIN box's own store of plays, which the thread screen gives the saved states and releases the page carried for the origin's plays. Absent outside the thread screen. */
  readonly originPlays?: Plays;
  /** The ORIGIN box's own store of polls, for a thread spun from a poll or a ballot: the page's origin parts and the origin thread's events go here, never into `polls`. Absent outside the thread screen. */
  readonly originPolls?: Polls;
  /** The post a reply is drawn under, by the reply's id, or undefined for a post of the thread's own: what a card that replies reads to leave itself off a reply. Stable; a reply is drawn only after it is known. A thread drawn with none has no replies. */
  readonly underOf?: (act: Id) => Id | undefined;
  /** An Act of this thread the screen holds, by its id: what a placement's line finds the give-up it rules on by, with no read. Stable. Absent outside the thread screen. */
  readonly heldAct?: (act: Id) => Act | undefined;
  /** The personas that passed over each post, oldest first, by the post's id: what the pages read and what was heard since (thread/seen.tsx). Absent outside the thread screen. */
  readonly seen?: ReadonlyMap<Id, readonly Seen[]>;
  /** Each post's latest visit, by the post's id, as the pages read carried it. */
  readonly visits?: ReadonlyMap<Id, Visit>;
  /** Each outcome post's visit, by the outcome post's id (a visit's `answers`): the post carries the visit's mark though the visited post may be on another page. */
  readonly answered?: ReadonlyMap<Id, Visit>;
  /** The author of the post each outcome post answers, by the outcome post's id: read with the page, whether or not the visited post is on it. */
  readonly authorOf?: ReadonlyMap<Id, Id | null>;
  /**
   * The reader's own veiled posts on the pages shown, by the post's id. A veiled post is drawn under the stand-in for everyone, its author's player included,
   * so only this says it is theirs: read it through `ownerOf`, never by comparing `act.character`. Absent where a post is drawn outside the thread screen (a story's lone post).
   */
  readonly veiled?: ReadonlyMap<Id, Veiled>;
  /** The moves the pages shown carry (`ThreadPage.moves`), by the move's id, with what a live end or keep has set: what a move's band and the strips of its end and keep draw from. Absent outside the thread screen. */
  readonly moves?: ReadonlyMap<Id, MoveNow>;
  /** The boards' names, which a move's sentence names its boards by. Absent outside the thread screen. */
  readonly boardNames?: readonly BoardName[];
  /** The debuted staff's public names (`staffNames`), which a nomination's sentence names its nominee by: undefined until read, and read only where the page holds a `nameSuccessor`. */
  readonly staffNames?: readonly { readonly staff: string; readonly name: string }[];
  /** The staff's names could not be read and are no longer asked for unless the channels join again: a nomination's sentence then names no one. */
  readonly staffUnread?: boolean;
  /** A character's name as the thread knows it, for a card tag's caster: "A character" where it could not be read, The System's for none. */
  readonly nameOf: (character: Id | null) => string;
  /** Whether a character is the stand-in a card's veil shows for a withheld author (office `anonymous`), as the thread knows it: false for none or one it could not read. An instance's effect reads it to tell a post still drawn under the stand-in from one that has its true character back. */
  readonly standIn?: (character: Id | null) => boolean;
  /** Whether a character is staff as the thread knows it (a public fact, the postbit's own): true for none (an Act with no character) and for a staff character, false for one it could not read. A present is refused on such a post before it is configured. */
  readonly staffOf?: (character: Id | null) => boolean;
  /** A character's square picture URL as the thread knows it (read with the same people as `nameOf`), null for none or an unknown character. */
  readonly faceOf: (character: Id | null) => string | null;
  /** A character's postbit as the thread holds it, or undefined for none or one not read (`know` reads it). What a post signed by a rewind's stand-in draws its byline from. */
  readonly personOf?: (character: Id | null) => PostbitPerson | undefined;
  /** A character's pronouns as the thread knows them (its profile, read with the page): copy about a visit's Mod takes the set of the character holding the office now. The engine's it/its where the character could not be read. */
  readonly pronounsOf: (character: Id | null) => PronounSet;
  /**
   * Read these characters so the thread can name them (a card tag's caster is named before it is drawn). A play the player
   * makes on a post is added after its caster is known, since a tag is not redrawn when a name arrives; a thread drawn
   * without it (a story) knows its names already.
   */
  readonly know?: (characters: readonly (Id | null)[]) => Promise<void>;
  /** Read these characters again, for what a play changed on their postbits as it landed (a heart's warn points, an unban's ban); a character the thread does not hold is left alone. */
  readonly knowAgain?: (characters: readonly (Id | null)[]) => Promise<void>;
  /** Read the thread's pages again and take what they say (a rewind's view that could not be read comes with its page's `rewinds`): the ORIGIN box asks it when its own read gave up. */
  readonly catchUp?: () => void;
  /** Reports which posts are in view, for mark_read. */
  readonly observer: IntersectionObserver | null;
  /** Put a quote of this Act in the reply box; null where the thread has no reply box (The System's board). */
  readonly quote: ((act: Act) => void) | null;
  /** An Act of this thread changed under the player's own hand (an edit): show it now. */
  readonly changed: (act: Act) => void;
}

export const ThreadCtx = createContext<ThreadContext | null>(null);
export function useThread(): ThreadContext {
  const c = useContext(ThreadCtx);
  if (!c) throw new Error('a post is rendered inside a thread');
  return c;
}

/**
 * The character of the reader's that wrote a post, where the post is a veiled one of theirs (the page is drawn under the stand-in), else the post's own character.
 * The three places that ask whether a post is the reader's read it: the Edit button, the reaction row's `theirs` and `EffectReader.author`.
 */
export const ownerOf = (veiled: ReadonlyMap<Id, Veiled> | undefined, act: Pick<Act, 'id' | 'character'>): Id | null => veiled?.get(act.id)?.character ?? act.character;

/** `ownerOf` for the thread the post is drawn in; the post's own character where it is drawn outside a thread (the ORIGIN box, a story's lone post). */
export function useOwnerOf(): (act: Pick<Act, 'id' | 'character'>) => Id | null {
  const veiled = useContext(ThreadCtx)?.veiled;
  return (act) => ownerOf(veiled, act);
}
