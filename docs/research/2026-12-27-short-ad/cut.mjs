/**
 * Cuts the short ad together (docs/plans/2026-12-26-short-ad-script.md): the opening, then the cards and the close-ups on the song's own bars, then the
 * name while the song fades.
 *
 *   node docs/research/2026-12-27-short-ad/cut.mjs --opening <mp4> --opening-sound <wav> --takes <folder> --song <wav> --work <folder> --out <mp4>
 *
 * `--takes` is what `close.mjs` wrote. The song is the owner's and is not licensed for this repository: it is read from outside it, and neither it nor any
 * film is ever committed. Refuses where the cards and shots leave a hole or sit on each other, since a hole is a black flash on a beat.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { openFilm } from '../../../tools/hype/camera.mjs';
import { SHOTS } from './shots.mjs';

const flag = (name) => { const i = process.argv.indexOf(`--${name}`); if (i < 0) throw new Error(`say --${name}`); return process.argv[i + 1]; };
const FPS = 60, OPEN = 12, NAME = 66, END = 74, FADE = [67.5, 73.6];
const WORK = flag('work'), TAKES = flag('takes');

/** The cards: when each line comes, in the song's seconds. A second line pops in under the first. */
export const CARDS = [
  { at: 0, to: 1.5, lines: [[0, 'Remember forums?']] },
  { at: 6, to: 9, lines: [[6, 'Play a character...'], [7.5, '...or six']] },
  { at: 12, to: 13.5, lines: [[12, 'Perform for Aura']] },
  { at: 18, to: 21, lines: [[18, 'Earn from Cheers...'], [19.5, '...or Boos']] },
  { at: 24, to: 25.5, lines: [[24, 'Get booster packs']] },
  { at: 30, to: 31.5, lines: [[30, 'Boost posts...']] },
  { at: 34.5, to: 36, lines: [[34.5, '...or bury them']] },
  { at: 42, to: 43.5, lines: [[42, 'The mods,'], [42.75, 'Inhuman']] },
  { at: 48, to: 49.5, lines: [[48, 'The drama,'], [48.75, 'Consequential']] },
  { at: 52.5, to: 54, lines: [[52.5, 'Be the Champion?'], [53.25, 'Or get Banned?']] },
  { at: 57, to: 58.5, lines: [[57, 'The choice is yours']] },
  { at: 60, to: 61.5, lines: [[60, 'The forum is ours']] },
  { at: 63, to: 64.5, lines: [[63, 'Divided we stand']] },
  { at: NAME, to: END, name: true, lines: [[NAME, 'DIVIDED WORLD'], [67.5, 'dw.gripe']] },
];

const pieces = [
  ...CARDS.map((card, n) => ({ at: card.at, to: card.to, file: `${WORK}/card-${n}.mp4`, card })),
  ...Object.entries(SHOTS).map(([id, shot]) => ({ at: shot.at, to: shot.at + shot.length, file: `${TAKES}/${id}.mp4`, sound: `${TAKES}/${id}.wav`, id })),
].sort((a, b) => a.at - b.at);
pieces.reduce((t, p) => { if (Math.abs(p.at - t) > 1e-6) throw new Error(`the cut has ${p.at > t ? 'a hole' : 'two pictures'} at ${t} s, before ${p.file}`); return p.to; }, 0);
for (const p of pieces) if (p.id && !existsSync(p.file)) throw new Error(`the shot "${p.id}" has not been filmed: ${p.file} is not there`);

/** Drawn in the page: one card at the song's second `t`. */
const PAGE = `
const x = c.getContext('2d');
const coin = new Image(); coin.src = COIN;
window.ready = Promise.all([document.fonts.load('200px Anton'), coin.decode()]);
const pop = (u) => u <= 0 ? 0 : u >= 1 ? 1 : 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2;
const line = (s, y, size, since, drift, spacing) => {
  if (since <= 0) return;
  const k = (0.72 + 0.28 * pop(Math.min(1, since / 0.2))) * (1 + drift);
  x.save(); x.translate(960, 540); x.scale(1 + drift, 1 + drift); x.translate(0, y - 540); x.scale(k / (1 + drift), k / (1 + drift));
  x.globalAlpha = Math.min(1, since / 0.05); x.fillStyle = '#fff'; x.font = size + 'px Anton'; x.letterSpacing = (spacing ?? 0) + 'px'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(s, (spacing ?? 0) / 2, 0); x.restore();
};
/* The coin turning about its upright: its rim is the far face's slices, stacked behind the near one. */
const turn = (cx, cy, r, a) => {
  const w = Math.cos(a), rim = Math.sin(a) * r * 0.16, side = w >= 0 ? 1 : -1;
  for (let i = 0; i <= 24; i++) { x.fillStyle = i % 24 === 0 ? '#1a0b36' : '#3a1a78'; x.beginPath(); x.ellipse(cx + side * rim * (0.5 - i / 24) * -1, cy, Math.max(0.5, Math.abs(w) * r), r, 0, 0, 7); x.fill(); }
  x.save(); x.translate(cx + side * rim * 0.5, cy); x.scale(Math.max(0.004, Math.abs(w)), 1); /* Drawn past its own dark outline, which would leave a gap before the rim. */ x.beginPath(); x.arc(0, 0, r, 0, 7); x.clip(); x.drawImage(coin, -r * 1.123, -r * 1.123, r * 2.246, r * 2.246); x.restore();
};
window.draw = (card, t) => {
  x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, 1920, 1080);
  const on = t - card.at, drift = on * (card.name ? 0.004 : 0.018), since = (n) => t - card.lines[n][0] + 1 / 60;
  if (card.name) {
    const u = Math.min(1, on / 0.9), e = 1 - (1 - u) ** 3;
    turn(960, 322 - 6 * Math.sin(on * 1.3), 150 * (0.6 + 0.4 * pop(Math.min(1, since(0) / 0.25))), (1 - e) * -Math.PI * 3 + on * 0.9);
    line(card.lines[0][1], 652, 220, since(0), drift, 6); line(card.lines[1][1], 862, 92, since(1), drift, 4);
    const out = Math.max(0, (t - (card.to - 0.6)) / 0.6); x.globalAlpha = Math.min(1, out); x.fillStyle = '#000'; x.fillRect(0, 0, 1920, 1080); x.globalAlpha = 1;
  } else if (card.lines.length === 1) line(card.lines[0][1], 540, 210, since(0), drift);
  else { line(card.lines[0][1], 425, 200, since(0), drift); line(card.lines[1][1], 670, 200, since(1), drift); }
  return c.toDataURL('image/jpeg', 0.96).slice(23);
};`;

async function cards() {
  const { chromium } = createRequire('/opt/')('playwright');
  const UI = new URL('../../../instances/divided-world/ui/', import.meta.url);
  const data = (path, type) => `data:${type};base64,${readFileSync(new URL(path, UI)).toString('base64')}`;
  const html = `<style>@font-face{font-family:Anton;src:url(${data('fonts/Anton-Regular.woff2', 'font/woff2')})}</style><canvas id="c" width="1920" height="1080"></canvas><script>const COIN = ${JSON.stringify(data('icon/coin.svg', 'image/svg+xml'))};${PAGE}</script>`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(html);
    await page.evaluate('window.ready');
    for (const p of pieces.filter((q) => q.card)) {
      const film = openFilm({ path: p.file, fps: FPS, preset: 'veryfast' });
      for (let i = 0; i < Math.round((p.to - p.at) * FPS); i++) await film.write(Buffer.from(await page.evaluate(([card, t]) => window.draw(card, t), [p.card, p.at + i / FPS]), 'base64'));
      await film.end();
    }
  } finally { await browser.close(); }
}

/** How loud the game's own sounds sit under the song. */
const GAME = 0.5;
function join() {
  const ff = (args) => { const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' }); if (r.status !== 0) throw new Error('ffmpeg would not make the cut'); };
  const heard = pieces.filter((p) => p.sound && existsSync(p.sound));
  const inputs = [flag('opening-sound'), flag('song'), ...heard.map((p) => p.sound)].flatMap((f) => ['-i', f]);
  const ms = (t) => Math.round(t * 1000);
  const chains = [
    '[0:a]aresample=48000,aformat=channel_layouts=stereo[open]',
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=out:st=${FADE[0]}:d=${FADE[1] - FADE[0]}:curve=qsin,atrim=0:${END},adelay=${ms(OPEN)}:all=1[song]`,
    ...heard.map((p, i) => `[${i + 2}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${p.to - p.at},afade=t=out:st=${p.to - p.at - 0.03}:d=0.03,volume=${GAME},adelay=${ms(OPEN + p.at)}:all=1[g${i}]`),
    `[open][song]${heard.map((_, i) => `[g${i}]`).join('')}amix=inputs=${heard.length + 2}:normalize=0:duration=longest,aresample=192000,alimiter=limit=0.87:level=0,aresample=48000,atrim=0:${OPEN + END}[mix]`,
  ];
  ff([...inputs, '-filter_complex', chains.join(';'), '-map', '[mix]', '-ar', '48000', `${WORK}/mix.wav`]);
  /* A beat is 22.5 frames, so a shot is filmed up to a frame long: each is trimmed to the frame the next begins on, or the picture slides off the song. */
  const films = [{ file: flag('opening'), frames: OPEN * FPS }, ...pieces.map((p) => ({ file: p.file, frames: Math.round(p.to * FPS) - Math.round(p.at * FPS) }))];
  const picture = [...films.map((f, i) => `[${i}:v]trim=end_frame=${f.frames},setpts=PTS-STARTPTS[v${i}]`), `${films.map((_, i) => `[v${i}]`).join('')}concat=n=${films.length}:v=1:a=0[v]`].join(';');
  ff([...films.flatMap((f) => ['-i', f.file]), '-i', `${WORK}/mix.wav`, '-filter_complex', picture, '-map', '[v]', '-map', `${films.length}:a`, '-r', String(FPS), '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', flag('out')]);
}

mkdirSync(WORK, { recursive: true });
if (!process.argv.includes('--keep-cards')) await cards();
join();
