/**
 * The chip sounds' script (sounds/chip/make.mjs; docs/plans/2026-11-28-slog-forms-plan.md, Task 5): it is deterministic, so what it writes is
 * byte for byte what is committed, the files are the format the slots expect, and the murmur loops without a click.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const chip = path.join(here, 'sounds', 'chip');
const NAMES = ['chip-murmur.wav', 'chip-laugh.wav', 'chip-cheer.wav', 'chip-boo.wav'];
const scratch: string[] = [];
const fresh = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'chip-')); scratch.push(d); return d; };
after(() => { for (const d of scratch) fs.rmSync(d, { recursive: true, force: true }); });
const run = (dir: string) => execFileSync(process.execPath, [path.join(chip, 'make.mjs'), dir]);
const pcmOf = (name: string) => { const b = fs.readFileSync(path.join(chip, name)); return new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length)); };

test('the script writes the four files, byte for byte the committed ones, and the same again on a second run', () => {
  const a = fresh();
  const b = fresh();
  run(a);
  run(b);
  for (const n of NAMES) {
    const made = fs.readFileSync(path.join(a, n));
    assert.ok(made.equals(fs.readFileSync(path.join(chip, n))), `${n} is not what make.mjs writes (run it and commit the files)`);
    assert.ok(made.equals(fs.readFileSync(path.join(b, n))), `${n} differs between two runs`);
  }
});

test('every file is a mono 22,050 Hz 16-bit WAV, small, with a header that tells its own length', () => {
  for (const n of NAMES) {
    const b = fs.readFileSync(path.join(chip, n));
    assert.deepEqual([b.toString('latin1', 0, 4), b.toString('latin1', 8, 12), b.toString('latin1', 36, 40)], ['RIFF', 'WAVE', 'data'], n);
    assert.deepEqual([b.readUInt16LE(20), b.readUInt16LE(22), b.readUInt32LE(24), b.readUInt16LE(34)], [1, 1, 22050, 16], n);
    assert.equal(b.readUInt32LE(40), b.length - 44, n);
    assert.ok(b.length < 100 * 1024, `${n} is ${b.length} bytes`);
  }
});

test('the murmur is two seconds, and its last sample runs into its first as the noise runs on', () => {
  const pcm = pcmOf('chip-murmur.wav');
  assert.equal(pcm.length, 2 * 22050);
  let step = 0;
  for (let i = 1; i < pcm.length; i++) step = Math.max(step, Math.abs(pcm[i]! - pcm[i - 1]!));
  assert.ok(Math.abs(pcm[0]! - pcm[pcm.length - 1]!) <= step, 'the loop\'s ends do not meet');
});

test('the sad trombone is 1.4 s, the bench\'s 1.2 s fall and a short tail, and is not silent', () => {
  const pcm = pcmOf('chip-boo.wav');
  assert.ok(Math.abs(pcm.length / 22050 - 1.4) < 0.01);
  assert.ok(Math.max(...pcm) > 8000);
});

const crossings = (pcm: Int16Array, from: number, to: number) => {
  let n = 0;
  for (let i = Math.round(from * 22050) + 1; i < Math.round(to * 22050); i++) if ((pcm[i - 1]! < 0) !== (pcm[i]! < 0)) n++;
  return n / (to - from);
};

test('the sad trombone falls: its zero crossings are fewer near the end than near the start', () => {
  const pcm = pcmOf('chip-boo.wav');
  const start = crossings(pcm, 0.2, 0.4);
  const end = crossings(pcm, 0.9, 1.1);
  assert.ok(end < 0.8 * start, `${end} crossings a second late against ${start} early`);
});

test('the murmur, the laugh and the cheer are not silent', () => {
  for (const n of ['chip-murmur.wav', 'chip-laugh.wav', 'chip-cheer.wav']) assert.ok(Math.max(...pcmOf(n)) > 1000, n);
});
