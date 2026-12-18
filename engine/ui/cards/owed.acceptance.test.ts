/**
 * Acceptance (docs/plans/2026-12-17-covered-landings-plan.md, Task 3): the entrances a covered effect is owed. Run under node's own runner:
 * `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { OWED_START, stepOwed, type OwedEvent, type OwedState } from './owed.ts';

const at = (over: Partial<OwedState> = {}): OwedState => ({ ...OWED_START, ...over });
const run = (state: OwedState, ...events: OwedEvent[]): OwedState => events.reduce(stepOwed, state);
const plain = (s: OwedState) => ({ owed: [...s.owed], giving: s.giving, covered: s.covered, held: s.held });
const opened = (play: string): OwedEvent => ({ kind: 'opened', play });
const cover = (covered: boolean): OwedEvent => ({ kind: 'covered', covered });
const hold = (held: boolean): OwedEvent => ({ kind: 'held', held });
const frame: OwedEvent = { kind: 'frame' };
const gone = (play: string): OwedEvent => ({ kind: 'gone', play });

describe('OWED_START', () => {
  test('[holds] owes nothing, gives nothing, and is neither covered nor held', () => {
    assert.deepEqual(plain(OWED_START), { owed: [], giving: null, covered: false, held: false });
  });
});

describe('stepOwed: opened', () => {
  test('uncovered, changes nothing (the same object)', () => {
    const s = at();
    assert.equal(stepOwed(s, opened('A')), s);
    const busy = at({ owed: ['B'], giving: 'C' });
    assert.equal(stepOwed(busy, opened('A')), busy);
  });
  test('covered, owes the play', () => {
    assert.deepEqual(plain(stepOwed(at({ covered: true }), opened('A'))), { owed: ['A'], giving: null, covered: true, held: false });
  });
  test('covered, owes plays oldest first', () => {
    assert.deepEqual(plain(run(at({ covered: true }), opened('A'), opened('B'))).owed, ['A', 'B']);
  });
  test('covered, owes a play only once', () => {
    const s = run(at({ covered: true }), opened('A'));
    assert.equal(stepOwed(s, opened('A')), s);
    assert.deepEqual(plain(s).owed, ['A']);
  });
  test('covered, does not owe the play it is giving', () => {
    const s = at({ covered: true, giving: 'A' });
    assert.equal(stepOwed(s, opened('A')), s);
  });
});

describe('stepOwed: covered', () => {
  test('uncovering gives the first owed play and keeps the rest owed', () => {
    const s = stepOwed(at({ covered: true, owed: ['A', 'B'] }), cover(false));
    assert.deepEqual(plain(s), { owed: ['B'], giving: 'A', covered: false, held: false });
  });
  test('uncovering with nothing owed only uncovers', () => {
    assert.deepEqual(plain(stepOwed(at({ covered: true }), cover(false))), { owed: [], giving: null, covered: false, held: false });
  });
  test('uncovering while a play is being given leaves it, and the owed, as they are', () => {
    const s = stepOwed(at({ covered: true, owed: ['B'], giving: 'A' }), cover(false));
    assert.deepEqual(plain(s), { owed: ['B'], giving: 'A', covered: false, held: false });
  });
  test('uncovering while the effect holds the post gives nothing yet', () => {
    const s = stepOwed(at({ covered: true, owed: ['A'], held: true }), cover(false));
    assert.deepEqual(plain(s), { owed: ['A'], giving: null, covered: false, held: true });
  });
  test('covering again keeps the play being given, and owes what is owed still', () => {
    const s = stepOwed(at({ owed: ['B'], giving: 'A' }), cover(true));
    assert.deepEqual(plain(s), { owed: ['B'], giving: 'A', covered: true, held: false });
  });
  test('says the same again and changes nothing (the same object)', () => {
    const s = at({ covered: true, owed: ['A'] });
    assert.equal(stepOwed(s, cover(true)), s);
    const u = at();
    assert.equal(stepOwed(u, cover(false)), u);
  });
});

describe('stepOwed: held', () => {
  test('holding sets held and gives nothing', () => {
    assert.deepEqual(plain(stepOwed(at({ owed: ['A'] }), hold(true))), { owed: ['A'], giving: null, covered: false, held: true });
  });
  test('releasing, uncovered with nothing given, gives the next owed play', () => {
    assert.deepEqual(plain(stepOwed(at({ owed: ['A', 'B'], held: true }), hold(false))), { owed: ['B'], giving: 'A', covered: false, held: false });
  });
  test('releasing while covered gives nothing', () => {
    assert.deepEqual(plain(stepOwed(at({ owed: ['A'], held: true, covered: true }), hold(false))), { owed: ['A'], giving: null, covered: true, held: false });
  });
  test('releasing while a play is being given leaves it, and the owed', () => {
    assert.deepEqual(plain(stepOwed(at({ owed: ['B'], giving: 'A', held: true }), hold(false))), { owed: ['B'], giving: 'A', covered: false, held: false });
  });
  test('says the same again and changes nothing (the same object)', () => {
    const s = at({ held: true });
    assert.equal(stepOwed(s, hold(true)), s);
    const u = at({ owed: ['A'], covered: true });
    assert.equal(stepOwed(u, hold(false)), u);
  });
});

describe('stepOwed: frame', () => {
  test('ends the play being given, and moves nothing else on the same event', () => {
    assert.deepEqual(plain(stepOwed(at({ owed: ['B'], giving: 'A' }), frame)), { owed: ['B'], giving: null, covered: false, held: false });
  });
  test('with nothing given, gives the first owed play when uncovered and not held', () => {
    assert.deepEqual(plain(stepOwed(at({ owed: ['A', 'B'] }), frame)), { owed: ['B'], giving: 'A', covered: false, held: false });
  });
  test('with nothing given, gives nothing while covered', () => {
    const s = at({ owed: ['A'], covered: true });
    assert.equal(stepOwed(s, frame), s);
  });
  test('with nothing given, gives nothing while held', () => {
    const s = at({ owed: ['A'], held: true });
    assert.equal(stepOwed(s, frame), s);
  });
  test('with nothing given and nothing owed, changes nothing (the same object)', () => {
    const s = at();
    assert.equal(stepOwed(s, frame), s);
  });
});

describe('stepOwed: gone', () => {
  test('takes the play out of the owed, keeping the order of the rest', () => {
    assert.deepEqual(plain(stepOwed(at({ owed: ['A', 'B', 'C'], covered: true }), gone('B'))).owed, ['A', 'C']);
  });
  test('ends the play being given, and moves nothing else on the same event', () => {
    assert.deepEqual(plain(stepOwed(at({ owed: ['B'], giving: 'A' }), gone('A'))), { owed: ['B'], giving: null, covered: false, held: false });
  });
  test('leaves the play being given when another is gone', () => {
    assert.deepEqual(plain(stepOwed(at({ owed: ['B'], giving: 'A' }), gone('B'))), { owed: [], giving: 'A', covered: false, held: false });
  });
  test('a play it knows nothing of changes nothing (the same object)', () => {
    const s = at({ owed: ['A'], giving: 'B' });
    assert.equal(stepOwed(s, gone('Z')), s);
  });
});

describe('stepOwed: the worked sequences', () => {
  test('two owed plays, uncovered, are given one at a time, a frame apart', () => {
    let s = run(at({ covered: true }), opened('A'), opened('B'));
    assert.deepEqual(plain(s), { owed: ['A', 'B'], giving: null, covered: true, held: false });
    s = stepOwed(s, cover(false));
    assert.equal(s.giving, 'A');
    s = stepOwed(s, frame);
    assert.equal(s.giving, null);
    s = stepOwed(s, frame);
    assert.equal(s.giving, 'B');
    s = stepOwed(s, frame);
    assert.deepEqual(plain(s), { owed: [], giving: null, covered: false, held: false });
  });
  test('a hold between them keeps the next play owed until it is released', () => {
    let s = run(at({ covered: true }), opened('A'), opened('B'), cover(false));
    assert.equal(s.giving, 'A');
    s = stepOwed(s, hold(true));
    s = stepOwed(s, frame);
    assert.deepEqual(plain(s), { owed: ['B'], giving: null, covered: false, held: true });
    s = stepOwed(s, frame);
    assert.deepEqual(plain(s), { owed: ['B'], giving: null, covered: false, held: true });
    s = stepOwed(s, hold(false));
    assert.deepEqual(plain(s), { owed: [], giving: 'B', covered: false, held: false });
    s = stepOwed(s, frame);
    assert.equal(s.giving, null);
  });
  test('a cover shut again before the next frame keeps the next play owed', () => {
    let s = run(at({ covered: true }), opened('A'), opened('B'), cover(false), cover(true));
    assert.deepEqual(plain(s), { owed: ['B'], giving: 'A', covered: true, held: false });
    s = stepOwed(s, frame);
    assert.deepEqual(plain(s), { owed: ['B'], giving: null, covered: true, held: false });
    s = stepOwed(s, frame);
    assert.equal(s.giving, null);
    s = stepOwed(s, cover(false));
    assert.equal(s.giving, 'B');
  });
  test('a play that goes while owed is never given', () => {
    let s = run(at({ covered: true }), opened('A'), opened('B'), gone('A'), cover(false));
    assert.equal(s.giving, 'B');
    s = stepOwed(s, frame);
    s = stepOwed(s, frame);
    assert.deepEqual(plain(s), { owed: [], giving: null, covered: false, held: false });
  });
  test('never changes the state it is given', () => {
    const s = at({ covered: true, owed: ['A'] });
    const before = JSON.stringify(s);
    stepOwed(s, cover(false));
    stepOwed(s, opened('B'));
    stepOwed(s, gone('A'));
    assert.equal(JSON.stringify(s), before);
  });
});
