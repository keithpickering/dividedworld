/**
 * Cuts one Tune It Out clip into its two files and writes its manifest row.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning tools/cut-clip.mjs \
 *        <source> <start> <end> <key> [--caption "[...]"] [--instance divided-world] [--root <directory>]
 *
 * A tool run by hand with ffmpeg, outside the build (it is not in STEPS), as tools/measure-sounds.mjs is: the build
 * needs no decoder, and tools/check-clips.mjs only holds that the manifest is true to the files. The design is
 * docs/plans/2026-11-29-tune-it-out-clips-design.md, section 4. It refuses a cut over 75 s, or a key that is not
 * kebab case, before running anything; with no ffmpeg on the path it says so and exits 1, changing nothing. It encodes
 * <key>.webm in two passes and <key>.mp4 in one (tools/clips/cut.ts says why; the pass log stays in its temp
 * directory) into `instances/<instance>/ui/tune-it-out/clips/`, reads each file's duration
 * with ffprobe, and upserts the row in `clips.json`: `duration` (the longer of the two, two decimals), `bytes` and
 * `sha256` of each file, `source`, `start`, `end`, and `caption` (the flag, else the row's existing one, else the
 * "[TODO]" that check-clips.mjs refuses, so the caption cannot be forgotten). Then it runs check-clips.mjs and prints
 * what it says, and its exit code is check-clips.mjs's: a fresh cut exits 1 until the caption is set. The `.srt` and the
 * `CREDITS.md` rows are the owner's, by hand (clips/README.md).
 *
 * Nothing is half done. The manifest is read before anything is cut; both cuts go to a temp directory under the OS's and
 * move into `clips/` only once both have succeeded and probed (a cut shorter than asked, by over half a second, is an end
 * past the source's end and is refused); `clips.json` is written through a temp file and a rename. A refused or failed
 * run leaves the files and the row it found. Flags are --caption, --instance and --root; any other is refused.
 *
 * `source` is stored as typed, not resolved: it is a note for the owner on where the clip came from.
 *
 * The loudness target is TARGET_LUFS from instances/<instance>/ui/sounds.ts, so the clips and the sounds cannot drift.
 * It is read with a regex over the file's text: sounds.ts imports audio URLs, which node cannot load.
 *
 * `--root` (default: the repository) lets the tool be exercised over a scratch tree.
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error: node runs the .ts file itself (--experimental-strip-types); the type check only reads .mjs
import { cutArgs, parseTime, upsertRow } from './clips/cut.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_SECONDS = 75;
/** How much shorter than asked a cut may probe before it is refused (an end past the source's end clips silently). */
const SHORT_BY = 0.5;
const FLAGS = new Set(['caption', 'instance', 'root']);

/** A refusal: thrown, so the `finally` that removes the temp directory runs, and caught once at the bottom. */
class Refusal extends Error {}

function fail(message) {
  throw new Refusal(message);
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const name = argv[i].slice(2);
      if (!FLAGS.has(name)) fail(`unknown flag ${argv[i]} (the flags are --caption, --instance and --root)`);
      const value = argv[++i];
      if (value === undefined || value.startsWith('--')) fail(`--${name} needs a value`);
      flags[name] = value;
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

/** Puts `from` at `to` in one step: a rename, or, across devices, a copy beside `to` and a rename of that. */
function moveInto(from, to) {
  try {
    fs.renameSync(from, to);
  } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    const beside = `${to}.${process.pid}.tmp`;
    try {
      fs.copyFileSync(from, beside);
      fs.renameSync(beside, to);
    } finally {
      fs.rmSync(beside, { force: true });
    }
  }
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

  const root = path.resolve(flags.root ?? repoRoot);
  const instance = flags.instance ?? 'divided-world';
  const uiDir = path.join(root, 'instances', instance, 'ui');
  const dir = path.join(uiDir, 'tune-it-out', 'clips');
  const manifestFile = path.join(dir, 'clips.json');
  if (!fs.existsSync(manifestFile)) fail(`${manifestFile} does not exist; nothing changed`);
  // The manifest is read before anything is cut, so a malformed one costs nothing.
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  } catch (e) {
    fail(`${manifestFile} is not valid JSON (${e.message}); nothing changed`);
  }
  if (!Array.isArray(manifest)) fail(`${manifestFile} is not an array of rows; nothing changed`);
  const soundsFile = path.join(uiDir, 'sounds.ts');
  if (!fs.existsSync(soundsFile)) fail(`${soundsFile} does not exist; nothing changed`);
  const target = /export const TARGET_LUFS\s*=\s*(-?\d+(?:\.\d+)?)/.exec(fs.readFileSync(soundsFile, 'utf8'));
  if (!target) fail(`no TARGET_LUFS in ${soundsFile}`);
  const lufs = Number(target[1]);
  if (spawnSync('ffmpeg', ['-version']).error || spawnSync('ffprobe', ['-version']).error) {
    fail('ffmpeg and ffprobe are not both on the path; nothing changed');
  }

  // Both cuts land in a temp directory outside clips/ and move into place only once both have succeeded and probed, so
  // a failed run leaves the files and the row it found, and clips/ never holds a half-written file.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cut-clip-'));
  let duration;
  try {
    const made = {};
    for (const kind of /** @type {const} */ (['webm', 'mp4'])) {
      made[kind] = path.join(tmp, `${key}.${kind}`);
      const passes = cutArgs({ source, start, end, out: made[kind], kind, lufs, passlog: path.join(tmp, `${key}-${kind}`) });
      for (const [i, args] of passes.entries()) {
        const run = spawnSync('ffmpeg', args, { encoding: 'utf8' });
        if (run.status !== 0) fail(`ffmpeg failed on the ${kind}${passes.length > 1 ? `'s pass ${i + 1}` : ''}:\n${(run.stderr ?? '').split('\n').slice(-12).join('\n')}`);
      }
    }
    const probed = [probeDuration(made.webm), probeDuration(made.mp4)];
    if (Math.min(...probed) < length - SHORT_BY) {
      fail(`the cut came out ${Math.min(...probed).toFixed(1)} s, not the ${length.toFixed(1)} s asked: the end (${end}) is past the source's end; nothing changed`);
    }
    duration = Number(Math.max(...probed).toFixed(2));

    const existing = manifest.find((r) => r.key === key);
    const row = {
      key,
      caption: flags.caption ?? existing?.caption ?? '[TODO]',
      source,
      start,
      end,
      duration,
      webm: describe(made.webm),
      mp4: describe(made.mp4),
    };
    const next = `${JSON.stringify(upsertRow(manifest, row), null, 2)}\n`;
    for (const kind of ['webm', 'mp4']) moveInto(made[kind], path.join(dir, `${key}.${kind}`));
    const beside = `${manifestFile}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(beside, next);
      fs.renameSync(beside, manifestFile);
    } finally {
      fs.rmSync(beside, { force: true });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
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

try {
  main();
} catch (e) {
  if (!(e instanceof Refusal)) throw e;
  console.error(`  cut-clip: ${e.message}`);
  process.exit(1);
}
