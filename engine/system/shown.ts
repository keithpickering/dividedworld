/**
 * What a staff answer may name, as its prompt showed it (issues #2910, #2912 and #2919): a character by the name written with their post, a board by the name it is listed by. The one rule, for a ruling in a thread
 * (chatter.ts), for a Mod's move with a filing, a report or a patrol (judgment.ts) and, of its boards, for a meeting's ruling on a request (meeting.ts).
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
  /** The words as shown. */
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
const TAG_ALONE = /^@\[[^\]\n]+\]\([0-9a-f-]{36}\)(?: \([^()]+\))?$/i;
/** A name as a reader sees it: spacing, letter case and a letter's compatible forms aside. */
export const nameKey = (name: string): string => name.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
/** Whether two names are one name as a reader sees it (`nameKey`). */
const sameName = (a: string, b: string): boolean => nameKey(a) === nameKey(b);

/** What the board calls a post's writer, as a prompt writes it: the name, or the name with its pronouns. */
const calls = (p: ShownPost, name: string): boolean => [p.name, p.name.slice(0, 60)].some((n) => [n, ...(p.pronouns ? [taggedName(n, p.pronouns)] : [])].some((shown) => sameName(shown, name)));

/**
 * The id of the character a group move names, or null where no post shown is by somebody of that name, or two of them are. A name is read as the prompt shows it with a post, with its pronouns or without.
 *
 * It is matched as given first, and an "@" before it is taken off only where that finds nobody shown: `@Dee` and `Dee` may both post.
 *
 * A tag shows the name its writer typed, which may be anybody's (issue #2923): so one who is only tagged is nobody here, an answer that copies a tag
 * counts only where the name typed on it is the writer's own, and an id alone is no name: a prompt shows one only in a tag.
 */
export function shownCharacter(raw: unknown, shown: readonly ShownPost[]): string | null {
  if (typeof raw !== 'string') return null;
  const given = raw.trim();
  const posts = shown.flatMap((p) => (p.originPost ? [p.originPost, p] : [p]));
  // A tag is read only where it is the whole answer, with its pronouns or without: one inside a sentence may be the character who is not meant.
  const [tag] = TAG_ALONE.test(given) ? mentionsOf(given) : [];
  const named = (name: string): ShownPost[] => posts.filter((p) => calls(p, name));
  // A name may begin with "@" itself, so one is taken off only where nobody shown has the name as given (issue #2924).
  const asGiven = named(given);
  const hits = tag ? posts.filter((p) => p.author?.toLowerCase() === tag.id && calls(p, tag.name)) : asGiven.length > 0 ? asGiven : named(given.replace(/^@/, ''));
  // A post whose writer is not known is by whoever else here has exactly its name, or else by somebody nobody can tell: two names may read as one, and then the move is on neither.
  const writer = (p: ShownPost): string | null => (p.author ?? hits.find((h) => h.author !== null && h.name === p.name)?.author ?? null)?.toLowerCase() ?? null;
  const found = new Set(hits.map(writer));
  return found.size === 1 ? [...found][0]! : null;
}

/** A move's params with a board given by its listed name, or with the id beside it as it is listed (`name (id)` in a turn, `name: id` in a meeting), made that id. A name of no board, or of two, is left for the office's repair to refuse. Pure: nothing given is changed. */
export function withBoards(move: unknown, boards: readonly ShownBoard[] | undefined): unknown {
  if (!boards || !isObject(move) || !isObject(move['params'])) return move;
  const params = { ...move['params'] };
  for (const field of ['board', 'into', 'fallback']) {
    const given = params[field];
    if (typeof given !== 'string') continue;
    const named = boards.filter((b) => [b.name, `${b.name} (${b.id})`, `${b.name}: ${b.id}`].some((shown) => sameName(shown, given)));
    if (named.length === 1) params[field] = named[0]!.id;
  }
  return { ...move, params };
}

/** Whether a move is a group move that gives a character: only then does a caller that must read the shown posts' writers need to. */
export const namesCharacter = (move: unknown): boolean => isObject(move) && move['kind'] === 'conferGroup' && isObject(move['params']) && typeof move['params']['character'] === 'string';

/** A `conferGroup` with its character's name made the id (`shownCharacter`), or `unknown` where it names nobody. Any other move, and any where the posts are not given, is left as it is. Pure: nothing given is changed. */
export function withCharacter(move: unknown, posts: readonly ShownPost[] | undefined): { readonly move: unknown; readonly unknown: boolean } {
  if (!posts || !isObject(move) || move['kind'] !== 'conferGroup' || !isObject(move['params'])) return { move, unknown: false };
  const character = shownCharacter(move['params']['character'], posts);
  return character === null ? { move, unknown: true } : { move: { ...move, params: { ...move['params'], character } }, unknown: false };
}
