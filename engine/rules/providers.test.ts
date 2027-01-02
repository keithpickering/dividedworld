/** What the providers rules do at the edges the acceptance tests leave open (providers.acceptance.test.ts). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROVIDERS, clientMetadata, handleOf, providersProblems } from './providers.ts';
import { instanceProblems } from './instance.ts';
import { testInstance } from './test-instance.ts';

const PLC = 'did:plc:abcdefghijklmnopqrstuvwx';
const expect = (want: string | null, ...typed: string[]) => {
  for (const t of typed) assert.equal(handleOf(t), want, JSON.stringify(t));
};

test('the marks go first, then the space, then one @', () => {
  expect('name.social', '\u200b @name.social', ' \ufeff@name.social \u2069');
  expect(null, '@@name.social', '@ name.social');
});

test('one host-name rule for a handle, a did:web and an https address', () => {
  expect(null, 'https://127.0.0.1', 'https://127.1/x', 'https://[::1]/', 'https://localhost', 'https://pds.local', 'https://pds',
    'did:web:localhost', 'did:web:127.0.0.1', 'did:web:-a.com', 'näme.social', 'na me.social', 'na_me.social');
  expect('na-me.a1.social', 'na-me.a1.social');
});

test('a DID is a well-formed plc or a bare web host', () => {
  expect(PLC, PLC.toUpperCase());
  expect(null, 'did:plc:', PLC.slice(0, -1), `${PLC}a`, `${PLC.slice(0, -1)}1`, 'did:web:', 'did:web:example.com%3A8080',
    'did:web:example.com:user', 'did:key:z6mk', 'did:');
});

test('a bsky.app profile and an at:// address give who they name', () => {
  for (const [who, want] of [['name.social', 'name.social'], [PLC, PLC]] as const) {
    expect(want, ...['', '/', '?a=1', '#top', '/post/3k', '/post/3k?a=1'].map((rest) => `https://bsky.app/profile/${who}${rest}`));
    expect(want, `at://${who}`, `at://${who}/`, `at://${who}/app.bsky.feed.post/3k`);
  }
  expect(null, 'https://bsky.app/profile/name', 'https://bsky.app/profile/@name.social', 'at://name', 'at://https://pds.example.com',
    'https://someone@bsky.app/profile/name.social', 'https://:word@pds.example.com');
  expect('https://bsky.app', 'https://bsky.app', 'https://bsky.app/profile', 'https://bsky.app/profile/', 'https://bsky.app/search?q=a');
});

test('nothing typed makes handleOf throw', () => {
  expect(null, 'https://', 'https://%', 'https://[', 'https://a b.com', 'at://', '@', '\u200b');
});

test('clientMetadata takes an https origin and nothing more', () => {
  assert.equal(clientMetadata('https://Board.Test', 'B').client_uri, 'https://board.test');
  for (const site of ['', 'board.test', 'https://someone@board.test', 'https://someone:word@board.test', 'https://:word@board.test',
    'https://board.test/app', 'https://board.test/?a=1', 'https://board.test/#a']) {
    assert.throws(() => clientMetadata(site, 'B'), /a site is an https origin/, JSON.stringify(site));
  }
});

test('the list: null, a non-string, an inherited name, and each key named once', () => {
  assert.equal(providersProblems(null).length, 1);
  assert.deepEqual(providersProblems([5]), ['5 is not a provider; a provider is atproto or discord']);
  assert.equal(providersProblems(['toString', 'constructor']).length, 2);
  assert.equal(providersProblems(['discord', 'discord', 'discord']).length, 1);
  assert.equal(providersProblems(['x', 'x']).filter((p) => p.includes('is not a provider')).length, 1);
});

test('the words cannot be changed by a caller', () => {
  assert.ok(Object.isFrozen(PROVIDERS) && Object.values(PROVIDERS).every(Object.isFrozen));
});

test("an instance's bad providers list is one of its problems", () => {
  assert.deepEqual(instanceProblems(testInstance), []);
  assert.match(instanceProblems({ ...testInstance, providers: ['myspace'] as never }).join('\n'), /myspace/);
});
