/**
 * The effects deck's edit (docs/plans/2026-12-21-effects-deck-plan.md, Task 16): the takes joined in the run sheet's order with hard
 * cuts, picture and sound, and, when a track is given, the track laid under them.
 *
 *   node tools/deck/edit.mjs [--length] [--cuts <cuts.json>] [--music <file>] [--out <file>]
 *       [--sheet <run-sheet.json>] [--takes <dir>]      (the last two are for testing the edit on small takes)
 *
 * TAKES are `.runs/deck/<id>.mp4` (no audio, 60 frames a second), `<id>.wav` (the rendered score) and `<id>.json` (`{ frames, length }`),
 * as `shoot.mjs` writes them; every entry of the sheet, the pile-up and `end` included, has one. `--length` prints the deck's length
 * and stops. MUSIC starts at 0 and runs to the last frame with no fade at either end, and dips 8 dB wherever the game's sound is above
 * -50 dBFS (`silencedetect`, inverted by `duckSpans`); a track shorter than the deck is refused with `shortfall`'s message. The mix is
 * leveled by two-pass `loudnorm` to -14 LUFS integrated and, by a limiter, no more than -1 dBTP, measured on the finished film. The film is 1920 x 1080, 60 fps, H.264 and AAC at 48 kHz.
 * CUTS leave scenes and stretches out of the film, and the takes and the sheet stay as they are. `{ "<segment id>": { "drop": "<why>" } }` leaves out the whole scene, whose
 * take need not be there; removing its line puts it back. For stretches inside a take: `{ "<segment id>": [{ "from", "to", "why" }] }`, in the take's own frames, `from` the first one left out and `to` the
 * first one shown again (`instances/divided-world/ui/deck/cuts-*.json`). `{ "<segment id>": { "hold", "why" } }` keeps a
 * whole scene's last frame up for `hold` frames more, with the track playing on. At a cut the picture jumps, and the sound crosses over in 16 ms (`JOIN`) so that it does not
 * click. Every length above is the length after the cuts. With no `--cuts` every scene is shown and every take is whole.
 * Pure arithmetic is in `edit-plan.mjs`; nothing runs ffmpeg unless this file is the command.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { duckExpression } from '../hype/edit-commentary.mjs';
import { duration, expr, flag, run } from '../hype/cutting.mjs';
import { CEILING, JOIN, TARGET, duckSpans, formatLength, held, kept, limiterFilter, loudnormFilter, lower, parseLoudnorm, parsePeak, parseSilences, shortfall, shown, soundPieces, stretches, timeline } from './edit-plan.mjs';

export const FPS = 60, RATE = 48000, SILENT_DB = -50, DUCK = { db: -8, attack: 0.15, release: 0.4 };

/** Run ffmpeg and hand back what it said on stderr, for the two filters that report there. @param {string[]} args @param {string} label */
function listen(args, label) {
  const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`ffmpeg could not ${label}:\n${(r.stderr ?? '').trim().split('\n').slice(-5).join('\n')}`);
  return r.stderr;
}

/**
 * Each take's note, and with `whole` its picture and sound too: `--length` needs only the notes.
 * @param {string} dir @param {{ id: string }[]} sheet @param {boolean} whole
 */
function readTakes(dir, sheet, whole) {
  /** @type {Record<string, { frames: number, fps: number }>} */
  const takes = {};
  for (const { id } of sheet) {
    for (const ext of whole ? ['json', 'mp4', 'wav'] : ['json']) if (!existsSync(path.join(dir, `${id}.${ext}`))) throw new Error(`no take for "${id}": ${path.join(dir, `${id}.${ext}`)} is missing (node tools/deck/shoot.mjs)`);
    const note = JSON.parse(readFileSync(path.join(dir, `${id}.json`), 'utf8'));
    takes[id] = { frames: note.frames, fps: note.fps ?? FPS };
  }
  return takes;
}

function main() {
  const SHEET = flag('sheet', 'instances/divided-world/ui/deck/run-sheet.json'), DIR = flag('takes', '.runs/deck');
  if (process.argv.includes('--music') && !flag('music', '')) throw new Error('--music needs a file');
  if (process.argv.includes('--cuts') && !flag('cuts', '')) throw new Error('--cuts needs a file');
  const CUTS = flag('cuts', '');
  if (CUTS && !existsSync(CUTS)) throw new Error(`no cut list at ${CUTS}`);
  const cuts = CUTS ? JSON.parse(readFileSync(CUTS, 'utf8')) : {};
  const MUSIC = flag('music', ''), OUT = flag('out', path.join('.runs', 'deck', 'effects-deck.mp4'));
  const sheet = JSON.parse(readFileSync(SHEET, 'utf8'));
  const lengthOnly = process.argv.includes('--length');
  const takes = readTakes(DIR, shown(sheet, cuts), !lengthOnly);
  const tl = timeline(sheet, takes, cuts);
  const last = tl[tl.length - 1];
  if (!last) throw new Error('the run sheet is empty');
  const length = last.start + last.length;
  if (lengthOnly) { console.log(formatLength(length)); return; }

  if (MUSIC) {
    if (!existsSync(MUSIC)) throw new Error(`no track at ${MUSIC}`);
    const short = shortfall(duration(MUSIC), length);
    if (short) throw new Error(short);
  }

  mkdirSync(path.dirname(OUT), { recursive: true });
  const work = mkdtempSync(path.join(path.dirname(OUT), '.edit-work-'));
  const cutting = tl.map((t) => {
    const out = stretches(t.id, cuts);
    return { ...t, ...takes[t.id], whole: out.length === 0, hold: held(t.id, cuts), pieces: kept(t.id, takes[t.id].frames, out) };
  });
  try { film(cutting, length, DIR, MUSIC, OUT, work); } finally { rmSync(work, { recursive: true, force: true }); }
  console.log(`${OUT}: ${formatLength(length)}`);
}

/**
 * The picture, the sound, the mix and the leveling, in the scratch folder `work`.
 * @param {{ id: string, start: number, length: number, frames: number, fps: number, whole: boolean, hold: number, pieces: { from: number, to: number }[] }[]} tl each take, and the pieces kept of it
 * @param {number} length
 * @param {string} DIR @param {string} MUSIC @param {string} OUT @param {string} work
 */
function film(tl, length, DIR, MUSIC, OUT, work) {
  const n = tl.length;

  // The picture: every take, less what its cuts leave out, scaled to the frame, at 60 fps, cut hard, encoded once.
  const picture = path.join(work, 'picture.mp4');
  const vIn = tl.flatMap((t) => ['-i', path.join(DIR, `${t.id}.mp4`)]);
  /** The kept frames closed up, their count the clock; nothing for a whole take. @param {typeof tl[number]} t */
  const closed = ({ whole, pieces, fps }) => (whole ? '' : `select='${expr(pieces.map((p) => `between(n,${p.from},${p.to - 1})`).join('+'))}',setpts=N/${fps}/TB,`);
  const vChain = tl.map((t, i) => `[${i}:v]${closed(t)}scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${FPS},${t.hold ? `tpad=stop_mode=clone:stop=${t.hold},` : ''}format=yuv420p[v${i}]`);
  run([...vIn, '-filter_complex', `${vChain.join(';')};${tl.map((_, i) => `[v${i}]`).join('')}concat=n=${n}:v=1:a=0[v]`, '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-r', String(FPS), picture], 'join the pictures');

  // The game's sound: each take's score, cut where its picture is and held or trimmed to its length, so the sound stays under its own picture.
  const game = path.join(work, 'game.wav');
  const aIn = tl.flatMap((t) => ['-i', path.join(DIR, `${t.id}.wav`)]);
  /**
   * The sound of the kept pieces, each crossed over into the next, as filters to stand between the take's and the hold after them; nothing for a whole take.
   * @param {typeof tl[number]} t @param {number} i
   */
  const joined = ({ whole, pieces, frames, fps, length }, i) => {
    if (whole) return '';
    const parts = soundPieces(pieces, fps, RATE), last = parts[parts.length - 1].to, half = JOIN * RATE / 2;
    // A take cut at its very start or end has no sound of its own to cross into there, so it opens or closes with a fade.
    const opens = parts[0].from > 0 ? `afade=t=in:ns=${half},` : '', closes = pieces[pieces.length - 1].to < frames ? `afade=t=out:ss=${Math.round(length * RATE) - half}:ns=${half},` : '';
    const cutOut = parts.map((p, k) => `[s${i}_${k}]atrim=start_sample=${p.from}:end_sample=${p.to},asetpts=N/SR/TB[p${i}_${k}]`);
    const cross = parts.slice(1).map((_, k) => `[${k === 0 ? `p${i}_0` : `x${i}_${k}`}][p${i}_${k + 1}]acrossfade=ns=${Math.round(JOIN * RATE)}:c1=qsin:c2=qsin[x${i}_${k + 1}]`);
    return `apad=whole_len=${last},asplit=${parts.length}${parts.map((_, k) => `[s${i}_${k}]`).join('')};${[...cutOut, ...cross].join(';')};[${parts.length === 1 ? `p${i}_0` : `x${i}_${parts.length - 1}`}]${opens}${closes}`;
  };
  const aChain = tl.map((t, i) => `[${i}:a]aresample=${RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,${joined(t, i)}apad=whole_dur=${t.length.toFixed(6)},atrim=0:${t.length.toFixed(6)},asetpts=N/SR/TB[a${i}]`);
  run([...aIn, '-filter_complex', `${aChain.join(';')};${tl.map((_, i) => `[a${i}]`).join('')}concat=n=${n}:v=0:a=1[a]`, '-map', '[a]', '-ar', String(RATE), game], 'join the sound');

  // The mix: the game's sound alone, or with the track under it.
  let mix = game;
  if (MUSIC) {
    const silences = parseSilences(listen(['-i', game, '-af', `silencedetect=noise=${SILENT_DB}dB:d=0.25`, '-f', 'null', '-'], 'find the silences'), length);
    const spans = duckSpans(silences, length).map((s) => ({ start: s.start, length: s.end - s.start }));
    const duck = duckExpression(spans, DUCK, length + 10, 0);
    mix = path.join(work, 'mix.wav');
    const music = `[1:a]aresample=${RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${length.toFixed(6)},asetpts=N/SR/TB,volume='${expr(duck)}':eval=frame[m]`;
    run(['-i', game, '-i', MUSIC, '-filter_complex', `${music};[0:a][m]amix=inputs=2:normalize=0:duration=first[a]`, '-map', '[a]', '-ar', String(RATE), mix], 'mix the track under the sound');
  }

  // Two-pass loudnorm: measure, then level with the measurements.
  const measured = parseLoudnorm(listen(['-i', mix, '-af', loudnormFilter(), '-f', 'null', '-'], 'measure the loudness'));
  // The encoder can put a peak back over the target, so the finished film is measured, and its sound encoded again under a lower ceiling while it is over.
  /** @type {number | null} */
  let next = CEILING;
  for (let tries = 0; next !== null; tries++) {
    if (tries === 4) throw new Error(`the finished film's true peak is still over ${TARGET.tp} dBTP after ${tries} tries`);
    const ceiling = next;
    run(['-i', picture, '-i', mix, '-filter_complex', `[1:a]${loudnormFilter(measured)},${limiterFilter(RATE, ceiling)}[a]`, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', String(RATE), '-t', length.toFixed(6), '-movflags', '+faststart', OUT], 'write the deck');
    next = lower(ceiling, parsePeak(listen(['-i', OUT, '-vn', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], 'measure the finished peak')));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }
}
