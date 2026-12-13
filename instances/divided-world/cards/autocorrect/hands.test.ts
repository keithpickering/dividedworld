/**
 * The hands (docs/plans/2026-11-11-autocorrect-tape-plan.md, Task 7): the pick, the pull, the roll, the strain and the tear of the
 * author's peel, and a reader's peek, as a state machine with no DOM. Time is the tick's own `dt`, so nothing here waits.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autocorrect } from '../autocorrect.ts';
import { Hands, type HandEvent, type PieceSpec } from './hands.ts';

const SETTINGS = { pace: 90, pickMs: 450, give: 34, peekStayMs: 300, peekSettle: 300, reduced: false, slop: 8, cornerDelayMs: 150 };
const piece = (o: Partial<PieceSpec> = {}): PieceSpec => ({ id: 's:0:0', strip: 's:0', index: 0, w: 200, h: 20, stuck: [[0, 200, 0]], open: true, under: [], held: false, ...o });
const make = (specs: PieceSpec[], author = true, over: Partial<typeof SETTINGS> = {}) => {
  const hands = new Hands({ ...SETTINGS, ...over, author });
  hands.sync(specs);
  return hands;
};
/** Time passes in frames of 16 milliseconds. */
const run = (h: Hands, ms: number) => { for (let t = 0; t < ms; t += 16) h.tick(Math.min(16, ms - t)); };
const lo = (h: Hands, id = 's:0:0') => h.view(id).stuck[0]?.[0] ?? 0;
/** A hand that keeps `lead` pixels ahead of the peel line, as a careful one does. */
const follow = (h: Hands, ms: number, lead = 10, id = 's:0:0') => { for (let t = 0; t < ms; t += 16) { h.move(1, lo(h, id) + lead); h.tick(16); } };
const kinds = (h: Hands, id = 's:0:0') => h.view(id).stuck.map(([, , e]) => [Math.floor(e / 3), e % 3]);
const events = (h: Hands, kind: HandEvent['kind']) => h.drain().filter((e) => e.kind === kind);

test('a press at an end, held for pickMs, starts a peel; let go early it does not', () => {
  const held = make([piece()]);
  assert.equal(held.press('s:0:0', 3, 1), 'pending');
  run(held, 200);
  assert.ok(held.view('s:0:0').corner, 'the corner lifts as the hold goes on');
  assert.ok(held.view('s:0:0').corner!.t > 0 && held.view('s:0:0').corner!.t < 0.5, 'the corner is up a little: it waited out cornerDelayMs');
  run(held, 100);
  assert.equal(lo(held), 0, 'the line has not moved before the pick is up');
  run(held, 200);
  held.move(1, 60);
  run(held, 500);
  assert.ok(lo(held) > 20, `the peel line follows the hand once the pick is up (${lo(held)})`);
  assert.deepEqual(kinds(held), [[1, 0]]);

  const early = make([piece()]);
  early.press('s:0:0', 3, 1);
  run(early, 300);
  early.release(1);
  assert.equal(early.view('s:0:0').corner, null, 'the corner drops back');
  early.move(1, 100);
  run(early, 600);
  assert.equal(lo(early), 0);
  assert.deepEqual(early.view('s:0:0').stuck, [[0, 200, 0]]);
});

test('a press away from an end is a peek, never a pick', () => {
  const h = make([piece()]);
  assert.equal(h.press('s:0:0', 100, 1), 'peeking');
  run(h, 1000);
  assert.equal(h.view('s:0:0').corner, null);
  assert.deepEqual(h.view('s:0:0').stuck, [[0, 200, 0]]);
  assert.deepEqual(h.drain(), []);
});

test('either end works: a press at the far end peels from there', () => {
  const h = make([piece()]);
  assert.equal(h.press('s:0:0', 197, 1), 'pending');
  run(h, 450);
  const took = 200 - h.view('s:0:0').stuck[0]![1];
  assert.ok(took > 16, `the pick took its corner from the right (${took})`);
  h.move(1, 167);
  run(h, 500);
  const [from, to, edges] = h.view('s:0:0').stuck[0]!;
  assert.equal(from, 0);
  assert.ok(Math.abs(to - (200 - took - 30)) < 1, `the line went in by the hand's travel (${to})`);
  assert.equal(edges, 1, 'its own end at the start, a peel line at the end');
});

test('a pull past give for long enough tears; then it needs a new pick at the torn end', () => {
  const h = make([piece({ w: 400, stuck: [[0, 400, 0]] })]);
  h.press('s:0:0', 3, 1);
  run(h, 450);
  h.move(1, 300);
  run(h, 100);
  assert.ok(h.view('s:0:0').strain!.amount > 0, 'the stretch whitens');
  assert.equal(events(h, 'torn').length, 0);
  run(h, 1500);
  const torn = events(h, 'torn');
  assert.equal(torn.length, 1, 'it tore once');
  assert.equal(events(h, 'drop').length, 0, 'drained already');
  assert.deepEqual(kinds(h), [[2, 0]], 'a tear is the start edge now');
  assert.equal(h.view('s:0:0').rolls.length, 0, 'the roll dropped');
  const at = lo(h);
  h.move(1, 380);
  run(h, 1000);
  assert.equal(lo(h), at, 'a torn strip stays put without a new pick');
  h.release(1);
  assert.equal(h.press('s:0:0', at + 4, 2), 'pending');
  run(h, 400);
  assert.equal(lo(h), at, 'not before the pick is up');
  run(h, 60);
  h.move(2, at + 40);
  run(h, 300);
  assert.ok(lo(h) > at, 'then it peels again');
});

test('a hand within give never strains, however slowly it goes', () => {
  const h = make([piece({ w: 400, stuck: [[0, 400, 0]] })]);
  h.press('s:0:0', 3, 1);
  run(h, 450);
  /* The hold's offset: the hand keeps 20px ahead of where the line stands relative to where the pick came up. */
  const e0 = lo(h);
  for (let t = 0; t < 3000; t += 16) { h.move(1, 3 + (lo(h) - e0) + 20); h.tick(16); }
  assert.equal(h.view('s:0:0').strain, null);
  assert.ok(lo(h) > 200);
});

test('a roll left waiting needs no pick', () => {
  const h = make([piece()]);
  h.press('s:0:0', 3, 1);
  run(h, 450);
  follow(h, 1000);
  const where = lo(h);
  assert.ok(where > 60);
  h.release(1);
  assert.equal(h.view('s:0:0').rolls.length, 1, 'the roll waits at the peel line');
  assert.equal(h.view('s:0:0').rolls[0]!.x, where);
  assert.equal(h.press('s:0:0', where + 4, 1), 'peeling', 'no pick');
  assert.equal(h.view('s:0:0').corner, null);
  follow(h, 160);
  assert.ok(lo(h) > where + 5, `it carried on within a tenth of a second (${lo(h)} from ${where})`);
});

test('a roll left waiting is the saved peel line: loaded as a stretch with kind 1 it waits for a hand with no pick', () => {
  const h = make([piece({ stuck: [[80, 200, 3]] })]);
  assert.equal(h.view('s:0:0').rolls[0]!.x, 80);
  assert.equal(h.press('s:0:0', 84, 1), 'peeling');
});

test('the whole piece peeled drops the roll and says the strip is off', () => {
  const h = make([piece({ w: 60, stuck: [[0, 60, 0]] })]);
  h.press('s:0:0', 3, 1);
  run(h, 450);
  follow(h, 1200);
  const out = h.drain();
  assert.equal(out.filter((e) => e.kind === 'drop').length, 1);
  assert.equal(out.filter((e) => e.kind === 'off').length, 1);
  assert.deepEqual(h.view('s:0:0').stuck, []);
  assert.deepEqual(h.sharesOf('s:0'), []);
});

test('a strip of two pieces is off only once both are', () => {
  const two = [piece({ id: 's:0:0', w: 40, stuck: [[0, 40, 0]] }), piece({ id: 's:0:1', index: 1, w: 40, stuck: [[0, 40, 0]] })];
  const h = make(two);
  h.press('s:0:0', 3, 1);
  run(h, 450);
  follow(h, 800);
  h.release(1);
  const first = h.drain();
  assert.equal(first.filter((e) => e.kind === 'off').length, 0);
  assert.deepEqual(h.sharesOf('s:0'), [[0.5, 1, 3]], 'what is left starts where the line broke: a peel line, never a tear');
  h.press('s:0:1', 3, 1);
  run(h, 450);
  follow(h, 800, 10, 's:0:1');
  assert.equal(h.drain().filter((e) => e.kind === 'off').length, 1);
});

test('the keyboard picks for pickMs, then peels at pace, and cannot tear', () => {
  const h = make([piece({ w: 400, stuck: [[0, 400, 0]] })]);
  assert.equal(h.keyDown('s:0', 'peel'), true);
  run(h, 400);
  assert.equal(lo(h), 0);
  run(h, 50);
  const took = lo(h);
  assert.ok(took > 16, `the pick took its corner (${took})`);
  run(h, 1000);
  assert.ok(Math.abs(lo(h) - took - 90) < 4, `about one second at pace past the take (${lo(h) - took})`);
  assert.equal(h.view('s:0:0').strain, null);
  run(h, 3000);
  assert.equal(events(h, 'torn').length, 0);
  h.keyUp();
  assert.equal(h.view('s:0:0').rolls.length, 1, 'what is done is kept; the roll waits');
});

test('the keyboard takes the end that has a roll, else the start; held again it needs no pick', () => {
  const h = make([piece({ stuck: [[0, 120, 1]] })]);
  assert.equal(h.keyDown('s:0', 'peel'), true);
  run(h, 200);
  assert.ok(h.view('s:0:0').stuck[0]![1] < 120, 'peeled from the end whose roll waits, with no pick');
  h.keyUp();
  const fresh = make([piece()]);
  fresh.keyDown('s:0', 'peel');
  run(fresh, 460 + 500);
  assert.ok(lo(fresh) > 30);
});

test('pressing a covered piece says so and moves nothing', () => {
  const h = make([piece({ open: false })]);
  assert.equal(h.press('s:0:0', 3, 1), 'covered');
  assert.equal(events(h, 'covered').length, 1);
  run(h, 1000);
  assert.deepEqual(h.view('s:0:0').stuck, [[0, 200, 0]]);
  assert.equal(h.keyDown('s:0', 'peel'), false);
});

const chain = () => [piece({ id: 'a:0', strip: 'a', w: 100, stuck: [[0, 100, 0]], under: ['b:0'] }), piece({ id: 'b:0', strip: 'b', w: 80, open: false, stuck: [[0, 80, 0]] })];

test('a peek pulled 150px over [100, 80] lifts [100, 50]', () => {
  const h = make(chain(), false);
  assert.equal(h.press('a:0', 0, 1), 'peeking');
  h.move(1, 150);
  run(h, 16);
  assert.equal(h.view('a:0').lift!.lift, 100);
  assert.equal(h.view('b:0').lift!.lift, 50);
  assert.equal(h.view('a:0').lift!.side, 'a');
  assert.deepEqual(h.view('a:0').shown, [], 'the lifted tape is no longer over the words');
  assert.deepEqual(h.view('b:0').shown, [[50, 80, 0]]);
  assert.equal(h.drain().filter((e) => e.kind === 'change').length, 0, 'nothing a reader does is saved');
});

test('a peek spends no pull on a lower piece already peeled off: the next one with tape comes up after the top', () => {
  const h = make([
    piece({ id: 'a:0', strip: 'a', w: 100, stuck: [[0, 100, 0]], under: ['b:0', 'c:0'] }),
    piece({ id: 'b:0', strip: 'b', w: 80, open: false, stuck: [] }),
    piece({ id: 'c:0', strip: 'c', w: 60, open: false, stuck: [[0, 60, 0]] }),
  ], false);
  assert.equal(h.press('a:0', 0, 1), 'peeking');
  h.move(1, 150);
  run(h, 16);
  assert.equal(h.view('c:0').lift?.lift, 50);
});

test('a peek can come from the far end', () => {
  const h = make(chain(), false);
  h.press('a:0', 97, 1);
  h.move(1, 47);
  run(h, 16);
  assert.equal(h.view('a:0').lift!.side, 'b');
  assert.equal(h.view('a:0').lift!.lift, 53, 'the 3px between the grip and the end count');
});

test('a peek let go holds for the stay, then lays down at the settle speed, the last lifted first', () => {
  const h = make(chain(), false);
  h.press('a:0', 0, 1);
  h.move(1, 150);
  run(h, 16);
  h.release(1);
  run(h, 280);
  assert.equal(h.view('b:0').lift!.lift, 50, 'still up');
  run(h, 20);
  assert.equal(h.view('b:0').lift!.lift, 50, 'the stay is over now');
  run(h, 100);
  assert.ok(Math.abs(h.view('b:0').lift!.lift - 20) < 1.5, 'the last lifted lowers first');
  assert.equal(h.view('a:0').lift!.lift, 100);
  run(h, 1000);
  assert.equal(h.view('a:0').lift, null);
  assert.equal(h.view('b:0').lift, null);
  assert.equal(h.busy(), false);
});

test('a peek pressed again while laying down resumes from where it was, on any piece of the chain', () => {
  const h = make(chain(), false);
  h.press('a:0', 0, 1);
  h.move(1, 150);
  run(h, 16);
  h.release(1);
  run(h, 400);
  const lowered = h.view('b:0').lift!.lift;
  assert.ok(lowered < 50 && lowered > 0);
  assert.equal(h.press('b:0', 10, 2), 'peeking', 'a covered piece of a chain still up picks it up');
  run(h, 16);
  assert.ok(Math.abs(h.view('b:0').lift!.lift - lowered) < 0.5, 'from where it was');
  h.move(2, 40);
  run(h, 16);
  assert.ok(Math.abs(h.view('b:0').lift!.lift - (lowered + 30)) < 0.5);
});

test('reduced motion: the same stay, then it lays down at once', () => {
  const h = make(chain(), false, { reduced: true });
  h.press('a:0', 0, 1);
  h.move(1, 150);
  run(h, 16);
  h.release(1);
  run(h, 250);
  assert.equal(h.view('b:0').lift!.lift, 50);
  run(h, 100);
  assert.equal(h.view('a:0').lift, null);
});

test('a reader\'s held key lifts one piece\'s width every 0.45 seconds', () => {
  const h = make(chain(), false);
  assert.equal(h.keyDown('a', 'peek'), true);
  run(h, 450);
  assert.ok(Math.abs(h.view('a:0').lift!.lift - 100) < 4);
  run(h, 450);
  assert.ok(Math.abs(h.view('b:0').lift!.lift - 80) < 4 || h.view('b:0').lift!.lift > 70);
  h.keyUp();
  run(h, 5000);
  assert.equal(h.view('a:0').lift, null);
});

/** A strip that wraps onto two lines, with a lower strip's piece under its first line. */
const wrapped = (under: string[] = []) => [
  piece({ id: 's:0:0', strip: 's:0', index: 0, w: 100, stuck: [[0, 100, 0]], under }),
  piece({ id: 's:0:1', strip: 's:0', index: 1, w: 100, stuck: [[0, 100, 0]] }),
];

test('a reader\'s held key goes on from a wrapped strip\'s first line to its second, and lays both down on letting go', () => {
  const h = make(wrapped(), false);
  assert.equal(h.keyDown('s:0', 'peek'), true);
  run(h, 450);
  assert.ok(Math.abs(h.view('s:0:0').lift!.lift - 100) < 4, 'the first line is up');
  assert.ok((h.view('s:0:1').lift?.lift ?? 0) < 1, 'the second waits for the first');
  run(h, 450);
  assert.ok(h.view('s:0:1').lift!.lift > 70, `the second line lifts on the same hold (${h.view('s:0:1').lift?.lift})`);
  h.keyUp();
  run(h, 5000);
  assert.equal(h.view('s:0:0').lift, null);
  assert.equal(h.view('s:0:1').lift, null);
});

test('a reader\'s held key lifts what lies under a wrapped strip\'s first line before its second line', () => {
  const h = make([...wrapped(['b:0']), piece({ id: 'b:0', strip: 'b', w: 80, open: false, stuck: [[0, 80, 0]] })], false);
  h.keyDown('s:0', 'peek');
  run(h, 810);
  assert.ok(h.view('b:0').lift!.lift > 70, 'the strip under the first line is up');
  assert.ok((h.view('s:0:1').lift?.lift ?? 0) < 1, 'the second line waits for it');
  run(h, 450);
  assert.ok(h.view('s:0:1').lift!.lift > 70);
});

test('a reader\'s pointer peek on one line of a wrapped strip lifts only that line', () => {
  const h = make(wrapped(), false);
  h.press('s:0:0', 0, 1);
  h.move(1, 190);
  run(h, 16);
  assert.equal(h.view('s:0:0').lift!.lift, 100);
  assert.equal(h.view('s:0:1').lift, null);
});

/* A strip partly peeled has its roll waiting at the peel line: the roll is that end of the tape, and anchors it. */
const peeledFromStart = () => piece({ stuck: [[40, 200, 1 * 3 + 0]] });

test('a peek on a partly peeled strip lifts no further than the roll: the fold stops at the peel line', () => {
  const h = make([peeledFromStart()], false);
  h.press('s:0:0', 195, 1);
  h.move(1, -300);
  run(h, 16);
  assert.equal(h.view('s:0:0').lift!.side, 'b');
  assert.equal(h.view('s:0:0').lift!.lift, 160, 'only the 160px still stuck lifts');
  assert.equal(h.view('s:0:0').lift!.fold, 40, 'folded at the roll, never past it');
  assert.deepEqual(h.view('s:0:0').shown, []);
});

test('a peek never lifts from the end a roll anchors: a press near the roll lifts from the other end, from nothing', () => {
  const h = make([peeledFromStart()], false);
  assert.equal(h.press('s:0:0', 45, 1), 'peeking');
  run(h, 16);
  assert.equal(h.view('s:0:0').lift, null, 'the press alone lifts nothing');
  h.move(1, 15);
  run(h, 16);
  assert.equal(h.view('s:0:0').lift!.side, 'b', 'the free end comes up');
  assert.equal(h.view('s:0:0').lift!.lift, 30);
  assert.equal(h.view('s:0:0').lift!.fold, 170);
});

test('the author\'s drag near a waiting roll is a peek from the free end too', () => {
  const h = make([peeledFromStart()]);
  /* Far enough from the roll's grip (reach 18) that it is no peel: a peek. */
  assert.equal(h.press('s:0:0', 60, 1), 'peeking');
  h.move(1, 40);
  run(h, 16);
  assert.equal(h.view('s:0:0').lift!.side, 'b');
  assert.equal(h.view('s:0:0').lift!.lift, 20);
});

test('a key\'s peek on a strip peeled from its start lifts from its end, and no further than the roll', () => {
  const h = make([peeledFromStart()], false);
  assert.equal(h.keyDown('s:0', 'peek'), true);
  run(h, 2000);
  assert.equal(h.view('s:0:0').lift!.side, 'b');
  assert.equal(h.view('s:0:0').lift!.lift, 160);
  assert.equal(h.view('s:0:0').lift!.fold, 40);
});

test('a piece under a peek lifts from its own free end when a roll anchors the carrier\'s side of it', () => {
  const h = make([
    piece({ id: 'a:0', strip: 'a', w: 100, stuck: [[0, 100, 0]], under: ['b:0'] }),
    piece({ id: 'b:0', strip: 'b', w: 100, open: false, stuck: [[30, 100, 1 * 3 + 0]] }),
  ], false);
  h.press('a:0', 0, 1);
  h.move(1, 300);
  run(h, 16);
  assert.equal(h.view('b:0').lift!.side, 'b');
  assert.equal(h.view('b:0').lift!.lift, 70);
  assert.equal(h.view('b:0').lift!.fold, 30);
});

test('rolls at both ends: a peek comes from the nearer one as before, and stops at the other', () => {
  const h = make([piece({ stuck: [[40, 160, 1 * 3 + 1]] })], false);
  h.press('s:0:0', 45, 1);
  h.move(1, 400);
  run(h, 16);
  assert.equal(h.view('s:0:0').lift!.side, 'a');
  assert.equal(h.view('s:0:0').lift!.lift, 120);
  assert.equal(h.view('s:0:0').lift!.fold, 160);
});

test('shares go back through fromPieces: clamped, rounded to four places, and a cut edge kind 0 away from the ends becomes a peel line', () => {
  const h = make([piece({ id: 's:0:0', w: 100, stuck: [[0, 100, 0]] }), piece({ id: 's:0:1', index: 1, w: 100, stuck: [[0, 100, 0]] })]);
  assert.deepEqual(h.sharesOf('s:0'), [[0, 1, 0]]);
  h.sync([piece({ id: 's:0:0', w: 100, stuck: [[33.333333, 100, 3]] }), piece({ id: 's:0:1', index: 1, w: 100, stuck: [[0, 100.0000001, 0]] })]);
  assert.deepEqual(h.sharesOf('s:0'), [[0.1667, 1, 3]]);
});

test('a start that rounds to just under the last stretch\'s end moves up to it; the stretch is dropped only if that leaves nothing', () => {
  const h = make([piece({ id: 's:0:0', w: 100, stuck: [[0, 20.02, 0], [20.0, 100, 0]] }), piece({ id: 's:0:1', index: 1, w: 100, stuck: [] })]);
  assert.deepEqual(h.sharesOf('s:0'), [[0, 0.1001, 1], [0.1001, 0.5, 4]]);
  const gone = make([piece({ id: 's:0:0', w: 100, stuck: [[0, 20.02, 0], [20.0, 20.01, 0]] }), piece({ id: 's:0:1', index: 1, w: 100, stuck: [] })]);
  assert.equal(gone.sharesOf('s:0').length, 1);
});

test('a peel that finishes its piece with the pointer still down lets that hand go: the next press works and the loop is idle', () => {
  const h = make([piece({ w: 60, stuck: [[0, 60, 0]] }), piece({ id: 's:0:1', index: 1, w: 60, stuck: [[0, 60, 0]] })]);
  h.press('s:0:0', 3, 1);
  run(h, 450);
  follow(h, 1200);
  assert.deepEqual(h.view('s:0:0').stuck, []);
  assert.equal(h.busy(), false);
  assert.equal(h.press('s:0:1', 3, 2), 'pending');
});

test('a held pointer with nothing to do lets the loop rest, and a move wakes it: after a tear, and a peek held still', () => {
  const t = make([piece({ w: 400, stuck: [[0, 400, 0]] })]);
  t.press('s:0:0', 3, 1);
  run(t, 450);
  t.move(1, 300);
  run(t, 2500);
  assert.equal(events(t, 'torn').length, 1);
  assert.equal(t.busy(), false, 'torn, hand still down');
  const p = make(chain(), false);
  p.press('a:0', 0, 1);
  p.move(1, 50);
  run(p, 32);
  assert.equal(p.busy(), false, 'held still');
  p.move(1, 60);
  assert.equal(p.busy(), true, 'a move wakes it');
  run(p, 32);
  assert.equal(p.view('a:0').lift!.lift, 60);
});

test('the author on a held piece peeks as a reader: lifts and lays back, no change, no tear; unheld by sync, the same press peels', () => {
  const h = make([piece({ held: true })]);
  assert.equal(h.press('s:0:0', 3, 1), 'peeking');
  h.move(1, 150);
  run(h, 3000);
  assert.ok(h.view('s:0:0').lift, 'it lifts');
  h.release(1);
  run(h, 3000);
  assert.equal(h.view('s:0:0').lift, null, 'and lays back down');
  assert.deepEqual(h.drain(), [], 'no change, no tear');
  assert.equal(h.keyDown('s:0', 'peek'), true);
  h.keyUp();
  run(h, 3000);
  assert.deepEqual(h.drain().filter((e) => e.kind === 'change' || e.kind === 'torn'), [], 'a key hold peeks too');
  h.sync([piece({ held: false })]);
  assert.equal(h.press('s:0:0', 3, 1), 'pending');
});

/* Autocorrect's feel (docs/plans/2026-11-20-autocorrect-feel-plan.md, Task 2): peek or pick, unroll, drops. */

test('an author\'s press at an end that moves past slop within 300ms is a peek: a flap lifts, nothing changes', () => {
  const h = make([piece()]);
  assert.equal(h.press('s:0:0', 3, 1), 'pending');
  run(h, 100);
  assert.equal(h.view('s:0:0').corner, null, 'no corner yet');
  h.move(1, 40);
  run(h, 200);
  assert.equal(h.view('s:0:0').corner, null, 'the pick is dropped');
  assert.equal(h.view('s:0:0').lift?.lift, 40, 'the peek lifts from where the hand went down (3), pulled to 40');
  assert.deepEqual(h.drain(), [], 'no change, no pick');
  assert.deepEqual(h.view('s:0:0').stuck, [[0, 200, 0]]);
  h.release(1);
  run(h, 3000);
  assert.equal(h.view('s:0:0').lift, null, 'and it lays back down');
});

test('a movement within slop leaves the press pending; held still for pickMs it says picked once, then a drag peels', () => {
  const h = make([piece({ w: 400, stuck: [[0, 400, 0]] })]);
  assert.equal(h.press('s:0:0', 3, 1), 'pending');
  h.move(1, 8);
  run(h, 440);
  assert.equal(events(h, 'picked').length, 0);
  run(h, 20);
  assert.deepEqual(h.drain().filter((e) => e.kind === 'picked'), [{ kind: 'picked', piece: 's:0:0' }]);
  run(h, 500);
  assert.equal(events(h, 'picked').length, 0, 'once');
  follow(h, 800);
  assert.ok(lo(h) > 30, `a drag now peels (${lo(h)})`);
  assert.equal(h.view('s:0:0').lift, null, 'and does not peek');
  assert.ok(h.drain().some((e) => e.kind === 'change'));
});

test('the corner is null for the first cornerDelayMs of a pick, then runs 0 to 1 until the pick is up', () => {
  const h = make([piece()]);
  h.press('s:0:0', 3, 1);
  run(h, 100);
  assert.equal(h.view('s:0:0').corner, null);
  run(h, 200);
  const t = h.view('s:0:0').corner!.t;
  assert.ok(Math.abs(t - 0.5) < 0.06, `halfway between the delay and the pick (${t})`);
});

test('a roll in hand follows the hand back at no more than pace, never strains or tears, and stops where a roll fell', () => {
  const h = make([piece({ w: 400, stuck: [[120, 400, 3]], drops: [10] })]);
  assert.equal(h.press('s:0:0', 124, 1), 'peeling');
  h.move(1, 0);
  let last = lo(h);
  for (let i = 0; i < 62; i++) {
    h.tick(16);
    const now = lo(h);
    assert.ok(last - now <= 90 * 0.016 + 1e-6, `no faster than pace (${last - now})`);
    assert.equal(h.view('s:0:0').strain, null);
    last = now;
  }
  assert.ok(Math.abs(lo(h) - 30) < 3, `a second back is 90px of the 120 (${lo(h)})`);
  run(h, 3000);
  assert.equal(lo(h), 10, 'it stops at the drop, not the end');
  assert.equal(events(h, 'torn').length, 0);
  assert.equal(h.view('s:0:0').rolls.length, 0, 'the roll is all back');
  assert.deepEqual(h.dropsOf('s:0'), [0.025]);
});

test('a roll unrolled to the strip\'s end is the play as it landed: kind 0, whole, with no drops', () => {
  const h = make([piece({ stuck: [[80, 200, 3]] })]);
  assert.equal(h.press('s:0:0', 84, 1), 'peeling');
  h.move(1, 0);
  run(h, 2000);
  assert.deepEqual(h.view('s:0:0').stuck, [[0, 200, 0]]);
  assert.deepEqual(h.sharesOf('s:0'), [[0, 1, 0]], 'a whole strip of kind 0 is the untouched model');
  assert.deepEqual(h.dropsOf('s:0'), []);
  assert.ok(h.drain().some((e) => e.kind === 'change'), 'every step is a change');
});

test('an unroll that reaches a neighbor stretch joins them with their outer kinds', () => {
  const h = make([piece({ stuck: [[0, 60, 0], [100, 200, 3]] })]);
  h.press('s:0:0', 104, 1);
  h.move(1, 0);
  run(h, 1000);
  assert.deepEqual(h.view('s:0:0').stuck, [[0, 200, 0]]);
});

test('a tear, then a new pick, then an unroll, stops at the tear, not at the strip\'s end', () => {
  const h = make([piece({ w: 400, stuck: [[0, 400, 0]] })]);
  h.press('s:0:0', 3, 1);
  run(h, 450);
  h.move(1, 300);
  run(h, 2500);
  assert.equal(events(h, 'torn').length, 1);
  const at = lo(h);
  assert.equal(h.dropsOf('s:0').length, 1, 'the tear is a drop');
  h.release(1);
  assert.equal(h.press('s:0:0', at + 4, 2), 'pending');
  run(h, 460);
  for (let t = 0; t < 1000; t += 16) { h.move(2, lo(h) + 10); h.tick(16); }
  const far = lo(h);
  assert.ok(far > at + 40);
  h.release(2);
  assert.equal(h.press('s:0:0', far + 4, 3), 'peeling');
  h.move(3, 0);
  run(h, 4000);
  assert.ok(Math.abs(lo(h) - at) < 0.01, `back to the tear, not the end (${lo(h)} from ${at})`);
  assert.equal(h.view('s:0:0').stuck[0]![2] % 3, 0);
  assert.equal(Math.floor(h.view('s:0:0').stuck[0]![2] / 3), 2, 'the end where a roll fell is a tear again');
  assert.deepEqual(h.dropsOf('s:0'), [Math.round((at / 400) * 10_000) / 10_000]);
});

test('a finished piece drops its far end; shares of drops join over pieces and leave out those inside a stuck stretch', () => {
  const two = [piece({ id: 's:0:0', w: 40, stuck: [[0, 40, 0]] }), piece({ id: 's:0:1', index: 1, w: 40, stuck: [[0, 40, 0]] })];
  const h = make(two);
  h.press('s:0:0', 3, 1);
  run(h, 450);
  follow(h, 800);
  assert.deepEqual(h.dropsOf('s:0'), [0.5]);
  const inside = make([piece({ w: 100, stuck: [[0, 100, 0]], drops: [30, 100] })]);
  assert.deepEqual(inside.dropsOf('s:0'), [1], 'a drop strictly inside a stuck stretch is no drop');
});

test('keyDown unroll takes the first waiting roll at pace, and is false with none', () => {
  assert.equal(make([piece()]).keyDown('s:0', 'unroll'), false);
  const h = make([piece({ stuck: [[100, 200, 3]] })]);
  assert.equal(h.keyDown('s:0', 'unroll'), true);
  run(h, 1000);
  assert.ok(Math.abs(lo(h) - 10) < 3, `a second at pace (${lo(h)})`);
  run(h, 2000);
  assert.deepEqual(h.view('s:0:0').stuck, [[0, 200, 0]]);
  h.keyUp();
});

test('keyDown peek, as the author out of the hold, peeks; peel picks and says so', () => {
  const h = make([piece()]);
  assert.equal(h.keyDown('s:0', 'peek'), true);
  run(h, 450);
  assert.ok(h.view('s:0:0').lift, 'it lifts');
  h.keyUp();
  run(h, 3000);
  assert.deepEqual(h.drain(), [], 'no change');
  assert.equal(h.keyDown('s:0', 'peel'), true);
  run(h, 460);
  assert.deepEqual(h.drain().filter((e) => e.kind === 'picked'), [{ kind: 'picked', piece: 's:0:0' }]);
  h.keyUp();
  assert.equal(make([piece({ held: true })]).keyDown('s:0', 'peel'), false, 'a peel is refused while held');
});

test('an unroll with less rolled than the distance to its root goes back at pace, not in one jump', () => {
  const h = make([piece({ w: 400, stuck: [[100, 400, 6]] })]);
  assert.equal(h.press('s:0:0', 104, 1), 'pending');
  run(h, 460);
  for (let t = 0; t < 2000 && lo(h) < 150; t += 16) { h.move(1, lo(h) + 10); h.tick(16); }
  const far = lo(h);
  assert.ok(far >= 150);
  h.move(1, 0);
  run(h, 800);
  assert.ok(Math.abs(far - lo(h) - 72) < 6, `0.8 seconds at pace is about 72px, not a jump to the end (${far} to ${lo(h)})`);
  assert.ok(h.view('s:0:0').stuck[0]![2] % 3 === 0 && Math.floor(h.view('s:0:0').stuck[0]![2] / 3) === 1, 'still a peel line');
});

/* The pending press: each ends in exactly one of peek, pick or nothing, and never in a stray change. */

test('a move of exactly slop stays pending, and the pick still completes', () => {
  const h = make([piece({ w: 400, stuck: [[0, 400, 0]] })]);
  assert.equal(h.press('s:0:0', 3, 1), 'pending');
  h.move(1, 3 + 8);
  run(h, 500);
  assert.equal(h.view('s:0:0').lift, null, 'no peek');
  assert.equal(events(h, 'picked').length, 1, 'the pick completed');
  assert.equal(h.drain().filter((e) => e.kind === 'change').length, 0);
});

test('a move past slop on the tick the pick completes ends in exactly one outcome, in either call order', () => {
  /* Stepped to pickMs, then moved: the pick is up, so the hand peels (a pick, no peek). */
  const a = make([piece({ w: 400, stuck: [[0, 400, 0]] })]);
  a.press('s:0:0', 3, 1);
  run(a, 450);
  a.move(1, 3 + 20);
  const aOut = a.drain();
  assert.equal(aOut.filter((e) => e.kind === 'picked').length, 1, 'picked once');
  assert.equal(a.view('s:0:0').lift, null, 'and not a peek');
  assert.equal(aOut.filter((e) => e.kind === 'change').length, 1, 'the pick\'s own take is the one change; the move adds none');
  /* Moved, then stepped: the move made it a peek, so the step has no pick to finish. */
  const b = make([piece({ w: 400, stuck: [[0, 400, 0]] })]);
  b.press('s:0:0', 3, 1);
  run(b, 434);
  b.move(1, 3 + 20);
  run(b, 16);
  assert.deepEqual(b.drain(), [], 'no pick, no change');
  assert.ok(b.view('s:0:0').lift, 'a peek');
  assert.deepEqual(b.view('s:0:0').stuck, [[0, 400, 0]]);
});

test('a release during the corner delay ends in nothing at all', () => {
  const h = make([piece()]);
  h.press('s:0:0', 3, 1);
  run(h, 100);
  h.release(1);
  run(h, 1000);
  assert.deepEqual(h.drain(), []);
  assert.equal(h.view('s:0:0').corner, null);
  assert.equal(h.view('s:0:0').lift, null);
});

test('an unroll that joins a neighbor stretch leaves shares and drops the card accepts', () => {
  const h = make([piece({ stuck: [[0, 60, 0], [100, 200, 3]] })]);
  h.press('s:0:0', 104, 1);
  h.move(1, 0);
  run(h, 1000);
  const state = { peeled: [], stuck: { '0': h.sharesOf('s:0') }, ...(h.dropsOf('s:0').length ? { drops: { '0': h.dropsOf('s:0') } } : {}) };
  assert.equal(autocorrect.validateState!(state).ok, true, JSON.stringify(state));
});

test('a join keeps the outer kinds, not the inner ones', () => {
  const h = make([piece({ stuck: [[20, 60, 4], [100, 200, 5]] })]);
  assert.equal(h.press('s:0:0', 104, 1), 'peeling');
  h.move(1, 0);
  run(h, 1000);
  assert.deepEqual(h.view('s:0:0').stuck, [[20, 200, 5]], 'kinds 1 at the start and 2 at the end');
  const state = { peeled: [], stuck: { '0': h.sharesOf('s:0') } };
  assert.equal(autocorrect.validateState!(state).ok, true, JSON.stringify(state));
});

/* How far tape moved (docs/plans/2026-11-30-autocorrect-sounds-plan.md, Task 2): what `travel()` says since it was last asked. */

const ZERO = { lift: 0, lay: 0, peel: 0, unroll: 0, starts: 0, corner: 0 };

test('travel: a hand drag on a reader\'s peek is a lift equal to the pull\'s change and one start; asking again gives zeros', () => {
  const h = make(chain(), false);
  h.press('a:0', 0, 1);
  h.move(1, 150);
  run(h, 16);
  assert.deepEqual(h.travel(), { ...ZERO, lift: 150, starts: 1 });
  assert.deepEqual(h.travel(), ZERO, 'it resets, as drain does');
  h.move(1, 90);
  run(h, 16);
  const back = h.travel();
  assert.ok(Math.abs(back.lift - 60) < 1e-6, `dragging back lifts the distance, whichever way (${back.lift})`);
  assert.deepEqual({ ...back, lift: 0 }, ZERO, 'and starts nothing');
});

test('travel: a let-go peek past peekStayMs lays down: lay, and no lift', () => {
  const h = make(chain(), false);
  h.press('a:0', 0, 1);
  h.move(1, 150);
  run(h, 16);
  h.release(1);
  h.travel();
  run(h, 1500);
  const t = h.travel();
  assert.ok(Math.abs(t.lay - 150) < 1e-6, `it laid down what it had lifted (${t.lay})`);
  assert.equal(t.lift, 0);
  assert.equal(t.starts, 0);
});

test('travel: the same under reduced motion lays down at once, so lay is 0', () => {
  const h = make(chain(), false, { reduced: true });
  h.press('a:0', 0, 1);
  h.move(1, 150);
  run(h, 16);
  h.release(1);
  h.travel();
  run(h, 1500);
  assert.deepEqual(h.travel(), ZERO);
  assert.equal(h.view('a:0').lift, null, 'it did lay down');
});

test('travel: an author\'s pick then peel is peel, equal to the stretch\'s change, and no lift', () => {
  const h = make([piece({ w: 400, stuck: [[0, 400, 0]] })]);
  h.press('s:0:0', 3, 1);
  run(h, 450);
  h.travel();
  const e0 = lo(h);
  for (let i = 0; i < 31; i++) { h.move(1, 3 + (lo(h) - e0) + 10); h.tick(16); }
  const t = h.travel();
  assert.ok(lo(h) - e0 > 20);
  assert.ok(Math.abs(t.peel - (lo(h) - e0)) < 1e-6, `peel ${t.peel} is the line's move ${lo(h) - e0}, the take not counted`);
  assert.equal(t.lift, 0);
  assert.equal(t.starts, 0);
  assert.equal(t.unroll, 0);
});

test('travel: a hand dragged behind the line is unroll', () => {
  const h = make([piece({ w: 400, stuck: [[120, 400, 3]], drops: [10] })]);
  assert.equal(h.press('s:0:0', 124, 1), 'peeling');
  h.move(1, 0);
  run(h, 400);
  const t = h.travel();
  assert.ok(t.unroll > 0);
  assert.ok(Math.abs(t.unroll - (120 - lo(h))) < 1e-6, `unroll ${t.unroll} is the line's move back ${120 - lo(h)}`);
  assert.equal(t.peel, 0);
  assert.equal(t.lift, 0);
});

test('travel: a held key peeks a piece\'s width every 0.45 seconds, as lift', () => {
  const h = make(chain(), false);
  h.keyDown('a', 'peek');
  run(h, 450);
  const t = h.travel();
  assert.ok(Math.abs(t.lift - 100) < 4, `a piece's width (${t.lift})`);
  assert.equal(t.starts, 1);
  assert.equal(t.lay, 0);
});

test('travel: pressing a peek that is still up and pulling on is no second start', () => {
  const h = make(chain(), false);
  h.press('a:0', 0, 1);
  h.move(1, 150);
  run(h, 16);
  h.release(1);
  run(h, 100);
  h.travel();
  assert.equal(h.press('b:0', 10, 2), 'peeking');
  h.move(2, 40);
  run(h, 16);
  const t = h.travel();
  assert.equal(t.starts, 0, 'the peek was already up');
  assert.ok(t.lift > 0);
});

test('travel: a press away from the end lifts the flap to the hand at once, which is a start and no lift; the hand\'s own move is the lift', () => {
  const h = make(chain(), false);
  assert.equal(h.press('a:0', 40, 1), 'peeking');
  run(h, 16);
  assert.deepEqual(h.travel(), { ...ZERO, starts: 1 }, 'the jump to the hand is not the hand moving, so it cannot make a start sound fast');
  h.move(1, 70);
  run(h, 16);
  const t = h.travel();
  assert.ok(Math.abs(t.lift - 30) < 1e-6, `the hand moved 30 (${t.lift})`);
});

test('travel: a pick held still is corner time from cornerDelayMs until the pick is up, and none after', () => {
  const h = make([piece()]);
  h.press('s:0:0', 3, 1);
  run(h, 96);
  assert.equal(h.travel().corner, 0, 'no corner before the delay');
  run(h, 208);
  assert.ok(Math.abs(h.travel().corner - (304 - SETTINGS.cornerDelayMs)) < 1e-6);
  run(h, 400);
  assert.ok(Math.abs(h.travel().corner - (SETTINGS.pickMs - 304)) < 1e-6, 'it stops when the pick is up');
  assert.equal(events(h, 'picked').length, 1);
  run(h, 100);
  assert.equal(h.travel().corner, 0);
});

test('lifted: false for a bare press, a hover and a pending pick; true once a peek has pull, and a held key\'s peek lifts as it goes', () => {
  const peek = make([piece()], false);
  assert.equal(peek.lifted(), false);
  assert.equal(peek.press('s:0:0', 100, 1), 'peeking');
  run(peek, 100);
  assert.equal(peek.lifted(), false, 'pressed, nothing pulled');
  peek.move(1, 40);
  assert.equal(peek.lifted(), false, 'a move alone pulls nothing until the frame');
  run(peek, 32);
  assert.equal(peek.lifted(), true);

  const pending = make([piece()]);
  assert.equal(pending.press('s:0:0', 3, 1), 'pending');
  run(pending, 200);
  assert.equal(pending.lifted(), false, 'a pick not yet up lifts nothing');
  pending.move(1, 60);
  run(pending, 32);
  assert.equal(pending.lifted(), true, 'moved before the pick was up it is a peek, pulled');

  const key = make([piece()], false);
  assert.equal(key.keyDown('s:0', 'peek'), true);
  assert.equal(key.lifted(), false);
  run(key, 100);
  assert.equal(key.lifted(), true);
});

test('lifted: a bare press let go, and its flap laid down again, never says a strip was pulled', () => {
  const h = make([piece()], false);
  assert.equal(h.press('s:0:0', 100, 1), 'peeking');
  run(h, 100);
  h.release(1);
  for (let i = 0; i < 80; i++) { run(h, 16); assert.equal(h.lifted(), false); }
});

/* The true edge (docs/plans/2026-12-13-autocorrect-true-edge-plan.md, Task 2): a finished pick takes its corner. */
const WHOLE = [[0, 200, 0]] as const;
const edgeOf = (h: Hands, id = 's:0:0') => h.view(id).stuck[0]![0];
const pickAt = (h: Hands, x = 3) => { assert.equal(h.press('s:0:0', x, 1), 'pending'); run(h, 450); };

test('a finished pick takes its corner: the edge moves in, a peel line, one change, a live roll rooted at the end, no corner', () => {
  const h = make([piece()]);
  pickAt(h);
  const e0 = edgeOf(h);
  assert.ok(e0 > 16 && e0 < 25, `the take (${e0})`);
  assert.deepEqual(kinds(h), [[1, 0]]);
  const v = h.view('s:0:0');
  assert.deepEqual(v.rolls, [{ x: e0, side: 'a', rolled: e0, live: true, from: 0, cut: 0 }]);
  assert.equal(v.corner, null);
  assert.equal(h.travel().peel, 0, 'the take is not travel');
});

test('a hand held still after the pick moves nothing, however long', () => {
  const h = make([piece()]);
  pickAt(h);
  const before = h.view('s:0:0').stuck.map((s) => [...s]);
  run(h, 2000);
  assert.deepEqual(h.view('s:0:0').stuck.map((s) => [...s]), before);
  assert.equal(h.view('s:0:0').strain, null);
});

test('the hold\'s offset does not outlive the hold: after letting go, a waiting roll grabbed 5px ahead comes to the hand', () => {
  const h = make([piece()]);
  pickAt(h);
  h.release(1);
  run(h, 100);
  const e = edgeOf(h);
  assert.equal(h.press('s:0:0', e + 5, 2), 'peeling');
  run(h, 1000);
  assert.ok(Math.abs(edgeOf(h) - (e + 5)) < 0.5, `the line came to the hand (${edgeOf(h)})`);
});

test('a resize mid-hold lets the hold go; a later grab has no offset', () => {
  const h = make([piece()]);
  pickAt(h);
  h.move(1, 40);
  assert.equal(h.sync([piece({ w: 300, stuck: [[0, 300, 0]] })]), true);
  assert.equal(h.occupied(), false, 'the hand is let go');
  h.release(1);
  assert.equal(h.press('s:0:0', 3, 2), 'pending');
  run(h, 450);
  const e0 = edgeOf(h);
  run(h, 1000);
  assert.equal(edgeOf(h), e0, 'a still hand moves nothing on the new hold');
});

test('a sync mid-hold keeps the held piece\'s own model and moves nothing; let go, the next sync retakes the spec\'s, and the next grab has no offset', () => {
  const h = make([piece()]);
  pickAt(h);
  const held = edgeOf(h);
  assert.ok(held > 0, 'the pick took its corner');
  assert.equal(h.sync([piece({ stuck: [[60, 200, 3]] })]), false, 'a hand on the piece: the spec\'s model is not taken');
  run(h, 1000);
  assert.equal(edgeOf(h), held, 'a still hand after a mid-hold sync moves nothing');
  h.release(1);
  h.sync([piece({ stuck: [[60, 200, 3]] })]);
  assert.equal(edgeOf(h), 60, 'let go, the spec\'s model is taken');
  assert.equal(h.press('s:0:0', 65, 2), 'peeling');
  run(h, 1000);
  assert.ok(Math.abs(edgeOf(h) - 65) < 0.5, `the grabbed line comes to the hand (${edgeOf(h)})`);
});

test('a second pointer is refused mid-hold, and a key cannot begin one', () => {
  const h = make([piece()]);
  pickAt(h);
  assert.equal(h.press('s:0:0', 100, 2), 'busy');
  assert.equal(h.keyDown('s:0', 'peel'), false);
  h.release(1);
  assert.equal(h.keyDown('s:0', 'peel'), true, 'the waiting roll is taken by a key with no pick or offset');
  const e = edgeOf(h);
  run(h, 1000);
  assert.ok(Math.abs(edgeOf(h) - e - 90) < 4, 'at pace, from the line');
});

test('two picks on one short stretch, one at each end, either order, still leave KEEP and each took something', () => {
  for (const [first, second] of [[3, 28], [28, 3]] as const) {
    const h = make([piece({ w: 30, stuck: [[0, 30, 0]] })]);
    pickAt(h, first);
    h.release(1);
    assert.equal(h.drain().filter((e) => e.kind === 'change').length, 1, `the pick at ${first} said a change`);
    assert.equal(h.press('s:0:0', second, 2), 'pending');
    run(h, 450);
    const [a, b] = h.view('s:0:0').stuck[0]!;
    assert.ok(a > 0 && b < 30, `both ends took something (${a}, ${b})`);
    assert.ok(b - a >= 4 - 1e-9, `a stretch of ${b - a} is left`);
    assert.equal(h.view('s:0:0').stuck.length, 1);
  }
});

test('a picked corner let go anchors its end: a reader\'s drag near it lifts from the other end', () => {
  const h = make([piece()]);
  pickAt(h);
  h.release(1);
  const e = edgeOf(h);
  /* A piece held by its author peeks as a reader does, so the press near the corner is a peek. */
  h.sync([piece({ held: true, stuck: h.view('s:0:0').stuck.map((s) => [s[0], s[1], s[2]] as const) })]);
  assert.equal(h.press('s:0:0', e + 5, 1), 'peeking');
  h.move(1, e - 15);
  run(h, 16);
  assert.equal(h.view('s:0:0').lift!.side, 'b', 'the end the roll waits at is anchored; the free end comes up');
});

test('a pick on a stretch KEEP long or less takes nothing and says no change; the rest of the hold has no offset', () => {
  const h = make([piece({ w: 4, stuck: [[0, 4, 0]] })]);
  pickAt(h, 1);
  assert.deepEqual(h.view('s:0:0').stuck, [[0, 4, 0]]);
  assert.deepEqual(h.drain().filter((e) => e.kind === 'change'), []);
  // As on main: the line comes to the hand itself, so a hand held still at x 1 draws it to 1 (an offset would hold it at 0).
  h.move(1, 1);
  run(h, 1000);
  assert.ok(Math.abs(lo(h) - 1) < 0.5, `the line went to the hand (${lo(h)})`);
});

test('on a piece 20 wide the take leaves room: [[16, 20, 3]]', () => {
  const h = make([piece({ w: 20, stuck: [[0, 20, 0]] })]);
  pickAt(h);
  assert.deepEqual(h.view('s:0:0').stuck, [[16, 20, 3]]);
});

test('the far end: the roll is rooted at the width, and a hand moved back past the end makes the stretch whole again', () => {
  const h = make([piece()]);
  assert.equal(h.press('s:0:0', 197, 1), 'pending');
  run(h, 450);
  const [, b] = h.view('s:0:0').stuck[0]!;
  assert.ok(b < 184);
  const r = h.view('s:0:0').rolls;
  assert.equal(r.length, 1);
  assert.deepEqual({ ...r[0]!, rolled: 0 }, { x: b, side: 'b', rolled: 0, live: true, from: 200, cut: 0 });
  assert.ok(Math.abs(r[0]!.rolled - (200 - b)) < 1e-9);
  h.move(1, 197 + 100);
  run(h, 2000);
  assert.deepEqual(h.view('s:0:0').stuck, WHOLE);
  assert.deepEqual(h.sharesOf('s:0'), [[0, 1, 0]]);
});

test('a key\'s pick takes the corner, then the line goes on at pace', () => {
  const h = make([piece()]);
  assert.equal(h.keyDown('s:0', 'peel'), true);
  run(h, 450);
  const e0 = edgeOf(h);
  assert.ok(e0 > 16, `the corner was taken (${e0})`);
  run(h, 200);
  assert.ok(edgeOf(h) > e0 && edgeOf(h) <= e0 + 22.5 + 1e-6);
});

test('a tear\'s pick reads its own outline: the roll is rooted at the drop with cut 2, and unrolls back to the tear', () => {
  const h = make([piece({ stuck: [[50, 200, 6]], drops: [50] })]);
  assert.equal(h.press('s:0:0', 50, 1), 'pending');
  run(h, 450);
  const r = h.view('s:0:0').rolls[0]!;
  assert.equal(r.from, 50);
  assert.equal(r.cut, 2);
  h.move(1, -50);
  run(h, 2000);
  assert.deepEqual(h.view('s:0:0').stuck, [[50, 200, 6]]);
});

test('the roots: a neighbor stretch is cut 1, a drop is cut 2, the piece\'s end is cut 0', () => {
  assert.deepEqual(make([piece({ stuck: [[0, 80, 0], [120, 200, 3]] })]).view('s:0:0').rolls, [{ x: 120, side: 'a', rolled: 40, live: false, from: 80, cut: 1 }]);
  assert.deepEqual(make([piece({ stuck: [[100, 200, 3]], drops: [40] })]).view('s:0:0').rolls, [{ x: 100, side: 'a', rolled: 60, live: false, from: 40, cut: 2 }]);
  assert.deepEqual(make([piece({ stuck: [[0, 150, 1]] })]).view('s:0:0').rolls, [{ x: 150, side: 'b', rolled: 50, live: false, from: 200, cut: 0 }]);
});

test('a waiting roll at the far end, grabbed with no pick, comes to the hand: the line goes in from the right', () => {
  const h = make([piece({ stuck: [[0, 120, 1]] })]);
  assert.equal(h.press('s:0:0', 116, 1), 'peeling');
  h.move(1, 100);
  run(h, 2000);
  assert.deepEqual(h.view('s:0:0').stuck, [[0, 100, 1]], 'the line stands at the hand, not torn and not past it');
  assert.equal(h.view('s:0:0').strain, null);
});

test('a hold on a pick that took nothing shows a live roll of nothing at the picked edge, at either end', () => {
  for (const [x, side, at] of [[1, 'a', 0], [3, 'b', 4]] as const) {
    const h = make([piece({ w: 4, stuck: [[0, 4, 0]] })]);
    pickAt(h, x);
    assert.deepEqual(h.view('s:0:0').stuck, [[0, 4, 0]], 'nothing was taken');
    assert.deepEqual(h.view('s:0:0').rolls, [{ x: at, side, rolled: 0, live: true, from: at, cut: 0 }], `the ${side} end`);
  }
});
