import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderDoorMail } from './door.ts';
import { renderMail } from './conduct.ts';

test('the variant email is a heading, three paragraphs and the note, with no button, facts or address', () => {
  const m = renderDoorMail('variantAddress');
  assert.deepEqual(m.blocks.map((b) => b.type), ['heading', 'paragraph', 'paragraph', 'paragraph', 'note']);
  assert.equal(JSON.stringify(m).includes('@'), false);
});
test('a fact, even an empty-named one, is refused', () => {
  assert.throws(() => renderDoorMail('variantAddress', { address: 'a@b.c' }), /unknown slot "address"/);
});
test('an unknown door template throws', () => {
  assert.throws(() => renderDoorMail('nope' as never), /no door mail template/);
});
test('linkFlags lays the same blocks as the door mail does, its note last', () => {
  const m = renderMail('linkFlags', {});
  assert.deepEqual(m.blocks.map((b) => b.type), ['heading', 'paragraph', 'paragraph', 'note']);
});
