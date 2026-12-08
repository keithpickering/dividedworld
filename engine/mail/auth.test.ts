import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signIn, signUp } from './auth.ts';
import { renderHtml, renderText } from './render.ts';
import type { MailTheme } from './types.ts';

const theme: MailTheme = {
  name: 'Fixture Forum',
  site: 'https://example.test',
  assets: { smoke: 'https://example.test/s.jpg', cutPanel: 'https://example.test/p.png', cutButton: 'https://example.test/b.png', coin: 'https://example.test/c.png' },
  fonts: [],
  stacks: { display: 'Impact, sans-serif', body: 'Arial, sans-serif' },
  colors: { ground: '#000010', field: '#101020', text: '#e0e0e0', text2: '#c0c0c0', hi: '#ffffff', pale: '#ddddff', neon: '#00ff88', neonText: '#00ee77', violet: '#9966ff', ink: '#001008' },
};
const LINK = '{{ .RedirectTo }}#token_hash={{ .TokenHash }}';
const parts = { code: '{{ .Token }}', link: LINK };
const slots = ['{{ .Token }}', '{{ .RedirectTo }}', '{{ .TokenHash }}'];

test('sign-in words', () => {
  const m = signIn(theme, parts);
  assert.equal(m.subject, 'Your Fixture Forum sign-in code');
  assert.equal(m.preheader, 'Your code is {{ .Token }}.');
  assert.deepEqual(m.blocks, [
    { type: 'heading', text: 'Sign in to Fixture Forum' },
    { type: 'paragraph', text: 'Type this code where you asked for it, or use the button: it opens Fixture Forum, where one more press signs you in.' },
    { type: 'code', label: 'Your code', code: '{{ .Token }}' },
    { type: 'button', label: 'Sign in', href: LINK },
    { type: 'note', text: 'If you did not ask to sign in, you can ignore this email: nobody can sign in without the code or the link.' },
  ]);
});

test('sign-up words', () => {
  const m = signUp(theme, parts);
  assert.equal(m.subject, 'Your Fixture Forum sign-up code');
  assert.equal(m.preheader, 'Your code is {{ .Token }}.');
  assert.deepEqual(m.blocks, [
    { type: 'heading', text: 'Finish signing up for Fixture Forum' },
    { type: 'paragraph', text: 'Type this code where you asked for it, or use the button: it opens Fixture Forum, where one more press finishes signing you up.' },
    { type: 'code', label: 'Your code', code: '{{ .Token }}' },
    { type: 'button', label: 'Finish signing up', href: LINK },
    { type: 'note', text: 'If you did not ask to sign up, you can ignore this email: nothing is made without the code or the link.' },
  ]);
});

test('the name slot takes the theme name', () => {
  const other = { ...theme, name: 'Other Place' };
  assert.match(JSON.stringify(signIn(other, parts)), /Sign in to Other Place/);
  assert.match(JSON.stringify(signUp(other, parts)), /Finish signing up for Other Place/);
  assert.doesNotMatch(JSON.stringify(signUp(other, parts)), /Fixture/);
});

test('a code of {{ .Token }} survives rendering unchanged', () => {
  for (const m of [signIn(theme, parts), signUp(theme, parts)]) {
    const html = renderHtml(theme, m, { slots });
    assert.ok(html.includes('{{ .Token }}'));
    assert.ok(html.includes(`href="${LINK}"`));
    assert.ok(renderText(m).includes('{{ .Token }}'));
  }
});

const letter = {
  subject: 'Your application to Fixture Forum',
  preheader: 'It was reviewed.',
  heading: 'You are in',
  paragraphs: ['First line of the letter.', 'Second line of the letter.'],
  signOff: 'Signed, the persona',
};

test('an override\'s letter renders with the engine\'s plain block unchanged', () => {
  const m = signUp(theme, parts, letter);
  assert.equal(m.subject, 'Your application to Fixture Forum');
  assert.equal(m.preheader, 'It was reviewed.');
  assert.deepEqual(m.blocks, [
    { type: 'heading', text: 'You are in' },
    { type: 'paragraph', text: 'First line of the letter.' },
    { type: 'paragraph', text: 'Second line of the letter.' },
    { type: 'paragraph', text: 'Signed, the persona' },
    { type: 'facts', rows: [
      ['What it is', 'The code that finishes signing you up. Type it where you asked for it, or use the button.'],
      ['Lasts', 'One hour.'],
    ] },
    { type: 'code', label: 'Your code', code: '{{ .Token }}' },
    { type: 'button', label: 'Finish signing up', href: LINK },
    { type: 'note', text: "If you didn't apply, you can ignore this email: nothing is made without the code or the link." },
  ]);
  const other = signUp(theme, parts, { ...letter, paragraphs: ['Different.'], signOff: 'Other' });
  assert.deepEqual(other.blocks.slice(-4), m.blocks.slice(-4));
});

test('no override renders today\'s words', () => {
  const m = signUp(theme, parts);
  assert.equal(m.subject, 'Your Fixture Forum sign-up code');
  assert.equal(m.preheader, 'Your code is {{ .Token }}.');
  assert.deepEqual(m.blocks, [
    { type: 'heading', text: 'Finish signing up for Fixture Forum' },
    { type: 'paragraph', text: 'Type this code where you asked for it, or use the button: it opens Fixture Forum, where one more press finishes signing you up.' },
    { type: 'code', label: 'Your code', code: '{{ .Token }}' },
    { type: 'button', label: 'Finish signing up', href: LINK },
    { type: 'note', text: 'If you did not ask to sign up, you can ignore this email: nothing is made without the code or the link.' },
  ]);
});

test('the sign-in email ignores the override', () => {
  const m = (signIn as (t: MailTheme, p: typeof parts, o?: unknown) => ReturnType<typeof signIn>)(theme, parts, letter);
  assert.equal(m.subject, 'Your Fixture Forum sign-in code');
  assert.deepEqual(m.blocks, [
    { type: 'heading', text: 'Sign in to Fixture Forum' },
    { type: 'paragraph', text: 'Type this code where you asked for it, or use the button: it opens Fixture Forum, where one more press signs you in.' },
    { type: 'code', label: 'Your code', code: '{{ .Token }}' },
    { type: 'button', label: 'Sign in', href: LINK },
    { type: 'note', text: 'If you did not ask to sign in, you can ignore this email: nobody can sign in without the code or the link.' },
  ]);
});

test('hostile override text is escaped, and a stray {{ .Token }} in the letter is refused', () => {
  const html = renderHtml(theme, signUp(theme, parts, { ...letter, paragraphs: ['<b>bold</b> & more'], signOff: 'a "quote" <i>x</i>' }), { slots });
  assert.ok(html.includes('&lt;b&gt;bold&lt;/b&gt; &amp; more'));
  assert.equal(html.includes('<b>bold'), false);
  assert.equal(html.includes('<i>x'), false);
  assert.throws(() => renderHtml(theme, signUp(theme, parts, { ...letter, paragraphs: ['Your code is {{ .Token }} here'] }), { slots: [] }), /\{\{/);
});

test('an override\'s letter keeps the code through rendering', () => {
  const html = renderHtml(theme, signUp(theme, parts, letter), { slots });
  assert.ok(html.includes('{{ .Token }}') && html.includes(`href="${LINK}"`));
  assert.ok(renderText(signUp(theme, parts, letter)).includes('Signed, the persona'));
});
