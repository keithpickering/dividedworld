/**
 * The actions a player takes, decided before the database is asked.
 *
 * Invariants in SQL; judgment in TypeScript (design, section 12). An Edge Function hands each
 * request to decide(), which reads it against the instance's rules and returns the SQL function
 * that writes it, with that function's arguments, or the field that is wrong and why. The SQL
 * function then checks again everything it can (who plays the character, a cap, a length) and
 * writes in one transaction, so a check missed here cannot get through there
 * (supabase/tests/0011-actions.sql calls each one directly with what decide() refuses). What
 * only the database knows (who owns a character, what already exists) is decided only there.
 *
 * Lengths are counted in characters, code points, as Postgres's char_length counts them, so
 * the two never disagree on an emoji.
 */
import type { Instance } from './types.ts';
import { normalizePronouns, pronounProblems, type PronounSet } from './pronouns.ts';
import { emojiOfKey } from './emoji.ts';
import { pollDraftProblems, type PollSettings } from './polls.ts';
import { NAME_MAX_LENGTH } from './name-limit.ts';
import { offerProblem, pickShapeProblem, type GiveLine, type Named, type WantLine } from './trades.ts';
import { OLD_VOICE_OFF, REACHES, casterMessage, listed, reachesOf, withheld, type Play, type Reach, type SetConditions } from './cards.ts';

/**
 * A decided action. Most are written as the player, whose session the database reads. A card's
 * are written by the service for the caller (`asService`), since a play's price and
 * configuration are its card's own rules, which SQL cannot run: the caller adds `who`, and for a
 * play reads the post first (`needsTarget`) for the card to price, and for saved state reads
 * which card was played (`needsCardOfPlay`) for it to check; a draw or a wash on a wall reads it too (`needsSurface`). A play names how it is played
 * (`play`), so the caller decides it by that play's rules (engine/rules/cards.ts).
 */
export type Decision =
  | {
    readonly ok: true;
    readonly rpc: string;
    readonly args: Readonly<Record<string, unknown>>;
    readonly asService?: true;
    readonly needsTarget?: true;
    readonly needsCardOfPlay?: true;
    /** A draw or a wash on a surface (`draw_on_surface`, `wash_surface`): the caller reads which card holds the wall (`card_of_play`) and decides the drawing by that card's rules, with the limit from the settings rows. */
    readonly needsSurface?: true;
    readonly play?: Exclude<Play, 'keep'>;
  }
  | { readonly ok: false; readonly field: string; readonly why: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const length = (s: string) => [...s].length;
/** Blank: JavaScript's whitespace and line terminators, and the zero-width characters; the SQL's own set is the same (supabase/migrations/0005_actions.sql). */
const BLANK = /^[\s\u200b-\u200d\u2060]*$/u;

/** The longest a character's name may be: name-limit.ts holds it, a leaf module so the parser can read it without a cycle. */
export { NAME_MAX_LENGTH };
/**
 * What a name may not hold, so that no character's name can be made to look like another's:
 * control, invisible, filler and direction characters, and any space but U+0020. The same set as
 * supabase/migrations/0024_debuts.sql's create_character (0009's, remade), which holds it again, and U+0000 and a lone
 * surrogate besides, which Postgres cannot hold at all.
 */
const NAME_HIDDEN = /[\u0000-\u001f\u007f-\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u17b4\u17b5\u180b-\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff\u2800\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}\ud800-\udfff]|  /u;

/** The most characters a letter to the Pound holds, its ends trimmed (write_letter holds it too). */
export const LETTER_MAX = 1000;

/** What a parse refuses: the request's field, and why, in words for the player. */
export class Refused extends Error {
  readonly field: string;
  constructor(field: string, why: string) { super(why); this.field = field; }
}

type Fields = Record<string, unknown>;
const id = (r: Fields, field: string): string => {
  const v = r[field];
  if (typeof v !== 'string' || !UUID.test(v)) throw new Refused(field, 'is not an id');
  return v;
};
/** The price a purchase's screen showed: a whole number of hundredths above 0 and within the database's integer. */
const shownPrice = (r: Fields): number => {
  const v = r.price;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 2_147_483_647) throw new Refused('price', 'is not a price the machine shows');
  return v;
};
/** The amount of a gift: a whole number of hundredths above 0 and within the database's integer; which amounts a drive offers is the database's to say. */
const giftAmount = (r: Fields): number => {
  const v = r.amount;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 2_147_483_647) throw new Refused('amount', 'is not a whole amount of hundredths');
  return v;
};
const optionalId = (r: Fields, field: string): string | null => (r[field] === undefined || r[field] === null ? null : id(r, field));
/**
 * The characters a body puts words in the mouth of (the BBCode design, "The framed alert"): a list of ids the page found in its counterfeit quotes. The first five
 * distinct ones are sent, as write_framed looks at no more; none, or none given, is no argument at all, so a request that names no `framing` reads as before.
 */
const FRAMING_MOST = 5;
const framing = (r: Fields): { framing?: string[] } => {
  const v = r.framing;
  if (v === undefined || v === null) return {};
  if (!Array.isArray(v)) throw new Refused('framing', 'is not a list of ids');
  const kept = [...new Set(v.slice(0, FRAMING_MOST).map((x) => { if (typeof x !== 'string' || !UUID.test(x)) throw new Refused('framing', 'is not a list of ids'); return x; }))];
  return kept.length === 0 ? {} : { framing: kept };
};
const text = (r: Fields, field: string, most: number, { mayBeEmpty = false } = {}): string => {
  const v = r[field] ?? (mayBeEmpty ? '' : undefined);
  if (typeof v !== 'string') throw new Refused(field, 'is not text');
  if (!mayBeEmpty && BLANK.test(v)) throw new Refused(field, 'is empty');
  if (length(v) > most) throw new Refused(field, `is longer than ${most} characters`);
  return v;
};

/** One thing a trade line names: a key that is text, or a pack's id. */
const tradeObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * An offer's two sides as the Trading Post's rules read them (engine/rules/trades.ts's offerProblem, in its words, with the instance's names for cards and gear). The lines are first
 * judged as lines (a list of objects of a kind the rules have a case for), since offerProblem is typed over lines; a pack given is one of the caller's, named by its id. A line's count is
 * passed on as it was sent, so a missing or fractional one is offerProblem's "Each count is a whole number, 1 or more."
 */
const offerSides = (r: Fields, instance: Instance): { give: GiveLine[]; want: WantLine[] } => {
  const bad = (field: string, why: string): never => { throw new Refused(field, why); };
  const list = (field: 'give' | 'want'): unknown[] => (Array.isArray(r[field]) ? (r[field] as unknown[]) : bad('offer', field === 'give' ? 'give is a list of lines' : 'want is a list of lines'));
  const give = list('give').map((l): GiveLine => {
    if (!tradeObject(l)) return bad('offer', 'a line to give is a card, a gear or a sealed pack');
    if (l.item === 'pack') return typeof l.pack === 'string' && UUID.test(l.pack) ? { item: 'pack', pack: l.pack } : bad('offer', 'a pack to give is named by its id');
    if (l.item === 'card' && typeof l.card === 'string') return { item: 'card', card: l.card, n: l.n as number };
    if (l.item === 'gear' && typeof l.gear === 'string') return { item: 'gear', gear: l.gear, n: l.n as number };
    return bad('offer', 'a line to give is a card, a gear or a sealed pack');
  });
  const column = (g: Record<string, unknown>, k: string): Record<string, string> => (g[k] === undefined ? {} : typeof g[k] === 'string' ? { [k]: g[k] as string } : bad('offer', `a group's ${k} is a word`));
  const want = list('want').map((l): WantLine => {
    if (!tradeObject(l) || ('exact' in l) === ('group' in l)) return bad('offer', 'a line to ask for is one exact thing or one group');
    const n = l.n as number;
    const e = tradeObject(l.exact) ? l.exact : tradeObject(l.group) ? l.group : bad('offer', 'a line to ask for names a kind of thing');
    if ('exact' in l) {
      if (e.item === 'card' && typeof e.card === 'string') return { exact: { item: 'card', card: e.card }, n };
      if (e.item === 'gear' && typeof e.gear === 'string') return { exact: { item: 'gear', gear: e.gear }, n };
      if (e.item === 'pack' && typeof e.kind === 'string') return { exact: { item: 'pack', kind: e.kind }, n };
      return bad('offer', 'a line to ask for names a card, a gear or a kind of pack');
    }
    // The columns pass as sent: offerProblem names the one that is no value of its kind.
    if (e.item === 'card' || e.item === 'gear' || e.item === 'pack') return { group: { item: e.item, ...column(e, 'alignment'), ...column(e, 'play'), ...column(e, 'rarity'), ...column(e, 'kind') } as never, n };
    return bad('offer', 'a group is of cards, gear or packs');
  });
  const named = (it: Named): string => (it.item === 'card' ? instance.cards.find((c) => c.key === it.card)?.name : it.item === 'gear' ? instance.gear.find((g) => g.key === it.gear)?.name : undefined)
    ?? (it.item === 'card' ? it.card : it.item === 'gear' ? it.gear : 'pack' in it ? it.pack : it.kind);
  const catalog = { cards: instance.cards.map((c) => c.key), gear: instance.gear.map((g) => g.key), packKinds: instance.packs.map((p) => p.key), name: named };
  const why = offerProblem(give, want, instance.settings.trading, catalog);
  if (why !== null) bad('offer', why);
  return { give, want };
};

/** The picks that fill an offer's lines, by line: the shape only (which lines the offer has and what the caller holds are the database's to say, in picksProblem's words). */
const offerPicks = (r: Fields): unknown[][] => {
  const bad = (why: string): never => { throw new Refused('picks', why); };
  if (!Array.isArray(r.picks) || r.picks.length === 0 || !r.picks.every(Array.isArray)) return bad('is a list of picks for each line');
  for (const line of r.picks as unknown[][]) for (const p of line) {
    if (!tradeObject(p) || (p.item !== 'card' && p.item !== 'gear' && p.item !== 'pack')) return bad('a pick is a card, a gear or a sealed pack');
    const shape = pickShapeProblem(p);
    if (shape !== null) return bad(shape);
    if (p.item === 'pack') { if (typeof p.pack !== 'string' || !UUID.test(p.pack)) return bad('a pack is picked by its id'); }
    else if (typeof p[p.item] !== 'string') return bad(`a pick of a ${p.item} names its key`);
  }
  return r.picks as unknown[][];
};

const card = (r: Fields, instance: Instance): string => {
  const key = r.card;
  const named = typeof key === 'string' ? instance.cards.find((c) => c.key === key) : undefined;
  if (typeof key !== 'string' || named === undefined) throw new Refused('card', `the Vending Machine has no card ${JSON.stringify(key)}`);
  if (withheld(named, instance.settings)) throw new Refused('card', OLD_VOICE_OFF);
  return key;
};

/**
 * Where a play goes (the card mechanic's design, section 7): a post unless the request says, and only a reach its card lists, refused
 * here before SQL is asked. Beyond a post it travels as `reach`, and a character play names the post whose postbit took it
 * (`from_post`), which SQL holds to be that character's. A Set goes on a post alone.
 */
const reached = (r: Fields, instance: Instance, key: string, play: Exclude<Play, 'keep'>): Fields => {
  const reach = (r.reach ?? 'post') as Reach;
  if (!REACHES.includes(reach)) throw new Refused('reach', 'is a post, a character, a thread or a board');
  if (play === 'set') {
    if (reach !== 'post') throw new Refused('reach', 'a card is set face down on a post');
    return {};
  }
  const lands = reachesOf(instance.cards.find((c) => c.key === key)!);
  if (!lands.includes(reach)) throw new Refused('reach', `this card lands on ${listed(lands)}`);
  if (reach === 'post') return {};
  /* A board card is written in a thread on its board: the one named, if any (SQL says what to do when none is: it has the board's name). */
  const thread = reach === 'board' && play === 'cast' && r.boardThread !== undefined && r.boardThread !== null ? { in_board_thread: id(r, 'boardThread') } : {};
  return { reach, ...(reach === 'character' ? { from_post: id(r, 'post') } : {}), ...thread };
};

/** The words a play of a card that replies is refused in when it carries no reply; play_card says the same of a reply with no letter or digit. */
export const NO_REPLY = 'write the reply this card carries';

/** The reply a card that replies carries: a post's body, bounded as one, with a missing or blank one refused in the card's own plain words, never the form's. */
const replyText = (r: Fields, most: number): string => {
  const v = r.body;
  if (typeof v !== 'string' || BLANK.test(v)) throw new Refused('body', NO_REPLY);
  return text(r, 'body', most);
};

/** A Cast's or a Use's arguments: the card, the character, the target, its configuration and message, and where it goes. */
const played = (r: Fields, instance: Instance, play: 'cast' | 'use'): Fields => {
  const key = card(r, instance);
  const through = id(r, 'character');
  const target = id(r, 'target');
  // A card that replies carries a post of the caster's, bounded as the post action bounds one; a Use and any other card carry none.
  const replies = play === 'cast' && instance.cards.find((c) => c.key === key)?.replies === true;
  const reply = replies ? { reply: replyText(r, instance.settings.postMaxLength), ...framing(r) } : {};
  return { card: key, through, target, config: r.config ?? {}, message: r.message ?? '', ...reached(r, instance, key, play), ...firstDraw(r, instance, key), ...reply, ...(play === 'cast' ? wrapped(r) : {}) };
};

/**
 * What a play wraps (design 1.4; gear in the giftbox), sent apart from the box's own `config` so it never joins the box's payload. It is one of three shapes (`Gift`, engine/rules/cards.ts): a card from the caster's hand to
 * spring on the post with the caster's configuration of it, a card to give, or a piece of gear to give. Which card may be wrapped, its configuration and its price are the card's rules' to say (the act function, with
 * `giftProblem`), and whether the caster holds it, or holds a free copy of the gear, is the database's.
 */
const wrapped = (r: Fields): { gift_card?: string; gift_config?: object; gift_how?: string; gift_gear?: string } => {
  const g = r.gift;
  if (g === undefined || g === null) return {};
  const wrong = new Refused('gift', 'is a card to play or give, or a gear');
  if (typeof g !== 'object' || Array.isArray(g)) throw wrong;
  const { kind, card: key, config, how, gear } = g as Fields;
  if (kind === 'gear') {
    if (typeof gear !== 'string') throw wrong;
    return { gift_how: 'give', gift_gear: gear };
  }
  if (kind !== 'card' || typeof key !== 'string' || typeof config !== 'object' || config === null || Array.isArray(config) || (how !== 'spring' && how !== 'give')) throw wrong;
  return { gift_card: key, gift_config: config, gift_how: how };
};

/**
 * A surface card's first draw (the card's own `surface.validateDraw` reads it in decidePlay, which holds what it must be): carried as `first`,
 * and refused here, before anything is read, when a surface card is played without one. Any other card carries none, so a request that names one is not read.
 */
const firstDraw = (r: Fields, instance: Instance, key: string): { first?: unknown } => {
  if (instance.cards.find((c) => c.key === key)?.surface === undefined) return {};
  if (r.first === undefined || r.first === null) throw new Refused('first', 'draw your tag first');
  return { first: r.first };
};

/**
 * A Set's conditions, from the request's optional `when` (quote-conditions design, section 1): `says` and `passage` are text and `who` is
 * `{ except, characters }` with ids, none of them required. A shape that is not that is refused here; what the words and the list must
 * satisfy is decideSet's, and whether a named character is on the board is SQL's. Anyone is no `who`.
 */
const conditions = (r: Fields): SetConditions | undefined => {
  const w = r.when;
  if (w === undefined || w === null) return undefined;
  if (typeof w !== 'object' || Array.isArray(w)) throw new Refused('when', 'is not a set of conditions');
  const { says, passage, who } = w as Fields;
  const out: { says?: string; passage?: string; who?: { except: boolean; characters: string[] } } = {};
  if (says !== undefined && says !== null) { if (typeof says !== 'string') throw new Refused('when', 'what they say is not text'); out.says = says; }
  if (passage !== undefined && passage !== null) { if (typeof passage !== 'string') throw new Refused('when', 'the passage is not text'); out.passage = passage; }
  if (who !== undefined && who !== null) {
    const l = who as Fields;
    if (typeof who !== 'object' || Array.isArray(who) || typeof l.except !== 'boolean' || !Array.isArray(l.characters)) throw new Refused('when', 'who is not a list of characters and whether they are spared');
    out.who = { except: l.except, characters: l.characters.map((x) => { if (typeof x !== 'string' || !UUID.test(x)) throw new Refused('when', 'who is not a list of ids'); return x; }) };
  }
  return Object.keys(out).length === 0 ? undefined : out;
};

/** A Set's arguments: the card, the character and the post, with no message, and the conditions if it names any. It carries no first draw, since a surface card is never set (faceUpOnly); refused for any reach but a post's. */
const setArgs = (r: Fields, instance: Instance): Fields => {
  const key = card(r, instance);
  const when = conditions(r);
  const args = { card: key, through: id(r, 'character'), target: id(r, 'target'), config: r.config ?? {}, ...(when ? { conditions: when } : {}) };
  reached(r, instance, key, 'set');
  return args;
};

type Decided = Omit<Extract<Decision, { ok: true }>, 'ok'>;

/*
 * A new character's name, class and pronouns, as createCharacter takes them and as the door takes an application for one
 * (supabase/functions/account/core.ts): each throws Refused.
 */
/** A name with its ends trimmed of spaces. */
export const characterName = (v: unknown): string => {
  const name = text({ name: typeof v === 'string' ? v.replace(/^ +| +$/g, '') : v }, 'name', NAME_MAX_LENGTH);
  if (NAME_HIDDEN.test(name)) throw new Refused('name', 'can hold letters, marks, digits, symbols and single spaces, nothing hidden');
  return name;
};

export const characterClass = (v: unknown, classes: readonly string[]): string => {
  if (typeof v !== 'string' || !classes.includes(v)) throw new Refused('class', `there is no class ${JSON.stringify(v)}`);
  return v;
};

/** A pronoun set, lowered as every writer stores them, or refused in pronounProblems' words. */
export const characterPronouns = (v: unknown): PronounSet => {
  // Lowered here and not by normalizePronouns, which would leave a repeat out before it could be refused.
  const lower = (set: unknown, also: (x: unknown) => unknown): unknown => (typeof set === 'object' && set !== null && !Array.isArray(set)
    ? Object.fromEntries(Object.entries(set).map(([k, x]) => [k, typeof x === 'string' ? x.trim().toLowerCase() : k === 'also' ? also(x) : x]))
    : set);
  // One level down and no further: another set has no others of its own.
  const lowered = lower(v, (others) => (Array.isArray(others) ? others.map((o) => lower(o, (x) => x)) : others));
  const problems = pronounProblems(lowered);
  if (problems.length) throw new Refused('pronouns', problems.join('; '));
  return normalizePronouns(lowered as unknown as PronounSet);
};

/** A character's pronouns, if the request names any; none is null, which create_character reads as the instance's default. */
const pronouns = (r: Fields): PronounSet | null => (r.pronouns === undefined || r.pronouns === null ? null : characterPronouns(r.pronouns));

/** A flag a request may leave out, which is then false. */
const flag = (r: Fields, field: string): boolean => {
  const v = r[field] ?? false;
  if (typeof v !== 'boolean') throw new Refused(field, 'is true or false');
  return v;
};

/**
 * A poll a post, a thread or an edit carries (supabase/migrations/0394_polls.sql): the draft as the database reads it, held to the settings in the words
 * poll_written says them in (polls.ts). Absent or null is no poll; an edit alone may also send {"removed": true}, which takes a post's poll away.
 */
const pollDraft = (r: Fields, settings: PollSettings, { mayRemove = false } = {}): { poll?: unknown } => {
  const v = r.poll;
  if (v === undefined || v === null) return {};
  if (mayRemove && typeof v === 'object' && Object.keys(v).length === 1 && (v as Fields).removed === true) return { poll: { removed: true } };
  const problems = pollDraftProblems(v, settings);
  if (problems.length) throw new Refused('poll', problems[0]!);
  return { poll: v };
};

/** A ballot's picks: a list of option numbers, which may be empty (a withdrawal). Which are in range, and how many, is cast_ballot's to say. */
const picksOf = (r: Fields, settings: PollSettings): number[] => {
  const v = r.picks;
  if (!Array.isArray(v) || v.length > settings.pollOptionsMax || v.some((x) => typeof x !== 'number' || !Number.isInteger(x))) throw new Refused('picks', 'is a list of option numbers');
  return v as number[];
};

/** The drawing a draw or a wash carries: whatever the card's own validator reads, so only its presence is checked here. */
const drawing = (r: Fields): unknown => {
  if (r.input === undefined || r.input === null) throw new Refused('input', 'is the drawing');
  return r.input;
};

/** A board named by its slug: a thread's start must name one. */
const slug = (r: Fields): string => {
  const board = r.board;
  if (typeof board !== 'string' || !SLUG.test(board)) throw new Refused('board', 'is not a board');
  return board;
};

/** A spin's or an apology's board, which may be left out (null too), so the server's default holds. */
const boardSlug = (r: Fields): { board_slug?: string } => (r.board === undefined || r.board === null ? {} : { board_slug: slug(r) });

/** Each action: the SQL function that writes it, and its arguments from the request. */
const ACTIONS: Record<string, (r: Fields, instance: Instance) => Decided> = {
  startThread: (r, { settings }) => ({
    rpc: 'start_thread',
    args: { board_slug: slug(r), through: id(r, 'character'), title: text(r, 'title', settings.titleMaxLength), body: text(r, 'body', settings.postMaxLength), ...framing(r), ...pollDraft(r, settings) },
  }),
  post: (r, { settings }) => ({
    rpc: 'post',
    args: { in_thread: id(r, 'thread'), through: id(r, 'character'), body: text(r, 'body', settings.postMaxLength), quoting: optionalId(r, 'quote'), ...framing(r), ...pollDraft(r, settings) },
  }),
  edit: (r, { settings }) => ({
    rpc: 'edit_post',
    args: { target: id(r, 'post'), through: id(r, 'character'), body: text(r, 'body', settings.postMaxLength), ...pollDraft(r, settings, { mayRemove: true }) },
  }),
  spin: (r, { settings }) => ({
    rpc: 'spin',
    args: { origin: id(r, 'origin'), through: id(r, 'character'), title: text(r, 'title', settings.titleMaxLength), body: text(r, 'body', settings.postMaxLength, { mayBeEmpty: true }), at_post: optionalId(r, 'at'), ...framing(r), ...boardSlug(r) },
  }),
  // A barred character's apology (supabase/migrations/0130_bars_apologies.sql): the spin of the move's Act that bars it, with words of its own that the judge reads.
  apologize: (r, { settings }) => ({
    rpc: 'apologize',
    args: { in_move: id(r, 'move'), through: id(r, 'character'), title: text(r, 'title', settings.titleMaxLength), body: text(r, 'body', settings.postMaxLength), ...framing(r), ...boardSlug(r) },
  }),
  react: (r, { reactions }) => {
    const kind = r.kind;
    // An instance's kind, or a well-formed post-local key (`x-` and an emoji's code points, emoji.ts): which post-local kinds a post holds is the database's to say (react).
    if (typeof kind !== 'string' || !(reactions.some((k) => k.key === kind) || emojiOfKey(kind) !== null)) throw new Refused('kind', `there is no reaction ${JSON.stringify(kind)}`);
    if (reactions.some((k) => k.key === kind && k.retired === true)) throw new Refused('kind', `the reaction ${JSON.stringify(kind)} is retired`);
    return { rpc: 'react', args: { target: id(r, 'act'), through: id(r, 'character'), reaction: kind } };
  },
  // A ballot, and the two closes of a poll (0395): the player's own calls, since the database reads the caller. Whose poll, which options and whether it is open are its to say.
  castBallot: (r, { settings }) => ({ rpc: 'cast_ballot', args: { poll: id(r, 'poll'), through: id(r, 'character'), picks: picksOf(r, settings) } }),
  closePoll: (r) => ({ rpc: 'close_poll', args: { poll: id(r, 'poll'), through: id(r, 'character') } }),
  closePollAsAdmin: (r) => ({ rpc: 'close_poll_as_admin', args: { poll: id(r, 'poll') } }),
  turn: (r, instance) => {
    const to = r.class;
    if (typeof to !== 'string' || !instance.classes.some((c) => c.key === to)) throw new Refused('class', `there is no class ${JSON.stringify(to)}`);
    // A Turn names the class it Turns from (`showFrom`), the one it Turns to (`showTo`), both or
    // neither (supabase/migrations/0028_loud_classes.sql); an older client's "revealed" is
    // announced, naming the class it Turns from.
    if (r.loudness === 'revealed') return { rpc: 'turn', args: { through: id(r, 'character'), to_class: to, loudness: 'announced', show_from: true, show_to: false, in_thread: id(r, 'thread') } };
    const loudness = r.loudness;
    if (loudness !== 'silent' && loudness !== 'announced') throw new Refused('loudness', 'a Turn is silent or announced');
    const showFrom = flag(r, 'showFrom');
    const showTo = flag(r, 'showTo');
    if (loudness === 'silent' && (showFrom || showTo)) throw new Refused(showFrom ? 'showFrom' : 'showTo', 'a silent Turn names no class');
    // An announced Turn is posted at once (supabase/migrations/0435), so it names its thread; a silent one is posted nowhere.
    if (loudness === 'silent') {
      if (r.thread !== undefined && r.thread !== null) throw new Refused('thread', 'a silent Turn is posted nowhere');
      return { rpc: 'turn', args: { through: id(r, 'character'), to_class: to, loudness, show_from: showFrom, show_to: showTo } };
    }
    return { rpc: 'turn', args: { through: id(r, 'character'), to_class: to, loudness, show_from: showFrom, show_to: showTo, in_thread: id(r, 'thread') } };
  },
  // A silent Turn waiting is announced and committed (0435 announce_turn): where, and which of its classes it names.
  announceTurn: (r) => ({ rpc: 'announce_turn', args: { through: id(r, 'character'), in_thread: id(r, 'thread'), show_from: flag(r, 'showFrom'), show_to: flag(r, 'showTo') } }),
  withdrawTurn: (r) => ({ rpc: 'withdraw_turn', args: { through: id(r, 'character') } }),
  // A reveal of the character's own class (supabase/migrations/0027_unmask.sql): the class is read
  // where it is written, never taken from the request; the message is a caster's, plain and short.
  unmask: (r) => {
    const said = casterMessage(r.message);
    if (!said.ok) throw new Refused('message', said.why);
    return { rpc: 'unmask', args: { through: id(r, 'character'), in_thread: id(r, 'thread'), message: said.value } };
  },
  // A purchase names the slot and the price the screen showed (supabase/migrations/0139_machine.sql): the database holds the slot and
  // refuses, in plain words, a price that is no longer its own, so an admin's change between the look and the press is never charged unseen.
  buyCard: (r) => ({ rpc: 'buy_card', args: { slot: id(r, 'slot'), price: shownPrice(r) }, asService: true }),
  buyPack: (r) => ({ rpc: 'buy_pack', args: { slot: id(r, 'slot'), price: shownPrice(r) }, asService: true }),
  // A gift to a drive (supabase/migrations/0153_drives.sql, donate): the service's call for the account, as a purchase is. The drive's open time, the amounts it offers, the split and the wallet are the database's to say.
  donate: (r) => ({ rpc: 'donate', args: { through: id(r, 'character'), drive: id(r, 'drive'), amount: giftAmount(r) }, asService: true }),
  // The Trading Post (docs/plans/2026-11-21-trading-post-plan.md, Task 6; supabase/migrations/0484_trade_moves.sql): the service's call for the account, as a purchase is. The shapes are judged here in the rules' words
  // (engine/rules/trades.ts); what the caller holds, whose offer it is and whether it is open are the database's to say. `who` is the session's account, which the act edge function adds, never a field of the request.
  postOffer: (r, instance) => ({ rpc: 'post_offer', args: offerSides(r, instance), asService: true }),
  takeOffer: (r) => ({ rpc: 'take_offer', args: { offer: id(r, 'offer'), picks: offerPicks(r) }, asService: true }),
  withdrawOffer: (r) => ({ rpc: 'withdraw_offer', args: { offer: id(r, 'offer') }, asService: true }),
  playCard: (r, instance) => ({
    rpc: 'play_card',
    // The message is the card's rules' to read (decidePlay), with the target they price.
    args: played(r, instance, 'cast'),
    asService: true,
    needsTarget: true,
    play: 'cast',
  }),
  // A Use is a play on the caller's own post, written as a cast is; SQL holds whose post it is.
  useCard: (r, instance) => ({
    rpc: 'play_card',
    args: played(r, instance, 'use'),
    asService: true,
    needsTarget: true,
    play: 'use',
  }),
  // A Set carries no message: its Act says nothing, so every card set face down is alike.
  setCard: (r, instance) => ({
    rpc: 'set_card',
    args: setArgs(r, instance),
    asService: true,
    needsTarget: true,
    play: 'set',
  }),
  // A face-down card taken back to the hand (supabase/migrations/0148_card_types.sql): the service's call for the account, as set_card is; the database holds whose back it is.
  takeBack: (r) => ({ rpc: 'take_back', args: { through: id(r, 'character'), set_act: id(r, 'set') }, asService: true }),
  // The Pound (docs/plans/2026-12-21-the-pound-plan.md; supabase/migrations/0540, 0545): the player's own calls, since the database reads the caller. Whose character it is, the waits, the roster and the wallet are its to say.
  giveUp: (r) => ({ rpc: 'give_up', args: { of_character: id(r, 'character') } }),
  reclaim: (r) => ({ rpc: 'reclaim', args: { of_character: id(r, 'character') } }),
  writeLetter: (r, { classes }) => {
    const cls = r.class;
    if (typeof cls !== 'string' || !classes.some((c) => c.key === cls)) throw new Refused('class', `there is no class ${JSON.stringify(cls)}`);
    return { rpc: 'write_letter', args: { of_character: id(r, 'character'), as_class: cls, body: text({ text: typeof r.text === 'string' ? r.text.trim() : r.text }, 'text', LETTER_MAX) } };
  },
  // A drawing on a surface, and its wash (supabase/migrations/0317_surfaces.sql): the service's call for the account. The card that holds the wall reads the drawing (`input`, its own shape),
  // counts its cells and, for a draw, reads the limit from the settings rows; the database holds the rest (who plays the character, a ban, a bar, an ended play, the lock).
  draw: (r) => ({ rpc: 'draw_on_surface', args: { through: id(r, 'character'), play: id(r, 'play'), input: drawing(r) }, asService: true, needsSurface: true }),
  wash: (r) => ({ rpc: 'wash_surface', args: { through: id(r, 'character'), play: id(r, 'play'), input: drawing(r) }, asService: true, needsSurface: true }),
  createCharacter: (r, instance) => {
    const kind = characterClass(r.class, instance.classes.map((c) => c.key));
    const name = characterName(r.name);
    return { rpc: 'create_character', args: { name, class: kind, pronouns: pronouns(r) } };
  },
  createInvite: () => ({ rpc: 'create_invite', args: {} }),
  reissueInvite: (r) => {
    if (typeof r.invite !== 'number' || !Number.isSafeInteger(r.invite) || r.invite < 1) throw new Refused('invite', 'is not an invite');
    return { rpc: 'reissue_invite', args: { invite: r.invite } };
  },
  openAccount: (r) => {
    const code = r.invite ?? null;
    if (code !== null && (typeof code !== 'string' || code.length > 64)) throw new Refused('invite', 'is not an invite code');
    return { rpc: 'open_account', args: { code } };
  },
  // An admin ends a card play (supabase/migrations/0092_card_end.sql): the player's own call, since only_admins reads the caller.
  reverseCard: (r) => ({ rpc: 'reverse_card', args: { play: id(r, 'play') } }),
  // The post's author opens a present (supabase/migrations/0457_gift_boxes.sql, open_gift): the service's call for the account, as a play is; whose post it is and whether the gift lands are the database's to say.
  openGift: (r) => ({ rpc: 'open_gift', args: { box: id(r, 'box') }, asService: true }),
  // Asks what came of a press that was never answered, closing its id if it never landed: the player's own call, since the id is their account's.
  settle: (r) => ({ rpc: 'settle_request', args: { request: id(r, 'request') } }),
  saveEffect: (r) => {
    if (typeof r.state !== 'object' || r.state === null) throw new Refused('state', 'is the effect\'s state, an object');
    return { rpc: 'save_effect_state', args: { through: id(r, 'character'), on_play: id(r, 'play'), state: r.state }, asService: true, needsCardOfPlay: true };
  },
};

/** The names of the actions decide() knows. */
export const ACTION_NAMES: readonly string[] = Object.keys(ACTIONS);

/**
 * The actions whose press carries an id, so that sending it again writes once: every one but a saved effect (an old save sent again would undo a
 * newer one), opening an account (it finds its own effect), the two invites (their answer holds a code the database keeps nowhere) and `settle`.
 */
export const ONCE: ReadonlySet<string> = new Set(ACTION_NAMES.filter((name) => !['saveEffect', 'openAccount', 'createInvite', 'reissueInvite', 'settle'].includes(name)));

export function decide(request: unknown, instance: Instance): Decision {
  if (typeof request !== 'object' || request === null) return { ok: false, field: 'action', why: 'a request is an object naming its action' };
  const r = request as Fields;
  const action = typeof r.action === 'string' ? ACTIONS[r.action] : undefined;
  if (!action) return { ok: false, field: 'action', why: `the actions are ${ACTION_NAMES.join(', ')}` };
  try {
    return { ok: true, ...action(r, instance) };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, field: e.field, why: e.message };
    throw e;
  }
}
