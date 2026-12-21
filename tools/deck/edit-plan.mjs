/**
 * The edit's arithmetic (docs/plans/2026-12-21-effects-deck-plan.md, Task 16): where each take sits when they are laid end to end,
 * which spans of the game's sound the music ducks under, how a length is said, how short a track is, and what ffmpeg's two logs
 * (`silencedetect` and `loudnorm`) mean. Pure: no files, no ffmpeg; `edit.mjs` runs the commands and uses these.
 */

/** The mix's loudness target: integrated LUFS and true peak in dBTP. */
export const TARGET = Object.freeze({ i: -14, tp: -1, lra: 11 });

/**
 * The takes laid end to end in the sheet's order, hard cuts.
 * @param {{ id: string }[]} sheet the run sheet's entries
 * @param {Record<string, { frames: number, fps: number }>} takes
 * @returns {{ id: string, start: number, length: number }[]}
 */
export function timeline(sheet, takes) {
  let start = 0;
  return sheet.map(({ id }) => {
    const take = takes[id];
    if (!take) throw new Error(`the run sheet has a segment "${id}" with no take`);
    const length = take.frames / take.fps;
    const out = { id, start, length };
    start += length;
    return out;
  });
}

/**
 * The sounding spans between and around the silences.
 * @param {{ start: number, end: number }[]} silences ordered, within [0, length]
 * @param {number} length
 * @returns {{ start: number, end: number }[]}
 */
export function duckSpans(silences, length) {
  /** @type {{ start: number, end: number }[]} */
  const spans = [];
  let at = 0;
  for (const s of silences) {
    if (s.start > at) spans.push({ start: at, end: s.start });
    at = Math.max(at, s.end);
  }
  if (length > at) spans.push({ start: at, end: length });
  return spans;
}

/** `m:ss.ff`, hundredths rounded. @param {number} seconds */
export function formatLength(seconds) {
  const hundredths = Math.round(seconds * 100);
  const m = Math.floor(hundredths / 6000), s = Math.floor((hundredths % 6000) / 100), f = hundredths % 100;
  return `${m}:${String(s).padStart(2, '0')}.${String(f).padStart(2, '0')}`;
}

/** Null when the track covers the deck, else how short it is. @param {number} music @param {number} deck @returns {string | null} */
export function shortfall(music, deck) {
  if (music >= deck) return null;
  return `the track is ${formatLength(music)} and the deck is ${formatLength(deck)}: ${(deck - music).toFixed(2)} s short`;
}

/**
 * The silences in `silencedetect`'s log. A start with no end after it (the sound ended in silence) runs to `length`.
 * @param {string} log ffmpeg's stderr
 * @param {number} length
 * @returns {{ start: number, end: number }[]}
 */
export function parseSilences(log, length) {
  /** @type {{ start: number, end: number }[]} */
  const out = [];
  /** @type {number | null} */
  let open = null;
  for (const m of log.matchAll(/silence_(start|end): (-?[\d.]+(?:e-?\d+)?)/gu)) {
    const t = Number(m[2]);
    if (m[1] === 'start') open = Math.max(0, t);
    else if (open !== null) { out.push({ start: open, end: Math.min(length, t) }); open = null; }
  }
  if (open !== null) out.push({ start: open, end: length });
  return out;
}

/**
 * The measurements `loudnorm` prints (print_format=json) at the end of the first pass.
 * @param {string} log ffmpeg's stderr
 * @returns {Record<string, string>}
 */
export function parseLoudnorm(log) {
  const m = /\{[^{}]*"input_i"[^{}]*\}/u.exec(log);
  if (!m) throw new Error('ffmpeg\'s loudnorm printed no measurements');
  /** @type {Record<string, string>} */
  const measured = JSON.parse(m[0]);
  if (!Number.isFinite(Number(measured.input_i))) throw new Error(`the mix is silent: loudnorm measured it at ${measured.input_i} LUFS`);
  return measured;
}

/**
 * The `loudnorm` filter: with no measurements the first pass (it prints them), with them the second pass.
 * @param {Record<string, string>} [measured]
 */
export function loudnormFilter(measured) {
  const base = `loudnorm=I=${TARGET.i}:TP=${TARGET.tp}:LRA=${TARGET.lra}`;
  if (!measured) return `${base}:print_format=json`;
  return `${base}:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true`;
}
