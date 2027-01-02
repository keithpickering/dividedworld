/**
 * What an instance gives the engine for each of its cards (`InstanceUi.cards`, one `CardUi` per
 * card key of the rules' `CardRules`): how a card draws on a post it was played on, its settings in
 * the play form, its rules in plain words, and its face. The engine's screens are written against
 * these and never name a card ("KayfaBB never knows which instance it runs"); a card the instance
 * gives no `CardUi` is played, paid for and shown as its tag on the post, and draws nothing more.
 *
 * A card's name, alignment, price and rules for where it lands are the rules' (engine/rules/cards.ts);
 * this is only what a screen draws.
 */
import type { ComponentType, ReactNode } from 'react';
import type { Quadrant, Settings } from '../../rules/types.ts';
import type { BeyondPost, CardRules, Gift, Reach } from '../../rules/cards.ts';
import type { Act, Answer, Donated, DriveGift, EffectState, Id, SurfaceAct, Tally, Wallet } from '../data/api.ts';
import type { CardFace } from './faces.ts';
import type { ReactionDeck } from '../reactions/deck.ts';
import type { CueGesture } from './cue-gestures.ts';

/**
 * A card played on a post, read from its card Act: the Act itself is the record, this is its payload
 * in the shape an effect wants (supabase/migrations/0016_cards_screens.sql writes it).
 */
/**
 * A post's covers for this reader (`CardUi.coversRow`; held by thread/cover.tsx, which re-exports it). `total` is the number of live covering plays on the post's own reach;
 * `shut` is how many are still shut for this reader, from `total` down to 0; `open` opens the outermost shut one (the latest play this reader has not opened). The page's memory alone.
 * It lives here, not in cover.tsx, since this file is compiled without JSX.
 */
export interface RowCover {
  readonly shut: number; readonly total: number; readonly open: () => void;
  /** Shuts every cover again, or with a play's id that one alone. */
  readonly encore: (play?: Id) => void;
}

/** What a card's `Cover` is given: this card's covering plays on the post that are still shut for this reader, latest (outermost) first, so `plays[0]` is the one to draw and `plays[1]`, if any, the next under it; the reader's state of all the post's covers; and the post. */
export interface CoverProps {
  readonly plays: readonly CardPlay[]; readonly cover: RowCover; readonly post: Id;
  /** The plays of this post the reader has released themselves from, on every device (`EffectProps.released`): a cover that ends in a release (Tune It Out's lock) is never drawn for a reader who has released it. */
  readonly released?: ReadonlySet<Id>;
  /**
   * Say that this cover is still taking its place in the row (`true`: the room it gives the row, the picture it makes of the post) or has (`false`), as `EffectProps.settling` does for an effect:
   * while it is busy the engine marks the post's content area `data-kb-settling`. Bound to this post and this card, stable for the pair; the engine clears it when the cover is gone (it is opened,
   * or the post stops wearing the play), so a cover that is opened while busy leaves nothing stuck. A cover that says busy must reach `false` on every path (a reader already released, reduced motion, a moment).
   */
  readonly settling: (busy: boolean) => void;
  /** Release the reader from a play for good, as `EffectProps.release` does, and show it at once. Given by the engine; absent only in a test that draws a cover alone. */
  readonly release?: EffectProps['release'];
  /** The post's reactions row, as logic, as `EffectProps.reactions` is: a press here is a press there. Given on a live post in its thread. Absent where the place has no reactions row (the ORIGIN box, the front door), in a moment, and for a cover from a rewind's picture. */
  readonly reactions?: ReactionDeck;
  /** Every other play drawn on the post now, for a cover that shows what the post wears: the board's, the thread's, the author's, then the post's own, each in the order `PostEffects` draws them. One from beyond the post carries its `reach`. This card's own plays and a card set face down are not in it; another card that covers the row is. A play that is over is not, except one of a card that keeps (`CardRules.keeps`) where it still falls on this post. A moment's are the moment's. */
  readonly wearing?: readonly CardPlay[];
  /**
   * True when the cover stands over a post shown in a moment (As it landed): it keeps and sends nothing of the reader's (its `release` refuses), and its sounds play as on a live post
   * (docs/plans/2026-11-16-playable-moments-design.md section 8). Absent on a live post.
   */
  readonly moment?: boolean;
}

/** What an open Act says of its box (gear in the giftbox design, section 4): `inside` is the card or the gear's key; `why` is the landing's refusal, for a card that went back. */
export interface Opening {
  readonly at: string;
  readonly by: Id;
  readonly did: 'landed' | 'returned' | 'given';
  /** `became` is only on a card given that was renamed while the box waited: `card` is the key it was wrapped as, `became` the key the opener was given. */
  readonly inside: { readonly card: string; readonly became?: string } | { readonly gear: string };
  readonly why: string | null;
}

export interface CardPlay {
  /** The play's Act: what a saved state, a release and a log line name it by. */
  readonly id: Id;
  /** The card's key. */
  readonly card: string;
  /** The stacking layer, from 1 (a play written before layers has none and is layer 1). Plays of one card on one post are ordered by it. */
  readonly layer: number;
  /** The character that played it. */
  readonly caster: Id | null;
  /** The caster's words, plain text, at most 200 characters; empty when they left none. */
  readonly message: string;
  /**
   * The card's own settings as the server kept them (Whoops!'s ink), with the server's seed in a
   * seeded card's: the same on every reader's screen, so every reader draws the same effect.
   */
  readonly config: Readonly<Record<string, unknown>>;
  readonly playedAt: string;
  /** The post it landed on. */
  readonly post: Id;
  /** A card set face down (a set Act): its `card` is the engine's own back (`CARD_BACK`), the same for every card, and names none. */
  readonly faceDown?: true;
  /**
   * A card back's end, as the server stored it when the card was set (the set Act's `endsAt`): it is over then, unless it sprang or was taken back first.
   * Null for a back read from a place that did not answer one; absent for a play that is no back. No screen works it out from the setting.
   */
  readonly endsAt?: string | null;
  /** A card back that sprang: the card it was and its spring, public from then. The back keeps its place among the marks. */
  readonly revealed?: { readonly card: string; readonly spring: Id; readonly at: string; /** The quadrant a ride back named, public once it has sprung (the spring's `quadrant`). */ readonly quadrant?: string; /** Where the spring locked a character out, when that lockout ends (the spring's `until`): the play is in force until then (`inForce`). */ readonly until?: string };
  /** A card back its setter took back into their hand (a `take_back` Act): ended then, and it names no card. */
  readonly takenBack?: { readonly at: string };
  /** A play a back laid when it sprang (a Move landing on a quote), by the spring that laid it: the Lens says who set it and what set it off. */
  readonly spring?: Id;
  /** A cast that rode a ride back, by the set whose spring it sprang: it landed as usual, took its layer and was caught by nothing. */
  readonly rode?: Id;
  /** When a play's effect starts where that is later than the play (a scored-as play's window opens at the next settlement); absent where it starts when it lands. */
  readonly starts?: string;
  /** A rewind play's point, an ISO time: the post is shown as it was then (the play's `rewind_at`). Its effect names the date. */
  readonly rewindAt?: string;
  /** A play a trap caught, by the set that caught it: it is spent and does nothing, so no effect is drawn for it. */
  readonly caught?: Id;
  /** An admin ended this play (a `card_end` Act names it): its layer is off for everyone, though the play and its layer number stay. */
  readonly reversed?: true;
  /** The post's author opened this present (an `open_gift` Act names it): the box is over, though no admin ended it and its giver's gift was tried then. Engine words say so (`openedWords`), never an admin's end's. */
  readonly opened?: true;
  /** Held only from a rewind's picture (`Plays.setRewinds`): the page sends every play in force, and left this one out, so it is over. How or when it ended may not be known. Cleared when a page of the plays in force sends it. */
  readonly gone?: true;
  /** What the open Act said of the box (`openingOf`): when and by whom it was opened, how it came out and what was inside, all public. Absent for an open from before the payload named `inside`; `opened` is true either way. */
  readonly opening?: Opening;
  /** A Gimmick a cutting card ended early (the Buzzkill): the cutting play and its card, public, marked by the store. Its layer is off like a reversed play's, and comes back when the cutting play is ended by an admin. */
  readonly cut?: { readonly by: Id; readonly card: string };
  /** On a cutting play itself: the Gimmick play it ended and that play's card, from its payload (`cut`). */
  readonly cuts?: { readonly play: Id; readonly card: string };
  /** The play's first generation failed, so it was refunded and is over (`Act.untaken`): not in force, never counted, though the play stays an Act the room can react to. */
  readonly untaken?: true;
  /** When a Use's effect ends, as the server wrote it when it landed; a play beyond a post's end, which it is drawn until. */
  readonly ends?: string;
  /**
   * A play beyond a post (0055_card_reach.sql): the reach it lands on and its target there (`on`: the character, the thread or the
   * board), where the screens draw its mark and its effect. Its `post` is the post its Act sits on (the postbit's post for a
   * character, the thread's first post), or empty for a board's, which sits on none.
   */
  readonly reach?: BeyondPost;
  readonly on?: Id;
  /** The drive this play belongs to (`CardRules.drive`): its opening play's id, from the play's own payload. Only a play of a drive card has one. */
  readonly drive?: Id;
  /** The key of the one the server drew at this play from the card's pool (`CardRules.draws`), from the play's own payload: a card with no draws has none. */
  readonly drawn?: string;
  /** The post's public reaction counts ({kind: count}) when the play landed, from the play's own payload (`tally`). Absent when a live totals veil withheld them, on a play beyond a post, and on plays that predate the tally (0481). */
  readonly tallyAt?: Readonly<Record<string, number>>;
  /** A play that is over the moment it lands (a heart): it keeps no `ends` and no effect, and the Lens says what it did. From the play's own payload (`instant: true`). */
  readonly instant?: true;
  /** The public name of the character a play on a character landed on, from its payload (`targetName`): what a discipline play's Lens words call its target. */
  readonly targetName?: string;
  /** The warn points a relief play took off, from its payload (`took`). */
  readonly took?: number;
  /** How many running bans an unban play lifted, from its payload (`lifted`'s length). */
  readonly lifted?: number;
  /** A play something has spent: a Take the Fall play a filing named (the thread page's `spent`), or a pierce play a cast named in `pierce.by`. */
  readonly spent?: true;
  /** A cast that got past a ward with a pierce (a Cheap Shot): the pierce play it spent, that play's card, and the Ward it got past where there was one, from the cast's own payload (`pierce`), public. */
  readonly pierce?: { readonly by: Id; readonly card: string; readonly ward?: string };
  /** A cast whose card was handed back by a play (a refund outcome): that play and its card, from the cast's own payload (`handedBack`), public. */
  readonly handedBack?: { readonly by: Id; readonly card: string };
  /** How many casts on this play's post name it in `handedBack`: set only where it is above zero, by `withHandedOut` where a post's plays are assembled. */
  readonly handedOut?: number;
}

/**
 * One drive of a card on a post (`CardRules.drive`), as its effect is given it: its plays in play order, when it closes (its latest play's
 * time plus the card's `lasts`), whether that is still ahead, what has been given (the total in hundredths and the count of gifts, which are
 * the same for every reader) and its latest gifts, newest first, with `more` saying the wall holds older ones (`EffectProps.moreGifts`).
 */
export interface Drive {
  /** The drive's id: its opening play's. */
  readonly id: Id;
  readonly plays: readonly CardPlay[];
  /** An ISO time. */
  readonly closes: string;
  readonly open: boolean;
  readonly total: number;
  readonly count: number;
  readonly gifts: readonly DriveGift[];
  readonly more: boolean;
}

/** A gift's answer (`EffectProps.give`): `balance` is null where the gift had landed before, and the whole answer null where the account left. */
export type Given = Answer<{ readonly act: Donated['act']; readonly balance: number | null }> | null;

/** What a drive's screen says of gifts that got no answer (engine/ui/cards/gifts.tsx). */
export interface GiftLines {
  /** Whose lines these are: a result the screen keeps goes with it. */
  readonly account: Id | null;
  /** A gift to the drive got no answer and nobody has learned what came of it: it can be pressed whatever the wallet or the close say. */
  readonly waiting: (drive: Id) => boolean;
  /** What the page found by asking on its own, until the next press. */
  readonly news: (drive: Id) => string | null;
  /** A new press: the news is over. */
  readonly clear: (drive: Id) => void;
  /** Say that a screen for the drive is drawn, and so can be told; returns how to say it went. */
  readonly draws: (drive: Id) => () => void;
}

/** Who the reader is to a post an effect wraps, on their own screen only (it is computed from the player's own characters, never sent). */
export interface EffectReader {
  /** One of the reader's characters wrote the post: an author is never held, and is the only one whose saved state is kept. */
  readonly author: boolean;
  /** One of the reader's characters played one of these plays: a caster is never held either. */
  readonly caster: boolean;
}

/** Where the post an effect wraps is drawn: in its thread, or in the ORIGIN box of a thread spun from it. */
export type EffectPlace = 'thread' | 'origin';

/**
 * One control a card puts on the kit's glass tiles (Kit.tsx, Task 2): at most two are drawn. The engine draws them, so every
 * card's controls share one floor of size, focus and labels; the card says only what each does.
 */
export type KitControl =
  /** Held down to act: `start` on pointer down or Space/Enter, `stop` on release, leave, cancel, key up and blur, and when the tile unmounts mid-hold. `stop` may be called without a `start` before it (a pointer leaving a tile that was never pressed), so it must be idempotent. */
  | { readonly kind: 'hold'; readonly label: string; readonly describe?: string; readonly start: () => void; readonly stop: () => void }
  | { readonly kind: 'press'; readonly label: string; readonly run: () => void }
  | { readonly kind: 'toggle'; readonly label: string; readonly on: boolean; readonly set: (on: boolean) => void }
  | { readonly kind: 'choose'; readonly label: string; readonly options: readonly { readonly value: string; readonly label: string }[]; readonly value: string; readonly choose: (value: string) => void }
  | { readonly kind: 'go'; readonly label: string; readonly to: string };

/**
 * What one card says about itself on one post, on this screen only (never saved or sent): the Lens and the marks are
 * drawn from it. An effect sets it as its state changes (`EffectProps.show`) and the engine draws a card with none from
 * `defaultView`.
 *
 * Each block of the Lens's words has one job (backfill-boards design, section 6; `lens-words.ts` checks what can be checked
 * from the words): the tab is the card's name; `state` is what the card is doing to this reader on this post now, a short
 * status, never a sentence and never how it ends; `ends` is the way out, present whenever the card holds the reader or
 * covers the post; a play's note is that play's own part only; and `report` is said only where there is more to say.
 */
export interface CardView {
  /** How far the effect has gone, 0 to 1, drawn as the mark's edge; null draws no edge. */
  readonly progress: number | null;
  /** What the card is doing to this reader on this post now, as a short status of at most 6 words ("41% washed for you", "Holding you on this post"): never a sentence, never how it ends. */
  readonly state: string;
  /** The way out, in plain words ("Ends when you press Break free."): present whenever the card holds the reader or covers the post, and said for any state that ends. */
  readonly ends?: string;
  /** The reader has something to do with this card on this post now: the mark's notch. */
  readonly yours: boolean;
  readonly controls: readonly KitControl[];
  /** A line about each play, by play: that play's own part only ("Layer 3 of 3, on top · 40% washed"), never the whole card's. */
  readonly notes: Readonly<Record<Id, string>>;
  /** A longer plain-words report for the Lens, only where the card has more to say than its status and its way out. */
  readonly report?: string;
}

/**
 * What a writing card's play has made for one version of its post, as its effect draws it: its finished text (`text`), a generation still
 * waiting for the version (`waiting`: the cursor typing nothing), one whose words are still landing (`text` with `waiting`: the words so
 * far, which only grow and are not the finished tail, so a reader of `text` checks `waiting` where that matters), or none (`failed`: the
 * generation failed and there is no earlier text to keep).
 * A play with no entry has nothing known yet, or nothing for the version drawn (History), and draws nothing. `resolveWritten` (written.ts).
 */
export type Written = { readonly text: string; readonly waiting?: true } | { readonly waiting: true } | { readonly failed: true };

/**
 * What a card that covers part of a post's words says of where it covers them ("An obstacle blocks only what it sits on"; docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md,
 * section 5). It is a model of the cover, never the engine's gate: the engine holds the press gate, the judging of the words, Tab and focus and the copy filter, and a card supplies only this.
 */
export interface Obscured {
  /** Covered now at this point (viewport px), for a press, a selection, a copy or a quote. Given a press's `timeStamp`, what that press itself opened is left out. */
  readonly at: (x: number, y: number, press?: number) => boolean;
  /**
   * Covered for Tab and a screen reader. Absent means `at`. A selection is judged by `at`, not this, unless `readingIsFasterAt` says this is `at` made faster.
   * What is open to `reading` must also be open to `at`: Tab and a screen reader never get through where a press cannot. The engine relies on it: a link open to `reading` is never judged for selection.
   */
  readonly reading?: (x: number, y: number) => boolean;
  /**
   * Set when `reading` is only a faster form of `at`, not a different judgment: it agrees with `at` but at a rare point (Whoops!'s `coversReading`, which trusts its cells away from a pen line's rim). The engine then judges the
   * words once, by `reading`, for a selection and a screen reader alike, as for a cover with no `reading`; a press is still asked of `at`. Unset, a `reading` is a different judgment (Hot Box's, the sweep alone), and the engine
   * judges a selection by `at` and Tab and a screen reader by `reading`.
   */
  readonly readingIsFasterAt?: true;
  /** Bumped when `reading` may have changed, so the engine judges the words again. */
  readonly version: number;
}

/*
 * The obstacle marker, `data-kb-obstacle`, beside what `EffectProps` carries: an effect puts it on the root of anything it draws over the forum that holds controls of its own (a menu, a dialog,
 * a panel), so the e2e accessibility passes (e2e/axe.ts) judge those on their own terms and the forum's without them.
 */

/** A piece a rewind brought back that stands outside the post's content area or over it. */
export interface BroughtPiece {
  readonly kind: 'bar' | 'cover' | 'fill' | 'view';
  /** An empty element over the whole piece and inside its edge. It takes no pointer. */
  readonly over: HTMLElement;
  /** An empty element in the piece's own line of words: after the post's number on a bar, in a view's title bar. Null on a cover and a fill. */
  readonly line: HTMLElement | null;
  /** For a bar, whether the row is shut behind it. True for every other kind. */
  readonly shut: boolean;
}

/**
 * What an effect is given. It wraps `children`, the post's words as they would be drawn without it,
 * and draws whatever it likes around them or over them; with several cards played on a post each
 * card's `Effect` wraps the one played before it, the latest outermost, so a card's `children`
 * already carry the earlier cards' effects. An effect that covers part of the words does not block them itself: it says where it covers with `obscure`, and the engine
 * holds the gate (the press, the reading and copying of the words, Tab) so every covering card follows the rule by construction.
 *
 * An effect that works on the post's own words (Autocorrect's strips) does not search the drawn page for them: it wraps
 * `children` in a `TextLayer` (engine/ui/bbcode/layers.tsx) with runs at offsets into the post's visible text
 * (engine/bbcode/visible.ts), the same offsets its rules read on the server, and the BBCode renderer inside draws them.
 *
 * An effect that draws a piece outside the words (a head, a sign, a splat) does not stack it with a z-index among the wraps, where a wrap above it
 * that starts a stacking context of its own (a `filter`, a `transform`) would trap it. It asks for a slot in one of the six bands of the content area
 * it stands in with `useBand(host, band, key)` (engine/ui/cards/effect-bands.ts; docs/plans/2026-12-18-effect-bands-design.md): `host` is a ref to an
 * element the effect renders, `band` is `ground`, `surface`, `thrown`, `air`, `reach` (what a reader catches or presses) or `screen` (bottom to top, the words between `ground` and `surface`),
 * and `key` names the play (`play`, `at`, and `piece` where one play draws two pieces in a band, `beneath` to lie lowest in the band), or is null for
 * no slot. The slot is null on the first render and arrives with the next; the effect portals its piece into it (`createPortal(piece, slot)`), and
 * events and context pass through the portal as through any child. Where the host is in no content area, or in a row's layer or cover, the slot is
 * made in the host element itself. Two effects asking the same band and key share one slot, and the engine drops it, and the layer with the last slot,
 * when the effect unmounts or its key goes null.
 *
 * A piece that hangs over the area's top border toward its right would stand on the post's marks. What the engine says about them is one custom property every element in the area inherits, `--kb-marks-reach`:
 * how many px in from the area's right edge the marks reach, 0 where there are none over it (engine/ui/cards/body.ts says what it holds and where it is not set). An effect reads it in its CSS and never
 * looks for the marks themselves.
 */
export interface EffectProps {
  /** The post, as every reader sees it now (its current words included). */
  readonly post: Act;
  /**
   * The BBCode source the screen draws for this post: the drawn version's body under a live rewind (`rewound.rewind.version`), the moment's version in a moment, a History row's own version there, and `post.currentPayload.body` otherwise. An effect that reads the words reads these, never `post`'s alone.
   * Given to every effect, for now; it will be narrowed to the cards that redraw the words (docs/plans/2026-11-28-slog-forms-plan.md).
   */
  readonly body?: string;
  /**
   * This card's plays on the post, ordered by layer, then by when they were played: one for most cards, up to the card's stack for the rest. A card named by another's
   * `CardUi.drawnBy` is also given that card's plays that fall on the post: they follow the card's own, and each carries its `reach` (a post's own plays carry none), which is how
   * an effect tells a lent play from its own. Its saved state and its release are in `states` and `released` with the card's own plays'.
   */
  readonly plays: readonly CardPlay[];
  /** What each play's effect has saved, by play: the post author's version, which every reader loads. A play that has saved none is absent. */
  readonly states: Readonly<Record<Id, EffectState>>;
  /** The plays the reader has released themselves from, on every device (their certification). Nothing here is ever broadcast or counted. */
  readonly released: ReadonlySet<Id>;
  /**
   * True while the post's words are redrawn by a card that redraws them (`CardUi.redraws`) for this reader: a live play of such a card is on the post and the reader has not released
   * themselves from it. An effect that draws something of its own beside the words (a note, a tail, a canvas, a starfield) draws its form for the redrawer to lend (`TextRun.plain`) and not
   * its own drawing; one that draws over the content area draws as on any post. Never given to a redrawing card's own effect. Read from the plays and the reader's releases alone, never from who owns anything.
   */
  readonly redrawn?: true;
  /**
   * What each play of a card that writes (`CardRules.writes`) has made for the version of the post drawn, by play (written.ts): the text
   * of the version drawn now (a failed regeneration keeps the tail it had: the text of the play's latest earlier version), or what is still
   * waiting. In still mode it is the drawn version's own rows alone, so a tail shows in full whatever `states` hold. Empty for any other card.
   * An effect draws a tail after the words by wrapping `children` (`<>{children}<Tail/></>`), its element marked `data-kb-tail`: the
   * engine draws the post's words inline before it (bbcode.css), so the last line of the words and the tail's first characters share a line.
   */
  readonly written: ReadonlyMap<Id, Written>;
  /** The version of the post `written` is for (the post's Act, or the edit that made it), where it is known: what an author's save of a version names. */
  readonly version?: Id;
  readonly reader: EffectReader;
  /**
   * The post's current public reaction counts, as this reader's Reactions row has them (kind to count); null where they are withheld from this reader (a blind play stands and the reader is
   * neither the author's player nor a caster: `totalsWithheld`), where this place has none (a moment, History, the front door), and always for a card that does not set `CardUi.readsTally`. It follows the thread's tallies as they grow.
   */
  readonly tally: Tally | null;
  /**
   * The post's local reaction kinds (the kinds cards added to this one post, each with its quadrant: `localKindsOf` over the post's plays, as the reactions row has them), which a card that
   * reads `tally` needs to know what a counted kind is, since `plays` holds only this card's. Given only to a card with `CardUi.readsTally`, on a live post; absent elsewhere (a moment, History).
   */
  readonly localKinds?: readonly LocalKind[];
  readonly place: EffectPlace;
  /**
   * Which reach these plays are on (the card mechanic's design, section 7): the post's own, or one above it (its board, its thread,
   * its author) whose effect falls on every post there. An effect beyond a post saves no state: its plays have no post author.
   */
  readonly reach: Reach;
  /**
   * The pieces a live rewind brought back outside the content area or over it, at most one of each kind and never both a cover and a fill (brought.ts). Given to the effect of the card whose play is the rewind
   * drawn, live on a post. Absent for every other effect. Empty where the rewind brought back no such card, where it has no picture and while the present is shown. The same
   * array for as long as its pieces are the same.
   */
  readonly brought?: readonly BroughtPiece[];
  /**
   * Every play handed has worn off, and falls on this post because the post was written while it was up (`CardRules.keeps`). An effect may draw what such a play left behind rather than
   * the play going off. Absent for a live play, a play on the post itself and a moment.
   */
  readonly kept?: true;
  /**
   * Say what this card's state is on this post, for its mark and the Lens, or clear it with null. Bound to this post and
   * this card by the engine; an effect says it as often as its state changes, and equal views cost nothing. The engine clears
   * it when the effect is gone. Call it from a passive effect (`useEffect`): a moment's effect and the live effect it replaces say their views on one key, and the order that holds (the live one clears, then the moment's says its own) is that of passive effects' cleanup and mount.
   */
  readonly show: (view: CardView | null) => void;
  /**
   * Say what this card covers of the post's words, as `show` says its view: a cover (`Obscured`), or null when it covers nothing. Bound to this post and this card by the engine, stable for the pair;
   * say it again with a new cover when `version` changes. The engine clears it when the effect is gone. Call it from a passive effect (`useEffect`).
   */
  readonly obscure: (cover: Obscured | null) => void;
  /**
   * Say that this effect is still moving the post's layout or its words (`true`), or has stopped (`false`): the room it is still making, a canvas not yet given its first size, a physics body
   * not yet asleep, an unfold, a first draw, a cover not yet in its place. While any card on the post says busy, the engine marks the post's content area `data-kb-settling`, which the tests
   * wait on (e2e/settled.ts) instead of guessing a pause. A decoration that loops for as long as it is up (smoke drifting, a ring pulsing) says not busy once its layout is final; a timed
   * life that ends on its own, like a puff, is not settling. Bound to this post and this card by the engine, stable for the pair, so an effect may list it in its dependencies; the engine
   * clears it when the effect is gone. An effect that says busy must reach `false` on every path (a cover that shuts, reduced motion, a moment), or the tests that wait on it time out.
   * Call it from a passive effect (`useEffect`). Saying it re-renders nothing.
   */
  readonly settling: (busy: boolean) => void;
  /**
   * The reader carried out this card's call to action (its cue's gesture: docs/plans/2026-12-11-effect-cues-design.md, section 5). Call it once per mount, from
   * the gesture itself and never on sight, and never in a moment or a still. It ends the card's cue and counts toward the lesson. Bound to this card on this page,
   * stable for the pair; a no-op where the card has no cue, in a moment and in a still.
   */
  readonly followed: () => void;
  /**
   * Say that this effect holds the reader's screen (a takeover's full-screen view) or lets it go. No tip is shown over a held screen
   * (engine/ui/tips/store.ts); the engine clears it when the effect is gone.
   */
  readonly holdScreen: (held: boolean) => void;
  /**
   * Given only to a takeover drawn from a live rewind's picture; absent for every other effect. The card says where its full-screen panel is while it is up, and null when it is not (as soon as the panel begins to leave): `over` is an empty element over the whole panel and
   * inside its edge, `line` one in its title bar (null where it has no line of words), both taking no pointer. The engine hands them to the effect that rewinds as the `view` piece of `brought`. Stable for the card on the post.
   */
  readonly panel?: (at: { readonly over: HTMLElement; readonly line: HTMLElement | null } | null) => void;
  /**
   * Null on a live post. In a play's moment, the moment's time as an epoch (`at`): the clock the effect judges everything by, which does not
   * advance. The effect starts from `states`, `post` and `plays` as given and runs as it runs live. `reader` is nobody. `save`, `release`,
   * `give` and a surface's `draw` and `wash` refuse without asking, `followed` and `holdScreen` do nothing, `marks` is null, and `fold`, `kept`
   * and `wallet` are absent or null. A takeover drawn from a live rewind's picture is the exception (docs/plans/2026-12-23-rewind-tape-plan.md, Task 3): it holds the reader as on the post, so its `reader` is who they are, its `marks` are the post's, its
   * `holdScreen` and `release` work, and it is given `panel`; its `save` still refuses. A wall or a drive whose layer holds what it was then (`PlayMoment.layers[].past`, a rewind's picture) is handed it as `surface` or a closed `drives`; where the layer holds none, the card is not drawn. Nothing the reader does is saved or sent. The same object for the same `at`, so an effect may
   * list it in its dependencies (docs/plans/2026-11-16-playable-moments-design.md, sections 2 and 3).
   */
  readonly moment: { readonly at: number } | null;
  /**
   * Given only to the effect of a card with `CardUi.entrance`, while the post's landing run is one of its plays and the run's phase is `covered` or `opened`; absent at every other time. `opened` is the card's beat:
   * the engine's landing has ended and nothing of it is drawn. An effect starts its arrival on the change to `opened`; it may run on after the prop is gone (the run ends, `landing` is absent, the arrival is still
   * drawing); and with motion off no phase is ever seen, so an effect shows its arrival's end state without it. An effect that is covered when its `opened` beat comes is given no `landing` then, and is given that beat once it is uncovered, one play at a time in play order; a fold's (`CardUi.foldsRow`) never waits.
   */
  readonly landing?: { readonly play: Id; readonly phase: 'covered' | 'opened' };
  /**
   * While true, no landing starts on this post (landings.ts `hold`): an effect whose own arrival is running, or that is playing what a landed card did to it (a kick on a Kick Me sign), holds the post's next landing back until it has ended. Stable for the card on the post, and released when the
   * effect unmounts. An entrance effect holds in the same commit it sees `opened` (as a layout effect or the render's own call), so the next owed play does not start in between. In a moment and in History it does nothing.
   */
  readonly holdLandings: (held: boolean) => void;
  /**
   * True only on a History version row (`VersionEffects`), where a writing card draws its tail whole, from the drawn version's own rows alone
   * and whatever `states` hold, and takes no input. False in a moment and on every live post.
   */
  readonly still: boolean;
  /**
   * The post's row, for this reader: whether it is open, and the press that changes it. Given only to a card with `CardUi.foldsRow`, on its post's own reach, and wherever a post is
   * drawn with a row (a thread's post, the ORIGIN box, the front door, a moment): absent where a post has no row (History, the rewind's Present, Stick Around's lifted view), where no card folds and the effect draws its children alone. `moves` is whether a change of `open` runs the
   * row's motion (the feel is not Off and the browser can animate): an effect that times something to the row's motion, a sound or a jolt, reads it at the press.
   */
  readonly fold?: { readonly open: boolean; readonly toggle: () => void; readonly moves: boolean };
  /**
   * The post's covers, for this reader: how many of the post's live covering plays are still shut, and the presses that open one or shut them all again. Given only to
   * a card with `CardUi.coversRow`, on its post's own reach, and wherever a post is drawn with a row (a thread's post, the ORIGIN box, the front door, a moment): absent where a post has no row (History, the rewind's Present, Stick Around's lifted view), where no card draws a cover and the effect draws its children alone.
   */
  readonly cover?: RowCover;
  /**
   * The post's reactions row, as logic: the chips, the reader's own and pending kinds, `press` (the row's grace and undo) and the picker (`picker.open(anchor, true)` offers only kinds not yet on the post).
   * Given only to a card with `CardUi.drawsReactions`, on its post's own reach, in a thread's post and in the ORIGIN box; the row itself draws one line instead of tiles while the card is live.
   * Absent in a moment and History.
   */
  readonly reactions?: ReactionDeck;
  /** True while any cover over this post is shut for this reader (`CoveredCtx`): an effect that starts on sight waits until it is false. Given to every effect, in a moment too, from the moment's own row. */
  readonly covered: boolean;
  /** The post's marks, drawn where the card's effect puts them (a takeover's only, live or drawn from a rewind's picture; null for every other card and in a moment). */
  readonly marks: ReactNode;
  /**
   * Save a play's state, as the post's author (the server refuses anyone else, and so does this,
   * without asking); the screen shows what is saved at once and every other reader hears of it.
   * Bounded and checked by the card's rules (`CardRules.validateState`), whose refusal comes back in its words.
   */
  readonly save: (play: Id, state: Readonly<Record<string, unknown>>) => Promise<Answer<{ readonly play: Id; readonly savedAt: string }>>;
  /**
   * Release the reader from a play's effect for good (Stick Around's certification), and show it at once. A takeover drawn from a live rewind's picture lets the reader go for the rest of the rewind: `released` holds the play at once, kept by the page, and once every takeover
   * of the picture is let go of, the rewind's own play is released (release.ts `useRewoundRelease`); the answer is the server's refusal where it gives one, and the play is not let go of then.
   */
  readonly release: (play: Id) => Promise<Answer<{ readonly play: Id; readonly releasedAt: string }>>;
  /** A character's name as the screen the post is drawn on knows it, for a card that names a play's caster ("top: Spritey's yellow"). */
  readonly nameOf: (character: Id | null) => string;
  /** Each drive of this card on this post, in play order: only a card with `CardRules.drive` is given any (undefined for every other). */
  readonly drives?: readonly Drive[];
  /**
   * Give `amount` (hundredths) to a drive, as the reader's character at the HUD: the gift's Act and the giver's own balance, or the
   * refusal in the database's words (a closed drive, an amount not offered, a short wallet). A gift the answer carries is shown at once and
   * counted once, however it also arrives on the thread's channel. Refuses without asking in a moment and on a sample page. A press with no
   * answer is asked after before anything more is sent (useOnce), so one that had landed answers as given, with no balance, since the one it
   * answered with is old; null where the account left, and then nothing is said.
   */
  readonly give: (drive: Id, amount: number) => Promise<Given>;
  /** What came of gifts that got no answer, for the screen that draws a drive; none in a moment or on a sample page. */
  readonly giftLines?: GiftLines;
  /** Read the next page of a drive's wall, after the oldest gift shown, and append it. A failed read leaves the wall as it was. */
  readonly moreGifts: (drive: Id) => Promise<void>;
  /** The reader's own settled wallet, from the header's store (null before it is known): a give button short of Aura is the reader's own fact. */
  readonly wallet: Wallet | null;
  /**
   * The surface of this card's play on the post, for a card with `CardRules.surface`; undefined for every other card. In a moment it is the wall as it was then, where the layer holds it (`PlayMoment.layers[].past`).
   * Any character may add to it (`draw`) and the post's own character takes ink off (`wash`); both refuse without asking in a moment and on a sample page.
   */
  readonly surface?: {
    /** The cells the layer covers now, of the grid's 10,000 (from the page's read, then the channel's). */
    readonly covered: number;
    /** The most cells it may cover: the card's limit (`CardRules.surface.limitKey`) as cells. */
    readonly most: number;
    /** The live draws and washes, oldest first; null until read (fetched near the viewport). */
    readonly acts: readonly SurfaceAct[] | null;
    /** Ask for `acts`: read once, and again each time the surface changes after. A page of many walls reads only the walls that ask. */
    near(): void;
    /**
     * `says` is what the player made, as plain data, with nothing measured off the screen (as `ComposeProps.hold`'s): after a drawing got no answer it tells the same one pressed again from
     * another, so a turned phone does not make it a second one. Without it `input` is compared.
     */
    draw(play: Id, as: Id, input: unknown, says?: unknown): Promise<Answer<SurfaceAct>>;
    /** What draw mode shows while a drawing on this wall got no answer and nothing is known of it yet; null or absent otherwise. */
    readonly line?: string | null;
    /** As the post's character; refused for anyone else. */
    wash(play: Id, input: unknown): Promise<Answer<SurfaceAct>>;
  };
  /**
   * The post's ink registry, so two cards that hold ink on one post share it: each effect that holds ink `claim`s a hit test (client px) and
   * starts a stroke only where `topAt` is true, which it is for the outermost claimant whose hit test is true at that point. A press on an
   * outer card's ink works that card, and a press beside it falls through to the card beneath.
   */
  readonly ink: {
    /** Register a hit test; the answer takes it back. */
    claim(hit: (x: number, y: number) => boolean): () => void;
    /** Whether this effect is the outermost claimant whose hit test is true at the point. */
    topAt(x: number, y: number): boolean;
  };
  readonly children: ReactNode;
}

/** What the play form gives a card's own settings: its current value, and where to put the next. */
export interface ConfigFormProps {
  /** The settings as they stand; undefined before the player has touched them (the card's rules give the default). */
  readonly config: Readonly<Record<string, unknown>> | undefined;
  readonly onChange: (config: Readonly<Record<string, unknown>>) => void;
  /** The post it will land on, for a setting that depends on it. */
  readonly post: Act;
  /** Unique on the page, to hang the form's labels on. */
  readonly id: string;
  /** Every card of the instance that is cast on a post, as its face draws it (not only the player's hand), for a setting that names one (a set card that waits for a card). */
  readonly castable?: readonly CardFace[];
  /**
   * Whether this play is a set face down: `'will'` when it is, `'can'` when the player may still choose it (the play now is chosen), `'no'`
   * when the card cannot be set on this post. Undefined where the host does not say, which a form reads as it did before. For a note that
   * speaks of a back (Laugh Track's "waits for this phrase"), which Laugh Track says only for `'will'`: not while the play is still chosen as played now (`'can'`), and not where no back can happen. The engine says what is true; what a card does with `'can'` is the card's.
   */
  readonly faceDown?: 'no' | 'can' | 'will';
  /** The live Gimmicks on the target up to the card's `cuts.upTo`, oldest first, for a card that cuts (`CardRules.cuts`); undefined for any other card. */
  readonly gimmicks?: readonly { readonly play: Id; readonly card: string; readonly caster: Id; readonly ends?: string }[];
  /**
   * For a card that wraps another (`CardRules.wraps`, design 1.4) and no other: the cards of the player's hand (`hand`, in the hand's order, every one, for the form to narrow with the engine's `giftChoices`),
   * the caller's free gear (`wardrobe`: the list, or `'reading'` until the read answers and `'failed'` when it did not, so a form never says "none free" of a wardrobe it has not seen), the gift chosen so far (a card to spring or to give, or a gear), and where to put the next choice (null takes it back). The form sends the chosen gift to `playCard` as its own argument, never inside the card's
   * `config`, adds the play price on this post of a card sprung (a card given or a gear carries none) to what is paid now and names it in the cost, and waits while none is chosen or the gift's own rules refuse it (`giftProblem`, and `gearNotFreeWords` for a gear, said in the cost's status).
   */
  readonly wrap?: {
    readonly hand: readonly CardRules[];
    /**
     * The caller's own gear a present may hold: each item with its free copies (held, less those any of the account's masks wear), only those with a copy free. `'reading'` while the read is out (and again if the account changes), `'failed'`
     * when it was refused or never answered: neither says that no gear is free, and the form names no copy as taken while it is either.
     */
    readonly wardrobe: readonly { readonly gear: string; readonly free: number }[] | 'reading' | 'failed';
    /** Whether the caller holds any gear at all, free or worn, so a form that lists only the free can say why it lists none ("Gear your masks wear can't be wrapped"). False while the read is out or after it failed. Absent is false. */
    readonly heldGear?: boolean;
    readonly gift: Gift | null;
    readonly onGift: (gift: Gift | null) => void;
  };
}

/** A smaller copy of a raster art: its URL, as the bundler resolved it, and its width in px (docs/plans/2026-12-19-art-copies-design.md, 2.5). */
export interface ArtCopy {
  readonly src: string;
  readonly width: number;
}

/**
 * A card's face, as data: a color and an image, which the Vending Machine's slot, the hand's card and
 * the play form draw. It is the instance's art, the one place a card's color is written, so a screen
 * never names one (tools/check-ui-tokens.mjs).
 */
export interface CardArt {
  /** The card's color, for its border, its glow and its fill: any CSS color. */
  readonly color: string;
  /** The ink set on `color`, readable on it. */
  readonly ink: string;
  /**
   * The card's art, a URL the bundler resolved: an SVG on the 540 by 840 canvas (TEMPLATE.canvas), or a WebP image of 1080 by 1680
   * (specs/card-art.md). It is decoration: the card's name and rules say the rest.
   */
  readonly canvas: string;
  /** Smaller copies of a raster `canvas`, so a screen draws it from the smallest that covers the card's width (art-sources.ts). An SVG has none. */
  readonly canvasSet?: readonly ArtCopy[];
  /** The mark: a square SVG drawn to read at 18px, a URL the bundler resolved. */
  readonly mark: string;
  /** Who made the art, from its manifest, said on the sheet's foot line: "Art · <credit>". */
  readonly credit: string;
  /** One short line for the face of a small card, such as the hand's ("Hold a reader on a post."); none draws the name alone. */
  readonly tagline?: string;
}

/** A pack's art: a card's, where the canvas is foil the engine crimps and prints on, or a picture of the whole pack on a transparent ground (specs/card-art.md). */
export interface PackArtLook extends Omit<CardArt, 'canvas'> {
  readonly canvas?: string;
  /** The whole pack, 1080 by 1680 on a transparent ground: its outline is the pack's, and the engine prints only the count on it. */
  readonly picture?: string;
  /** Smaller copies of `picture`, as `canvasSet` is of a canvas. */
  readonly pictureSet?: readonly ArtCopy[];
  /** The picture's relief, 540 by 840: which way the film faces, for the page's light. Only with `picture`. */
  readonly relief?: string;
}

/**
 * A card whose play is made on the post itself (`CardUi.Compose`): mounted in the post's effect slot, innermost, where the card draws what it
 * plays. The engine knows nothing of what is drawn; it says when to open, lands the play and holds the ways out.
 */
export interface ComposeProps {
  readonly post: Act;
  /**
   * The box of the post's words and any tail a card that writes draws after them (`under`) as the slot measures it, in client px,
   * with no layer's chrome in it; null before it is measured. A card whose drawing must match its effect's box (shares of the
   * content area, which can be far taller than a one-line post's words) measures the content area itself
   * (`bodyOf(under)`, engine/ui/cards/body.ts) and takes this only as a fallback.
   */
  readonly box: { readonly w: number; readonly h: number } | null;
  /**
   * The element directly around the post's words and any tail a card that writes draws after them (that card's effect is drawn inside
   * it), inside every other card's layer on the post: a card portals a preview into it to draw beneath the layers (a splat that will
   * cover what is drawn). It is the same element for as long as the compose is open, whatever lands on the post; null where the page
   * has no document.
   */
  readonly under: HTMLElement | null;
  /**
   * Land the play: `first` is the card's first draw, `config` its configuration. The answer is the play's or its refusal in the database's
   * words; on a refusal the compose stays mounted and the card shows it. On success the compose is closed.
   */
  submit(config: unknown, first: unknown): Promise<Answer<unknown>>;
  /** Leave, asking first when `hold` says work is held (Esc and the armed card pressed again do the same). */
  cancel(): void;
  /**
   * Say whether the card holds work that leaving would lose. `ask` is the question put before any way out, in the card's own words
   * ("Leave without tagging? Your drawing isn't saved."), or null when nothing is held. While one is held the browser asks too before the page is left.
   * `says` is what the player made, as plain data: after a play got no answer, the engine compares it to what that play carried, to tell the same work
   * pressed again from work changed since. All the player chose, the configuration too, and nothing measured from the screen. Without it `submit`'s
   * `config` and `first` are compared.
   */
  hold(ask: string | null, says?: unknown): void;
  /** What the engine has to say of an earlier play that got no answer: shown where a refusal is, until it is null again. */
  readonly line?: string | null;
  /** Why the post takes no more of this card, once an earlier play is known to have landed: the button that plays is off and says it, and Cancel stays. Null while it can be played. */
  readonly shut?: string | null;
  /**
   * Say the card's screen is on the page: whatever it sets over the window's edges (a dock) is mounted and has set the root's scroll padding. The engine then brings the
   * post's body clear of it (clear.ts). A card whose screen is mounted in the commit that opens it need not call this, the engine measures once after that commit; one
   * that loads late (a lazy chunk) must, or the post is measured before anything covers it and left behind the dock. Calling it again is harmless.
   */
  ready(): void;
  readonly children: ReactNode;
}

export interface CardUi {
  /** The rules' `CardRules.key`. */
  readonly key: string;
  /**
   * Draws the card's effect on the post it was played on, wherever the post is drawn. A card without
   * one draws nothing beside its tag on the post. It must draw its `children` (the post's words),
   * or the post is gone. Never given a quote, which holds a post's words and is no post.
   */
  readonly Effect?: ComponentType<EffectProps>;
  /**
   * The ink of a play's tag where the card chooses it (Whoops!'s top layer takes the ink it splatted),
   * given the play and all of this card's plays on its post in play order: a `#rrggbb` hex or an opaque
   * `rgb()`, drawn as the tag's border and glow on the same glass, the text unchanged, and lifted toward
   * white where it is too dark to read there (`glassInk`, ink.ts). A play it gives none, or a color the
   * engine cannot read, keeps the tag its alignment draws.
   */
  readonly tag?: (play: CardPlay, plays: readonly CardPlay[]) => string | undefined;
  /** The card's own settings in the play form, when it has any (Whoops!'s ink). A card with none gives none. */
  readonly ConfigForm?: ComponentType<ConfigFormProps>;
  /**
   * What the play form calls the part of a play's price that depends on the post it lands on
   * ("Long post, +0.25 per 500 characters"), true to the settings the instance runs; the form says
   * "This post" where a card gives none. The amount is the rules' (`playPrice`), never this line's.
   */
  readonly surcharge?: (settings: Settings) => string;
  /**
   * The face line: the card in one or two sentences, standing alone, numbers included, for the face of a large card (the hand's sheet), under
   * the hand and as the Lens's line under the tab bar. It must work without the info screen's table, so it carries the numbers; a function of the
   * settings reads them from there. At most 120 characters (`FACE_LINE_MOST`; over 85 it is set smaller on the sheet, `FACE_LINE_ROOMY`), and
   * `instanceUiProblems` holds every card to it. Written so any reader can read it, with no "you" or "your".
   */
  readonly summary: string | ((settings: Settings) => string);
  /** The card's effect in the owner's words: what it does, with every number read from its rules or the settings. The card dialog's `Effect` text and the hand's read-out. Out of character: plain and honest. */
  readonly effect: (settings: Settings) => string;
  readonly landsOn?: string;
  readonly lasts?: (settings: Settings) => string;
  readonly max?: string;
  readonly extra?: (settings: Settings) => string;
  /** A sentence the face-down explanation adds for a Move that waits for words when set, or whose settings are fixed when set (`CardRules.setAs`). */
  readonly setNote?: string;
  /**
   * The effect covers the post (the reader cannot read it as it stands), so the Lens leads with the card's controls. A moment never draws it, and so never holds anyone; a live rewind's picture does (docs/plans/2026-12-23-rewind-tape-plan.md, Task 3), so a
   * takeover holds under a rewind as on the post: it says where its panel is (`EffectProps.panel`), and `release` there lets the reader go for the rest of the rewind.
   */
  readonly takeover?: boolean;
  /**
   * The keys of the instance's sounds (`InstanceUi.sounds`) this card's effect may play. The engine warms them when a post wearing the card is drawn, so they are ready
   * before the effect asks (docs/plans/2026-11-17-sound-preload-design.md).
   */
  readonly sounds?: readonly string[];
  /**
   * A live play of this card on a post folds the post's whole row behind a bar the engine draws (thread/fold.tsx). The card's effect is given `fold` wherever a post is drawn with a row (a thread's post, the ORIGIN box,
   * the front door, a moment), and, where a post has no row (History, the rewind's Present, Stick Around's lifted view), folds nothing: the effect draws its children alone (`EffectProps.fold` is absent). It must have an `Effect` and must not be a `takeover` (`instanceUiProblems`).
   */
  readonly foldsRow?: true;
  /**
   * The card draws the post's reactions itself (design, section 1.3): while a live play of it is on a post, the post's row draws no tiles, only one line saying they are loose, and the
   * card's `Effect` is given `EffectProps.reactions`. On the post's own author's screen the deck is plain: no press, no picker. `nestOrder` nests its effect outside every card but
   * a takeover and a row's layer, as the row is outside every effect's words, and what it draws to be pressed carries `data-kb-over-ink`, as the row does.
   */
  readonly drawsReactions?: true;
  /**
   * The card's effect reads the post's reaction counts (`EffectProps.tally`) and the post's local kinds (`EffectProps.localKinds`). Only such an effect is woken when a reaction lands on its post;
   * every other card's effect is given `tally: null` and never subscribes, so a reaction does not redraw an effect that does not read it.
   */
  readonly readsTally?: true;
  /**
   * A live play of this card on a post covers the post's whole row wherever a post is drawn with one (a thread's post, the ORIGIN box, the front door, a moment); the engine mounts `Cover` over the row and holds the reader's state (thread/cover.tsx);
   * where a post has no row (History, the rewind's Present, Stick Around's lifted view) nothing is covered: the card's `Effect` draws its children alone. It must have both `Cover` and `Effect`, must not be a `takeover` and must not also set
   * `foldsRow` (`instanceUiProblems`).
   */
  readonly coversRow?: true;
  /**
   * A live play of this card on a post draws the card's `Effect` over the post's whole row (`div.kb-row-layer`, inside the row's grid as `kb-row-cover` is) instead of
   * around the words, wherever a post is drawn with a row (a thread's post, the ORIGIN box, the front door, a moment); where a post has no row (the rewind's Present, Stick Around's lifted view) it draws around the words, filling the content area. It makes nothing
   * inert, and the effect is given `covered` while a cover ranked outside it in `InstanceUi.rowOrder` is shut. A card is never both `coversRow` and `fillsRow`
   * (`rowOrderProblems`).
   */
  readonly fillsRow?: true;
  /**
   * The card's effect is drawn past the row's edge on purpose, so its row layer (`fillsRow`) or cover (`coversRow`) is not cut to the row's corners (`data-kb-leaves`, fold.css), and the card draws its own edge. It means nothing on a card
   * that neither covers nor fills the row, and `rowOrderProblems` refuses it there.
   */
  readonly leavesRow?: true;
  /**
   * Whether this card's `Effect` is still drawn for a play of it that has been opened (`CardPlay.opened`) on this reader's screen: the author who opened a box sees what became of it, in the effect, though the box
   * itself is over. The engine asks for each opened play of the card on a post; the effect keeps its own memory of what it was asked to show, per backend (`api`) and account.
   */
  readonly lingers?: (api: object, account: Id | null, play: CardPlay) => boolean;
  /**
   * What the engine mounts over a post's row while a play of this card is shut for this reader (`coversRow`); it is given the post's covering plays and the reader's state.
   * While another card's cover is shut over this one, the engine may have this one on the page under it, shut and `inert`, so that the outer cover can show it or part onto it: `useCovered()` is
   * true for it then, and it stands at rest, makes no sound and starts nothing until it is false. It is the same mounted `Cover` once the outer one is gone.
   */
  readonly Cover?: ComponentType<CoverProps>;
  /**
   * `nestOrder` nests this card's effect (a layer other cards' ink lies on) inside every card without it, whatever its play
   * order, and outside only the cards that write (whose tail stays next to the words); among several, play order holds. A
   * takeover is still outermost.
   */
  readonly beneath?: true;
  /**
   * The card's `Effect` covers some of the post's words (a splat, a strip of tape) while a play of it is live. Its code is what says where (`EffectProps.obscure`), so the engine reads this only when that code cannot be loaded:
   * the post then stays covered, with a way to reload, and the words are not shown bare (unloaded.tsx). A card that is a `takeover`, `fillsRow` or `redraws` covers them by that and does not say it again; one that
   * `coversRow` or `foldsRow` is covered by its `Cover` or the engine's bar. A card whose effect hides no word leaves it out, and is simply not drawn.
   */
  readonly coversWords?: true;
  /**
   * This card redraws the post's words in its own medium (a terminal that types them out): `nestOrder` nests its effect innermost of all, inside even the cards that write, so every other
   * effect on the post is mounted around it whatever the play order, and each of them is given `EffectProps.redrawn` while a play of it is live for the reader. It must have an `Effect`, must
   * not be a `takeover`, `coversRow`, `fillsRow` or `foldsRow`, and its rules must not `writes` (`instanceUiProblems`). Only its plays on the post's own reach count.
   */
  readonly redraws?: true;
  /**
   * This card draws no effect of its own: its plays that fall on a post are handed to the named card's `Effect` on that post, after that card's own plays (`PostEffects`).
   * The named card must have an `Effect`, this card must have none, and the named card must not itself name another (`instanceUiProblems`).
   */
  readonly drawnBy?: string;
  /**
   * The card draws its own arrival. Its effect is given `EffectProps.landing` while the post's landing run is one of its plays and the run is at `covered` or `opened`, and `EffectProps.holdLandings`
   * to keep a landing from starting on the post while its own arrival plays; a shut cover of the landing's host (`Landing.tsx`) does not wait for the post to settle before it falls, since this
   * card's effect arrives as the landing ends; and where the card also has `foldsRow`, the post's row is drawn open through the landing (`useRowFolding`, thread/fold.tsx) and shuts at `opened`, by the fold's own close motion. An effect covered when its `opened` beat comes is given that beat once it is uncovered, one play at a time in play order, and a fold's never waits.
   */
  readonly entrance?: true;
  /** The card is played on the post itself: its ghost mark mounts this in the post's effect slot, innermost, instead of opening the play form. */
  readonly Compose?: ComponentType<ComposeProps>;
  /**
   * The cue a mark of this card carries: a few words and the gesture drawn beside them (docs/plans/2026-12-11-effect-cues-design.md,
   * section 2). A card gives a cue when its effect stands between the reader and the post, and the way through is a gesture the screen
   * does not label. Two edges: what it stands between may be the post's controls as well as its words (Heads Will Roll hides no word, but
   * shakes the reaction row loose); and an obstacle that labels its own way out needs no cue (Stick Around shows its Break free control).
   * An additive effect with something hidden to do, and a card whose rule the screen cannot show, give none: the Lens holds their rule.
   */
  readonly cue?: { readonly words: string; readonly gesture: CueGesture };
  /**
   * The status a card with no live view of its own shows as the Lens's heading (`CardView.state`), in place of `summary`: a short
   * status of at most 6 words, never a sentence ("Sparkling every post by that character"). A card whose status depends on how many of
   * its plays are on the post (Feelin' Fab's "2 of 3 stacked") gives a function of those plays. A card face down has the engine's
   * own, the same for every card that can be face down ("Face down on this post"), so one card's cannot be told from another's.
   * `instanceUiProblems` holds every card to having one, and to these words (lens-words.ts): the heading falls back to `summary`,
   * a sentence, without it.
   */
  readonly status?: string | ((plays: readonly CardPlay[]) => string);
  readonly art: CardArt;
  /**
   * What the player's log says of a state the post's author saved on a play of this card on one of the player's posts, where the
   * save is worth a line of its own (Whoops!'s layer washed clean): the line's What, and either a plain sentence of what it did (`said`,
   * read after "<caster>'s <card> on <post>.") or, for a card whose save is the author's own act, the verb of it (`verb`: "erased" makes
   * "You erased <card> on post #3."). A card gives none, or answers undefined, for a save that is not (a stroke washed away). Out of
   * character and true.
   */
  readonly logSave?: (state: unknown) => { readonly what: string; readonly said: string } | { readonly what: string; readonly verb: string } | undefined;
  /**
   * What a play of this card did, in a sentence, for the caster's played line and the author's "a card on your post" line, read
   * from the play's configuration ("It covers “Mario” with “Luigi”."). A card that gives none, or answers undefined, adds nothing.
   * Out of character and true. It is given what the play recorded with itself (`tokens`, for a card that writes: the length it bought, written
   * with the play and never worked out again from today's economy), for a card whose play is said with a number it recorded; `opened` (a drive card's play: true where its own id is its drive's, false where it joined one an earlier play opened; absent for a play with no drive), so a card can say which; and `starts` and `ends` (ISO times, as the server wrote them with the play) for a card whose play is said with the window it
   * names (a scored-as card's two settlements).
   */
  readonly logPlay?: (config: Readonly<Record<string, unknown>>, recorded: { readonly tokens?: number; readonly opened?: boolean; readonly starts?: string; readonly ends?: string; readonly rewindsTo?: string }) => string | undefined;
  /**
   * What a card that writes (`CardRules.writes`) did to a post of the author's, for the author's log, as the verb phrase after its subject; the
   * engine names the card and the post, and says nothing of who played it or what it cost. `continued` follows "<card> on your post #3" (the
   * play's first text, whatever version it came on); `again` follows "Your edit of post #3", given the card's name (a text after an earlier text);
   * `failed` follows "<card> on post #3" (the failure that ended the play, which was refunded). A failure the play survived, and a failed
   * regeneration after a text, keep things as they were and have no line. Out of character and true.
   */
  readonly logWritten?: {
    readonly continued: string;
    readonly again: (card: string) => string;
    readonly failed: string;
  };
  /**
   * For a card with `CardRules.surface`: the colors (or whatever else a drawing names) of one draw on the surface, as a short phrase ("pink and lime"), read from the draw's
   * payload, for the Lens's row of that draw. Out of character and true to the payload; a card that gives none, or answers an empty string, adds nothing to the row.
   */
  readonly describeDraw?: (payload: Readonly<Record<string, unknown>>) => string;
  /**
   * For a card with `CardRules.surface`: the words the player's log and the Lens say a draw in. `verb` follows its drawer ("tagged": "You tagged Spritey's post #4 (6% of the
   * wall)"), `noun` and `nouns` name one draw and several ("tag", "tags": "and 14 older tags, washed off"), and `surface` names what a share is of ("the wall": "6% of the wall").
   * The engine's own words, when a card gives none, are "drew on", "drawing", "drawings" and "the surface". Out of character and true.
   */
  readonly logDraw?: { readonly verb: string; readonly noun: string; readonly nouns: string; readonly surface: string };
  /** For a card with `CardRules.surface`: the verb of the post's own wash, after its subject ("washed": "You washed 9% of the wall off your post #4"). The engine's own is "washed". */
  readonly logWash?: { readonly verb: string };
}

/** A reaction a card added to one post (a `reaction` card's play, card notes Part 3): the key it is tallied under, its emoji and the quadrant it scores in. */
export interface LocalKind {
  /** `x-` and the emoji's code points (`localKey`): what a tally and `react` carry. */
  readonly key: string;
  readonly emoji: string;
  readonly quadrant: Quadrant;
  readonly play: Id;
  /** An admin ended its play: the kind is no longer offered, and what it earned stays counted. */
  readonly ended: boolean;
}
