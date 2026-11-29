/**
 * A small SubRip (.srt) parser for Tune It Out's clip subtitles (docs/plans/2026-11-29-tune-it-out-clips-design.md, section 2). It is shared by the page and by
 * tools/check-clips.mjs, so the build and the page cannot disagree about a file. Pure, no DOM, no dependency, and erasable TypeScript only (no enums, no
 * parameter properties) so `node --experimental-strip-types` can import it.
 *
 * Times are seconds. `<i>` makes italic runs; every other tag (`<b>`, `<font ...>`, `{\an8}`) is dropped and its text kept. A fault names the block (its place in
 * the file, counting from 1) and the predicate that failed. The cues are returned even when there are faults, for the check's message; the page uses them only
 * when there are none.
 */

/** A line of a cue, as runs. */
export type CueLine = { text: string; italic: boolean }[];
export type Cue = { start: number; end: number; lines: CueLine[] };

const TIME = String.raw`(\d{2}):(\d{2}):(\d{2})[,.](\d{3})`;
const TIMING = new RegExp(`^\\s*${TIME}\\s*-->\\s*${TIME}\\s*$`);

const seconds = (h: string, m: string, s: string, ms: string): number => Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms) / 1000;

function runsOf(line: string): CueLine {
  const runs: CueLine = [];
  let italic = false;
  let text = '';
  const flush = () => {
    if (text) runs.push({ text, italic });
    text = '';
  };
  for (const part of line.replace(/\{\\[^}]*\}/g, '').split(/(<[^>]*>)/)) {
    if (part.startsWith('<') && part.endsWith('>')) {
      const tag = part.slice(1, -1).trim().toLowerCase();
      if (tag === 'i' || tag === '/i') {
        flush();
        italic = tag === 'i';
      }
    } else text += part;
  }
  flush();
  return runs;
}

export function parseSrt(text: string): { cues: Cue[]; faults: string[] } {
  const cues: Cue[] = [];
  const faults: string[] = [];
  const body = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').trim();
  if (!body) return { cues, faults };
  let prevEnd: number | null = null;
  body.split(/\n[ \t]*\n(?:[ \t]*\n)*/).forEach((block, i) => {
    const n = i + 1;
    const lines = block.split('\n');
    if (!/^\s*\d+\s*$/.test(lines[0]!)) faults.push(`block ${n}: the index is not a number`);
    const m = TIMING.exec(lines[1] ?? '');
    if (!m) {
      faults.push(`block ${n}: the timing line is not HH:MM:SS,mmm --> HH:MM:SS,mmm`);
      return;
    }
    const start = seconds(m[1]!, m[2]!, m[3]!, m[4]!);
    const end = seconds(m[5]!, m[6]!, m[7]!, m[8]!);
    if (end < start) faults.push(`block ${n}: ends before it starts`);
    if (prevEnd !== null && start < prevEnd) faults.push(`block ${n}: starts before block ${n - 1} ends`);
    const runs = lines.slice(2).filter((l) => l.trim() !== '').map(runsOf).filter((r) => r.length > 0);
    if (runs.length === 0) faults.push(`block ${n}: has no text`);
    cues.push({ start, end, lines: runs });
    prevEnd = end;
  });
  return { cues, faults };
}

/** The cue showing at t (`start <= t < end`), by binary search over cues in order. */
export function cueAt(cues: readonly Cue[], t: number): Cue | null {
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = cues[mid]!;
    if (t < c.start) hi = mid - 1;
    else if (t >= c.end) lo = mid + 1;
    else return c;
  }
  return null;
}

/** The latest end among the cues, or 0. */
export function lastEnd(cues: readonly Cue[]): number {
  let latest = 0;
  for (const c of cues) if (c.end > latest) latest = c.end;
  return latest;
}
