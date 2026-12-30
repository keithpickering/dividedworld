/**
 * Acceptance for Task 3 of docs/plans/2026-12-29-one-move-in-plan.md: the emails' words about the link.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signIn, signUp } from './auth.ts';
import type { MailTheme } from './types.ts';

const theme: MailTheme = {
  name: 'Fixture Forum',
  site: 'https://example.test',
  assets: { smoke: 'https://example.test/s.jpg', cutPanel: 'https://example.test/p.png', cutButton: 'https://example.test/b.png', coin: 'https://example.test/c.png' },
  fonts: [],
  stacks: { display: 'Impact, sans-serif', body: 'Arial, sans-serif' },
  colors: { ground: '#000010', field: '#101020', text: '#e0e0e0', text2: '#c0c0c0', hi: '#ffffff', pale: '#ddddff', neon: '#00ff88', neonText: '#00ee77', violet: '#9966ff', ink: '#001008' },
};
const parts = { code: '{{ .Token }}', link: '{{ .RedirectTo }}#token_hash={{ .TokenHash }}' };

const paragraphs = (mail: ReturnType<typeof signIn>) => mail.blocks.flatMap((b) => (b.type === 'paragraph' ? [b.text] : []));

test('13. each email\'s paragraph says the button signs in, or finishes signing up', () => {
  assert.deepEqual(paragraphs(signIn(theme, parts)), ['Type this code where you asked for it, or use the button to sign in.']);
  assert.deepEqual(paragraphs(signUp(theme, parts)), ['Type this code where you asked for it, or use the button to finish signing up.']);
});
