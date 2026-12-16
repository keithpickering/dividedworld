/**
 * The board's click (sounds/board/make.mjs; docs/plans/2026-12-16-board-click-plan.md, Task 3): the script is deterministic, so what it writes is byte for byte what
 * is committed; the file is the format the slot expects (9261 frames, mono, 44,100 Hz, 16 bits) and is the sound card's work (every sample a multiple of 1/127 of
 * full scale, each held for two); it is loud enough to hear and under clipping; and the instance names its slot, which is on the interface bus.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import './url-loader-stub.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const board = path.join(here, 'sounds', 'board');
const scratch: string[] = [];
const fresh = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'board-')); scratch.push(d); return d; };
after(() => { for (const d of scratch) fs.rmSync(d, { recursive: true, force: true }); });

const FILE = 'board-navigate.wav';
const committed = () => fs.readFileSync(path.join(board, FILE));
const samples = (b: Buffer): number[] => Array.from({ length: (b.length - 44) / 2 }, (_, i) => b.readInt16LE(44 + i * 2));

test('the script writes the committed bytes, the same on every run', () => {
  const a = fresh();
  const b = fresh();
  execFileSync(process.execPath, [path.join(board, 'make.mjs'), a]);
  execFileSync(process.execPath, [path.join(board, 'make.mjs'), b]);
  assert.deepEqual(fs.readdirSync(a), [FILE]);
  assert.ok(fs.readFileSync(path.join(a, FILE)).equals(committed()), `${FILE} is not what make.mjs writes (run it and commit the file)`);
  assert.ok(fs.readFileSync(path.join(b, FILE)).equals(committed()), `${FILE} differs between two runs`);
});

test('the file is 9261 frames of mono 16-bit PCM at 44,100 Hz', () => {
  const b = committed();
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  assert.equal(b.readUInt16LE(22), 1, 'channels');
  assert.equal(b.readUInt32LE(24), 44100, 'rate');
  assert.equal(b.readUInt16LE(34), 16, 'bits');
  assert.equal(b.readUInt32LE(40) / 2, 9261, 'frames');
});

test('every sample is a multiple of 1/127 of full scale, and each even sample is held for the next', () => {
  const s = samples(committed());
  s.forEach((v, i) => {
    const k = Math.round((v / 32767) * 127);
    assert.equal(v, Math.round((k / 127) * 32767), `sample ${i} (${v}) is not k/127 of full scale`);
  });
  for (let i = 0; i + 1 < s.length; i += 2) assert.equal(s[i], s[i + 1], `samples ${i} and ${i + 1} differ`);
});

test('the peak is between half and 0.95 of full scale', () => {
  const peak = Math.max(...samples(committed()).map(Math.abs)) / 32767;
  assert.ok(peak >= 0.5 && peak <= 0.95, `peak ${peak}`);
});

test('the instance names the click\'s slot, on the interface bus', async () => {
  const src = fs.readFileSync(path.join(here, 'index.ts'), 'utf8');
  assert.match(src, /boardSounds:\s*\{\s*navigate:\s*'board\.navigate'\s*\}/, 'index.ts does not name board.navigate');
  const { sounds, BOARD_LEVEL } = await import('./sounds.ts');
  const slot = sounds.slots.find((s) => s.key === 'board.navigate');
  assert.ok(slot, 'no slot board.navigate');
  assert.equal(slot.bus, 'interface');
  assert.equal(slot.caption, 'Page click');
  assert.equal(slot.captionKind, 'incidental');
  assert.equal(slot.ink, '');
  assert.equal(slot.gain, BOARD_LEVEL);
  assert.equal(slot.src, 'vite-url:./sounds/board/board-navigate.wav');
});
