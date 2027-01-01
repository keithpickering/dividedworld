/**
 * Acceptance for Task 2 of docs/plans/2027-01-01-connected-accounts-plan.md, case 13: the two emails, through renderMail.
 *
 * Not decided by the Spec, so not asserted: the preheader and the last note of either, and the words of a thrown refusal.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMail } from './conduct.ts';
import type { Mail } from './types.ts';

/* The names are typed loosely, so that this file typechecks before the templates are there. */
const render = (template: string, facts: Record<string, unknown>): Mail => renderMail(template as Parameters<typeof renderMail>[0], facts);

const heading = (mail: Mail) => mail.blocks.flatMap((b) => (b.type === 'heading' ? [b.text] : []));
const paragraphs = (mail: Mail) => mail.blocks.flatMap((b) => (b.type === 'paragraph' ? [b.text] : []));
const others = (mail: Mail) => mail.blocks.filter((b) => b.type === 'facts' || b.type === 'button').map((b) => b.type);

const CASES = [
  {
    template: 'signInConnected',
    subject: 'Discord is connected to your account',
    paragraphs: ['You can now sign in with your Discord account.', 'If this was not you, disconnect it in Settings, under Account, and reply to this email.'],
  },
  {
    template: 'signInDisconnected',
    subject: 'Discord is no longer connected to your account',
    paragraphs: ['It no longer signs you in. The code we email you still does.', 'If this was not you, reply to this email.'],
  },
];

for (const c of CASES) {
  test(`13. ${c.template}: its words, no facts and no button`, () => {
    const mail = render(c.template, { provider: 'Discord' });
    assert.equal(mail.subject, c.subject);
    assert.deepEqual(heading(mail), [c.subject]);
    assert.deepEqual(paragraphs(mail), c.paragraphs);
    assert.deepEqual(others(mail), []);
  });

  test(`13. ${c.template}: throws with no provider, and with a further key`, () => {
    assert.equal(render(c.template, { provider: 'Discord' }).subject, c.subject);
    assert.throws(() => render(c.template, {}));
    assert.throws(() => render(c.template, { provider: 'Discord', subject: '80351110224678912' }));
  });
}
