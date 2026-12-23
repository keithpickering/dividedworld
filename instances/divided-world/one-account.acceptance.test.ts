// Divided World's one-account settings and its code of conduct's eighth section (docs/plans/2026-12-18-one-account-plan.md, Task 7; boundary
// instances/divided-world/ui/conduct.ts and instances/divided-world/settings.ts).
//
// Not decided by the Spec, so not asserted: that these settings pass `settingsProblems` (that function is Task 3's boundary, not this one's: Task 3's test holds the shapes,
// and these are the shapes' good values), the file headers' comments, and the other settings' values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conduct } from './ui/conduct.ts';
import { defaults } from './settings.ts';

/** Version 1's seven sections, as they stood. */
const SEVEN = [
  {
    "key": "person",
    "title": "The mask is fair game; the person isn't.",
    "text": "Roast a character all you like. Don't go after the real person behind it: their looks, their job, their family, their real life."
  },
  {
    "key": "hate",
    "title": "No hate.",
    "text": "No slurs, and no attacks on anyone's race, gender, sexuality, religion or disability, in character or out of it."
  },
  {
    "key": "harassment",
    "title": "No sexual harassment.",
    "text": "That includes sexual content aimed at anyone."
  },
  {
    "key": "stop",
    "title": "Stop when asked.",
    "text": "If someone tells you out of character that something isn't fun for them, it stops, even if it's \"just the game.\""
  },
  {
    "key": "onBoard",
    "title": "Keep it on the board.",
    "text": "No threats, and nothing that follows a player off the site."
  },
  {
    "key": "reportAbuse",
    "title": "Don't report play as abuse to win.",
    "text": "Reporting play as abuse to win the game is itself a breach of this code."
  },
  {
    "key": "outing",
    "title": "Don't out a mask with outside knowledge.",
    "text": "Don't reveal on the board who plays a mask using what you know from outside the game. Guessing in character from clues is the game."
  }
];

test('[holds] the seven sections of version 1 are there, unchanged and in order, first', () => {
  assert.deepEqual(conduct.sections.slice(0, 7).map((s) => ({ key: s.key, title: s.title, text: s.text })), SEVEN);
});

test('the code of conduct is version 2', () => {
  assert.equal(conduct.version, 2);
});

test('it has eight sections: the seven, then oneAccount, in the Spec\'s words', () => {
  assert.equal(conduct.sections.length, 8);
  assert.deepEqual(conduct.sections.slice(0, 7).map((s) => s.key), SEVEN.map((s) => s.key));
  const last = conduct.sections[7]!;
  assert.equal(last.key, 'oneAccount');
  assert.equal(last.title, 'One account per person.');
  /* The number is the characters-per-player setting's, filled when the page is drawn (the guide's `{{setting:path}}`), so it stays true when the setting changes. */
  assert.equal(last.text, "You get {{setting:charactersPerPlayer}} characters; that's your cover. Your characters can't react to each other, and a second account would just be a way around that.");
  /* The marker names a setting this instance holds (the page's fill is tested beside the screen, in ui/conduct.test.tsx). */
  assert.equal(typeof defaults.charactersPerPlayer, 'number');
});

test('Divided World\'s door is the Spec\'s: the Cloudflare header, ten from an IP, three for an address, two seconds, throwaway refused', () => {
  assert.deepEqual(defaults.door, { ipHeader: 'cf-connecting-ip', perIp: 10, perAddress: 3, minSeconds: 2, throwaway: true });
});

test('Divided World\'s link signals are the Spec\'s: ten votes, fourteen days, half, thirty days of networks', () => {
  assert.deepEqual(defaults.linkSignals, { votes: 10, days: 14, share: 0.5, networkDays: 30 });
});
