/**
 * A persona's quote marker made into a real quote (docs/plans/2026-12-28-staff-quotes-design.md, section 3). A persona is shown posts headed `[post #12]` and never an Act's id, so it writes
 * `[quote #12]their words[/quote]` in its words, and this writes the board's own quote of that post. Pure, and it never throws: a mistake in a marker costs that marker, never the paid answer.
 *
 * The words written are a slice of the quoted post's own source (`quoteSource` of `own`), so the board draws the quote as real, and they stand in what the persona was shown (`body`), so a word a card
 * covers is never quoted out from under it. Words from inside a spoiler are written in the spoiler (bbcode/spoilers.ts). Words the post itself quotes are not its own and are not found in it. A passage is found by its letters, digits and combining marks, capitals aside, from a
 * word's edge to a word's edge; a mention is found by its name, as a persona copies it off the page or as it is stored, and is written as the post stores it; a passage copied with its tags is read as BBCode, and one whose closer stands after the answer, with no words behind it, is cut back to the opening lines a post holds. What is written is checked again
 * by parsing the finished body: a quote the board would not draw as a real one of those words (the marker stood in `[code]`, say) is left out.
 */
import { parse, type BbNode } from '../bbcode/parse.ts';
import { asTyped, CUT, holds, quoteHeld, quoteNorm, quoteSource } from '../bbcode/quoted.ts';
import { keepSpoilers, spoiled, titledFrom, type Spoiled } from '../bbcode/spoilers.ts';
// chatter.ts imports this file too: what comes from it is used inside functions only, never as this module loads.
import { cutAtSentence } from './chatter.ts';
import type { Trim } from './validate.ts';

export const QUOTES_MOST = 5;
export const QUOTE_WORDS_MOST = 280;
/** A post the persona was shown. `own`: its body as written. `body`: its body as shown (covers, quote markers and picture notes in it). `unnoted`: `body` before its notes, where it has any. */
export interface QuotablePost { readonly act: string; readonly seq: number; readonly own: string; readonly body: string; readonly unnoted?: string }

/* ------------------------------------------------------------------------------------------------- the markers ---- */

/** The start of an opener or a closer. `[quoted …]` and `[quoting …]` are words. */
const MARKER = /\[[^\S\n]*(\/[^\S\n]*)?quote(?!\p{L})/giu;
/** The rest of a closer: a name or a number, and its bracket. One that lost its bracket ends at the word, so that no answer goes with it. */
const CLOSER_REST = /^(?:=[^[\]\n]*|[^\S\n]*(?:post[^\S\n]*)?#?\d*[^\S\n]*)\]/i;
/** The rest of an opener, read from a window of 81 characters: its attribute, which may hold one `[…]`, and its bracket. */
const OPENER_REST = /^([^[\]\n]*(?:\[(?!\/)[^[\]\n]*\][^[\]\n]*)?)\]/;
/** A marker inside an opener's own brackets, and the space before it: no part of the words written there. */
const NESTED = /\s*\[[^\S\n]*quote(?!\p{L})[^[\]]*\]/giu;
/** An opener's number where it stands at the start: all of an opener with no bracket. */
const HEAD = /^[^\S\n]*[=:]?(?:[^\S\n]*(?:post(?!\p{L}))?[^\S\n]*#?[^\S\n]*\d+)?/iu;
/** An attribute that is a post's number and nothing else, brackets and quotation marks aside. */
const NUMBER = /^\s*[=:]?\s*(?:post\s*)?#?\s*(\d+)\s*$/i;
/** The post a text names, however its number is written (`4`, `#4`, `[post #4]`); null for a text that is more than a number. */
export function postNumber(text: string): number | null {
  const m = NUMBER.exec(text.replace(/[[\]"'“”‘’]/g, ''));
  return m === null ? null : Number(m[1]);
}

interface Token {
  readonly from: number;
  readonly to: number;
  readonly close: boolean;
  /** The post an opener names. */
  readonly seq: number | null;
  /** Words written inside an opener's brackets, which stay where nothing closes it. */
  readonly spare: string;
}

function opener(words: string, from: number, at: number): Token {
  // A window for both: over a long run of blanks HEAD tries every way to share them out.
  const rest = words.slice(at, at + 81);
  const full = OPENER_REST.exec(rest);
  if (full === null) {
    const head = HEAD.exec(rest)![0];
    const digits = /\d+/.exec(head);
    return { from, to: at + head.length, close: false, seq: digits === null ? null : Number(digits[0]), spare: '' };
  }
  const attribute = full[1]!;
  const number = postNumber(attribute);
  const spoken = number === null && !/^\s*=/.test(attribute) && /\S\s+\S/.test(attribute);
  const spare = spoken ? attribute.slice(HEAD.exec(attribute)![0].length).replace(NESTED, '').replace(/^[\s:,=–—-]+/, '') : '';
  return { from, to: at + full[0].length, close: false, seq: number, spare };
}

function tokens(words: string): Token[] {
  const out: Token[] = [];
  let end = 0;
  for (const m of words.matchAll(MARKER)) {
    if (m.index < end) continue;
    const at = m.index + m[0].length;
    const token: Token = m[1] === undefined ? opener(words, m.index, at) : { from: m.index, to: at + (CLOSER_REST.exec(words.slice(at, at + 81))?.[0].length ?? 0), close: true, seq: null, spare: '' };
    end = token.to;
    out.push(token);
  }
  return out;
}

/* ------------------------------------------------------------------------------------------------- the finding ---- */

const WORD = /[\p{L}\p{N}\p{M}]/u;
const MARK = /\p{M}/u;
/** Marks a writer may leave out of the same word: variation selectors and the keycap, and the points of Hebrew and Arabic. Any other mark (a vowel sign in Hindi or Thai) makes another word. */
const OPTIONAL = /[\ufe00-\ufe0f\u20e3\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed]/u;
/** The scripts written with no spaces between words, where a match may start and end between any two letters. */
const UNSPACED = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Bopomofo}\p{scx=Thai}\p{scx=Lao}\p{scx=Khmer}\p{scx=Myanmar}\p{scx=Yi}\p{scx=Tai_Le}\p{scx=New_Tai_Lue}\p{scx=Tai_Tham}\p{scx=Javanese}\p{scx=Balinese}]/u;
/** Closing punctuation, which takes no space before it. */
const CLOSING = /^[.,;:!?…\p{Pe}]/u;

/** The code point that ends at `i`, and the one that starts there; empty past either end. */
const before = (s: string, i: number): string => (i >= 2 && s.codePointAt(i - 2)! > 0xffff ? s.slice(i - 2, i) : s.charAt(i - 1));
const after = (s: string, i: number): string => (i < s.length ? String.fromCodePoint(s.codePointAt(i)!) : '');

/** Whether position `i` of `s` is inside a word, where no match starts or ends. */
function inside(s: string, i: number): boolean {
  const a = before(s, i);
  const b = after(s, i);
  return WORD.test(a) && WORD.test(b) && (MARK.test(b) || !(UNSPACED.test(a) || UNSPACED.test(b)));
}

/**
 * A mention, while a passage is looked for: one private-use character for each distinct one of a post, in its own words and in what was shown alike, so that the two compare by the character named and no
 * passage matches inside a name or an id. The character folds to the name's letters as one unit (`fold`), and the quote is written with the mention as the post stores it.
 */
interface Mention { readonly id: string; readonly name: string; readonly stored: string }
const MENTIONS_FROM = 0x10f000;
const mentionOf = (names: readonly Mention[], c: string): Mention | undefined => names[c.codePointAt(0)! - MENTIONS_FROM];

/** A tree with each mention as its character, registered in `names`. `ids`: each id as it was written, which the tree holds in lowercase. */
const placed = (nodes: readonly BbNode[], names: Mention[], ids: ReadonlyMap<string, string>): BbNode[] => nodes.map((n): BbNode => {
  if (n.type === 'mention') {
    let at = names.findIndex((m) => m.id === n.id && m.name === n.name);
    if (at < 0) at = names.push({ id: n.id, name: n.name, stored: `@[${n.name}](${ids.get(n.id) ?? n.id})` }) - 1;
    return { type: 'noparse', text: String.fromCodePoint(MENTIONS_FROM + at) };
  }
  if (n.type === 'list') return { ...n, items: n.items.map((i) => placed(i, names, ids)) };
  return 'children' in n ? { ...n, children: placed(n.children, names, ids) } : n;
});
const idsOf = (body: string): Map<string, string> => new Map([...body.matchAll(/\]\(([0-9a-f-]{36})\)/gi)].map((m) => [m[1]!.toLowerCase(), m[1]!]));

/** A stretch of the words as drawn that is one mention. */
interface Span { readonly from: number; readonly to: number; readonly mention: Mention }
/** The words as the board draws them, each mention `@` and its name. */
function drawn(words: string, names: readonly Mention[]): { readonly text: string; readonly spans: readonly Span[] } {
  const spans: Span[] = [];
  if (names.length === 0) return { text: words, spans };
  let text = '';
  for (const c of words) {
    const mention = mentionOf(names, c);
    if (mention === undefined) { text += c; continue; }
    const name = `@${mention.name.normalize('NFC').replace(/\s+/g, ' ')}`;
    spans.push({ from: text.length, to: text.length + name.length, mention });
    text += name;
  }
  return { text, spans };
}

/** A text's letters, digits and marks with capitals folded away, and for each unit the stretch of the text it came from. */
interface Folded { readonly text: string; readonly from: readonly number[]; readonly to: readonly number[] }

/** An unbroken run of more than eight of one letter is eight, as `quoteNorm` has it, the eighth standing for the rest. A mark left out goes with its letter. The cut mark stays, so no match crosses it. */
function fold(s: string, names: readonly Mention[] = []): Folded {
  let text = '';
  const from: number[] = [];
  const to: number[] = [];
  let at = 0;
  let last = '';
  let run = 0;
  for (const c of s) {
    const end = at + c.length;
    const mention = mentionOf(names, c);
    if (mention !== undefined) {
      // All its units come from the one character, so a match starts at the name's first and ends at its last or takes none of it.
      const name = fold(mention.name).text;
      for (let u = 0; u < name.length; u++) { from.push(at); to.push(end); }
      text += name;
      last = '';
      at = end;
      continue;
    }
    const piece = c === CUT ? c : WORD.test(c) && !OPTIONAL.test(c) ? c.toUpperCase().toLowerCase() : '';
    if (piece !== '') {
      run = piece === last && at === to[to.length - 1] ? run + 1 : 1;
      last = piece;
      if (run > 8) to.fill(end, to.length - piece.length);
      else {
        for (let u = 0; u < piece.length; u++) { from.push(at); to.push(end); }
        text += piece;
      }
    } else if (OPTIONAL.test(c) && at === to[to.length - 1]) to.fill(end, to.length - last.length);
    at = end;
  }
  return { text, from, to };
}

/**
 * A post's texts: `whole`, which the board holds a quote against; `src`, its own words without what it quotes, folded too, and `spoilers`, the same with where its spoilers stand; and `shown`, those the persona was shown, with `seenText`, the same folded (in the last two a mention of `names` is its character). `starts` and `ends`: for each folded unit, whether a match may start or end there (on a whole letter, since ß folds to two
 * units, and at a word's edge), worked out once so that a place that cannot be a match costs a lookup however many markers try it.
 */
interface Sources { readonly whole: string; readonly src: string; readonly spoilers: Spoiled; readonly folded: Folded; readonly shown: string; readonly seenText: string; readonly starts: Uint8Array; readonly ends: Uint8Array; readonly names: readonly Mention[] }

/** A post without what it quotes: a cut in place of each real quote, so no match is found in one or runs across it. Quoting a post for words it was itself quoting would put them in the wrong mouth. */
const unquoted = (nodes: readonly BbNode[]): BbNode[] => nodes.map((n): BbNode => {
  if (n.type === 'quote') return { type: 'cut', acts: [] };
  if (n.type === 'list') return { ...n, items: n.items.map(unquoted) };
  return 'children' in n ? { ...n, children: unquoted(n.children) } : n;
});

function sourcesOf(own: string, body: string): Sources {
  const tree = parse(own);
  const names: Mention[] = [];
  const ids = idsOf(own);
  // Where a post's spoilers cannot be laid on its words (`spoiled`), which of them are hidden cannot be said, so none is found in it.
  const spoilers = spoiled(placed(unquoted(tree), names, ids)) ?? { text: '', spans: [] };
  const src = spoilers.text;
  const folded = fold(src, names);
  const starts = Uint8Array.from(folded.from, (at, i) => (folded.from[i - 1] !== at && !inside(src, at) ? 1 : 0));
  const ends = Uint8Array.from(folded.to, (at, i) => (folded.from[i + 1] !== folded.from[i] && !inside(src, at) ? 1 : 0));
  const shown = quoteSource(placed(unquoted(parse(body)), names, ids));
  return { whole: quoteSource(tree), src, spoilers, folded, shown, seenText: fold(shown, names).text, starts, ends, names };
}

/** Whether `words` stand in `shown` from a word's edge to a word's edge. */
function stands(shown: string, words: string): boolean {
  for (let i = shown.indexOf(words); i >= 0; i = shown.indexOf(words, i + 1)) if (!inside(shown, i) && !inside(shown, i + words.length)) return true;
  return false;
}

/**
 * Trying a place costs its words' length, and a long passage can stand at every word of a long post. So one search of one post reads at most `SEARCH_MOST` characters of places, and once an answer's searches
 * have read `ANSWER_MOST` between them, `SEARCH_LEAST` each. A passage of ordinary length in an ordinary post comes nowhere near any of them.
 */
const SEARCH_MOST = 100_000;
const SEARCH_LEAST = 2_000;
const ANSWER_MOST = 10_000_000;

interface Place { readonly from: number; readonly words: string }
/** A mention a passage writes as it is stored: the unit of the folded passage its name starts at, and the character it names. */
interface Named { readonly unit: number; readonly id: string }

/** Where in `src` the passage is and the words there (a mention its character), or null. Of several places, one written exactly as the passage, else the first. `work`: what the answer's searches have left to read. */
function locate({ src, folded, shown, seenText, starts, ends, names }: Sources, passage: string, named: readonly Named[], work: { left: number }): Place | null {
  const needle = fold(passage);
  const n = needle.text.length;
  if (n === 0) return src.includes(passage) && shown.includes(passage) ? { from: src.indexOf(passage), words: passage } : null;
  // Words that stand in what was shown hold the passage's letters there too, so where those are absent no place is tried.
  if (!seenText.includes(needle.text)) return null;
  // The passage's own marks before its first letter and after its last: an exact copy keeps them.
  const lead = [...passage.slice(0, needle.from[0])];
  const tail = [...passage.slice(needle.to[n - 1])];
  const seen = new Map<string, boolean>();
  let first: Place | null = null;
  let allowed = Math.max(SEARCH_LEAST, Math.min(SEARCH_MOST, work.left));
  for (let i = folded.text.indexOf(needle.text); i >= 0 && allowed > 0; i = folded.text.indexOf(needle.text, i + 1)) {
    const j = i + n - 1;
    if (starts[i] !== 1 || ends[j] !== 1) continue;
    // A passage that says which character it names is that mention and no other.
    if (!named.every((m) => mentionOf(names, after(src, folded.from[i + m.unit]!))?.id === m.id)) continue;
    let a = folded.from[i]!;
    let b = folded.to[j]!;
    for (let k = lead.length - 1; k >= 0 && src.slice(a - lead[k]!.length, a) === lead[k]; k--) a -= lead[k]!.length;
    for (const c of tail) { if (!src.startsWith(c, b)) break; b += c.length; }
    const read = Math.max(b - a, n); // a mention is one character of `src` and a whole name to read
    allowed -= read;
    work.left -= read;
    const words = src.slice(a, b).trim();
    const exact = drawn(words, names).text === passage;
    if (!exact && first !== null) continue;
    let ok = seen.get(words);
    if (ok === undefined) { ok = stands(shown, words); seen.set(words, ok); }
    if (!ok) continue;
    const place = { from: src.indexOf(words, a), words };
    if (exact) return place;
    first = place;
  }
  return first;
}

interface Found extends Place { readonly post: QuotablePost; readonly sources: Sources }
type Find = (seq: number | null, raw: string) => Found | null;

/** A passage read as BBCode: its words as drawn, and the characters its stored mentions name. */
function asRead(passage: string): { readonly text: string; readonly named: readonly Named[] } {
  const names: Mention[] = [];
  const { text, spans } = drawn(quoteSource(placed(parse(passage), names, new Map())), names);
  if (spans.length === 0) return { text, named: [] };
  const { from } = fold(text);
  let unit = 0;
  const named = spans.flatMap((s) => {
    while (unit < from.length && from[unit]! < s.from) unit++;
    return unit < from.length && from[unit]! < s.to ? [{ unit, id: s.mention.id }] : []; // a name with no letter has no unit to hold to
  });
  return { text, named };
}

/** The named post's words for a passage, else those of the one post that holds it. */
function finder(posts: readonly QuotablePost[]): Find {
  const cache = new Map<QuotablePost, Sources>();
  const work = { left: ANSWER_MOST };
  const sources = (p: QuotablePost): Sources => {
    let s = cache.get(p);
    if (s === undefined) { s = sourcesOf(p.own, p.unnoted ?? p.body); cache.set(p, s); }
    return s;
  };
  const search = (seq: number | null, passage: string, named: readonly Named[]): Found | null => {
    const look = (post: QuotablePost): Found | null => {
      const s = sources(post);
      const place = locate(s, passage, named, work);
      return place === null ? null : { post, sources: s, ...place };
    };
    const stated = posts.find((p) => p.seq === seq);
    const there = stated === undefined ? null : look(stated);
    if (there !== null) return there;
    let only: Found | null = null;
    for (const p of posts) {
      const found = look(p);
      if (found === null) continue;
      if (only !== null) return null;
      only = found;
    }
    return only;
  };
  // An answer may hold the same marker hundreds of times: each is looked for once.
  const known = new Map<string, Found | null>();
  const ask = (seq: number | null, passage: string, named: readonly Named[] = []): Found | null => {
    if (passage === '') return null;
    const key = `${seq} ${named.map((m) => `${m.unit}:${m.id}`).join()} ${passage}`;
    let found = known.get(key);
    if (found === undefined) { found = search(seq, passage, named); known.set(key, found); }
    return found;
  };
  // As it stands first; then read as BBCode, since a persona copies a post's tags with its words.
  return (seq, raw) => {
    const clean = raw.replace(/[\ufdd0\p{Cs}]/gu, '');
    const first = ask(seq, quoteNorm(clean));
    if (first !== null) return first;
    const read = asRead(clean);
    return ask(seq, read.text, read.named);
  };
}

/* ------------------------------------------------------------------------------------------------- the pairing ---- */

/** The most opening lines tried where a closer stands after the answer: far more than a quote holds, and a bound on the work. */
const LINES_MOST = 50;

/** The words with every marker and passage taken out: the stretches between them in order, a found quote standing where its marker did. */
function pair(words: string, find: Find, trims: Trim[]): (string | Found)[] {
  const items: (string | Found)[] = [];
  let open: Token[] = [];
  let at = 0;
  // An opener nothing closes goes, and the words after it stay.
  const loose = (list: readonly Token[]): void => {
    for (const o of list) { items.push(words.slice(at, o.from), o.spare); at = o.to; }
  };
  const all = tokens(words);
  for (const [i, t] of all.entries()) {
    if (!t.close) { open.push(t); continue; }
    if (open.length === 0) { items.push(words.slice(at, t.from)); at = t.to; continue; }
    // An opener inside a passage is no part of it.
    const passage = (first: number): string => open.slice(first).map((o, j, list) => words.slice(o.to, list[j + 1]?.from ?? t.from)).join(' ');
    let start = 0;
    let found = find(open[0]!.seq, passage(0));
    // Not found: the innermost opener is the marker meant, and those before it were never closed. With one opener this asks again, and is answered from what was found before.
    if (found === null) { start = open.length - 1; found = find(open[start]!.seq, passage(start)); }
    // Still not found, and no words before the next opener: the closer stands after the answer. The longest run of opening lines a post holds is the quote, and the rest is the answer. Where words do
    // follow, they are the answer and the passage was misquoted, so none of it is posted as the persona's own.
    const last = words.slice(open[start]!.to, t.from);
    const lines = last.split('\n');
    // A stray closer on the way is no words and hides none: a doubled closer would otherwise end the measure at once.
    let answered = false;
    for (let k = i + 1, from = t.to; !answered; k++) {
      const next = all[k];
      answered = words.slice(from, next?.from).trim() !== '';
      if (next === undefined || !next.close) break;
      from = next.to;
    }
    let rest = '';
    for (let n = answered ? 0 : Math.min(lines.length - 1, LINES_MOST); found === null && n > 0; n--) {
      const head = lines.slice(0, n).join('\n');
      found = find(open[start]!.seq, head);
      if (found !== null) { rest = last.slice(head.length); trims.push({ path: 'words', predicate: 'quoteClosed', before: last.length, after: head.length }); }
    }
    if (found === null) trims.push({ path: 'words', predicate: 'quoteFound', before: last.length, after: 0 });
    loose(open.slice(0, start));
    items.push(words.slice(at, open[start]!.from), ...(found === null ? [] : [found, rest]));
    at = t.to;
    open = [];
  }
  loose(open);
  items.push(words.slice(at));
  return items;
}

/* ------------------------------------------------------------------------------------------------- the writing ---- */

/** A quote to write, and the place it has in the persona's words: `left` ends the text before it, `right` starts the text after. */
interface Quote { readonly act: string; readonly src: string; readonly text: string; readonly left: number; right: number }

/** What joins the two sides of a gap: the blank space that stood there, at most one blank line, and never nothing where it could join two halves of a tag. */
function joint(space: string, left: string, right: string): string {
  const lines = space.split('\n').length - 1;
  if (lines > 0) return lines > 1 ? '\n\n' : '\n';
  if (space !== '') return ' ';
  return CLOSING.test(right) || UNSPACED.test(before(left, left.length)) || UNSPACED.test(after(right, 0)) ? '' : ' ';
}

/** The words as drawn, cut to `QUOTE_WORDS_MOST` at the last word's end that fits, or between characters where there is none; never inside a mention. */
function shorten(words: string, spans: readonly Span[]): string {
  const within = (i: number): Span | undefined => spans.find((s) => s.from < i && i < s.to);
  let end = 0;
  for (let i = 1; i <= QUOTE_WORDS_MOST; i++) {
    const a = before(words, i);
    const b = after(words, i);
    if ((b === ' ' || ((UNSPACED.test(a) || UNSPACED.test(b)) && !MARK.test(b))) && !within(i)) end = i;
  }
  if (end === 0) end = /[\ud800-\udbff]/.test(words.charAt(QUOTE_WORDS_MOST - 1)) ? QUOTE_WORDS_MOST - 1 : QUOTE_WORDS_MOST;
  end = within(end)?.from ?? end;
  const cut = words.slice(0, end);
  const bare = cut.replace(/[\s,;:\-–—]+$/, '') || cut.trimEnd();
  // A name may end in one of those marks: it stays whole.
  return words.slice(0, Math.max(bare.length, spans.filter((s) => s.to <= end).at(-1)?.to ?? 0));
}

/** The words as a quote's: each mention as stored, so the board draws it as the post does, and what stands between them as typed. */
function inQuote(words: string, spans: readonly Span[]): string {
  let out = '';
  let at = 0;
  for (const s of spans) {
    if (s.to > words.length) break;
    out += asTyped(words.slice(at, s.from)) + s.mention.stored;
    at = s.to;
  }
  return out + asTyped(words.slice(at));
}

/** The words found as the quote writes them, `kept` characters of them as drawn, ending in `…` where that is a cut; in the spoilers they were in. */
function quoted({ from, words, sources: { spoilers, names, shown } }: Found, kept: number, cut: boolean): string {
  let to = from;
  let read = 0;
  for (const c of words) {
    if (read >= kept) break;
    read += drawn(c, names).text.length;
    to += c.length;
  }
  // A title the quote takes on with the words is one the persona was shown before them.
  const titles = stands(shown, spoilers.text.slice(titledFrom(spoilers, from), from + words.length));
  return keepSpoilers(spoilers, from, to, (run, last) => {
    const all = drawn(run, names);
    return inQuote(all.text, all.spans) + (last && cut ? '…' : '');
  }, titles);
}

/** The persona's words with each quote on a line of its own. */
function render(said: string, quotes: readonly Quote[]): string {
  let out = '';
  let at = 0;
  for (const q of quotes) {
    const words = said.slice(at, q.left);
    if (words !== '') out += `${out === '' ? '' : '\n'}${words}\n\n`;
    else if (out !== '') out += '\n';
    out += `[quote=${q.act}]${q.text}[/quote]`;
    at = q.right;
  }
  const rest = said.slice(at);
  return rest === '' || out === '' ? out + rest : `${out}\n${rest}`;
}

/** Quotes of one post that the board would not draw in `said` as real ones of the words written: those that fail with no other quote beside them, or all that post's where each alone would do. */
function undrawn(said: string, quotes: readonly Quote[]): readonly Quote[] {
  const held = quoteHeld(parse(render(said, quotes)));
  const ofAct = (act: string): Quote[] => quotes.filter((q) => q.act === act);
  const bad = quotes.find((q) => {
    const drawn = held.get(q.act.toLowerCase()) ?? [];
    return drawn.length !== ofAct(q.act).length || !drawn.every((pieces) => holds(q.src, pieces));
  });
  if (bad === undefined) return [];
  const same = ofAct(bad.act);
  const alone = same.length > 1 ? same.filter((q) => undrawn(said, [q]).length > 0) : [];
  return alone.length > 0 ? alone : same;
}

/**
 * `body` is what is posted: `words` with each marker made a quote of one of `posts`, at most `QUOTES_MOST` of them. `said` is the persona's own words alone, at most `wordsMost`; `body` is at most
 * `postMaxLength`. `quoted`: the Acts `body` quotes, each once. Every trim's path is `words`.
 */
export function placeQuotes(words: string, o: { readonly posts: readonly QuotablePost[]; readonly wordsMost: number; readonly postMaxLength: number }): { readonly body: string; readonly said: string; readonly quoted: readonly string[]; readonly trims: readonly Trim[] } {
  const trims: Trim[] = [];
  const trim = (predicate: string, was: number, is: number): void => { trims.push({ path: 'words', predicate, before: was, after: is }); };
  let said = '';
  let space = '';
  let found = 0;
  let quotes: Quote[] = [];
  let waiting: Quote[] = [];
  for (const item of pair(words, finder(o.posts), trims)) {
    if (typeof item !== 'string') {
      if (++found > QUOTES_MOST) continue;
      const all = drawn(item.words, item.sources.names);
      const cut = all.text.length > QUOTE_WORDS_MOST;
      const kept = cut ? shorten(all.text, all.spans).length : all.text.length;
      if (cut) trim(`quoteLength(${QUOTE_WORDS_MOST})`, all.text.length, kept);
      const quote: Quote = { act: item.post.act, src: item.sources.whole, text: quoted(item, kept, cut), left: said.length, right: 0 };
      quotes.push(quote);
      waiting.push(quote);
      continue;
    }
    const core = item.trim();
    if (core === '') { space += item; continue; }
    const lead = item.indexOf(core);
    if (said !== '') said += joint(space + item.slice(0, lead), said, core);
    for (const q of waiting) q.right = said.length;
    waiting = [];
    said += core;
    space = item.slice(lead + core.length);
  }
  for (const q of waiting) q.right = said.length;
  if (found > QUOTES_MOST) trim(`quotes(${QUOTES_MOST})`, found, QUOTES_MOST);

  if (said.length > o.wordsMost) {
    const cut = cutAtSentence(said, o.wordsMost);
    trim(`maxLength(${o.wordsMost})`, said.length, cut.length);
    said = cut;
    quotes = quotes.filter((q) => q.right < cut.length);
  }

  const most = Math.max(o.postMaxLength, 0);
  let body = render(said, quotes);
  let long: number | null = null;
  for (;;) {
    const bad = undrawn(said, quotes);
    if (bad.length > 0) {
      trim('quoteDrawn', bad.length, 0);
      quotes = quotes.filter((q) => !bad.includes(q));
    } else if (body.length > most) {
      long ??= body.length;
      if (quotes.length > 0) quotes.pop();
      else said = cutAtSentence(said, most);
    } else break;
    body = render(said, quotes);
  }
  if (long !== null) trim(`maxLength(${o.postMaxLength})`, long, body.length);
  return { body, said, quoted: [...new Set(quotes.map((q) => q.act))], trims };
}
