/**
 * Cut to Pieces' rules (docs/plans/2026-12-28-cut-to-pieces-design.md, sections 2 and 9; the plan's Task 6): a rare Salty Move at 3.00 on a post, one to a post, in
 * 12, 24 or 48 pieces, the two larger adding Aura by settings, a set always cut into 12.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutToPieces, price } from './cut-to-pieces.ts';
import { cards, prices } from './index.ts';
import { instance } from '../index.ts';
import { defaults as settings } from '../settings.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';
import { decidePlay, decideSet, postTarget, staffOffers } from '../../../engine/rules/cards.ts';
import { by, on, post, seenOf } from './test-kit.ts';
import { SIZES } from './cut-to-pieces.ts';
import { PIECES } from '../ui/cut-to-pieces/puzzle.ts';

test('it is a rare Salty Move at 3.00, one to a post, that draws an effect with no author clear, and the instance stays whole', () => {
  assert.deepEqual([cutToPieces.key, cutToPieces.name, cutToPieces.alignment, cutToPieces.rarity, cutToPieces.stack, price], ['cut-to-pieces', 'Cut to Pieces', 'salty', 'rare', 1, 300]);
  assert.deepEqual(cutToPieces.drawsEffect, {});
  assert.equal(by('cut-to-pieces'), cards.find((c) => c.key === 'cut-to-pieces'), 'it is in the instance\'s list');
  assert.equal(prices.get('cut-to-pieces'), 300);
  assert.equal(staffOffers(cutToPieces), true);
  assert.equal(cutToPieces.staffOptions, undefined);
  assert.deepEqual(instanceProblems(instance), []);
});

test('a configuration keeps only its pieces, 12 where none is named', () => {
  assert.deepEqual(cutToPieces.validateConfig(undefined), { ok: true, value: { pieces: 12 } });
  assert.deepEqual(cutToPieces.validateConfig({ pieces: 48, x: 1 }), { ok: true, value: { pieces: 48 } });
  for (const pieces of [13, '24', null, 0, 36]) assert.equal(cutToPieces.validateConfig({ pieces }).ok, false, String(pieces));
});

test('its price reads the two settings, and quotes the larger where no size is chosen', () => {
  const at = (s: typeof settings, pieces: unknown) => cutToPieces.playPrice(s, post(10), pieces === undefined ? {} as never : { pieces } as never, []);
  assert.deepEqual([at(settings, 12), at(settings, 24), at(settings, 48), at(settings, undefined), at(settings, 13)], [0, 200, 600, 600, 600]);
  const other = { ...settings, economy: { ...settings.economy, 'cutToPieces.add24': 700, 'cutToPieces.add48': 300 } };
  assert.deepEqual([at(other, 24), at(other, 48), at(other, undefined)], [700, 300, 700]);
  assert.deepEqual(cutToPieces.reads, [{ key: 'cutToPieces.add24', whole: true, min: 0 }, { key: 'cutToPieces.add48', whole: true, min: 0 }]);
});

test('a set one is 12 pieces for nothing, and a second is refused on the same post', () => {
  const on1 = postTarget('p1', 'post', 'Some words');
  assert.deepEqual(decideSet(cutToPieces as never, settings, on1, [], { pieces: 48 }, cards), { ok: true, value: { price: 0, config: { pieces: 12 } } });
  const paid = decidePlay(cutToPieces as never, settings, on1, [], { pieces: 48 }, '');
  assert.equal(paid.ok && paid.value.price, 600);
  assert.equal(cutToPieces.canApply(on('words'), [{ card: 'cut-to-pieces', act: 'k0' }]).ok, false);
  assert.equal(cutToPieces.canApply(on('words'), [{ card: 'whoops', act: 'k0' }]).ok, true);
});

test('its seen line is the design\'s', () => {
  assert.equal(seenOf('cut-to-pieces', { config: { pieces: 24 } }), 'Wario cut this post into 24 pieces, 2 days ago. Each reader puts it back together, and it stays whole for them.');
  assert.equal(seenOf('cut-to-pieces'), 'Wario cut this post into pieces, 2 days ago. Each reader puts it back together, and it stays whole for them.');
});

test('the sizes the rules take are the sizes the puzzle cuts', () => {
  assert.deepEqual([...SIZES], [...PIECES]);
});
