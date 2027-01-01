/**
 * BBCode to a tree of allowlisted nodes. Parsing only: nothing here renders, and nothing here
 * produces markup.
 *
 * The tree is the safety boundary. A renderer that handles exactly the node types below, and
 * escapes every `text` and `code` string, cannot emit script: every address in the tree was
 * checked here (`href` and `src` are http, https, mailto or a site-relative path, with no
 * control characters, whitespace, quotes or angle brackets), every color is a named color or
 * hex, every size is a whole number from 1 to 7, and an Act is named by a well-formed UUID.
 * Anything the allowlist does not cover is not an error and is not dropped: it stays in the
 * tree as text, exactly as the player wrote it ("The System acts; it never destroys what a
 * player wrote"). That includes a link with a `javascript:` target, an image with a `data:`
 * source, an unknown tag and HTML.
 *
 * Malformed input closes safely:
 * - An opening tag whose attribute fails its check becomes text, and so does its closing tag,
 *   so `[url=javascript:x]a[/url]` comes back as that exact string. (The parser keeps a marker
 *   for such a tag on its stack so a later closer cannot be matched to the wrong opener.)
 * - A tag left open at the end closes there and keeps its words. A bare `[url]` left open
 *   falls back to text, since its target is its contents and nothing closed it.
 * - A closer closes the nearest matching opener and, with it, anything opened inside that was
 *   never closed. `[b][i]x[/b]y[/i]` is bold italic `x`, then the text `y[/i]`. A closer with
 *   nothing open to close is text.
 * - `[video]` and `[youtube]` are taken the same way as `[img]`; the contents must be an address
 *   engine/bbcode/video.ts has a player for (`[youtube]` also takes a bare id), else only the opener is text.
 * - `[code]` and `[img]` take their contents raw up to the closing tag. With no closing tag,
 *   an attribute on `[code]`, or (for an image) contents that are not an http or https address, only the
 *   opening tag is text, and what follows parses as usual.
 * - `[img=words]` is the player's own words for the picture, on the node as `words` and in no visible text: a pair of quote marks around them comes off, they are trimmed and cut to
 *   `MAX_PICTURE_WORDS`. An empty value, one that draws nothing (`saysNothing`), or one that is only a size (`isSizeOnly`; old forums wrote `[img=200x100]`), gives a picture with no `words` at all;
 *   so does one inside a quote of a post, since the quote check reads no picture's words and they would be read out as the quoted author's.
 * - A link opened while another link is open closes the open one first, with whatever was
 *   opened inside it, so no anchor nests (that is not valid markup). Nothing is lost: a forgotten
 *   `[/url]` costs nothing, and a properly nested pair costs only the outer link's stray closer,
 *   which stays text. A link that is text (bad target) is not a link and blocks nothing. An image
 *   inside a link is fine: it is a node of its own with a checked source.
 * - `[quote]` is a real quote only when its name is an Act's UUID, and not forged: `forged`, when given, is the Acts whose quotes in this body are doctored (the words are not in the post), and a quote of one is a
 *   `counterfeit` that also names it (`act`), records no span and holds its words as the post's own. Any other name (at most
 *   `MAX_QUOTE_NAME` characters), a bare `[quote]` or `[quote user=<uuid>]` is a `counterfeit`: its
 *   words are the post's own and it names no Act, so the renderer must never draw one as an Act's
 *   words. A `user=` that is not a UUID, a longer name or an empty one makes the opener text.
 * - `[spoiler=title]` is a block with a plain-text title (at most `MAX_SPOILER_TITLE` characters,
 *   "Spoiler" when none or an empty one is given; a longer one makes the opener text). `[ispoiler]`
 *   is inline and holds inline formatting only: while one is open, the opener of a block tag (`BLOCK`)
 *   is text, and so is its closer, so a closer inside cannot close a block opened outside. It is
 *   drawn as a button, so nothing interactive nests in it either: while one is open, a `[url]` opener
 *   and an `[ispoiler]` opener are text (the same count, `openISpoilers`), and so is `[/url]`. A
 *   `[/ispoiler]` still closes the open spoiler, else it could never end. An ispoiler's text is never
 *   auto-linked: the autolink pass skips an `ispoiler` node.
 * - `[noparse]` is taken raw as `[code]` is, but gives a `noparse` node (a text node by another type, so the autolink pass can skip it): its words are the post's own, shown as written. `[hr]` is a
 *   leaf with no closer (a `[/hr]` is text), and `[font=name]` takes a name from `FONTS` only, so no free text reaches a style.
 * - A list's `[*]` is an item marker only directly inside `[list]`; elsewhere it is text.
 *   Blank space before the first item is layout and is not kept; words before it become an
 *   item of their own.
 *
 * - A bare `http://` or `https://` address in text (not inside a `url`, an inline spoiler, or the raw tags) becomes an
 *   `autolink` node after the main pass: its `text` is the address as written, its `href` passed `safeHref`. It ends at
 *   whitespace or a character `safeHref` refuses; trailing `.,;:!?` and a `)` or `]` with no opener in it stay outside.
 *   Text that fails stays text, so `javascript:` and `data:` are never linked. Its words are kept in the visible text.
 * - `@[NAME](UUID)` is a `mention` leaf (a character named in the words): `NAME` is 1 to `NAME_MAX_LENGTH` characters with no `]`, line
 *   break or carriage return, `UUID` is well-formed (case ignored, and the node holds it lowercase), and the `@` stands at the start of
 *   the text or after a character that is not an ASCII letter or digit (`[A-Za-z0-9]`), so `me@[x](...)` is text and `é@[x](...)` is a mention. It is read in the main pass at
 *   the `[` after the `@`, before that `[` is a tag opener, so `@[b](...)` is a mention and never bold. While a link or an inline
 *   spoiler is open it is text, and the raw tags never reach it. Anything that fails the grammar stays text, as written.
 *   `mentionIds` reads the same grammar from a body without the tree (the distinct lowercase ids, in order of first appearance,
 *   uncapped); the database's `write_mentions` and `bbcode_walk` read it again in SQL.
 *
 * The work is bounded, because the input is any player's post (design, "Weigh a design at the
 * scale of a busy instance"). The parser is one pass with an explicit stack, never recursion,
 * so 10,000 nested tags cannot blow the stack. Nesting is capped at `MAX_DEPTH`: past it a
 * tag is text, so a tree is shallow enough for a renderer to recurse over, except a real quote, which is cut: the
 * tree gets one `cut` node where the outermost such quote stood, holding the Acts of every real quote read inside it, and
 * nothing written inside is kept. The parser still follows those quotes (frames with no tree, on the same stack) and
 * reports each one's span, so "every real quote" holds at any depth and the words of a hidden post, quoted anywhere, can be
 * emptied (engine/bbcode/conceal.ts). A counterfeit quote and every other tag past the cap stay text, as written; a real
 * quote inside one is past the cap too, and is cut. A tag longer than
 * `MAX_TAG` characters is text, the next `]` is looked up once for many `[`, a mention is looked for only at a `[` after an `@`, by a sticky pattern that reads at most
 * 2 + `NAME_MAX_LENGTH` + 2 + 36 + 1 characters (`[`, the name, `](`, the UUID, `)`), and a missing
 * `[/code]` or `[/img]` is looked up once and remembered, so no input makes it quadratic.
 */

import { videoOf, YOUTUBE_ID, type Video } from './video.ts';
import { NAME_MAX_LENGTH } from '../rules/name-limit.ts';

export type BbNode =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'autolink'; readonly href: string; readonly text: string }
  /** A character named in the words, `@[NAME](UUID)`: `id` is the UUID lowercased, `name` is as typed. */
  | { readonly type: 'mention'; readonly id: string; readonly name: string }
  | { readonly type: 'bold' | 'italic' | 'underline' | 'strike'; readonly children: readonly BbNode[] }
  | { readonly type: 'color'; readonly color: string; readonly children: readonly BbNode[] }
  | { readonly type: 'size'; readonly size: number; readonly children: readonly BbNode[] }
  | { readonly type: 'url'; readonly href: string; readonly children: readonly BbNode[] }
  /** `words`: the player's own words for the picture, absent where there are none. */
  | { readonly type: 'img'; readonly src: string; readonly words?: string }
  | { readonly type: 'video'; readonly video: Video }
  | { readonly type: 'quote'; readonly act: string; readonly children: readonly BbNode[] }
  /** Real quotes nested past `MAX_DEPTH`, not shown: the Acts they quote, the outermost first, in the order their openers stand. Nothing inside is kept. */
  | { readonly type: 'cut'; readonly acts: readonly string[] }
  /** `act`: the post a forged real quote falsely names (`parse`'s `forged`), null for a counterfeit written as one. */
  | { readonly type: 'counterfeit'; readonly name: string | null; readonly user: string | null; readonly act: string | null; readonly children: readonly BbNode[] }
  | { readonly type: 'spoiler'; readonly title: string; readonly children: readonly BbNode[] }
  | { readonly type: 'ispoiler'; readonly children: readonly BbNode[] }
  | { readonly type: 'code'; readonly text: string }
  | { readonly type: 'noparse'; readonly text: string }
  | { readonly type: 'align'; readonly align: 'center' | 'left' | 'right'; readonly children: readonly BbNode[] }
  | { readonly type: 'hr' }
  | { readonly type: 'sub' | 'sup' | 'marquee' | 'rainbow'; readonly children: readonly BbNode[] }
  | { readonly type: 'font'; readonly font: string; readonly children: readonly BbNode[] }
  | { readonly type: 'glow' | 'shadow'; readonly color: string | null; readonly children: readonly BbNode[] }
  | { readonly type: 'highlight'; readonly color: string; readonly children: readonly BbNode[] }
  | { readonly type: 'list'; readonly ordered: boolean; readonly items: readonly (readonly BbNode[])[] };

/** Longest typed name on a counterfeit quote, after trimming; a longer one makes the opener text. */
export const MAX_QUOTE_NAME = 80;

/** Longest title on a `[spoiler=title]`, after trimming; a longer one makes the opener text. */
export const MAX_SPOILER_TITLE = 80;
/** The title of a spoiler that was given none. */
export const DEFAULT_SPOILER_TITLE = 'Spoiler';

/** The most UTF-16 units of the words a player gives a picture. */
export const MAX_PICTURE_WORDS = 300;
/** Whether an `[img=…]` value says only how big the picture is (`200`, `200x100`, `200 × 100`, `200px`, `50%`), as old forums wrote it: it is no words. */
export const isSizeOnly = (value: string): boolean => /^\d+(?:px|%)?(?:\s*[x×]\s*\d+(?:px|%)?)?$/i.test(value);
/** Whether `words` hold nothing a reader could be told: blanks, and characters that draw nothing. */
export const saysNothing = (words: string): boolean => /^[\s\p{Cc}\p{Cf}\u034f\u115f\u1160\u2800\u3164\uffa0]*$/u.test(words);
/** `text` cut to `most` UTF-16 units, never through a surrogate pair, with no blank left at the cut. */
export function cutPictureWords(text: string, most: number = MAX_PICTURE_WORDS): string {
  if (text.length <= most) return text;
  const last = text.charCodeAt(most - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? most - 1 : most).trimEnd();
}

/**
 * Deepest nesting of tags, one number for every tag; past it a tag is text, except a real quote, which is cut (a `cut` node, its words not kept). Deep enough
 * for quotes of quotes, shallow enough to render by recursion (and for a phone's column: 144px for the innermost quote at 16 on a 360px viewport, measured in the plan, docs/plans/2026-11-13-quote-cut-plan.md).
 * The parse costs the same at any value (a tag past the cap is still a token and a frame); `bbcode_walk` in SQL carries the same number.
 */
export const MAX_DEPTH = 16;
/** Longest address accepted. */
export const MAX_URL_LENGTH = 2048;
/** Longest tag, brackets excluded; a longer one is text. Room for an address at its limit, with quotes and the tag name. */
export const MAX_TAG = MAX_URL_LENGTH + 16;
/**
 * `[size=n]` takes a whole number from 1 to 7, a fixed scale the renderer maps to its own
 * sizes. A free number would let a post hide its words at a pixel or fill the screen with one.
 */
export const MIN_SIZE = 1;
export const MAX_SIZE = 7;

/** CSS basic and extended color names that need no other syntax; anything else must be hex. */
export const NAMED_COLORS: ReadonlySet<string> = new Set([
  'black', 'silver', 'gray', 'grey', 'white', 'maroon', 'red', 'purple', 'fuchsia', 'green', 'lime',
  'olive', 'yellow', 'navy', 'blue', 'teal', 'aqua', 'orange', 'pink', 'brown', 'gold', 'cyan',
  'magenta', 'violet', 'indigo', 'crimson', 'coral', 'salmon', 'turquoise', 'tan', 'khaki', 'beige',
]);

/**
 * The fonts `[font=name]` takes: each allowed name, lowercase, to the CSS stack the renderer sets. A name is
 * compared without case; the node holds the key, never the player's string, so no free text reaches a style.
 */
export const FONTS: Readonly<Record<string, string>> = {
  'verdana': 'Verdana, Geneva, sans-serif',
  'arial': 'Arial, Helvetica, sans-serif',
  'tahoma': 'Tahoma, Geneva, sans-serif',
  'trebuchet ms': '"Trebuchet MS", Helvetica, sans-serif',
  'georgia': 'Georgia, "Times New Roman", serif',
  'times new roman': '"Times New Roman", Times, serif',
  'courier new': '"Courier New", Courier, monospace',
  'comic sans ms': '"Comic Sans MS", "Comic Sans", cursive',
  'impact': 'Impact, Haettenschweiler, sans-serif',
};

/** The default color of a `[highlight]`. */
export const DEFAULT_HIGHLIGHT = 'yellow';

/** What each named color is, as #rrggbb, so a renderer can weigh a color's contrast. */
const NAMED_HEX: Readonly<Record<string, string>> = {
  black: '#000000', silver: '#c0c0c0', gray: '#808080', grey: '#808080', white: '#ffffff', maroon: '#800000',
  red: '#ff0000', purple: '#800080', fuchsia: '#ff00ff', green: '#008000', lime: '#00ff00', olive: '#808000',
  yellow: '#ffff00', navy: '#000080', blue: '#0000ff', teal: '#008080', aqua: '#00ffff', orange: '#ffa500',
  pink: '#ffc0cb', brown: '#a52a2a', gold: '#ffd700', cyan: '#00ffff', magenta: '#ff00ff', violet: '#ee82ee',
  indigo: '#4b0082', crimson: '#dc143c', coral: '#ff7f50', salmon: '#fa8072', turquoise: '#40e0d0', tan: '#d2b48c',
  khaki: '#f0e68c', beige: '#f5f5dc',
};

/** A `safeColor` value as #rrggbb (a name looked up, #rgb doubled), or null for anything else. */
export function colorHex(color: string): string | null {
  const v = color.toLowerCase();
  const named = NAMED_HEX[v];
  if (named) return named;
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return '#' + [...v.slice(1)].map((c) => c + c).join('');
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** From a `[`: the name (code points, as the database counts characters) and the UUID, in the groups of `UUID`'s own shape. */
const MENTION_REST = `\\[([^\\]\\n\\r]{1,${NAME_MAX_LENGTH}})\\]\\(([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\\)`;
const MENTION_AT = new RegExp(MENTION_REST, 'uy');
/* No `i` flag: under `iu`, `[A-Za-z]` would also match U+017F and U+212A, which fold to `s` and `k`; the hex classes above are written in both cases for the same reason. */
const MENTION_SCAN = new RegExp(`(?<![A-Za-z0-9])@${MENTION_REST}`, 'gu');
/**
 * Whether the text read so far ends in an ASCII letter or digit: the character before a mention's `@` may not be one. The set is `[A-Za-z0-9]` and no wider because the SQL twin
 * (0480_mentions.sql) must state the same set without a locale: Postgres's `[[:alnum:]]` follows the database's locale, so `é` would be a letter in one database and not in another.
 */
export function endsInAsciiWordChar(input: string, at: number): boolean {
  return at >= 1 && /[A-Za-z0-9]/.test(input.charAt(at - 1));
}
/**
 * The distinct ids (lowercase) of the mentions a body holds, in order of first appearance, read without a tree: the parser's mention grammar as one scan, with the `@`'s
 * rule as a look-behind (no ASCII letter or digit before it). It does not know `[code]`, a link or a spoiler, so it finds what the database's `write_mentions` finds
 * (`(?<![A-Za-z0-9])@\\[[^]\\n\\r]{1,40}\\]\\(<uuid>\\)`); a name that is not a well-formed UUID is skipped. It does not cap the list: a caller does.
 */
export function mentionIds(body: string): string[] {
  return [...new Set(mentionsOf(body).map((m) => m.id))];
}
/** Each tag of a character in a body, by the grammar `mentionIds` reads: its id in lowercase and the name as typed, which is not always the character's own. */
export function mentionsOf(body: string): { readonly id: string; readonly name: string }[] {
  return [...body.matchAll(MENTION_SCAN)].map((m) => ({ id: (m[2] as string).toLowerCase(), name: m[1] as string }));
}
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
/* Whitespace, C0 and C1 controls, quotes, angle brackets, backticks, backslash, every format
   character (zero-width, direction, soft hyphen, annotation anchors), and the blank-looking
   fillers that are not formats (Hangul fillers, braille blank, combining grapheme joiner). */
const BAD_URL_CHAR = /[\s\u0000-\u001f\u007f-\u009f"'<>`\\\p{Cf}\u034f\u115f\u1160\u2800\u3164\uffa0\u2028\u2029]/u;
const HOST = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i;

/* The authority of an http(s) address: no credentials, a real ASCII host (an international
   name arrives as punycode, `xn--`), and a port that is digits. `https://mfgg.net@evil.example/`
   is a link to evil.example, so any `@` here is a refusal. */
function goodAuthority(authority: string): boolean {
  const colon = authority.indexOf(':');
  const host = colon < 0 ? authority : authority.slice(0, colon);
  if (colon >= 0 && !/^[0-9]{1,5}$/.test(authority.slice(colon + 1))) return false;
  return HOST.test(host) && !host.includes('..');
}

function checkedUrl(raw: string, schemes: readonly string[], allowRelative: boolean): string | null {
  const s = raw.trim();
  if (s.length === 0 || s.length > MAX_URL_LENGTH || BAD_URL_CHAR.test(s)) return null;
  const scheme = /^([^:/?#]*):/.exec(s);
  if (scheme) {
    /* The scheme is whatever precedes the first colon, so an entity or an odd spelling in it
       is simply not on the list. */
    const name = (scheme[1] ?? '').toLowerCase();
    if (!schemes.includes(name)) return null;
    const rest = s.slice(scheme[0].length);
    /* The scheme comes back lowercase; the rest is the player's. */
    const normalized = name + ':' + rest;
    if (name === 'mailto') return rest.length > 0 ? normalized : null;
    const authority = /^\/\/([^/?#]*)/.exec(rest);
    return authority && goodAuthority(authority[1] ?? '') ? normalized : null;
  }
  if (allowRelative && s.startsWith('/') && !s.startsWith('//')) return s;
  return null;
}

/**
 * A color, lowercased, or null: a named one from NAMED_COLORS, or #rgb or #rrggbb. The one check
 * for a color anywhere in the engine, so a post's [color] and a card's ink read the same list.
 */
export function safeColor(raw: string): string | null {
  const v = raw.toLowerCase();
  return NAMED_COLORS.has(v) || HEX_COLOR.test(v) ? v : null;
}

/** The address of a link, or null: http, https, mailto, or a path on this site. */
export function safeHref(raw: string): string | null {
  return checkedUrl(raw, ['http', 'https', 'mailto'], true);
}

/** The source of an image, or null: http or https only. */
export function safeImageSrc(raw: string): string | null {
  return checkedUrl(raw, ['http', 'https'], false);
}

type Out = BbNode[];

interface Frame {
  readonly kind: 'root' | 'simple' | 'list' | 'bareurl' | 'literal' | 'cut';
  /** Lowercase tag name, which a closer matches. */
  readonly name: string;
  /** The opening tag as written. */
  readonly raw: string;
  /** Where `raw` begins in the input (a frame that is not the root's own). */
  readonly rawFrom?: number;
  /** Nearest frame that is not literal, at or below this one (itself when it is not literal). */
  home: Frame;
  /** For a frame that is not literal, the home of the frame under it. */
  readonly parent: Frame | null;
  readonly depth: number;
  /** Where this frame's content goes now. */
  out: Out;
  build?: (children: Out) => BbNode;
  /** A quote of a post, true or forged: what stands in it is another player's. */
  quotesPost?: true;
  /** For a real quote: the Act it names, and where its contents begin in the input (the first character after its opener). */
  quoteAct?: string;
  contentFrom?: number;
  /** For a cut frame: the Acts of every cut in the outermost cut, one array shared by reference; the outermost puts the one node in the tree. */
  acts?: string[];
  ordered?: boolean;
  items?: Out[];
  lead?: Out;
}

const SIMPLE: Readonly<Record<string, 'bold' | 'italic' | 'underline' | 'strike'>> = {
  b: 'bold',
  i: 'italic',
  u: 'underline',
  s: 'strike',
};
/** The tags the parser knows how to open, for a rule that names one (engine/rules/predicates.ts `noTag`). */
export const BBCODE_TAGS: readonly string[] = ['b', 'i', 'u', 's', 'color', 'size', 'url', 'img', 'code', 'quote', 'list', 'spoiler', 'ispoiler', 'video', 'youtube', 'center', 'left', 'right', 'hr', 'sub', 'sup', 'font', 'marquee', 'glow', 'shadow', 'rainbow', 'highlight', 'noparse'];
const OPENERS: ReadonlySet<string> = new Set(BBCODE_TAGS);
const CLOSERS = new Set(['b', 'i', 'u', 's', 'color', 'size', 'url', 'quote', 'list', 'spoiler', 'ispoiler', 'video', 'youtube', 'center', 'left', 'right', 'sub', 'sup', 'font', 'marquee', 'glow', 'shadow', 'rainbow', 'highlight']);
/**
 * The block tags, the ones that cannot stand inside inline text. An `[ispoiler]` holds inline formatting
 * only, so while one is open the opener and the closer of each of these is text. Tags added later that
 * are blocks go in this one set.
 */
const BLOCK: ReadonlySet<string> = new Set([
  'quote', 'code', 'list', 'spoiler', 'center', 'left', 'right', 'hr', 'video', 'youtube', 'marquee',
]);

const SCHEME = /https?:\/\//gi;
const TRAILING = '.,;:!?';

/**
 * Split a text node's bare `http(s)://` addresses out as `autolink` nodes, or null when it holds none. One linear scan:
 * a run (a stretch with no whitespace or character `safeHref` refuses) is measured once however many schemes it holds;
 * an address whose host part fails is skipped past that host part alone, so `http://http://...` costs one step per
 * scheme. The address ends at its run's end, less trailing `.,;:!?` and any `)` or `]` with no opener inside it, and
 * what is left must pass `safeHref`; text that does not is left as written.
 */
function splitAddresses(text: string): BbNode[] | null {
  let parts: BbNode[] | null = null;
  let from = 0;
  let runStart = -1;
  let runEnd = -1;
  SCHEME.lastIndex = 0;
  for (let m = SCHEME.exec(text); m; m = SCHEME.exec(text)) {
    const start = m.index;
    if (start >= runEnd || start < runStart) {
      runStart = start;
      runEnd = start;
      while (runEnd < text.length && !BAD_URL_CHAR.test(text[runEnd] as string) && !(text[runEnd] === '[' && runEnd > start && tagShaped(text, runEnd))) runEnd++;
    }
    const hostFrom = start + m[0].length;
    let hostEnd = hostFrom;
    while (hostEnd < runEnd && !'/?#'.includes(text[hostEnd] as string)) hostEnd++;
    /* With a path, the host part is judged alone first (it holds no scheme, so no two host parts overlap); without one, the
       host part is the whole run and trailing punctuation goes before it is judged. */
    /* A run longer than the longest address from here is no address, and is not measured again for each scheme in it. */
    /* A run that a refused character (not whitespace) ends inside its host part names another host than the one written, so it is no address. */
    const hostCut = hostEnd === runEnd && runEnd < text.length && !/\s/.test(text[runEnd] as string) && text[runEnd] !== '[';
    const hostOk = hostCut || runEnd - start > MAX_URL_LENGTH ? false : hostEnd < runEnd ? safeHref(text.slice(start, hostEnd)) !== null : true;
    const end = hostOk ? trimAddress(text, start, runEnd) : start;
    const href = hostOk && end > hostFrom ? safeHref(text.slice(start, end)) : null;
    if (href === null) {
      SCHEME.lastIndex = hostEnd;
      continue;
    }
    parts ??= [];
    if (start > from) parts.push({ type: 'text', text: text.slice(from, start) });
    parts.push({ type: 'autolink', href, text: text.slice(start, end) });
    from = end;
    SCHEME.lastIndex = end;
  }
  if (!parts) return null;
  if (from < text.length) parts.push({ type: 'text', text: text.slice(from) });
  return parts;
}

/** Whether the `[` at `i` begins something tag-shaped: `[/name]`, or `[name` then `]` or `=` (name is letters or `*`). Reads its own name once. */
function tagShaped(text: string, i: number): boolean {
  let j = i + 1;
  if (text[j] === '/') j++;
  const nameFrom = j;
  while (j < text.length && /[A-Za-z*]/.test(text[j] as string)) j++;
  if (j === nameFrom) return false;
  const c = text[j];
  return c === ']' || (c === '=' && text[i + 1] !== '/');
}

/** Where the address `text[start..end)` ends once trailing `.,;:!?` and a closer with no opener inside it are left outside. */
function trimAddress(text: string, start: number, end: number): number {
  let parens = 0;
  let brackets = 0;
  for (let i = start; i < end; i++) {
    const c = text[i];
    if (c === '(') parens++;
    else if (c === ')') parens--;
    else if (c === '[') brackets++;
    else if (c === ']') brackets--;
  }
  /* parens and brackets now count openers less closers; a negative one is closers that opened nowhere in the address. */
  while (end > start) {
    const c = text[end - 1] as string;
    if (TRAILING.includes(c)) end--;
    else if (c === ')' && parens < 0) { parens++; end--; }
    else if (c === ']' && brackets < 0) { brackets++; end--; }
    else break;
  }
  return end;
}

/**
 * The autolink pass: one iterative walk over the tree, replacing each bare address in a `text` node, except inside a link
 * (`url`, which would nest an anchor) or an inline spoiler (a button holds nothing interactive). `img`, `code`, `noparse`
 * and `video` hold no `text` node. Arrays are the parser's own, so they are rewritten in place.
 */
function autolinkTree(root: Out, known: Map<BbNode, TextSpan> | undefined): void {
  const stack: Out[] = [root];
  while (stack.length > 0) {
    const arr = stack.pop() as Out;
    let changed = false;
    const next: BbNode[] = [];
    for (const n of arr) {
      if (n.type === 'text') {
        const parts = n.text.includes('://') ? splitAddresses(n.text) : null;
        if (parts) {
          changed = true;
          /* The parts are consecutive slices of this node's text, so each text part lies where the node's span begins, plus the parts before it. */
          const span = known?.get(n);
          let at = span?.from ?? 0;
          for (const p of parts) {
            if (known && span && p.type === 'text') known.set(p, { from: at, to: at + p.text.length });
            at += p.type === 'text' || p.type === 'autolink' ? p.text.length : 0;
            next.push(p);
          }
        } else next.push(n);
        continue;
      }
      next.push(n);
      if (n.type === 'url' || n.type === 'ispoiler') continue;
      if ('children' in n) stack.push(n.children as Out);
      else if (n.type === 'list') for (const item of n.items) stack.push(item as Out);
    }
    if (changed) { arr.length = 0; for (const n of next) arr.push(n); }
  }
}

/**
 * Add text to a content list, merged into the `text` node before it when there is one. `known`, when the caller wants spans (`parse`'s `texts`), holds where each text node's
 * words lie in the input, and `from` is where this piece lies there (null when the piece is not a copy of one stretch of the input). A merged node keeps a span only when both of
 * its pieces have one and the second begins where the first ends, so a recorded node is always `input.slice(from, to)`.
 */
function pushText(out: Out, text: string, known: Map<BbNode, TextSpan> | undefined, from: number | null): void {
  if (text.length === 0) return;
  const last = out[out.length - 1];
  if (last && last.type === 'text') {
    const node: BbNode = { type: 'text', text: last.text + text };
    out[out.length - 1] = node;
    if (known) {
      const before = known.get(last);
      known.delete(last);
      if (before && from !== null && before.to === from) known.set(node, { from: before.from, to: from + text.length });
    }
  } else {
    const node: BbNode = { type: 'text', text };
    out.push(node);
    if (known && from !== null) known.set(node, { from, to: from + text.length });
  }
}

function pushNode(out: Out, node: BbNode, known: Map<BbNode, TextSpan> | undefined): void {
  if (node.type === 'text') pushText(out, node.text, known, known?.get(node)?.from ?? null);
  else out.push(node);
}

function unquote(v: string): string {
  return v.length >= 2 && v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1) : v;
}

type QuoteHead =
  | { readonly kind: 'real'; readonly act: string }
  | { readonly kind: 'counterfeit'; readonly name: string | null; readonly user: string | null };

/**
 * What follows `quote` in a quote opener: nothing, `=<name>`, ` user=<id>` or `=<name> user=<id>`,
 * the name quoted or the words up to whitespace and `user=` (in any case). A name that is an Act id is a real quote (`user=`
 * dropped, since the author of a real quote always comes from the post); any other name of 1 to
 * `MAX_QUOTE_NAME` characters is a counterfeit. Null when it is none of these, and the opener is text.
 */
function quoteHead(rest: string): QuoteHead | null {
  let name: string | null = null;
  let tail: string;
  if (rest.startsWith('=')) {
    const v = rest.slice(1);
    if (v.startsWith('"')) {
      const j = v.indexOf('"', 1);
      if (j < 0) return null;
      name = v.slice(1, j);
      tail = v.slice(j + 1);
    } else {
      /* `user=` after any run of whitespace, in any case, as the tail's own test reads it, so it is never swallowed into the name. */
      const at = v.search(/\suser=/i);
      name = at < 0 ? v : v.slice(0, at);
      tail = at < 0 ? '' : v.slice(at);
    }
    name = name.trim();
    if (name.length === 0 || name.length > MAX_QUOTE_NAME) return null;
  } else {
    tail = rest;
  }
  let user: string | null = null;
  if (tail !== '') {
    const m = /^\s+user=(.*)$/i.exec(tail);
    if (!m || !UUID.test(m[1] ?? '')) return null;
    user = (m[1] as string).toLowerCase();
  }
  if (name !== null && UUID.test(name)) return { kind: 'real', act: name.toLowerCase() };
  return { kind: 'counterfeit', name, user };
}

function isBlank(nodes: readonly BbNode[]): boolean {
  return nodes.every((n) => n.type === 'text' && n.text.trim() === '');
}

/** Where the contents of a real quote lie in the input as written: `input.slice(from, to)`, between its opener and its closer (or where the quote was closed without one). */
export interface QuoteSpan {
  readonly act: string;
  readonly from: number;
  readonly to: number;
}

/** Where a `text` node's words lie in the input as written: `input.slice(from, to)` is exactly the node's text. */
export interface TextSpan {
  readonly from: number;
  readonly to: number;
}

/**
 * Copy the span of each `text` node the finished tree holds (and no node that was merged or split away) from `known` to `texts`: one iterative walk, linear in the tree. A span is
 * copied only where the input's slice is the node's text, so a span the bookkeeping got wrong is left out rather than handed to a caller who writes into the input by it.
 */
function collectTexts(input: string, root: readonly BbNode[], known: ReadonlyMap<BbNode, TextSpan>, texts: Map<BbNode, TextSpan>): void {
  const stack: (readonly BbNode[])[] = [root];
  while (stack.length > 0) {
    for (const n of stack.pop() as readonly BbNode[]) {
      if (n.type === 'text') {
        const span = known.get(n);
        if (span && input.slice(span.from, span.to) === n.text) texts.set(n, span);
      } else if ('children' in n) stack.push(n.children);
      else if (n.type === 'list') for (const item of n.items) stack.push(item);
    }
  }
}

/**
 * `spans`, when given, is filled with one entry for each real quote the parse builds, in the order they close, by the offsets the parser itself worked at, so a caller
 * can change the input without re-serializing the tree (engine/bbcode/conceal.ts). It changes nothing about the tree. `forged` is the Acts whose real quotes read as counterfeits (a forged quote records no span).
 * `texts`, when given, is filled with one entry for each `text` node of the returned tree whose words are one contiguous slice of the input, keyed by the node as the tree holds it
 * (as `visibleWalk`'s offsets are): `input.slice(from, to) === node.text`. A node whose pieces are not contiguous in the input, or whose text the parser built rather than copied, is left out. It changes nothing about the tree.
 * `pictures`, when given, is filled with one entry for each `img` node of the returned tree: `input.slice(from, to)` runs from the `[` of its opener to just after its `[/img]`. It changes nothing about the tree.
 * `unclosed`, when given, is filled with the names of the real tags the end of the input closed, innermost first (a tag read as text is not one): the closers that, written at the end, leave the tree as it is.
 */
export function parse(input: string, spans?: QuoteSpan[], forged?: ReadonlySet<string>, texts?: Map<BbNode, TextSpan>, unclosed?: string[], pictures?: Map<BbNode, TextSpan>): BbNode[] {
  /* Where each text node built so far lies in the input, while the tree is still being made (a node that is merged or split away is dropped from it). */
  const known: Map<BbNode, TextSpan> | undefined = texts ? new Map() : undefined;
  /* The ids as the parser reads a quote's: lowercase. */
  const forgedLower = forged && forged.size > 0 ? new Set([...forged].map((a) => a.toLowerCase())) : undefined;
  const root: Frame = { kind: 'root', name: '', raw: '', home: null as never, parent: null, depth: 0, out: [] };
  root.home = root;
  const stack: Frame[] = [root];
  /** How many frames (literal included) are open per tag name, so a stray closer is found without a scan. */
  const open = new Map<string, number>();
  const top = (): Frame => stack[stack.length - 1] ?? root;

  /* Finish a frame that is not literal and place its node in its parent. `closer` is the
     closing tag as written, or null when the frame was closed by the end of input or by an
     outer closer. */
  /** Where the tag being handled begins, which is where a frame it closes ends; the end of the input once the loop is over. */
  let tagAt = 0;
  const finish = (f: Frame, closer: string | null): void => {
    const into = (f.parent ?? root).out;
    if (spans && f.quoteAct !== undefined && f.contentFrom !== undefined) spans.push({ act: f.quoteAct, from: f.contentFrom, to: tagAt });
    if (f.kind === 'cut') {
      /* Only the outermost cut puts a node in the tree; a cut inside one has told it its Act when it opened. */
      if (f.parent?.kind !== 'cut') into.push({ type: 'cut', acts: f.acts ?? [] });
    } else if (f.kind === 'simple' && f.build) {
      into.push(f.build(f.out));
    } else if (f.kind === 'list') {
      const items = f.items ?? [];
      if (f.lead && !isBlank(f.lead)) items.unshift(f.lead);
      into.push({ type: 'list', ordered: f.ordered === true, items });
    } else if (f.kind === 'bareurl') {
      const only = f.out.length === 1 ? f.out[0] : undefined;
      const href = closer !== null && only && (only.type === 'text' || only.type === 'noparse') ? safeHref(only.text) : null;
      if (href !== null && only) {
        into.push({ type: 'url', href, children: [only] });
      } else {
        pushText(into, f.raw, known, f.rawFrom ?? null);
        for (const n of f.out) pushNode(into, n, known);
        if (closer !== null) pushText(into, closer, known, tagAt);
      }
    }
  };

  /** Links that are open and real, which is what a new link must not nest inside. */
  let openUrls = 0;
  /** Inline spoilers that are open and real, so a block tag inside one is found without a scan. */
  let openISpoilers = 0;

  const pop = (): Frame => {
    const f = stack.pop() as Frame;
    open.set(f.name, (open.get(f.name) ?? 1) - 1);
    if (f.kind !== 'literal' && f.name === 'url') openUrls--;
    if (f.kind !== 'literal' && f.name === 'ispoiler') openISpoilers--;
    return f;
  };

  const push = (f: Frame): void => {
    stack.push(f);
    open.set(f.name, (open.get(f.name) ?? 0) + 1);
  };

  /** An opener that is text, remembered so its closer is text too. */
  const literalOpen = (name: string, raw: string): void => {
    const home = top().home;
    pushText(home.out, raw, known, tagAt);
    push({ kind: 'literal', name, raw, home, parent: null, depth: home.depth, out: home.out });
  };

  /** A real quote at the cap: not shown, but followed, so its closer, its span and its Act are read as a quote's are. What is written inside goes to its own `out`, which no tree holds. */
  const openCut = (raw: string, act: string, contentFrom: number): void => {
    const home = top().home;
    const f: Frame = { kind: 'cut', name: 'quote', raw, home: null as never, parent: home, depth: home.depth + 1, out: [], quoteAct: act, contentFrom };
    f.home = f;
    f.acts = home.kind === 'cut' ? home.acts : [];
    f.acts?.push(act);
    push(f);
  };

  const openReal = (name: string, raw: string, kind: Frame['kind'], extra: Partial<Frame>): void => {
    const home = top().home;
    if (home.depth >= MAX_DEPTH) {
      /* Past the cap a real quote is cut and every other tag is text. */
      if (extra.quoteAct !== undefined && extra.contentFrom !== undefined) openCut(raw, extra.quoteAct, extra.contentFrom);
      else literalOpen(name, raw);
      return;
    }
    const f: Frame = { kind, name, raw, rawFrom: tagAt, home: null as never, parent: home, depth: home.depth + 1, out: [], ...extra };
    f.home = f;
    push(f);
    if (name === 'url') openUrls++;
    if (name === 'ispoiler') openISpoilers++;
  };

  /** Whether a quote of a post is open around `f`. At most `MAX_DEPTH` frames are. */
  const inQuoteOfPost = (f: Frame): boolean => {
    for (let at: Frame | null = f; at !== null; at = at.parent) if (at.quotesPost) return true;
    return false;
  };

  /* A new link while a real one is open closes the open one first (with whatever was opened
     inside it and never closed), so no link nests in another. That turns the fewest words and
     tags into text: a forgotten closer costs nothing, and a properly nested pair costs only the
     outer link's stray closer. */
  const closeOpenLink = (): void => {
    while (openUrls > 0) {
      const f = pop();
      if (f.kind !== 'literal') finish(f, null);
    }
  };

  const closeTag = (name: string, raw: string): void => {
    if ((open.get(name) ?? 0) === 0) {
      pushText(top().home.out, raw, known, tagAt);
      return;
    }
    for (;;) {
      const f = pop();
      if (f.name === name) {
        if (f.kind === 'literal') pushText(top().home.out, raw, known, tagAt);
        else finish(f, raw);
        return;
      }
      if (f.kind !== 'literal') finish(f, null);
    }
  };

  let nextClose = -2;
  const closeFrom = (i: number): number => {
    if (nextClose === -1) return -1;
    if (nextClose > i) return nextClose;
    nextClose = input.indexOf(']', i + 1);
    return nextClose;
  };

  const rawEnds: Record<string, { re: RegExp; missing: boolean; at: number }> = {
    code: { re: /\[\/code\]/gi, missing: false, at: -1 },
    img: { re: /\[\/img\]/gi, missing: false, at: -1 },
    video: { re: /\[\/video\]/gi, missing: false, at: -1 },
    youtube: { re: /\[\/youtube\]/gi, missing: false, at: -1 },
    noparse: { re: /\[\/noparse\]/gi, missing: false, at: -1 },
  };

  let pos = 0;
  let textStart = 0;
  for (;;) {
    const i = input.indexOf('[', pos);
    if (i === -1) break;
    /* A mention is read first, where the `@` before this `[` is the last of the text gathered so far, no ASCII letter or digit stands before it, and no link or inline spoiler is open. */
    if (i > textStart && input.charCodeAt(i - 1) === 64 && openUrls === 0 && openISpoilers === 0 && !endsInAsciiWordChar(input, i - 1)) {
      MENTION_AT.lastIndex = i;
      const m = MENTION_AT.exec(input);
      if (m) {
        const home = top().home;
        pushText(home.out, input.slice(textStart, i - 1), known, textStart);
        home.out.push({ type: 'mention', id: (m[2] as string).toLowerCase(), name: m[1] as string });
        textStart = pos = i + m[0].length;
        tagAt = i - 1;
        continue;
      }
    }
    const close = closeFrom(i);
    if (close === -1) break;
    pos = i + 1;
    if (close - i - 1 > MAX_TAG || close === i + 1) continue;
    const body = input.slice(i + 1, close);
    if (body.includes('[')) continue;
    const raw = input.slice(i, close + 1);

    /* Work out what the tag is before touching the text in front of it. */
    let name: string;
    let value: string | undefined;
    let isCloser = false;
    let quoteRest: string | undefined;
    if (body === '*') {
      name = '*';
    } else if (body.startsWith('/')) {
      name = body.slice(1).toLowerCase();
      if (!CLOSERS.has(name)) continue;
      isCloser = true;
    } else if (/^quote(?=$|=|\s)/i.test(body)) {
      name = 'quote';
      quoteRest = body.slice(5);
    } else {
      const eq = body.indexOf('=');
      name = (eq < 0 ? body : body.slice(0, eq)).toLowerCase();
      if (!OPENERS.has(name)) continue;
      if (eq >= 0) value = unquote(body.slice(eq + 1));
    }

    pushText(top().home.out, input.slice(textStart, i), known, textStart);
    textStart = close + 1;
    pos = close + 1;
    tagAt = i;

    if (openISpoilers > 0 && name !== '*' && (BLOCK.has(name) || name === 'url' || (name === 'ispoiler' && !isCloser))) {
      /* Opener or closer, a block tag, a link or a nested spoiler inside an inline spoiler is the words as written
         (the spoiler is a button, and a button holds nothing interactive). */
      pushText(top().home.out, raw, known, tagAt);
    } else if (isCloser) {
      closeTag(name, raw);
    } else if (name === '*') {
      const home = top().home;
      if (home.kind === 'list') {
        const item: Out = [];
        (home.items ??= []).push(item);
        home.out = item;
      } else {
        pushText(home.out, raw, known, tagAt);
      }
    } else if (name === 'code' || name === 'img' || name === 'video' || name === 'youtube' || name === 'noparse') {
      const end = rawEnds[name] as { re: RegExp; missing: boolean; at: number };
      const home = top().home;
      let found = -1;
      /* A picture takes a value, its words. */
      if ((value === undefined || name === 'img') && !end.missing) {
        /* The first closer after a point stays the first closer for every later opener up to
           it, so it is looked up again only once the parser has passed it. */
        if (end.at < close + 1) {
          end.re.lastIndex = close + 1;
          const m = end.re.exec(input);
          if (m) end.at = m.index;
          else end.missing = true;
        }
        if (!end.missing) found = end.at;
      }
      if (found < 0) {
        pushText(home.out, raw, known, tagAt);
      } else if (name === 'code') {
        home.out.push({ type: 'code', text: input.slice(close + 1, found) });
        textStart = pos = found + '[/code]'.length;
      } else if (name === 'noparse') {
        /* Its contents are the post's words as written: one `noparse` node, which the visible text and the renderer treat as a text node and the autolink pass skips. */
        if (found > close + 1) home.out.push({ type: 'noparse', text: input.slice(close + 1, found) });
        textStart = pos = found + '[/noparse]'.length;
      } else if (name === 'video' || name === 'youtube') {
        /* Same bound on work as an image. A video is whatever `videoOf` recognizes; [youtube] also takes a bare id. */
        const inner = found - close - 1 <= MAX_URL_LENGTH + 64 ? input.slice(close + 1, found).trim() : '';
        const video = inner === '' ? null : name === 'youtube' && YOUTUBE_ID.test(inner) ? videoOf(`https://youtu.be/${inner}`) : videoOf(inner);
        if (video) {
          home.out.push({ type: 'video', video });
          textStart = pos = found + name.length + 3;
        } else pushText(home.out, raw, known, tagAt);
      } else if (
        /* A bound on work, not on meaning, so no test can see it: contents this much longer than
           the longest address cannot be one (surrounding blanks are trimmed), and checking them
           would rescan the same long stretch for every opener in front of one closer. */
        found - close - 1 <= MAX_URL_LENGTH + 64 && safeImageSrc(input.slice(close + 1, found)) !== null
      ) {
        const src = safeImageSrc(input.slice(close + 1, found)) as string;
        /* Trimmed first: a pair of quote marks comes off whatever blanks stand around it. */
        const given = value === undefined ? '' : unquote(body.slice(body.indexOf('=') + 1).trim()).trim();
        const none = isSizeOnly(given) || saysNothing(given) || inQuoteOfPost(home);
        const words = none ? '' : cutPictureWords(given);
        const node: BbNode = words === '' ? { type: 'img', src } : { type: 'img', src, words };
        home.out.push(node);
        textStart = pos = found + '[/img]'.length;
        // A cut frame's contents are in no tree.
        if (home.kind !== 'cut') pictures?.set(node, { from: i, to: pos });
      } else {
        /* Only the opener is text; what follows is parsed as usual, so a bad image cannot
           swallow the words and tags between it and some later closer. */
        pushText(home.out, raw, known, tagAt);
      }
    } else if (name in SIMPLE) {
      const type = SIMPLE[name] as 'bold' | 'italic' | 'underline' | 'strike';
      if (value === undefined) openReal(name, raw, 'simple', { build: (children) => ({ type, children }) });
      else literalOpen(name, raw);
    } else if (name === 'color') {
      const v = value === undefined ? null : safeColor(value);
      if (v !== null) {
        openReal(name, raw, 'simple', { build: (children) => ({ type: 'color', color: v, children }) });
      } else literalOpen(name, raw);
    } else if (name === 'size') {
      const n = value !== undefined && /^[1-7]$/.test(value) ? Number(value) : null;
      if (n !== null && n >= MIN_SIZE && n <= MAX_SIZE) {
        openReal(name, raw, 'simple', { build: (children) => ({ type: 'size', size: n, children }) });
      } else literalOpen(name, raw);
    } else if (name === 'url') {
      if (value === undefined) {
        closeOpenLink();
        openReal(name, raw, 'bareurl', {});
      } else {
        const href = safeHref(value);
        if (href !== null) {
          closeOpenLink();
          openReal(name, raw, 'simple', { build: (children) => ({ type: 'url', href, children }) });
        } else literalOpen(name, raw);
      }
    } else if (name === 'quote') {
      const head = quoteHead(quoteRest ?? '');
      if (head === null) literalOpen(name, raw);
      else if (head.kind === 'real') {
        const act = head.act;
        if (forgedLower?.has(act)) {
          /* A forged quote (an Act's verdict, docs/plans/2026-11-20-forged-quotes-design.md): its words are not in the post it names, so it is a counterfeit that says which post it falsely names. It records no span, so no layer
             that empties what a post quotes reaches it, and past the cap it is text as any counterfeit is. */
          openReal(name, raw, 'simple', { build: (children) => ({ type: 'counterfeit', name: null, user: null, act, children }), quotesPost: true });
        } else openReal(name, raw, 'simple', { build: (children) => ({ type: 'quote', act, children }), quotesPost: true, quoteAct: act, contentFrom: close + 1 });
      } else {
        const { name: typed, user } = head;
        openReal(name, raw, 'simple', { build: (children) => ({ type: 'counterfeit', name: typed, user, act: null, children }) });
      }
    } else if (name === 'spoiler') {
      const title = value === undefined ? '' : value.trim();
      if (title.length > MAX_SPOILER_TITLE) literalOpen(name, raw);
      else {
        const shown = title === '' ? DEFAULT_SPOILER_TITLE : title;
        openReal(name, raw, 'simple', { build: (children) => ({ type: 'spoiler', title: shown, children }) });
      }
    } else if (name === 'ispoiler') {
      if (value === undefined) openReal(name, raw, 'simple', { build: (children) => ({ type: 'ispoiler', children }) });
      else literalOpen(name, raw);
    } else if (name === 'center' || name === 'left' || name === 'right') {
      if (value === undefined) openReal(name, raw, 'simple', { build: (children) => ({ type: 'align', align: name, children }) });
      else literalOpen(name, raw);
    } else if (name === 'hr') {
      /* No closer: it is a rule, whole. A `[/hr]` is not in CLOSERS, so it stays text. */
      if (value === undefined) top().home.out.push({ type: 'hr' });
      else pushText(top().home.out, raw, known, tagAt);
    } else if (name === 'sub' || name === 'sup' || name === 'marquee' || name === 'rainbow') {
      if (value === undefined) openReal(name, raw, 'simple', { build: (children) => ({ type: name, children }) });
      else literalOpen(name, raw);
    } else if (name === 'font') {
      const key = value === undefined ? '' : value.trim().toLowerCase();
      if (Object.hasOwn(FONTS, key)) openReal(name, raw, 'simple', { build: (children) => ({ type: 'font', font: key, children }) });
      else literalOpen(name, raw);
    } else if (name === 'glow' || name === 'shadow' || name === 'highlight') {
      const c = value === undefined ? null : safeColor(value);
      if (value !== undefined && c === null) literalOpen(name, raw);
      else if (name === 'highlight') {
        const color = c ?? DEFAULT_HIGHLIGHT;
        openReal(name, raw, 'simple', { build: (children) => ({ type: 'highlight', color, children }) });
      } else {
        openReal(name, raw, 'simple', { build: (children) => ({ type: name, color: c, children }) });
      }
    } else if (name === 'list') {
      if (value === undefined || value === '1') {
        const lead: Out = [];
        openReal(name, raw, 'list', { ordered: value === '1', items: [], lead, out: lead });
      } else literalOpen(name, raw);
    }
  }

  pushText(top().home.out, input.slice(textStart), known, textStart);
  tagAt = input.length;
  while (stack.length > 1) {
    const f = pop();
    if (f.kind !== 'literal') {
      // A bare link with no closer is its words as text, so a closer written for it would be words too.
      if (f.kind !== 'bareurl') unclosed?.push(f.name);
      finish(f, null);
    }
  }
  autolinkTree(root.out, known);
  if (texts && known) collectTexts(input, root.out, known, texts);
  return root.out;
}
