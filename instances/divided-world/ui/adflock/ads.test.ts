/** The words of two placeholder ads, pinned string for string. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADS } from './ads.ts';

const adOf = (key: string) => ADS.find((a) => a.key === key)!;

test('the companion ad is Mario.ai, who remembers every star you ever collected', () => {
  const a = adOf('companion');
  assert.equal(a.title, 'Your AI companion');
  assert.equal(a.cta, 'Chat now');
  assert.equal(a.text, "Meet Mario.ai: he remembers every star you ever collected, and he's got a flagpole with your name on it.");
});
