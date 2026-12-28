// The saved meetings (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2): each holds what a meeting is shown and nothing private, and the four real ones are all here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIGEST_PARTS } from '../../../engine/system/digest.ts';
import { boardFacts, situations } from './situations.ts';

const REAL = ['silent-board', 'curtained-post', 'belt-and-merge', 'fangames-last-days'];
/** A key that would name an owner, an account, a class or a reactor. A character's own `name` and a play's `by` (the name the board shows) are public. */
const PRIVATE = /^(owner|owned_?by|account|account_?id|user|user_?id|player|player_?id|email|class|class_?key|class_?name|reactor|reactors|reacted_?by|who)$/i;

function keysOf(value: unknown, path: string, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v, i) => keysOf(v, `${path}[${i}]`, out));
  else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (PRIVATE.test(k)) out.push(`${path}.${k}`);
      keysOf(v, `${path}.${k}`, out);
    }
  }
  return out;
}

test('the four real meetings are here, each with every part of the digest', () => {
  assert.deepEqual(situations.filter((s) => s.source === 'real').map((s) => s.key), REAL);
  for (const s of situations) {
    for (const part of DIGEST_PARTS) assert.ok(s.digest[part.key], `${s.key}: no digest part ${part.key}`);
    assert.equal(s.offices[s.boss], 'boss', `${s.key}: its Boss holds the chair`);
    assert.ok(s.characters.length > 0, `${s.key}: characters`);
    assert.ok(Date.parse(s.since) < Date.parse(s.slot), `${s.key}: its window`);
  }
});

test('no saved meeting and no board fact holds a key that would name an owner, a class or a reactor', () => {
  assert.ok(situations.length > 0);
  assert.deepEqual(keysOf(situations, 'situations'), []);
  assert.deepEqual(keysOf(boardFacts, 'boardFacts'), []);
  // The walk itself sees one.
  assert.deepEqual(keysOf({ a: [{ owner: 'x' }] }, 'p'), ['p.a[0].owner']);
});

test('a character is its id, name, staff mark and pronouns, and nothing more', () => {
  assert.ok(situations.length > 0);
  for (const s of situations) for (const c of s.characters) assert.deepEqual(Object.keys(c).sort(), ['id', 'name', 'pronouns', 'staff'], `${s.key}: ${c.name}`);
});

test('the board facts hold a machine, the conferred groups, every Boss\'s career and the boards a pitch may name', () => {
  assert.ok(boardFacts.machine.length > 0, 'machine');
  assert.ok(boardFacts.conferred.length > 0, 'conferred');
  assert.ok(boardFacts.pitchBoards.length > 0, 'pitchBoards');
  assert.deepEqual(Object.keys(boardFacts.careers).sort(), ['coolguy', 'fangame', 'ontopic', 'quality-control']);
});
