/**
 * What a staff answer may name, as its prompt showed it (issues #2910 and #2912): a character by the name written with their post or in a tag, a board by the name it is listed by. The one rule, for a ruling in a thread
 * (chatter.ts) and for a Mod's move with a filing, a report or a patrol (judgment.ts).
 *
 * A name is looked for only among the characters the prompt showed, never the board's, and a name of nobody, or of two, is nobody: the caller says no more than that. Nothing here reads who owns a character.
 *
 * Pure, and imports nothing of the calls that use it.
 */
import { mentionsOf } from '../bbcode/parse.ts';
import { taggedName, type PronounSet } from '../rules/pronouns.ts';

/** A post (or anything else with a name on it and words under it, such as a report) as a prompt showed it, with the id the prompt does not show. */
export interface ShownPost {
  /** Null where the caller could not learn it: the name was shown all the same. */
  readonly author: string | null;
  readonly name: string;
  readonly pronouns: PronounSet | null;
  /** The words as shown: the tags in them name characters too. */
  readonly body: string;
  /** The post its thread was spun from, shown above it. */
  readonly originPost?: ShownPost | null;
}

/** A board as a prompt lists it. */
export interface ShownBoard {
  readonly id: string;
  readonly name: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TAG_ALONE = /^@\[[^\]\n]+\]\([0-9a-f-]{36}\)(?: \([^()]+\))?$/i;
const nameKey = (name: string): string => name.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * The id of the character a group move names, or null where the posts show nobody, or more than one, by that name. A name is read as the prompt shows it: with a post (with its pronouns or without) or in a tag.
 * A tag's name is what its writer typed, so it counts only for a character with no post here, and never for the name on a post whose writer is not known: that name is nobody's, unless another post here has it. An id is as it was given, for the office's repair to hold.
 */
export function shownCharacter(raw: unknown, shown: readonly ShownPost[]): string | null {
  if (typeof raw !== 'string') return null;
  const given = raw.trim();
  if (UUID.test(given)) return given;
  const posts = shown.flatMap((p) => (p.originPost ? [p.originPost, p] : [p]));
  const names = new Map<string, Set<string>>();
  const calledBy = (p: ShownPost): Set<string> => new Set([p.name, p.name.slice(0, 60), ...(p.pronouns ? [taggedName(p.name, p.pronouns), taggedName(p.name.slice(0, 60), p.pronouns)] : [])].map(nameKey));
  for (const p of posts) if (p.author !== null) names.set(p.author.toLowerCase(), calledBy(p));
  const authors = new Set(names.keys());
  for (const { id, name } of posts.flatMap((p) => mentionsOf(p.body))) if (!authors.has(id)) names.set(id, (names.get(id) ?? new Set()).add(nameKey(name)));
  // A tag is read only where it is the whole answer, with its pronouns or without: one inside a sentence may be the character who is not meant.
  const [tag] = TAG_ALONE.test(given) ? mentionsOf(given) : [];
  if (tag) return names.has(tag.id) ? tag.id : null;
  const key = nameKey(given.replace(/^@/, ''));
  const found = [...names].filter(([, called]) => called.has(key));
  if (found.length !== 1) return null;
  const id = found[0]![0];
  return !authors.has(id) && posts.some((p) => p.author === null && calledBy(p).has(key)) ? null : id;
}

/** A move's params with a board given by its listed name, or with the id beside it as it is listed, made that id. A name of no board, or of two, is left for the office's repair to refuse. Pure: nothing given is changed. */
export function withBoards(move: unknown, boards: readonly ShownBoard[] | undefined): unknown {
  if (!boards || !isObject(move) || !isObject(move['params'])) return move;
  const params = { ...move['params'] };
  for (const field of ['board', 'into', 'fallback']) {
    const given = params[field];
    if (typeof given !== 'string') continue;
    const named = boards.filter((b) => [b.name, `${b.name} (${b.id})`].some((shown) => nameKey(shown) === nameKey(given)));
    if (named.length === 1) params[field] = named[0]!.id;
  }
  return { ...move, params };
}

/** Whether a move names its character by anything but an id: only then does a caller that must read the shown posts' writers need to. */
export const namesCharacter = (move: unknown): boolean => isObject(move) && move['kind'] === 'conferGroup' && isObject(move['params']) && typeof move['params']['character'] === 'string' && !UUID.test(move['params']['character'].trim());

/** A `conferGroup` with its character's name made the id (`shownCharacter`), or `unknown` where it names nobody. Any other move, and any where the posts are not given, is left as it is. Pure: nothing given is changed. */
export function withCharacter(move: unknown, posts: readonly ShownPost[] | undefined): { readonly move: unknown; readonly unknown: boolean } {
  if (!posts || !isObject(move) || move['kind'] !== 'conferGroup' || !isObject(move['params'])) return { move, unknown: false };
  const character = shownCharacter(move['params']['character'], posts);
  return character === null ? { move, unknown: true } : { move: { ...move, params: { ...move['params'], character } }, unknown: false };
}
