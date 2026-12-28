/**
 * Tests for the guard in tools/check-sounds.mjs.
 *
 *   node tools/test-sounds.mjs
 *
 * The guard fails an instance's ui/sounds/ folder that holds an .mp3 with no manifest entry, an entry
 * with no file, an entry with a blank or missing source, license or maker, two entries for one file, a
 * file over 300 KB, or a file that is not an MP3 (docs/plans/2026-11-11-laugh-track-plan.md, Task 6), and
 * a `music/` subfolder (MP3s up to 1 MiB, listed, nothing else in it; docs/plans/2026-12-19-adflock-toys-plan.md, Task 2), a generated subfolder (a make.mjs and the WAVs it writes) that holds anything else, a WAV with no entry, over 300 KB or with no RIFF/WAVE header, and an entry whose lufs, peak or sha256 is missing, mistyped or not the file's (docs/plans/2026-11-12-laugh-track-band-plan.md, Task 2).
 * This reads no file in the repository: each case writes a repository-shaped scratch folder in
 * os.tmpdir() and runs the check's function over it, and once the command, whose exit code is what
 * the build reads.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { soundsFaults } from './check-sounds.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-sounds.mjs');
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

const ID3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(13)]);
const SYNC = Buffer.concat([Buffer.from([0xff, 0xfb]), Buffer.alloc(14)]);
const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt '), Buffer.alloc(16)]);
const MAKE = Buffer.from('// makes the files\n');
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
/** A manifest entry whose measurement is true to `data`, the bytes the file holds (ID3 unless said). */
const entry = (file, over = {}, data = ID3) => ({
  file,
  source: 'https://example.org/' + file,
  license: 'CC0',
  maker: 'A Maker',
  lufs: -20.5,
  peak: -3.2,
  sha256: sha(data),
  ...over,
});

/** A scratch repository with one instance whose sounds folder holds `files` and whose manifest is `manifest`. */
function scratch(files, manifest) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sounds-'));
  const dir = path.join(root, 'instances', 'x', 'ui', 'sounds');
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, data] of Object.entries(files)) {
    if (data === null) fs.mkdirSync(path.join(dir, name), { recursive: true });
    else {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), data);
    }
  }
  if (manifest !== undefined) fs.writeFileSync(path.join(dir, 'sounds.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
  return root;
}

function red(name, root, predicate) {
  try {
    let faults;
    try {
      faults = soundsFaults(root);
    } catch (e) {
      faults = ['threw ' + e.code];
    }
    check(name + ': refused with its predicate', faults.some((f) => predicate.test(f)), faults.length ? faults.join(' | ') : 'no fault');
    const run = spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' });
    check(name + ': the command exits 1', run.status === 1, 'exit ' + run.status);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function green(name, root) {
  try {
    const faults = soundsFaults(root);
    check(name + ': no fault', faults.length === 0, faults.join(' | '));
    const run = spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' });
    check(name + ': the command exits 0', run.status === 0, 'exit ' + run.status);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

red('an entry with no lufs', scratch({ 'a.mp3': ID3 }, [(() => { const e = entry('a.mp3'); delete e.lufs; return e; })()]), /a\.mp3.*lufs is not a finite number/);
red('an entry whose peak is a string', scratch({ 'a.mp3': ID3 }, [entry('a.mp3', { peak: '-3.2' })]), /a\.mp3.*peak is not a finite number/);
red('an entry whose lufs is above 0', scratch({ 'a.mp3': ID3 }, [entry('a.mp3', { lufs: 0.5 })]), /a\.mp3.*lufs is above 0/);
red('an entry whose lufs is not finite', scratch({ 'a.mp3': ID3 }, [entry('a.mp3', { lufs: null })]), /a\.mp3.*lufs is not a finite number/);
red('an entry whose sha256 is another file\'s', scratch({ 'a.mp3': SYNC }, [entry('a.mp3')]), /a\.mp3.*sha256 is not the file's.*node tools\/measure-sounds\.mjs/);
red('an entry with no sha256', scratch({ 'a.mp3': ID3 }, [(() => { const e = entry('a.mp3'); delete e.sha256; return e; })()]), /a\.mp3.*sha256 is missing.*node tools\/measure-sounds\.mjs/);
red('an mp3 with no manifest entry', scratch({ 'a.mp3': ID3 }, []), /a\.mp3.*has no manifest entry/);
red('an mp3 with no manifest at all', scratch({ 'a.mp3': ID3 }), /a\.mp3.*has no manifest entry/);
red('an entry with no file', scratch({}, [entry('gone.mp3')]), /gone\.mp3.*names no file in the folder/);
for (const field of ['source', 'license', 'maker']) {
  red(`a blank ${field}`, scratch({ 'a.mp3': ID3 }, [entry('a.mp3', { [field]: '  ' })]), new RegExp(`a\\.mp3.*${field} is blank or missing`));
  const e = entry('a.mp3');
  delete e[field];
  red(`a missing ${field}`, scratch({ 'a.mp3': ID3 }, [e]), new RegExp(`a\\.mp3.*${field} is blank or missing`));
}
red('two entries for one file', scratch({ 'a.mp3': ID3 }, [entry('a.mp3'), entry('a.mp3')]), /a\.mp3.*has two manifest entries/);
red('a file over 300 KB', scratch({ 'a.mp3': Buffer.concat([ID3, Buffer.alloc(300 * 1024)]) }, [entry('a.mp3')]), /a\.mp3.*is over 300 KB/);
red('a file that is not an MP3', scratch({ 'a.mp3': Buffer.from('RIFF....WAVEfmt ') }, [entry('a.mp3')]), /a\.mp3.*is not an MP3/);
red('a frame sync with the wrong top bits', scratch({ 'a.mp3': Buffer.from([0xff, 0x1b, 0, 0]) }, [entry('a.mp3')]), /a\.mp3.*is not an MP3/);
red('an empty file', scratch({ 'a.mp3': Buffer.alloc(0) }, [entry('a.mp3')]), /a\.mp3.*is not an MP3/);

/* A generated subfolder (a make.mjs and the WAVs it writes) is the one kind of folder ui/sounds/ may hold. */
red('a wav in a generated folder with no manifest entry', scratch({ 'chip/make.mjs': MAKE, 'chip/a.wav': WAV }, []), /chip\/a\.wav.*has no manifest entry/);
red('an entry for a wav that is not there', scratch({ 'chip/make.mjs': MAKE }, [entry('chip/a.wav', {}, WAV)]), /chip\/a\.wav.*names no file in the folder/);
red('a stray file in a generated folder', scratch({ 'chip/make.mjs': MAKE, 'chip/a.wav': WAV, 'chip/notes.txt': MAKE }, [entry('chip/a.wav', {}, WAV)]), /chip\/notes\.txt.*is not a \.wav file/);
red('an mp3 in a generated folder', scratch({ 'chip/make.mjs': MAKE, 'chip/a.mp3': ID3 }, [entry('chip/a.mp3')]), /chip\/a\.mp3.*is not a \.wav file/);
red('a folder with no make.mjs', scratch({ 'chip/a.wav': WAV }, [entry('chip/a.wav', {}, WAV)]), /chip.*has no make\.mjs/);
red('a folder inside a generated folder', scratch({ 'chip/make.mjs': MAKE, 'chip/deeper': null }, []), /chip\/deeper.*is not a regular file/);
red('a wav that is not a WAV', scratch({ 'chip/make.mjs': MAKE, 'chip/a.wav': ID3 }, [entry('chip/a.wav')]), /chip\/a\.wav.*is not a WAV/);
red('a wav over 300 KB', scratch({ 'chip/make.mjs': MAKE, 'chip/a.wav': Buffer.concat([WAV, Buffer.alloc(300 * 1024)]) }, [entry('chip/a.wav', {}, Buffer.concat([WAV, Buffer.alloc(300 * 1024)]))]), /chip\/a\.wav.*is over 300 KB/);
red('a wav whose sha256 is another file\'s', scratch({ 'chip/make.mjs': MAKE, 'chip/a.wav': WAV }, [entry('chip/a.wav')]), /chip\/a\.wav.*sha256 is not the file's/);
red('a directory named like a wav', scratch({ 'x.wav': null }, []), /x\.wav.*is not a regular file/);
{
  const root = scratch({ 'chip/make.mjs': null }, []);
  const faults = soundsFaults(root);
  check('a make.mjs that is a directory is reported once', faults.filter((f) => /make\.mjs/.test(f)).length === 1 && /make\.mjs.*is not a regular file/.test(faults.join('|')), faults.join(' | '));
  fs.rmSync(root, { recursive: true, force: true });
}
/* music/ is the one other subfolder: MP3s up to 1 MiB, listed as music/<name>.mp3, with no make.mjs. */
const MUSIC_MAX = 1024 * 1024;
const mp3Of = (size) => Buffer.concat([ID3, Buffer.alloc(size - ID3.length)]);
red('a music mp3 one byte over 1 MiB', scratch({ 'music/a.mp3': mp3Of(MUSIC_MAX + 1) }, [entry('music/a.mp3', {}, mp3Of(MUSIC_MAX + 1))]), /music\/a\.mp3.*is over 1 MiB/);
red('a wav in music/', scratch({ 'music/a.wav': WAV }, [entry('music/a.wav', {}, WAV)]), /music\/a\.wav.*is not an \.mp3 file/);
red('a make.mjs in music/', scratch({ 'music/make.mjs': MAKE }, []), /music\/make\.mjs.*is not an \.mp3 file/);
red('a folder inside music/', scratch({ 'music/deeper': null }, []), /music\/deeper.*is not a regular file/);
red('a music mp3 not in the manifest', scratch({ 'music/a.mp3': ID3 }, []), /music\/a\.mp3.*has no manifest entry/);
red('a manifest row for a music mp3 with no file', scratch({}, [entry('music/x.mp3')]), /music\/x\.mp3.*names no file in the folder/);
red('a music file that is not an MP3', scratch({ 'music/a.mp3': WAV }, [entry('music/a.mp3', {}, WAV)]), /music\/a\.mp3.*is not an MP3/);
red('a 400 KB mp3 at the top', scratch({ 'a.mp3': mp3Of(400 * 1024) }, [entry('a.mp3', {}, mp3Of(400 * 1024))]), /a\.mp3.*is over 300 KB/);
red('a wav in the sounds folder itself', scratch({ 'a.wav': WAV }, [entry('a.wav', {}, WAV)]), /a\.wav.*is not an MP3 file name/);

red('a wav file', scratch({ 'a.wav': Buffer.from('RIFF') }, []), /a\.wav.*is not an MP3 file name/);
red('an ogg file', scratch({ 'a.ogg': Buffer.from('OggS') }, []), /a\.ogg.*is not an MP3 file name/);
red('a backup of an mp3', scratch({ 'a.mp3.bak': ID3 }, []), /a\.mp3\.bak.*is not an MP3 file name/);
red('a directory named like an mp3', scratch({ 'd.mp3': null }, []), /d\.mp3.*is not a regular file/);
red('an AAC ADTS header', scratch({ 'a.mp3': Buffer.from([0xff, 0xf1, 0x50, 0x80]) }, [entry('a.mp3')]), /a\.mp3.*is not an MP3/);
red('a reserved MPEG version', scratch({ 'a.mp3': Buffer.from([0xff, 0xeb, 0x90, 0x00]) }, [entry('a.mp3')]), /a\.mp3.*is not an MP3/);
red('invalid JSON in the manifest', scratch({}, '{nope'), /sounds\.json.*is not valid JSON/);
red('a manifest that is not a list', scratch({}, { file: 'a.mp3' }), /sounds\.json.*is not a list/);
red('an entry with no file name', scratch({}, [{ source: 's', license: 'l', maker: 'm' }]), /sounds\.json.*an entry has no file name/);
{
  const run = spawnSync(process.execPath, [script, '--root'], { encoding: 'utf8' });
  check('--root with no value: exits 1 with a usage line', run.status === 1 && /usage/i.test(run.stderr) && !/\n\s+at /.test(run.stderr), 'exit ' + run.status + ' ' + run.stderr.split('\n')[0]);
}

green('a file of exactly 300 KB', scratch({ 'a.mp3': Buffer.concat([ID3, Buffer.alloc(300 * 1024 - ID3.length)]) }, [entry('a.mp3', {}, Buffer.concat([ID3, Buffer.alloc(300 * 1024 - ID3.length)]))]));
green('a generated folder with its make.mjs and a measured wav', scratch({ 'chip/make.mjs': MAKE, 'chip/a.wav': WAV, 'b.mp3': ID3 }, [entry('chip/a.wav', {}, WAV), entry('b.mp3')]));
green('a 900 KB music mp3, listed', scratch({ 'music/a.mp3': mp3Of(900 * 1024) }, [entry('music/a.mp3', {}, mp3Of(900 * 1024))]));
green('a music mp3 of exactly 1 MiB, listed', scratch({ 'music/a.mp3': mp3Of(MUSIC_MAX) }, [entry('music/a.mp3', {}, mp3Of(MUSIC_MAX))]));
green('an empty manifest in an empty folder', scratch({}, []));
green('a folder with one valid ID3 file', scratch({ 'a.mp3': ID3 }, [entry('a.mp3')]));
green('a folder with one valid frame-sync file', scratch({ 'a.mp3': SYNC }, [entry('a.mp3', {}, SYNC)]));
green('a repository with no instance', fs.mkdtempSync(path.join(os.tmpdir(), 'sounds-')));

console.log(`\n  sounds: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-sounds: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
