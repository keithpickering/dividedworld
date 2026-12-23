/** A copy word set mid-sentence: its first letter lowered ("The staff" becomes "the staff"). A word the instance wrote lower already stays. */
export const lowerFirst = (word: string): string => (word === '' ? word : word[0]!.toLowerCase() + word.slice(1));

/** A copy word that opens a sentence: its first letter raised ("the game" becomes "The game"). */
export const upperFirst = (word: string): string => (word === '' ? word : word[0]!.toUpperCase() + word.slice(1));

/** The fractions with a word of their own; any other share under a vote is said as a percent. */
const FRACTIONS: ReadonlyArray<readonly [number, string]> = [[0.75, 'three quarters'], [0.5, 'half'], [0.25, 'a quarter'], [0.2, 'a fifth'], [0.1, 'a tenth']];

/**
 * A share of a vote in words, read from a card's own rules and never restated: 1 is "a vote", 0.5 "half a vote", 0.1 "a tenth of a vote", 0.75 "three quarters of a vote", more than one "2 votes",
 * and a share with no word of its own a percent ("15% of a vote").
 */
export function shareWords(share: number): string {
  if (share === 1) return 'a vote';
  if (share > 1) return `${Number(share.toFixed(2))} votes`;
  const bare = fractionWords(share);
  return bare === 'half' ? 'half a vote' : `${bare} of a vote`;
}

/**
 * A share as a bare fraction of something, from the same table as `shareWords` so the two cannot drift: 1 is "all", 0.5 "half", 0.75 "three quarters", 0.25 "a quarter", and a share with no word of
 * its own a percent ("15%"). It is for a share above 0 and at most 1; a share outside that range is not a fraction of anything.
 */
export function fractionWords(share: number): string {
  if (share === 1) return 'all';
  const named = FRACTIONS.find(([n]) => Math.abs(n - share) < 1e-9);
  return named ? named[1] : `${Number((share * 100).toFixed(2))}%`;
}

/** What is written before a name and not said: a quotation mark, a bracket. */
const UNSAID = /^[^\p{L}\p{N}]+/u;
/** Spelled with a vowel first and said with a consonant: "you" (a Unicorn, a Used Sock, a European, a Unanimous Vote, a Uranium Ring, a USB Stick), "won" (a One-Hit Wonder) and "wee" (a Ouija Board). */
const SAID_AS_CONSONANT = /^(?:eu|ewe|one(?!\p{L})|once|onesie|ouija|ufo|u(?!\p{L})|u[kst][aeiou]|usb(?!\p{L})|uran|unanim|uni(?:[tv]|on|corn|cycle|form|que))/iu;
/** Said with a vowel first and spelled otherwise: a silent h (an Hourglass), a letter said by its name (an X-Ray), and eight, eleven and eighteen in figures. */
const SAID_AS_VOWEL = /^(?:hour|honest|honou?r|heir|[fhlmnrsx](?![\p{L}'’])|8|1[18](?!\d))/iu;

/** A name after its article, by how the name starts when it is said: "a Beanie", "an Orange Beanie", "a Unicorn", "an 8 Ball". A name spoken of as a `pair` is "a pair of Shades", whatever its first letter. */
export function withArticle(name: string, pair?: boolean): string {
  if (pair) return `a pair of ${name}`;
  const said = name.replace(UNSAID, '');
  return `${SAID_AS_VOWEL.test(said) || (/^[aeiou]/iu.test(said) && !SAID_AS_CONSONANT.test(said)) ? 'an' : 'a'} ${name}`;
}

/**
 * A Random Event's line, cut where `{item}` stands in it: the words before, between and after the found item's name. An "a" or "an" written just before
 * `{item}` becomes the one the name takes ("You find a {item}" is "You find an " before "Orange Beanie", and "You find a pair of " before a `pair`), and
 * keeps its capital. No other word changes.
 */
export function eventWords(line: string, item: string | null, pair?: boolean): readonly string[] {
  const parts = line.split('{item}');
  if (item === null) return parts;
  const article = withArticle(item, pair).slice(0, -item.length);
  return parts.map((part, i) => (i === parts.length - 1 ? part : part.replace(/(?<![\p{L}\p{N}'’-])(a)n? $/iu, (_, a: string) => a + article.slice(1))));
}
