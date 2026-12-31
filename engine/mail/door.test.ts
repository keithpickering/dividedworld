import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noAccountMail, renderDoorMail } from './door.ts';

test('the variant email is a heading, three paragraphs and the note, with no button, facts or address', () => {
  const m = renderDoorMail('variantAddress');
  assert.deepEqual(m.blocks.map((b) => b.type), ['heading', 'paragraph', 'paragraph', 'paragraph', 'note']);
  assert.equal(JSON.stringify(m).includes('@'), false);
});
test('any fact is refused: the variant email has no slots, so it can carry no address', () => {
  assert.throws(() => renderDoorMail('variantAddress', { address: 'a@b.c' }), /unknown slot "address"/);
});
test('the no-reply variant email has the same shape and carries no fact, address or reply line', () => {
  const m = renderDoorMail('variantAddressNoReply');
  assert.deepEqual(m.blocks.map((b) => b.type), ['heading', 'paragraph', 'paragraph', 'paragraph', 'note']);
  assert.equal(JSON.stringify(m).includes('@'), false);
  assert.equal(/reply to this email/i.test(JSON.stringify(m)), false);
  assert.throws(() => renderDoorMail('variantAddressNoReply', { address: 'a@b.c' }), /unknown slot "address"/);
});
test('the two wordings differ only in the third paragraph', () => {
  const a = renderDoorMail('variantAddress');
  const b = renderDoorMail('variantAddressNoReply');
  assert.deepEqual(b.blocks.filter((_, i) => i !== 3), a.blocks.filter((_, i) => i !== 3));
  assert.notDeepEqual(b.blocks[3], a.blocks[3]);
});
test('an unknown door template throws', () => {
  assert.throws(() => renderDoorMail('nope' as never), /no door mail template/);
});
test('the no-account email links to the site\'s register page whether or not the site ends in a slash', () => {
  for (const site of ['https://test.example', 'https://test.example/']) {
    const button = noAccountMail({ name: 'T', site } as never, false).blocks.find((b) => b.type === 'button');
    assert.equal(button?.type === 'button' && button.href, 'https://test.example/register');
  }
});
test('the no-account email\'s preview line says what it is about', () => {
  assert.equal(noAccountMail({ name: 'T', site: 'https://test.example' } as never, true).preheader, 'No account uses this address.');
});
