/**
 * AdFlock Minus's own rules (docs/plans/2026-11-27-season-two-cards-design.md, section 5): a Salty rare Move on a post, one to a post, no configuration, nothing more to
 * play than its price, four screen numbers within their bounds, a persona may play it, and what the board sees of it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidePlay, staffConfigOf, staffOffers, type CardRules } from '../../../engine/rules/cards.ts';
import { instanceProblems, withOverrides } from '../../../engine/rules/instance.ts';
import { instance } from '../index.ts';
import { defaults as settings } from '../settings.ts';
import { by, on, seenOf } from './test-kit.ts';
import { adflockMinus, price } from './adflock-minus.ts';

test('AdFlock Minus is a Salty rare Move on a post, one to a post, drawing an effect, sold at 3.00', () => {
  assert.deepEqual([adflockMinus.key, adflockMinus.name, adflockMinus.alignment, adflockMinus.rarity], ['adflock-minus', 'AdFlock Minus', 'salty', 'rare']);
  assert.equal(adflockMinus.stack, 1);
  assert.deepEqual(adflockMinus.drawsEffect, {});
  assert.equal(price, 300);
  assert.equal(instance.machine.find((m) => 'card' in m.item && m.item.card === 'adflock-minus')?.price, 300);
  assert.equal(by('adflock-minus'), adflockMinus);
});

test('it takes no configuration, costs nothing more to play, lands once on a post and refuses a second in the engine\'s words', () => {
  const rules = adflockMinus as CardRules;
  const first = decidePlay(rules, settings, on('Some words'), [], {}, '');
  assert.equal(first.ok, true);
  assert.equal(first.ok && first.value.price, 0);
  assert.deepEqual(adflockMinus.validateConfig({ anything: 1 }), { ok: true, value: {} });
  const live = [{ card: 'adflock-minus', act: 'h1', ends: null }];
  assert.deepEqual(decidePlay(rules, settings, on('Some words'), live as never, {}, ''), { ok: false, why: 'this post already carries that card' });
});

test('its four screen numbers are read within their bounds and the instance holds each default, and refuses one out of bounds', () => {
  const keys = (adflockMinus.screenReads ?? []).map((r) => (typeof r === 'string' ? r : r.key));
  assert.deepEqual(keys, ['adFlock.cover', 'adFlock.most', 'adFlock.overhang', 'adFlock.spawns']);
  const given = settings.cardSettings;
  assert.deepEqual(keys.map((k) => given[k]), [1.1, 9, 14, 3]);
  assert.deepEqual(instanceProblems(instance), []);
  for (const [key, bad] of [['adFlock.cover', 0.1], ['adFlock.cover', 1.7], ['adFlock.most', 1], ['adFlock.most', 17], ['adFlock.most', 4.5], ['adFlock.overhang', 41], ['adFlock.overhang', -1], ['adFlock.spawns', 9], ['adFlock.spawns', 1.5]] as const) {
    const poisoned = { ...instance, settings: withOverrides(settings, { cardSettings: { ...settings.cardSettings, [key]: bad } }) };
    assert.match(instanceProblems(poisoned).join('\n'), new RegExp(key.replace('.', '\\.')), `${key} = ${bad}`);
  }
});

test('a persona may play it, with no options, and it says what the board sees', () => {
  assert.equal(staffOffers(adflockMinus as CardRules), true);
  assert.deepEqual(staffConfigOf(adflockMinus as CardRules, () => 0), {});
  assert.equal(seenOf('adflock-minus'), 'Wario let a flock of pop-up ads loose on this post, 2 days ago. They come back on every load; a reader drags them aside or closes them.');
});
