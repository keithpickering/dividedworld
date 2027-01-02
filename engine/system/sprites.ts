/**
 * A sprite as data, and what makes one sound: its name, its colors, its keys and its rows. The canvas (`canvas.ts`) paints
 * with these rules and an instance's content is held to them (`engine/rules/instance.ts`). They are apart from the canvas
 * because the browser loads the instance's rules: importing the canvas there would send every visitor its font.
 */

/** A picture in letters: each row a string, each letter a color of `colors` (`#rrggbb`), anything else see-through. */
export interface Sprite { readonly name: string; readonly colors: Readonly<Record<string, string>>; readonly rows: readonly string[] }
/** One the instance supplies. `about` tells the artist what it is; `credit` is the line its maker is owed. */
export interface ReadySprite extends Sprite { readonly about: string; readonly credit?: string }

const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const NAME = /^[a-z0-9-]{1,24}$/;

export function colorOf(word: unknown): number | null {
  if (typeof word !== 'string' || !COLOR.test(word)) return null;
  const hex = word.length === 4 ? [...word.slice(1)].map((c) => c + c).join('') : word.slice(1);
  return parseInt(hex, 16);
}
export function nameOf(word: unknown): string | null {
  if (typeof word !== 'string') return null;
  const name = word.toLowerCase();
  return NAME.test(name) ? name : null;
}
const isControl = (code: number): boolean => code < 32 || (code >= 127 && code < 160);
const isSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdfff;
/** A sprite's key: one character that can be seen and stored, and is not the see-through dot. */
export function isKey(key: string): boolean {
  const code = key.codePointAt(0);
  if (code === undefined || key !== String.fromCodePoint(code)) return false;
  return key !== '.' && key !== ' ' && !isControl(code) && !isSurrogate(code);
}

/** A stranger's words made safe to keep (a database refuses NUL and half pairs) and short. */
export function clean(text: string, most: number): string {
  let out = '';
  for (const c of text) {
    const code = c.codePointAt(0)!;
    const safe = c === '\t' ? ' ' : isControl(code) ? '?' : isSurrogate(code) ? '\ufffd' : c;
    if (out.length + safe.length > most) break;
    out += safe;
  }
  return out;
}
export const quoted = (word: string): string => `"${clean(word, 24)}"`;

export const objectOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
export const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

/** What is wrong with a sprite no side of which may be over `most`, as sentences; [] is none. */
export function spriteProblems(sprite: Sprite, most: number): string[] {
  const { name, colors, rows } = objectOf(sprite);
  const problems = new Set<string>();
  if (nameOf(name) === null) problems.add('the name must be 1 to 24 of a to z, 0 to 9 and -');
  const table = objectOf(colors);
  for (const [key, color] of Object.entries(table)) {
    if (!isKey(key)) problems.add(`the key ${quoted(key)} is not one character other than "." or a blank`);
    if (colorOf(color) === null) problems.add(`${typeof color === 'string' ? quoted(color) : 'a value'} is not a color, which is #rrggbb`);
  }
  const list = listOf(rows);
  if (list.length === 0) problems.add('it has no rows');
  if (list.length > most) problems.add(`it is taller than ${most} rows`);
  const widths = new Set<number>();
  for (const row of list) {
    if (typeof row !== 'string') {
      problems.add('a row is not a string');
      continue;
    }
    const letters = [...row];
    widths.add(letters.length);
    if (letters.length > most) problems.add(`a row is longer than ${most}`);
    for (const c of letters) {
      if (c !== '.' && c !== ' ' && c !== '\t' && !Object.hasOwn(table, c)) problems.add(`the letter ${quoted(c)} has no color`);
    }
  }
  if (widths.size === 1 && widths.has(0)) problems.add('its rows are empty');
  if (widths.size > 1) problems.add('its rows are of different lengths');
  return [...problems];
}
