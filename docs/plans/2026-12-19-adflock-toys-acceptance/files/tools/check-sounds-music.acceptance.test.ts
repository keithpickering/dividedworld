/**
 * Acceptance tests for a sounds folder that may hold music (Task 2): `soundsFaults(root)` over scratch roots, one instance each,
 * whose `ui/sounds/` holds a `music/` folder of MP3s up to 1 MiB, and what it still refuses.
 * Boundary: tools/check-sounds.mjs.
 *
 * A case that expects a fault first checks that the same folder, made right, has none: a fault is then the case's own.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { soundsFaults } from './check-sounds.mjs';

const mp3 = (size: number): Buffer => Buffer.concat([Buffer.from('ID3'), Buffer.alloc(size - 3)]);
const wav = (): Buffer => Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt '), Buffer.alloc(16)]);
const sha = (data: Buffer): string => crypto.createHash('sha256').update(data).digest('hex');
const entry = (file: string, data: Buffer) => ({ file, source: 'https://example.org/' + file, license: 'CC0', maker: 'A Maker', lufs: -20.5, peak: -3.2, sha256: sha(data) });

/** A scratch root with one instance whose sounds folder holds `files` (null: a folder) and lists `listed` (default: every file present). */
function scratch(files: Record<string, Buffer | null>, listed?: string[], extraRows: string[] = []): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-'));
  const dir = path.join(root, 'instances', 'x', 'ui', 'sounds');
  fs.mkdirSync(dir, { recursive: true });
  const rows: ReturnType<typeof entry>[] = [];
  for (const [name, data] of Object.entries(files)) {
    if (data === null) { fs.mkdirSync(path.join(dir, name), { recursive: true }); continue; }
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), data);
    if ((listed ?? Object.keys(files)).includes(name)) rows.push(entry(name, data));
  }
  for (const f of extraRows) rows.push(entry(f, mp3(16)));
  fs.writeFileSync(path.join(dir, 'sounds.json'), JSON.stringify(rows));
  return root;
}
const faultsOf = (root: string): string[] => {
  try { return soundsFaults(root); } finally { fs.rmSync(root, { recursive: true, force: true }); }
};
/** The folder made right: a listed music/a.mp3 of 900 KB. */
const control = (): string[] => faultsOf(scratch({ 'music/a.mp3': mp3(900 * 1024) }));
const names = (faults: string[], what: string): boolean => faults.some((f) => f.includes(what));

test('music/a.mp3 of 900 KB, listed, is no fault', () => {
  assert.deepEqual(control(), []);
});

test('music/a.mp3 of 1,048,576 bytes, listed, is no fault', () => {
  assert.deepEqual(faultsOf(scratch({ 'music/a.mp3': mp3(1_048_576) })), []);
});

test('music/a.mp3 of 1,048,577 bytes is a fault that names it', () => {
  assert.deepEqual(control(), []);
  const faults = faultsOf(scratch({ 'music/a.mp3': mp3(1_048_577) }));
  assert.ok(names(faults, 'music/a.mp3'), faults.join(' | ') || 'no fault');
});

test('[holds] a top-level b.mp3 of 400 KB, listed, is a fault that names it', () => {
  const faults = faultsOf(scratch({ 'b.mp3': mp3(400 * 1024) }));
  assert.ok(names(faults, 'b.mp3'), faults.join(' | ') || 'no fault');
});

test('music/a.mp3 that is not listed is a fault that names it', () => {
  assert.deepEqual(control(), []);
  const faults = faultsOf(scratch({ 'music/a.mp3': mp3(900 * 1024) }, []));
  assert.ok(names(faults, 'music/a.mp3'), faults.join(' | ') || 'no fault');
});

test('a row for music/a.mp3 with no such file is a fault that names it', () => {
  assert.deepEqual(control(), []);
  const faults = faultsOf(scratch({ 'music/b.mp3': mp3(900 * 1024) }, undefined, ['music/a.mp3']));
  assert.ok(names(faults, 'music/a.mp3'), faults.join(' | ') || 'no fault');
});

test('music/a.wav, listed, is a fault that names it', () => {
  assert.deepEqual(control(), []);
  const faults = faultsOf(scratch({ 'music/a.wav': wav() }));
  assert.ok(names(faults, 'music/a.wav'), faults.join(' | ') || 'no fault');
});

test('music/make.mjs beside a listed music/a.mp3 is a fault that names it', () => {
  assert.deepEqual(control(), []);
  const faults = faultsOf(scratch({ 'music/a.mp3': mp3(900 * 1024), 'music/make.mjs': Buffer.from('// makes files\n') }, ['music/a.mp3']));
  assert.ok(names(faults, 'music/make.mjs'), faults.join(' | ') || 'no fault');
});

test('a folder music/sub beside a listed music/a.mp3 is a fault that names it', () => {
  assert.deepEqual(control(), []);
  const faults = faultsOf(scratch({ 'music/a.mp3': mp3(900 * 1024), 'music/sub': null }, ['music/a.mp3']));
  assert.ok(names(faults, 'music/sub'), faults.join(' | ') || 'no fault');
});

test('music/a.mp3 that starts with four zero bytes, listed, is a fault that names it', () => {
  assert.deepEqual(control(), []);
  const faults = faultsOf(scratch({ 'music/a.mp3': Buffer.alloc(900 * 1024) }));
  assert.ok(names(faults, 'music/a.mp3'), faults.join(' | ') || 'no fault');
});

test('[holds] a generated folder chip/ with make.mjs and a listed RIFF chip/x.wav has no fault', () => {
  assert.deepEqual(faultsOf(scratch({ 'chip/make.mjs': Buffer.from('// makes files\n'), 'chip/x.wav': wav() }, ['chip/x.wav'])), []);
});
