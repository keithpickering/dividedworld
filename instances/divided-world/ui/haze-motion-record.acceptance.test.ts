/**
 * Acceptance, Task 2: the loops baked in both codecs (docs/plans/2026-12-11-haze-vp9-plan.md). Reads the repository's own instance.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadRoot, motionFaults } from '../../../tools/check-haze-motion.mjs';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const dir = fileURLToPath(new URL('./haze-motion/', import.meta.url));
const record = JSON.parse(fs.readFileSync(dir + 'manifest.json', 'utf8'));

test('the repository\'s own instance has no motion fault', () => {
  const loaded = loadRoot(root);
  assert.ok(loaded.length > 0);
  assert.ok(Array.isArray(record.wide.sources) && Array.isArray(record.narrow.sources), 'the record is in the sources shape the guard is clean over');
  assert.deepEqual(loaded.flatMap((args: any) => motionFaults(args)), []);
});

for (const [kind, av1, vp9] of [['wide', 'av01.0.08M.08', 'vp09.00.50.08'], ['narrow', 'av01.0.04M.08', 'vp09.00.30.08']] as const) {
  test(`the ${kind} loop has sources av1 then vp9, their files present, and their codec strings`, () => {
    const sources = record[kind].sources;
    assert.ok(Array.isArray(sources), 'sources is a list');
    assert.deepEqual(sources.map((s: any) => s.name), ['av1', 'vp9']);
    assert.deepEqual(sources.map((s: any) => s.file), [`${kind}.av1.webm`, `${kind}.vp9.webm`]);
    assert.deepEqual(sources.map((s: any) => s.codec), [av1, vp9]);
    for (const s of sources) assert.ok(fs.existsSync(dir + s.file), `${s.file} is present`);
  });
}
