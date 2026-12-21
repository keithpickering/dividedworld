/**
 * AdFlock's sounds (sounds/adflock/make.mjs, beside which check-sounds.mjs allows no test; docs/plans/2026-12-19-adflock-toys-plan.md, Task 4): the script is deterministic, so what it writes is byte for byte what is
 * committed; each file is mono 16-bit PCM at 44,100 Hz and about as long as the plan says; each is the sound card's work (every sample a multiple of 1/127 of full scale,
 * each held for two); each is loud enough to hear and under clipping; and the bench (docs/research/2026-12-19-adflock-toys/bench.html) carries the very synthesis the
 * script runs, so the values the owner tunes there are the values written here.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, 'sounds', 'adflock');
const bench = path.join(here, '..', '..', '..', 'docs', 'research', '2026-12-19-adflock-toys', 'bench.html');
const scratch: string[] = [];
const fresh = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'adflock-')); scratch.push(d); return d; };
after(() => { for (const d of scratch) fs.rmSync(d, { recursive: true, force: true }); });

/** Each file and the seconds the plan gives it, with the room around it. */
const FILES: ReadonlyArray<readonly [string, number, number]> = [
  ['adflock-chord.wav', 1.2, 1.4],
  ['adflock-ding.wav', 0.9, 1.1],
  ['adflock-chimes.wav', 0.95, 1.05],
  ['adflock-error.wav', 0.5, 0.7],
  ['adflock-squeak.wav', 0.1, 0.3],
  ['adflock-growl.wav', 0.5, 0.7],
  ['adflock-stomp-loop.wav', 0.45, 0.55],
  ['adflock-whoosh.wav', 0.4, 0.6],
  ['adflock-blip.wav', 0.05, 0.07],
  ['adflock-bonk.wav', 0.1, 0.4],
  ['adflock-whiff.wav', 0.1, 0.4],
  ['adflock-fanfare.wav', 0.7, 0.9],
  ['adflock-wahwah.wav', 0.8, 1.0],
];
const NAMES = FILES.map(([n]) => n);
const committed = (f: string) => fs.readFileSync(path.join(dir, f));
const samples = (b: Buffer): number[] => Array.from({ length: (b.length - 44) / 2 }, (_, i) => b.readInt16LE(44 + i * 2));

test('the script writes exactly the committed files, the same bytes on every run', () => {
  const a = fresh();
  const b = fresh();
  execFileSync(process.execPath, [path.join(dir, 'make.mjs'), a]);
  execFileSync(process.execPath, [path.join(dir, 'make.mjs'), b]);
  assert.deepEqual(fs.readdirSync(a).sort(), [...NAMES].sort());
  for (const f of NAMES) {
    assert.ok(fs.readFileSync(path.join(a, f)).equals(committed(f)), `${f} is not what make.mjs writes (run it and commit the file)`);
    assert.ok(fs.readFileSync(path.join(b, f)).equals(committed(f)), `${f} differs between two runs`);
  }
});

for (const [f, lo, hi] of FILES) {
  test(`${f} is mono 16-bit PCM at 44,100 Hz, ${lo} to ${hi} s long`, () => {
    const b = committed(f);
    assert.equal(b.toString('ascii', 0, 4), 'RIFF');
    assert.equal(b.readUInt16LE(22), 1, 'channels');
    assert.equal(b.readUInt32LE(24), 44100, 'rate');
    assert.equal(b.readUInt16LE(34), 16, 'bits');
    const seconds = b.readUInt32LE(40) / 2 / 44100;
    assert.ok(seconds >= lo && seconds <= hi, `${f} is ${seconds} s`);
  });

  test(`${f}: every sample is a multiple of 1/127 of full scale, each held for two, and the peak is audible and unclipped`, () => {
    const s = samples(committed(f));
    s.forEach((v, i) => {
      const k = Math.round((v / 32767) * 127);
      assert.equal(v, Math.round((k / 127) * 32767), `sample ${i} (${v}) is not k/127 of full scale`);
    });
    for (let i = 0; i + 1 < s.length; i += 2) assert.equal(s[i], s[i + 1], `samples ${i} and ${i + 1} differ`);
    const peak = Math.max(...s.map(Math.abs)) / 32767;
    assert.ok(peak >= 0.5 && peak <= 0.95, `peak ${peak}`);
  });
}

test('the stomp loop wraps without a step: it starts and ends in silence', () => {
  const s = samples(committed('adflock-stomp-loop.wav'));
  assert.ok(Math.abs(s[0]!) <= 400 && Math.abs(s[s.length - 1]!) <= 400, `ends ${s[0]} and ${s[s.length - 1]}`);
  const tail = s.slice(-441).map(Math.abs);
  assert.ok(Math.max(...tail) <= 600, 'the last 10 ms is not quiet');
});

test('the bench carries make.mjs\'s synthesis, character for character', () => {
  const take = (file: string) => {
    const t = fs.readFileSync(file, 'utf8');
    const a = t.indexOf('// ---- synthesis begins');
    const b = t.indexOf('// ---- synthesis ends');
    assert.ok(a >= 0 && b > a, `${file} has no synthesis markers`);
    return t.slice(a, b);
  };
  assert.equal(take(bench), take(path.join(dir, 'make.mjs')));
});
