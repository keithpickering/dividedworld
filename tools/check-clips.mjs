/**
 * Guard: an instance's Tune It Out clip folder lists every clip it holds, measures it, and holds only clips of a sane
 * length and size.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning tools/check-clips.mjs [--root <directory>]
 *                                                                            (default: the repository)
 *
 * The design is docs/plans/2026-11-29-tune-it-out-clips-design.md, section 4 (the plan is
 * docs/plans/2026-11-29-tune-it-out-clips-plan.md, Task 3). An instance keeps its clips in
 * `ui/tune-it-out/clips/`: for each clip `<key>.webm` and `<key>.mp4`, an optional `<key>.srt`, and a row in
 * `clips.json`: `{ key, caption, source, start, end, duration, webm: { bytes, sha256 }, mp4: { bytes, sha256 } }`.
 * Every such folder, of every instance, must pass:
 *
 * 1. every `.webm` and `.mp4` has a manifest row, and every row's two files are in the folder;
 * 2. the folder holds nothing but `.webm`, `.mp4` and `.srt` regular files, `clips.json`, `CREDITS.md` and the
 *    owner's how-to, `README.md` (which the plan adds beside the clips, past the design's list): a stray
 *    file is a fault of its own, named, and so is a folder;
 * 3. every key is kebab case, and no key has two rows;
 * 4. every caption is non-blank and in `[brackets]`, and every source is non-blank;
 * 5. no clip is over 75 s, read from the files themselves (the mp4's `mvhd` box, the webm's Segment Info
 *    `Duration` with its `TimecodeScale`, in plain JavaScript, so the build needs no decoder), and a file
 *    that holds no duration the check can read is a fault of its own;
 * 6. the manifest `duration` is within 0.5 s of each file's, and the two files are within 0.5 s of each other;
 * 7. no webm is over 2.5 MB and no mp4 over 3.5 MB;
 * 8. every row's `bytes` and `sha256` are the file's;
 * 9. every `.srt` parses with srt.ts (the parser the page uses, so the build and the page cannot disagree): a bad
 *    timestamp, an end before its start, cues out of order or overlapping, an empty cue or an index that is not a
 *    number is a fault, and so is a last cue ending more than 0.5 s past the clip's duration;
 * 10. every `.srt` has a clip.
 *
 * Credits are tools/check-licenses.mjs's, so they are not checked here. An empty folder passes, and so does a
 * repository with no clips folder.
 *
 * `clipsFaults` is exported and reads only the root it is handed, so tools/test-clips.mjs drives it red over scratch
 * folders, as it does the two duration readers, pure over bytes. No instance is named here.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// @ts-expect-error: node runs the .ts file itself (--experimental-strip-types); tsconfig.tools.json cannot import a .ts path
import { lastEnd, parseSrt } from '../instances/divided-world/ui/tune-it-out/srt.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MOST_SECONDS = 75;
export const MOST_WEBM = 2.5 * 1024 * 1024;
export const MOST_MP4 = 3.5 * 1024 * 1024;
export const SLACK = 0.5;
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Every `instances/*\/ui/tune-it-out/clips/` directory under a root. */
function clipFolders(root) {
  const inst = path.join(root, 'instances');
  if (!fs.existsSync(inst)) return [];
  const out = [];
  for (const i of fs.readdirSync(inst, { withFileTypes: true })) {
    const dir = path.join(inst, i.name, 'ui', 'tune-it-out', 'clips');
    if (i.isDirectory() && fs.existsSync(dir) && fs.statSync(dir).isDirectory()) out.push(dir);
  }
  return out.sort();
}

/**
 * An mp4's duration in seconds: the top-level boxes to `moov`, then its `mvhd`, version 0 or 1. Null where there is none.
 * @param {Uint8Array} bytes
 */
export function mp4Duration(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const type = (at) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  /** Find a box of `want` among the boxes in [from, to): its body's start and end. */
  const find = (from, to, want) => {
    let at = from;
    while (at + 8 <= to) {
      let size = view.getUint32(at);
      let head = 8;
      if (size === 1) {
        if (at + 16 > to) return null;
        size = Number(view.getBigUint64(at + 8));
        head = 16;
      } else if (size === 0) size = to - at;
      if (size < head || at + size > to) return null;
      if (type(at + 4) === want) return { start: at + head, end: at + size };
      at += size;
    }
    return null;
  };
  const moov = find(0, bytes.length, 'moov');
  const mvhd = moov && find(moov.start, moov.end, 'mvhd');
  if (!mvhd) return null;
  const v = bytes[mvhd.start];
  let timescale;
  let duration;
  if (v === 0 && mvhd.end - mvhd.start >= 20) {
    timescale = view.getUint32(mvhd.start + 12);
    duration = view.getUint32(mvhd.start + 16);
  } else if (v === 1 && mvhd.end - mvhd.start >= 32) {
    timescale = view.getUint32(mvhd.start + 20);
    duration = Number(view.getBigUint64(mvhd.start + 24));
  } else return null;
  return timescale > 0 ? duration / timescale : null;
}

/**
 * A webm's duration in seconds: EBML to `Segment` (0x18538067, of a known or unknown size), then `Info`
 * (0x1549A966), then `Duration` (0x4489, a 4- or 8-byte float) times `TimecodeScale` (0x2AD7B1, default 1 000 000
 * nanoseconds). Null where there is none.
 * @param {Uint8Array} bytes
 */
export function webmDuration(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  /** An element at `at`: its id, its body's bounds (size null: unknown), and where the next one starts. */
  const head = (at, to) => {
    if (at >= to) return null;
    const idLen = Math.clz32(bytes[at]) - 24 + 1;
    if (idLen < 1 || idLen > 4 || at + idLen >= to) return null;
    let id = 0;
    for (let i = 0; i < idLen; i++) id = id * 256 + bytes[at + i];
    const sAt = at + idLen;
    const sLen = Math.clz32(bytes[sAt]) - 24 + 1;
    if (sLen < 1 || sLen > 8 || sAt + sLen > to) return null;
    let size = bytes[sAt] & (0xff >> sLen);
    let allOnes = size === 0xff >> sLen;
    for (let i = 1; i < sLen; i++) {
      size = size * 256 + bytes[sAt + i];
      if (bytes[sAt + i] !== 0xff) allOnes = false;
    }
    const start = sAt + sLen;
    if (allOnes) return { id, start, end: to, unknown: true };
    return start + size > to ? { id, start, end: to, unknown: false, cut: true } : { id, start, end: start + size, unknown: false };
  };
  /** The first child of `want` among the elements in [from, to). */
  const find = (from, to, want) => {
    let at = from;
    for (;;) {
      const e = head(at, to);
      if (!e) return null;
      if (e.id === want) return e;
      if (e.unknown) return null;
      at = e.end;
    }
  };
  const segment = find(0, bytes.length, 0x18538067);
  const info = segment && find(segment.start, segment.end, 0x1549a966);
  if (!info) return null;
  const dur = find(info.start, info.end, 0x4489);
  if (!dur) return null;
  const n = dur.end - dur.start;
  if (n !== 4 && n !== 8) return null;
  const raw = n === 4 ? view.getFloat32(dur.start) : view.getFloat64(dur.start);
  let scale = 1000000;
  const sc = find(info.start, info.end, 0x2ad7b1);
  if (sc) {
    scale = 0;
    for (let i = sc.start; i < sc.end; i++) scale = scale * 256 + bytes[i];
    if (!(scale > 0)) return null;
  }
  return Number.isFinite(raw) && raw >= 0 ? (raw * scale) / 1e9 : null;
}

const blank = (v) => typeof v !== 'string' || !v.trim();

function folderFaults(dir) {
  const faults = [];
  const at = (name, text) => faults.push(`${path.join(dir, name)}: ${text}`);

  const files = [];
  const named = new Set(); // names already faulted, so a row does not fault them a second time
  for (const n of fs.readdirSync(dir).sort()) {
    if (n === 'clips.json' || n === 'CREDITS.md' || n === 'README.md') continue;
    const st = fs.lstatSync(path.join(dir, n));
    if (st.isSymbolicLink()) {
      named.add(n);
      at(n, 'is a symlink, not a regular file (the clip must be the file itself)');
    } else if (st.isDirectory()) at(n, 'is a folder (only clip files, clips.json, CREDITS.md and README.md belong in clips/)');
    else if (!st.isFile()) at(n, 'is not a regular file');
    else if (/\.(webm|mp4|srt)$/i.test(n) && !/\.(webm|mp4|srt)$/.test(n)) {
      named.add(n);
      at(n, 'extension must be lowercase (.webm, .mp4 or .srt)');
    } else if (!/\.(webm|mp4|srt)$/.test(n)) at(n, 'is not a clip file (only .webm, .mp4, .srt, clips.json, CREDITS.md and README.md belong in clips/)');
    else files.push(n);
  }

  let manifest = [];
  const manifestFile = path.join(dir, 'clips.json');
  if (fs.existsSync(manifestFile)) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    } catch {
      at('clips.json', 'is not valid JSON');
    }
    if (!Array.isArray(manifest)) {
      at('clips.json', 'is not a list');
      manifest = [];
    }
  }

  const rows = new Map();
  for (const r of manifest) {
    const key = r && typeof r.key === 'string' ? r.key : '';
    if (!key.trim()) {
      at('clips.json', 'a row has no key');
      continue;
    }
    if (rows.has(key)) at(key, 'has two manifest rows');
    rows.set(key, r);
    if (!KEBAB.test(key)) at(key, 'key is not kebab case (lowercase words and digits joined by single hyphens)');
    if (blank(r.caption)) at(key, 'caption is blank or missing');
    else if (!/^\[.+\]$/.test(r.caption.trim())) at(key, 'caption is not a [bracketed] line');
    else if (/^\[\s*todo\s*\]$/i.test(r.caption.trim())) at(key, 'caption is still [TODO], the placeholder tools/cut-clip.mjs writes: set the clip\'s own');
    if (blank(r.source)) at(key, 'source is blank or missing');
  }

  const have = new Set(files);
  const durations = new Map();
  for (const n of files) {
    const m = n.match(/^(.*)\.(webm|mp4|srt)$/);
    const key = m[1];
    const ext = m[2];
    if (ext === 'srt') {
      if (!have.has(key + '.webm') && !have.has(key + '.mp4')) at(n, 'has no clip (no .webm or .mp4 of the same key)');
      continue;
    }
    if (!rows.has(key)) at(n, 'has no manifest row');
  }
  for (const [key, r] of rows) {
    for (const ext of ['webm', 'mp4']) {
      const n = `${key}.${ext}`;
      if (!have.has(n)) {
        if (!named.has(n)) at(n, 'the manifest row names a file with no such file in the folder');
        continue;
      }
      const most = ext === 'webm' ? MOST_WEBM : MOST_MP4;
      const size = fs.statSync(path.join(dir, n)).size;
      if (size > most) {
        // over the cap: say so from the stat, and read nothing (a file past 2 GiB cannot be read whole at all)
        at(n, `is over ${most / (1024 * 1024)} MB`);
        continue;
      }
      const data = fs.readFileSync(path.join(dir, n));
      const m = r[ext];
      if (!m || typeof m !== 'object') at(n, `the manifest row has no ${ext} measurement { bytes, sha256 }`);
      else {
        if (m.bytes !== data.length) at(n, `bytes is not the file's (the row says ${JSON.stringify(m.bytes)}, the file is ${data.length})`);
        if (typeof m.sha256 !== 'string' || !m.sha256) at(n, 'sha256 is missing');
        else if (m.sha256 !== crypto.createHash('sha256').update(data).digest('hex')) at(n, "sha256 is not the file's (the file was replaced; update its row)");
      }
      const d = ext === 'webm' ? webmDuration(data) : mp4Duration(data);
      if (d === null) {
        at(n, 'has no duration the check can read');
        continue;
      }
      durations.set(ext, d);
      if (d > MOST_SECONDS) at(n, `is over ${MOST_SECONDS} s (${d.toFixed(2)} s)`);
      if (typeof r.duration !== 'number' || !Number.isFinite(r.duration)) at(n, 'the manifest duration is not a number');
      else if (Math.abs(d - r.duration) > SLACK) at(n, `duration ${d.toFixed(2)} s is more than ${SLACK} s from the manifest's ${r.duration} s`);
    }
    if (durations.has('webm') && durations.has('mp4') && Math.abs(durations.get('webm') - durations.get('mp4')) > SLACK) {
      at(`${key}.webm`, `and ${key}.mp4 are more than ${SLACK} s apart (${durations.get('webm').toFixed(2)} s and ${durations.get('mp4').toFixed(2)} s)`);
    }
    durations.clear();

    const srt = `${key}.srt`;
    if (have.has(srt)) {
      const { cues, faults: bad } = parseSrt(fs.readFileSync(path.join(dir, srt), 'utf8'));
      for (const f of bad) at(srt, f);
      if (typeof r.duration === 'number' && lastEnd(cues) > r.duration + SLACK) {
        at(srt, `the last cue ends past the clip's duration (${lastEnd(cues)} s, over the clip's ${r.duration} s by more than ${SLACK} s)`);
      }
    }
  }
  return faults;
}

/**
 * Every fault in the clip folders under a root: a list of lines, each naming the file and the rule it broke; empty
 * when all is well.
 * @param {string} root
 */
export function clipsFaults(root) {
  return clipFolders(root).flatMap(folderFaults);
}

function main() {
  const i = process.argv.indexOf('--root');
  if (i !== -1 && !process.argv[i + 1]) {
    console.error('  usage: node --experimental-strip-types tools/check-clips.mjs [--root <directory>]');
    process.exit(1);
  }
  const root = path.resolve(i === -1 ? repoRoot : process.argv[i + 1]);
  const faults = clipsFaults(root);
  const rel = (s) => s.split(root + path.sep).join('');
  if (faults.length) {
    console.error(`  clips: ${faults.length} fault(s):`);
    for (const f of faults) console.error(`    ${rel(f)}`);
    process.exit(1);
  }
  console.log(`  clips: ${clipFolders(root).length} clip folder(s) list every clip, measure it, and hold only clips of at most ${MOST_SECONDS} s under their size caps`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
