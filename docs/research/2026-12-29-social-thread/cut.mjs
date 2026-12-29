/**
 * Cuts the social thread's clips: 1920 by 1080, 60 frames a second, H.264 and AAC in MP4, the one kind Bluesky and X both take.
 *
 *   node docs/research/2026-12-29-social-thread/cut.mjs --shots <folder> --out <folder> [--only <clip>[,<clip>]]
 *
 * `shot` is a film of film.mjs's in the `--shots` folder. `deck` is a take of the Effects Deck in `.runs/deck/` (tools/deck/shoot.mjs), 2880 by 1620 with its
 * sound, cropped to the post and the card's label, which leaves it sharper than the frame it fills. A clip with no sound of its own has no sound track.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';

/** `from` and `to` are seconds of a film, the whole of it where they are left out; `hold` is how long the clip's last frame stays. */
const CLIPS = {
  '2-masks': { of: [{ shot: 'swap' }] },
  '3-boos': { of: [{ shot: 'insult' }], hold: 1.5 },
  '4-cards': { of: [
    { deck: '01-whoops', from: 5.75, to: 10.4 }, { deck: '01-whoops', from: 11.4, to: 14.2 },
    { deck: '15-adflock', from: 0.6, to: 6.2 }, { deck: '15-adflock', from: 20.2 },
    { deck: '23-its-curtains', from: 4.1, to: 7.6 }, { deck: '23-its-curtains', from: 9 },
  ], hold: 0.8 },
  '5-banned': { of: [{ shot: 'warnings' }], hold: 1.8 },
};
const FPS = 60, CROP = 'crop=2004:1128:240:72,', JOIN = 0.016;

const flag = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const shots = flag('shots'), out = flag('out');
if (!shots || !out) throw new Error('say where the shots are and where the clips go');
mkdirSync(out, { recursive: true });
const ff = (tool, args) => execFileSync(tool, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const fileOf = ({ shot, deck }, ext) => (deck ? `.runs/deck/${deck}.${ext}` : `${shots}/${shot}.${ext}`);
const lengthOf = (file) => Number(ff('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=duration', '-of', 'csv=p=0', file]));

for (const name of flag('only')?.split(',') ?? Object.keys(CLIPS)) {
  const { of, hold = 0 } = CLIPS[name], sound = of.every((p) => p.deck);
  const missing = of.flatMap((p) => [fileOf(p, 'mp4'), ...(sound ? [fileOf(p, 'wav')] : [])]).filter((f) => !existsSync(f));
  if (missing.length > 0) throw new Error(`${name}: there is no ${missing.join(', ')}`);
  const parts = of.map((p) => ({ ...p, from: p.from ?? 0, to: p.to ?? lengthOf(fileOf(p, 'mp4')) }));
  const video = parts.map((p, i) => `[${i}:v]trim=${p.from}:${p.to},setpts=PTS-STARTPTS,${p.deck ? CROP : ''}scale=1920:1080:flags=lanczos,setsar=1,fps=${FPS}[v${i}]`);
  const audio = sound ? parts.map((p, i) => `[${parts.length + i}:a]atrim=${p.from}:${p.to},asetpts=PTS-STARTPTS,afade=t=in:d=${JOIN},afade=t=out:st=${p.to - p.from - JOIN}:d=${JOIN}[a${i}]`) : [];
  const join = `${parts.map((_, i) => `[v${i}]${sound ? `[a${i}]` : ''}`).join('')}concat=n=${parts.length}:v=1:a=${sound ? 1 : 0}[v]${sound ? '[a]' : ''}`;
  const tail = [`[v]tpad=stop_mode=clone:stop_duration=${hold},format=yuv420p[picture]`, ...(sound ? [`[a]apad=pad_dur=${hold},loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[sound]`] : [])];
  const file = `${out}/${name}.mp4`;
  ff('ffmpeg', ['-y', '-loglevel', 'error', ...parts.flatMap((p) => ['-i', fileOf(p, 'mp4')]), ...(sound ? parts.flatMap((p) => ['-i', fileOf(p, 'wav')]) : []),
    '-filter_complex', [...video, ...audio, join, ...tail].join(';'), '-map', '[picture]', ...(sound ? ['-map', '[sound]', '-c:a', 'aac', '-b:a', '192k'] : []),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-profile:v', 'high', '-r', String(FPS), '-movflags', '+faststart', file]);
  console.log(`${name}: ${lengthOf(file).toFixed(1)} s, ${(statSync(file).size / 1e6).toFixed(1)} MB${sound ? ', with sound' : ''}`);
}
