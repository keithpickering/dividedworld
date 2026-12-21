/** shoot.mjs's checks, which need no browser (docs/plans/2026-12-21-effects-deck-plan.md, Task 10): the ids the run sheet holds, the segment module's shape, and the note a take writes. */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkNote, checkTake, findSegment, loadTake, missingModules, PROOF } from './shoot.mjs';

const SHEET = [{ id: '01-whoops', card: 'whoops' }, { id: '02-kick-me', card: 'kick-me' }, { id: 'pile-up', cards: ['graffiti'], alternates: [] }, { id: 'end' }];
/** The message of what `fn` throws, or null. @param {() => unknown} fn */
const thrown = (fn) => { try { fn(); } catch (e) { return String(/** @type {Error} */ (e).message); } return null; };

test('a segment id the run sheet does not hold is refused, naming it', () => {
  const said = thrown(() => findSegment(SHEET, '99-nothing'));
  assert.ok(said !== null, 'it was refused');
  assert.match(said, /99-nothing/);
});

test('a segment of the sheet is found, and `proof` is the one id accepted that the sheet does not hold', () => {
  assert.equal(findSegment(SHEET, '02-kick-me').card, 'kick-me');
  assert.equal(findSegment(SHEET, 'end').id, 'end');
  assert.equal(findSegment(SHEET, PROOF).id, PROOF);
});

test('a segment module that does not export `take` is refused, naming the file', () => {
  const said = thrown(() => checkTake('tools/deck/segments/01-whoops.mjs', { stage: {} }));
  assert.ok(said !== null, 'it was refused');
  assert.match(said, /tools\/deck\/segments\/01-whoops\.mjs/);
  assert.ok(thrown(() => checkTake('x.mjs', { take: 'nope' })) !== null, 'a `take` that is not a function is refused too');
  assert.equal(thrown(() => checkTake('x.mjs', { take: async () => {} })), null);
});

test('loadTake imports the module of the id and refuses a missing file and a module with no `take`, naming the file', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'shoot-test-'));
  try {
    writeFileSync(path.join(dir, 'a.mjs'), 'export async function take() {}\n');
    writeFileSync(path.join(dir, 'b.mjs'), 'export const stage = {};\n');
    assert.equal(typeof (await loadTake('a', dir)).take, 'function');
    await assert.rejects(loadTake('b', dir), (/** @type {Error} */ e) => e.message.includes(path.join(dir, 'b.mjs')));
    await assert.rejects(loadTake('c', dir), (/** @type {Error} */ e) => e.message.includes(path.join(dir, 'c.mjs')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the segments without a module are listed, in the sheet\'s order, for `--all` to refuse naming them all', () => {
  assert.deepEqual(missingModules(SHEET, (id) => id === '02-kick-me'), ['01-whoops', 'pile-up', 'end']);
  assert.deepEqual(missingModules(SHEET, () => true), []);
});

test('a note must hold its frame count, a 60 fps rate and a length that agrees; the pile-up\'s must name the alternates it used', () => {
  const note = { frames: 120, fps: 60, length: 2 };
  assert.equal(thrown(() => checkNote({ id: '01-whoops' }, note)), null);
  assert.match(thrown(() => checkNote({ id: '01-whoops' }, { ...note, frames: 0 })), /frames/);
  assert.match(thrown(() => checkNote({ id: '01-whoops' }, { ...note, fps: 30 })), /fps/);
  assert.match(thrown(() => checkNote({ id: '01-whoops' }, { ...note, length: 3 })), /length/);
  assert.match(thrown(() => checkNote({ id: 'pile-up' }, note)), /alternates/);
  assert.equal(thrown(() => checkNote({ id: 'pile-up' }, { ...note, alternates: [] })), null);
});
