/** The edit's command: `--length` reads only the takes' notes, so it can be printed before the pictures and sounds are kept. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const edit = (args: string[]) => spawnSync(process.execPath, ['tools/deck/edit.mjs', ...args], { encoding: 'utf8' });

test('--length prints the deck\'s length from the takes\' notes alone', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'deck-edit-'));
  try {
    writeFileSync(path.join(dir, 'sheet.json'), JSON.stringify([{ id: 'a' }, { id: 'end' }]));
    writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ frames: 600, length: 10 }));
    writeFileSync(path.join(dir, 'end.json'), JSON.stringify({ frames: 241, length: 241 / 60 }));
    const r = edit(['--length', '--sheet', path.join(dir, 'sheet.json'), '--takes', dir]);
    assert.equal(r.stderr, '');
    assert.equal(r.stdout.trim(), '0:14.02');
    assert.equal(r.status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--length names a segment with no note', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'deck-edit-'));
  try {
    writeFileSync(path.join(dir, 'sheet.json'), JSON.stringify([{ id: 'a' }, { id: 'missing-take' }]));
    writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ frames: 60 }));
    const r = edit(['--length', '--sheet', path.join(dir, 'sheet.json'), '--takes', dir]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing-take/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--music with no file after it is refused, not ignored', () => {
  const r = edit(['--music']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--music needs a file/u);
});
