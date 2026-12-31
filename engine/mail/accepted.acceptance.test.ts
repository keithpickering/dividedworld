/**
 * Acceptance for Task 7 of docs/plans/2026-12-30-short-application-plan.md: the sign-up email (case 2).
 * Not decided by the Spec, so not asserted: the preheader and the code block's label.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signUp } from './auth.ts';
import type { MailTheme } from './types.ts';

const theme: MailTheme = {
  name: 'Test Board',
  site: 'https://test.example',
  assets: { smoke: 'https://test.example/s.jpg', cutPanel: 'https://test.example/p.png', cutButton: 'https://test.example/b.png', coin: 'https://test.example/c.png' },
  fonts: [],
  stacks: { display: 'Impact, sans-serif', body: 'Arial, sans-serif' },
  colors: { ground: '#000010', field: '#101020', text: '#e0e0e0', text2: '#c0c0c0', hi: '#ffffff', pale: '#ddddff', neon: '#00ff88', neonText: '#00ee77', violet: '#9966ff', ink: '#001008' },
};
const parts = { code: '{{ .Token }}', link: '{{ .RedirectTo }}#token_hash={{ .TokenHash }}' };

test('2. The email says the application was accepted', () => {
  const mail = signUp(theme, parts);
  assert.equal(mail.subject, 'Your application to Test Board');
  assert.deepEqual(mail.blocks.map((b) => b.type), ['heading', 'paragraph', 'code', 'button', 'note']);
  const [head, paragraph, code, button, note] = mail.blocks;
  assert.deepEqual(head, { type: 'heading', text: 'Your application has been accepted' });
  assert.deepEqual(paragraph, { type: 'paragraph', text: 'Enter this code where you applied, or use the button, to open your account.' });
  assert.equal(code?.type === 'code' ? code.code : undefined, parts.code);
  assert.deepEqual(button, { type: 'button', label: 'Open your account', href: parts.link });
  assert.deepEqual(note, { type: 'note', text: 'The code works for one hour. If you did not apply, you can ignore this email: nothing is made without the code or the button.' });
});
