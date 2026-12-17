import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { OWED_START, oweBehind, stepOwed, stepOwedWiring, type OwedState } from './owed.ts';

const at = (extra: Partial<OwedState>): OwedState => ({ ...OWED_START, ...extra });

describe('oweBehind', () => {
  test('appends a play behind the one being given', () => {
    assert.deepEqual(oweBehind(at({ giving: 'a' }), 'b'), at({ giving: 'a', owed: ['b'] }));
  });
  test('appends a play behind owed plays that still wait', () => {
    assert.deepEqual(oweBehind(at({ owed: ['a'], held: true }), 'b').owed, ['a', 'b']);
  });
  test('owes a play once', () => {
    const s = at({ giving: 'a', owed: ['b'] });
    assert.equal(oweBehind(s, 'b'), s);
    assert.equal(oweBehind(s, 'a'), s);
  });
  test('owes a play even when the queue emptied before it was heard, or the post is covered again', () => {
    assert.deepEqual(oweBehind(OWED_START, 'b').owed, ['b']);
    assert.deepEqual(oweBehind(at({ covered: true, giving: 'a' }), 'b').owed, ['b']);
  });
  test('the play is then given after the first, in order', () => {
    let s = oweBehind(at({ giving: 'a' }), 'b');
    s = stepOwed(s, { kind: 'frame' });
    assert.equal(s.giving, null);
    assert.deepEqual(s.owed, ['b']);
    s = stepOwed(s, { kind: 'frame' });
    assert.equal(s.giving, 'b');
  });
  test('stepOwedWiring routes behind to it and the rest to stepOwed', () => {
    assert.deepEqual(stepOwedWiring(at({ giving: 'a' }), { kind: 'behind', play: 'b' }).owed, ['b']);
    assert.equal(stepOwedWiring(OWED_START, { kind: 'opened', play: 'a' }), OWED_START);
  });
});
