/**
 * Present For You's own rules (docs/plans/2026-11-27-season-two-cards-design.md, sections 1.4 and 6): a Pepperoni uncommon Move on a post that wraps a second Move, one box to a
 * post, face up only, sold at 1.50, with only its wrapping configured on the box and nothing more to play than what the gift costs (which is charged beside it, never inside its play). No persona
 * gives one, and what the board sees of a box never names the card inside.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidePlay, faceUpOnly, giftChoices, giftProblem, staffOffers, type CardRules } from '../../../engine/rules/cards.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';
import { instance } from '../index.ts';
import { defaults as settings } from '../settings.ts';
import { by, on, seenOf } from './test-kit.ts';
import { presentForYou, price } from './present-for-you.ts';

test('Present For You is a Pepperoni uncommon Move on a post that wraps a card, one to a post, drawing an effect, sold at 1.50', () => {
  assert.deepEqual([presentForYou.key, presentForYou.name, presentForYou.alignment, presentForYou.rarity], ['present-for-you', 'Present For You', 'pepperoni', 'uncommon']);
  assert.equal(presentForYou.stack, 1);
  assert.equal(presentForYou.wraps, true);
  assert.deepEqual(presentForYou.drawsEffect, {});
  assert.deepEqual(presentForYou.reaches, ['post']);
  assert.equal(price, 150);
  assert.equal(instance.machine.find((m) => 'card' in m.item && m.item.card === 'present-for-you')?.price, 150);
  assert.equal(by('present-for-you'), presentForYou);
  assert.equal(faceUpOnly(presentForYou), true, 'a box is given in the open');
});

test('the box takes its wrapping and costs nothing more to play; the gift\'s price is charged beside it', () => {
  const first = decidePlay(presentForYou as CardRules, settings, on('Some words'), [], {}, '');
  assert.equal(first.ok, true);
  assert.equal(first.ok && first.value.price, 0);
  assert.deepEqual(presentForYou.validateConfig({ anything: 1 }), { ok: true, value: { paper: 'cherry', ribbon: 'gold' } });
  const live = [{ card: 'present-for-you', act: 'h1' }];
  assert.deepEqual(decidePlay(presentForYou as CardRules, settings, on('Some words'), live, {}, ''), { ok: false, why: 'this post already carries that card' });
});

test('the wrapping: absent keys take the defaults, present keys must be listed, extras are dropped', () => {
  const cherryGold = { ok: true, value: { paper: 'cherry', ribbon: 'gold' } };
  assert.deepEqual(presentForYou.validateConfig({}), cherryGold);
  assert.deepEqual(presentForYou.validateConfig({ paper: 'forest' }), { ok: true, value: { paper: 'forest', ribbon: 'gold' } });
  assert.deepEqual(presentForYou.validateConfig({ ribbon: 'sky' }), { ok: true, value: { paper: 'cherry', ribbon: 'sky' } });
  assert.deepEqual(presentForYou.validateConfig({ paper: 'forest', ribbon: 'sky' }), { ok: true, value: { paper: 'forest', ribbon: 'sky' } });
  assert.deepEqual(presentForYou.validateConfig({ paper: 'plaid' }), { ok: false, why: 'no paper "plaid" in the wrapping' });
  assert.deepEqual(presentForYou.validateConfig({ ribbon: 7 }), { ok: false, why: 'no ribbon "7" in the wrapping' });
  assert.deepEqual(presentForYou.validateConfig(null), cherryGold);
  assert.deepEqual(presentForYou.validateConfig('x'), cherryGold);
  assert.deepEqual(presentForYou.validateConfig({ paper: 'forest', ribbon: 'sky', bow: 'big' }), { ok: true, value: { paper: 'forest', ribbon: 'sky' } });
});

test('no persona gives one, and the instance as a whole still holds together', () => {
  assert.equal(staffOffers(presentForYou as CardRules), false);
  assert.equal(presentForYou.staffConfigs, undefined);
  assert.deepEqual(instanceProblems(instance), []);
});

test('it holds a Move cast on a post and refuses the rest in the engine\'s words', () => {
  const whoops = by('whoops');
  assert.equal(giftProblem(presentForYou, whoops, { color: '#ff0000' }), null);
  assert.equal(giftProblem(presentForYou, presentForYou as CardRules, {}), "a present can't hold another present");
  assert.equal(giftProblem(presentForYou, by('force-field'), {}), 'a present holds a Move that is cast on a post');
  const held = ['whoops', 'force-field', 'present-for-you', 'glitter-bomb', 'hot-box'].map((k) => by(k));
  assert.deepEqual(giftChoices(presentForYou, held, { oldVoice: true }).filter((c) => c.spring).map((c) => c.card.key), ['whoops', 'hot-box']);
});

test('what the board sees of a box says a present was left and never what is in it', () => {
  assert.equal(seenOf('present-for-you'), 'Wario left a present on this post, 2 days ago: only its author can open it.');
  assert.doesNotMatch(seenOf('present-for-you', { config: { gift: 'whoops', card: 'whoops' } }), /whoops/iu);
});
