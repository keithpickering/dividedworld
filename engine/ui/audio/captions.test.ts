import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { CAPTIONS_SHOWN, createCaptions, QUIET_MS, SAID_MS } from './captions.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout', 'Date'] }); });
afterEach(() => { mock.timers.reset(); });

type Store = ReturnType<typeof createCaptions>;
const lines = (c: Store) => c.lines();
const anns = (c: Store) => c.announcements();
const texts = (c: Store) => lines(c).map((l) => l.text);
const shape = (c: Store) => lines(c).map((l) => `${l.text}${l.held ? ' (held)' : ''} x${l.count}`);

describe('the caption store', () => {
  test('shows nothing until something is said', () => {
    const c = createCaptions();
    assert.deepEqual(lines(c), []);
    assert.deepEqual(anns(c), []);
  });

  test('the constants are the design\'s', () => {
    assert.deepEqual([CAPTIONS_SHOWN, QUIET_MS, SAID_MS], [3, 700, 2500]);
  });

  test('one say shows one line, count 1, not held; the same words and ink said again make count 2 on the same id', () => {
    const c = createCaptions();
    c.say({ kind: 'important', text: 'Laughter', ink: 'var(--kb-glass-salty)', ms: 2500 });
    assert.equal(lines(c).length, 1);
    const first = lines(c)[0]!;
    assert.deepEqual({ text: first.text, ink: first.ink, held: first.held, count: first.count }, { text: 'Laughter', ink: 'var(--kb-glass-salty)', held: false, count: 1 });
    c.say({ kind: 'important', text: 'Laughter', ink: 'var(--kb-glass-salty)', ms: 2500 });
    assert.equal(lines(c).length, 1);
    assert.equal(lines(c)[0]!.count, 2);
    assert.equal(lines(c)[0]!.id, first.id);
  });

  test('ink absent on both says counts as equal', () => {
    const c = createCaptions();
    c.say({ kind: 'important', text: 'Boo', ms: 1000 });
    c.say({ kind: 'important', text: 'Boo', ms: 1000 });
    assert.deepEqual(shape(c), ['Boo x2']);
  });

  test('the same text with another ink gives two lines', () => {
    const c = createCaptions();
    c.say({ kind: 'important', text: 'Boo', ink: 'red', ms: 1000 });
    c.say({ kind: 'important', text: 'Boo', ink: 'blue', ms: 1000 });
    assert.deepEqual(shape(c), ['Boo x1', 'Boo x1']);
  });

  test('a say goes after its ms', () => {
    const c = createCaptions();
    c.say({ kind: 'important', text: 'First', ms: 1000 });
    mock.timers.tick(999);
    assert.deepEqual(texts(c), ['First']);
    mock.timers.tick(1);
    assert.deepEqual(texts(c), []);
  });

  test('a repeat that ends sooner leaves the line\'s end as it was', () => {
    const c = createCaptions();
    c.say({ kind: 'important', text: 'A', ms: 1000 });
    mock.timers.tick(500);
    c.say({ kind: 'important', text: 'A', ms: 200 });
    mock.timers.tick(499);
    assert.deepEqual(texts(c), ['A']);
    mock.timers.tick(1);
    assert.deepEqual(texts(c), []);
  });

  test('a repeat that ends later moves the end, and the old timer does not clear the line', () => {
    const c = createCaptions();
    c.say({ kind: 'important', text: 'A', ms: 1000 });
    mock.timers.tick(500);
    c.say({ kind: 'important', text: 'A', ms: 900 });
    mock.timers.tick(899);
    assert.deepEqual(texts(c), ['A']);
    mock.timers.tick(1);
    assert.deepEqual(texts(c), []);
  });

  test('order is when each first showed; a repeat does not move a line', () => {
    const c = createCaptions();
    c.say({ kind: 'important', text: 'A', ms: 5000 });
    c.say({ kind: 'important', text: 'B', ms: 5000 });
    c.say({ kind: 'important', text: 'A', ms: 5000 });
    assert.deepEqual(shape(c), ['A x2', 'B x1']);
  });

  test('four different says leave the last three', () => {
    const c = createCaptions();
    for (const t of ['A', 'B', 'C', 'D']) c.say({ kind: 'important', text: t, ms: 5000 });
    assert.deepEqual(texts(c), ['B', 'C', 'D']);
  });

  test('a pushed-out line\'s timer is gone: a later line of the same words is a fresh line', () => {
    const c = createCaptions();
    for (const t of ['A', 'B', 'C', 'D']) c.say({ kind: 'important', text: t, ms: 1000 });
    c.say({ kind: 'important', text: 'A', ms: 5000 });
    mock.timers.tick(1000);
    assert.deepEqual(shape(c), ['A x1']);
  });

  test('a hold counts toward the three and is never pushed out', () => {
    const c = createCaptions();
    c.hold('h', { kind: 'important', text: 'H' });
    for (const t of ['A', 'B', 'C']) c.say({ kind: 'important', text: t, ms: 5000 });
    assert.deepEqual(shape(c), ['H (held) x1', 'B x1', 'C x1']);
  });

  test('three holds and then a say show four lines', () => {
    const c = createCaptions();
    c.hold('1', { kind: 'important', text: 'H1' });
    c.hold('2', { kind: 'important', text: 'H2' });
    c.hold('3', { kind: 'important', text: 'H3' });
    c.say({ kind: 'important', text: 'A', ms: 5000 });
    assert.deepEqual(texts(c), ['H1', 'H2', 'H3', 'A']);
  });

  test('a hold shows until its release, and a release takes its own line away', () => {
    const c = createCaptions();
    c.hold('a', { kind: 'important', text: 'Building' });
    assert.deepEqual(shape(c), ['Building (held) x1']);
    c.hold('b', { kind: 'important', text: 'Building more' });
    assert.deepEqual(texts(c), ['Building', 'Building more']);
    c.release('b');
    assert.deepEqual(texts(c), ['Building']);
    c.release('a');
    assert.deepEqual(texts(c), []);
  });

  test('a hold sits beside a say and stays after it ends', () => {
    const c = createCaptions();
    c.hold('a', { kind: 'important', text: 'Building' });
    c.say({ kind: 'important', text: 'Boom', ms: 500 });
    assert.deepEqual(texts(c), ['Building', 'Boom']);
    mock.timers.tick(500);
    assert.deepEqual(shape(c), ['Building (held) x1']);
  });

  test('a hold released while a say shows leaves the say, which still goes at its end', () => {
    const c = createCaptions();
    c.hold('a', { kind: 'important', text: 'Building' });
    c.say({ kind: 'important', text: 'Boom', ms: 500 });
    c.release('a');
    assert.deepEqual(texts(c), ['Boom']);
    mock.timers.tick(500);
    assert.deepEqual(lines(c), []);
  });

  test('two hold ids with the same words make one held line; it goes when both are released', () => {
    const c = createCaptions();
    c.hold('a', { kind: 'important', text: 'Loop' });
    c.hold('b', { kind: 'important', text: 'Loop' });
    assert.deepEqual(shape(c), ['Loop (held) x1']);
    c.release('a');
    assert.deepEqual(texts(c), ['Loop']);
    c.release('b');
    assert.deepEqual(texts(c), []);
  });

  test('a hold re-said with new words moves; the old line goes if no other id holds it', () => {
    const c = createCaptions();
    c.hold('a', { kind: 'important', text: 'Old' });
    c.hold('b', { kind: 'important', text: 'Old' });
    c.hold('a', { kind: 'important', text: 'New' });
    assert.deepEqual(texts(c), ['Old', 'New']);
    c.hold('b', { kind: 'important', text: 'New' });
    assert.deepEqual(texts(c), ['New']);
  });

  test('lines() is the same array between calls, and after a hold re-said with the same words, which tells no one', () => {
    const c = createCaptions();
    let heard = 0;
    c.hold('a', { kind: 'important', text: 'Loop', ink: 'red' });
    c.say({ kind: 'important', text: 'A', ms: 5000 });
    c.subscribe(() => { heard += 1; });
    const before = c.lines();
    assert.equal(c.lines(), before);
    c.hold('a', { kind: 'important', text: 'Loop', ink: 'red' });
    assert.equal(c.lines(), before);
    assert.equal(heard, 0);
    c.say({ kind: 'important', text: 'B', ms: 5000 });
    assert.notEqual(c.lines(), before);
    assert.equal(heard, 1);
  });

  test('announcements() is the same array until something is announced or leaves', () => {
    const c = createCaptions();
    c.say({ kind: 'important', text: 'A', ms: 5000 });
    const before = c.announcements();
    assert.equal(c.announcements(), before);
    mock.timers.tick(SAID_MS);
    assert.notEqual(c.announcements(), before);
  });

  test('a hold after a said line with the same words is its own line; a say after the hold folds into it', () => {
    const c = createCaptions();
    c.say({ kind: 'important', text: 'X', ms: 5000 });
    c.hold('h', { kind: 'important', text: 'X' });
    assert.deepEqual(shape(c), ['X x1', 'X (held) x1']);
    c.release('h');
    assert.deepEqual(shape(c), ['X x1']);
  });

  test('a say with the text and ink of a held line adds no line and no count', () => {
    const c = createCaptions();
    c.hold('h', { kind: 'important', text: 'X', ink: 'red' });
    c.say({ kind: 'important', text: 'X', ink: 'red', ms: 5000 });
    c.say({ kind: 'important', text: 'X', ink: 'red', ms: 5000 });
    assert.deepEqual(shape(c), ['X (held) x1']);
    mock.timers.tick(10000);
    assert.deepEqual(shape(c), ['X (held) x1']);
  });

  test('the first say folded into a held line announces its text once, later ones nothing', () => {
    const c = createCaptions();
    c.hold('h', { kind: 'important', text: 'X' });
    assert.deepEqual(anns(c), []);
    c.say({ kind: 'important', text: 'X', ms: 5000 });
    assert.deepEqual(anns(c).map((a) => a.text), ['X']);
    c.say({ kind: 'important', text: 'X', ms: 5000 });
    mock.timers.tick(QUIET_MS);
    assert.deepEqual(anns(c).map((a) => a.text), ['X']);
  });

  test('a say with the text of a held line but another ink is its own line', () => {
    const c = createCaptions();
    c.hold('h', { kind: 'important', text: 'X', ink: 'red' });
    c.say({ kind: 'important', text: 'X', ink: 'blue', ms: 5000 });
    assert.deepEqual(shape(c), ['X (held) x1', 'X x1']);
  });

  test('after the hold is released a say is its own line again, and a new hold announces its first fold afresh', () => {
    const c = createCaptions();
    c.hold('h', { kind: 'important', text: 'X' });
    c.say({ kind: 'important', text: 'X', ms: 5000 });
    c.release('h');
    c.say({ kind: 'important', text: 'X', ms: 5000 });
    assert.deepEqual(shape(c), ['X x1']);
    c.hold('h', { kind: 'important', text: 'X' });
    mock.timers.tick(SAID_MS);
    c.say({ kind: 'important', text: 'X', ms: 5000 });
    assert.deepEqual(anns(c).map((a) => a.text), ['X']);
  });

  test('two holders share a held line: one releasing keeps the line, and a later fold announces nothing more', () => {
    const c = createCaptions();
    c.hold('a', { kind: 'important', text: 'X' });
    c.hold('b', { kind: 'important', text: 'X' });
    c.say({ kind: 'important', text: 'X', ms: 5000 });
    assert.deepEqual(anns(c).map((a) => a.text), ['X']);
    c.release('a');
    assert.deepEqual(shape(c), ['X (held) x1']);
    mock.timers.tick(SAID_MS);
    assert.deepEqual(anns(c), []);
    c.say({ kind: 'important', text: 'X', ms: 5000 });
    assert.deepEqual(shape(c), ['X (held) x1']);
    assert.deepEqual(anns(c), []);
  });

  test('subscribers hear each change, and stop when they unsubscribe', () => {
    const c = createCaptions();
    let heard = 0;
    const off = c.subscribe(() => { heard += 1; });
    c.say({ kind: 'important', text: 'x', ms: 100 });
    assert.equal(heard, 1);
    mock.timers.tick(100);
    assert.equal(heard, 2);
    off();
    c.say({ kind: 'important', text: 'y', ms: 100 });
    assert.equal(heard, 2);
  });

  test('releasing a hold that is not there changes nothing and tells no one', () => {
    const c = createCaptions();
    let heard = 0;
    c.subscribe(() => { heard += 1; });
    c.release('nope');
    assert.equal(heard, 0);
  });

  describe('announcements', () => {
    test('a first say pushes its text', () => {
      const c = createCaptions();
      c.say({ kind: 'important', text: 'Laughter', ms: 5000 });
      assert.deepEqual(anns(c).map((a) => a.text), ['Laughter']);
    });

    test('three repeats within QUIET_MS of each other push one "4 times" QUIET_MS after the last', () => {
      const c = createCaptions();
      c.say({ kind: 'important', text: 'Boo', ms: 5000 });
      for (let i = 0; i < 3; i++) {
        mock.timers.tick(300);
        c.say({ kind: 'important', text: 'Boo', ms: 5000 });
      }
      assert.deepEqual(anns(c).map((a) => a.text), ['Boo']);
      mock.timers.tick(QUIET_MS - 1);
      assert.deepEqual(anns(c).map((a) => a.text), ['Boo']);
      mock.timers.tick(1);
      assert.deepEqual(anns(c).map((a) => a.text), ['Boo', 'Boo, 4 times']);
    });

    test('a line that ends before its quiet timer fires pushes its total at the end', () => {
      const c = createCaptions();
      c.say({ kind: 'important', text: 'Boo', ms: 300 });
      c.say({ kind: 'important', text: 'Boo', ms: 300 });
      mock.timers.tick(300);
      assert.deepEqual(texts(c), []);
      assert.deepEqual(anns(c).map((a) => a.text), ['Boo', 'Boo, 2 times']);
      mock.timers.tick(QUIET_MS);
      assert.equal(anns(c).filter((a) => a.text === 'Boo, 2 times').length, 1);
    });

    test('a line pushed out by a newer one pushes its total as it leaves', () => {
      const c = createCaptions();
      c.say({ kind: 'important', text: 'A', ms: 5000 });
      c.say({ kind: 'important', text: 'A', ms: 5000 });
      for (const t of ['B', 'C', 'D']) c.say({ kind: 'important', text: t, ms: 5000 });
      assert.deepEqual(texts(c), ['B', 'C', 'D']);
      assert.ok(anns(c).some((a) => a.text === 'A, 2 times'));
    });

    test('a line said once pushes nothing more when it ends', () => {
      const c = createCaptions();
      c.say({ kind: 'important', text: 'Once', ms: 300 });
      mock.timers.tick(300);
      assert.deepEqual(anns(c).map((a) => a.text), ['Once']);
      mock.timers.tick(QUIET_MS);
      assert.deepEqual(anns(c).map((a) => a.text), ['Once']);
    });

    test('a fifth say after the total was announced announces "5 times" QUIET_MS later', () => {
      const c = createCaptions();
      c.say({ kind: 'important', text: 'X', ms: 10000 });
      for (let i = 0; i < 3; i++) c.say({ kind: 'important', text: 'X', ms: 10000 });
      mock.timers.tick(QUIET_MS);
      assert.deepEqual(anns(c).map((a) => a.text), ['X', 'X, 4 times']);
      c.say({ kind: 'important', text: 'X', ms: 10000 });
      mock.timers.tick(QUIET_MS - 1);
      assert.deepEqual(anns(c).map((a) => a.text), ['X', 'X, 4 times']);
      mock.timers.tick(1);
      assert.deepEqual(anns(c).map((a) => a.text), ['X', 'X, 4 times', 'X, 5 times']);
    });

    test('a total announced by the quiet timer is not announced again when the line ends', () => {
      const c = createCaptions();
      c.say({ kind: 'important', text: 'X', ms: 1500 });
      c.say({ kind: 'important', text: 'X', ms: 1500 });
      mock.timers.tick(QUIET_MS);
      assert.deepEqual(anns(c).map((a) => a.text), ['X', 'X, 2 times']);
      mock.timers.tick(1500 - QUIET_MS);
      assert.deepEqual(texts(c), []);
      assert.deepEqual(anns(c).map((a) => a.text), ['X', 'X, 2 times']);
    });

    test('an eviction with the quiet timer pending announces the total once, at eviction, in one notification', () => {
      const c = createCaptions();
      c.say({ kind: 'important', text: 'A', ms: 1000 });
      c.say({ kind: 'important', text: 'A', ms: 1000 });
      c.say({ kind: 'important', text: 'B', ms: 5000 });
      c.say({ kind: 'important', text: 'C', ms: 5000 });
      let heard = 0;
      c.subscribe(() => { heard += 1; });
      c.say({ kind: 'important', text: 'D', ms: 5000 });
      assert.equal(heard, 1);
      assert.equal(anns(c).filter((a) => a.text === 'A, 2 times').length, 1);
      mock.timers.tick(1000);
      assert.equal(anns(c).filter((a) => a.text === 'A, 2 times').length, 1);
      assert.equal(heard, 1);
    });

    test('a hold pushes nothing', () => {
      const c = createCaptions();
      c.hold('a', { kind: 'important', text: 'Loop' });
      c.release('a');
      assert.deepEqual(anns(c), []);
    });

    test('each announcement is gone SAID_MS after it was pushed, and every seq differs', () => {
      const c = createCaptions();
      c.say({ kind: 'important', text: 'Boo', ms: 5000 });
      mock.timers.tick(1000);
      c.say({ kind: 'important', text: 'Boo', ms: 5000 });
      mock.timers.tick(QUIET_MS);
      assert.equal(anns(c).length, 2);
      assert.equal(new Set(anns(c).map((a) => a.seq)).size, 2);
      mock.timers.tick(SAID_MS - QUIET_MS);
      assert.deepEqual(anns(c).map((a) => a.text), ['Boo, 2 times']);
      mock.timers.tick(QUIET_MS);
      assert.deepEqual(anns(c), []);
    });
  });

  test('reset empties both lists, announces nothing, and no timer fires after it', () => {
    const c = createCaptions();
    c.hold('a', { kind: 'important', text: 'Building' });
    c.say({ kind: 'important', text: 'Boom', ms: 500 });
    c.say({ kind: 'important', text: 'Boom', ms: 500 });
    let heard = 0;
    c.subscribe(() => { heard += 1; });
    c.reset();
    assert.deepEqual(lines(c), []);
    assert.deepEqual(anns(c), []);
    assert.equal(heard, 1);
    mock.timers.tick(60000);
    assert.equal(heard, 1);
    assert.deepEqual(anns(c), []);
    c.say({ kind: 'important', text: 'Next', ms: 1000 });
    c.release('a');
    assert.deepEqual(texts(c), ['Next']);
  });

  test('reset on an empty store tells its subscribers once', () => {
    const c = createCaptions();
    let heard = 0;
    c.subscribe(() => { heard += 1; });
    c.reset();
    assert.equal(heard, 1);
  });

  test('reset with an announcement pending removes it at once, and its timer firing later tells no one', () => {
    const c = createCaptions();
    c.say({ kind: 'important', text: 'X', ms: 5000 });
    assert.equal(anns(c).length, 1);
    let heard = 0;
    c.subscribe(() => { heard += 1; });
    c.reset();
    assert.deepEqual(anns(c), []);
    assert.equal(heard, 1);
    mock.timers.tick(SAID_MS + 1);
    assert.equal(heard, 1);
  });
});

describe('the caption store\'s level and kinds', () => {
  const I = { text: 'Audience laughs', ink: 'red', kind: 'important' } as const;
  const N = { text: 'Tape lifts', ink: 'blue', kind: 'incidental' } as const;
  const said = (c: Store) => anns(c).map((a) => a.text);

  test('a new store is at the important level', () => {
    assert.equal(createCaptions().level(), 'important');
  });

  test('an important say shows and announces at the default level; an incidental say is dropped for good', () => {
    const c = createCaptions();
    c.say({ ...I, ms: 3000 });
    assert.deepEqual(texts(c), ['Audience laughs']);
    assert.deepEqual(said(c), ['Audience laughs']);
    const d = createCaptions();
    d.say({ ...N, ms: 3000 });
    assert.deepEqual(texts(d), []);
    assert.deepEqual(said(d), []);
    d.setLevel('all');
    assert.deepEqual(texts(d), []);
  });

  test('at all, an incidental say shows and announces; at off, nothing does', () => {
    const c = createCaptions();
    c.setLevel('all');
    c.say({ ...N, ms: 3000 });
    assert.deepEqual(texts(c), ['Tape lifts']);
    assert.deepEqual(said(c), ['Tape lifts']);
    const d = createCaptions();
    d.setLevel('off');
    d.say({ ...I, ms: 3000 });
    d.say({ ...N, ms: 3000 });
    assert.deepEqual(texts(d), []);
    assert.deepEqual(said(d), []);
  });

  test('at all, the same incidental say three times counts 3 on one line', () => {
    const c = createCaptions();
    c.setLevel('all');
    for (let i = 0; i < 3; i++) c.say({ ...N, ms: 3000 });
    assert.deepEqual(shape(c), ['Tape lifts x3']);
  });

  test('an important say does not fold into a hidden line (incidental words are never a line at important)', () => {
    const c = createCaptions();
    c.say({ ...N, ms: 3000 });
    c.say({ ...N, kind: 'important', ms: 3000 });
    assert.deepEqual(shape(c), ['Tape lifts x1']);
  });

  test('lowering removes the lines it no longer shows at once, with no total announced and no timer left', () => {
    const c = createCaptions();
    c.setLevel('all');
    c.say({ ...N, ms: 3000 });
    c.say({ ...N, ms: 3000 });
    c.setLevel('important');
    assert.deepEqual(texts(c), []);
    assert.ok(!said(c).includes('Tape lifts, 2 times'));
    mock.timers.tick(3000 + QUIET_MS);
    assert.ok(!said(c).includes('Tape lifts, 2 times'));
    assert.deepEqual(texts(c), []);
  });

  test('a line said at both kinds is important and survives lowering', () => {
    const c = createCaptions();
    c.setLevel('all');
    c.say({ ...N, ms: 3000 });
    c.say({ ...N, kind: 'important', ms: 3000 });
    c.setLevel('important');
    assert.deepEqual(shape(c), ['Tape lifts x2']);
  });

  test('a hidden hold is in no line and announces nothing; raising shows it, held, with no announcement', () => {
    const c = createCaptions();
    c.hold('a', N);
    assert.deepEqual(texts(c), []);
    c.setLevel('all');
    assert.deepEqual(shape(c), ['Tape lifts (held) x1']);
    assert.deepEqual(said(c), []);
  });

  test('lowering hides a held line; the hold survives to its release', () => {
    const c = createCaptions();
    c.setLevel('all');
    c.hold('a', N);
    c.setLevel('important');
    assert.deepEqual(texts(c), []);
    c.setLevel('all');
    assert.deepEqual(shape(c), ['Tape lifts (held) x1']);
    c.setLevel('important');
    c.release('a');
    c.setLevel('all');
    assert.deepEqual(texts(c), []);
  });

  test('raising shows hidden holds in the order they were first held', () => {
    const c = createCaptions();
    c.hold('a', { text: 'First', kind: 'incidental' });
    c.hold('b', { text: 'Second', kind: 'incidental' });
    c.setLevel('all');
    assert.deepEqual(texts(c), ['First', 'Second']);
  });

  test('a hidden hold counts toward no limit', () => {
    const c = createCaptions();
    c.hold('a', N);
    for (const t of ['A', 'B', 'C']) c.say({ kind: 'important', text: t, ms: 5000 });
    assert.deepEqual(texts(c), ['A', 'B', 'C']);
  });

  test('a say with a hidden hold\'s words is a said line of its own, announced', () => {
    const c = createCaptions();
    c.hold('a', N);
    c.say({ ...N, kind: 'important', ms: 3000 });
    assert.deepEqual(shape(c), ['Tape lifts x1']);
    assert.deepEqual(said(c), ['Tape lifts']);
  });

  test('holds with the same words share one entry whatever their kinds, and it is important if any is', () => {
    const c = createCaptions();
    c.hold('a', N);
    c.hold('b', { ...N, kind: 'important' });
    assert.deepEqual(shape(c), ['Tape lifts (held) x1']);
    c.release('b');
    assert.deepEqual(shape(c), []);
    c.setLevel('all');
    assert.deepEqual(shape(c), ['Tape lifts (held) x1']);
  });

  test('setting the level it already has tells no subscriber; changing it does', () => {
    const c = createCaptions();
    let heard = 0;
    c.subscribe(() => { heard += 1; });
    c.setLevel('important');
    assert.equal(heard, 0);
    c.hold('a', N);
    c.setLevel('all');
    assert.equal(heard, 1);
  });

  test('a change among hidden holds only, or a level change that shows and hides nothing, makes no new lines and tells no subscriber', () => {
    const c = createCaptions();
    const before = c.lines();
    let heard = 0;
    c.subscribe(() => { heard += 1; });
    c.hold('a', N);
    c.release('a');
    c.setLevel('all');
    c.setLevel('off');
    assert.equal(heard, 0);
    assert.equal(c.lines(), before);
  });

  test('re-holding the same words and ink with another kind keeps the line\'s id and place', () => {
    const c = createCaptions();
    c.setLevel('all');
    c.hold('a', I);
    c.hold('b', { text: 'Other', kind: 'important' });
    const id = lines(c)[0]!.id;
    c.hold('a', { ...I, kind: 'incidental' });
    assert.deepEqual(texts(c), ['Audience laughs', 'Other']);
    assert.equal(lines(c)[0]!.id, id);
    c.setLevel('important');
    c.hold('a', I);
    assert.equal(lines(c).find((l) => l.text === 'Audience laughs')!.id, id);
  });

  test('reset clears hidden holds', () => {
    const c = createCaptions();
    c.hold('a', N);
    c.reset();
    c.setLevel('all');
    assert.deepEqual(texts(c), []);
  });

  test('at all, a say folds into a held line: no line, no count, its words announced once', () => {
    const c = createCaptions();
    c.setLevel('all');
    c.hold('a', N);
    c.say({ ...N, ms: 3000 });
    c.say({ ...N, ms: 3000 });
    assert.deepEqual(shape(c), ['Tape lifts (held) x1']);
    assert.deepEqual(said(c), ['Tape lifts']);
  });

  test('reset keeps the level', () => {
    const c = createCaptions();
    c.setLevel('all');
    c.reset();
    assert.equal(c.level(), 'all');
  });
});
