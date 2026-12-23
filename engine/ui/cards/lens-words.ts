/**
 * The checks on the Lens's words (backfill-boards design, section 6): what each block of a card's words is for, held to what
 * can be checked from the words alone. The heading (`CardView.state`, or `CardUi.status` for a card with no live view) is a
 * short status, never a sentence; a view that holds the reader or covers the post has an `ends`, its way out (CLAUDE.md, "No
 * player is ever stuck"). Pure: `instanceUiProblems` runs `wordsProblems` over every card's status, and each effect's own
 * tests run `viewProblems` over the views it can show.
 */
import type { Id, KayfaApi } from '../data/api.ts';
import type { Settings } from '../../rules/types.ts';
import { withArticle } from '../copy-words.ts';
import { faceLineOf } from './faces.ts';
import type { CardPlay, CardUi, CardView } from './types.ts';

/** The most words a state or status may run: a heading, not a description. */
export const STATUS_MAX_WORDS = 6;

/** What a view does to the reader: holds their screen (`EffectProps.holdScreen`), or covers the post (`CardUi.takeover`). */
export interface ViewKind {
  readonly holds: boolean;
  readonly covers: boolean;
}

/** The words counted: a run with a letter or a digit in it, so a separating "·" is no word. */
const wordCount = (words: string): number => words.split(/\s+/u).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** Whether the words hold a sentence: a stop followed by more words, or a colon. */
const isSentence = (words: string): boolean => /[.!?]\s+\S/u.test(words.trim()) || words.includes(':');

/** A state or status held to the roles; each problem names the predicate that failed. */
export function wordsProblems(what: 'state' | 'status', words: string): string[] {
  if (words.trim() === '') return [`the ${what} is empty`];
  const out: string[] = [];
  if (isSentence(words)) out.push(`the ${what} "${words}" is a sentence (a stop followed by more words, or a colon), and a ${what} is a short status`);
  const n = wordCount(words);
  if (n > STATUS_MAX_WORDS) out.push(`the ${what} "${words}" is ${n} words, over the ${STATUS_MAX_WORDS} a ${what} may run`);
  return out;
}

/** A view held to the roles: its state, and an `ends` whenever it holds the reader or covers the post. */
export function viewProblems(view: CardView, kind: ViewKind): string[] {
  const out = wordsProblems('state', view.state);
  const needs = kind.holds ? 'holds the reader' : kind.covers ? 'covers the post' : null;
  if (needs !== null && (view.ends === undefined || view.ends.trim() === '')) out.push(`the view "${view.state}" ${needs} and has no ends, its way out`);
  return out;
}

/** What the Lens says of a card that landed from a back: who set it, when, and what set it off (`sprungWords`). Every part is a public fact of the spring. */
export interface SprungFacts {
  /** The setter's character, as the spring names it; null where it could not be read. */
  readonly setter: string | null;
  /** When the back was set (an ISO time); null where the set could not be read. */
  readonly setAt: string | null;
  /** The character whose post quoted it, for a spring that a quote or a reply set off; null where it could not be read. */
  readonly quoter: string | null;
  /** What set it off: the spring's trigger (`quote`, or one written before the face-down Moves: `reply`, `reaction`). */
  readonly trigger: string | null;
  /** The passage the quoted excerpt held, where the back set one and it matched (the spring's `when.passage`); shown in full. */
  readonly passage?: string | null;
  /** The phrase the quoting post said, where the back set one and it matched (the spring's `when.says`); shown in full. */
  readonly says?: string | null;
}

/** The longest a condition runs in an alert, a toast or a log line; the Lens shows it whole. */
export const QUOTE_SHORT = 40;

/**
 * The text in quotation marks, cut at the last word boundary within `most` characters, with "…" inside the marks when it was cut. `Infinity` keeps it whole.
 * The marks are the curly pair the rest of the game's copy uses for a phrase.
 */
export function shortQuote(text: string, most: number = QUOTE_SHORT): string {
  const flat = text.replace(/\s+/gu, ' ').trim();
  /* Counted and cut in whole characters (code points), so an emoji is never split into a lone surrogate. */
  const chars = Array.from(flat);
  if (chars.length <= most) return `\u201c${flat}\u201d`;
  const cut = chars.slice(0, most).join('');
  const atBoundary = chars[most] === ' ';
  const at = cut.lastIndexOf(' ');
  const head = (atBoundary || at <= 0 ? cut : cut.slice(0, at)).trimEnd();
  return `\u201c${head}\u2026\u201d`;
}

/** Who a quote must come from, in words: "Spritey or Boshi", "Spritey, Boshi or Pipewrench"; with `except`, "anyone but" them. Null for no one (anyone). */
export function whoWords(ids: readonly Id[], except: boolean, nameOf: (id: Id) => string): string | null {
  const listed = ids.map(nameOf);
  if (listed.length === 0) return null;
  const list = listed.length < 2 ? listed.join('') : `${listed.slice(0, -1).join(', ')} or ${listed[listed.length - 1]}`;
  return except ? `anyone but ${list}` : list;
}

const textOf = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** The conditions a spring Act matched (its payload's `when`; never an Anyone-but list), each text unquoted and unshortened. Absent ones are null. */
export function springConditions(payload: Readonly<Record<string, unknown>>): { readonly says: string | null; readonly passage: string | null } {
  const when = payload.when;
  const w = typeof when === 'object' && when !== null ? when as Record<string, unknown> : {};
  return { says: textOf(w.says), passage: textOf(w.passage) };
}

/** What a quote "quoted", as the matched conditions say it: `it`, or the passage; then ` saying “phrase”`. `most` shortens each; Infinity is whole. */
export function quotedWords(c: { readonly passage?: string | null; readonly says?: string | null }, most: number = QUOTE_SHORT): string {
  return `${c.passage ? shortQuote(c.passage, most) : 'it'}${c.says ? ` saying ${shortQuote(c.says, most)}` : ''}`;
}

/**
 * The line above a card's own rows in the Lens when the card landed from a back: "Set face down by Pipewrench on November 5; sprang when
 * Spritey quoted it." It names characters and a date and nothing private. A reaction names no one (who reacted is private): "sprang on a reaction".
 * `zone` is the reader's own zone (the default), a test's UTC.
 */
export function sprungWords(f: SprungFacts, zone?: string): string {
  const day = f.setAt === null ? null : new Date(f.setAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(zone ? { timeZone: zone } : {}) });
  const set = `Set face down by ${f.setter ?? 'someone'}${day ? ` on ${day}` : ''}`;
  const by = f.quoter ?? 'a post';
  const did = f.trigger === 'quote' ? `sprang when ${by} quoted ${quotedWords(f, Infinity)}` : f.trigger === 'reply' ? `sprang when ${by} replied to it` : f.trigger === 'reaction' ? 'sprang on a reaction' : 'sprang';
  return `${set}; ${did}.`;
}

/**
 * Where a caught play's card went: the setter's character where the spring says it caught (`did`, written from the face-down Moves on) and the setter is a
 * player; `{}` where the card was spent (a spring written before, or a staff setter, which takes nothing); null where it could not be read, the setter's character included.
 */
export async function readCaughtFate(api: Pick<KayfaApi, 'actsById' | 'characters'>, spring: Id): Promise<{ readonly taken?: string } | null> {
  const [sprang] = await api.actsById([spring]);
  if (!sprang || sprang.kind !== 'spring') return null;
  if (sprang.payload.did !== 'caught' || sprang.character === null) return {};
  const [setter] = await api.characters([sprang.character]);
  /* A setter that could not be read is no claim at all: the card was not shown to be spent. */
  if (!setter) return null;
  return setter.staff === undefined ? { taken: setter.name } : {};
}

/** The words a surface is said in, the card's (`CardUi.logDraw`, `CardUi.logWash`) or the engine's own where it gives none: the engine names no card, no can and no stencil. */
export interface SurfaceWords {
  /** Follows a drawer: "tagged". */
  readonly verb: string;
  /** One draw and several: "tag", "tags". */
  readonly noun: string;
  readonly nouns: string;
  /** What a share is of: "the wall". */
  readonly surface: string;
  /** The post's own wash, after its subject: "washed". */
  readonly washVerb: string;
}

export const SURFACE_WORDS: SurfaceWords = { verb: 'drew on', noun: 'drawing', nouns: 'drawings', surface: 'the surface', washVerb: 'washed' };

export function surfaceWords(card: Pick<CardUi, 'logDraw' | 'logWash'> | undefined): SurfaceWords {
  return { ...SURFACE_WORDS, ...card?.logDraw, ...(card?.logWash ? { washVerb: card.logWash.verb } : {}) };
}

/** The cells of the grid (100 by 100): a share of the surface is its count of them over this. */
const GRID_CELLS = 10_000;

/**
 * A count of cells as a share of the surface, in whole percents rounded down: "6% of the wall". A share too small for one percent says "under 1%", never 0%, since
 * the draw did cover something. The count is a fact of the Acts (a draw's own cells, a wash's cells uncovered, or the cells a draw owns now), so the sentence is as true as the Acts are.
 */
export function surfaceShare(cells: number, surface: string): string {
  const whole = Math.floor((Math.max(0, cells) * 100) / GRID_CELLS);
  return `${cells > 0 && whole === 0 ? 'under 1' : String(whole)}% of ${surface}`;
}

/** The Lens's one line for the draws that are no longer live: "and 14 older tags, washed off". */
export function olderWords(count: number, words: SurfaceWords): string {
  return `and ${count} older ${count === 1 ? words.noun : words.nouns}, washed off`;
}

/** The Lens's line under a Move that got past a ward with a pierce (a Cheap Shot): the card it was played on, and the Ward it got past where there was one. Both are card names. */
export const pierceWords = (card: string, ward?: string): string => `Played on ${withArticle(card)}${ward === undefined ? '' : `, past ${ward}`}`;

/** A cutting play's row in the Lens: the Gimmick it ended, by the instance's card name. */
export const cutWords = (card: string): string => `Ended the ${card} here early`;
/** A cut play's row in the Lens: what ended it early, by the instance's card name. */
export const cutByWords = (card: string): string => `Ended early by ${withArticle(card)}`;
/** The Lens's line for a play that has ended and that a rewind shows again. `ended` is the end's date and time in the reader's zone. */
export const shownAgainWords = (ended: string): string => `Ended ${ended}. The rewind is showing it as it was.`;
/** The heading of a kind whose every play was cut. */
export const CUT_STATE = 'Ended early';

/** A rewind card's Lens (Time Machine design, 4.5): the tile that shows the post's newest version with every shown play, the tag its frame wears, and the press that goes back to the rewind. Plain and true. */
export const PRESENT_TILE = 'Return to present';
export const PRESENT_LABEL = 'The present';
export const PRESENT_BACK = 'Back to the rewind';

/** The line under a rewind's row when it hides cards played after its point: they are hidden, not ended, and come back when it ends. `n` counts plays the page holds, all public. */
export const hiddenWords = (n: number): string => `${n} later ${n === 1 ? 'card' : 'cards'} hidden until it ends`;

/** The moment picker of a rewind card's play form: its legend and its line where no moment is offered. */
export const REWIND_LEGEND = 'Rewind to';
export const REWIND_NOTHING = 'Nothing to rewind on this post';
/** A moment's name in the form: `date` is its date and time in the reader's zone, `card` the card's name. */
export function momentWords(kind: 'first' | 'edit' | 'play', date: string, card?: string): string {
  return kind === 'first' ? `As first posted, ${date}` : kind === 'edit' ? `Edit of ${date}` : `When ${card} landed, ${date}`;
}

/** The line under the tab bar on a live card back's tab: what a back is, never which card it hides. */
export const LENS_BACK_ABOUT = 'A card set face down. It shows itself if something on this post springs it.';

/* plays.ts's `CARD_BACK`, spelled here because plays.ts imports the screens and these words are checked under plain node; lens-about.acceptance.test.tsx pins them equal. */
const BACK_KIND = 'kb:card-back';

/**
 * The line under the Lens's tab bar for a tab's kind: a card's own face line (a function summary needs the `settings`, and gives null without them); a live back's `LENS_BACK_ABOUT`, which never names the card it hides;
 * a sprung back's, the summary of the card it became (or `LENS_BACK_ABOUT` where it was taken back and so became none). A card with no entry,
 * and the visit, report and appeal tabs, which are no card, give null.
 */
export function lensAbout(cards: readonly Pick<CardUi, 'key' | 'summary'>[], kind: string, plays: readonly CardPlay[], settings?: Settings): string | null {
  const summary = (key: string): string | null => {
    const card = cards.find((c) => c.key === key);
    if (card === undefined) return null;
    if (typeof card.summary === 'string') return card.summary;
    return settings === undefined ? null : faceLineOf(card, settings);
  };
  if (kind === BACK_KIND) return LENS_BACK_ABOUT;
  if (!kind.startsWith(`${BACK_KIND}:`)) return summary(kind);
  const became = plays.find((p) => p.card === kind && p.revealed)?.revealed?.card;
  return became === undefined ? LENS_BACK_ABOUT : summary(became);
}
