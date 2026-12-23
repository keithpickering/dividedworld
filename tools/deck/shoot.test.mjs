/** shoot.mjs's checks, which need no browser (docs/plans/2026-12-21-effects-deck-plan.md, Task 10): the ids the run sheet holds, the segment module's shape, and the note a take writes. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { openDeck } from './stage.mjs';
import { thrownObject } from './thrown.mjs';
import { checkNote, checkTake, clearTake, findSegment, loadTake, missingModules, PROOF, stageOf } from './shoot.mjs';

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

test('clearTake removes a take\'s note, sound, film and stills, and leaves every other take\'s files alone', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'shoot-clear-'));
  try {
    mkdirSync(path.join(dir, 'stills'));
    const mine = ['02-kick-me.json', '02-kick-me.wav', '02-kick-me.mp4', '02-kick-me.without-clip.wav', 'stills/02-kick-me-1.png', 'stills/02-kick-me-2.png', 'stills/02-kick-me-12.png'];
    const others = ['02-kick-me-extra.json', '02-kick-me-extra.wav', 'stills/02-kick-me-extra-1.png', 'stills/02-kick-me-x.png', '03-kick-me.json', '01-whoops.json', '01-whoops.wav', '01-whoops.mp4', 'stills/01-whoops-1.png', 'stills/02-kick-me.txt', 'proof.without-clip.wav'];
    for (const f of [...mine, ...others]) writeFileSync(path.join(dir, f), 'x');
    clearTake('02-kick-me', dir);
    for (const f of mine) assert.equal(existsSync(path.join(dir, f)), false, `${f} was removed`);
    for (const f of others) assert.equal(existsSync(path.join(dir, f)), true, `${f} was left`);
    assert.doesNotThrow(() => clearTake('02-kick-me', dir), 'clearing a take with nothing to clear is fine');
    assert.doesNotThrow(() => clearTake('x', path.join(dir, 'nowhere')), 'and so is a directory that is not there');
    assert.ok(readdirSync(dir).length > 0);
    clearTake('proof', dir);
    assert.equal(existsSync(path.join(dir, 'proof.without-clip.wav')), false, "the proof's scratch render, proof.without-clip.wav, is the proof's and goes with it");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('thrownObject asks the engine wherever the shooter is run from, not only at the repository root', () => {
  const here = process.cwd();
  const away = mkdtempSync(path.join(tmpdir(), 'thrown-cwd-'));
  try {
    process.chdir(away);
    assert.match(thrownObject('play-1'), /^(chair|can|ladder|extinguisher)$/);
  } finally { process.chdir(here); rmSync(away, { recursive: true, force: true }); }
});

test('openDeck closes the camera it opened when the stage never draws, and rethrows', async () => {
  let closed = 0;
  const cam = { until: async () => { throw new Error('the deck stage was never drawn'); }, evaluate: async () => {}, close: async () => { closed++; } };
  await assert.rejects(openDeck({ look: 'x', seed: 's', open: async () => /** @type {any} */ (cam) }), /never drawn/);
  assert.equal(closed, 1, 'the camera was closed once');
});

test("a take's `chance` seeds the screens' own dice: openDeck puts it on the stage's address as `seed`, and leaves it off when not given", async () => {
  const urls = [];
  const cam = { until: async () => { throw new Error('stop'); }, evaluate: async () => {}, close: async () => {} };
  const open = async (/** @type {{ url: string }} */ o) => { urls.push(o.url); return /** @type {any} */ (cam); };
  await assert.rejects(openDeck({ look: 'x', seed: 's', chance: 'tune-it-out-278277', open }));
  await assert.rejects(openDeck({ look: 'x', seed: 's', open }));
  assert.equal(new URL(urls[0]).searchParams.get('seed'), 'tune-it-out-278277');
  assert.equal(new URL(urls[1]).searchParams.has('seed'), false, 'no chance, no seed: the build keeps its own');
});

test("an entry on the snapshot opens the stage there, under the module's own `stage`; its `looks` are not part of the address", () => {
  const entry = { id: '01-x', look: 'house', mode: 'dark', seat: 'accountant', world: 'snapshot', looks: { one: { look: 'midnight' } } };
  assert.deepEqual(stageOf(entry, {}), { look: 'house', mode: 'dark', as: 'accountant', world: 'snapshot' });
  assert.deepEqual(stageOf(entry, { stage: { as: 'author:Johnny' } }), { look: 'house', mode: 'dark', as: 'author:Johnny', world: 'snapshot' });
  assert.equal('world' in stageOf({ id: '02-y', look: 'hot-rod', seat: 'roboto' }, {}), false, 'an entry on the sample says no world');
});

test('a world that is not the snapshot is refused, naming the segment and the word', () => {
  for (const [entry, mod] of [[{ id: '01-x', look: 'house', world: 'sample' }, {}], [{ id: '01-x', look: 'house' }, { stage: { world: 'snapshot2' } }]]) {
    assert.match(thrown(() => stageOf(entry, mod)), /01-x.*"(sample|snapshot2)"/);
  }
});
