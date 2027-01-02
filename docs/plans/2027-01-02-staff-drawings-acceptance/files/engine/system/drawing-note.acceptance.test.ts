/** Acceptance for Task 1 of docs/plans/2027-01-02-staff-drawings-plan.md: what a model reads in a drawing's place. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { excerptNotes, pictureNotes } from './pictures.ts';

test('6. the note of a drawing with words', () => {
  assert.equal(pictureNotes('Look [img=my words]drawing:a1-b2.png[/img] here'), 'Look [picture, which you cannot see: a drawing by the staff. The player\'s own words for it: "my words"] here');
});

test('6. the note of a drawing without words', () => {
  assert.equal(pictureNotes('Look [img]drawing:a1-b2.png[/img] here'), 'Look [picture, which you cannot see: a drawing by the staff] here');
});

test('7. a text cut inside a drawing address keeps neither the tag nor the address', () => {
  for (const text of ['Look [img=a hat]drawing:a1-', 'Look [img]drawing:a1-b2.pn', 'Look [img]drawing:', 'Look [img=a hat]drawi']) {
    assert.equal(excerptNotes(text, true), 'Look', text);
  }
});
