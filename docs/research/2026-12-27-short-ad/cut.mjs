/**
 * Cuts the short ad together (docs/plans/2026-12-26-short-ad-script.md): the opening, then the cards and the close-ups on the song's own bars, then the
 * name while the song comes round again and fades.
 *
 *   node docs/research/2026-12-27-short-ad/cut.mjs --opening <mp4> --opening-sound <wav> --takes <folder> --song <wav> --work <folder> --out <mp4> [--short] [--tall]
 *
 * The long cut, or with `--short` the 40-second one: both are lists in `cuts.mjs`. `--tall` cuts the portrait film, from an opening and takes filmed with
 * `--tall`.
 *
 * `--takes` is what `close.mjs` wrote. The song is the owner's and is not licensed for this repository: it is read from outside it, and neither it nor any
 * film is ever committed. Refuses where the cards and shots leave a hole or sit on each other, since a hole is a black flash on a beat.
 *
 * A card's glass crosses the picture as one glass screen crosses another (engine/ui/glass/motion.ts, `wipe`): an edge at the glass's lean, with the light on
 * it, over the last frame of the footage it covers; and it crosses off over the first frame of what comes next, so nothing of a shot plays under the glass.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { openFilm } from '../../../tools/hype/camera.mjs';
import { SHOTS } from './shots.mjs';
import { CUTS } from './cuts.mjs';

const flag = (name) => { const i = process.argv.indexOf(`--${name}`); if (i < 0) throw new Error(`say --${name}`); return process.argv[i + 1]; };
const CUT = CUTS[process.argv.includes('--short') ? 'short' : process.argv.includes('--tall') ? 'tall' : 'whole'];
const [W, H] = process.argv.includes('--tall') ? [1080, 1920] : [1920, 1080];
const FPS = 60, OPEN = 12 - CUT.opening, FADE = CUT.fade;
/** Whether the song's stretch `i` ends anywhere but where the next begins (its own end runs on into its beginning): there its last 4 ms are let down, so the jump cannot click. */
const LOOP = 84, jumps = (i) => i + 1 < CUT.song.length && CUT.song[i][1] % LOOP !== CUT.song[i + 1][0];
/** How loud the opening, the song and the game's own sounds are laid in: the song is lifted 2.5 dB and the opening let down 1, so that the two stand level. */
const OPENING = 0.89, SONG = 1.33, GAME = 0.55;
/** Frames a glass edge takes to cross. */
const CROSS = 13;
const WORK = flag('work'), TAKES = flag('takes');

const pieces = CUT.pieces.map(({ id, at, from, length }) => ({ id, at, to: at + length, from, first: Math.round(from * FPS), file: `${TAKES}/${id}.mp4`, sound: `${TAKES}/${id}.wav`, glass: Boolean(SHOTS[id].card), name: id === 'end' }));
pieces.reduce((t, p) => { if (Math.abs(p.at - t) > 1e-6) throw new Error(`the cut has ${p.at > t ? 'a hole' : 'two pictures'} at ${t} s, before ${p.id}`); return p.to; }, 0);
for (const p of pieces) if (!existsSync(p.file)) throw new Error(`the shot "${p.id}" has not been filmed: ${p.file} is not there`);
const END = pieces.at(-1).to;
if (Math.abs(CUT.song.reduce((t, [a, b]) => t + b - a, 0) - END) > 1e-6) throw new Error(`the song's stretches do not add up to the cut's ${END} s`);
/** A beat is 22.5 frames, so a shot is filmed up to a frame long: each is trimmed to the frame the next begins on, or the picture slides off the song. */
for (const p of pieces) p.frames = Math.round(p.to * FPS) - Math.round(p.at * FPS);
const ff = (args) => { const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' }); if (r.status !== 0) throw new Error('ffmpeg would not make the cut'); };

/** Drawn in the page: `over` across `under` at `u`, on (`in`) or off, its edge leaning as the glass does and lit. */
const PAGE = `
const x = c.getContext('2d'), LEAN = Math.tan(10 * Math.PI / 180) * ${H};
const load = async (s) => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + s; await i.decode(); return i; };
window.cross = async (under, over, u, on, dark) => {
  const [a, b] = [under && await load(under), await load(over)];
  const e = on ? 1 - (1 - u) ** 3 : u * u * (3 - 2 * u), at = -60 + (${W} + LEAN + 120) * e;
  const side = (from, to) => { x.beginPath(); x.moveTo(from, 0); x.lineTo(to, 0); x.lineTo(to - LEAN, ${H}); x.lineTo(from - LEAN, ${H}); x.closePath(); };
  x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, ${W}, ${H});
  if (a) x.drawImage(a, 0, 0, ${W}, ${H});
  x.save(); if (on) side(-9000, at); else side(at, 9000); x.clip(); x.drawImage(b, 0, 0, ${W}, ${H}); x.restore();
  /* The edge's light: a wide bloom each side of it and a hard bright line. */
  x.save(); x.globalCompositeOperation = 'lighter';
  for (const [w, color] of [[190, 'rgba(106,60,255,.16)'], [90, 'rgba(25,227,255,.22)'], [26, 'rgba(25,227,255,.5)'], [7, 'rgba(225,250,255,1)']]) { x.fillStyle = color; side(at - w / 2, at + w / 2); x.fill(); }
  x.restore();
  return c.toDataURL('image/jpeg', 0.97).slice(23);
};`;

/** The frames of a film from `from` on, `n` of them, as base64 JPEGs. */
function frames(file, from, n) {
  const folder = mkdtempSync(`${WORK}/frames-`);
  try {
    ff(['-i', file, '-vf', `trim=start_frame=${from}:end_frame=${from + n},setpts=PTS-STARTPTS`, '-fps_mode', 'passthrough', '-q:v', '1', '-pix_fmt', 'yuvj444p', `${folder}/%04d.jpg`]);
    const files = readdirSync(folder).sort().map((f) => readFileSync(`${folder}/${f}`).toString('base64'));
    if (files.length !== n) throw new Error(`${file} gave ${files.length} frames of ${n} from ${from}`);
    return files;
  } finally { rmSync(folder, { recursive: true, force: true }); }
}

/** Each card with its glass crossing on and off, and the name's crossing on, as films of their own beside the takes. */
async function crossings() {
  const { chromium } = createRequire('/opt/')('playwright');
  const browser = await chromium.launch();
  try {
    await Promise.all(pieces.map(async (p, n) => {
      if (!p.glass && !p.name) return;
      const page = await browser.newPage();
      await page.setContent(`<canvas id="c" width="${W}" height="${H}"></canvas><script>${PAGE}</script>`);
      const before = n === 0 ? null : frames(pieces[n - 1].file, pieces[n - 1].first + pieces[n - 1].frames - 1, 1)[0], after = p.name ? null : frames(pieces[n + 1].file, pieces[n + 1].first, 1)[0];
      const all = frames(p.file, p.first, p.frames);
      const film = openFilm({ path: `${WORK}/${p.id}.mp4`, fps: FPS, out: { width: W, height: H }, preset: 'veryfast' });
      for (const [i, jpeg] of all.entries()) {
        const left = p.frames - i;
        const made = i < CROSS ? await page.evaluate((a) => window.cross(...a), [before, jpeg, (i + 1) / CROSS, true]) : !p.name && left <= CROSS ? await page.evaluate((a) => window.cross(...a), [after, jpeg, 1 - (left - 1) / CROSS, false]) : jpeg;
        await film.write(Buffer.from(made, 'base64'));
      }
      await film.end();
      p.film = `${WORK}/${p.id}.mp4`;
    }));
  } finally { await browser.close(); }
}

function join() {
  const heard = pieces.filter((p) => existsSync(p.sound));
  const inputs = [flag('opening-sound'), ...CUT.song.map(() => flag('song')), ...heard.map((p) => p.sound)].flatMap((f) => ['-i', f]);
  const ms = (t) => Math.round(t * 1000);
  const chains = [
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,atrim=${CUT.opening},asetpts=PTS-STARTPTS,${CUT.opening ? 'afade=t=in:d=0.12,' : ''}volume=${OPENING}[open]`,
    ...CUT.song.map(([a, b], i) => `[${i + 1}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=start_sample=${a * 48000}:end_sample=${b * 48000},asetpts=PTS-STARTPTS${jumps(i) ? `,afade=t=out:st=${b - a - 0.004}:d=0.004` : ''}[s${i}]`),
    `${CUT.song.map((_, i) => `[s${i}]`).join('')}concat=n=${CUT.song.length}:v=0:a=1,volume=${SONG},afade=t=out:st=${FADE[0]}:d=${FADE[1] - FADE[0]}:curve=qsin,adelay=${ms(OPEN)}:all=1[song]`,
    ...heard.map((p, i) => `[${i + 1 + CUT.song.length}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=${p.from}:${p.from + p.to - p.at},asetpts=PTS-STARTPTS,afade=t=out:st=${p.to - p.at - 0.03}:d=0.03,volume=${GAME},adelay=${ms(OPEN + p.at)}:all=1[g${i}]`),
    `[open][song]${heard.map((_, i) => `[g${i}]`).join('')}amix=inputs=${heard.length + 2}:normalize=0:duration=longest,aresample=192000,alimiter=limit=0.84:level=0:attack=4:release=60,aresample=48000,atrim=0:${OPEN + END}[mix]`,
  ];
  ff([...inputs, '-filter_complex', chains.join(';'), '-map', '[mix]', '-ar', '48000', `${WORK}/mix.wav`]);
  if (process.argv.includes('--sound-only')) return;
  const films = [{ file: flag('opening'), first: CUT.opening * FPS, frames: OPEN * FPS }, ...pieces.map((p) => ({ file: p.film ?? p.file, first: p.film ? 0 : p.first, frames: p.frames }))];
  const out = (END - 0.7) + OPEN;
  const picture = [...films.map((f, i) => `[${i}:v]trim=start_frame=${f.first}:end_frame=${f.first + f.frames},setpts=PTS-STARTPTS[v${i}]`), `${films.map((_, i) => `[v${i}]`).join('')}concat=n=${films.length}:v=1:a=0,fade=t=out:st=${out}:d=0.7[v]`].join(';');
  ff([...films.flatMap((f) => ['-i', f.file]), '-i', `${WORK}/mix.wav`, '-filter_complex', picture, '-map', '[v]', '-map', `${films.length}:a`, '-r', String(FPS), '-c:v', 'libx264', '-preset', 'fast', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', flag('out')]);
}

mkdirSync(WORK, { recursive: true });
if (!process.argv.includes('--sound-only')) await crossings();
join();
