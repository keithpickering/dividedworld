/**
 * Tests for the guard in tools/check-clips.mjs.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning tools/test-clips.mjs
 *
 * The guard fails an instance's ui/tune-it-out/clips/ folder that holds a file with no manifest row, a row missing
 * a file, a stray file or a folder, a key that is not kebab case or is used twice, a caption not in [brackets], a
 * blank source, a clip over 75 seconds, a duration that disagrees with the manifest or between the two files, a file
 * over its size cap, a bytes or sha256 that is not the file's, a malformed or overlong .srt, an .srt with no clip,
 * and a file whose duration it cannot read (docs/plans/2026-11-29-tune-it-out-clips-design.md, section 4;
 * docs/plans/2026-11-29-tune-it-out-clips-plan.md, Task 3).
 * This reads no file in the repository: each case writes a repository-shaped scratch folder in os.tmpdir() with
 * hand-made container bytes, runs the check's function over it, and once the command, whose exit code is what the
 * build reads. The two big-file cases pad past the boxes with zeros.
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clipsFaults, mp4Duration, webmDuration } from './check-clips.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-clips.mjs');
let pass = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    pass++;
    console.log('  PASS  ' + name);
  } else {
    failures.push(name + (detail ? '  <- ' + detail : ''));
    console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : ''));
  }
  return Boolean(condition);
}

/* ---- hand-made container bytes ---- */
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };
const box = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u32(8 + body.length), Buffer.from(type, 'latin1'), body]); };

/** An mp4 of `seconds`: ftyp, moov > mvhd (version 0 unless said), then `pad` bytes of mdat. */
function mp4(seconds, { version = 0, timescale = 1000, pad = 0, mvhd = true } = {}) {
  const head = version === 1
    ? Buffer.concat([Buffer.from([1, 0, 0, 0]), u64(0), u64(0), u32(timescale), u64(Math.round(seconds * timescale))])
    : Buffer.concat([Buffer.from([0, 0, 0, 0]), u32(0), u32(0), u32(timescale), u32(Math.round(seconds * timescale))]);
  const moov = box('moov', mvhd ? box('mvhd', head, Buffer.alloc(80)) : box('free', Buffer.alloc(8)));
  return Buffer.concat([box('ftyp', Buffer.from('isom'), u32(0), Buffer.from('isom')), moov, box('mdat', Buffer.alloc(pad))]);
}

const vint = (n, len) => { const b = Buffer.alloc(len); let v = BigInt(n); for (let i = len - 1; i >= 0; i--) { b[i] = Number(v & 0xffn); v >>= 8n; } b[0] |= 0x80 >> (len - 1); return b; };
const el = (idHex, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from(idHex, 'hex'), vint(body.length, 4), body]); };
const UNKNOWN = Buffer.from('01ffffffffffffff', 'hex');

/** A webm of `seconds`: EBML header, Segment (unknown size unless `sized`) > Void, Info > TimecodeScale, Duration, then `pad` bytes. */
function webm(seconds, { scale = 1000000, float = 8, sized = false, pad = 0, duration = true } = {}) {
  const raw = seconds * 1e9 / scale;
  const dur = Buffer.alloc(float);
  if (float === 8) dur.writeDoubleBE(raw); else dur.writeFloatBE(raw);
  const info = el('1549a966',
    el('2ad7b1', Buffer.from(u32(scale))),
    ...(duration ? [Buffer.concat([Buffer.from('4489', 'hex'), Buffer.from([0x80 | float]), dur])] : []),
    el('4d80', Buffer.from('test')));
  const rest = Buffer.concat([el('ec', Buffer.alloc(5)), info, Buffer.alloc(pad)]);
  const seg = Buffer.concat([Buffer.from('18538067', 'hex'), sized ? vint(rest.length, 8) : UNKNOWN, rest]);
  return Buffer.concat([el('1a45dfa3', el('4282', Buffer.from('webm'))), seg]);
}

/* ---- more container shapes, for the readers' edge cases ---- */
const mvhd0 = (timescale, seconds) => box('mvhd', Buffer.concat([Buffer.from([0, 0, 0, 0]), u32(0), u32(0), u32(timescale), u32(Math.round(seconds * timescale))]), Buffer.alloc(80));
const FTYP = box('ftyp', Buffer.from('isom'), u32(0), Buffer.from('isom'));
/** A box with a 64-bit largesize (size field 1). */
const bigBox = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u32(1), Buffer.from(type, 'latin1'), u64(16 + body.length), body]); };
/** An EBML element with the smallest vint size that holds the body, or `sizeLen` bytes. */
const elN = (idHex, sizeLen, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from(idHex, 'hex'), vint(body.length, sizeLen), body]); };
const f64 = (n) => { const b = Buffer.alloc(8); b.writeDoubleBE(n); return b; };
/** A webm whose Segment holds exactly `children` (sized). */
const webmOf = (...children) => { const rest = Buffer.concat(children); return Buffer.concat([el('1a45dfa3', el('4282', Buffer.from('webm'))), Buffer.from('18538067', 'hex'), vint(rest.length, 8), rest]); };

/* ---- scratch repositories ---- */
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
const SRT = '1\n00:00:01,000 --> 00:00:03,000\nHello there\n\n2\n00:00:04,000 --> 00:00:06,500\n<i>Goodbye</i>\n';

/** A manifest row whose measurements are true to `files`, the bytes of the two videos. */
const row = (key, files = {}, over = {}) => ({
  key,
  caption: '[a cartoon rabbit hums]',
  source: 'https://example.org/' + key,
  start: '00:01:00',
  end: '00:01:30',
  duration: 30,
  webm: { bytes: (files[key + '.webm'] ?? webm(30)).length, sha256: sha(files[key + '.webm'] ?? webm(30)) },
  mp4: { bytes: (files[key + '.mp4'] ?? mp4(30)).length, sha256: sha(files[key + '.mp4'] ?? mp4(30)) },
  ...over,
});

/** A good clip's files, and its row. */
const goodFiles = (key = 'big-bunny') => ({ [key + '.webm']: webm(30), [key + '.mp4']: mp4(30) });

/** A scratch repository with one instance whose clips folder holds `files` (a null value is a folder) and `manifest`. */
function scratch(files, manifest) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-'));
  const dir = path.join(root, 'instances', 'x', 'ui', 'tune-it-out', 'clips');
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, data] of Object.entries(files)) {
    if (data === null) fs.mkdirSync(path.join(dir, name), { recursive: true });
    else fs.writeFileSync(path.join(dir, name), data);
  }
  if (manifest !== undefined) fs.writeFileSync(path.join(dir, 'clips.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
  return root;
}

const run = (root) => spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', script, '--root', root], { encoding: 'utf8' });

function red(name, root, predicate) {
  try {
    let faults;
    try {
      faults = clipsFaults(root);
    } catch (e) {
      faults = ['threw ' + e];
    }
    check(name + ': refused with its predicate', faults.some((f) => predicate.test(f)), faults.length ? faults.join(' | ') : 'no fault');
    const r = run(root);
    check(name + ': the command exits 1', r.status === 1, 'exit ' + r.status);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function green(name, root) {
  try {
    const faults = clipsFaults(root);
    check(name + ': no fault', faults.length === 0, faults.join(' | '));
    const r = run(root);
    check(name + ': the command exits 0', r.status === 0, 'exit ' + r.status + ' ' + r.stderr);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

/** A clip of `key` with both files of `seconds` and a row to match (overridable). */
function clip(key, seconds, { rowOver = {}, extra = {}, webmOpts = {}, mp4Opts = {} } = {}) {
  const files = { [key + '.webm']: webm(seconds, webmOpts), [key + '.mp4']: mp4(seconds, mp4Opts), ...extra };
  return { files, row: row(key, files, { duration: seconds, ...rowOver }) };
}

/* ---- green: the empty folder, no folder, and a good clip with and without an .srt ---- */
/* A real clip, cut by tools/cut-clip.mjs from an ffmpeg test pattern (tools/fixtures/tune-it-out-clip/README.md): the
   readers above are driven over hand-made boxes, and this is the same check over what ffmpeg actually writes. */
{
  const fixture = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'tune-it-out-clip');
  const read = (name) => fs.readFileSync(path.join(fixture, name));
  const files = { 'test-pattern.webm': read('test-pattern.webm'), 'test-pattern.mp4': read('test-pattern.mp4'), 'test-pattern.srt': read('test-pattern.srt'), 'CREDITS.md': '# Credits\n' };
  const manifest = JSON.parse(read('clips.json').toString('utf8'));
  check('the ffmpeg fixture\'s mp4 has the duration its row says', Math.abs(mp4Duration(new Uint8Array(files['test-pattern.mp4'])) - manifest[0].duration) <= 0.5, String(mp4Duration(new Uint8Array(files['test-pattern.mp4']))));
  check('the ffmpeg fixture\'s webm has the duration its row says', Math.abs(webmDuration(new Uint8Array(files['test-pattern.webm'])) - manifest[0].duration) <= 0.5, String(webmDuration(new Uint8Array(files['test-pattern.webm']))));
  green('a real clip cut by ffmpeg, with its .srt', scratch(files, manifest));
  const bent = Buffer.from(files['test-pattern.webm']);
  bent[bent.length - 1] ^= 0xff;
  red('a real clip whose webm changed after its row was written', scratch({ ...files, 'test-pattern.webm': bent }, manifest), /test-pattern\.webm.*sha256/);
  const late = Buffer.from(files['test-pattern.srt'].toString('utf8').replace('00:00:04,800', '00:00:09,000'));
  red('a real clip whose .srt runs past its end', scratch({ ...files, 'test-pattern.srt': late }, manifest), /test-pattern\.srt/);
}
green('an empty folder (clips.json of [] and a CREDITS.md)', scratch({ 'CREDITS.md': '# Credits\n' }, []));
green('the owner\'s how-to (README.md) beside the clips', scratch({ 'CREDITS.md': '# Credits\n', 'README.md': '# Clips\n' }, []));
{
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-'));
  fs.mkdirSync(path.join(root, 'instances', 'x', 'ui'), { recursive: true });
  green('a root with no clips folder', root);
}
{
  const c = clip('big-bunny', 30);
  green('a good clip with no .srt', scratch(c.files, [c.row]));
}
{
  const c = clip('big-bunny', 30, { extra: { 'big-bunny.srt': SRT } });
  green('a good clip with an .srt', scratch(c.files, [c.row]));
}
{
  const c = clip('big-bunny', 75);
  green('a 75 s clip', scratch(c.files, [c.row]));
}
{
  /* the other forms the readers take: a sized Segment, a 4-byte float, version-1 mvhd, a timescale of 90000 */
  const c = clip('big-bunny', 30, { webmOpts: { sized: true, float: 4, scale: 500000 }, mp4Opts: { version: 1, timescale: 90000 } });
  green('a clip in the other container forms', scratch(c.files, [c.row]));
}

/* ---- the duration readers, over hand-made bytes ---- */
{
  const near = (a, b) => a !== null && Math.abs(a - b) < 1e-3;
  check('mp4Duration reads a version-0 mvhd', near(mp4Duration(mp4(31.25)), 31.25), String(mp4Duration(mp4(31.25))));
  check('mp4Duration reads a version-1 mvhd', near(mp4Duration(mp4(12.5, { version: 1, timescale: 90000 })), 12.5), String(mp4Duration(mp4(12.5, { version: 1, timescale: 90000 }))));
  check('mp4Duration is null with no mvhd', mp4Duration(mp4(10, { mvhd: false })) === null);
  check('mp4Duration is null over junk and empty bytes', mp4Duration(new Uint8Array(0)) === null && mp4Duration(Buffer.from('not an mp4 at all')) === null);
  check('webmDuration reads an 8-byte float at the default scale', near(webmDuration(webm(31.25)), 31.25), String(webmDuration(webm(31.25))));
  check('webmDuration reads an 8-byte float at a non-default scale', near(webmDuration(webm(20, { scale: 250000 })), 20), String(webmDuration(webm(20, { scale: 250000 }))));
  check('webmDuration reads a 4-byte float', near(webmDuration(webm(20, { float: 4 })), 20), String(webmDuration(webm(20, { float: 4 }))));
  check('webmDuration reads a sized Segment', near(webmDuration(webm(20, { sized: true })), 20), String(webmDuration(webm(20, { sized: true }))));
  check('webmDuration is null with no Duration', webmDuration(webm(10, { duration: false })) === null);
  check('webmDuration is null over junk and empty bytes', webmDuration(new Uint8Array(0)) === null && webmDuration(Buffer.from('not a webm at all')) === null);
}

/* ---- the mp4 reader's box walking ---- */
{
  const near = (a, b) => a !== null && Math.abs(a - b) < 1e-3;
  const moov = box('moov', mvhd0(1000, 20));
  check('mp4Duration steps over a size-1 (64-bit) box before moov', near(mp4Duration(Buffer.concat([FTYP, bigBox('free', Buffer.alloc(30)), moov])), 20));
  check('mp4Duration reads a moov that follows a big mdat', near(mp4Duration(Buffer.concat([FTYP, box('mdat', Buffer.alloc(200000)), moov])), 20));
  const last = Buffer.concat([u32(0), Buffer.from('moov'), mvhd0(1000, 20)]);
  check('mp4Duration reads a size-0 last box (to the end of the file)', near(mp4Duration(Buffer.concat([FTYP, last])), 20));
  check('mp4Duration is null for a timescale of 0', mp4Duration(mp4(10, { timescale: 0 })) === null);
  const cut = Buffer.concat([FTYP, u32(5000), Buffer.from('free'), Buffer.alloc(20)]);
  check('mp4Duration is null for a truncated box before moov', mp4Duration(Buffer.concat([cut, moov])) === null);
}

/* ---- the webm reader's element walking ---- */
{
  const near = (a, b) => a !== null && Math.abs(a - b) < 1e-3;
  const dur = (s) => Buffer.concat([Buffer.from('4489', 'hex'), Buffer.from([0x88]), f64(s)]);
  const scaleEl = (n) => el('2ad7b1', u32(n));
  check('webmDuration reads multi-byte size vints (2- and 8-byte sizes on Info and Duration)', near(webmDuration(webmOf(elN('1549a966', 2, scaleEl(1000000), Buffer.concat([Buffer.from('4489', 'hex'), vint(8, 2), f64(15e3)])))), 15));
  const seek = el('114d9b74', Buffer.alloc(40));
  const cluster = el('1f43b675', Buffer.alloc(300));
  check('webmDuration finds Info after a SeekHead and a Cluster in the Segment', near(webmDuration(webmOf(seek, cluster, el('1549a966', dur(12e3)))), 12));
  check('webmDuration honors an explicit non-default TimecodeScale', near(webmDuration(webmOf(el('1549a966', scaleEl(2000000), dur(5000)))), 10));
  check('webmDuration is null for a TimecodeScale of 0', webmDuration(webmOf(el('1549a966', scaleEl(0), dur(5000)))) === null);
}

/* ---- red: each poison ---- */
{ /* 1 */
  const c = clip('big-bunny', 30);
  const other = clip('other', 30);
  red('a .webm with no manifest row', scratch({ ...c.files, 'other.webm': other.files['other.webm'] }, [c.row]), /other\.webm.*no manifest row/);
}
{ /* 2 */
  const c = clip('big-bunny', 30);
  delete c.files['big-bunny.mp4'];
  red('a row with no .mp4', scratch(c.files, [c.row]), /big-bunny\.mp4.*no such file in the folder/);
  const d = clip('big-bunny', 30);
  delete d.files['big-bunny.webm'];
  red('a row with no .webm', scratch(d.files, [d.row]), /big-bunny\.webm.*no such file in the folder/);
}
{ /* 3 */
  const c = clip('big-bunny', 30);
  red('a stray NOTES.md (only README.md and CREDITS.md are documents here)', scratch({ ...c.files, 'NOTES.md': 'hello' }, [c.row]), /NOTES\.md.*is not a clip file/);
  red('a stray notes.txt', scratch({ ...c.files, 'notes.txt': 'hello' }, [c.row]), /notes\.txt.*is not a clip file/);
  red('a folder inside clips/', scratch({ ...c.files, 'deeper': null }, [c.row]), /deeper.*is a folder/);
}
{ /* 4 */
  const c = clip('Big_Bunny', 30);
  red('the key Big_Bunny', scratch(c.files, [c.row]), /Big_Bunny.*key is not kebab case/);
  const d = clip('big-bunny', 30);
  red('two rows with one key', scratch(d.files, [d.row, d.row]), /big-bunny.*two manifest rows/);
}
{ /* 5 */
  const c = clip('big-bunny', 30);
  /** @type {[string, object, RegExp][]} */
  const cases = [
    ['the caption "a cartoon"', { caption: 'a cartoon' }, /big-bunny.*caption is not a \[bracketed\] line/],
    ['the caption cut-clip.mjs writes until the owner sets one, "[TODO]"', { caption: '[TODO]' }, /big-bunny.*caption is still \[TODO\]/],
    ['a blank caption', { caption: '  ' }, /big-bunny.*caption is blank/],
    ['a blank source', { source: ' ' }, /big-bunny.*source is blank or missing/],
    ['a missing source', { source: undefined }, /big-bunny.*source is blank or missing/],
  ];
  for (const [name, over, re] of cases) red(name, scratch(c.files, [{ ...c.row, ...over }]), re);
}
{ /* 6 */
  const c = clip('big-bunny', 76);
  red('a 76 s clip', scratch(c.files, [c.row]), /big-bunny\.(webm|mp4).*is over 75 s/);
}
{ /* 7 */
  const c = clip('big-bunny', 31, { rowOver: { duration: 30 } });
  red('a manifest duration of 30 for 31-second files', scratch(c.files, [c.row]), /big-bunny\.webm.*duration.*more than 0\.5 s from the manifest's/);
  const files = { 'big-bunny.webm': webm(31), 'big-bunny.mp4': mp4(30) };
  red('a webm 1 s longer than its mp4', scratch(files, [row('big-bunny', files, { duration: 30 })]), /big-bunny.*more than 0\.5 s apart/);
}
{ /* 8 */
  const MOST_WEBM = 2.5 * 1024 * 1024;
  const MOST_MP4 = 3.5 * 1024 * 1024;
  const w = webm(30, { pad: MOST_WEBM + 1 - webm(30).length });
  const c = clip('big-bunny', 30);
  const files = { ...c.files, 'big-bunny.webm': w };
  check('the over-size webm is 2.5 MB + 1 byte', w.length === MOST_WEBM + 1, String(w.length));
  red('a webm of 2.5 MB + 1 byte', scratch(files, [row('big-bunny', files, { duration: 30 })]), /big-bunny\.webm.*is over 2\.5 MB/);
  const m = mp4(30, { pad: MOST_MP4 + 1 - mp4(30).length });
  check('the over-size mp4 is 3.5 MB + 1 byte', m.length === MOST_MP4 + 1, String(m.length));
  const files2 = { ...c.files, 'big-bunny.mp4': m };
  red('an mp4 of 3.5 MB + 1 byte', scratch(files2, [row('big-bunny', files2, { duration: 30 })]), /big-bunny\.mp4.*is over 3\.5 MB/);
  const ok = { ...c.files, 'big-bunny.webm': webm(30, { pad: MOST_WEBM - webm(30).length }) };
  check('the full-size webm is exactly 2.5 MB', ok['big-bunny.webm'].length === MOST_WEBM);
  green('a webm of exactly 2.5 MB', scratch(ok, [row('big-bunny', ok, { duration: 30 })]));
}
{ /* 9 */
  const c = clip('big-bunny', 30);
  red('a sha256 that is another file\'s', scratch(c.files, [{ ...c.row, webm: { ...c.row.webm, sha256: sha('x') } }]), /big-bunny\.webm.*sha256 is not the file's/);
  red('a bytes that is not the file\'s', scratch(c.files, [{ ...c.row, mp4: { ...c.row.mp4, bytes: 1 } }]), /big-bunny\.mp4.*bytes is not the file's/);
  red('a row with no sha256', scratch(c.files, [{ ...c.row, mp4: { bytes: c.row.mp4.bytes } }]), /big-bunny\.mp4.*sha256 is missing/);
}
{ /* 10 */
  const bad = clip('big-bunny', 30, { extra: { 'big-bunny.srt': '1\n00:00:03,000 --> 00:00:01,000\nHello\n' } });
  red('an .srt with a fault', scratch(bad.files, [bad.row]), /big-bunny\.srt.*block 1: ends before it starts/);
  const long = clip('big-bunny', 30, { extra: { 'big-bunny.srt': '1\n00:00:29,000 --> 00:00:31,000\nHello\n' } });
  red('an .srt whose last cue ends 1 s past the duration', scratch(long.files, [long.row]), /big-bunny\.srt.*ends past the clip's duration/);
}
{ /* 11 */
  const c = clip('big-bunny', 30);
  red('an .srt with no clip', scratch({ ...c.files, 'orphan.srt': SRT }, [c.row]), /orphan\.srt.*has no clip/);
}
{ /* 12 */
  const a = clip('big-bunny', 30, { mp4Opts: { mvhd: false } });
  red('an mp4 with no mvhd', scratch(a.files, [a.row]), /big-bunny\.mp4.*has no duration the check can read/);
  const b = clip('big-bunny', 30, { webmOpts: { duration: false } });
  red('a webm with no Duration', scratch(b.files, [b.row]), /big-bunny\.webm.*has no duration the check can read/);
}
{ /* 13: the size cap is read from stat, before a byte is read */
  const MOST_WEBM = 2.5 * 1024 * 1024;
  const c = clip('big-bunny', 30);
  const root = scratch(c.files, [c.row]);
  const f = path.join(root, 'instances', 'x', 'ui', 'tune-it-out', 'clips', 'big-bunny.webm');
  fs.truncateSync(f, 3 * 1024 * 1024 * 1024);
  const t0 = Date.now();
  let faults;
  try { faults = clipsFaults(root); } catch (e) { faults = ['threw ' + e]; }
  const ms = Date.now() - t0;
  check('a sparse 3 GB webm reports the size fault and nothing else about it', faults.length === 1 && /big-bunny\.webm.*is over 2\.5 MB/.test(faults[0]) && MOST_WEBM > 0, faults.join(' | '));
  check('a sparse 3 GB webm is reported without reading it', ms < 2000, ms + ' ms');
  fs.rmSync(root, { recursive: true, force: true });
}
{ /* 14: symlinks are a named fault, not a crash */
  const c = clip('big-bunny', 30);
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-target-'));
  fs.writeFileSync(path.join(elsewhere, 'real.webm'), c.files['big-bunny.webm']);
  const root = scratch({ 'big-bunny.mp4': c.files['big-bunny.mp4'] }, [c.row]);
  const dir = path.join(root, 'instances', 'x', 'ui', 'tune-it-out', 'clips');
  fs.symlinkSync(path.join(elsewhere, 'real.webm'), path.join(dir, 'big-bunny.webm'));
  red('a symlink to a real file', root, /big-bunny\.webm.*is a symlink, not a regular file/);
  const root2 = scratch(c.files, [c.row]);
  fs.symlinkSync(path.join(elsewhere, 'gone.srt'), path.join(root2, 'instances', 'x', 'ui', 'tune-it-out', 'clips', 'dangling.srt'));
  red('a dangling symlink', root2, /dangling\.srt.*is a symlink, not a regular file/);
  fs.rmSync(elsewhere, { recursive: true, force: true });
}
{ /* 15: an uppercase extension is named as such */
  const c = clip('big-bunny', 30);
  for (const ext of ['WEBM', 'MP4', 'SRT']) {
    red(`a .${ext} file`, scratch({ ...c.files, ['extra.' + ext]: 'x' }, [c.row]), new RegExp(`extra\\.${ext}.*extension must be lowercase`));
  }
}
red('invalid JSON in the manifest', scratch({}, '{nope'), /clips\.json.*is not valid JSON/);
red('a manifest that is not a list', scratch({}, { key: 'a' }), /clips\.json.*is not a list/);
{
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', script, '--root'], { encoding: 'utf8' });
  check('--root with no value: exits 1 with a usage line', r.status === 1 && /usage/i.test(r.stderr) && !/\n\s+at /.test(r.stderr), 'exit ' + r.status + ' ' + r.stderr.split('\n')[0]);
}

console.log(`\n  clips: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-clips: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
