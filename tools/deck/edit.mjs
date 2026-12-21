/**
 * The effects deck's edit (docs/plans/2026-12-21-effects-deck-plan.md, Task 16): the takes joined in the run sheet's order with hard
 * cuts, picture and sound, and, when a track is given, the track laid under them.
 *
 *   node tools/deck/edit.mjs [--length] [--music <file>] [--out <file>]
 *       [--sheet <run-sheet.json>] [--takes <dir>]      (the last two are for testing the edit on small takes)
 *
 * TAKES are `.runs/deck/<id>.mp4` (no audio, 60 frames a second), `<id>.wav` (the rendered score) and `<id>.json` (`{ frames, length }`),
 * as `shoot.mjs` writes them; every entry of the sheet, the pile-up and `end` included, has one. `--length` prints the deck's length
 * and stops. MUSIC starts at 0, fades in over 0.5 s and out over the end card, and dips 8 dB wherever the game's sound is above
 * -50 dBFS (`silencedetect`, inverted by `duckSpans`); a track shorter than the deck is refused with `shortfall`'s message. The mix is
 * leveled by two-pass `loudnorm` to -14 LUFS integrated and -1 dBTP. The film is 1920 x 1080, 60 fps, H.264 and AAC at 48 kHz.
 * Pure arithmetic is in `edit-plan.mjs`; nothing runs ffmpeg unless this file is the command.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { duckExpression } from '../hype/edit-commentary.mjs';
import { duration, expr, flag, run } from '../hype/cutting.mjs';
import { duckSpans, formatLength, loudnormFilter, parseLoudnorm, parseSilences, shortfall, timeline } from './edit-plan.mjs';

export const FPS = 60, RATE = 48000, FADE_IN = 0.5, SILENT_DB = -50, DUCK = { db: -8, attack: 0.15, release: 0.4 };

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
  const MUSIC = flag('music', ''), OUT = flag('out', path.join('.runs', 'deck', 'effects-deck.mp4'));
  const sheet = JSON.parse(readFileSync(SHEET, 'utf8'));
  const lengthOnly = process.argv.includes('--length');
  const tl = timeline(sheet, readTakes(DIR, sheet, !lengthOnly));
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
  try { cut(tl, last, length, DIR, MUSIC, OUT, work); } finally { rmSync(work, { recursive: true, force: true }); }
  console.log(`${OUT}: ${formatLength(length)}`);
}

/**
 * The picture, the sound, the mix and the leveling, in the scratch folder `work`.
 * @param {{ id: string, start: number, length: number }[]} tl @param {{ start: number, length: number }} last @param {number} length
 * @param {string} DIR @param {string} MUSIC @param {string} OUT @param {string} work
 */
function cut(tl, last, length, DIR, MUSIC, OUT, work) {
  const n = tl.length;

  // The picture: every take scaled to the frame, at 60 fps, cut hard, encoded once.
  const picture = path.join(work, 'picture.mp4');
  const vIn = tl.flatMap((t) => ['-i', path.join(DIR, `${t.id}.mp4`)]);
  const vChain = tl.map((_, i) => `[${i}:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${FPS},format=yuv420p[v${i}]`);
  run([...vIn, '-filter_complex', `${vChain.join(';')};${tl.map((_, i) => `[v${i}]`).join('')}concat=n=${n}:v=1:a=0[v]`, '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-r', String(FPS), picture], 'join the pictures');

  // The game's sound: each take's score held or trimmed to its picture, so the sound stays under its own picture.
  const game = path.join(work, 'game.wav');
  const aIn = tl.flatMap((t) => ['-i', path.join(DIR, `${t.id}.wav`)]);
  const aChain = tl.map((t, i) => `[${i}:a]aresample=${RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${t.length.toFixed(6)},atrim=0:${t.length.toFixed(6)},asetpts=N/SR/TB[a${i}]`);
  run([...aIn, '-filter_complex', `${aChain.join(';')};${tl.map((_, i) => `[a${i}]`).join('')}concat=n=${n}:v=0:a=1[a]`, '-map', '[a]', '-ar', String(RATE), game], 'join the sound');

  // The mix: the game's sound alone, or with the track under it.
  let mix = game;
  if (MUSIC) {
    const silences = parseSilences(listen(['-i', game, '-af', `silencedetect=noise=${SILENT_DB}dB:d=0.25`, '-f', 'null', '-'], 'find the silences'), length);
    const spans = duckSpans(silences, length).map((s) => ({ start: s.start, length: s.end - s.start }));
    const duck = duckExpression(spans, DUCK, length + 10, 0);
    mix = path.join(work, 'mix.wav');
    const fadeOut = `afade=t=out:st=${last.start.toFixed(6)}:d=${last.length.toFixed(6)}`;
    const music = `[1:a]aresample=${RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${length.toFixed(6)},asetpts=N/SR/TB,afade=t=in:st=0:d=${FADE_IN},${fadeOut},volume='${expr(duck)}':eval=frame[m]`;
    run(['-i', game, '-i', MUSIC, '-filter_complex', `${music};[0:a][m]amix=inputs=2:normalize=0:duration=first[a]`, '-map', '[a]', '-ar', String(RATE), mix], 'mix the track under the sound');
  }

  // Two-pass loudnorm: measure, then level with the measurements.
  const measured = parseLoudnorm(listen(['-i', mix, '-af', loudnormFilter(), '-f', 'null', '-'], 'measure the loudness'));
  run(['-i', picture, '-i', mix, '-filter_complex', `[1:a]${loudnormFilter(measured)},aresample=${RATE}[a]`, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', String(RATE), '-t', length.toFixed(6), '-movflags', '+faststart', OUT], 'write the deck');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }
}
