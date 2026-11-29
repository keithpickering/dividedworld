/**
 * Cuts one Tune It Out clip into its two files and writes its manifest row.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning tools/cut-clip.mjs \
 *        <source> <start> <end> <key> [--caption "[...]"] [--instance divided-world] [--root <directory>]
 *
 * A tool run by hand with ffmpeg, outside the build (it is not in STEPS), as tools/measure-sounds.mjs is: the build
 * needs no decoder, and tools/check-clips.mjs only holds that the manifest is true to the files. The design is
 * docs/plans/2026-11-29-tune-it-out-clips-design.md, section 4. It refuses a cut over 75 s, or a key that is not
 * kebab case, before running anything; with no ffmpeg on the path it says so and exits 1, changing nothing. It runs
 * ffmpeg twice into `instances/<instance>/ui/tune-it-out/clips/` (<key>.webm, <key>.mp4), reads each file's duration
 * with ffprobe, and upserts the row in `clips.json`: `duration` (the longer of the two, two decimals), `bytes` and
 * `sha256` of each file, `source`, `start`, `end`, and `caption` (the flag, else the row's existing one, else the
 * "[TODO]" that check-clips.mjs refuses, so the caption cannot be forgotten). Then it runs check-clips.mjs and prints
 * what it says. The `.srt` and the `CREDITS.md` rows are the owner's, by hand (clips/README.md).
 *
 * The loudness target is TARGET_LUFS from instances/<instance>/ui/sounds.ts, so the clips and the sounds cannot drift.
 * It is read with a regex over the file's text: sounds.ts imports audio URLs, which node cannot load.
 *
 * `--root` (default: the repository) lets the tool be exercised over a scratch tree.
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error: node runs the .ts file itself (--experimental-strip-types); the type check only reads .mjs
import { cutArgs, parseTime, upsertRow } from './clips/cut.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_SECONDS = 75;

function fail(message) {
  console.error(`  cut-clip: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      if (argv[i + 1] === undefined) fail(`${argv[i]} needs a value`);
      flags[argv[i].slice(2)] = argv[++i];
    } else positional.push(argv[i]);
  }
  return { positional, flags };
}

function probeDuration(file) {
  const run = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  const seconds = Number(run.stdout?.trim());
  if (run.status !== 0 || !Number.isFinite(seconds)) fail(`ffprobe gave no duration for ${file}`);
  return seconds;
}

function describe(file) {
  const bytes = fs.readFileSync(file);
  return { bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
}

function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [source, start, end, key] = positional;
  if (positional.length !== 4) {
    fail('usage: node --experimental-strip-types tools/cut-clip.mjs <source> <start> <end> <key> [--caption "[...]"] [--instance divided-world] [--root <directory>]');
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(key)) fail(`the key "${key}" is not kebab case (lowercase words joined by hyphens)`);
  let length;
  try {
    length = parseTime(end) - parseTime(start);
  } catch (e) {
    fail(e.message);
  }
  if (!(length > 0)) fail(`the end (${end}) is not after the start (${start})`);
  if (length > MAX_SECONDS) fail(`the cut is ${length.toFixed(1)} s; a clip is at most ${MAX_SECONDS} s`);
  if (flags.caption !== undefined && !/^\[.+\]$/.test(flags.caption)) fail('the caption must be in [brackets]');
  if (!fs.existsSync(source)) fail(`the source ${source} does not exist`);
  if (spawnSync('ffmpeg', ['-version']).error || spawnSync('ffprobe', ['-version']).error) {
    fail('ffmpeg and ffprobe are not both on the path; nothing changed');
  }

  const root = path.resolve(flags.root ?? repoRoot);
  const instance = flags.instance ?? 'divided-world';
  const uiDir = path.join(root, 'instances', instance, 'ui');
  const dir = path.join(uiDir, 'tune-it-out', 'clips');
  const manifestFile = path.join(dir, 'clips.json');
  if (!fs.existsSync(manifestFile)) fail(`${manifestFile} does not exist; nothing changed`);
  const sounds = fs.readFileSync(path.join(uiDir, 'sounds.ts'), 'utf8');
  const target = /export const TARGET_LUFS\s*=\s*(-?\d+(?:\.\d+)?)/.exec(sounds);
  if (!target) fail(`no TARGET_LUFS in ${path.join(uiDir, 'sounds.ts')}`);
  const lufs = Number(target[1]);

  const outs = {};
  const existed = new Set(['webm', 'mp4'].map((k) => path.join(dir, `${key}.${k}`)).filter((f) => fs.existsSync(f)));
  for (const kind of /** @type {const} */ (['webm', 'mp4'])) {
    outs[kind] = path.join(dir, `${key}.${kind}`);
    const run = spawnSync('ffmpeg', cutArgs({ source, start, end, out: outs[kind], kind, lufs }), { encoding: 'utf8' });
    if (run.status !== 0) {
      // A half-cut pair would be a stray file to check-clips.mjs: take back what this run wrote.
      for (const f of Object.values(outs)) if (!existed.has(f)) fs.rmSync(f, { force: true });
      fail(`ffmpeg failed on the ${kind}:\n${run.stderr.split('\n').slice(-12).join('\n')}`);
    }
  }
  const duration = Number(Math.max(probeDuration(outs.webm), probeDuration(outs.mp4)).toFixed(2));

  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  const existing = manifest.find((r) => r.key === key);
  const row = {
    key,
    caption: flags.caption ?? existing?.caption ?? '[TODO]',
    source,
    start,
    end,
    duration,
    webm: describe(outs.webm),
    mp4: describe(outs.mp4),
  };
  fs.writeFileSync(manifestFile, `${JSON.stringify(upsertRow(manifest, row), null, 2)}\n`);
  console.log(`  cut-clip: wrote ${key}.webm and ${key}.mp4 (${duration} s) and its row in ${manifestFile}`);

  const check = path.join(repoRoot, 'tools', 'check-clips.mjs');
  if (!fs.existsSync(check)) {
    console.log('  cut-clip: tools/check-clips.mjs is not there, so nothing checked the result');
    return;
  }
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', check, '--root', root], { encoding: 'utf8' });
  process.stdout.write(run.stdout);
  process.stderr.write(run.stderr);
  process.exitCode = run.status ?? 1;
}

main();
