import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { faceUpOnly, staffOffers, type CardRules, type CardTarget } from '../../../engine/rules/cards.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';
import { instance } from '../index.ts';

// Loser Leaves Town in Divided World (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 12): the card as the instance lists it, its price, its
// two Banlist lines and the Strategy Guide's paragraph. The card is found through the instance's list, so no file of its own is imported.

const KEY = 'loser-leaves-town';
function card(): CardRules {
  const found = instance.cards.find((c) => c.key === KEY);
  assert.ok(found, `${KEY} is in instance.cards`);
  return found;
}

test('the card is a legendary Salty cast on a character, a duel of 3 days with a rest of 7', () => {
  const c = card();
  assert.equal(c.name, 'Loser Leaves Town');
  assert.equal(c.alignment, 'salty');
  assert.equal(c.rarity, 'legendary');
  assert.equal(c.play ?? 'cast', 'cast');
  assert.deepEqual(c.reaches, ['character']);
  assert.deepEqual((c as unknown as { duel?: unknown }).duel, { banDays: 3, restDays: 7 });
  assert.deepEqual(c.lasts, { unit: 'day', count: 2 });
  assert.equal(faceUpOnly(c), false);
});

test('the card costs nothing to play, takes no configuration and lands on a character, not on a post', () => {
  const c = card();
  const character: CardTarget = { reach: 'character', character: 'c1' } as unknown as CardTarget;
  const post = { reach: 'post', act: 'p1', kind: 'post', length: 10, text: 'some words', links: [] } as unknown as CardTarget;
  for (const given of [{}, undefined, null, 'x', { class: 'face' }]) assert.deepEqual(c.validateConfig(given), { ok: true, value: {} }, JSON.stringify(given));
  assert.equal(c.playPrice(instance.settings, character, {}, []), 0);
  assert.equal(c.canApply(character, [], {}, new Date()).ok, true);
  assert.equal(c.canApply(post, [], {}, new Date()).ok, false);
});

test('the Vending Machine holds the card hidden at 500', () => {
  const slot = instance.machine.find((s) => 'card' in s.item && s.item.card === KEY);
  assert.deepEqual(slot, { item: { card: KEY }, availability: 'hidden', price: 500 });
});

test('the instance has no problem with the card, and no staff character is offered it', () => {
  assert.equal(staffOffers(card()), false);
  assert.deepEqual(instanceProblems(instance), []);
});

test('the instance has a Banlist line for losing a duel and one for tying it', () => {
  const copy = instance.copy as unknown as { banlistDuelLost?: string; banlistDuelTied?: string };
  assert.equal(copy.banlistDuelLost, 'Banned: {character}, {days} days, for losing {card} to {against}, {amount} Aura to {againstAmount}. [url={post}]The post it was played on.[/url]');
  assert.equal(copy.banlistDuelTied, 'Banned: {character}, {days} days, for tying {card} with {against} at {amount} Aura. [url={post}]The post it was played on.[/url]');
});

test('the Strategy Guide speaks of the card right after the warn bar\'s ban', () => {
  const guide = readFileSync(new URL('../guide/strategy-guide.md', import.meta.url), 'utf8');
  const paragraphs = guide.split(/\n\s*\n/u).map((p) => p.trim());
  const before = paragraphs.findIndex((p) => p.endsWith('carry on as if nothing happened.'));
  assert.ok(before >= 0, 'the paragraph about the warn bar\'s ban');
  assert.equal(paragraphs[before + 1], 'There is one card that skips all of that. **Loser Leaves Town** matches two characters for a settlement window, and whichever one earns less Aura gets banned, full warn bar or not. If you come out even, you\'re both banned, so agreeing to lie low together isn\'t the genius plan it sounds like.');
});
