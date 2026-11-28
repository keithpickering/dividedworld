/**
 * Tune It Out's rules (docs/plans/2026-11-27-season-two-cards-design.md, section 4.4): an uncommon Salty Move at 1.50 on a post, one to a post, no author clear and no
 * length price, open to a Mod Bot, with the dials' numbers as bounded settings the screens read.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { price, tuneItOut } from './tune-it-out.ts';
import { cards } from './index.ts';
import { instance } from '../index.ts';
import { defaults as settings } from '../settings.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';
import { staffOffers } from '../../../engine/rules/cards.ts';
import { by, on, post, seenOf } from './test-kit.ts';

const KEYS = ['tuneItOut.snowWidth', 'tuneItOut.rollWidth', 'tuneItOut.tolerance', 'tuneItOut.step', 'tuneItOut.turns', 'tuneItOut.channels', 'tuneItOut.channelWidth', 'tuneItOut.segmentMs', 'tuneItOut.mostRoll'];

test('it is an uncommon Salty Move at 1.50, one to a post, that draws an effect, and the instance stays whole', () => {
  assert.deepEqual([tuneItOut.key, tuneItOut.alignment, tuneItOut.rarity, tuneItOut.stack, price], ['tune-it-out', 'salty', 'uncommon', 1, 150]);
  assert.deepEqual(tuneItOut.drawsEffect, {});
  assert.equal(by('tune-it-out'), cards.find((c) => c.key === 'tune-it-out'), 'it is in the instance\'s list');
  assert.deepEqual(instanceProblems(instance), []);
});

test('a play costs nothing more than the card, however long the post, and it has no author clear', () => {
  for (const n of [0, 600, 8000, 1_000_000]) assert.equal(tuneItOut.playPrice(settings, post(n), {}, []), 0);
  assert.equal(tuneItOut.drawsEffect?.cleared, undefined);
});

test('it lands on a post, one to a post, and a Mod Bot may play it', () => {
  assert.equal(tuneItOut.canApply(on('Plain words'), []).ok, true);
  assert.equal(tuneItOut.canApply(on('words'), [{ card: 'tune-it-out', act: 'k0' }]).ok, false);
  assert.equal(tuneItOut.canApply(on('words'), [{ card: 'whoops', act: 'k0' }]).ok, true, 'another card is not counted');
  assert.equal(staffOffers(tuneItOut), true);
});

test('its screens\' numbers are settings with the plan\'s bounds and defaults', () => {
  const reads = tuneItOut.screenReads!.map((r) => (typeof r === 'string' ? { key: r } : r));
  assert.deepEqual(reads.map((r) => r.key), KEYS);
  assert.deepEqual(reads.map((r) => ('min' in r ? [r.min, r.max, 'whole' in r && r.whole === true] : null)), [
    [0.03, 0.5, false], [0.03, 0.5, false], [0.005, 0.1, false], [0.002, 0.03, false], [0.5, 4, false], [0, 6, true], [0.02, 0.2, false], [3000, 20000, false], [0.2, 6, false],
  ]);
  assert.deepEqual(KEYS.map((k) => settings.cardSettings[k]), [0.18, 0.18, 0.025, 0.008, 1.5, 3, 0.08, 12000, 2.2]);
});

test('a play\'s seen line is the design\'s, cut to the player-copy test', () => {
  assert.equal(seenOf('tune-it-out'), 'Wario tuned this post to static, 2 days ago. A reader turns two dials to find it, and it stays tuned for them.');
});
