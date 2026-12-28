/** The words of two placeholder ads, pinned string for string. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADS } from './ads.ts';

const adOf = (key: string) => ADS.find((a) => a.key === key)!;

test('the companion ad is Mario, your AI companion, who remembers every star you ever collected', () => {
  const a = adOf('companion');
  assert.equal(a.title, 'Your AI companion');
  assert.equal(a.cta, 'Chat now');
  assert.equal(a.text, "Meet Mario, your AI companion: he remembers every star you ever collected, and he's got a flagpole with your name on it.");
});

test("the Jabroni ad says Local Jabroni gained 400 Aura, and that the Mod Bots are furious", () => {
  const a = adOf('doctors');
  assert.equal(a.title, 'Doctors HATE this card');
  assert.equal(a.cta, 'Learn the trick');
  assert.equal(a.text, 'Local Jabroni gained 400 Aura with ONE weird trick. Mod Bots are FURIOUS.');
});
