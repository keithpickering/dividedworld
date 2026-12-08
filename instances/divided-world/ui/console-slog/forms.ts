/**
 * The forms (docs/plans/2026-11-28-slog-forms-design.md, sections 2 to 4), with no DOM: the post's units with every run's plain form laid in
 * (`streamOf`), laid out in the terminal's own lines with each run's art under its line (`linesOf`), the reader's place counted over the post's own units
 * (`countsOf`, `indexOf`, `placeOf`, `advance`), the runs told how near a reader is (`tell`), and the ground (`lifted`, `sparkleRows`). It reads the engine's
 * `plainOf` (a .tsx module), so it is tested by vitest (forms.test.tsx) and slog.ts stays plain TypeScript, tested by node.
 */
import type { BbNode } from '../../../../engine/bbcode/parse.ts';
import { visibleWalk } from '../../../../engine/bbcode/visible.ts';
import { plainOf, type TextRun } from '../../../../engine/ui/bbcode/layers.tsx';
import { baseUnits, type Unit } from './slog.ts';

/** A post's units with every run's plain form laid in, and where each run ends: the index just past its last unit. */
export interface Stream {
  readonly units: readonly Unit[];
  readonly ends: ReadonlyMap<TextRun, number>;
}

const isNewline = (u: Unit | undefined): boolean => u !== undefined && u.kind === 'char' && u.ch === '\n';
const isChar = (u: Unit | undefined, ch: string): boolean => u !== undefined && u.kind === 'char' && u.ch === ch;
const spill = (text: string, base: { form?: true; ink?: 'inverse' | 'bright'; dim?: true }): Unit[] => [...text].map((ch) => ({ kind: 'char' as const, ch, ...base }));
const withBreak = (u: Unit, br: number): Unit => ({ ...u, br });

/**
 * The post's units (`unitsOf`) with the runs' plain forms laid in by `plainOf` over the visible text. A `text` piece stands in for the units at its offsets: its
 * characters are form units, and the units it replaces stay as ghosts after it (the post's own, so a place never moves when a strip is peeled or put on). `before`,
 * `after` and the pieces a card gives are form units; each unit carries its run's `ink`. A zero-width piece of any other kind only marks where its run stands. An
 * appendix is printed after the post: a blank line, `C:\DW\POSTS> type <name>` dimmed, then its text. Nothing here reads a screen's width.
 */
export function streamOf(nodes: readonly BbNode[], runs: readonly TextRun[], bands = 16): Stream {
  const walk = visibleWalk(nodes);
  const base = baseUnits(nodes, bands, walk.offsets);
  if (!runs.some((r) => r.plain)) return { units: base, ends: new Map() };
  /* Where each unit stands in the visible text: its own offset, or for one with none the offset it follows (where the visible text keeps a separator for it). */
  const key: number[] = [];
  let seen = 0;
  for (const u of base) {
    if (u.kind === 'char' && u.at !== undefined) { key.push(u.at); seen = u.at + u.ch.length; } else key.push(seen);
  }
  const out: Unit[] = [];
  const ends = new Map<TextRun, number>();
  const appendices: { name: string; text: string; ink: 'inverse' | 'bright' | undefined; run: TextRun | null }[] = [];
  let i = 0;
  const carry = (u: Unit, ink: 'inverse' | 'bright' | undefined): Unit => (ink && u.kind === 'char' ? { ...u, ink } : u);
  for (const piece of plainOf(walk.text, runs)) {
    const run = piece.run;
    const ink = run?.plain?.ink;
    const form = { form: true as const, ...(ink ? { ink } : {}) };
    if (piece.kind === 'own') {
      while (i < base.length && key[i]! < piece.end) out.push(carry(base[i++]!, ink));
    } else if (piece.kind === 'text') {
      let gone = 0;
      const rest: Unit[] = [];
      while (i < base.length && key[i]! < piece.end) {
        const u = base[i++]!;
        if (u.kind === 'char' && u.at !== undefined) gone++; else rest.push(carry(u, ink));
      }
      out.push(...spill(piece.text, form));
      for (let g = 0; g < gone; g++) out.push({ kind: 'char', ch: '', ghost: true });
      out.push(...rest);
    } else if (piece.kind === 'before' || piece.kind === 'after') {
      out.push(...spill(piece.text, form));
    } else if (piece.kind === 'appendix') {
      appendices.push({ name: piece.name ?? '', text: piece.text, ink, run });
      continue;
    }
    /* A piece of any other kind is zero-width: it names where its run stands. */
    if (run?.plain) ends.set(run, out.length);
  }
  while (i < base.length) out.push(base[i++]!);
  for (const a of appendices) {
    const last = out.at(-1);
    const lead = last === undefined || last.kind === 'band' || isNewline(last) ? 1 : 2;
    const prompt = spill(`C:\\DW\\POSTS> type ${a.name}`, { form: true, dim: true });
    const text = spill(a.text, { form: true, ...(a.ink ? { ink: a.ink } : {}) });
    if (prompt.length > 0) prompt[0] = withBreak(prompt[0]!, lead);
    if (text.length > 0) text[0] = withBreak(text[0]!, 1);
    out.push(...prompt, ...text);
    if (a.run?.plain) ends.set(a.run, out.length);
  }
  return { units: out, ends };
}

/** A unit's width in the terminal's cells: its code points, so a wide glyph (a CJK character, an emoji) measures 1 although it may fill two cells. */
const widthOf = (u: Unit): number => (u.kind === 'char' ? [...u.ch].length : 0);

/**
 * The stream laid out in `columns` cells a line (0: not measured, so no wrapping): soft breaks before the first unit of each wrapped line, at word boundaries
 * (a word wider than a line is cut), and each run's `below` art under the line its run's last character ends on, one form unit to a character with a line's leading
 * spaces printed with its first. Every unit gets its `row`. The cursor never counts a soft break, and an art's units are form units, so a different
 * width changes what is typed but never what a reader's place means. Pure and linear in the stream; the screen calls it when the width changes, never per press.
 */
export function linesOf(stream: Stream, columns: number): Stream {
  const units = [...stream.units];
  let col = 0;
  const brk = (at: number): void => { units[at] = withBreak(units[at]!, (units[at]!.br ?? 0) + 1); col = 0; };
  for (let k = 0; k < units.length && columns > 0;) {
    const u = units[k]!;
    if (u.kind === 'band') { col = 0; k++; continue; }
    if (u.br) col = 0;
    if (isNewline(u)) { col = 0; k++; continue; }
    /* One word: its letters, then the spaces after them. */
    let end = k;
    let letters = 0;
    while (end < units.length && units[end]!.kind === 'char' && !isChar(units[end], ' ') && !isNewline(units[end]) && (end === k || !units[end]!.br)) { letters += widthOf(units[end]!); end++; }
    while (end < units.length && isChar(units[end], ' ') && (end === k || !units[end]!.br)) end++;
    if (col > 0 && col + letters > columns && !units[k]!.br) brk(k);
    for (let j = k; j < end; j++) {
      if (col > 0 && col + widthOf(units[j]!) > columns && !isChar(units[j], ' ')) brk(j);
      col += widthOf(units[j]!);
    }
    k = Math.max(end, k + 1);
  }
  /* The art, under the line each run's last character ends on. */
  const inserts = new Map<number, Unit[]>();
  for (const [run, end] of stream.ends) {
    const below = run.plain?.below;
    if (!below) continue;
    let last = end - 1;
    while (last > 0 && (units[last]!.kind !== 'char' || (units[last] as { ghost?: true }).ghost || isNewline(units[last]))) last--;
    if (last < 0 || units[last]!.kind !== 'char' || isNewline(units[last])) continue;
    let from = last;
    while (from > 0 && !units[from]!.br && units[from - 1]!.kind === 'char' && !isNewline(units[from - 1])) from--;
    let column = 0;
    for (let j = from; j < last; j++) column += widthOf(units[j]!);
    let tail = last;
    while (tail + 1 < units.length && units[tail + 1]!.kind === 'char' && !units[tail + 1]!.br && !isNewline(units[tail + 1])) tail++;
    const ink = run.plain?.ink;
    const art: Unit[] = [];
    for (const line of below.art(column, columns > 0 ? columns : 80, below.label)) {
      const lead = line.length - line.trimStart().length;
      [...line.slice(lead)].forEach((c, n) => art.push({ kind: 'char', ch: n === 0 ? ' '.repeat(lead) + c : c, form: true, art: true, ...(ink ? { ink } : {}), ...(n === 0 ? { br: 1 } : {}), ...(art.length === 0 ? { label: below.label } : {}) }));
    }
    inserts.set(tail + 1, [...(inserts.get(tail + 1) ?? []), ...art]);
  }
  const placed: Unit[] = [];
  const shift: number[] = [];
  for (let n = 0; n <= units.length; n++) {
    shift.push(placed.length - n);
    const art = inserts.get(n);
    if (art) placed.push(...art);
    if (n < units.length) placed.push(units[n]!);
  }
  const ends = new Map<TextRun, number>();
  for (const [run, end] of stream.ends) ends.set(run, end + shift[end]!);
  let row = 0;
  const rowed = placed.map((u): Unit => {
    row += u.br ?? 0;
    const r = { ...u, row };
    if (isNewline(u)) row++;
    return r;
  });
  return { units: rowed, ends };
}

/** What counting a stream gives: the post's own units (ghosts among them) and the typed ones (ghosts none) before each index, and the first index at which each count of own is reached. */
export interface Counts {
  readonly own: readonly number[];
  readonly typed: readonly number[];
  readonly first: readonly number[];
}

export function countsOf(units: readonly Unit[]): Counts {
  const own = [0];
  const typed = [0];
  const first = [0];
  units.forEach((u, i) => {
    const mine = !(u.kind === 'char' && u.form);
    own.push(own[i]! + (mine ? 1 : 0));
    typed.push(typed[i]! + (u.kind === 'char' && u.ghost ? 0 : 1));
    if (mine) first.push(i + 1);
  });
  return { own, typed, first };
}

/** A reader's place: the post's own units passed, and the form units typed after the last of them. */
export interface Place { readonly own: number; readonly extra: number }

/** Ghosts cost nothing: the cursor steps over them. */
function settle(units: readonly Unit[], at: number): number {
  let j = at;
  while (j < units.length && units[j]!.kind === 'char' && (units[j] as { ghost?: true }).ghost) j++;
  return j;
}

/** The index of a place in a stream: just past its `own`th own unit (clamped), then the form units typed after it, never past the next own unit. */
export function indexOf(units: readonly Unit[], counts: Counts, place: Place): number {
  const own = Math.min(place.own, counts.first.length - 1);
  let j = counts.first[own]!;
  const stop = j + Math.max(0, place.extra);
  while (j < stop && j < units.length && units[j]!.kind === 'char' && (units[j] as { form?: true }).form) j++;
  return settle(units, j);
}

/** The place an index stands for. */
export function placeOf(counts: Counts, index: number): Place {
  const own = counts.own[index] ?? 0;
  return { own, extra: index - (counts.first[own] ?? 0) };
}

/** Where a press that reveals `worth` units ends, from index `from`: ghosts cost nothing. */
export function advance(units: readonly Unit[], from: number, worth: number): number {
  let j = settle(units, from);
  for (let left = worth; left > 0 && j < units.length; left--) j = settle(units, j + 1);
  return j;
}

/**
 * What a press from `before` to `after` tells the runs: each run whose end is ahead within `near` typed units gets how near (0 to 1); a run whose end the press
 * passed gets 0, and the last such run's `typed` is called. Never called for a place that is only loaded.
 */
export function tell(stream: Stream, counts: Counts, before: number, after: number, near: number): void {
  let passed: TextRun | null = null;
  let latest = -1;
  for (const [run, end] of stream.ends) {
    const p = run.plain;
    if (!p || (!p.near && !p.typed)) continue;
    /* A run standing before any unit (position 0) is passed by the first press. */
    const at = Math.max(1, end);
    if (before < at && after >= at) {
      p.near?.(0);
      if (end > latest) { latest = end; passed = run; }
    } else if (after < at && near > 0) {
      const away = counts.typed[end]! - counts.typed[after]!;
      if (away <= near) p.near?.(Math.min(1, Math.max(0, 1 - away / near)));
    }
  }
  passed?.plain?.typed?.();
}

/* ---- The ground ---- */

/** The terminal's ground (slog.css `--dw-slog-ground`). */
export const GROUND = '#050805';

const channel = (v: number): number => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const luminance = (hex: string): number => { const [r, g, b] = rgb(hex); return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b); };

/** WCAG's contrast ratio of two `#rrggbb` colors. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** A line ink as the terminal prints it: lifted toward white until it reads `min`:1 on the ground. */
export function lifted(ink: string, ground = GROUND, min = 7): string {
  let now = ink.toLowerCase();
  for (let step = 1; step <= 20 && contrast(now, ground) < min; step++) {
    const t = step / 20;
    now = `#${rgb(ink).map((v) => Math.round(v + (255 - v) * t).toString(16).padStart(2, '0')).join('')}`;
  }
  return now;
}

/** A line ink dimmed for the appendix's prompt: mixed toward the ground, then lifted back to 7:1 (a dimming by opacity would drop a lifted ink under it). */
export function dimmed(ink: string, ground = GROUND, min = 7): string {
  const [a, b] = [rgb(ink), rgb(ground)];
  const mixed = `#${a.map((v, i) => Math.round(v * 0.65 + b[i]! * 0.35).toString(16).padStart(2, '0')).join('')}`;
  return lifted(mixed, ground, min);
}

/** A small seeded generator (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** One frame of a sparkle: `rows` lines of `columns` cells, a glyph in about `density` of the cells past the first `filled(row)` (the words'), the same cells for the same `frame`. */
export function sparkleRows(sparkle: { glyphs: string; density: number; seed: number }, frame: number, columns: number, rows: number, filled: (row: number) => number): string[] {
  const glyphs = [...sparkle.glyphs];
  const rand = seeded(sparkle.seed * 7919 + frame * 104729 + 1);
  const out: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = '';
    const from = filled(r);
    for (let c = 0; c < columns; c++) {
      const hit = rand();
      const pick = rand();
      line += c >= from && glyphs.length > 0 && hit < sparkle.density ? glyphs[Math.floor(pick * glyphs.length)]! : ' ';
    }
    out.push(line);
  }
  return out;
}
