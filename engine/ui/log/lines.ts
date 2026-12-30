/**
 * The player's log as lines (the web plan's Task 8; the log shares plan's Task 5): what Log.tsx draws
 * as the Log board's rows and Settlement.tsx as the Settlement board's summary, from one reading, so
 * the summary says nothing the log does not.
 *
 * Every line is the player's own rows, said plainly and truly ("The fiction may lie; the log never
 * does"): which Act, what it changed and how much. Nothing here is computed from a private fact of
 * anyone else's: no line counts or names who reacted, and the only classes named are the player's own
 * characters', read from the player's own rows (the class a settlement scored them as is its reasons'
 * class, and a Turn's old class is the one the announcement or that window's reasons said).
 *
 * A Turn is read from `MyCharacter.classSince`, which is the latest Turn's alone, so only a character's
 * latest Turn is a line; a rank change is read from the standing the season holds now less the lines
 * settled after it, so it is drawn for the open season's settlements and never across a season's end.
 * The standing and the log are two reads: a settlement applied between them would shift a rank line
 * by that settlement until the next load (a moment in a day; the settlement's own row is true).
 *
 * A settlement's row says the player's characters' lines; its wallet is the account's, every
 * character's lines together, and the summary says so beside one character's reasons.
 */
import { ENGINE_DEFAULT_PRONOUNS, words as pronounWords } from '../../rules/pronouns.ts';
import { matchWords, playOf as playKindOf, reachesOf } from '../../rules/cards.ts';
import { cardNameOf } from '../../rules/card-names.ts';
import { rankIndex } from '../../rules/ranks.ts';
import type { Instance, Quadrant } from '../../rules/types.ts';
import type { Act, CardEvent, FaceDownEnd, TradeShown, ConductLogRow, LogCosmetic, LogGive, LogPlace, MyBan, SurfaceLogRow, Estimate, EstimateLine, Id, Log, LogBan, LogLine, LogSettlement, MyCharacter, ScoredAs, Season, TurnAnnounced, WalletEvent, LogPage } from '../data/api.ts';
import { micros } from '../data/log-page.ts';
import { officeRole } from '../board/move-words.ts';
import { pageOf, threadHref } from '../thread/pages.ts';
import { paramsOf } from '../economy.ts';
import type { InstanceUi } from '../types.ts';
import type { WantLine } from '../../rules/trades.ts';
import { alignmentTag, playWord, rarityName } from '../cards/faces.ts';
import { shareWords, upperFirst, withArticle } from '../copy-words.ts';
import { CARD_GONE_WHY } from '../cards/marks.ts';
import { quotedWords, shortQuote, springConditions, surfaceShare, surfaceWords, whoWords } from '../cards/lens-words.ts';

/** A piece of a line's words: plain text, or a link to an Act or a thread. */
export type Segment = string | { readonly text: string; readonly href: string };

export type LineKind = 'estimate' | 'settlement' | 'turn' | 'rank' | 'bought' | 'pack' | 'played' | 'returned' | 'retired' | 'onMine' | 'saved' | 'written'
  /* The card mechanic's (docs/plans/2026-11-01-card-mechanic-design.md, section 10). */
  | 'set' | 'sprung' | 'payout' | 'setEnded' | 'caught' | 'struck' | 'gimmickEnded'
  /* The bot-card-options design, section 3: an admin ended a card play. */
  | 'ended'
  /* The Mod Bots design, sections 5 to 9: warn points filed, a ban, a report made and an appeal made, each of the player's own characters. */
  | 'infraction' | 'ban' | 'report' | 'appeal' | 'bribe'
  /* The Loser Leaves Town plan, Task 10: a decided duel on one of the player's characters, the sums of both sides and whom the settlement banned. */
  | 'duel'
  /* Card notes, part 5: a filing that landed on another character, which took the fall for the player's post. */
  | 'fallTaken'
  /* Member groups, Task 11: a staff move into a group, how it ended and an appeal's ruling on it. */
  | 'grouped'
  /* The aura-grant design, section 2: an admin gave the player Aura (docs/plans/2026-11-08-aura-grant-design.md). */
  | 'grant'
  /* The crowd pay design, section 5: crowd pay, the wallet's own line for the settlement, and the estimate's so far. */
  | 'crowd'
  /* The conduct design, section 8: an admin hid, brought back or approved the player's own post under the code of conduct. */
  | 'conduct'
  /* The cosmetics plan, Task 12: a Random Event's find, gear an admin gave, a trophy given or taken back, and a belt lost. */
  | 'found' | 'gearGranted' | 'trophy' | 'beltLost' | 'beltBack'
  /* A drive's gift, the giver's and the post's author's (docs/plans/2026-11-03-jimmy-wails-design.md, section 10). */
  | 'gift'
  /* A surface (docs/plans/2026-11-11-graffiti-design.md, sections 3 and 11): a draw on one, and a wash of one. */
  | 'drew' | 'washed'
  /* The polls plan, Task 8: the player's own ballot (cast, changed or withdrawn) and an admin's close of their poll. */
  | 'ballot' | 'pollClose' | 'threadMoved'
  /* The summoned staff plan, Task 6: a persona read the player's post and didn't answer it. */
  | 'seen'
  /* The Trading Post design, section 8: the player's own trade events, each a line of the trades source. */
  | 'trade'
  /* The Pound's plan, Task 13: what became of a character given up, and the player's own letters. */
  | 'pound' | 'letter';

/** One row of the log. */
export interface LogRow {
  readonly key: string;
  readonly kind: LineKind;
  /** ISO time, shown in UTC. */
  readonly at: string;
  readonly what: string;
  readonly details: readonly Segment[];
  /** Hundredths this line moved for the characters of the tab; null where it moved none it can say (the wallet's own lines). */
  readonly aura: number;
  /** The wallet after this line, or null where the log cannot say (an estimate; a settlement that moved no wallet). */
  readonly wallet: number | null;
  /** Whose lines these are: a row is in each of these characters' tabs, and in All; none for the account's own (a purchase), in every tab. */
  readonly characters: readonly Id[];
  /** A settlement's row: the settlement, for its breakdown. */
  readonly settlement?: LogSettlement;
  /** A ban's line while it runs and has not been appealed: the ban, which the line's "Appeal to the Boss" names (Forms.tsx's `BanAppeal`). */
  readonly appealBan?: MyBan;
  /** A report's verdict or an appeal's ruling the player can spin a thread from (the Act, and what the spin form calls it): set where the answer's Act is known (`my_reports.verdict_act`, `my_appeals.ruling_act`). */
  readonly spinAnswer?: { readonly id: Id; readonly label: string };
}

/** What the log is drawn from: the player's own reads, and the public Acts and threads its lines name. */
export interface LogData {
  readonly log: Log;
  readonly mine: readonly MyCharacter[];
  readonly estimate: Estimate | null;
  /** The open season's standing of each of the player's characters, now. */
  readonly standings: Readonly<Record<Id, number>>;
  readonly season: Season | null;
  /** The announced Turns of the player's characters. */
  readonly turns: readonly TurnAnnounced[];
  /** When the next settlement is (ISO), which a log with no line yet says its first will be; null where none is scheduled or the read failed. */
  readonly nextSettlement: string | null;
  /** The end of the newest settled window the page knows of (boot's `lastSettledAt`, public): read before the log, or beside it on a first load. Absent or null: none is known. */
  readonly lastSettled?: string | null;
  /** The Acts the lines name, and the posts the card plays among them landed on. */
  readonly acts: ReadonlyMap<Id, Act>;
  /** Names of the characters whose posts the lines name. */
  readonly names: ReadonlyMap<Id, string>;
  /** The staff characters among them (a public fact of a character): a staff setter's catching set card takes nothing. Absent, none is known to be staff. */
  readonly staff?: ReadonlySet<Id>;
  /** Titles of the threads the lines name (The System's Turn announcements). */
  readonly titles: ReadonlyMap<Id, string>;
  /** The state each play's effect was last saved with, for the saves the log reads (`effectStates`, public). */
  readonly states: ReadonlyMap<Id, unknown>;
  /** What the player's own boxes on the page hold, by the box's Act (`log_page`'s `gives`), from the first minute: how each was wrapped, and the card or gear inside. Absent: none is known, and a line reads the open Act as it did. */
  readonly gives?: ReadonlyMap<Id, LogGive>;
  /** What admins did to the player's own posts (`my_conduct_log`): newest first, read once with the first page. Absent: none. */
  readonly conduct?: readonly ConductLogRow[];
  /** The characters of those lines' versions that are known to be real ones: never a veil's stand-in. Absent: none is known. */
  readonly conductAuthors?: ReadonlySet<Id>;
  /** Since when the player has held each of their characters that was ever away (`log_page`'s `heldSince`). A character it does not name has been theirs from the beginning; absent, all have. */
  readonly heldSince?: ReadonlyMap<Id, string>;
  /** The newest settlement that holds a line or crowd pay of the player's, on whatever page (the document's `newestSettlement`); absent where none does. */
  readonly newestSettlement?: LogPage['newestSettlement'];
}

export interface Words {
  readonly instance: Instance;
  readonly ui: Pick<InstanceUi, 'reasonWords' | 'quadrantLabels' | 'cards' | 'copy' | 'packs'>;
  readonly postsPerPage: number;
  /** The economy as the server holds it now (`economyNow`): the numbers a line with none of its own is said with. */
  readonly economy: Readonly<Record<string, number>>;
  /** The time "now" is read against: the backend's (`api.now()`), so a line that says a time has passed compares it with the clock its times come from. */
  readonly now: number;
}

const MINUS = '\u2212';

/** A settlement made before its shares were kept (the log shares design, section 5): said once, on its row, which does not open. */
export const BEFORE_SHARES = 'This settlement was made before posts were kept with it.';
/** What a share is (the design, section 3), under every breakdown. */
export const SHARES_ARE = 'Each reason\'s total is exact. It is split across your posts by how the live estimate valued their reactions.';
/** Said under it for a settlement that counted by a multiplier, whether or not a vote moved: a line that said so would tell which vote had (the multiplier's design, section 3). */
export const MOVES_ARE = 'A vote that moves after it was paid is taken back, and paid again, at the multiplier it was first paid at.';

/** A multiplier as it is said: with no trailing zero. */
export const timesWords = (multiplier: number): string => `${multiplier}×`;

/** What the readout says of the multiplier the open window counts by. */
export function multiplierWords(multiplier: number): string {
  const next = 'The next settlement sets a new multiplier.';
  if (multiplier === 1) return `Aura pays its normal amount right now. ${next}`;
  return `Reactions were ${multiplier > 1 ? 'scarce' : 'plentiful'} lately, so everything your characters earn or lose at a settlement counts ${multiplier} times. ${next}`;
}

/** A settlement's multiplier after the day it scored, ", at 1.5×"; nothing for one that counted by none. */
const countedBy = (s: LogSettlement): string => (typeof s.multiplier === 'number' ? `, at ${timesWords(s.multiplier)}` : '');
/** A reason the estimate valued on no post in its window. */
export const NO_SHARES = 'Scored over the whole window, not post by post.';

/** Aura with its sign, as the board writes it: "+0.20", "−0.05", "0.00". */
export const signed = (hundredths: number) => (hundredths > 0 ? '+' : hundredths < 0 ? MINUS : '') + (Math.abs(hundredths) / 100).toFixed(2);
/** Aura without a sign: "4.72". */
export const plain = (hundredths: number) => (hundredths / 100).toFixed(2);
/** An amount of orbs as a sentence says it: "1.00 orb", "2.00 orbs". */
const orbs = (hundredths: number) => `${plain(hundredths)} ${hundredths === 100 ? 'orb' : 'orbs'}`;
/** The sentence a withdrawal's wallet event gains when the wallet's cap held some of the refunds back. */
const capSaid = (paid: WalletEvent | undefined) => (paid && paid.overflow > 0 ? ` The wallet's cap held back ${orbs(paid.overflow)} of the refunds paid with it.` : '');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Oct 29": a day in UTC, as the log's times are. */
export const utcDay = (iso: string) => { const d = new Date(iso); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`; };
/** "Oct 29 · 08:17": a day and a time in UTC, as the Log board's When (UTC) column writes them. */
export const utcWhen = (iso: string) => {
  const d = new Date(iso);
  return `${utcDay(iso)} · ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};
/**
 * When a lockout ends and when an admin ended it early (a `card_end` on its spring, where the Act is held), as the log and the alerts write times:
 * `until` is "Nov 1 · 10:00 UTC" (or "it ends" where the spring names none), `ended` "Oct 31 · 12:30 UTC" or null.
 */
export function lockoutEnd(spring: Act, acts: ReadonlyMap<Id, Act>): { readonly until: string; readonly ended: string | null } {
  /* Read from the Acts as they are now: a card_end added to the same Map later is seen (no cache keyed on the Map). */
  let end: Act | undefined;
  for (const a of acts.values()) if (a.kind === 'card_end' && a.targetActId === spring.id) end = a;
  return { until: typeof spring.payload.until === 'string' ? `${utcWhen(spring.payload.until)} UTC` : 'it ends', ended: end ? `${utcWhen(end.createdAt)} UTC` : null };
}

/** A reason's name, the instance's words before their colon ("Drew heat"), and the whole of them (what it pays for). */
export function reasonName(words: string): string {
  const head = words.split(':')[0]!.trim();
  return head === '' ? words : head;
}
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** The reason prefixes that are no class's: a card's payout, the crowd floor and the reveal perk. */
const NO_CLASS = new Set(['card', 'crowd', 'reveal']);
/** The class a settlement scored a character's lines as: their reasons' class, when every one names the same class the instance has (a card's payout, the crowd floor and the reveal perk name none). */
export function scoredAs(lines: readonly LogLine[], instance: Instance): string | null {
  /* A card's payout (`card.boost`, `card.cushion`, `card.skim`, `card.ride`) is no class's reason: a boosted, cushioned or paid character is still scored as the class its other lines name. Nor is the crowd floor's (`crowd.floor`) or the reveal perk's (`reveal.perk`): each is paid whatever the class. */
  const keys = new Set(lines.map((l) => l.reason.split('.')[0]!).filter((k) => !NO_CLASS.has(k)));
  if (keys.size !== 1) return null;
  const [key] = keys;
  return instance.classes.find((c) => c.key === key)?.key ?? null;
}

const className = (instance: Instance, key: string) => instance.classes.find((c) => c.key === key)?.name ?? key;
/** "a, b and c": a list of names in a sentence. */
const andList = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join(''));

/** A card's name after its article ("an Autocorrect"), or "a card" for a key the instance cannot name. */
const aCard = (instance: Instance, key: unknown): string => {
  const name = cardNameOf(instance, String(key));
  return name === undefined ? 'a card' : withArticle(name);
};

/** A link to an Act: a post by its number in its thread; a card play by the post it landed on. */
export function actLink(act: Act | undefined, data: Pick<LogData, 'acts' | 'names' | 'mine'> & Partial<Pick<LogData, 'titles'>>, words: Words, own?: string): Segment | null {
  if (!act) return null;
  if (act.kind === 'card') {
    const mine = data.mine.some((c) => c.id === act.character);
    const card = mine ? `your ${cardNameOf(words.instance, String(act.payload.card)) ?? 'card'}` : aCard(words.instance, act.payload.card);
    const place = placeOf(act, data);
    if (place !== null) return `${card} on ${place}`;
    const post = act.targetActId ? data.acts.get(act.targetActId) : undefined;
    const target = post && post.seq !== null ? postWords(post, data, own) : 'a post';
    const href = post && post.seq !== null ? threadHref(post.thread, pageOf(post.seq, words.postsPerPage), post.seq) : null;
    const text = `${card} on ${target}`;
    return href ? { text, href } : text;
  }
  if (act.seq === null) return null;
  return { text: postWords(act, data, own), href: threadHref(act.thread, pageOf(act.seq, words.postsPerPage), act.seq) };
}

/**
 * Where a play beyond a post landed, by its public name (design, section 9): "Gloomba", "'Thwomp appreciation'", "the Hobbies board".
 * The play's payload holds the target's id; its name is read beside the log (`names`, `titles`: a board's is kept with the threads'), and
 * a name that could not be read is said plainly. Null for a play on a post, which the lines name by its author and number.
 */
export function placeOf(play: Act, data: Pick<LogData, 'names' | 'mine'> & Partial<Pick<LogData, 'titles'>>): string | null {
  const id = (key: string) => (typeof play.payload[key] === 'string' ? play.payload[key] as Id : null);
  /* The name the card was played with is the name the line uses (play_card writes it, 0056); a play without one reads the name as it stands. */
  const said = typeof play.payload.targetName === 'string' && play.payload.targetName !== '' ? play.payload.targetName : null;
  switch (play.payload.reach) {
    case 'character': { const c = id('character'); return said ?? (c && (data.mine.find((m) => m.id === c)?.name ?? data.names.get(c))) ?? 'a character'; }
    case 'thread': { const t = id('thread'); const title = said ?? (t ? data.titles?.get(t) : undefined); return title ? `'${title}'` : 'a thread'; }
    case 'board': { const b = id('board'); const name = said ?? (b ? data.titles?.get(b) : undefined); return name ? `the ${name} board` : 'a board'; }
    default: return null;
  }
}

/**
 * What a card set face down waits for, in the words after "It waits": "to spring on a quote", "for a Whoops!", "for a Mod Bot's visit". A Move waits for a
 * quote (and the phrase it needs, where it was set with one); a set card waits for its trigger: the card its row names (`catches`), or the cards its
 * match covers; a row from before the catch was recorded, on a card with no match, says "the card it names". Null for a card with no trap, which waits
 * for nothing, and for a back set under a trigger that is gone (a reply, a reaction), which keeps the words it had.
 */
export function setWaits(e: Pick<CardEvent, 'card' | 'springs' | 'catches' | 'phrase' | 'passage' | 'who' | 'whoExcept'>, words: Pick<Words, 'instance'>, nameOf: (id: Id) => string = () => 'someone'): string | null {
  if (e.springs === false) return null;
  const rules = words.instance.cards.find((c) => c.key === e.card);
  if (!rules) return null;
  if (playKindOf(rules) === 'cast') return castWaits(e, nameOf);
  const on = rules.trap?.trigger.on as string | undefined;
  if (on === 'visit') return 'for a Mod Bot\'s visit';
  if (on === 'cast') {
    const named = e.catches ? cardNameOf(words.instance, e.catches) : undefined;
    if (named) return `for ${withArticle(named)}`;
    return !e.catches && rules.trap?.match ? `for ${matchWords(rules.trap.match, rules.rarity)}` : 'for the card it names';
  }
  return null;
}

/** What a Move waits for, said to its setter alone, every condition in full. The Anyone-but list is named here and nowhere else. */
function castWaits(e: Pick<CardEvent, 'phrase' | 'passage' | 'who' | 'whoExcept'>, nameOf: (id: Id) => string): string {
  const who = whoWords(e.who ?? [], e.whoExcept === true, nameOf);
  if (!e.passage && !who) return e.phrase ? `to spring on a quote that says \u201c${e.phrase}\u201d` : 'to spring on a quote';
  return `to spring when ${who ?? 'someone'} quotes ${e.passage ? shortQuote(e.passage, Infinity) : 'it'}${e.phrase ? ` saying ${shortQuote(e.phrase, Infinity)}` : ''}`;
}

/** "your post #43" for the post of the character whose line it is, as the Settlement board says it; "Gloomba's post #46" otherwise. */
function postWords(post: Act, data: Pick<LogData, 'names' | 'mine'>, own?: string): string {
  if (post.character !== null && post.character === own) return `your post #${post.seq}`;
  if (post.character === null) return `post #${post.seq}`;
  const mine = data.mine.find((c) => c.id === post.character);
  const name = mine?.name ?? data.names.get(post.character);
  return name ? `${name}'s post #${post.seq}` : `post #${post.seq}`;
}

/** What the cap or the floor held back of a settlement's wallet move, in plain words, or nothing. */
export function heldBack(event: WalletEvent | undefined, cap: number): string | null {
  if (!event) return null;
  if (event.overflow > 0) return `Your wallet holds at most ${plain(cap)}, so ${plain(event.overflow)} of this was not added.`;
  if (event.floored > 0) return `Your wallet cannot go below 0.00, so ${plain(event.floored)} of this loss was not taken.`;
  return null;
}

/** A character's rank change at a settlement: the standing before and after it, and the ranks they are. */
export interface RankChange {
  readonly character: Id;
  readonly before: number;
  readonly after: number;
  /** The rank's index before the settlement and after it (`Instance.ranks`). */
  readonly rankWas: number;
  readonly rankNow: number;
}

/** A character's Turn that took effect at a settlement. */
export interface TurnTaken {
  readonly character: Id;
  readonly classNow: string;
  /** The class it Turned from, where the player's own rows say it; null otherwise. */
  readonly classWas: string | null;
  /** The announcement, where The System made one. */
  readonly announced: TurnAnnounced | null;
  /** The settlement end it was due at, where a reveal made it wait for this one; null where it took effect when due. */
  readonly dueAt: string | null;
}

const sameTime = (a: string, b: string) => micros(a) === micros(b);

/** The rank changes each settlement made, by settlement id: the open season's settlements, from the standing now back. */
export function rankChanges(data: Pick<LogData, 'log' | 'standings' | 'season' | 'mine'>, instance: Instance): ReadonlyMap<number, readonly RankChange[]> {
  const out = new Map<number, RankChange[]>();
  if (!data.season || instance.ranks.length === 0) return out;
  const seasonStart = micros(data.season.startsAt);
  const newestFirst = [...data.log.settlements].sort((a, b) => micros(b.endsAt) - micros(a.endsAt));
  for (const c of data.mine) {
    let after = data.standings[c.id] ?? 0;
    for (const s of newestFirst) {
      if (micros(s.startsAt) < seasonStart) break;
      const moved = s.lines.filter((l) => l.character === c.id).reduce((sum, l) => sum + l.amount, 0);
      const before = after - moved;
      const rankWas = rankIndex(instance.ranks, before);
      const rankNow = rankIndex(instance.ranks, after);
      if (rankWas !== rankNow) out.set(s.id, [...(out.get(s.id) ?? []), { character: c.id, before, after, rankWas, rankNow }]);
      after = before;
    }
  }
  return out;
}

/** The Turns each settlement made take effect, by settlement id: each character's latest Turn, where it fell on a settlement read. */
export function turnsTaken(data: Pick<LogData, 'log' | 'mine' | 'turns'>, instance: Instance): ReadonlyMap<number, readonly TurnTaken[]> {
  const out = new Map<number, TurnTaken[]>();
  for (const c of data.mine) {
    const s = data.log.settlements.find((x) => sameTime(x.endsAt, c.classSince));
    if (!s) continue;
    const announced = data.turns.find((t) => t.character === c.id && sameTime(t.at, c.classSince)) ?? null;
    /* The window this settlement scored was played under the old class, so its reasons name it. */
    const from = announced?.was ?? scoredAs(s.lines.filter((l) => l.character === c.id), instance);
    out.set(s.id, [...(out.get(s.id) ?? []), { character: c.id, classNow: c.class, classWas: from === c.class ? null : from, announced, dueAt: c.classDueAt }]);
  }
  return out;
}

/** A settlement's lines in the order the boards say them: what it paid first, the largest first, then by reason; then what it cost. */
export function inOrder(lines: readonly LogLine[]): LogLine[] {
  return [...lines].sort((a, b) => b.amount - a.amount || (a.reason < b.reason ? -1 : a.reason > b.reason ? 1 : 0));
}

/** The words of one character's lines in a settlement, as the board's row says them: "drew heat +0.20, stole thunder +0.20". */
function scoredWords(lines: readonly LogLine[], words: Words): string {
  /* A reason that names a card (a boost's `{ card }`) keeps the card's capital: only a reason's own first word is lowered into the sentence. */
  return inOrder(lines).map((l) => {
    const said = reasonName(words.ui.reasonWords(l.reason, paramsOf(l, words.economy), l.amount));
    return `${typeof l.params?.['card'] === 'string' ? said : lowerFirst(said)} ${signed(l.amount)}`;
  }).join(', ');
}

/** A character of the player's own pronouns, as the lines say them: the engine's default where the character has set none. */
const pronounsIn = (data: LogData, id: Id) => pronounWords(data.mine.find((c) => c.id === id)?.pronouns ?? ENGINE_DEFAULT_PRONOUNS);

/**
 * The log's rows, newest first: the open window's estimate on top, then each settlement with its Turns and rank changes beside
 * it. `tab` is a character of the player's, or null for All.
 */
export function logRows(data: LogData, words: Words, cap: number, tab: Id | null): readonly LogRow[] {
  const { instance } = words;
  const nameOf = (id: Id) => data.mine.find((c) => c.id === id)?.name ?? '';
  const pronounsOf = (id: Id) => pronounsIn(data, id);
  const inTab = (ids: readonly Id[]) => tab === null || ids.length === 0 || ids.includes(tab);
  const settlementWallet = new Map<number, WalletEvent>();
  for (const e of data.log.wallet) if (e.kind === 'settlement' && e.settlement !== null) settlementWallet.set(e.settlement, e);
  const ranks = rankChanges(data, instance);
  const turns = turnsTaken(data, instance);
  const rows: LogRow[] = [];

  for (const s of data.log.settlements) {
    const lines = s.lines.filter((l) => tab === null || l.character === tab);
    const wallet = settlementWallet.get(s.id)?.balanceAfter ?? null;
    if (lines.length > 0) {
      const day = utcDay(s.startsAt);
      const byCharacter = [...new Set(lines.map((l) => l.character))].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
      const said: string[] = [];
      /* A card that named the class this window was scored as (an Off Day) says so after the character's own sentence: the player's own rows (`my_scored_as`), never a guess. */
      const named = (c: Id) => (data.log.scoredAs ?? []).filter((r) => r.settlement === s.id && r.character === c).map((r) => scoredAsWords(r, nameOf(c), words));
      if (tab !== null) {
        const cls = scoredAs(lines, instance);
        said.push(`${cls ? `Scored as ${withArticle(className(instance, cls))}` : 'Scored'} for ${day}${countedBy(s)}: ${scoredWords(lines, words)}.`, ...named(tab));
      } else {
        said.push(`Scored for ${day}${countedBy(s)}.`);
        for (const c of byCharacter) {
          const own = lines.filter((l) => l.character === c);
          const cls = scoredAs(own, instance);
          said.push(`${nameOf(c)}${cls ? ` as ${withArticle(className(instance, cls))}` : ''}: ${scoredWords(own, words)}.`, ...named(c));
        }
      }
      const held = heldBack(settlementWallet.get(s.id), cap);
      if (held) said.push(held);
      if (!s.sharesKept) said.push(BEFORE_SHARES);
      rows.push({
        key: `settlement:${s.id}`, kind: 'settlement', at: s.endsAt, what: 'Settlement', details: [said.join(' ')],
        aura: lines.reduce((sum, l) => sum + l.amount, 0), wallet, characters: byCharacter, settlement: s,
      });
    }
    for (const t of turns.get(s.id) ?? []) {
      if (!inTab([t.character])) continue;
      const details: Segment[] = [`${nameOf(t.character)} is ${withArticle(className(instance, t.classNow))} now.`];
      if (t.announced) {
        const act = data.acts.get(t.announced.act);
        const title = act ? data.titles.get(act.thread) : undefined;
        const where: Segment = act && title ? { text: title, href: act.seq !== null ? threadHref(act.thread, pageOf(act.seq, words.postsPerPage), act.seq) : threadHref(act.thread, 1) } : 'the board';
        details.push(` Announced ${t.announced.was ? `with ${pronounsOf(t.character).their} old class ` : ''}in `, where, '.');
      } else {
        details.push(' A silent Turn: no one else was told.');
      }
      if (t.dueAt) details.push(` It was due at the settlement of ${utcDay(t.dueAt)} and waited for this one: ${nameOf(t.character)} revealed after that window had ended.`);
      rows.push({ key: `turn:${s.id}:${t.character}`, kind: 'turn', at: s.endsAt, what: 'Turn took effect', details, aura: 0, wallet, characters: [t.character] });
    }
    for (const r of ranks.get(s.id) ?? []) {
      if (!inTab([r.character])) continue;
      const up = r.rankNow > r.rankWas;
      const name = (i: number) => instance.ranks[i]?.name ?? '';
      rows.push({
        key: `rank:${s.id}:${r.character}`, kind: 'rank', at: s.endsAt, what: up ? 'Rank up' : 'Rank down',
        details: [`${tab === null ? `${nameOf(r.character)}: ` : ''}${name(r.rankWas)} to ${name(r.rankNow)}. Standing ${plain(r.before)} to ${plain(r.after)} this season.`],
        aura: 0, wallet, characters: [r.character],
      });
    }
  }

  rows.push(...scoredAsRows(data, words).filter((r) => inTab(r.characters)));
  rows.push(...cardRows(data, words).filter((r) => inTab(r.characters)));
  rows.push(...modRows(data, words).filter((r) => inTab(r.characters)));
  rows.push(...groupRows(data, words).filter((r) => inTab(r.characters)));
  rows.push(...grantRows(data).filter((r) => inTab(r.characters)));
  rows.push(...crowdRows(data, words).filter((r) => inTab(r.characters)));
  rows.push(...cosmeticRows(data, words).filter((r) => inTab(r.characters)));
  rows.push(...giftRows(data, words).filter((r) => inTab(r.characters)));
  rows.push(...conductRows(data).filter((r) => inTab(r.characters)));
  rows.push(...surfaceRows(data, words).filter((r) => inTab(r.characters)));
  rows.push(...pollRows(data, words).filter((r) => inTab(r.characters)));
  rows.push(...seenRows(data, words).filter((r) => inTab(r.characters)));
  rows.push(...tradeRows(data, words));
  rows.push(...[...poundRows(data, words), ...letterRows(data, words, cap)].filter((r) => inTab(r.characters)));

  const ORDER: Record<LineKind, number> = { estimate: 0, settlement: 1, turn: 2, rank: 3, bought: 4, pack: 4, played: 4, returned: 4, retired: 4, onMine: 4, saved: 4, written: 4, set: 4, sprung: 4, payout: 4, setEnded: 4, caught: 4, struck: 4, gimmickEnded: 4, ended: 4, infraction: 4, ban: 4, duel: 4, fallTaken: 4, report: 4, appeal: 4, bribe: 4, grouped: 4, grant: 4, crowd: 4, found: 4, gearGranted: 4, trophy: 4, beltLost: 4, beltBack: 4, gift: 4, drew: 4, washed: 4, conduct: 4, ballot: 4, pollClose: 4, threadMoved: 4, seen: 4, trade: 4, pound: 4, letter: 4 };
  rows.sort((a, b) => micros(b.at) - micros(a.at) || ORDER[a.kind] - ORDER[b.kind]);
  return [...estimateRows(data, words, tab), ...rows];
}

/** The sentence a settlement's row gains for a character a card scored as a named class (an Off Day): what named it, for whom and that nothing outlasted the window. */
function scoredAsWords(r: ScoredAs, name: string, words: Words): string {
  const card = cardNameOf(words.instance, r.card) ?? 'A card';
  return `${card} named ${withArticle(className(words.instance, r.classKey))} for ${name} in this window, so it was scored as one whatever its own class. That ended with this settlement, and its own class never changed.`;
}

/**
 * A window a card named a class for, in which the character had no line at all: a row of its own at the settlement's end, so the Off Day that did nothing is not
 * a play that simply vanishes. (A character that did have lines has the sentence in its settlement's row instead.) The player's own rows, plain and true.
 */
function scoredAsRows(data: LogData, words: Words): LogRow[] {
  const nameOf = (id: Id) => data.mine.find((c) => c.id === id)?.name ?? 'one of your characters';
  const rows: LogRow[] = [];
  for (const r of data.log.scoredAs ?? []) {
    if (data.log.settlements.find((s) => s.id === r.settlement)?.lines.some((l) => l.character === r.character)) continue;
    const card = cardNameOf(words.instance, r.card) ?? 'A card';
    rows.push({
      key: `scoredAs:${r.settlement}:${r.character}:${r.play}`, kind: 'gimmickEnded', at: r.endsAt, what: `${card} on ${nameOf(r.character)} ended`,
      details: [`${nameOf(r.character)} was to be scored as ${withArticle(className(words.instance, r.classKey))} for ${utcDay(r.startsAt)}, and nothing was scored for it in that window. Its own class never changed.`],
      aura: 0, wallet: null, characters: [r.character],
    });
  }
  return rows;
}

/**
 * An admin's grant (docs/plans/2026-11-08-aura-grant-design.md, section 2): the wallet's own event of kind `grant`, in plain and true words. It belongs to the account, so it is in every tab,
 * and it says how much of it the wallet's cap held back.
 */
function grantRows(data: LogData): LogRow[] {
  const rows: LogRow[] = [];
  for (const w of data.log.wallet) {
    if (w.kind !== 'grant') continue;
    rows.push({
      key: `grant:${w.at}`, kind: 'grant', at: w.at, what: 'An admin gave you Aura',
      details: [`An admin gave you ${plain(w.change)} Aura.${w.overflow > 0 ? ` ${plain(w.overflow)} more didn't fit under your wallet's cap.` : ''}`],
      aura: w.change, wallet: w.balanceAfter, characters: [],
    });
  }
  return rows;
}

/** "6 Acts", "1 Act". */
const actCount = (n: number) => `${n} ${n === 1 ? 'Act' : 'Acts'}`;
/** Acts as links, as the log names an Act elsewhere (`actLink`), joined by commas; an Act that could not be read has no link, and the count says it was there. */
function crowdLinks(acts: readonly Id[], data: LogData, words: Words): Segment[] {
  const links = acts.flatMap((id) => { const link = actLink(data.acts.get(id), data, words); return link === null ? [] : [link]; });
  return links.flatMap((link, i): Segment[] => (i === 0 ? [link] : [', ', link]));
}

/**
 * Crowd pay (docs/plans/2026-11-20-crowd-pay-design.md, section 5): the wallet's own event of kind `crowd`, in plain and true words, with a link to each Act it paid for. It belongs to the account, so it is in
 * every tab. The Acts are the caller's own `crowd` rows for the event's settlement; it says how many there were, whether that is the most one settlement pays and how much of it the wallet's cap held back.
 * It names no one who reacted: the Acts are the posts the player reacted to, which the player knows.
 */
export function crowdRows(data: LogData, words: Words): LogRow[] {
  const rows: LogRow[] = [];
  for (const w of data.log.wallet) {
    if (w.kind !== 'crowd' || w.settlement === null) continue;
    const paidFor = (data.log.crowd ?? []).filter((c) => c.settlement === w.settlement);
    const acts = paidFor.map((c) => c.act);
    /* The cap in force when this settlement paid (`crowd_paid.most`), never today's setting: an admin's later change must not make an old line false. */
    const most = paidFor.length > 0 && paidFor.length === paidFor[0]!.most ? " That's the most one settlement pays." : '';
    const over = w.overflow > 0 ? ` ${plain(w.overflow)} more didn't fit under your wallet's cap.` : '';
    const paid = acts.length > 0 ? `You reacted to ${actCount(acts.length)} by other players and were paid ${plain(w.change)} Aura.` : `You were paid ${plain(w.change)} Aura for reacting to posts by other players.`;
    const links = crowdLinks(acts, data, words);
    rows.push({
      key: `crowd:${w.settlement}`, kind: 'crowd', at: w.at, what: 'Crowd pay',
      details: links.length === 0 ? [`${paid}${most}${over}`] : [`${paid}${most}${over} `, ...links, '.'],
      aura: w.change, wallet: w.balanceAfter, characters: [],
    });
  }
  return rows;
}

/** The card a seed renamed a copy into: the card whose `formerly` names the old one, or, where one card alone took copies at that seed, that card; undefined where it would be a guess. */
function becameOf(e: CardEvent, data: Pick<LogData, 'log'>, instance: Instance): Instance['cards'][number] | undefined {
  return instance.cards.find((c) => c.formerly?.some((f) => f.key === e.card))
    ?? (() => {
      const into = instance.cards.filter((c) => data.log.cards.some((x) => x.kind === 'renamedIn' && x.card === c.key && micros(x.at) === micros(e.at)));
      return into.length === 1 ? into[0] : undefined;
    })();
}
/** The row a card leaving the game wrote for a copy inside a present nobody had opened or ended (`card_leaves`, 0463): a `withdrawn` or `renamedOut` row naming the box's Act. Undefined for a box whose copy never left. */
const leftInBox = (data: Pick<LogData, 'log'>, box: Id | null | undefined): CardEvent | undefined =>
  box === null || box === undefined ? undefined : data.log.cards.find((c) => (c.kind === 'withdrawn' || c.kind === 'renamedOut') && c.act === box);

/**
 * What a `given` ledger row (a card or a gear a present gave the player) names: the open Act, the box's play, and whether the open's own line, "You opened a present" (`playsOnMineRows`), is built, so that this row folds into it.
 * That line is built only where the open is loaded and did `given`, the box's play is among the loaded Acts and a wrapping card's, and the box's own row (`playsOnMine`) is loaded; where any of it is not, the ledger row is the only one
 * that says the gift came, and says so itself.
 */
function giveFold(act: Id | null, data: LogData, instance: Words['instance']) {
  const open = act ? data.acts.get(act) : undefined;
  const boxId = open?.kind === 'open_gift' && typeof open.payload.box === 'string' ? open.payload.box : null;
  const boxPlay = boxId === null ? undefined : data.acts.get(boxId);
  const folded = open?.payload.did === 'given' && boxPlay?.kind === 'card' && instance.cards.find((c) => c.key === boxPlay.payload.card)?.wraps === true
    && data.log.playsOnMine.some((p) => p.play === boxId && p.reach === 'post');
  return { open, boxPlay, folded };
}

/** A name's plural as a sentence needs it: "Headbands", "Mustaches", and a name already in the plural ("Shades") as it is. */
const pluralName = (name: string) => (/s$/iu.test(name) ? name : /(x|z|ch|sh)$/iu.test(name) ? `${name}es` : `${name}s`);
/** A trophy's name inside a sentence: "The Hardcore Belt" is "the Hardcore Belt". */
export const inSentence = (name: string) => name.replace(/^The /u, 'the ');
/** A name that closes a sentence: "Whoops!" already ends it, "Baseball Cap" gets its period. */
export const endingSentence = (name: string) => (/[.!?]$/u.test(name) ? name : `${name}.`);
const PLACES = ['first', 'second', 'third'];

/**
 * The cosmetics lines (the cosmetics plan, Task 12): the rows of `cosmetic_log_rows`, which are the caller's own and name no other account. A Random Event's find says what the character found and
 * its rarity in words; an admin's gear says how many copies and the mask it went through; a trophy says who gave it, and why where the season or a met demand did; a belt lost names the character that
 * took it (public) and whose move it was; a taken-back award says an admin did. Each is true and plain: none says who reacted or any class, and none moves Aura.
 */
function cosmeticRows(data: LogData, words: Words): LogRow[] {
  const { instance } = words;
  const nameOf = (id: Id | null) => (id === null ? 'one of your characters' : data.mine.find((c) => c.id === id)?.name ?? data.names.get(id) ?? 'one of your characters');
  const gearOf = (key: string | null) => instance.gear.find((g) => g.key === key);
  const rows: LogRow[] = [];
  for (const e of data.log.cosmetics) {
    const mine = e.character !== null ? [e.character] : [];
    const row = (key: string, kind: LineKind, what: string, sentence: string, characters: readonly Id[]): LogRow =>
      ({ key, kind, at: e.at, what, details: [sentence], aura: 0, wallet: null, characters });
    const who = nameOf(e.character);
    const trophy = inSentence(e.name ?? 'a trophy');
    const role = lowerFirst(words.ui.copy.roleWord);
    const byWords = e.by === 'boss' ? `by ${e.byName === null ? role : `${e.byName}, ${role}`}` : e.by === 'season' ? 'by the season' : e.by === 'demand' ? 'by a met demand' : 'by an admin';
    if (e.kind === 'found') {
      let found: string;
      if (e.outcome === 'gear') {
        const g = gearOf(e.item);
        found = g ? `you found ${withArticle(g.name, g.pair)} (${g.rarity} gear)` : 'you found a piece of gear';
      } else if (e.outcome === 'card') {
        const c = instance.cards.find((x) => x.key === e.item);
        const gone = c ? undefined : cardNameOf(instance, String(e.item));
        found = c ? `you found ${withArticle(c.name)} (${c.rarity} card)` : gone ? `you found ${withArticle(gone)}` : 'you found a card';
      } else found = (e.text ?? 'something odd').replace(/[.!?]$/u, '');
      rows.push(row(`found:${e.id}`, 'found', `Something happened to ${who}`, `Something happened to ${who}: ${found}.`, mine));
    } else if (e.kind === 'granted') {
      const g = gearOf(e.item);
      const copies = e.copies ?? 1;
      const what = !g ? (copies === 1 ? 'a piece of gear' : `${copies} pieces of gear`) : copies === 1 ? withArticle(g.name, g.pair) : g.pair ? `${copies} pairs of ${g.name}` : `${copies} ${pluralName(g.name)}`;
      rows.push(row(`gearGranted:${e.id}`, 'gearGranted', 'An admin gave you gear', `An admin gave you ${what}${e.character === null ? '' : `, through ${who}`}.`, []));
    } else if (e.kind === 'given' || e.kind === 'unwrapped') {
      /* A gear a present gave the player, or one an admin's end of their own present gave back (0463). Plain and true: the gear and the post, never who the other player was. */
      const name = gearOf(e.item)?.name ?? 'a piece of gear';
      const act = e.act ?? e.id;
      const box = e.kind === 'given' ? giveFold(act, data, instance).boxPlay : data.acts.get(act)?.targetActId ? data.acts.get(data.acts.get(act)!.targetActId!) : undefined;
      const where = box?.targetActId ? data.acts.get(box.targetActId) : undefined;
      const place = where ? actLink(where, data, words, (e.kind === 'given' ? where.character : box?.character) ?? undefined) ?? 'a post' : null;
      if (e.kind === 'given') {
        if (giveFold(act, data, instance).folded) continue;
        rows.push({
          key: `gearGiven:${act}`, kind: 'onMine', at: e.at, what: `You got ${name} from a present`,
          details: [`You opened a present${place ? ' on ' : ''}`, ...(place ? [place] : []), ` and ${name} is in your wardrobe now.`],
          aura: 0, wallet: null, characters: where?.character ? [where.character] : [],
        });
      } else {
        /* Folded into the giver's ended row ("Your {Box} was ended", `endedRows`) exactly where that row is built: the end Act's entry is loaded and its box is not a spring. Where it is not (an older page), this plain row is the only one that says the gear came back. */
        if (data.log.ended.some((x) => x.cardEnd === act && data.acts.get(x.play)?.kind !== 'spring')) continue;
        rows.push({
          key: `gearBack:${act}`, kind: 'returned', at: e.at, what: 'A present came back',
          details: [`An admin ended your present${place ? ' on ' : ''}`, ...(place ? [place] : []), `, and ${name} is back in your wardrobe.`],
          aura: 0, wallet: null, characters: box?.character ? [box.character] : [],
        });
      }
    } else if (e.kind === 'awarded') {
      const why = e.by === 'season' ? `, for ${e.place !== null ? PLACES[e.place - 1] ?? `place ${e.place}` : 'its place'} place${e.season !== null ? ` in Season ${e.season}` : ''}` : e.by === 'demand' ? ', for posting toward it' : ` ${byWords}`;
      rows.push(row(`trophy:${e.id}`, 'trophy', `${who} was given a trophy`, `${who} was given ${trophy}${why}.`, mine));
    } else if (e.kind === 'reversed') {
      rows.push(row(`reversed:${e.id}`, 'trophy', `A trophy was taken back from ${who}`, `An admin took back ${who}'s ${e.name ?? 'trophy'}.`, mine));
    } else if (e.kind === 'beltBack') {
      rows.push(row(`beltBack:${e.id}`, 'beltBack', `${who} holds ${trophy} again`, `An admin took back ${trophy} from ${e.toName ?? 'another character'}; ${who} holds it again.`, mine));
    } else {
      const by = e.by === 'boss' ? `by ${e.byName ?? role}'s move` : byWords;
      rows.push(row(`lost:${e.id}`, 'beltLost', `${who} lost ${trophy}`, `${who} lost ${trophy} to ${e.toName ?? 'another character'}, ${by}.`, mine));
    }
  }
  return rows;
}

/**
 * A drive's gifts (docs/plans/2026-11-03-jimmy-wails-design.md, section 10): the wallet's own events `gift_out` (the giver's) and `gift_in` (the post's author's), each named by `ref`, the gift's
 * Act, whose payload holds the amount, the overhead The System kept and what arrived, in whole hundredths, public with the Act. The overhead is said as the amount the Act stored, never a
 * percent: a percent is today's setting and rounding makes it never exact, and the Act is what was done. The giver's line is read from the giver's event and the Act alone and says nothing of the
 * author's wallet or whose it is ("A response never proves a private fact"); the author's says what its own event held back. Each links the post the drive is on. The engine names no card:
 * a gift is an Act of kind `donation` on a drive's opening play, whatever card made the drive.
 */
function giftRows(data: LogData, words: Words): LogRow[] {
  const rows: LogRow[] = [];
  const mine = (id: Id | null | undefined) => id !== null && id !== undefined && data.mine.some((c) => c.id === id);
  for (const w of data.log.wallet) {
    if ((w.kind !== 'gift_out' && w.kind !== 'gift_in') || w.ref === null) continue;
    const gift = data.acts.get(w.ref);
    /* The giver's own event holds what they paid when the Act could not be read; the author's holds only what reached them. */
    const amount = typeof gift?.payload.amount === 'number' ? gift.payload.amount : w.kind === 'gift_out' ? -w.change : null;
    const overhead = typeof gift?.payload.overhead === 'number' ? gift.payload.overhead : null;
    const arrives = typeof gift?.payload.arrives === 'number' ? gift.payload.arrives : null;
    const drive = gift?.targetActId ? data.acts.get(gift.targetActId) : undefined;
    const onPost = drive?.targetActId ? data.acts.get(drive.targetActId) : undefined;
    const placed = onPost && onPost.seq !== null ? onPost : undefined;
    const href = placed ? threadHref(placed.thread, pageOf(placed.seq!, words.postsPerPage), placed.seq!) : null;
    const post = (yours: boolean): Segment => {
      const text = yours ? `your post #${placed?.seq}` : `post #${placed?.seq}`;
      return href ? { text, href } : text;
    };
    if (w.kind === 'gift_out') {
      const gave = `You gave ${plain(amount ?? 0)} to`;
      const went = overhead === null || arrives === null ? '' : arrives === 0 ? '; it all went to overhead' : `; ${plain(arrives)} reached its author after an overhead of ${plain(overhead)}`;
      rows.push({
        key: `gift:${w.ref}:gift_out`, kind: 'gift', at: w.at, what: 'You gave to a drive',
        details: placed ? [`${gave} the drive on `, post(false), `${went}.`] : [`${gave} a drive${went}.`],
        aura: w.change, wallet: w.balanceAfter, characters: gift?.character && mine(gift.character) ? [gift.character] : [],
      });
      continue;
    }
    const giver = gift?.character ? data.mine.find((c) => c.id === gift.character)?.name ?? data.names.get(gift.character) : undefined;
    const got = arrives ?? w.change + w.overflow;
    const lost = w.overflow > 0 ? `, and your wallet was full, so ${plain(w.overflow)} of it was lost` : '';
    rows.push({
      key: `gift:${w.ref}:gift_in`, kind: 'gift', at: w.at, what: 'A gift reached you',
      details: [`${giver ?? 'Someone'} gave ${amount === null ? '' : `${plain(amount)} `}to `, ...(placed ? ['the drive on ', post(true)] : ['a drive on one of your posts']), `; you received ${plain(got)}${lost}.`],
      aura: w.change, wallet: w.balanceAfter, characters: onPost?.character && mine(onPost.character) ? [onPost.character] : [],
    });
  }
  return rows;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The group lines (docs/plans/2026-11-06-member-groups-plan.md, Task 11): a staff member put one of the player's characters in a group, how that ended, and an appeal's ruling on it, in
 * plain and true words ("The fiction may lie; the log never does"), the role word from the move's office. Each links to the move's Act. The rows are the player's own
 * (`my_group_moves`), so no line names who else is in a group, and no alert goes with them. A group is named by the instance's own name for it.
 */
function groupRows(data: LogData, words: Words): LogRow[] {
  const nameOf = (id: Id) => data.mine.find((c) => c.id === id)?.name ?? 'one of your characters';
  const pronounsOf = (id: Id) => pronounsIn(data, id);
  const groups = [...words.instance.groups.ladder, ...words.instance.groups.conferred];
  const rows: LogRow[] = [];
  for (const g of data.log.groupMoves) {
    const name = nameOf(g.character);
    const group = groups.find((x) => x.key === g.group)?.name ?? g.group;
    const to = g.seq === null ? undefined : threadHref(g.thread, pageOf(g.seq, words.postsPerPage), g.seq);
    const linked = (text: string): Segment => (to === undefined ? text : { text, href: to });
    const role = officeRole(words.ui.copy, g.office ?? undefined);
    const until = g.landedUntil === null ? '' : ` until ${utcDay(g.landedUntil)}`;
    const check = g.checkAt === null ? '' : ` It stays if ${name} meets the demand by ${utcDay(g.checkAt)}.`;
    rows.push({
      key: `grouped:${g.move}`, kind: 'grouped', at: g.at, what: `${name} was put in ${group}`,
      details: [`${role} `, linked(`put ${name} in ${group}`), g.boardName === null ? `${until}.${check}` : ` and barred ${pronounsOf(g.character).them} from posting on ${g.boardName}${until}.${check}`],
      aura: 0, wallet: null, characters: [g.character],
    });
    if (g.endedWhy !== null && g.endedAt !== null) {
      const why = g.endedWhy === 'met' ? (g.demand === 'apologyAccepted' ? 'an apology was accepted' : 'its demand was met')
        : g.endedWhy === 'expired' ? 'it expired'
        : g.endedWhy === 'reversed' ? (g.endedBy === 'admin' ? 'an admin reversed it' : 'it was reversed')
        : g.endedWhy === 'unmet' ? 'the demand wasn\'t met by its check'
        : g.endedWhy === 'overturned' ? 'overturned on appeal'
        : g.endedWhy === 'superseded' ? 'it ended at the handover' : 'it was used up at the handover';
      rows.push({
        key: `grouped:${g.move}:left`, kind: 'grouped', at: g.endedAt, what: `${name} left ${group}`,
        details: [linked(`${name} left ${group}`), `: ${why}.`], aura: 0, wallet: null, characters: [g.character],
      });
    }
    if (g.ruling !== null && g.ruledAt !== null) {
      /* The hearer is the office stamped on the ruling (0157); a ruling written before the stamp names none, and no default stands in for it. */
      const hearer = g.ruledOffice === null ? null : officeRole(words.ui.copy, g.ruledOffice);
      const ruled = g.ruledUntil === null ? Number.NaN : Date.parse(g.ruledUntil);
      const result = g.ruling === 'upheld' ? 'nothing changed'
        : g.ruling === 'overturned' ? 'it ended'
        : Number.isNaN(ruled) ? null
        : ruled <= Date.parse(g.ruledAt) ? 'it ended at once' : `it now ends ${utcDay(g.ruledUntil!)}`;
      rows.push({
        key: `grouped:${g.move}:ruling`, kind: 'grouped', at: g.ruledAt, what: `Appeal ${g.ruling}`,
        details: hearer === null
          ? [linked(`${name}'s ${group}`), ` was ${g.ruling} on appeal${result === null ? '' : `: ${result}`}.`]
          : [`${hearer} ${g.ruling} `, linked(`${name}'s ${group}`), ` on appeal${result === null ? '' : `: ${result}`}.`],
        aura: 0, wallet: null, characters: [g.character],
      });
    }
  }
  return rows;
}

/**
 * What an admin did to the player's own posts under the code of conduct (the conduct design, section 8; `my_conduct_log`), in plain words and never in character. The
 * rows say which post's thread and what changed and never who reported or which admin: "An admin" is the whole of the answer. "An admin may have emailed you the
 * details" is the one honest thing to say of the mail, which waits where no admin address is set and may be refused. A hide until edited says how it ends: by an edit
 * while the character is still the player's, and only by an admin once it is somebody else's (#2457). Where the author cannot be told (a veil's stand-in), it says neither.
 */
function conductRows(data: LogData): LogRow[] {
  return (data.conduct ?? []).map((c): LogRow => {
    const title = data.titles.get(c.thread);
    const where: Segment = title === undefined ? 'a thread' : { text: title, href: threadHref(c.thread, 1) };
    const owner = data.acts.get(c.versionAct)?.character;
    const mailed = ' An admin may have emailed you the details.';
    const held = data.mine.find((m) => m.id === owner);
    const mine = held !== undefined;
    const moved = !mine && owner !== null && owner !== undefined && data.conductAuthors?.has(owner) === true;
    const untilEdit = c.outcome === 'hideUntilEdited' && mine;
    /* A character in the Pound edits nothing, so the edit waits on taking it back. */
    const away = untilEdit && held?.inPoundSince !== undefined ? ` ${held.name} is in the Pound, so you can edit it once you take ${held.name} back.` : '';
    const [what, details]: [string, readonly Segment[]] = c.outcome === 'unhide' ? ['An admin brought back your post', ['An admin brought back your post in ', where, '.']]
      : c.outcome === 'approve' ? ['An admin approved your edit', ['An admin approved your edit in ', where, '.']]
      : ["An admin hid your post", ['An admin hid your post in ', where, ` (code of conduct)${untilEdit ? ' until you edit it' : ''}.${moved ? ' Only an admin can bring it back.' : ''}${away}${mailed}`]];
    return { key: `conduct:${c.decision}`, kind: 'conduct', at: c.at, what, details: mergeText(details), aura: 0, wallet: null, characters: held ? [held.id] : [] };
  });
}

/** Text segments side by side are one (so a line without a linked title reads as one sentence). */
const mergeText = (segs: readonly Segment[]): Segment[] => segs.reduce<Segment[]>((out, s) => {
  const last = out[out.length - 1];
  if (typeof s === 'string' && typeof last === 'string') out[out.length - 1] = last + s; else out.push(s);
  return out;
}, []);

/**
 * The Mod Bots' lines (the design, section 9): the warn points filed against the player's characters, the bans laid on them, and the reports and appeals they made, each in
 * plain and true words, never in character ("The fiction may lie; the log never does"): which Act did what, the points and when they drop off. The rows are the player's
 * own (`my_infractions`, `my_bans`, `my_reports`, `my_appeals`); no line says who reacted or what anyone's class is, and no line is computed from a character that is not theirs.
 * A post is named by its number in its thread, linked, and "your" where the row is the player's own.
 */
function modRows(data: LogData, words: Words): LogRow[] {
  const now = words.now;
  const nameOf = (id: Id) => data.mine.find((c) => c.id === id)?.name ?? 'one of your characters';
  const pronounsOf = (id: Id) => pronounsIn(data, id);
  const post = (thread: Id, seq: number | null, own: boolean): Segment => (seq === null ? (own ? 'your post' : 'a post') : { text: `${own ? 'your ' : ''}post #${seq}`, href: threadHref(thread, pageOf(seq, words.postsPerPage), seq) });
  const rows: LogRow[] = [];

  for (const i of data.log.infractions) {
    const drops = Date.parse(i.expiresAt);
    const cards = i.cardRelief ?? 0;
    const left = i.points - i.relief - cards;
    const tail: string[] = [];
    if (i.relief > 0) tail.push(` An appeal took ${plural(i.relief, 'point', 'points')} off.`);
    if (cards > 0) tail.push(` Cards took ${plural(cards, 'point', 'points')} off.`);
    if (i.emptiedAt !== null) tail.push(` A ban emptied the bar on ${utcDay(i.emptiedAt)}, so ${left === 1 ? 'this point' : 'these points'} stopped counting then.`);
    rows.push({
      key: `infraction:${i.infraction}`, kind: 'infraction', at: i.at, what: `Warn points: ${plural(i.points, 'point', 'points')}`,
      /* An infraction that landed through a fall is on the character that took it, for a post that is not its own: "your post" is not said, and the line says who took the fall. */
      details: [`${i.mod ?? 'A Mod'}'s visit to `, post(i.thread, i.postSeq, !i.fallPlay), ` filed ${i.rule ?? 'a breach of the rules'}: ${plural(i.points, 'warn point', 'warn points')} for ${nameOf(i.character)}${i.fallPlay ? ', who took the fall for that post' : ''}, ${drops > now ? 'dropping off' : 'dropped off'} ${utcDay(i.expiresAt)}.`, ...tail],
      aura: 0, wallet: null, characters: [i.character],
    });
  }

  /* Why a ban was laid: the bar filled, or, for a ban a duel laid (`duel`), which broke no rule, the two sums it lost or tied on. */
  const banWhy = (b: LogBan): string => {
    const name = nameOf(b.character);
    const long = plural(b.days, 'day', 'days');
    if (!b.duel) return `${name}'s warn bar filled${b.rule ? ` with ${b.rule}` : ''}, so ${pronounsOf(b.character).they} ${pronounsOf(b.character).was} banned for ${long} and the bar was emptied.`;
    const card = cardNameOf(words.instance, b.duel.card) ?? 'a card';
    if (b.duel.own === b.duel.theirs) return `${name} tied ${card} with ${b.duel.againstName} at ${plain(b.duel.own)} Aura, and was banned for ${long}.`;
    return `${name} lost ${card} to ${b.duel.againstName}, ${plain(b.duel.own)} Aura to ${plain(b.duel.theirs)}, and was banned for ${long}.`;
  };

  /* A decided duel, one row for each side of it the player has, each in its own character's tab: nothing here says who owns either side. The sums decide what it says, as they decided the bans. */
  for (const d of data.log.duels ?? []) {
    const name = nameOf(d.character);
    const only = `The ban is on ${name} only. It did not change the warn bar, and it does not make a later ban longer.`;
    /* When each side's ban ends now, an appeal's ruling or a lift read in, so a tie's two may differ. Compared as they are said: a settlement stamps the two a microsecond apart. */
    const until = (iso: string | null) => (iso === null ? '' : ` until ${utcWhen(iso)} UTC`);
    let said: string;
    if (d.own < d.theirs) said = `${name} settled at ${plain(d.own)} Aura in this window and ${d.againstName} at ${plain(d.theirs)}, so ${name} was banned${until(d.until)}. ${only}`;
    else if (d.own > d.theirs) said = `${name} settled at ${plain(d.own)} Aura in this window and ${d.againstName} at ${plain(d.theirs)}, so ${d.againstName} was banned${until(d.againstUntil)}. ${name} was not banned.`;
    else {
      const both = d.until === null || d.againstUntil === null ? 'A tie bans both.'
        : utcWhen(d.until) === utcWhen(d.againstUntil) ? `A tie bans both, until ${utcWhen(d.until)} UTC.`
        : `A tie bans both: ${name} until ${utcWhen(d.until)} UTC and ${d.againstName} until ${utcWhen(d.againstUntil)} UTC.`;
      said = `${name} and ${d.againstName} both settled at ${plain(d.own)} Aura in this window. ${both} ${only}`;
    }
    rows.push({
      key: `duel:${d.settlement}:${d.character}:${d.play}`, kind: 'duel', at: d.endsAt, what: `${cardNameOf(words.instance, d.card) ?? 'A card'}: ${name} against ${d.againstName}`,
      details: [said], aura: 0, wallet: null, characters: [d.character],
    });
  }

  for (const b of data.log.bans) {
    const over = Date.parse(b.until) <= now;
    /* How the ban ends, by what an appeal's ruling did to it (`ruling`, 0157); a ban with no ruling, or an upheld one, ends as it was laid. */
    const ends = b.ruling === 'overturned' ? `An appeal overturned the ban on ${utcWhen(b.until)} UTC.`
      : b.ruling === 'reduced' ? `An appeal shortened the ban: it ${over ? 'ended' : 'ends'} ${utcWhen(b.until)} UTC.`
      : b.ruling === 'increased' ? `An appeal lengthened the ban: it ${over ? 'ended' : 'ends by itself'} ${utcWhen(b.until)} UTC.`
      : `The ban ${over ? 'ended by itself' : 'ends by itself'} ${utcWhen(b.until)} UTC.`;
    /* An Unban ended it (`my_bans.lifted_at`, 0361): said by the card that did, in place of "ended by itself". A live lift is always the ban's first end, so an appeal ruled after it changes nothing here. */
    const lifted = b.liftedAt != null;
    const how = lifted ? `The ban ended ${utcWhen(b.liftedAt!)} UTC, when ${(b.liftedCard ? cardNameOf(words.instance, b.liftedCard) : undefined) ?? 'a card'} was played on ${nameOf(b.character)}.` : ends;
    rows.push({
      key: `ban:${b.ban}`, kind: 'ban', at: b.at, what: `${nameOf(b.character)} was banned`,
      details: [`${banWhy(b)} ${pronounsOf(b.character).They} can read but not post, react or play cards. ${how} The ban is on ${nameOf(b.character)} only; each character has its own warn bar.`],
      aura: 0, wallet: null, characters: [b.character],
      ...(!over && !lifted && !data.log.appeals.some((a) => a.punishment === b.ban && a.refund === null) ? { appealBan: { ban: b.ban, character: b.character, until: b.until, days: b.days, rule: b.rule } } : {}),
    });
  }

  /* A filing that landed on another character, which took the fall for a post of the player's (`my_falls_taken`): the author's row, naming the taker by its public name and no one's owner. */
  for (const f of data.log.falls ?? []) {
    const taker = f.takerName ?? 'Another character';
    const name = nameOf(f.character);
    rows.push({
      key: `fallTaken:${f.infraction}`, kind: 'fallTaken', at: f.at, what: 'A fall taken for your post',
      details: [`${f.mod ?? 'A Mod'}'s visit to `, post(f.thread, f.postSeq, true), ` filed ${f.rule ?? 'a breach of the rules'}. ${taker} took the fall, so the ${plural(f.points, 'warn point', 'warn points')} landed on ${taker} and none on ${name}. The post keeps its notice.`],
      aura: 0, wallet: null, characters: [f.character],
    });
  }

  /* What a report or an appeal cost, and what came back, are the wallet's own events (`my_wallet_events`, kinds report, appeal and refund, `ref` the Act): the amounts paid then, never today's prices. */
  const paid = (kind: 'report' | 'appeal', act: Id): number | null => { const e = data.log.wallet.find((w) => w.kind === kind && w.ref === act); return e ? -e.change : null; };
  const back = (act: Id): number => data.log.wallet.filter((w) => w.kind === 'refund' && w.ref === act).reduce((n, w) => n + w.change, 0);
  const forPrice = (n: number | null) => (n === null ? '' : `, for ${plain(n)} Aura`);

  for (const r of data.log.reports) {
    const price = paid('report', r.report);
    const gone = back(r.report);
    const spent = price === null ? '' : ` The ${plain(price)} Aura was spent.`;
    const verdict = r.verdict === null
      ? (r.refund !== null ? ` ${r.mod ?? 'The Mod'} could not hear it, so your Aura came back${gone > 0 ? ` (${plain(gone)})` : ''}, and you can make it again.` : ' It has not been answered yet. If it cannot be, your Aura comes back by itself.')
      : r.verdict === 'visit' && (r.refund === 'veiled' || r.refund === 'visited')
        ? ` ${r.mod ?? 'The Mod'} judged it a visit, but no visit opened: ${r.refund === 'veiled' ? 'the post\'s author was hidden when it was judged' : 'the post had already been visited after a report on that charge, and a post is not charged twice for one breach'}. Your Aura came back${gone > 0 ? ` (${plain(gone)})` : ''}. It still counts as one of ${nameOf(r.character)}'s reports for that day.`
      : r.verdict !== 'dismissed' && r.visitOpened === false ? ` ${r.mod ?? 'The Mod'} judged it a ${r.verdict}, but no visit opened.${spent}`
      : r.verdict === 'visit' ? ` ${r.mod ?? 'The Mod'} judged it and sent a visit.`
      : r.verdict === 'dismissed' ? ` ${r.mod ?? 'The Mod'} dismissed it.${spent}`
      : ` ${r.mod ?? 'The Mod'} judged it a backfire: a visit went to ${nameOf(r.character)}'s latest post.${spent}`;
    rows.push({
      key: `report:${r.report}`, kind: 'report', at: r.at, what: 'You reported a post',
      details: [`${nameOf(r.character)} reported `, post(r.thread, r.postSeq, false), `${forPrice(price)}. The report is public.${verdict}`],
      aura: -(price ?? 0) + gone, wallet: null, characters: [r.character],
      ...(r.answer !== null ? { spinAnswer: { id: r.answer, label: r.mod === null ? 'the verdict' : `${r.mod}'s verdict` } } : {}),
    });
  }

  for (const a of data.log.appeals) {
    const price = paid('appeal', a.appeal);
    const gone = back(a.appeal);
    /* A group move is named by its group, and linked to the move's own line in the announcements, where the log holds that move; else it is "a group move". */
    const moved = a.punishmentKind === 'move' ? data.log.groupMoves.find((g) => g.move === a.punishment) : undefined;
    const movedGroup = moved ? ([...words.instance.groups.ladder, ...words.instance.groups.conferred].find((x) => x.key === moved.group)?.name ?? moved.group) : null;
    const what = a.punishmentKind === 'ban' ? 'the ban' : a.punishmentKind === 'move' ? (movedGroup === null ? 'a group move' : `the move into ${movedGroup}`) : 'the warn points';
    const came = price === null ? '' : `, and the ${plain(price)} Aura came back`;
    const ruling = a.verdict === null
      ? (a.refund !== null ? ' No one could hear it, so your Aura came back and you can appeal again.' : ' It has not been ruled on yet. If it cannot be, your Aura comes back by itself.')
      : a.verdict === 'overturned' ? ` ${a.hearer ?? 'The hearer'} overturned it${a.pointsDelta ? `: ${plural(-a.pointsDelta, 'point', 'points')} came off` : ''}${came}.`
      : a.verdict === 'upheld' ? ` ${a.hearer ?? 'The hearer'} upheld it. Nothing changed.`
      : a.verdict === 'reduced' ? ` ${a.hearer ?? 'The hearer'} reduced it${a.pointsDelta ? `: ${plural(-a.pointsDelta, 'point', 'points')} came off` : ''}.`
      : ` ${a.hearer ?? 'The hearer'} increased it${a.pointsDelta ? `: ${plural(a.pointsDelta, 'more point', 'more points')} landed` : ''}.`;
    rows.push({
      key: `appeal:${a.appeal}`, kind: 'appeal', at: a.at, what: 'You made an appeal',
      details: a.punishmentKind === 'move'
        ? [`${nameOf(a.character)} appealed `, moved?.seq == null ? what : { text: what, href: threadHref(moved.thread, pageOf(moved.seq, words.postsPerPage), moved.seq) }, `${forPrice(price)}. The plea is public.${ruling}`]
        /* A ban's post is not said to be theirs: a duel's ban is laid on the other side's post, and a filled bar's may be a fall taken for another's. */
        : [`${nameOf(a.character)} appealed ${what} from `, post(a.thread, a.postSeq, a.punishmentKind !== 'ban'), `${forPrice(price)}. The plea is public.${ruling}`],
      aura: -(price ?? 0) + gone, wallet: null, characters: [a.character],
      ...(a.answer !== null ? { spinAnswer: { id: a.answer, label: a.hearer === null ? 'the ruling' : `${a.hearer}'s ruling` } } : {}),
    });
  }

  /* A bribe that talked a visit down: the wallet's own event, named by the interception it paid for and the visit's Mod, read as public Acts. */
  for (const w of data.log.wallet) {
    if (w.kind !== 'bribe') continue;
    const attempt = w.ref ? data.acts.get(w.ref) : undefined;
    const visit = typeof attempt?.payload.visit_act === 'string' ? data.acts.get(attempt.payload.visit_act) : undefined;
    const mod = visit?.character ? data.names.get(visit.character) : undefined;
    rows.push({
      key: `bribe:${w.ref ?? w.at}`, kind: 'bribe', at: w.at, what: 'You paid a bribe',
      details: [`You paid ${plain(-w.change)} Aura to talk down ${mod ? `${mod}'s` : 'a'} visit.`],
      aura: w.change, wallet: w.balanceAfter, characters: attempt?.character && data.mine.some((c) => c.id === attempt.character) ? [attempt.character] : [],
    });
  }
  return rows;
}

/**
 * The card lines (the cards plan's Task 6): a card bought, a card played and on whose post (one of the player's own characters' posts
 * said so), a play another player landed on the player's post, and a save of its effect the card says is worth a line (a layer washed
 * clean). A card is paid for once, at the machine (#78), so a play's price is what its post added. A Stick Around certified is
 * reading, which the log does not track.
 */
function cardRows(data: LogData, words: Words): LogRow[] {
  const { instance, ui } = words;
  /* What the card says a play of it did (`CardUi.logPlay`), as one more sentence of the line; nothing where it says nothing. It is given what the
     play recorded with itself (the tokens a card that writes bought, in the play's own Act), never a number worked out from today's economy. */
  const said = (key: unknown, play: Act | undefined): string[] => {
    const config = play?.payload.config;
    const tokens = play?.payload.tokens;
    /* A drive card's play opened its drive where the drive is its own id (a later play's names the play that opened it); a play with no drive says neither. */
    const drive = play?.payload.drive;
    const starts = play?.payload.starts;
    const ends = play?.payload.ends;
    const rewindAt = play?.payload.rewind_at;
    const recorded = {
      ...(typeof tokens === 'number' && Number.isSafeInteger(tokens) ? { tokens } : {}), ...(typeof drive === 'string' ? { opened: drive === play?.id } : {}),
      ...(typeof starts === 'string' ? { starts } : {}), ...(typeof ends === 'string' ? { ends } : {}),
      ...(typeof rewindAt === 'string' ? { rewindsTo: rewindAt } : {}),
    };
    const sentence = ui.cards.find((c) => c.key === key)?.logPlay?.(typeof config === 'object' && config !== null ? config as Readonly<Record<string, unknown>> : {}, recorded);
    const stopped = endedMatch(play);
    return [...disciplineSaid(play), ...(stopped !== undefined ? [` An admin ended the match ${utcWhen(stopped)} UTC, so nobody was banned for it.`] : neverSettled(play) ? [' The match was never settled, so nobody was banned for it.'] : sentence ? [` ${sentence}`] : [])];
  };
  /* When an admin ended a duel's play before its window closed (`my_cards_ended`, no duel decided for it): the card's words for what would happen are no longer true of it. */
  const endedMatch = (play: Act | undefined): string | undefined => {
    const closes = play?.payload.ends;
    if (play === undefined || typeof closes !== 'string' || instance.cards.find((c) => c.key === play.payload.card)?.duel === undefined) return undefined;
    if (data.log.duels?.some((d) => d.play === play.id)) return undefined;
    return data.log.ended.find((e) => e.play === play.id && Date.parse(e.at) < Date.parse(closes))?.at;
  };
  /* Whether a duel can no longer be decided: a window after its own is settled and no result was written. A settlement that is only late has settled nothing past the
     match's close, so the card's words stand until then. A result goes to whoever holds the character when it is written (`my_duels`), so a match of a character
     that is no longer the player's, or that they have not held without a break since the play, says nothing here: its result may have been told to another. */
  const neverSettled = (play: Act | undefined): boolean => {
    const closes = play?.payload.ends;
    if (play === undefined || typeof closes !== 'string' || instance.cards.find((c) => c.key === play.payload.card)?.duel === undefined) return false;
    if (data.log.duels?.some((d) => d.play === play.id)) return false;
    const held = (id: Id) => {
      const since = data.heldSince?.get(id);
      return since === undefined || Date.parse(since) <= Date.parse(play.createdAt);
    };
    if (!data.mine.some((c) => (c.id === play.character || c.id === play.payload.character) && held(c.id))) return false;
    return [data.lastSettled, ...data.log.settlements.map((s) => s.endsAt)].some((at) => typeof at === 'string' && Date.parse(at) > Date.parse(closes));
  };
  /* What a play that is over when it lands (a heart, an Unban) did, from its own Act's payload as `tokens` is read: the points it took off the target's bar, or the bans it ended and when they were set to end. */
  const disciplineSaid = (play: Act | undefined): string[] => {
    if (play?.payload.instant !== true) return [];
    const target = typeof play.payload.targetName === 'string' ? play.payload.targetName : 'the character';
    const took = play.payload.took;
    if (typeof took === 'number' && Number.isSafeInteger(took)) return [` It took ${plural(took, 'warn point', 'warn points')} off ${target}'s warn bar, oldest first.`];
    const lifted = play.payload.lifted;
    if (!Array.isArray(lifted) || lifted.length === 0) return [];
    const ends = lifted.flatMap((b: unknown) => (typeof b === 'object' && b !== null && typeof (b as { until?: unknown }).until === 'string' ? [(b as { until: string }).until] : [])).sort((a, b) => Date.parse(b) - Date.parse(a));
    const when = ends[0] === undefined ? '' : `, ${lifted.length === 1 ? 'which' : 'the longest of which'} was set to end ${utcWhen(ends[0])} UTC`;
    return [lifted.length === 1 ? ` It ended ${target}'s ban${when}.` : ` It ended ${lifted.length} of ${target}'s bans${when}.`];
  };
  /* A cast a pierce got past a ward says so, from the Act's public `pierce` alone; a back it passed is the alert's to tell, never the log's. */
  const pierceSaid = (play: Act | undefined): string[] => {
    const pierce = play?.payload.pierce;
    if (typeof pierce !== 'object' || pierce === null) return [];
    const { card, ward } = pierce as { card?: unknown; ward?: unknown };
    return typeof ward === 'string' ? [` Your ${cardName(card)} got it past ${aCard(instance, ward)} that would have turned it away.`] : [];
  };
  /* A card the instance no longer has, or a play the log could not read, is said plainly: never a key, never "undefined". */
  const cardName = (key: unknown) => (typeof key === 'string' ? cardNameOf(instance, key) : undefined) ?? 'a card';
  /* A card that left the game while it sat in a present nobody had opened or ended (`card_leaves`, 0463): its copy was refunded or renamed into the giver's hand at that moment, so the box has nothing of it to give back. Said after the box's own promises, which no longer stand for it. */
  const leftSaid = (box: Id | null, card: string): string[] => {
    const left = leftInBox(data, box);
    if (left === undefined) {
      /* A card given that was renamed keeps its copy in the box, so no row names the box: the box's own read says it gives, the card's `formerly` says what it is called now, and the box is still shut and not ended. */
      const renamed = box !== null && data.gives?.get(box)?.how === 'give' ? instance.cards.find((c) => c.formerly?.some((f) => f.key === card)) : undefined;
      const over = box !== null && ([...data.acts.values()].some((a) => a.kind === 'open_gift' && a.targetActId === box) || data.log.ended.some((x) => x.play === box));
      return renamed === undefined || over ? [] : [` ${cardName(card)} has been renamed ${renamed.name} since, so the box will give ${renamed.name}.`];
    }
    const heir = left.kind === 'renamedOut' ? becameOf(left, data, instance)?.name : undefined;
    const became = left.kind !== 'renamedOut' ? null : heir === undefined ? 'another card' : withArticle(heir);
    return [` ${cardName(card)} has left the game since: your copy ${became === null ? `was refunded${left.price > 0 ? ` ${orbs(left.price)}` : ''}` : `became ${became} in your hand`}, and it will not come back from the box.`];
  };
  /* A cutting card's player says what it ended; the Gimmick's player says what ended it, and when. Both from the Act's public `cut` alone. */
  const cutSaid = (play: Act | undefined): string[] => { const cut = cutOf(play); return cut ? [` It ended the ${cardName(cut.card)} there.`] : []; };
  const cutOnMine = (play: Act | undefined, when: string): string[] => { const cut = cutOf(play); return cut ? [` It ended your ${cardName(cut.card)} early, at ${utcWhen(when)} UTC.`] : []; };
  /* The first landed cutting Act that names a play and that no admin reversed: the play's real end. */
  const cuts = cuttingIndex(data);
  const cutting = (id: Id | null): Act | undefined => (id === null ? undefined : cuts.get(id)?.[0]);
  const mine = (id: Id | null | undefined) => id !== null && id !== undefined && data.mine.some((c) => c.id === id);
  const nameOf = (id: Id | null | undefined, unknown: string) => (id ? data.mine.find((c) => c.id === id)?.name ?? data.names.get(id) ?? unknown : unknown);
  const at = (iso: string) => micros(iso);
  const rows: LogRow[] = [];
  /* Each wallet event is one card line's: two purchases at one instant and one price take one event each, in the order both were read. */
  const used = new Set<number>();
  const take = (match: (w: WalletEvent) => boolean) => {
    const i = data.log.wallet.findIndex((w, n) => !used.has(n) && match(w));
    if (i < 0) return undefined;
    used.add(i);
    return data.log.wallet[i];
  };
  /* What a purchase at the machine says after its price: the Boss's markup or markdown, when the slot was moved when it was bought (recorded with the purchase). */
  const bossSaid = (repriced: boolean | undefined) => (repriced ? ' The Boss had repriced it.' : '');
  /* A pack is one line: its pulled rows (one per card) with the pack row that holds its kind, its price and the cards in pull order. */
  const packsDone = new Set<Id>();
  /* A pack the game gave is two lines of its own, not a purchase. The gift is the pack row's, at the day it arrived, sealed. (A pack received by trade has no line of its own here: the trades source says it came.) The opening is read from the pulled rows, at their own time: the pack row
     is on the page of the gift and the pulled rows on the page of the opening, which may be another. No Aura moves on either. */
  data.log.packs.forEach((p) => {
    if (p.source !== 'welcome') return;
    rows.push({ key: `pack:gift:${p.pack}`, kind: 'pack', at: p.at, what: `Welcome gift: a sealed ${ui.packs[p.kind]?.name ?? 'pack'}`, details: [], aura: 0, wallet: null, characters: [] });
  });
  data.log.cards.forEach((e, i) => {
    /* A trade's escrow and exchange rows are the trades source's line (`tradeRows`), once. The server leaves them out of this source; a page that carried one would not say it twice. */
    if (TRADE_KINDS.has(e.kind)) return;
    /* A card an Event found is the Event's line (`cosmeticRows`), once. */
    if (e.kind === 'found') return;
    /* A seed's rows (the card retirement design, section 4): a renamed copy's `renamedIn` is the `renamedOut`'s line's, and a withdrawn copy in a pack is its opening's. */
    if (e.kind === 'renamedIn') return;
    /* A card a present gave the player is the open's line, "You opened a present" (`playsOnMineRows`), once, but only where that line is built: the box's row is among the loaded rows and the open Act is loaded.
       Where either is not (the box on an older page, the open's read failing or waiting), this row is the only one that says the card came, so it says so, plainly. */
    if (e.kind === 'given') {
      const { open, boxPlay, folded } = giveFold(e.act, data, words.instance);
      if (folded) return;
      const where = boxPlay?.targetActId ? data.acts.get(boxPlay.targetActId) : undefined;
      rows.push({
        key: `given:${e.act ?? i}`, kind: 'onMine', at: e.at, what: `You got ${cardName(e.card)} from a present`,
        details: [`You opened a present${where ? ' on ' : ''}`, ...(where ? [actLink(where, data, words, where.character ?? undefined) ?? 'a post'] : []), ` and ${cardName(e.card)} is in your hand now.`],
        aura: 0, wallet: null, characters: where?.character ? [where.character] : [],
      });
      return;
    }
    const sameSeed = (x: CardEvent) => x.kind === e.kind && x.card === e.card && x.pack === undefined && micros(x.at) === at(e.at);
    if (e.kind === 'withdrawn' && e.pack === undefined) {
      const group = data.log.cards.filter(sameSeed);
      if (group[0] !== e) return;
      const total = group.reduce((sum, x) => sum + x.price, 0);
      /* The seed's one wallet event for this account (every card's refunds together), so a cap that held some back is said. */
      const paid = data.log.wallet.find((w) => w.kind === 'withdrawal' && at(w.at) === at(e.at));
      const held = capSaid(paid);
      rows.push({
        key: `withdrawn:${e.card}:${e.at}`, kind: 'retired', at: e.at, what: `${cardName(e.card)} was withdrawn from the game`,
        details: [`${group.length === 1 ? 'Your copy was' : `Your ${group.length} copies were`} refunded ${orbs(total)}.${held}`], aura: total, wallet: paid?.balanceAfter ?? null, characters: [],
      });
      return;
    }
    if (e.kind === 'renamedOut') {
      const group = data.log.cards.filter(sameSeed);
      if (group[0] !== e) return;
      const became = becameOf(e, data, words.instance);
      /* "another card" stands for a name the page cannot read, and takes no article before it. */
      const now = became?.name ?? 'another card';
      const n = group.length;
      rows.push({
        key: `renamed:${e.card}:${e.at}`, kind: 'retired', at: e.at, what: `${cardName(e.card)} is now ${now}`,
        details: [n === 1 ? `Your copy is ${became ? withArticle(now) : now} now.` : `Your ${n} copies are ${became ? pluralName(now) : 'other cards'} now.`], aura: 0, wallet: null, characters: [],
      });
      return;
    }
    if (e.kind === 'bought') {
      const spent = take((w) => w.kind === 'purchase' && at(w.at) === at(e.at) && w.change === -e.price);
      rows.push({
        key: `bought:${i}`, kind: 'bought', at: e.at, what: `You bought ${cardName(e.card)}`, details: [`From the ${ui.copy.shopName}, for ${plain(e.price)}.${bossSaid(e.repriced)}`],
        aura: -e.price, wallet: spent?.balanceAfter ?? null, characters: [],
      });
      return;
    }
    /* A card a catching set card of the player's took: the card went to the player's hand, and cost nothing (the spring's line says what sprang). */
    if (e.kind === 'caught') {
      const spring = e.act ? data.acts.get(e.act) : undefined;
      const took = typeof spring?.payload.caught === 'string' ? data.acts.get(spring.payload.caught) : undefined;
      const trapped = spring?.targetActId ? data.acts.get(spring.targetActId) : undefined;
      const setter = nameOf(spring?.character, 'your character');
      rows.push({
        key: `caught:${e.act}`, kind: 'caught', at: e.at, what: `You caught ${cardName(e.card)}`,
        details: spring
          ? [`${setter}'s ${cardName(spring.payload.card)} caught ${nameOf(took?.character, 'someone')}'s ${cardName(e.card)} on `, (trapped && actLink(trapped, data, words, spring.character ?? undefined)) ?? 'a post', `; the ${cardName(e.card)} went to ${setter}'s hand.`]
          : [`A card set face down caught ${aCard(instance, e.card)}; it went to your hand.`],
        aura: 0, wallet: null, characters: spring?.character ? [spring.character] : [],
      });
      return;
    }
    if (e.kind === 'pulled' || e.kind === 'withdrawn') {
      if (!e.pack || packsDone.has(e.pack)) return;
      packsDone.add(e.pack);
      const bought = data.log.packs.find((p) => p.pack === e.pack);
      /* Pull order is the pack row's when it is on this page; the pulled rows only say which pack, since they are read at one instant in no order of their own. */
      const names = (bought?.contents.length ? bought.contents : data.log.cards.filter((c) => (c.kind === 'pulled' || c.kind === 'withdrawn') && c.pack === e.pack).map((c) => c.card)).map(cardName);
      const list = andList(names);
      /* A card in it that was withdrawn is refunded at opening (open_pack): a line of the opening's own, plain and true. */
      const gone = data.log.cards.filter((c) => c.kind === 'withdrawn' && c.pack === e.pack);
      const refunded = gone.reduce((sum, c) => sum + c.price, 0);
      const goneSaid = gone.length === 0 ? '' : ` ${gone.length === 1 ? '1 card in it was' : `${gone.length} cards in it were`} withdrawn and refunded ${orbs(refunded)}.${capSaid(data.log.wallet.find((w) => w.kind === 'withdrawal' && at(w.at) === at(e.at)))}`;
      const source = bought?.source ?? e.packSource;
      if (source === 'welcome') {
        rows.push({ key: `pack:opened:${e.pack}`, kind: 'pack', at: e.at, what: `You opened your ${ui.packs[bought?.kind ?? e.packKind ?? '']?.name ?? 'pack'}`, details: [`${list}.${goneSaid}`], aura: refunded, wallet: null, characters: [] });
        return;
      }
      /* A pack received by trade (0486): the player neither bought it nor was given it, so its opening is the one line, at no cost; the getting is the trades source's line. */
      if (source === 'traded') {
        rows.push({ key: `pack:opened:${e.pack}`, kind: 'pack', at: e.at, what: `You opened ${withArticle(ui.packs[bought?.kind ?? e.packKind ?? '']?.name ?? 'pack')} you got in a trade`, details: [`${list}.${goneSaid}`], aura: refunded, wallet: null, characters: [] });
        return;
      }
      const spent = bought ? take((w) => w.kind === 'purchase' && at(w.at) === at(bought.at) && w.change === -bought.price) : undefined;
      rows.push({
        key: `pack:${e.pack}`, kind: 'pack', at: e.at, what: `You bought ${withArticle(ui.packs[bought?.kind ?? '']?.name ?? 'pack')}`,
        details: [`${list}. From the ${ui.copy.shopName}${bought ? `, for ${plain(bought.price)}` : ''}.${bossSaid(bought?.repriced)}${goneSaid}`],
        aura: (bought ? -bought.price : 0) + refunded, wallet: spent?.balanceAfter ?? null, characters: [],
      });
      return;
    }
    /* A card back in the hand. From a face-down card (a take-back, its Act the take-back; or a back whose time passed, with no Act) it is the setter's
       end row's line (setEndRows), whose words say it. From a play the old voice did not answer (its Act the play), its price went back to the
       caster's wallet (the refund's own event, `ref` the play) and its card to the hand: its own line, after the play's; the card is the
       instance's, and the engine names none. */
    if (e.kind === 'returned') {
      const acted = e.act ? data.acts.get(e.act) : undefined;
      const refund = data.log.wallet.find((w) => w.kind === 'refund' && w.ref === e.act);
      /* A gift the post's author opened that could not land: the open's own words say why, and the card is back in the giver's hand. What it cost was paid at the wrap and is not refunded. */
      if (acted?.kind === 'open_gift') {
        const box = acted.targetActId ? data.acts.get(acted.targetActId) : undefined;
        const boxPost = box?.targetActId ? data.acts.get(box.targetActId) : undefined;
        const why = typeof acted.payload.why === 'string' && acted.payload.why !== '' ? acted.payload.why : null;
        rows.push({
          key: `returned:${e.act}`, kind: 'returned', at: e.at, what: `Your ${cardName(e.card)} came back`,
          details: [`On `, (boxPost && actLink(boxPost, data, words, box?.character ?? undefined)) ?? 'a post', `, the post's author opened your ${cardName(box?.payload.card)}, and your ${cardName(e.card)} could not land${why ? `: ${why}` : ''}. It is back in your hand${e.price > 0 ? `, and what it cost, ${plain(e.price)}, is refunded. What you paid for ${cardName(box?.payload.card)} itself is not` : ''}.`],
          aura: e.price, wallet: refund?.balanceAfter ?? null, characters: box?.character ? [box.character] : [],
        });
        return;
      }
      if (e.act === null || (acted ? acted.kind !== 'card' : refund === undefined)) return;
      const actedPost = acted?.targetActId ? data.acts.get(acted.targetActId) : undefined;
      const where = (acted ? placeOf(acted, data) : null) ?? (actedPost ? actLink(actedPost, data, words, acted?.character ?? undefined) : null);
      const handed = acted?.payload.handedBack as { card?: unknown } | null | undefined;
      if (acted && typeof handed === 'object' && handed !== null && typeof handed.card === 'string') {
        rows.push({
          key: `returned:${e.act}`, kind: 'returned', at: e.at, what: `Your ${cardName(e.card)} came back`,
          details: [`The ${cardName(handed.card)} on `, where ?? 'a post', ' gave your card back.'],
          aura: 0, wallet: null, characters: acted.character ? [acted.character] : [],
        });
        return;
      }
      const back = refund && refund.change > 0 ? `so your ${plain(refund.change)} came back, and the card is back in your hand.` : 'so the card is back in your hand.';
      rows.push({
        key: `returned:${e.act}`, kind: 'returned', at: e.at, what: `Your ${cardName(e.card)} came back`,
        details: [`The old voice didn't answer for your ${cardName(e.card)} on `, where ?? 'a post', `, ${back}`],
        aura: refund?.change ?? 0, wallet: refund?.balanceAfter ?? null, characters: acted?.character ? [acted.character] : [],
      });
      return;
    }
    const play = e.act ? data.acts.get(e.act) : undefined;
    const post = play?.targetActId ? data.acts.get(play.targetActId) : undefined;
    const caster = play?.character ?? null;
    /* The card a present holds, bought at the wrap (design 1.4): its row names the box's Act, whose own card is the present. Said plainly: what it cost and what comes back. */
    const boxCard = play?.kind === 'card' && typeof play.payload.card === 'string' && instance.cards.find((c) => c.key === play.payload.card)?.wraps === true ? play.payload.card : null;
    /* The open Act of the box (public): it names what was inside and how it ended, for every outcome, and is the only thing the giver's own reads say of a box's contents once it is open. */
    const opening = boxCard === null ? undefined : [...data.acts.values()].find((a) => a.kind === 'open_gift' && a.targetActId === e.act);
    const inside = opening?.payload.inside as { readonly card?: unknown; readonly gear?: unknown; readonly became?: unknown } | undefined;
    /* What the giver's own box holds, read before any open (`gives`, the caller's own boxes alone). */
    const give = e.act === null ? undefined : data.gives?.get(e.act);
    if (boxCard !== null && play && boxCard !== e.card) {
      const writes = instance.cards.find((c) => c.key === e.card)?.writes !== undefined;
      const place = post ? actLink(post, data, words, caster ?? undefined) : null;
      /* A card to give carries no price, and so does a Move that costs nothing: the box's own read (`gives`, on every page) says which it is, so the line says how it was wrapped from the first minute; only a box with no such read (a payload older than the field) is told from its open, or from its price, as before. */
      /* The box's own read says how it was wrapped from the first minute (`gives`); a box older than that read says it on its open, and an open written before a box could give has no `how` and was a spring. */
      const given = give !== undefined ? give.how === 'give' : opening?.payload.how === 'give';
      const sprung = give !== undefined ? !given : opening === undefined ? e.price > 0 : !given;
      rows.push({
        key: `wrapped:${e.act}:${e.card}`, kind: 'played', at: e.at, what: `You wrapped ${cardName(e.card)}${given ? ' to give' : ''} in ${cardName(boxCard)}`,
        details: [`As ${nameOf(caster, 'one of your characters')}, you left ${cardName(boxCard)} on `, place ?? 'a post', ` with ${cardName(e.card)} inside, for the post's author to open. `,
          e.price > 0 ? `${cardName(e.card)} cost ${plain(e.price)} more${writes ? ', for the words it writes' : ''}, paid now.` : `${cardName(e.card)} cost nothing more.`,
          sprung
            ? ` If the author opens the box and the card cannot land, it comes back to your hand and what it cost is refunded; the box's own price is not. If an admin ends the box, the card comes back and nothing is refunded. Nothing is refunded for a box left unopened.`
            : ' If an admin ends the box, it comes back to you. Nothing comes back for a box left unopened.',
          ...leftSaid(e.act, e.card)],
        aura: -e.price, wallet: null, characters: caster ? [caster] : [],
      });
      return;
    }
    /* The box's own row: the giver's line for the open ("Your present was opened"), read from this row and the open Act alone, and for a gear the wrap's row, which no other row of the giver's names (a gear leaves no card row). No ledger row names a landing, and none is needed. */
    if (boxCard !== null && play && boxCard === e.card && (opening || give?.gear)) {
      const place = post ? actLink(post, data, words, caster ?? undefined) : null;
      const gearKey = give?.gear ?? (typeof inside?.gear === 'string' ? inside.gear : null);
      const gearName = gearKey === null ? null : instance.gear.find((g) => g.key === gearKey)?.name ?? 'a piece of gear';
      if (gearName !== null) {
        rows.push({
          key: `wrapped:${e.act}:gear`, kind: 'played', at: e.at, what: `You wrapped ${gearName} in ${cardName(boxCard)}`,
          details: [`As ${nameOf(caster, 'one of your characters')}, you left ${cardName(boxCard)} on `, place ?? 'a post', ` with ${gearName} inside, for the post's author to open. ${gearName} cost nothing more. If an admin ends the box, it comes back to your wardrobe. Nothing comes back for a box left unopened.`],
          aura: 0, wallet: null, characters: caster ? [caster] : [],
        });
      }
      const author = nameOf(opening?.character, "The post's author");
      /* An open written before it named what was inside leaves the gift to the wrap's own read (`gives`) or the wrap's other card row; "a card" only where nothing names it. */
      const wrapped = give?.card ?? data.log.cards.find((c) => c.act === e.act && c.card !== boxCard && c.kind === 'played')?.card;
      const said = opening === undefined ? null : opening.payload.did === 'landed' ? `${cardName(inside?.card ?? wrapped)} landed.`
        : opening.payload.did === 'given' ? `${author} got your ${gearName ?? cardName(inside?.card)}${typeof inside?.became === 'string' ? `, now called ${cardName(inside.became)}` : ''}.` : null;
      /* A gift whose card had left the game by the open has no `returned` row (nothing of it was written), so this is the giver's only line for it, and for the price that came back with it. */
      if (opening?.payload.did === 'returned' && opening.payload.why === CARD_GONE_WHY && !data.log.cards.some((c) => c.kind === 'returned' && c.act === opening.id)) {
        const refund = data.log.wallet.find((w) => w.kind === 'refund' && w.ref === opening.id);
        rows.push({
          key: `returned:${opening.id}`, kind: 'returned', at: opening.createdAt, what: 'Your present could not open its card',
          details: [`${author} opened your present on `, place ?? 'a post', `, but ${cardName(inside?.card ?? wrapped)} had left the game.${refund && refund.change > 0 ? ` ${orbs(refund.change)} for it came back to you.` : ''}`],
          aura: refund?.change ?? 0, wallet: refund?.balanceAfter ?? null, characters: caster ? [caster] : [],
        });
      }
      /* A gift that went back is the returned row's. */
      if (opening !== undefined && said !== null) {
        rows.push({
          key: `opened:${opening.id}`, kind: 'played', at: opening.createdAt, what: 'Your present was opened',
          details: [`${author} opened your present on `, place ?? 'a post', `: ${said}`],
          aura: 0, wallet: null, characters: caster ? [caster] : [],
        });
      }
    }
    /* A play beyond a post is named by its target's public name, and says nothing of the post it sits on. */
    const place = play ? placeOf(play, data) : null;
    const link = place ?? (post ? actLink(post, data, words, caster ?? undefined) : null);
    const ownOther = place === null && mine(post?.character) && post?.character !== caster;
    const paid = take((w) => w.kind === 'play' && w.ref === e.act);
    /* A card set face down: its card is the setter's own row, said only to them. */
    if (play?.kind === 'set') {
      const waits = setWaits(e, words, (id) => data.mine.find((c) => c.id === id)?.name ?? data.names.get(id) ?? 'someone');
      rows.push({
        key: `set:${e.act}`, kind: 'set', at: e.at, what: `You set ${cardName(e.card)} face down`,
        /* A card with no trap says so (my_card_ledger's `springs`); a row with no `springs` keeps the trap's words. */
        details: [`${cardName(e.card)} set face down on `, link ?? 'your post',
          e.springs === false ? '. It never springs, and ends by itself.' : waits ? `. It waits ${waits}, and ends by itself if none comes.` : '. It springs once, or ends by itself.'],
        aura: -e.price, wallet: paid?.balanceAfter ?? null, characters: caster ? [caster] : [],
      });
      return;
    }
    /* A play a trap caught: what the cast cost, and that nothing came back. The price the card was bought at is not quoted: it is the machine's own, one of possibly several the player paid (the design, section 5). */
    const catchOf = data.log.caught.find((c) => c.play === e.act);
    if (catchOf) {
      const cost = plain(e.price);
      /* Where the card went, only for a spring that says it caught (`did`, from the face-down Moves on): a play caught before had its card spent, and keeps its old words.
         The setter is the spring's character, public with it, never an account; a staff setter takes nothing. */
      const spring = data.acts.get(catchOf.spring);
      const setter = spring?.payload.did === 'caught' ? spring.character : null;
      const fate = setter ? (data.staff?.has(setter) ? ', and the card is spent' : `, and went to ${nameOf(setter, 'the setter')}`) : '';
      rows.push({
        key: `caught:${e.act}`, kind: 'caught', at: e.at, what: `Your ${cardName(e.card)} was caught`,
        details: [`Your ${cardName(e.card)} on `, link ?? 'a post', ` was caught by ${aCard(words.instance, catchOf.trap)}${fate}; the cast cost ${cost}, and nothing came back${setter ? ' to you' : ''}.`],
        aura: -e.price, wallet: paid?.balanceAfter ?? null, characters: caster ? [caster] : [],
      });
      return;
    }
    /* A Use with a time up says when it ended, once that time has passed, whichever use card it was (the design's section 10: "a timed end"). */
    const ends = typeof play?.payload.ends === 'string' ? play.payload.ends : null;
    /* A scored-as card's end is its window's: the settlement's row (or the row of its own, `scoredAsRows`) says it, so no second row says it ended. */
    const cutAct = cutting(e.act);
    /* A match an admin ended has its own line (`endedRows`); this one would say it ran to its time. */
    if ((cutAct || (ends && Date.parse(ends) <= words.now)) && endedMatch(play) === undefined && !instance.cards.find((c) => c.key === e.card)?.scoresAs) {
      rows.push({
        key: `gimmickEnded:${e.act}`, kind: 'gimmickEnded', at: cutAct ? cutAct.createdAt : ends!, what: `${cardName(e.card)}${place ? ` on ${place}` : ''} ended`,
        /* A card that keeps (`CardRules.keeps`) says what it left: the posts written while it was up keep it. Not a play an admin ended (its `ended` entry, `my_cards_ended`): no post keeps that. A play cut early says what cut it, in place of its timed end. */
        details: cutAct
          ? [`${cardName(e.card)} on `, link ?? 'your post', `. ${upperFirst(aCard(instance, cutAct.payload.card))} ended it early.${instance.cards.find((c) => c.key === e.card)?.keeps === true ? ' Posts written while it was up keep it.' : ''}`]
          : [`${cardName(e.card)} on `, link ?? 'your post', instance.cards.find((c) => c.key === e.card)?.keeps === true && !data.log.ended.some((x) => x.play === e.act) ? ' ended. Posts written while it was up keep it.' : ' ended.'],
        aura: 0, wallet: null, characters: caster ? [caster] : [],
      });
    }
    rows.push({
      key: `played:${e.act ?? i}`, kind: 'played', at: e.at, what: `You played ${cardName(e.card)}${place ? ` on ${place}` : ''}`,
      details: [
        `As ${nameOf(caster, 'one of your characters')}, on `, link ?? 'a post', '. ',
        e.price > 0 ? `This play cost ${plain(e.price)} more.` : 'This play cost nothing more.',
        ...said(e.card, play), ...pierceSaid(play), ...cutSaid(play),
      ],
      aura: -e.price, wallet: paid?.balanceAfter ?? null, characters: [caster, ownOther ? post!.character : null].filter((c): c is Id => c !== null),
    });
    /* A lockout back that this play sprang (the play names the spring, `lockedOut`): the caster is told, in the spring's own facts. */
    const sprungBy = e.act ? data.acts.get(e.act)?.payload.lockedOut : undefined;
    const locking = typeof sprungBy === 'string' && data.acts.get(sprungBy)?.payload.did === 'lockedOut' ? data.acts.get(sprungBy) : undefined;
    if (locking) {
      const t = lockoutEnd(locking, data.acts);
      const trapped = locking.targetActId ? data.acts.get(locking.targetActId) : undefined;
      rows.push({
        key: `lockedOut:${e.act}`, kind: 'struck', at: locking.createdAt, what: `A face-down card locked you out of a thread`,
        details: [`The ${cardName(locking.payload.card)} on `, (trapped && actLink(trapped, data, words, caster ?? undefined)) ?? link ?? 'a post', ` locked ${nameOf(typeof locking.payload.locks === 'string' ? locking.payload.locks : caster, 'one of your characters')} out of this thread until ${t.until}.${t.ended === null ? '' : ` An admin ended it at ${t.ended}.`}`],
        aura: 0, wallet: null, characters: caster ? [caster] : [],
      });
    }
  });
  for (const p of data.log.playsOnMine) {
    const play = data.acts.get(p.play);
    const post = data.acts.get(p.post);
    /* A play a trap caught did nothing: the spring's own line (setEndRows) says what it caught. */
    if (play && typeof play.payload.caught === 'string') continue;
    /* A trap's strike on the player's post: the trap is public once it has sprung, and so is the post it was set on. */
    const spring = typeof play?.payload.spring === 'string' ? data.acts.get(play.payload.spring) : undefined;
    if (spring) {
      const trapped = spring.targetActId ? data.acts.get(spring.targetActId) : undefined;
      const landedOn = (play ? placeOf(play, data) : null) ?? (post && actLink(post, data, words, post.character ?? undefined)) ?? 'your post';
      /* A face-down card sprang on a quote: the setter's character is the spring's, public with it; the line names no account. */
      if (spring.payload.did === 'landed') {
        const by = typeof spring.payload.by === 'string' ? data.acts.get(spring.payload.by) : undefined;
        rows.push({
          key: `struck:${p.play}`, kind: 'struck', at: p.at, what: 'A face-down card struck your post',
          details: [`${nameOf(spring.character, 'Someone')}'s face-down ${cardName(spring.payload.card)} on `, (trapped && actLink(trapped, data, words)) ?? 'a post', ' sprang when ',
            (by && actLink(by, data, words, post?.character ?? undefined)) ?? 'a post', ` quoted ${quotedWords(springConditions(spring.payload))}, and landed on `, landedOn, '.'],
          aura: 0, wallet: null, characters: post?.character ? [post.character] : [],
        });
        continue;
      }
      rows.push({
        key: `struck:${p.play}`, kind: 'struck', at: p.at, what: 'A trap struck your post',
        details: [`${upperFirst(aCard(words.instance, spring.payload.card))} on `, (trapped && actLink(trapped, data, words)) ?? 'a post',
          ` laid ${cardName(play?.payload.card)} on `, (post && actLink(post, data, words, post.character ?? undefined)) ?? 'your post', '.'],
        aura: 0, wallet: null, characters: post?.character ? [post.character] : [],
      });
      continue;
    }
    const message = typeof play?.payload.message === 'string' && play.payload.message.trim() !== '' ? play.payload.message.trim() : null;
    /* A present left on the player's post (design 1.4): that one was left and that only its author can open it, never the card inside, which no one but its giver can read until the open. */
    if (p.reach === 'post' && play?.kind === 'card' && instance.cards.find((c) => c.key === play.payload.card)?.wraps === true) {
      /* The box's own end, where the Acts that ended it are held: the author's open (it landed or went back), or an admin's end. After either the box is not waiting, and its line says so. */
      const opening = [...data.acts.values()].find((a) => a.kind === 'open_gift' && a.payload.box === p.play);
      const adminEnded = !opening && (data.log.ended.some((x) => x.play === p.play) || [...data.acts.values()].some((a) => a.kind === 'card_end' && a.targetActId === p.play));
      const place = (post && actLink(post, data, words, post.character ?? undefined)) ?? 'your post';
      const giver = nameOf(play.character, 'Someone');
      rows.push({
        key: `onMine:${p.play}`, kind: 'onMine', at: p.at, what: 'A present on your post',
        details: [`${giver} left a present on `, place, opening ? '. You opened it.' : adminEnded ? '. An admin ended it, so it is gone.' : '. Only you can open it, from the post. What is inside stays hidden until you do.'],
        aura: 0, wallet: null, characters: post?.character ? [post.character] : [],
      });
      /* An open that sent the gift back is the author's own Act and lands no play of the giver's, so no other line is theirs: it says they opened it, why it could not land, and that it went back. The open Act names the card (`inside`), for every outcome. */
      if (opening && opening.payload.did === 'returned') {
        const why = typeof opening.payload.why === 'string' && opening.payload.why !== '' ? opening.payload.why : null;
        const inside = opening.payload.inside as { readonly card?: unknown } | undefined;
        const gift = typeof inside?.card === 'string' ? inside.card : undefined;
        rows.push({
          key: `onMine:${opening.id}`, kind: 'onMine', at: opening.createdAt, what: 'A present went back',
          /* The card is named from the open Act's own `inside`; an open written before that was added names none, and the line says what is true without it. */
          details: gift && opening.payload.why === CARD_GONE_WHY ? [`You opened a present from ${giver} on `, place, `: it held ${cardName(gift)}, which had left the game.`]
            : gift ? [`You opened a present from ${giver} on `, place, `: it was ${cardName(gift)}, which could not land${why ? `: ${why}` : ''}, so it went back to ${giver}.`]
            : [`You opened a present from ${giver} on `, place, `. It could not land${why ? `: ${why}` : ''}, so it went back to ${giver}.`],
          aura: 0, wallet: null, characters: post?.character ? [post.character] : [],
        });
      }
      /* An open that gave a card or a gear lands no play of the giver's, so it is the author's own row: what was inside is in their hand or their wardrobe now. The player's own `given` ledger row is this line, not another. */
      if (opening && opening.payload.did === 'given') {
        const inside = opening.payload.inside as { readonly card?: unknown; readonly gear?: unknown; readonly became?: unknown } | undefined;
        const gearKey = typeof inside?.gear === 'string' ? inside.gear : null;
        const item = gearKey === null ? cardName(inside?.card) : instance.gear.find((g) => g.key === gearKey)?.name ?? 'a piece of gear';
        /* A card given that was renamed while the box waited: the open names the key it was wrapped as (`card`) and the key the opener got (`became`). */
        const renamed = gearKey === null && typeof inside?.became === 'string' ? cardName(inside.became) : null;
        rows.push({
          key: `onMine:${opening.id}`, kind: 'onMine', at: opening.createdAt, what: 'You opened a present',
          details: [`You opened a present from ${giver} on `, place, renamed === null ? `: it was ${item}, and it's in your ${gearKey === null ? 'hand' : 'wardrobe'} now.` : `: it held ${item}, now called ${renamed}, and it's in your hand.`],
          aura: 0, wallet: null, characters: post?.character ? [post.character] : [],
        });
      }
      continue;
    }
    /* A gift the post's author opened, landed as the giver's own play (its payload names the open that landed it): the author's own act, said as theirs, naming the gift now that it is open. */
    const landedBy = p.reach === 'post' && typeof play?.payload.opened === 'string' ? data.acts.get(play.payload.opened) : undefined;
    if (play && landedBy?.kind === 'open_gift') {
      rows.push({
        key: `onMine:${p.play}`, kind: 'onMine', at: p.at, what: 'You opened a present',
        details: [`You opened a present from ${nameOf(play.character, 'someone')} on `, (post && actLink(post, data, words, post.character ?? undefined)) ?? 'your post', `: it was ${cardName(play.payload.card)}${message ? `, with the message “${message}”` : ''}.`, ...said(play.payload.card, play), ...cutOnMine(play, p.at)],
        aura: 0, wallet: null, characters: post?.character ? [post.character] : [],
      });
      continue;
    }
    /* A play on one of the player's characters or on a thread one of them started: named by the target, and by no caster. */
    if (p.reach !== 'post') {
      const target = p.reach === 'thread' ? (p.targetName ? `'${p.targetName}'` : 'a thread') : p.targetName ?? 'a character';
      rows.push({
        key: `onMine:${p.play}`, kind: 'onMine', at: p.at, what: `A card on your ${p.reach}`,
        details: [`${cardName(play?.payload.card)} was played on ${target}${message ? `, with the message “${message}”` : ''}.`, ...said(play?.payload.card, play), ...cutOnMine(play, p.at)],
        aura: 0, wallet: null, characters: p.targetCharacter ? [p.targetCharacter] : [],
      });
      continue;
    }
    rows.push({
      key: `onMine:${p.play}`, kind: 'onMine', at: p.at, what: 'A card on your post',
      details: [`${nameOf(play?.character, 'Someone')} played ${cardName(play?.payload.card)} on `, (post && actLink(post, data, words, post.character ?? undefined)) ?? 'your post', `${message ? `, with the message “${message}”` : ''}.`, ...said(play?.payload.card, play), ...cutOnMine(play, p.at)],
      aura: 0, wallet: null, characters: post?.character ? [post.character] : [],
    });
  }
  /* A post the author wrote, named by its number and linked: the words of a line about a card's text on it ("your post #3" where it says whose). */
  const postRef = (post: Act | undefined, whose: string): Segment =>
    post && post.seq !== null ? { text: `${whose}post #${post.seq}`, href: threadHref(post.thread, pageOf(post.seq, words.postsPerPage), post.seq) } : whose === '' ? 'a post' : 'your post';
  for (const s of data.log.saves) {
    const play = data.acts.get(s.play);
    const post = data.acts.get(s.post);
    const said = ui.cards.find((c) => c.key === play?.payload.card)?.logSave?.(data.states.get(s.play));
    if (!said) continue;
    if ('verb' in said) {
      /* The author's own act, said as theirs: "You erased <card> on post #3." */
      rows.push({
        key: `saved:${s.play}`, kind: 'saved', at: s.savedAt, what: said.what,
        details: [`You ${said.verb} ${cardName(play?.payload.card)} on `, postRef(post, ''), '.'],
        aura: 0, wallet: null, characters: post?.character ? [post.character] : [],
      });
      continue;
    }
    rows.push({
      key: `saved:${s.play}`, kind: 'saved', at: s.savedAt, what: said.what,
      details: [`${nameOf(play?.character, 'Someone')}'s ${cardName(play?.payload.card)} on `, (post && actLink(post, data, words, post.character ?? undefined)) ?? 'your post', `. ${said.said}`],
      aura: 0, wallet: null, characters: post?.character ? [post.character] : [],
    });
  }
  /* What a card that writes did to the author's post (`my_posts_written_on`): the play's first text continued the post (whatever version it came
     on), a text after an earlier text is the card again, and the failure that ended the play did not take. A failure the play survived, and a
     failed regeneration after a text, kept things as they were and are no line. The words are the card's own. */
  for (const x of data.log.writes) {
    const play = data.acts.get(x.play);
    const post = data.acts.get(x.post);
    const hooks = ui.cards.find((c) => c.key === play?.payload.card)?.logWritten;
    if (!hooks || (x.failed && !x.over)) continue;
    const card = cardName(play?.payload.card);
    const key = `written:${x.play}:${x.version}`;
    const characters = post?.character && mine(post.character) ? [post.character] : [];
    if (x.failed) rows.push({ key, kind: 'written', at: x.at, what: `${card} did not take`, details: [`${card} on `, postRef(post, ''), ` ${hooks.failed}.`], aura: 0, wallet: null, characters });
    else if (x.opening) rows.push({ key, kind: 'written', at: x.at, what: `${card} continued your post`, details: [`${card} on `, postRef(post, 'your '), ` ${hooks.continued}.`], aura: 0, wallet: null, characters });
    else rows.push({ key, kind: 'written', at: x.at, what: `Your edit got a new ${card}`, details: ['Your edit of ', postRef(post, ''), ` ${hooks.again(card)}.`], aura: 0, wallet: null, characters });
  }
  rows.push(...setEndRows(data, words, take));
  rows.push(...endedRows(data, words));
  return rows;
}

/**
 * What was drawn and washed on a surface, for the player's own characters (`my_draws`, `my_walls_drawn_on`), in plain words and true, never in character: the drawer's own draw, the post's author's
 * "<name> drew on your post", the author's own wash and the washer's line to a drawer whose draw it cut. A share is a count of cells, public in the Acts: a draw's own cells at the time it landed
 * and a wash's cells uncovered, so a line never changes. The words are the card's (`CardUi.logDraw`, `CardUi.logWash`) and the engine's own where it gives none. A row for a character that is not the
 * player's is none (the views answer only the player's own, so this holds a third character's log empty whatever it is handed), and no line says who owns a character or a class.
 */
function surfaceRows(data: LogData, words: Words): LogRow[] {
  const rows: LogRow[] = [];
  const mine = (id: Id) => data.mine.some((c) => c.id === id);
  const nameOf = (id: Id | null | undefined, unknown: string) => (id ? data.mine.find((c) => c.id === id)?.name ?? data.names.get(id) ?? unknown : unknown);
  const post = (r: SurfaceLogRow, text: (post: Act | undefined) => string): Segment => {
    const p = data.acts.get(r.post);
    return p && p.seq !== null ? { text: text(p), href: threadHref(p.thread, pageOf(p.seq, words.postsPerPage), p.seq) } : text(undefined);
  };
  const said = (r: SurfaceLogRow) => surfaceWords(words.ui.cards.find((c) => c.key === data.acts.get(r.play)?.payload.card));
  /* Where the drawer is the post's own player's other character, the views read the line once (the drawer's), so a draw is "yours" by `mine` alone. */
  const lines = [...(data.log.draws ?? []).map((r) => ({ r, own: true })), ...(data.log.wallsDrawn ?? []).map((r) => ({ r, own: false }))];
  for (const { r, own } of lines) {
    if (!mine(r.mine)) continue;
    const w = said(r);
    const base = { at: r.at, aura: 0, wallet: null, characters: [r.mine] };
    const author = nameOf(data.acts.get(r.post)?.character, 'Someone');
    if (r.kind === 'draw' && own) {
      rows.push({
        ...base, key: `drew:${r.act}:${r.mine}`, kind: 'drew', what: `You ${w.verb} a post`,
        details: [`You ${w.verb} `, post(r, (p) => (p && p.seq !== null ? `${author}'s post #${p.seq}` : 'a post')), ` (${surfaceShare(r.cells, w.surface)}).`],
      });
    } else if (r.kind === 'draw') {
      const drawer = nameOf(r.character, 'Someone');
      rows.push({
        ...base, key: `wallDrew:${r.act}:${r.mine}`, kind: 'drew', what: `${drawer} ${w.verb} your post`,
        details: [`${drawer} ${w.verb} `, post(r, (p) => (p && p.seq !== null ? `your post #${p.seq}` : 'your post')), ` (${surfaceShare(r.cells, w.surface)}).`],
      });
    } else if (r.kind === 'wash') {
      rows.push({
        ...base, key: `washed:${r.act}:${r.mine}`, kind: 'washed', what: `You ${w.washVerb} your post`,
        details: r.cells > 0
          ? [`You ${w.washVerb} ${surfaceShare(r.cells, w.surface)} off `, post(r, (p) => (p && p.seq !== null ? `your post #${p.seq}` : 'your post')), '.']
          : [`You ${w.washVerb} `, post(r, (p) => (p && p.seq !== null ? `your post #${p.seq}` : 'your post')), ', and nothing came off.'],
      });
    } else {
      const washer = nameOf(r.character, 'Someone');
      rows.push({
        ...base, key: `cut:${r.act}:${r.mine}`, kind: 'washed', what: `${washer} ${w.washVerb} your ${w.noun}`,
        details: [`${washer} ${w.washVerb} your ${w.noun} on `, post(r, (p) => (p && p.seq !== null ? `their post #${p.seq}` : 'their post')), '.'],
      });
    }
  }
  return rows;
}

/** The landed cutting Acts no admin reversed (a `card_end` in `data.log.ended`), by the play each names, earliest first: read once for a set of rows. */
function cuttingIndex(data: LogData): ReadonlyMap<Id, readonly Act[]> {
  const reversed = new Set(data.log.ended.map((x) => x.play));
  const index = new Map<Id, Act[]>();
  for (const a of [...data.acts.values()].filter((x) => x.kind === 'card' && !reversed.has(x.id)).sort((x, y) => Date.parse(x.createdAt) - Date.parse(y.createdAt))) {
    const cut = cutOf(a);
    if (cut) index.set(cut.play, [...(index.get(cut.play) ?? []), a]);
  }
  return index;
}

/**
 * What a landed cutting card's Act names (its public `cut`: the Gimmick's play and the Gimmick's card), or null for any other Act. Read from the Act's payload alone.
 */
function cutOf(play: Act | undefined): { readonly play: Id; readonly card: string } | null {
  const cut = play?.payload.cut;
  if (typeof cut !== 'object' || cut === null) return null;
  const { play: target, card } = cut as { play?: unknown; card?: unknown };
  return typeof target === 'string' && typeof card === 'string' ? { play: target, card } : null;
}

/**
 * The cards an admin ended (`my_cards_ended`): plain and true, never in character. The caster's player is told it was ended and that
 * nothing came back; the one it landed on is told whose card it was. A reversal between two other players is in neither's view, so no
 * line. Each line follows to the play (`actsFollowed` reads the post it landed on), but a post is named by its author from the view, so
 * a post that could not be read is still named.
 */
function endedRows(data: LogData, words: Words): LogRow[] {
  const cardName = (key: unknown) => (typeof key === 'string' ? cardNameOf(words.instance, key) : undefined) ?? 'a card';
  const cuts = cuttingIndex(data);
  /* An admin's end of a lockout has its words in the lockout's own lines ("An admin ended it at {time}.", from the card_end this entry names), so it adds none. */
  return data.log.ended.filter((e) => data.acts.get(e.play)?.kind !== 'spring').map((e): LogRow => {
    const play = data.acts.get(e.play);
    const post = play?.targetActId ? data.acts.get(play.targetActId) : undefined;
    const mine = e.side === 'onMine';
    const named = e.targetName ?? '';
    let place: Segment[];
    switch (e.reach) {
      case 'character': place = [mine ? `your character${named ? ` ${named}` : ''}` : named || 'a character']; break;
      case 'thread': place = [`${mine ? 'your' : 'the'} thread${named ? ` '${named}'` : ''}`]; break;
      case 'board': place = [`the ${named || 'a'} board`]; break;
      default: {
        const own = mine || (post?.character != null && data.mine.some((c) => c.id === post.character));
        const owner = own ? 'your post' : e.postAuthorName ? `${e.postAuthorName}'s post` : 'a post';
        place = post && post.seq !== null
          ? [{ text: `${owner} #${post.seq}`, href: threadHref(post.thread, pageOf(post.seq, words.postsPerPage), post.seq) }]
          : [owner];
      }
    }
    const card = cardName(e.card);
    /* An admin's end of a cutting card brings its Gimmick back for the rest of its time: the Gimmick's player is told so, from the cut's public facts and the Gimmick's own `ends`. */
    const cut = mine ? cutOf(play) : null;
    const cutEnds = cut ? data.acts.get(cut.play)?.payload.ends : undefined;
    /* Said only where nothing else ended the Gimmick: no other landed cutter names it, and no admin ended it itself (its own row tells that). */
    const up = cut !== null && !cuts.has(cut.play) && !data.log.ended.some((x) => x.play === cut.play);
    const back = up && cut && typeof cutEnds === 'string'
      ? [Date.parse(cutEnds) > words.now ? ` Your ${cardName(cut.card)} is back up until ${utcWhen(cutEnds)} UTC.` : ` Your ${cardName(cut.card)} came back and has since ended.`]
      : [];
    /* A gift box an admin ended gives its gift back (reverse_card, 0463), so the giver's line says what is back and keeps the true cost sentence: the box's price is never refunded, nor a sprung Move's. The gift is named from the giver's own read of the box (`gives`), or from the `returned` row the end wrote. */
    const give = data.gives?.get(e.play);
    /* The `returned` row the end wrote names the card that came back, which is the new card for a given card that was renamed; the box's own read names the card as it was wrapped. */
    const backCard = data.log.cards.find((c) => c.kind === 'returned' && c.act === e.cardEnd)?.card ?? give?.card;
    const gearKey = give?.gear ?? data.log.cosmetics.find((c) => c.kind === 'unwrapped' && c.act === e.cardEnd)?.item ?? undefined;
    /* A box whose card had left the game was settled when it left (`card_leaves`): the copy was refunded, or renamed into the giver's hand, and the end returned nothing of it. */
    const left = leftInBox(data, e.play);
    const leftEnd = left === undefined ? undefined
      : left.kind === 'withdrawn' ? ` ${cardName(left.card)} had already left the game and was refunded${left.price > 0 ? ` ${orbs(left.price)}` : ''} to you; the box's cost is not refunded.`
      : ` ${cardName(left.card)} had already left the game and became ${becameOf(left, data, words.instance)?.name ?? 'another card'} in your hand; the box's cost is not refunded.`;
    const boxEnd = leftEnd !== undefined ? leftEnd : gearKey !== undefined ? ` ${words.instance.gear.find((g) => g.key === gearKey)?.name ?? 'A piece of gear'} is back in your wardrobe; the box's cost is not refunded.`
      : backCard !== undefined ? ` ${cardName(backCard)} is back in your hand; ${give?.how === 'give' ? "the box's cost is" : "the box's cost, and the cost of a Move in it, are"} not refunded.`
      : ' Its cost and the card are not refunded.';
    return {
      key: `ended:${e.cardEnd}`, kind: 'ended', at: e.at,
      what: mine ? `${e.casterName ?? 'Someone'}'s ${card} was ended` : `Your ${card} was ended`,
      details: mine
        ? [`An admin ended ${e.casterName ?? 'someone'}'s ${card} on `, ...place, '.', ...back]
        : [`An admin ended your ${card} on `, ...place, `.${boxEnd}`],
      aura: 0, wallet: null,
      characters: [e.character],
    };
  });
}

const TRIGGERED: Readonly<Record<string, string>> = { cast: 'a cast', reaction: 'a reaction', reply: 'a reply', quote: 'a quote', visit: 'a visit' };

/**
 * What became of the copy of a back that ended by its time, in the words after "nothing sprang it". It came back only where the ledger says so: `my_card_ledger` shows a `returned` row (no Act) at the instant the
 * back ended, so on the same page of the log, and shows none for a back a seed had already moved (`card_leaves`). That move is a `renamedOut` or `withdrawn` row naming the back's play, dated at the seed, so
 * it can be on an older page nobody has loaded: the line then says only what the instance's lists prove, a rename for a key a card's `formerly` names and either move for any other key that left.
 */
function unsprungCopy(e: FaceDownEnd, data: Pick<LogData, 'log'>, instance: Instance): string {
  const { cards } = data.log;
  const name = cardNameOf(instance, e.card) ?? 'a card';
  const moved = cards.find((c) => c.act === e.play && (c.kind === 'renamedOut' || c.kind === 'withdrawn'));
  if (moved?.kind === 'withdrawn') return `. Its copy had already been refunded, when ${name} was withdrawn from the game.`;
  if (!moved && cards.some((c) => c.kind === 'returned' && c.act === null && c.card === e.card && sameTime(c.at, e.endedAt))) return ', and it came back to your hand.';
  const heir = instance.cards.find((c) => c.formerly?.some((f) => f.key === e.card));
  if (moved || heir !== undefined) {
    /* The card it became at that seed, which a later seed may have renamed again: the one card that took copies then, or the one of them that lists the old key and none of the others (it may have taken the copy over from one of those later). */
    const took = moved ? [...new Set(cards.filter((c) => c.kind === 'renamedIn' && sameTime(c.at, moved.at)).map((c) => c.card))] : [];
    const into = took.length === 1 ? took[0] : took.find((key) => key === heir?.key && !took.some((k) => heir.formerly?.some((f) => f.key === k)));
    const became = into === undefined ? undefined : cardNameOf(instance, into);
    return `. Its copy had already become ${became === undefined ? 'another card' : withArticle(became)} in your hand, when ${name} was renamed.`;
  }
  return instance.withdrawn.some((w) => w.key === e.card) ? `. Its copy had already become another card or been refunded, when ${name} left the game.` : '.';
}

/**
 * The end of each card the player set face down: a spring (what it landed on, what it caught, or the visit it ended), or its time with nothing
 * springing it. A spring written before the face-down Moves has an `outcome` and no `did`, and keeps its old words: a payout's line says what
 * reached the wallet, from the player's own wallet event for the spring; a strike says what it laid.
 */
function setEndRows(data: LogData, words: Words, take: (match: (w: WalletEvent) => boolean) => WalletEvent | undefined): LogRow[] {
  const rules = (key: unknown) => words.instance.cards.find((c) => c.key === key);
  const cardName = (key: unknown) => (typeof key === 'string' ? cardNameOf(words.instance, key) : undefined) ?? 'a card';
  const nameOf = (id: Id | null | undefined) => (id ? data.mine.find((c) => c.id === id)?.name ?? data.names.get(id) ?? 'someone' : 'someone');
  const rows: LogRow[] = [];
  for (const e of data.log.setEnds) {
    const post = data.acts.get(e.post);
    const own = post?.character ?? undefined;
    const on = (post && actLink(post, data, words, own)) ?? 'your post';
    const characters = own ? [own] : [];
    const spring = e.spring ? data.acts.get(e.spring) : undefined;
    if (e.endedBy === 'taken back') {
      rows.push({ key: `setEnded:${e.play}`, kind: 'setEnded', at: e.endedAt, what: `You took back ${cardName(e.card)}`, details: [`You took back ${cardName(e.card)} from `, on, '.'], aura: 0, wallet: null, characters });
      continue;
    }
    if (!e.spring) {
      rows.push({ key: `setEnded:${e.play}`, kind: 'setEnded', at: e.endedAt, what: `${cardName(e.card)} ended`, details: [`${cardName(e.card)} on `, on, ` ended; nothing sprang it${unsprungCopy(e, data, words.instance)}`], aura: 0, wallet: null, characters });
      continue;
    }
    const did = spring?.payload.did;
    if (did === 'landed' || did === 'caught' || did === 'ended' || did === 'rode' || did === 'returned' || did === 'lockedOut') {
      const by = typeof spring?.payload.by === 'string' ? data.acts.get(spring.payload.by) : undefined;
      if (did === 'ended') {
        rows.push({ key: `sprung:${e.play}`, kind: 'sprung', at: e.endedAt, what: `Your ${cardName(e.card)} sprang`, details: [`${cardName(e.card)} on `, on, ' sprang when a Mod Bot\'s visit began, and ended the visit.'], aura: 0, wallet: null, characters });
        continue;
      }
      if (did === 'lockedOut' && spring) {
        const played = by;
        const move = cardName(played?.payload.card);
        const who = nameOf(typeof spring.payload.locks === 'string' ? spring.payload.locks : played?.character);
        const t = lockoutEnd(spring, data.acts);
        rows.push({
          key: `sprung:${e.play}`, kind: 'sprung', at: e.endedAt, what: `Your ${cardName(e.card)} sprang`,
          details: [`${cardName(e.card)} on `, on, ` sprang when ${who} played ${move} on it. ${move} landed, and ${who} ${t.ended === null ? 'is' : 'was'} locked out of the thread until ${t.until}.${t.ended === null ? '' : ` An admin ended it at ${t.ended}.`}`],
          aura: 0, wallet: null, characters,
        });
        continue;
      }
      if (did === 'returned') {
        const cast = typeof spring?.payload.by === 'string' ? data.acts.get(spring.payload.by) : undefined;
        const move = cardName(cast?.payload.card);
        rows.push({
          key: `sprung:${e.play}`, kind: 'sprung', at: e.endedAt, what: `Your ${cardName(e.card)} sprang`,
          details: [`${cardName(e.card)} on `, on, ` sprang when ${nameOf(cast?.character)} cast ${move} on it. ${move} landed, and its card went back to its caster's hand.`],
          aura: 0, wallet: null, characters,
        });
        continue;
      }
      if (did === 'rode') {
        const rode = typeof spring?.payload.by === 'string' ? data.acts.get(spring.payload.by) : undefined;
        const move = cardName(rode?.payload.card);
        const outcome = rules(e.card)?.trap?.outcome;
        const share = outcome?.kind === 'ride' ? outcome.share : undefined;
        const named = typeof spring?.payload.quadrant === 'string';
        const kind = named ? words.ui.quadrantLabels[spring.payload.quadrant as Quadrant] : undefined;
        rows.push({
          key: `sprung:${e.play}`, kind: 'sprung', at: e.endedAt, what: `Your ${cardName(e.card)} sprang`,
          details: [`${cardName(e.card)} on `, on, ` sprang when ${nameOf(rode?.character)} cast ${move} on it. ${move} landed as usual, and its caster keeps what it earns. Each vote ${named ? `of ${kind ?? 'the kind it named'} ` : ''}it draws pays you ${share === undefined ? 'a share of a vote' : shareWords(share)}, in each settlement's lines.`],
          aura: 0, wallet: null, characters,
        });
        continue;
      }
      if (did === 'caught') {
        const took = typeof spring?.payload.caught === 'string' ? data.acts.get(spring.payload.caught) : undefined;
        const card = cardName(took?.payload.card);
        rows.push({
          key: `sprung:${e.play}`, kind: 'sprung', at: e.endedAt, what: `Your ${cardName(e.card)} sprang`,
          details: [`${cardName(e.card)} on `, on, ` sprang when ${nameOf(took?.character)} cast ${card} on it. It caught the ${card}, which is in your hand now.`],
          aura: 0, wallet: null, characters,
        });
        continue;
      }
      /* A Move lands at its card's first reach: on the quoting post, its character, its thread or its board. */
      const reach = reachesOf(words.instance.cards.find((c) => c.key === e.card) ?? {})[0] ?? 'post';
      const quoter = by?.character ? nameOf(by.character) : null;
      const landed: Segment[] = reach === 'post' ? [(by && actLink(by, data, words)) ?? 'the post that quoted it']
        : reach === 'character' ? [quoter ?? 'the quoting post\'s character'] : [reach === 'thread' ? 'the thread it quoted in' : 'the board it quoted on'];
      rows.push({
        key: `sprung:${e.play}`, kind: 'sprung', at: e.endedAt, what: `Your ${cardName(e.card)} sprang`,
        details: [`${cardName(e.card)} on `, on, ` sprang when ${quoter ?? 'a post'} quoted ${quotedWords(springConditions(spring?.payload ?? {}))}, and landed on `, ...landed, '.'],
        aura: 0, wallet: null, characters,
      });
      continue;
    }
    const outcome = (spring?.payload.outcome as { do?: string } | undefined)?.do;
    const caught = typeof spring?.payload.caught === 'string' ? data.acts.get(spring.payload.caught) : undefined;
    const by = typeof spring?.payload.by === 'string' ? data.acts.get(spring.payload.by) : undefined;
    if (caught) {
      const paid = outcome === 'payout' ? take((w) => (w.kind === 'trap' || w.kind === 'trapSystem') && w.ref === e.spring) : undefined;
      /* A staff card nobody paid for: The System pays, and the line states what the wallet event credited (the wallet's cap can cut it below the base price), so {n} is read from that row, never priced here (the staff roster design, section 7). */
      const stop = (name: string) => (/[.!?]$/.test(name) ? name : `${name}.`);
      const bySystem = paid?.kind === 'trapSystem';
      rows.push({
        key: `sprung:${e.play}`, kind: paid ? 'payout' : 'sprung', at: e.endedAt, what: `Your ${cardName(e.card)} sprang`,
        details: bySystem
          ? [`Your ${cardName(e.card)} caught ${nameOf(caught.character)}'s ${stop(cardName(caught.payload.card))} ${upperFirst(words.ui.copy.gameWord)} paid you ${plain(paid.change)} Aura.`]
          : [`${cardName(e.card)} caught ${nameOf(caught.character)}'s ${cardName(caught.payload.card)} on `, on, paid ? `; ${signed(paid.change)} to your wallet.` : '.'],
        aura: paid?.change ?? 0, wallet: paid?.balanceAfter ?? null, characters,
      });
      continue;
    }
    const struck = outcome === 'strike' ? (spring?.payload.outcome as { card?: string }).card : undefined;
    const trigger = TRIGGERED[String(spring?.payload.trigger)] ?? 'something';
    rows.push({
      key: `sprung:${e.play}`, kind: 'sprung', at: e.endedAt, what: `Your ${cardName(e.card)} sprang`,
      details: struck
        ? [`${cardName(e.card)} on `, on, ` sprang on ${trigger}, and laid ${cardName(struck)} on `, (by && actLink(by, data, words)) ?? 'the post that sprang it', '.']
        : [`${cardName(e.card)} on `, on, ` sprang on ${trigger}.`],
      aura: 0, wallet: null, characters,
    });
  }
  return rows;
}

/** The open window's estimate, a row per line: each reaction's own amount at its own time, before the settlement's own adjustments. */
function estimateRows(data: LogData, words: Words, tab: Id | null): LogRow[] {
  const lines = (data.estimate?.lines ?? []).filter((l) => tab === null || l.character === tab);
  const asOf = data.estimate?.asOf ?? new Date(0).toISOString();
  /* Crowd pay so far (the estimate's `crowd`, null where none): the wallet's, so in every tab, at the estimate's time. */
  const crowd = data.estimate?.crowd ?? null;
  const crowdLinked = crowd === null ? [] : crowdLinks(crowd.acts, data, words);
  const crowdRow: LogRow[] = crowd === null ? [] : [{
    key: 'estimate:crowd', kind: 'estimate', at: asOf, what: 'Estimate', aura: crowd.amount, wallet: null, characters: [],
    details: [`Crowd pay so far: ${actCount(crowd.acts.length)}, ${plain(crowd.amount)} Aura.${crowdLinked.length > 0 ? ' ' : ''}`, ...crowdLinked, ...(crowdLinked.length > 0 ? ['.'] : [])],
  }];
  return [...crowdRow, ...lines
    .map((l, i) => ({ l, i, at: l.at !== undefined ? new Date(l.at).toISOString() : asOf }))
    .sort((a, b) => micros(b.at) - micros(a.at) || a.i - b.i)
    .map(({ l, i, at }) => ({
      key: `estimate:${i}`, kind: 'estimate' as const, at, what: 'Estimate', details: estimateWords(l, data, words, tab),
      aura: l.amount, wallet: null, characters: [l.character],
    }))];
}

/** The card ledger's kinds that belong to a trade: the trades source says each, so the card lines do not. */
const TRADE_KINDS: ReadonlySet<string> = new Set(['escrowed', 'unescrowed', 'traded_out', 'traded_in']);

/** "Nov 2026" from a pack's month, `YYYY-MM` in UTC; the month as it came where it is not one. */
export const monthWords = (month: string): string => {
  const m = /^(\d{4})-(\d{2})$/u.exec(month);
  const name = m === null ? undefined : MONTHS[Number(m[2]) - 1];
  return m === null || name === undefined ? month : `${name} ${m[1]}`;
};

/** A list as a sentence says it: "a", "a and b", "a, b and c". */
const sayList = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * What an offer's items are called, from the instance's own names (a card's, a gear's, a pack kind's): `items` says what an offer gives or a taker gave ("12 Whoops! and 2 Starter Pack (Nov 2026)", a pack as
 * its kind's name and the month it was bought, never its id), and `wanted` says what it asks ("2 Whoops! and any 3 Sweet cards"). The log's lines and the admin page's list say them alike.
 */
export function tradeWords({ instance, ui }: Pick<Words, 'instance' | 'ui'>): { readonly items: (xs: readonly TradeShown[] | null) => string; readonly wanted: (xs: readonly WantLine[] | null) => string; readonly group: (l: WantLine) => string | null } {
  const item = (s: TradeShown): string => {
    if (s.item === 'pack') return `${s.n > 1 ? `${s.n} ` : ''}${ui.packs[s.kind]?.name ?? 'Sealed pack'} (${monthWords(s.month)})`;
    const name = (s.item === 'card' ? cardNameOf(instance, s.card) : instance.gear.find((g) => g.key === s.gear)?.name) ?? (s.item === 'card' ? 'a card' : 'a piece of gear');
    return s.n > 1 ? `${s.n} ${name}` : name;
  };
  const kinds = (s: { readonly item: 'card' | 'gear' | 'pack' }, n: number) => (s.item === 'card' ? (n === 1 ? 'card' : 'cards') : s.item === 'gear' ? (n === 1 ? 'piece of gear' : 'pieces of gear') : (n === 1 ? 'pack' : 'packs'));
  const ask = (l: WantLine): string => {
    if ('exact' in l) {
      const e = l.exact;
      const name = (e.item === 'card' ? cardNameOf(instance, e.card) : e.item === 'gear' ? instance.gear.find((g) => g.key === e.gear)?.name : ui.packs[e.kind]?.name) ?? (e.item === 'card' ? 'a card' : e.item === 'gear' ? 'a piece of gear' : 'a pack');
      return l.n > 1 ? `${l.n} ${name}` : name;
    }
    return `any ${l.n} ${noun(l.group, l.n)}`;
  };
  /** A group's noun phrase without its count ("Sweet cards", "Rare pieces of gear"), or null for an exact line. */
  const group = (l: WantLine): string | null => ('group' in l ? noun(l.group, l.n) : null);
  function noun(g: Extract<WantLine, { group: unknown }>['group'], n: number): string {
    const traits = [
      ...(g.item === 'card' && g.alignment !== undefined ? [alignmentTag(g.alignment)] : []),
      ...(g.item === 'card' && g.play !== undefined ? [playWord(g.play, ui.copy.cardKinds)] : []),
      ...(g.item !== 'pack' && g.rarity !== undefined ? [rarityName(g.rarity)] : []),
      ...(g.item === 'pack' && g.kind !== undefined ? [ui.packs[g.kind]?.name ?? g.kind] : []),
    ];
    return [...traits, kinds(g, n)].join(' ');
  }
  return { items: (xs) => sayList((xs ?? []).map(item)), wanted: (xs) => sayList((xs ?? []).map(ask)), group };
}

/**
 * The Trading Post's lines (the design, section 8), one for each of the player's own trade events (`log_page`'s `trades`, from `my_trade_log_rows`): said plainly and truly, naming the items as `tradeWords` does
 * and never the other side of a trade. The offer belongs to the account, not to a character, so a line is in every tab and moves no Aura.
 */
function tradeRows(data: LogData, words: Words): LogRow[] {
  const { items, wanted } = tradeWords(words);
  const rows: LogRow[] = [];
  for (const t of data.log.trades ?? []) {
    const line = (what: string, details: string): void => {
      rows.push({ key: `trade:${t.offer}:${t.event}`, kind: 'trade', at: t.at, what, details: [details], aura: 0, wallet: null, characters: [] });
    };
    switch (t.event) {
      case 'posted': {
        line('You posted a trade offer', `You posted a trade offer: ${items(t.gave)} set aside, for ${wanted(t.want)}.${t.endsAt === null ? '' : ` It expires ${utcDay(t.endsAt)}.`}`);
        break;
      }
      case 'taken': line('Your trade offer was taken', `Your trade offer was taken: ${items(t.gave)} out; ${items(t.got)} in.`); break;
      case 'took': line('You took a trade offer', `You took a trade offer: ${items(t.gave)} out; ${items(t.got)} in.`); break;
      case 'withdrawn': line('You withdrew a trade offer', `You withdrew a trade offer: ${items(t.got)} back in your hand.`); break;
      case 'expired': line('Your trade offer expired', `Your trade offer expired: ${items(t.got)} back in your hand.`); break;
      case 'closed': line('An admin closed your trade offer', `An admin closed your trade offer: ${items(t.got)} back in your hand.`); break;
    }
  }
  return rows;
}

/** A character a Pound line is about: in its tab where it is the player's now, and in every tab where it is not. */
const heldNow = (data: LogData, id: Id): readonly Id[] => (data.mine.some((c) => c.id === id) ? [id] : []);

/** What became of each character the player gave up (`my_pound`), the character's name linking its Act in the Pound thread where that was read. */
function poundRows(data: LogData, words: Words): LogRow[] {
  return (data.log.pound ?? []).map((p): LogRow => {
    const act = p.act === null ? undefined : data.acts.get(p.act);
    const name: Segment = act ? { text: p.name, href: threadHref(act.thread, act.seq === null ? 1 : pageOf(act.seq, words.postsPerPage), act.seq ?? undefined) } : p.name;
    const [what, details]: [string, Segment[]] = p.kind === 'gaveUp' ? ['Given up', ['You gave up ', name, '.']]
      : p.kind === 'tookBack' ? ['Taken back', ['You took back ', name, '.']]
      : p.kind === 'reclaimWaits' ? ['Asked for back', ['You asked for ', name, ' back. You get it if nobody is chosen when its file closes.']]
      : p.kind === 'adopted' ? ['Adopted', [name, ' was adopted.']]
      : ['Not back', [name, ` didn't come back${p.why === 'chosen' ? ': somebody was chosen for it' : p.why === 'full' ? ': your roster was full' : ''}.`]];
    return { key: `pound:${p.kind}:${p.character}:${p.at}`, kind: 'pound', at: p.at, what, details, aura: 0, wallet: null, characters: heldNow(data, p.character) };
  });
}

/**
 * The player's own letters (`my_letters`): the writing, with the price it took, and once ruled the outcome. A price that came back is the wallet's own `refund`
 * event of the letter, and says what the cap held back of it.
 */
function letterRows(data: LogData, words: Words, cap: number): LogRow[] {
  const event = (kind: WalletEvent['kind'], letter: Id) => data.log.wallet.find((w) => w.kind === kind && w.ref === letter);
  return (data.log.letters ?? []).flatMap((l): LogRow[] => {
    const shared = { kind: 'letter' as const, characters: heldNow(data, l.character) };
    const wrote: LogRow = { ...shared, key: `letter:${l.letter}`, at: l.at, what: 'Letter written', details: [`You wrote a letter for ${l.name}.`], aura: -l.price, wallet: event('letter', l.letter)?.balanceAfter ?? null };
    if (l.outcome === 'waiting' || l.ruledAt === null) return [wrote];
    const [what, said] = l.outcome === 'chosen' ? ['Letter chosen', `Your letter for ${l.name} was chosen. It became yours, as ${className(words.instance, l.class)}.`]
      : l.outcome === 'notChosen' ? ['Letter not chosen', `Your letter for ${l.name} wasn't chosen.`]
      : l.outcome === 'setAside' ? ['Letter set aside', `Your letter for ${l.name} was set aside: you couldn't take on a character when the ruling came.`]
      : ['File closed', `The file on ${l.name} closed without a ruling.`];
    const refund = l.refunded ? event('refund', l.letter) : undefined;
    const held = heldBack(refund, cap);
    const price = l.refunded ? ` Your letter's price came back.${held ? ` ${held}` : ''}` : ` You paid ${plain(l.price)} Aura.`;
    return [wrote, { ...shared, key: `letterRuled:${l.letter}`, at: l.ruledAt, what: what!, details: [`${said}${price}`], aura: l.refunded ? l.price : 0, wallet: refund?.balanceAfter ?? null }];
  });
}

/** A persona passed over a post of one of the player's characters (`my_seen`): who, which post and no more. It moves no Aura, and a row for a character that is not the player's is none. */
function seenRows(data: LogData, words: Words): LogRow[] {
  return (data.log.seen ?? []).flatMap((s): LogRow[] => {
    const name = data.mine.find((c) => c.id === s.character)?.name;
    if (name === undefined) return [];
    const what = `${s.byName} read ${name}'s post and didn't answer`;
    return [{
      key: `seen:${s.act}`, kind: 'seen', at: s.at, what, aura: 0, wallet: null, characters: [s.character],
      details: [`${s.byName} read ${name}'s post, `, { text: `#${s.place.seq} in ${s.place.title}`, href: threadHref(s.place.thread, pageOf(s.place.seq, words.postsPerPage), s.place.seq) }, ', and didn\'t answer.'],
    }];
  });
}

/**
 * The poll lines, for the player's own characters (`my_ballots`, `my_poll_closes`), in plain words and true, never in character: a ballot cast, changed or withdrawn, with the picks said from the poll's own options and
 * "(secret ballot)" where the poll is, and an admin's close of a poll the character wrote. A line says what the character did and names no one else who voted; the picks of a secret ballot are the player's own fact,
 * read only through `my_ballots`. A row for a character that is not the player's is none.
 */
function pollRows(data: LogData, words: Words): LogRow[] {
  const rows: LogRow[] = [];
  const mine = (id: Id) => data.mine.some((c) => c.id === id);
  const nameOf = (id: Id) => data.mine.find((c) => c.id === id)?.name ?? '';
  const where = (p: LogPlace): Segment => ({ text: `#${p.seq} in ${p.title}`, href: threadHref(p.thread, pageOf(p.seq, words.postsPerPage), p.seq) });
  const list = (xs: readonly string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  for (const b of data.log.ballots ?? []) {
    if (!mine(b.character)) continue;
    const name = nameOf(b.character);
    const their = pronounsIn(data, b.character).their;
    const picked = list(b.picks.map((i) => b.options[i] ?? `option ${i + 1}`));
    const ballot = b.picks.length === 0 ? `${name} withdrew ${their} ballot` : b.changed ? `${name} changed ${their} ballot` : `${name} cast a ballot`;
    const choice = b.picks.length === 0 ? '' : b.changed ? ` to ${picked}` : ` for ${picked}`;
    rows.push({
      key: `ballot:${b.act}`, kind: 'ballot', at: b.at, what: ballot, aura: 0, wallet: null, characters: [b.character],
      details: [`${ballot}${choice} in the poll \u201c${b.question}\u201d on `, where(b.place), `${b.secret ? ' (secret ballot)' : ''}.`],
    });
  }
  for (const c of data.log.pollCloses ?? []) {
    if (!mine(c.character)) continue;
    rows.push({
      key: `pollClose:${c.act}`, kind: 'pollClose', at: c.at, what: `An admin closed ${nameOf(c.character)}'s poll`, aura: 0, wallet: null, characters: [c.character],
      details: [`An admin closed ${nameOf(c.character)}'s `, { text: `poll \u201c${c.question}\u201d`, href: threadHref(c.place.thread, pageOf(c.place.seq, words.postsPerPage), c.place.seq) }, '.'],
    });
  }
  for (const m of data.log.moved ?? []) {
    if (!mine(m.character)) continue;
    const what = `\u2018${m.title}\u2019 was moved to the ${m.toName ?? 'another'} board`;
    rows.push({
      key: `threadMoved:${m.move}`, kind: 'threadMoved', at: m.at, what, aura: 0, wallet: null, characters: [m.character],
      details: [m.fromName === null ? `${what}.` : `${what}. It left the ${m.fromName} board.`],
    });
  }
  return rows;
}

/**
 * What the open window's estimate says of a character a card scores as a named class now (an Off Day whose window has opened and not closed, and that no admin ended),
 * read from the plays the log holds (the player's own characters', named by `my_*` rows): " Scored as a Heel this window by Off Day.", or nothing.
 */
function scoredNow(character: Id, data: LogData, words: Words): string {
  const now = words.now;
  const ended = new Set(data.log.ended.map((e) => e.play));
  for (const a of data.acts.values()) {
    if (a.kind !== 'card' || a.payload.reach !== 'character' || a.payload.character !== character || ended.has(a.id)) continue;
    const rules = words.instance.cards.find((c) => c.key === a.payload.card);
    const { starts, ends } = a.payload;
    const named = typeof a.payload.config === 'object' && a.payload.config !== null ? (a.payload.config as { class?: unknown }).class : undefined;
    if (!rules?.scoresAs || typeof starts !== 'string' || typeof ends !== 'string' || typeof named !== 'string') continue;
    if (Date.parse(starts) <= now && now < Date.parse(ends)) return ` Scored as ${withArticle(className(words.instance, named))} this window by ${rules.name}.`;
  }
  return '';
}

function estimateWords(l: EstimateLine, data: LogData, words: Words, tab: Id | null): Segment[] {
  const who = tab === null ? `${data.mine.find((c) => c.id === l.character)?.name ?? ''}: ` : '';
  const after = " It counts at the next settlement, before the settlement's own adjustments. Who reacted is never shown.";
  const link = l.act ? actLink(data.acts.get(l.act), data, words, l.character) : null;
  if (link && l.quadrant) {
    const label = words.ui.quadrantLabels[l.quadrant];
    return [`${who}${withArticle(label).replace(/^a/u, 'A')} reaction on `, link, `.${after}${scoredNow(l.character, data, words)}`];
  }
  // The live estimate has no ledger row: it is said with the numbers in force, which it ran on.
  return [`${who}${words.ui.reasonWords(l.reason, words.economy)}.${after}${scoredNow(l.character, data, words)}`];
}

/** The Acts the log's lines name: every share's, every estimate line's, every announcement's and every card line's; then the posts the card plays among them landed on. */
export function actsNamed(log: Log, estimate: Estimate | null, turns: readonly TurnAnnounced[]): Id[] {
  const ids = new Set<Id>();
  for (const c of log.crowd ?? []) ids.add(c.act);
  for (const a of estimate?.crowd?.acts ?? []) ids.add(a);
  for (const s of log.settlements) for (const l of s.lines) for (const sh of l.shares) ids.add(sh.act);
  for (const l of estimate?.lines ?? []) if (l.act) ids.add(l.act);
  for (const t of turns) ids.add(t.act);
  for (const c of log.cards) if (c.act) ids.add(c.act);
  /* A gear move's Act (the open that gave it, an admin's end that gave it back) is read to say where it happened. */
  for (const c of log.cosmetics) if (c.act) ids.add(c.act);
  for (const p of log.playsOnMine) { ids.add(p.play); ids.add(p.post); }
  for (const w of log.writes) { ids.add(w.play); ids.add(w.post); }
  /* A draw's or a wash's own Act holds its strokes and is never named: its play and post are, and its character is named beside the page. */
  for (const r of [...(log.draws ?? []), ...(log.wallsDrawn ?? [])]) { ids.add(r.play); ids.add(r.post); }
  for (const s of log.saves) { ids.add(s.play); ids.add(s.post); }
  for (const e of log.setEnds) { ids.add(e.post); if (e.spring) ids.add(e.spring); }
  for (const c of log.caught) { ids.add(c.play); ids.add(c.post); ids.add(c.spring); }
  for (const e of log.ended) { ids.add(e.play); ids.add(e.cardEnd); }
  for (const w of log.wallet) if ((w.kind === 'bribe' || w.kind === 'gift_out' || w.kind === 'gift_in') && w.ref) ids.add(w.ref);
  for (const p of log.pound ?? []) if (p.act) ids.add(p.act);
  return [...ids];
}

/**
 * The Acts the Acts already read lead to, for their lines: the post a card play or a spring landed on, the spring a strike's card
 * came from, and what a spring caught or was sprung by. Read in rounds until none is new (two at most: a spring, then its catch's post; a gift, then its drive's opening play, then the post).
 */
export function actsFollowed(acts: ReadonlyMap<Id, Act>): Id[] {
  const ids = new Set<Id>();
  for (const a of acts.values()) {
    if ((a.kind === 'card' || a.kind === 'spring' || a.kind === 'set' || a.kind === 'donation' || a.kind === 'open_gift') && a.targetActId) ids.add(a.targetActId);
    /* A cutting card's Gimmick: its play holds the end the line says came back. */
    if (a.kind === 'card') { const cut = cutOf(a); if (cut) ids.add(cut.play); }
    if (a.kind === 'intercept' && typeof a.payload.visit_act === 'string') ids.add(a.payload.visit_act);
    for (const key of ['spring', 'caught', 'by', 'lockedOut'] as const) {
      const v = a.payload[key];
      if (typeof v === 'string' && (a.kind === 'spring' || (a.kind === 'card' && (key === 'spring' || key === 'lockedOut')))) ids.add(v);
    }
    /* A gift that landed names the open that landed it, whose box and author the lines about the gift say. */
    if (a.kind === 'card' && typeof a.payload.opened === 'string') ids.add(a.payload.opened);
  }
  return [...ids].filter((id) => !acts.has(id));
}
