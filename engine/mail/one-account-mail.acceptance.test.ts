// The two emails of the one-account plan (docs/plans/2026-12-18-one-account-plan.md, Task 4; boundary engine/mail/conduct.ts and engine/mail/door.ts): the admins' alert
// (`linkFlags`, a conduct template) and the variant-address email (`renderDoorMail`), in the Spec's exact words.
//
// Not decided by the Spec, so not asserted: the facts block or button of either email (neither has a slot), the HTML the shell draws from them (the build's own
// test reads it), and what renderDoorMail does for a template that is neither 'variantAddress' nor 'variantAddressNoReply'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONDUCT_TEMPLATES, TEMPLATES, renderMail } from './conduct.ts';
import { renderDoorMail } from './door.ts';

type Block = ReturnType<typeof renderMail>['blocks'][number];
const texts = (blocks: readonly Block[], type: string) => blocks.filter((b) => b.type === type).map((b) => ('text' in b ? b.text : ''));
/** Every string a mail carries, joined: its subject, its preheader and each block as data. */
const everything = (m: ReturnType<typeof renderMail>) => [m.subject, m.preheader, JSON.stringify(m.blocks)].join('\n');
/** The second wording. The pack's stub names only 'variantAddress', so it is asked for through a wider signature; on the base the stub throws for it as it does for the first. */
const renderNoReply = (facts: Readonly<Record<string, unknown>> = {}) =>
  (renderDoorMail as (template: string, facts?: Readonly<Record<string, unknown>>) => ReturnType<typeof renderDoorMail>)('variantAddressNoReply', facts);

test('the conduct templates are today\'s eight and linkFlags, in that order', () => {
  assert.deepEqual([...CONDUCT_TEMPLATES], ['reportRead', 'nudge', 'hidden', 'hiddenUntilEdited', 'hiddenMoved', 'suspended', 'banned', 'lifted', 'linkFlags']);
});

test('linkFlags has no slots and says the Spec\'s words', () => {
  assert.deepEqual(TEMPLATES.linkFlags.slots, []);
  const mail = renderMail('linkFlags', {});
  assert.equal(mail.subject, 'New account-link flags');
  assert.equal(mail.preheader, 'The account checks raised new flags for an admin to look at.');
  assert.deepEqual(texts(mail.blocks, 'heading'), ['New account-link flags']);
  assert.deepEqual(texts(mail.blocks, 'paragraph'), [
    'The account checks raised new flags. They are on the links page, /admin/links, with what each check saw.',
    'Nothing has been done to any account. A flag is a hint for an admin to judge.',
  ]);
  assert.deepEqual(texts(mail.blocks, 'note'), ['You get this because you are an admin here.']);
});

test('linkFlags lays its blocks as the other mails do: the heading first, the paragraphs in order, the note last', () => {
  const blocks = renderMail('linkFlags', {}).blocks;
  assert.equal(blocks[0]!.type, 'heading');
  assert.deepEqual(blocks.slice(1, 3).map((b) => b.type), ['paragraph', 'paragraph']);
  assert.equal(blocks[blocks.length - 1]!.type, 'note');
});

test('linkFlags refuses a fact, as every template refuses one it has no slot for', () => {
  assert.equal(renderMail('linkFlags', {}).subject, 'New account-link flags');
  assert.throws(() => renderMail('linkFlags', { post: '/p' }));
});

test('the variant email says the Spec\'s words', () => {
  const mail = renderDoorMail('variantAddress');
  assert.equal(mail.subject, 'About signing in here');
  assert.equal(mail.preheader, 'This address matches an account that already exists.');
  assert.deepEqual(texts(mail.blocks, 'heading'), ['This address already has an account']);
  assert.deepEqual(texts(mail.blocks, 'paragraph'), [
    'Someone asked to sign in or sign up with this address. It matches an account that already exists here: addresses that differ only by dots, capital letters or a +tag count as one address.',
    'Sign in with the address you first used.',
    'If you have never made an account here, reply to this email from this address and say you are a different person. An admin can let this address have a login of its own; then ask for a code again.',
  ]);
  assert.deepEqual(texts(mail.blocks, 'note'), ['If you did not ask, you can ignore this email.']);
});

test('the variant email for an instance with no admin address has no reply line: only its third paragraph differs', () => {
  const reply = renderDoorMail('variantAddress');
  const none = renderNoReply();
  assert.equal(none.subject, reply.subject);
  assert.equal(none.preheader, reply.preheader);
  assert.deepEqual(texts(none.blocks, 'heading'), texts(reply.blocks, 'heading'));
  assert.deepEqual(texts(none.blocks, 'note'), texts(reply.blocks, 'note'));
  assert.deepEqual(texts(none.blocks, 'paragraph'), [
    ...texts(reply.blocks, 'paragraph').slice(0, 2),
    'If you have never made an account here, this email has no reply address yet. Ask for a code again later; once the admins have set one, the email you get will say how to ask them for a login.',
  ]);
  assert.equal(/reply to this email/i.test(everything(none)), false);
  assert.equal(everything(none).includes('@'), false);
});

test('the variant email lays its blocks in order, and takes no fact', () => {
  const blocks = renderDoorMail('variantAddress').blocks;
  assert.equal(blocks[0]!.type, 'heading');
  assert.deepEqual(blocks.slice(1, 4).map((b) => b.type), ['paragraph', 'paragraph', 'paragraph']);
  assert.equal(blocks[blocks.length - 1]!.type, 'note');
  assert.doesNotThrow(() => renderDoorMail('variantAddress', {}));
  assert.throws(() => renderDoorMail('variantAddress', { address: 'a@b.c' }));
  assert.throws(() => renderNoReply({ address: 'a@b.c' }));
});

test('neither email holds an @ anywhere, so neither can carry an address', () => {
  assert.equal(everything(renderMail('linkFlags', {})).includes('@'), false);
  assert.equal(everything(renderDoorMail('variantAddress')).includes('@'), false);
});
