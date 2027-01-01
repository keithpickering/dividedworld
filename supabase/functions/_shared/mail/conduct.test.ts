import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderOutboxRow } from './conduct.ts';
import { conduct, mailTheme } from '../instance.ts';

test('an outbox row renders text and themed HTML for the deployed instance, with its override applied', () => {
  const r = renderOutboxRow({ template: 'reportRead', facts: {} });
  assert.equal(r.subject, 'Your report was read by an admin');
  assert.match(r.text, /Every report is read\./);
  assert.match(r.html, /<!doctype html>/);
  assert.match(r.html, /Divided World/);
});

test('a row whose facts the template refuses throws', () => {
  assert.throws(() => renderOutboxRow({ template: 'reportRead', facts: { outcome: 'hide' } }), /outcome/);
});

test('the database\'s paths become addresses on the site and a section key becomes its title', () => {
  const key = conduct.sections[0]!.key;
  const facts = { post: '/t/abc?page=2#post-31', thread: '/t/abc', section: key, note: 'a note', conduct: '/conduct' };
  const r = renderOutboxRow({ template: 'nudge', facts });
  assert.ok(r.text.includes(`${mailTheme.site}/t/abc?page=2#post-31`), r.text);
  assert.ok(r.text.includes(`${mailTheme.site}/conduct`), r.text);
  assert.ok(r.text.includes(conduct.sections[0]!.title), 'the section is named by its title');
  assert.ok(!r.text.includes(`: ${key}\n`), 'and not by its key');
  const gone = renderOutboxRow({ template: 'nudge', facts: { ...facts, section: 'no-such-key' } });
  assert.ok(gone.text.includes('no-such-key'), 'a key the code no longer holds stays as written');
});

test('a {{ in an author\'s words or an admin note renders as escaped text, not an error', () => {
  const r = renderOutboxRow({ template: 'hidden', facts: { post: '/t/abc', thread: '/t/abc', section: 'x', note: 'see {{name}} }}', words: 'hi {{name}}', conduct: '/conduct' } });
  assert.ok(r.text.includes('{{name}}'), r.text);
  assert.ok(r.html.includes('{{name}}'));
});

test('a sign-in mail names the provider by its key\'s name, and a key the engine does not hold stays as written', () => {
  const said = (provider: string) => renderOutboxRow({ template: 'signInConnected', facts: { provider } }).subject;
  assert.equal(said('atproto'), 'Bluesky is connected to your account');
  assert.equal(said('discord'), 'Discord is connected to your account');
  assert.equal(said('mastodon'), 'mastodon is connected to your account');
  assert.equal(said('toString'), 'toString is connected to your account');
  assert.equal(renderOutboxRow({ template: 'signInDisconnected', facts: { provider: 'atproto' } }).subject, 'Bluesky is no longer connected to your account');
});
