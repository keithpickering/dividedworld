/**
 * The canvas: the small language an artist draws in, and its painting
 * (`docs/plans/2027-01-02-staff-drawings-plan.md`, Task 2).
 *
 * The words come from a small language model and the given sprites from a database, so nothing here trusts either:
 * whatever arrives, painting ends within fixed bounds of size, time and memory and does not throw. Lines, characters,
 * numbers and sprites are each capped, and everything is clipped before it is drawn, so one command costs about one
 * visit per canvas pixel whatever its numbers say. Pure: no DOM, no vendor, no clock.
 */
import { GLYPHS } from './canvas-font.ts';

export const CANVAS: { readonly width: 256; readonly height: 224 } = Object.freeze({ width: 256, height: 224 });
const { width: W, height: H } = CANVAS;

/** A picture in letters: each row a string, each letter a color of `colors` (`#rrggbb`), anything else see-through. */
export interface Sprite { readonly name: string; readonly colors: Readonly<Record<string, string>>; readonly rows: readonly string[] }
/** One the instance supplies. `about` tells the artist what it is; `credit` is the line its maker is owed. */
export interface ReadySprite extends Sprite { readonly about: string; readonly credit?: string }
export interface Sprites { readonly ready: readonly ReadySprite[]; readonly own: readonly Sprite[] }
export interface Skipped { readonly line: number; readonly text: string; readonly why: string }
export interface Painted {
  /** width × height × 4 bytes, every one opaque. */
  readonly rgba: Uint8Array;
  /** How many commands drew something, `bg` and definitions not counted. */
  readonly marks: number;
  readonly skipped: readonly Skipped[];
  /** The persona's own sprites this drawing placed, from the source or given, each once, in the order first placed. */
  readonly own: readonly Sprite[];
  /** The names of the ready-made sprites it placed, each once, in order. */
  readonly ready: readonly string[];
}

const MAX_LINES = 200;
const MAX_LINE = 4000;
const MAX_SPRITE = 32;
/** A given sprite is cut to this on a side. */
const MAX_GIVEN = 256;
const MAX_NUMBER = 1_000_000;
const WHITE = 0xffffff;

// Words, numbers, colors and names: one list of checks, for the parser and for `spriteProblems`.

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const NAME = /^[a-z0-9-]{1,24}$/;

const wordsOf = (line: string): string[] => line.match(/[^ \t]+/g) ?? [];
const isBlank = (line: string): boolean => !/[^ \t]/.test(line);
const isFence = (line: string): boolean => /^[ \t]*```/.test(line);

function numberOf(word: string): number | null {
  if (!NUMBER.test(word)) return null;
  return Math.min(MAX_NUMBER, Math.max(-MAX_NUMBER, Math.round(Number(word))));
}
function colorOf(word: unknown): number | null {
  if (typeof word !== 'string' || !COLOR.test(word)) return null;
  const hex = word.length === 4 ? [...word.slice(1)].map((c) => c + c).join('') : word.slice(1);
  return parseInt(hex, 16);
}
const hexOf = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
function nameOf(word: unknown): string | null {
  if (typeof word !== 'string') return null;
  const name = word.toLowerCase();
  return NAME.test(name) ? name : null;
}
const isControl = (code: number): boolean => code < 32 || (code >= 127 && code < 160);
const isSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdfff;
/** A sprite's key: one character that can be seen and stored, and is not the see-through dot. */
function isKey(key: string): boolean {
  const code = key.codePointAt(0);
  if (code === undefined || key !== String.fromCodePoint(code)) return false;
  return key !== '.' && key !== ' ' && !isControl(code) && !isSurrogate(code);
}

/** A stranger's words made safe to keep (a database refuses NUL and half pairs) and short. */
function clean(text: string, most: number): string {
  let out = '';
  for (const c of text) {
    const code = c.codePointAt(0)!;
    const safe = c === '\t' ? ' ' : isControl(code) ? '?' : isSurrogate(code) ? '\ufffd' : c;
    if (out.length + safe.length > most) break;
    out += safe;
  }
  return out;
}
const quoted = (word: string): string => `"${clean(word, 24)}"`;

/** The first `most` characters, by code point, without reading the rest of a long string. */
function characters(text: string, most: number): string[] {
  const out: string[] = [];
  for (const c of text) {
    if (out.length >= most) break;
    out.push(c);
  }
  return out;
}

// Sprites

/** A sprite ready to paint: its pixels row by row, -1 see-through. */
interface Stamp { readonly width: number; readonly height: number; readonly cells: Int32Array }
interface Found { readonly stamp: Stamp; readonly sprite: Sprite; readonly ready: boolean }

const objectOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

/** A given sprite as pixels, or null when it has no usable rows. A bad color is see-through. */
function compile(sprite: unknown): Stamp | null {
  const { rows, colors } = objectOf(sprite);
  const table = objectOf(colors);
  const grid = listOf(rows).slice(0, MAX_GIVEN).map((row) => (typeof row === 'string' ? characters(row, MAX_GIVEN) : []));
  const width = grid.reduce((most, row) => Math.max(most, row.length), 0);
  if (width === 0) return null;
  const known = new Map<string, number>();
  const cells = new Int32Array(width * grid.length).fill(-1);
  grid.forEach((row, y) => row.forEach((c, x) => {
    let color = known.get(c);
    if (color === undefined) {
      color = (isKey(c) && Object.hasOwn(table, c) ? colorOf(table[c]) : null) ?? -1;
      known.set(c, color);
    }
    cells[y * width + x] = color;
  }));
  return { width, height: grid.length, cells };
}

/** The given sprites of one kind by name, each compiled when it is first asked for. The first usable one wins. */
function shelf(list: unknown, ready: boolean): (name: string) => Found | null {
  const named = new Map<string, Sprite[]>();
  for (const item of listOf(list)) {
    const { name } = objectOf(item);
    if (typeof name !== 'string') continue;
    const key = name.toLowerCase();
    const same = named.get(key);
    if (same) same.push(item as Sprite);
    else named.set(key, [item as Sprite]);
  }
  const done = new Map<string, Found | null>();
  return (name) => {
    let found = done.get(name);
    if (found !== undefined) return found;
    found = null;
    for (const sprite of named.get(name) ?? []) {
      const stamp = compile(sprite);
      if (stamp === null) continue;
      found = { stamp, sprite, ready };
      break;
    }
    done.set(name, found);
    return found;
  };
}

// The surface, and what is drawn on it

interface Surface {
  readonly pixels: Uint32Array;
  /** Counts the writes, so a command that colored nothing can be told from one that did. */
  writes: number;
}

/** Colors the pixels from (left, top) to (right, bottom), both in, as far as they are on the canvas. */
function fill(on: Surface, left: number, top: number, right: number, bottom: number, color: number): void {
  const from = Math.max(0, left), to = Math.min(W - 1, right);
  if (from > to) return;
  for (let y = Math.max(0, top); y <= Math.min(H - 1, bottom); y++) {
    on.pixels.fill(color, y * W + from, y * W + to + 1);
    on.writes++;
  }
}
const plot = (on: Surface, x: number, y: number, color: number): void => fill(on, x, y, x, y, color);

function box(on: Surface, x: number, y: number, w: number, h: number, color: number): void {
  if (w <= 0 || h <= 0) return;
  const right = x + w - 1, bottom = y + h - 1;
  fill(on, x, y, right, y, color);
  fill(on, x, bottom, right, bottom, color);
  fill(on, x, y, x, bottom, color);
  fill(on, right, y, right, bottom, color);
}

/**
 * The pixels whose centers are inside the ellipse. The middle row or two reach both sides and every row keeps its
 * middle, so an oval of any size touches all four sides of its box.
 */
function oval(on: Surface, x: number, y: number, w: number, h: number, color: number): void {
  if (w <= 0 || h <= 0) return;
  const middle = Math.floor((w - 1) / 2);
  for (let row = Math.max(0, -y); row < Math.min(h, H - y); row++) {
    const dy = (row + 0.5 - h / 2) / (h / 2);
    let inset = Math.ceil(w / 2 - 0.5 - (w / 2) * Math.sqrt(1 - dy * dy));
    if (row === Math.floor((h - 1) / 2) || row === Math.ceil((h - 1) / 2)) inset = 0;
    inset = Math.min(inset, middle);
    fill(on, x + inset, y + row, x + w - 1 - inset, y + row, color);
  }
}

/** One pixel for each step of the longer way, and only the steps that are on the canvas. */
function thinLine(on: Surface, x1: number, y1: number, x2: number, y2: number, color: number): void {
  const steep = Math.abs(y2 - y1) > Math.abs(x2 - x1);
  let a1 = steep ? y1 : x1, b1 = steep ? x1 : y1, a2 = steep ? y2 : x2, b2 = steep ? x2 : y2;
  if (a1 > a2) [a1, b1, a2, b2] = [a2, b2, a1, b1];
  const slope = a2 === a1 ? 0 : (b2 - b1) / (a2 - a1);
  for (let a = Math.max(0, a1); a <= Math.min((steep ? H : W) - 1, a2); a++) {
    const b = Math.round(b1 + (a - a1) * slope);
    plot(on, steep ? b : a, steep ? a : b, color);
  }
}

/** The pixels within half the thickness of the segment. An even thickness sits half a pixel up and left, to be exact. */
function thickLine(on: Surface, x1: number, y1: number, x2: number, y2: number, thick: number, color: number): void {
  const shift = thick % 2 === 0 ? -0.5 : 0;
  const ax = x1 + shift, ay = y1 + shift, dx = x2 - x1, dy = y2 - y1;
  const reach = thick / 2, length = dx * dx + dy * dy;
  const left = Math.max(0, Math.floor(Math.min(x1, x2) - reach)), right = Math.min(W - 1, Math.ceil(Math.max(x1, x2) + reach));
  const top = Math.max(0, Math.floor(Math.min(y1, y2) - reach)), bottom = Math.min(H - 1, Math.ceil(Math.max(y1, y2) + reach));
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const px = x - ax, py = y - ay;
      const along = px * dx + py * dy;
      let away: number;
      if (along <= 0) away = px * px + py * py;
      else if (along >= length) away = (px - dx) ** 2 + (py - dy) ** 2;
      else away = (px * dy - py * dx) ** 2 / length;
      if (away <= reach * reach) plot(on, x, y, color);
    }
  }
}

/** Fills by nonzero winding, corners being pixel centers, then draws the edges so a flat or thin shape still shows. */
function poly(on: Surface, points: readonly number[], color: number): void {
  const edges: [number, number, number, number][] = [];
  for (let i = 0; i < points.length; i += 2) {
    const next = (i + 2) % points.length;
    edges.push([points[i]!, points[i + 1]!, points[next]!, points[next + 1]!]);
  }
  for (let y = 0; y < H; y++) {
    const crossings: { x: number; turn: number }[] = [];
    for (const [x1, y1, x2, y2] of edges) {
      if ((y1 <= y) === (y2 <= y)) continue;
      crossings.push({ x: x1 + ((y - y1) * (x2 - x1)) / (y2 - y1), turn: y2 > y1 ? 1 : -1 });
    }
    crossings.sort((a, b) => a.x - b.x);
    let winding = 0;
    for (let i = 0; i + 1 < crossings.length; i++) {
      winding += crossings[i]!.turn;
      if (winding !== 0) fill(on, Math.ceil(crossings[i]!.x), y, Math.floor(crossings[i + 1]!.x), y, color);
    }
  }
  for (const edge of edges) thinLine(on, ...edge, color);
}

const PLAIN: readonly (readonly [RegExp, string])[] = [[/[‘’‚‛]/g, "'"], [/[“”„‟]/g, '"'], [/[–—―]/g, '-'], [/\t/g, ' ']];

/**
 * Letters in cells of 6 by 11, each font pixel `size` canvas pixels. The outline is the letters grown a font pixel
 * every way, and all of it goes down before any letter.
 */
function text(on: Surface, x: number, y: number, size: number, color: number, outline: number | null, words: string): void {
  const plain = PLAIN.reduce((said, [curly, straight]) => said.replace(curly, straight), words);
  const cell = 6 * size;
  const first = Math.max(0, Math.floor((-size - x) / cell));
  const last = Math.floor((W - 1 + size - x) / cell);
  const shown = characters(plain, last + 1).slice(first);
  const stamp = (ink: number, grow: number) => shown.forEach((c, n) => {
    const glyph = Object.hasOwn(GLYPHS, c) ? GLYPHS[c]! : GLYPHS['?']!;
    const left = x + (first + n) * cell;
    glyph.forEach((row, j) => {
      const top = y + (j + 1) * size;
      for (let i = 0; i < row.length; i++) {
        if (row[i] !== '#') continue;
        fill(on, left + i * size - grow, top - grow, left + (i + 1) * size - 1 + grow, top + size - 1 + grow, ink);
      }
    });
  });
  if (outline !== null) stamp(outline, size);
  stamp(color, 0);
}

/** A sprite edge to edge, each of its pixels `scale` square. It walks the canvas pixels it covers, not the copies. */
function tile(
  on: Surface, { width, height, cells }: Stamp, x: number, y: number, scale: number, columns: number, rows: number, flip: boolean,
): void {
  const right = Math.min(W, x + width * scale * columns), bottom = Math.min(H, y + height * scale * rows);
  for (let py = Math.max(0, y); py < bottom; py++) {
    const v = Math.floor((py - y) / scale) % height;
    for (let px = Math.max(0, x); px < right; px++) {
      const u = Math.floor((px - x) / scale) % width;
      const color = cells[v * width + (flip ? width - 1 - u : u)]!;
      if (color >= 0) plot(on, px, py, color);
    }
  }
}

// The commands

interface Drawing {
  readonly on: Surface;
  /** The sprites the source has defined by the line being read. */
  readonly defined: Map<string, Found>;
  readonly own: (name: string) => Found | null;
  readonly ready: (name: string) => Found | null;
  readonly placedOwn: Map<string, Sprite>;
  readonly placedReady: Set<string>;
}
const find = (drawing: Drawing, name: string): Found | null =>
  drawing.defined.get(name) ?? drawing.own(name) ?? drawing.ready(name);

/** Reads the words after the command's name by a shape: `n` a number, `c` a color. A string says why it cannot. */
function read(words: readonly string[], shape: string, usage: string): number[] | string {
  if (words.length <= shape.length) return usage;
  const values: number[] = [];
  for (let i = 0; i < shape.length; i++) {
    const word = words[i + 1]!;
    const value = shape[i] === 'c' ? colorOf(word) : numberOf(word);
    if (value === null) return shape[i] === 'c' ? `${quoted(word)} is not a color, which is #rrggbb` : usage;
    values.push(value);
  }
  return values;
}
const bound = (value: number, most: number): number => Math.min(most, Math.max(1, value));

/** Draws a command, or says why its line cannot be read. */
type Command = (drawing: Drawing, words: readonly string[], line: string) => string | null;

function shaped(shape: string, usage: string, draw: (on: Surface, values: number[]) => void): Command {
  return ({ on }, words) => {
    const values = read(words, shape, usage);
    if (typeof values === 'string') return values;
    draw(on, values);
    return null;
  };
}

/** `put` and `tile`: a name, then numbers, then perhaps `flip`. */
function place(usage: string, shape: string): Command {
  return (drawing, words) => {
    const values = read(words.slice(1), shape, usage);
    if (typeof values === 'string') return values;
    const name = words[1]!.toLowerCase();
    const found = find(drawing, name);
    if (found === null) return `no sprite is called ${quoted(words[1]!)}`;
    const [x, y, scale, columns = 1, rows = 1] = values as [number, number, number, number?, number?];
    const flip = words[shape.length + 2]?.toLowerCase() === 'flip';
    const before = drawing.on.writes;
    tile(drawing.on, found.stamp, x, y, bound(scale, 8), bound(columns, 64), bound(rows, 64), flip);
    if (drawing.on.writes === before) return null;
    if (found.ready) drawing.placedReady.add(found.sprite.name);
    else drawing.placedOwn.set(name, found.sprite);
    return null;
  };
}

const TEXT_USAGE = 'text takes X Y SIZE COLOR OUTLINE then words';
const POLY_USAGE = 'poly takes COLOR then 3 to 40 corners, each X Y';

const COMMANDS: ReadonlyMap<string, Command> = new Map<string, Command>([
  ['bg', shaped('c', 'bg takes COLOR', (on, [color]) => fill(on, 0, 0, W - 1, H - 1, color!))],
  ['rect', shaped('nnnnc', 'rect takes X Y W H COLOR', (on, [x, y, w, h, color]) => {
    if (w! > 0 && h! > 0) fill(on, x!, y!, x! + w! - 1, y! + h! - 1, color!);
  })],
  ['box', shaped('nnnnc', 'box takes X Y W H COLOR', (on, [x, y, w, h, color]) => box(on, x!, y!, w!, h!, color!))],
  ['oval', shaped('nnnnc', 'oval takes X Y W H COLOR', (on, [x, y, w, h, color]) => oval(on, x!, y!, w!, h!, color!))],
  ['line', shaped('nnnnnc', 'line takes X1 Y1 X2 Y2 THICK COLOR', (on, [x1, y1, x2, y2, thick, color]) => {
    if (bound(thick!, 32) === 1) thinLine(on, x1!, y1!, x2!, y2!, color!);
    else thickLine(on, x1!, y1!, x2!, y2!, bound(thick!, 32), color!);
  })],
  ['poly', ({ on }, words) => {
    const color = read(words, 'c', POLY_USAGE);
    if (typeof color === 'string') return color;
    const corners = words.length - 2;
    if (corners < 6 || corners > 80 || corners % 2 !== 0) return POLY_USAGE;
    const points = words.slice(2).map(numberOf);
    if (points.includes(null)) return POLY_USAGE;
    poly(on, points as number[], color[0]!);
    return null;
  }],
  ['text', ({ on }, words, line) => {
    const values = read(words, 'nnnc', TEXT_USAGE);
    if (typeof values === 'string') return values;
    // The words are the rest of the line, blanks and all, after the name and five words.
    const before = /^[ \t]*(?:[^ \t]+[ \t]+){6}/.exec(line);
    const said = before === null ? '' : line.slice(before[0].length);
    if (said === '') return TEXT_USAGE;
    const [x, y, size, color] = values as [number, number, number, number];
    const none = words[5]!.toLowerCase() === 'none';
    const outline = none ? null : colorOf(words[5]);
    if (!none && outline === null) return `${quoted(words[5]!)} is not a color or none`;
    text(on, x, y, bound(size, 4), color, outline, said);
    return null;
  }],
  ['put', place('put takes NAME X Y SCALE [flip]', 'nnn')],
  ['tile', place('tile takes NAME X Y SCALE COLUMNS ROWS [flip]', 'nnnnn')],
]);

// Reading the source

/** The lines that are read, each to its first 4,000 characters, and the first one past them that says something. */
function linesOf(source: string): { lines: string[]; unread: Skipped | null } {
  const lines: string[] = [];
  let from = 0;
  for (let number = 1; from <= source.length; number++) {
    let end = source.indexOf('\n', from);
    if (end < 0) end = source.length;
    const stop = end > from && source[end - 1] === '\r' ? end - 1 : end;
    const line = source.slice(from, Math.min(stop, from + MAX_LINE));
    from = end + 1;
    if (number <= MAX_LINES) lines.push(line);
    else if (!isBlank(line) && !isFence(line)) {
      return { lines, unread: { line: number, text: clean(line, 120), why: `only the first ${MAX_LINES} lines are read` } };
    }
  }
  return { lines, unread: null };
}

const beginsSprite = (line: string): boolean => /^[ \t]*sprite[ \t]/i.test(line);
/** A command's name and more, or a word and the three numbers of a `put` that leaves its word out. */
const beginsCommand = (line: string): boolean => {
  const [first, ...rest] = wordsOf(line);
  if (first === undefined || rest.length === 0) return false;
  if (COMMANDS.has(first.toLowerCase())) return true;
  return numberOf(first) === null && rest.length >= 3 && rest.slice(0, 3).every((word) => numberOf(word) !== null);
};
const isEnd = (line: string): boolean => /^[ \t]*end[ \t]*$/i.test(line);

/**
 * The rows of the sprite that begins before line `start`, and the line after it. An `end` past a blank line and then a
 * command is not this sprite's: taking it would swallow the drawing between them as rows, and say nothing.
 */
function rowsFrom(lines: readonly string[], start: number): { rows: string[]; next: number } {
  let end = start;
  for (; end < lines.length && !isEnd(lines[end]!) && !beginsSprite(lines[end]!); end++) {
    if (isBlank(lines[end - 1]!) && beginsCommand(lines[end]!)) break;
  }
  const ended = end < lines.length && isEnd(lines[end]!);
  const rows: string[] = [];
  let next = start;
  for (; ended ? next < end : next < end && rows.length < MAX_SPRITE; next++) {
    const line = lines[next]!;
    if (isFence(line)) continue;
    if (!ended && isBlank(line)) break;
    rows.push(line);
  }
  // Past `end`; without one, a blank line that closed the sprite is passed over by the reader itself.
  return { rows: rows.slice(0, MAX_SPRITE), next: ended ? end + 1 : next };
}

/** `K=COLOR` words as a table, or why they are none. */
function colorsOf(words: readonly string[]): Record<string, string> | string {
  const colors: Record<string, string> = {};
  for (const word of words) {
    const key = String.fromCodePoint(word.codePointAt(0)!);
    if (!isKey(key) || word[key.length] !== '=') return `${quoted(word)} is not K=COLOR, K one character that is not "."`;
    const color = colorOf(word.slice(key.length + 1));
    if (color === null) return `${quoted(word.slice(key.length + 1))} is not a color, which is #rrggbb`;
    colors[key] = hexOf(color);
  }
  return words.length > 0 ? colors : 'a sprite needs colors, each K=COLOR';
}

/** Keeps a definition, tidied so that nothing is wrong with it, or says why it cannot be kept. */
function define(drawing: Drawing, words: readonly string[], rows: readonly string[]): string | null {
  const name = nameOf(words[1]);
  if (name === null) return 'a sprite needs a name of 1 to 24 of a to z, 0 to 9 and -';
  if (drawing.ready(name) !== null) return `${quoted(name)} is a ready-made sprite's name, so use another`;
  const colors = colorsOf(words.slice(2));
  if (typeof colors === 'string') return colors;
  if (rows.length === 0) return 'the sprite has no rows';
  // Blanks at a row's end would widen the sprite without being seen.
  const grid = rows.map((row) => characters(row.replace(/(?<![ \t])[ \t]+$/, ''), MAX_SPRITE)
    .map((c) => (Object.hasOwn(colors, c) ? c : '.')));
  const width = grid.reduce((most, row) => Math.max(most, row.length), 1);
  const sprite: Sprite = { name, colors, rows: grid.map((row) => row.join('') + '.'.repeat(width - row.length)) };
  drawing.defined.set(name, { stamp: compile(sprite)!, sprite, ready: false });
  return null;
}

export function paint(source: string, sprites: Sprites): Painted {
  const { own, ready } = objectOf(sprites);
  const drawing: Drawing = {
    on: { pixels: new Uint32Array(W * H).fill(WHITE), writes: 0 },
    defined: new Map(),
    own: shelf(own, false),
    ready: shelf(ready, true),
    placedOwn: new Map(),
    placedReady: new Set(),
  };
  const { lines, unread } = linesOf(typeof source === 'string' ? source : '');
  const skipped: Skipped[] = [];
  let marks = 0;
  for (let i = 0; i < lines.length;) {
    const at = i++;
    const line = lines[at]!;
    const words = wordsOf(line);
    if (words.length === 0 || isFence(line)) continue;
    const first = words[0]!.toLowerCase();
    let why: string | null;
    if (first === 'sprite') {
      const { rows, next } = rowsFrom(lines, i);
      i = next;
      why = define(drawing, words, rows);
    } else {
      let command = COMMANDS.get(first);
      let said = words;
      // A sprite's name where a command's should be is a `put`.
      if (command === undefined && find(drawing, first) !== null) {
        command = COMMANDS.get('put')!;
        said = ['put', ...words];
      }
      const before = drawing.on.writes;
      why = command ? command(drawing, said, line) : `there is no command or sprite called ${quoted(words[0]!)}`;
      if (drawing.on.writes > before && first !== 'bg') marks++;
    }
    if (why !== null) skipped.push({ line: at + 1, text: clean(line, 120), why });
  }
  if (unread) skipped.push(unread);

  const rgba = new Uint8Array(W * H * 4).fill(255);
  drawing.on.pixels.forEach((color, i) => {
    rgba[i * 4] = color >> 16;
    rgba[i * 4 + 1] = (color >> 8) & 255;
    rgba[i * 4 + 2] = color & 255;
  });
  return { rgba, marks, skipped, own: [...drawing.placedOwn.values()], ready: [...drawing.placedReady] };
}

// The guide

const GUIDE = `# The drawing tool
You draw on a ${W} by ${H} pixel canvas (x goes right, y goes down, 0 0 is the top left). It begins white. There is no smoothing: every pixel is one solid color.
Write one command a line. They are drawn in order, later ones on top. Colors are #rrggbb or #rgb.

bg COLOR                                   fill the canvas
rect X Y W H COLOR                         a filled box
box X Y W H COLOR                          an outline, 1 pixel thick
oval X Y W H COLOR                         a filled oval inside that box
line X1 Y1 X2 Y2 THICK COLOR               THICK is 1 to 32
poly COLOR X1 Y1 X2 Y2 X3 Y3 ...           a filled shape, 3 to 40 corners
text X Y SIZE COLOR OUTLINE words to the end of the line
    SIZE is 1 to 4. A letter is 6 by 11 pixels at size 1, twice that at 2, and so on. X Y is its top left. OUTLINE is a color or none.
sprite NAME K=COLOR K=COLOR ...            start a sprite of your own; the lines after it are its rows, one character a pixel,
                                           "." is see-through, and a line saying only "end" ends it. At most ${MAX_SPRITE} by ${MAX_SPRITE}.
                                           NAME is 1 to 24 of a to z, 0 to 9 and -, and not a ready-made sprite's name.
put NAME X Y SCALE [flip]                  draw a sprite (X Y is its top left). SCALE is 1 to 8; flip turns it left to right
tile NAME X Y SCALE COLUMNS ROWS [flip]    draw it many times, edge to edge. COLUMNS and ROWS are 1 to 64`;

export function canvasGuide(sprites: Sprites): string {
  const given = objectOf(sprites);
  const section = (heading: string, list: unknown, ready: boolean): string[] => {
    const shelved = shelf(list, ready);
    const names = new Set<string>();
    for (const item of listOf(list)) {
      const { name } = objectOf(item);
      if (typeof name === 'string') names.add(name.toLowerCase());
    }
    const entries: string[] = [];
    for (const name of names) {
      const found = shelved(name);
      if (found === null) continue;
      const { about } = objectOf(found.sprite);
      const told = ready && typeof about === 'string' ? `: ${clean(about, 300)}` : '';
      entries.push(`${clean(name, 64)} (${found.stamp.width} by ${found.stamp.height})${told}`);
    }
    return entries.length > 0 ? ['', heading, ...entries] : [];
  };
  return [
    GUIDE,
    ...section('Ready-made sprites you may put or tile without defining them (width by height):', given.ready, true),
    ...section('Sprites of your own, drawn before, that you may put or tile again (width by height):', given.own, false),
    `A line that cannot be read is skipped. At most ${MAX_LINES} lines, rows of sprites included.`,
  ].join('\n');
}

// What is wrong with a sprite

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
