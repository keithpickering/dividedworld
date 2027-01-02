/**
 * One way every post excerpt a model reads is cut and marked (the excerpts-and-orders design, section 1).
 *
 * The staff and the personas are shown other people's posts in excerpt, and an excerpt that stopped mid-word with nothing to say so
 * was reviewed as the author's own words. So every cut is marked: `excerpt` returns the text on one line, and where it is over
 * `most`, or `cut` says the source (SQL) already shortened it, cut at a word (`cutAtWord`) and ending in "…". `EXCERPT_WORDS` is
 * the one sentence a prompt that shows excerpts says, once, plainly and never in character.
 *
 * Names, titles and other strings that are not a post keep the cut they have.
 */
import { excerptNotes, noteAcross, notesIn, type PictureWords } from './pictures.ts';
import { cutAtWord } from './validate.ts';

export const EXCERPT_WORDS = 'An excerpt that ends in … was shortened by the game for space; its author wrote more.';

export function excerpt(text: string, most: number, cut = false): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line === '' || (line.length <= most && !cut)) return line;
  const words = cutAtWord(line, Math.min(line.length, most));
  // No piece of a picture's note is read: one the cut falls in is kept whole where it fits, or where it opens the text, and left out where not.
  const note = noteAcross(line, words.length);
  if (note === null) return `${words}…`;
  return `${note.from === 0 || note.to <= most ? line.slice(0, note.to) : line.slice(0, note.from).trimEnd()}…`;
}

/**
 * A post's words as an excerpt, its pictures noted (pictures.ts). A machine's description is told only where it fits: where its note would run past the excerpt, or would be cut out of it, the
 * excerpt is the one with the short note, so a long description never takes a whole excerpt and never loses a picture from one.
 */
export function noteExcerpt(text: string, most: number, cut: boolean, wordsFor?: (address: string) => PictureWords | null): string {
  const plain = excerpt(excerptNotes(text, cut), most, cut);
  if (wordsFor === undefined) return plain;
  const told = excerpt(excerptNotes(text, cut, wordsFor), most, cut);
  return told.length <= most + 1 && notesIn(told) >= notesIn(plain) ? told : plain;
}
