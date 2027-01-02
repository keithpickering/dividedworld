/** Deplatformer's noises, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): what each thing that happens sounds like. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { noisesOf, slotOf, type Context, type Happening, type Noise } from './noises.ts';

const context = (over: Partial<Context> = {}): Context => ({ chance: () => 0.5, held: 1, rubbing: false, ...over });
const names = (e: Happening, c = context()) => noisesOf(e, c).map((h) => h.noise);

describe('each event', () => {
  const cases: readonly (readonly [Happening, readonly Noise[]])[] = [
    [{ is: 'jump', how: 'jump' }, ['jump']], [{ is: 'jump', how: 'double' }, ['jump']], [{ is: 'jump', how: 'triple' }, ['jump', 'away']],
    [{ is: 'jump', how: 'flip' }, ['jump', 'away']], [{ is: 'jump', how: 'kick' }, ['jump', 'land']],
    [{ is: 'skid' }, ['shove']], [{ is: 'slip' }, ['slip']], [{ is: 'step' }, ['step']], [{ is: 'warns' }, ['step']], [{ is: 'falling' }, ['fall']],
    [{ is: 'land', fell: 2 }, ['land']], [{ is: 'land', fell: 0.4 }, []], [{ is: 'fall', fell: 9 }, ['flop']],
    [{ is: 'take', item: 0 }, ['get']], [{ is: 'loose', item: 0, why: 'hit' }, ['away']], [{ is: 'back', item: 0 }, []],
    [{ is: 'shove', ad: 0 }, ['shove']], [{ is: 'off', ad: 0 }, ['away']], [{ is: 'shut', ad: 0, opened: null }, ['squash']],
    [{ is: 'called' }, ['bell']], [{ is: 'thrown' }, ['chair']], [{ is: 'clang' }, ['clang']], [{ is: 'hit' }, ['hit']], [{ is: 'peel', tape: 0 }, ['peel']], [{ is: 'star' }, ['star']],
  ];
  for (const [event, want] of cases) {
    test(`${event.is}${'how' in event ? ` ${event.how}` : ''}`, () => assert.deepEqual(names(event), want));
  }
});

test('a jump is a little higher for each of the chain', () => {
  const rate = (how: 'jump' | 'double' | 'triple') => noisesOf({ is: 'jump', how }, context())[0]!.rate;
  assert.ok(rate('jump') < rate('double') && rate('double') < rate('triple'));
});

test('a step is low for a block about to turn, and a shove is not said again while it is rubbing', () => {
  assert.ok(noisesOf({ is: 'warns' }, context())[0]!.rate < 0.8);
  assert.deepEqual(names({ is: 'shove', ad: 0 }, context({ rubbing: true })), []);
});

test('no gain is past the slot\'s own, and no rate is still', () => {
  for (const event of [{ is: 'warns' }, { is: 'land', fell: 20 }] as const) {
    for (const h of noisesOf(event, context({ chance: () => 0.999 }))) assert.ok(h.gain > 0 && h.gain <= 1 && h.rate > 0);
  }
});

test('the three the game already has are named by its own slots', () => {
  assert.deepEqual(['hit', 'clang', 'peel', 'jump'].map((n) => slotOf(n as Noise)), ['steel-chair.hit', 'steel-chair.settle-1', 'autocorrect.peel', 'deplatformer.jump']);
});
