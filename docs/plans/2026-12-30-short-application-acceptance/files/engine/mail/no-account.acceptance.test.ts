/**
 * Acceptance for Task 3 of docs/plans/2026-12-30-short-application-plan.md: the email to an address with no account (case 9).
 * Not decided by the Spec, so not asserted: the preheader.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noAccountMail } from './door.ts';
import type { MailTheme } from './types.ts';

const theme: MailTheme = {
  name: 'Test Board',
  site: 'https://test.example',
  assets: { smoke: 'https://test.example/s.jpg', cutPanel: 'https://test.example/p.png', cutButton: 'https://test.example/b.png', coin: 'https://test.example/c.png' },
  fonts: [],
  stacks: { display: 'Impact, sans-serif', body: 'Arial, sans-serif' },
  colors: { ground: '#000010', field: '#101020', text: '#e0e0e0', text2: '#c0c0c0', hi: '#ffffff', pale: '#ddddff', neon: '#00ff88', neonText: '#00ee77', violet: '#9966ff', ink: '#001008' },
};

const heading = { type: 'heading', text: 'No account uses this address' };
const already = { type: 'paragraph', text: 'If you already play, sign in with the address you registered.' };
const note = { type: 'note', text: 'If you did not ask to sign in, you can ignore this email.' };

test('9. The email: an open instance\'s offers the application', () => {
  const mail = noAccountMail(theme, false);
  assert.equal(mail.subject, 'Signing in to Test Board');
  assert.deepEqual(mail.blocks, [
    heading,
    { type: 'paragraph', text: 'Someone asked to sign in to Test Board with this address, and it has no account here. To join, complete an application.' },
    { type: 'button', label: 'Apply to Test Board', href: 'https://test.example/register' },
    already,
    note,
  ]);
});

test('9. The email: a closed instance\'s says so, with no button', () => {
  const mail = noAccountMail(theme, true);
  assert.equal(mail.subject, 'Signing in to Test Board');
  assert.deepEqual(mail.blocks, [
    heading,
    { type: 'paragraph', text: 'Someone asked to sign in to Test Board with this address, and it has no account here. Registration is closed right now.' },
    already,
    note,
  ]);
});
