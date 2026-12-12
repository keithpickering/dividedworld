import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { createCaptions } from './captions.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout', 'Date'] }); });
afterEach(() => { mock.timers.reset(); });

type Store = ReturnType<typeof createCaptions>;
const I = { text: 'Audience laughs', ink: 'red', kind: 'important' as const };
const N = { text: 'Tape lifts', ink: 'blue', kind: 'incidental' as const };
const lines = (s: Store) => s.lines().map((l) => l.text);
const announced = (s: Store) => s.announcements().map((a) => a.text);

describe('the caption store holds a level', () => {
  test('a new store is at the important level', () => {
    assert.equal(createCaptions().level(), 'important');
  });

  test('an important say at the default level shows and is announced', () => {
    const s = createCaptions();
    assert.equal(s.level(), 'important');
    s.say({ ...I, ms: 3000 });
    assert.deepEqual(lines(s), ['Audience laughs']);
    assert.deepEqual(announced(s), ['Audience laughs']);
  });

  test('an incidental say at the default level shows nothing and is not announced, and stays gone when the level is raised', () => {
    const s = createCaptions();
    s.say({ ...N, ms: 3000 });
    assert.deepEqual(lines(s), []);
    assert.deepEqual(announced(s), []);
    s.setLevel('all');
    assert.deepEqual(lines(s), []);
  });

  test('at all, an incidental say shows and is announced', () => {
    const s = createCaptions();
    s.setLevel('all');
    assert.equal(s.level(), 'all');
    s.say({ ...N, ms: 3000 });
    assert.deepEqual(lines(s), ['Tape lifts']);
    assert.deepEqual(announced(s), ['Tape lifts']);
  });

  test('at off, nothing shows and nothing is announced', () => {
    const s = createCaptions();
    s.setLevel('off');
    assert.equal(s.level(), 'off');
    s.say({ ...I, ms: 3000 });
    s.say({ ...N, ms: 3000 });
    assert.deepEqual(lines(s), []);
    assert.deepEqual(announced(s), []);
  });

  test('[holds] at all, the same incidental words said three times are one line with a count of 3', () => {
    const s = createCaptions();
    s.setLevel('all');
    s.say({ ...N, ms: 3000 });
    s.say({ ...N, ms: 3000 });
    s.say({ ...N, ms: 3000 });
    assert.equal(s.lines().length, 1);
    assert.equal(s.lines()[0]!.count, 3);
  });

  test('at the default level an incidental say that an important say of the same words follows is not a count of 2', () => {
    const s = createCaptions();
    assert.equal(s.level(), 'important');
    s.say({ ...N, ms: 3000 });
    s.say({ ...N, kind: 'important', ms: 3000 });
    assert.equal(s.lines().length, 1);
    assert.equal(s.lines()[0]!.count, 1);
  });

  test('lowering the level takes an incidental line off at once, announces no total for it and announces nothing more later', () => {
    const s = createCaptions();
    s.setLevel('all');
    s.say({ ...N, ms: 3000 });
    s.say({ ...N, ms: 3000 });
    s.setLevel('important');
    assert.equal(s.level(), 'important');
    assert.deepEqual(lines(s), []);
    assert.equal(announced(s).includes('Tape lifts, 2 times'), false);
    mock.timers.tick(3000);
    assert.equal(announced(s).includes('Tape lifts, 2 times'), false);
    assert.deepEqual(announced(s), []);
  });

  test('a line one important say has joined stays when the level is lowered, with its count', () => {
    const s = createCaptions();
    s.setLevel('all');
    s.say({ ...N, ms: 3000 });
    s.say({ ...N, kind: 'important', ms: 3000 });
    s.setLevel('important');
    assert.equal(s.level(), 'important');
    assert.deepEqual(lines(s), ['Tape lifts']);
    assert.equal(s.lines()[0]!.count, 2);
  });

  test('an incidental hold at the default level shows nothing, and shows, held and unannounced, once the level is raised', () => {
    const s = createCaptions();
    assert.equal(s.level(), 'important');
    s.hold('a', N);
    assert.deepEqual(lines(s), []);
    s.setLevel('all');
    assert.deepEqual(lines(s), ['Tape lifts']);
    assert.equal(s.lines()[0]!.held, true);
    assert.deepEqual(announced(s), []);
  });

  test('an incidental hold at all goes when the level is lowered, and stays gone after its release and a raise', () => {
    const s = createCaptions();
    s.setLevel('all');
    s.hold('a', N);
    assert.deepEqual(lines(s), ['Tape lifts']);
    s.setLevel('important');
    assert.deepEqual(lines(s), []);
    s.release('a');
    s.setLevel('all');
    assert.deepEqual(lines(s), []);
  });

  test('a hidden hold counts toward no limit: three important says all show beside it', () => {
    const s = createCaptions();
    assert.equal(s.level(), 'important');
    s.hold('a', N);
    s.say({ text: 'One', kind: 'important', ms: 3000 });
    s.say({ text: 'Two', kind: 'important', ms: 3000 });
    s.say({ text: 'Three', kind: 'important', ms: 3000 });
    assert.deepEqual(lines(s), ['One', 'Two', 'Three']);
  });

  test('an important say of the words a hidden hold has is a said line of its own, announced', () => {
    const s = createCaptions();
    assert.equal(s.level(), 'important');
    s.hold('a', N);
    s.say({ ...N, kind: 'important', ms: 3000 });
    assert.deepEqual(lines(s), ['Tape lifts']);
    assert.equal(s.lines()[0]!.held, false);
    assert.deepEqual(announced(s), ['Tape lifts']);
  });

  test('changing the level to the one it is at tells no subscriber', () => {
    const s = createCaptions();
    let calls = 0;
    s.subscribe(() => { calls += 1; });
    s.setLevel('important');
    assert.equal(s.level(), 'important');
    assert.equal(calls, 0);
  });

  test('reset keeps the level', () => {
    const s = createCaptions();
    s.setLevel('all');
    s.reset();
    assert.equal(s.level(), 'all');
  });
});
