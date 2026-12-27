/**
 * Cuts the forum intro post's moving pictures from films of the site.
 *
 *   node docs/research/2026-12-27-intro-post/gifs.mjs <folder of takes> [--only <name>[,<name>]]
 *
 * A `take` is one of the short ad's close-ups (docs/plans/2026-12-26-short-ad-script.md), `<take>.mp4` in the folder, 1920 by 1080, filmed as README.md says.
 * A `deck` is one of the Effects Deck's previews in this repository, 960 by 540, cropped to the board and the card's label. Each GIF is one part or more on
 * end, 480 wide, with its last frame held so that the loop reads as a loop, and no more than MOST bytes.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('instances/divided-world/ui/public/intro'), DECK = path.resolve('docs/research/2026-12-21-effects-deck'), MOST = 2_600_000;
/** `from` and `to` are seconds of a film, the whole of it where they are left out; `speed` is how much faster it plays; `hold` is how long the last frame stays. */
const CUTS = {
  'gif-masks': { of: [{ take: 'rosterSix' }], hold: 1.5 },
  'gif-boos': { of: [{ take: 'insult' }], hold: 1.2 },
  'gif-whoops': { of: [{ deck: '01-whoops', from: 5.8, to: 10.6, speed: 1.15 }, { deck: '01-whoops', from: 11.6, to: 14.4, speed: 1.4 }], hold: 0.8 },
  'gif-adflock': { of: [{ deck: '15-adflock', from: 0.7, to: 5, speed: 1.2 }, { deck: '15-adflock', from: 14.6, to: 16.2 }, { deck: '15-adflock', from: 20.4 }], hold: 0.6 },
  'gif-curtains': { of: [{ take: 'curtains' }], hold: 0.8 },
  'gif-warned': { of: [{ take: 'warnings' }], hold: 1.5 },
};
const FPS = 15, COLORS = 128;

const folder = process.argv[2], at = process.argv.indexOf('--only'), names = at < 0 ? Object.keys(CUTS) : process.argv[at + 1].split(',');
if (!folder) throw new Error('say where the takes are');
const fileOf = ({ take, deck }) => (deck ? `${DECK}/${deck}/${deck}-preview.mp4` : `${folder}/${take}.mp4`);
for (const name of names) {
  const { of, hold } = CUTS[name], missing = of.map(fileOf).filter((f) => !existsSync(f));
  if (missing.length > 0) throw new Error(`${name}: there is no ${missing.join(', ')}`);
  const cut = of.map(({ deck, from = 0, to, speed = 1 }, i) => `[${i}:v]trim=${from}${to === undefined ? '' : `:${to}`},setpts=(PTS-STARTPTS)/${speed},fps=${FPS},${deck ? 'crop=668:376:80:24,' : ''}scale=480:270:flags=lanczos,setsar=1[c${i}]`).join(';');
  const join = `${of.map((_, i) => `[c${i}]`).join('')}concat=n=${of.length}:v=1,tpad=stop_mode=clone:stop_duration=${hold},split[a][b]`;
  const out = `${OUT}/${name}.gif`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...of.flatMap((part) => ['-i', fileOf(part)]), '-filter_complex',
    `${cut};${join};[a]palettegen=max_colors=${COLORS}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, '-loop', '0', out], { stdio: 'inherit' });
  const { size } = statSync(out);
  if (size > MOST) throw new Error(`${name} is ${size} bytes, over ${MOST}`);
  console.log(`${name}: ${(size / 1e6).toFixed(2)} MB`);
}
