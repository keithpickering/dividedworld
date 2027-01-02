// Divided World's code of conduct, version 3 (docs/plans/2026-12-31-conduct-in-character-plan.md, Task 1; boundary
// instances/divided-world/ui/conduct.ts).
//
// Not decided by the Spec, so not asserted: the sections' order and number, the other five sections and the file header's comment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conduct } from './ui/conduct.ts';

/** The one section with this key, as its title and text. */
function section(key: string): { title: string; text: string } {
  const found = conduct.sections.filter((s) => s.key === key);
  assert.equal(found.length, 1, `one section with the key ${key}`);
  return { title: found[0]!.title, text: found[0]!.text };
}

test('the code of conduct is version 3', () => {
  assert.equal(conduct.version, 3);
});

test('the harassment section has the Spec\'s title and exact text', () => {
  assert.deepEqual(section('harassment'), {
    title: "No sexual harassment.",
    text: "Flirting, innuendo and dirty jokes between characters are fair game. Sexual remarks about the real person behind a mask aren't, and neither is getting graphic about someone's character unless they're playing along. Nothing sexual involving minors, ever, fiction included.",
  });
});

test('the stop section has the Spec\'s title and exact text', () => {
  assert.deepEqual(section('stop'), {
    title: "Stop when asked.",
    text: "If someone tells you out of character that a joke or a storyline isn't fun for them, drop it, even if it's \"just the game.\"",
  });
});

test('the onBoard section has the Spec\'s title and exact text', () => {
  assert.deepEqual(section('onBoard'), {
    title: "Keep it on the board.",
    text: "Characters can threaten each other all day. Never threaten the real person, post their private information, or follow them off the site.",
  });
});
