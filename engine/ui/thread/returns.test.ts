/** `returnsOf`: a person's last read and the Acts heard live since, put together (the re-debut plan, Task 2; the rules are Task 1's). */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { returnsOf, type Adoption, type HeardAct, type ReadBasis } from './returns.ts';

const at = (minute: number) => `2026-12-21T10:${String(minute).padStart(2, '0')}:00Z`;
const adoption = (minute: number): Adoption => ({ act: `adoption-${minute}`, at: at(minute) });
const said = (minute: number, kind: HeardAct['kind'] = 'post', id = `${kind}-${minute}`): HeardAct => ({ id, kind, createdAt: at(minute) });
const read = (over: Partial<ReadBasis> = {}): ReadBasis => ({ returns: [], returning: false, entered: true, adoptions: [], ...over });
const waiting = read({ returning: true, adoptions: [adoption(10)] });

describe('returnsOf', () => {
  test('with nothing heard it says what the read said', () => {
    assert.deepEqual(returnsOf(waiting, [], []), { returns: [], returning: true });
    assert.deepEqual(returnsOf(read({ returns: ['a'] }), [], []), { returns: ['a'], returning: false });
  });

  test('the first post or spin after the adoption the read waits on is the return, and a later one is not', () => {
    for (const kind of ['post', 'spin'] as const) assert.deepEqual(returnsOf(waiting, [], [said(12), said(11, kind)]), { returns: [`${kind}-11`], returning: false });
  });

  test('an Act no later than the adoption is no return', () => {
    assert.deepEqual(returnsOf(waiting, [], [said(9), said(10)]), { returns: [], returning: true });
  });

  test('a read that is not waiting has its adoptions done, whatever is heard', () => {
    assert.deepEqual(returnsOf(read({ returns: ['a'], adoptions: [adoption(10)] }), [], [said(11)]), { returns: ['a'], returning: false });
  });

  test('a return the read already holds is held once', () => {
    assert.deepEqual(returnsOf(read({ returns: ['post-11'], returning: true, adoptions: [adoption(10)] }), [], [said(11)]), { returns: ['post-11'], returning: false });
  });

  test('an unmask or an announced Turn ends the waiting and is no return', () => {
    for (const kind of ['unmask', 'announce'] as const) assert.deepEqual(returnsOf(waiting, [], [said(11, kind), said(12)]), { returns: [], returning: false });
  });

  test('two Acts of one time are ordered by id', () => {
    assert.deepEqual(returnsOf(waiting, [], [said(11, 'post', 'b'), said(11, 'post', 'a')]).returns, ['a']);
  });

  test('a heard adoption makes a character that had entered return: by the read, or by an Act heard before it', () => {
    assert.deepEqual(returnsOf(read(), [adoption(10)], []), { returns: [], returning: true });
    assert.deepEqual(returnsOf(read(), [adoption(10)], [said(11)]), { returns: ['post-11'], returning: false });
    assert.deepEqual(returnsOf(read({ entered: false }), [adoption(10)], [said(5), said(11)]), { returns: ['post-11'], returning: false });
  });

  test('an Act of the same moment as a heard adoption is no return of it, and is one the character had entered by', () => {
    assert.deepEqual(returnsOf(read({ entered: false }), [adoption(10)], [said(10), said(11)]), { returns: ['post-11'], returning: false });
  });

  test('a character that had not entered has no return: its first post is its entrance', () => {
    assert.deepEqual(returnsOf(read({ entered: false }), [adoption(10)], []), { returns: [], returning: false });
    assert.deepEqual(returnsOf(read({ entered: false }), [adoption(10)], [said(11), said(12)]), { returns: [], returning: false });
  });

  test('a heard adoption the read knew is not counted twice', () => {
    assert.deepEqual(returnsOf(read({ returns: ['a'], adoptions: [adoption(10)] }), [adoption(10)], [said(11)]), { returns: ['a'], returning: false });
  });

  test('adopted twice: each adoption has its own return, not later than the next', () => {
    assert.deepEqual(returnsOf(waiting, [adoption(20)], [said(21), said(11)]), { returns: ['post-11', 'post-21'], returning: false });
    assert.deepEqual(returnsOf(waiting, [adoption(20)], [said(21)]), { returns: ['post-21'], returning: false });
    assert.deepEqual(returnsOf(waiting, [adoption(20)], [said(11)]), { returns: ['post-11'], returning: true });
  });

  test('an adoption heard late, older than one the read knew, takes no Act later than that one', () => {
    assert.deepEqual(returnsOf(read({ adoptions: [adoption(20)] }), [adoption(10)], [said(21)]), { returns: [], returning: false });
  });

  test('a read that waits and knows no adoption takes the first heard Act', () => {
    assert.deepEqual(returnsOf(read({ returning: true }), [], [said(11)]), { returns: ['post-11'], returning: false });
  });
});
