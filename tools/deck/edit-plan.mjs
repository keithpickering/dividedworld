/**
 * The edit's arithmetic (docs/plans/2026-12-21-effects-deck-plan.md, Task 16; the cuts, #2545): what is kept of a take with
 * stretches left out, where each take sits when they are laid end to end, which spans of the game's sound the music ducks under, how a length is said, how short a track is, and what ffmpeg's two logs
 * (`silencedetect` and `loudnorm`) mean. Pure: no files, no ffmpeg; `edit.mjs` runs the commands and uses these.
 */

/** The mix's loudness target: integrated LUFS and true peak in dBTP. */
export const TARGET = Object.freeze({ i: -14, tp: -1, lra: 11 });

/** Where the limiter first stops a peak, dBTP. The AAC encoder overshoots what it is given, most often by a decibel or so; `lower` brings this down where it overshoots by more. */
export const CEILING = -2.5;

/** How long the sound crosses over at a join inside a take, seconds: long enough to hide the join, and under a frame, so one kept frame still holds it whole. */
export const JOIN = 0.016;

/**
 * A stretch left out of a take, in the take's own frames: `from` is the first frame left out and `to` the first one shown again.
 * @typedef {{ from: number, to: number }} Cut
 */

/**
 * A cut list, by segment id: the stretches left out of a scene, `{ drop }`, the whole scene left out and why, or `{ hold, why }`, a whole scene whose last frame stays for
 * `hold` more frames.
 * @typedef {Record<string, Cut[] | { drop: string } | { hold: number, why: string }>} Cuts
 */

/**
 * The pieces of a take its cuts leave, in frames (`to` is the first frame not kept). A take with no cuts is one piece. Throws, naming the take and the stretch, on one
 * that is not in whole frames, leaves out nothing, is outside the take, is out of order or overlaps the one before it.
 * @param {string} id @param {number} frames @param {Cut[]} [cuts]
 * @returns {{ from: number, to: number }[]}
 */
export function kept(id, frames, cuts = []) {
  if (!Array.isArray(cuts)) throw new Error(`"${id}": its cuts are not a list of stretches`);
  /** @type {{ from: number, to: number }[]} */
  const pieces = [];
  let at = 0;
  /** @type {Cut | null} */
  let before = null;
  for (const c of cuts) {
    /** @param {string} why */
    const refuse = (why) => new Error(`"${id}": the cut ${c?.from} to ${c?.to} ${why}`);
    if (!Number.isInteger(c?.from) || !Number.isInteger(c.to)) throw refuse('is not in whole frames');
    if (c.to <= c.from) throw refuse('leaves out nothing: its end is not after its start');
    if (c.from < 0 || c.to > frames) throw refuse(`is outside its take, which has ${frames} frames`);
    if (before && c.from < before.from) throw refuse(`is out of order: it comes after ${before.from} to ${before.to}`);
    if (before && c.from < before.to) throw refuse(`overlaps ${before.from} to ${before.to}`);
    if (c.from > at) pieces.push({ from: at, to: c.from });
    at = c.to;
    before = c;
  }
  if (frames > at) pieces.push({ from: at, to: frames });
  if (pieces.length === 0) throw new Error(`"${id}": its cuts leave nothing of it`);
  return pieces;
}

/**
 * The stretches of a take's sound to crossfade into the sound of its kept pieces, in samples. At each join both sides reach half of `JOIN` into what was left out,
 * so the crossfade takes back exactly what they added, and the sound stays under its picture.
 * @param {{ from: number, to: number }[]} pieces `kept`'s @param {number} fps @param {number} rate
 * @returns {{ from: number, to: number }[]}
 */
export function soundPieces(pieces, fps, rate) {
  const half = Math.round(JOIN * rate / 2);
  /** @param {number} frame */
  const at = (frame) => Math.round(frame * rate / fps);
  return pieces.map((p, i) => ({ from: at(p.from) - (i > 0 ? half : 0), to: at(p.to) + (i < pieces.length - 1 ? half : 0) }));
}

/**
 * The scenes the film shows: the sheet's, in its order, less the ones the cut list drops. A scene with a stretch left out is still shown. Throws on a list that is not
 * an object, on a segment the sheet does not hold, on a drop or a hold that does not say why, on a hold that is not a whole number of frames, and on a list that drops every scene.
 * @template {{ id: string }} E
 * @param {E[]} sheet @param {Cuts} [cuts]
 * @returns {E[]}
 */
export function shown(sheet, cuts = {}) {
  if (cuts === null || typeof cuts !== 'object' || Array.isArray(cuts)) throw new Error('the cut list is not an object with a segment id for each key');
  const dropped = new Set();
  for (const [id, of] of Object.entries(cuts)) {
    if (!sheet.some((e) => e.id === id)) throw new Error(`the cut list has cuts for "${id}", which the run sheet does not hold`);
    if (Array.isArray(of)) continue;
    if (typeof of === 'object' && of !== null && 'hold' in of) {
      if (!Number.isInteger(of.hold) || of.hold < 1 || typeof of.why !== 'string' || of.why.trim() === '') throw new Error(`"${id}": its hold is not { "hold": <whole frames>, "why": "<why>" }`);
      continue;
    }
    if (typeof of !== 'object' || of === null || !('drop' in of) || typeof of.drop !== 'string' || of.drop.trim() === '') throw new Error(`"${id}": its cuts are not a list of stretches, and not { "drop": "<why>" } that says why`);
    dropped.add(id);
  }
  const left = sheet.filter((e) => !dropped.has(e.id));
  if (dropped.size > 0 && left.length === 0) throw new Error('the cut list drops every scene');
  return left;
}

/** The stretches the list leaves out of a scene that is shown. @param {string} id @param {Cuts} cuts @returns {Cut[]} */
export const stretches = (id, cuts) => { const of = cuts[id]; return Array.isArray(of) ? of : []; };

/** How many frames the list holds a scene's last frame for, after its take ends. @param {string} id @param {Cuts} cuts */
export const held = (id, cuts) => { const of = cuts[id]; return of && 'hold' in of ? of.hold : 0; };

/**
 * The takes of the scenes shown, laid end to end in the sheet's order, hard cuts, each as long as its cuts and its hold leave it.
 * @param {{ id: string }[]} sheet the run sheet's entries
 * @param {Record<string, { frames: number, fps: number }>} takes
 * @param {Cuts} [cuts] the scenes and stretches left out, by segment id
 * @returns {{ id: string, start: number, length: number }[]}
 */
export function timeline(sheet, takes, cuts = {}) {
  let start = 0;
  return shown(sheet, cuts).map(({ id }) => {
    const take = takes[id];
    if (!take) throw new Error(`the run sheet has a segment "${id}" with no take`);
    const length = kept(id, take.frames, stretches(id, cuts)).reduce((n, p) => n + p.to - p.from, held(id, cuts)) / take.fps;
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

/**
 * The limiter after the leveling: it turns down only the moments over `ceiling`, and leaves the rest as loud as it was. It works at four times the film's rate, where a
 * peak between two samples is seen, and gives back its own delay, so the sound stays under its picture.
 * @param {number} rate the film's @param {number} [ceiling] dBTP
 */
export const limiterFilter = (rate, ceiling = CEILING) => `aresample=${rate * 4},alimiter=level=false:limit=${(10 ** (ceiling / 20)).toFixed(4)}:attack=2:release=60:latency=true,aresample=${rate}`;

/** The true peak ffmpeg's `ebur128=peak=true` printed, dBTP. @param {string} log */
export function parsePeak(log) {
  const m = /True peak:\s+Peak:\s+(-?[\d.]+|-inf) dBFS/u.exec(log);
  if (!m) throw new Error('ffmpeg\'s ebur128 printed no true peak');
  return m[1] === '-inf' ? -Infinity : Number(m[1]);
}

/**
 * The ceiling to try next for a film whose finished sound peaked at `peak`: lower by what it is over the target and a little more, or null where it meets the target.
 * @param {number} ceiling @param {number} peak
 */
export const lower = (ceiling, peak) => (peak <= TARGET.tp ? null : ceiling - (peak - TARGET.tp) - 0.3);
