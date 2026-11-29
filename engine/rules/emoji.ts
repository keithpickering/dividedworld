import { ok, refuse, type Verdict } from './cards.ts';
import { QUADRANTS, type Quadrant, type ReactionKind, type SecretEmoji } from './types.ts';

/**
 * A reaction a card adds to one post (card notes, Part 3): one emoji and the quadrant it scores in, kept apart from the instance's own set.
 * Pure: the database holds the same key shape (`x-` and hex code points), so a tally row is drawn anywhere with no second read.
 *
 * A secret emoji (docs/plans/2026-11-29-secret-emoji-design.md) is a codeword typed where an emoji is: `:name:`. Its key is the same `x-` and
 * hex of the codeword's characters, its quadrant is the pool's, and the validator knows it only by `codewordHash`. A plain emoji may also have
 * a quadrant fixed by a map, read by `emojiBase`, so the caster cannot mislabel it.
 */

/** What a post-local reaction's key starts with; `instanceProblems` keeps an instance's own reaction keys off it. */
export const LOCAL_PREFIX = 'x-';

/*
 * One RGI emoji. The repository targets ES2022, where a regex literal with the v flag does not compile, so it is built at run time; a runtime
 * without the flag (an older browser's preview) falls back to a pictograph at the grapheme's start and leaves the server, which has it, to decide.
 */
let rgi: RegExp;
try { rgi = new RegExp('^\\p{RGI_Emoji}$', 'v'); } catch { rgi = /^\p{Extended_Pictographic}/u; }

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
const graphemes = (s: string): string[] => [...segmenter.segment(s)].map((g) => g.segment);

/** The trimmed text when it is exactly one grapheme that is one RGI emoji, else null. */
export function singleEmoji(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  const parts = graphemes(t);
  return parts.length === 1 && rgi.test(t) ? t : null;
}

/** A codeword: a colon, 2 to 14 of a-z, 0-9 and _, and a colon (16 in all, post_reaction_kinds.emoji's bound). */
export const CODEWORD = /^:[a-z0-9_]{2,14}:$/;

/** The trimmed, lower-cased text when it is one codeword, else null. */
export function codeword(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim().toLowerCase();
  return CODEWORD.test(t) ? t : null;
}

/** FNV-1a, 64 bits, over `kayfabb-secret-emoji:` and the folded codeword, as 16 hex digits. */
export function codewordHash(word: string): string {
  let h = 0xcbf29ce484222325n;
  for (const b of new TextEncoder().encode(`kayfabb-secret-emoji:${word}`)) {
    h ^= BigInt(b);
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, '0');
}

/** The emoji without its variation selector (U+FE0F) and skin tone (U+1F3FB to U+1F3FF), for comparing: `❤` is `❤️`, and `👍🏽` is `👍`. */
export function emojiBase(emoji: string): string {
  return emoji.replace(/[\u{FE0F}\u{1F3FB}-\u{1F3FF}]/gu, '');
}

/** `x-` and the emoji's code points in lower-case hex, joined by hyphens (`💀` is `x-1f480`); it fits the key pattern `^[a-z][a-z0-9-]*$`. */
export function localKey(emoji: string): string {
  return LOCAL_PREFIX + [...emoji].map((c) => c.codePointAt(0)!.toString(16)).join('-');
}

/** The emoji a local key stands for, or null for any other key (an instance's reaction, or hex that is no one emoji). */
export function emojiOfKey(key: string): string | null {
  if (!key.startsWith(LOCAL_PREFIX)) return null;
  const hex = key.slice(LOCAL_PREFIX.length).split('-');
  if (!hex.every((h) => /^[0-9a-f]{1,6}$/.test(h))) return null;
  const points = hex.map((h) => parseInt(h, 16));
  if (points.some((p) => p > 0x10ffff)) return null;
  const emoji = String.fromCodePoint(...points);
  if (CODEWORD.test(emoji)) return localKey(emoji) === key ? emoji : null;
  // One emoji has one key: a key spelled another way (surrogate halves, leading zeros) is no key, or a tally could split.
  return singleEmoji(emoji) === emoji && localKey(emoji) === key ? emoji : null;
}

/**
 * The one validator a `reaction` card's `validateConfig` calls: a codeword, then the emoji, then the quadrant, each refused in the caster's words.
 * `fixed.secret` is the pool of secret emoji; `fixed.quadrants` maps a plain emoji's base (keys already in `emojiBase` form, or they never match) to the
 * quadrants it may score in: a list of one is where it always scores, whatever was sent; a longer list is a whitelist, and the quadrant sent must be on it.
 */
export type FixedEmoji = { secret?: readonly SecretEmoji[]; quadrants?: Readonly<Record<string, readonly Quadrant[]>> };

/**
 * The quadrants this text may score in, or null when the caster's call is free (not one emoji, not in the map, not a codeword in the pool).
 * One entry means the quadrant is fixed. A codeword in the pool gives its one quadrant. Pure, so the play form asks what the validator will.
 */
export function quadrantsFor(emoji: unknown, fixed: FixedEmoji = {}): readonly Quadrant[] | null {
  const word = codeword(emoji);
  if (word !== null) {
    const hash = codewordHash(word);
    const entry = fixed.secret?.find((e) => e.hash === hash);
    return entry ? [entry.quadrant] : null;
  }
  const one = singleEmoji(emoji);
  return one === null ? null : fixed.quadrants?.[emojiBase(one)] ?? null;
}

export function localReaction(
  config: unknown,
  instanceReactions: readonly Pick<ReactionKind, 'emoji'>[],
  fixed: FixedEmoji = {},
): Verdict<{ emoji: string; quadrant: Quadrant }> {
  const c = typeof config === 'object' && config !== null ? config as { emoji?: unknown; quadrant?: unknown } : {};
  const word = codeword(c.emoji);
  if (word !== null) {
    const hash = codewordHash(word);
    const entry = fixed.secret?.find((e) => e.hash === hash);
    return entry ? ok({ emoji: word, quadrant: entry.quadrant }) : refuse('choose one emoji');
  }
  const emoji = singleEmoji(c.emoji);
  if (emoji === null) {
    const parts = typeof c.emoji === 'string' ? graphemes(c.emoji.trim()) : [];
    return refuse(parts.length > 1 && parts.every((g) => rgi.test(g)) ? 'that is more than one emoji' : 'choose one emoji');
  }
  const base = emojiBase(emoji);
  if (instanceReactions.some((r) => emojiBase(r.emoji) === base)) return refuse('this forum already has that reaction');
  const mapped = fixed.quadrants?.[base];
  if (mapped !== undefined && mapped.length === 1) return ok({ emoji, quadrant: mapped[0]! });
  if (mapped !== undefined) return mapped.includes(c.quadrant as Quadrant) ? ok({ emoji, quadrant: c.quadrant as Quadrant }) : refuse('choose the quadrant it scores in');
  if (!QUADRANTS.includes(c.quadrant as Quadrant)) return refuse('choose the quadrant it scores in');
  return ok({ emoji, quadrant: c.quadrant as Quadrant });
}
