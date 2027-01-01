/**
 * Acceptance for Task 1 of docs/plans/2027-01-01-connected-accounts-plan.md, cases 1 to 6 (Divided World's own list is in
 * instances/divided-world/connect-providers.acceptance.test.ts).
 *
 * Not decided by the Spec, so not asserted: `@@name`, a did:plc or did:web that is not well formed, a DID with capitals, an https
 * address that spells out port 443, whether `null` is "no list", and the words of a problem beyond the key it names.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROVIDERS, clientMetadata, handleOf, providersProblems } from './providers.ts';

const HANDLE = 'name.bsky.social';

test('1. Words: each provider has its label and its name', () => {
  assert.deepEqual(PROVIDERS, { atproto: { label: 'Bluesky / atproto', name: 'Bluesky' }, discord: { label: 'Discord', name: 'Discord' } });
});

test('2. A handle: trimmed, lower case, without one leading @, from each form', () => {
  for (const typed of [
    'Name.bsky.social', '@name.bsky.social', 'at://name.bsky.social', 'https://bsky.app/profile/name.bsky.social', '  NAME.BSKY.SOCIAL \t\n',
  ]) assert.equal(handleOf(typed), HANDLE, JSON.stringify(typed));
});

test('2. A handle: the invisible marks are dropped', () => {
  const marks = [0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069, 0xfeff];
  for (const point of marks) {
    const mark = String.fromCharCode(point);
    for (const typed of [`${mark}@name.bsky.social`, `name.bsky${mark}.social`, `name.bsky.social${mark}`]) {
      assert.equal(handleOf(typed), HANDLE, `U+${point.toString(16)} in ${JSON.stringify(typed)}`);
    }
  }
});

test('3. Other forms: a DID is kept as it is', () => {
  for (const did of ['did:plc:abcdefghijklmnopqrstuvwx', 'did:plc:yz234567yz234567yz234567', 'did:web:example.com']) {
    assert.equal(handleOf(did), did);
  }
});

test('3. Other forms: any other https address is its origin', () => {
  assert.equal(handleOf('https://pds.example.com/some/page'), 'https://pds.example.com');
  assert.equal(handleOf('https://pds.example.com'), 'https://pds.example.com');
});

test('4. What is no handle is null', () => {
  const label = (n: number) => 'a'.repeat(n);
  /* Three labels of 63, then one more and `.social`: 253 characters in all, and 254. */
  const long = (last: number) => [label(63), label(63), label(63), label(last), 'social'].join('.');
  assert.equal(handleOf(`${label(63)}.social`), `${label(63)}.social`, 'a label of 63 is a handle');
  assert.equal(long(54).length, 253);
  assert.equal(handleOf(long(54)), long(54), 'a whole of 253 is a handle');
  for (const typed of [
    '', 'name', 'name@example.com', 'name..social', '-name.social', 'name-.social', 'name.-social', 'name.social-',
    `${label(64)}.social`, long(55), 'name.1social', '127.0.0.1',
    'name.local', 'name.localhost', 'name.internal', 'name.arpa', 'name.onion', 'name.invalid', 'name.example', 'name.alt',
    'http://pds.example.com', 'https://someone@pds.example.com', 'https://someone:word@pds.example.com', 'https://pds.example.com:8443',
  ]) assert.equal(handleOf(typed), null, JSON.stringify(typed));
});

const FILE = {
  client_id: 'https://board.test/oauth-client-metadata.json',
  client_name: 'Test Board',
  client_uri: 'https://board.test',
  redirect_uris: ['https://board.test/connect'],
  scope: 'atproto',
  grant_types: ['authorization_code'],
  response_types: ['code'],
  token_endpoint_auth_method: 'none',
  application_type: 'web',
  dpop_bound_access_tokens: true,
};

test('5. The file, with and without a trailing slash on the site', () => {
  assert.deepEqual(clientMetadata('https://board.test', 'Test Board'), FILE);
  assert.deepEqual(clientMetadata('https://board.test/', 'Test Board'), FILE);
});

test('5. The file: a site that is not https, or has a port, throws', () => {
  assert.deepEqual(clientMetadata('https://board.test', 'Test Board'), FILE);
  for (const site of ['http://board.test', 'https://board.test:8443']) assert.throws(() => clientMetadata(site, 'Test Board'), site);
});

test('6. The list: nothing wrong with none, one empty, or both', () => {
  assert.deepEqual(providersProblems(undefined), []);
  assert.deepEqual(providersProblems([]), []);
  assert.deepEqual(providersProblems(['atproto', 'discord']), []);
});

test('6. The list: an unknown key and one given twice are named, and what is no list is a problem', () => {
  const unknown = providersProblems(['atproto', 'myspace']);
  assert.ok(unknown.length > 0 && unknown.some((p) => p.includes('myspace')), unknown.join('; '));
  const twice = providersProblems(['discord', 'discord']);
  assert.ok(twice.length > 0 && twice.some((p) => p.includes('discord')), twice.join('; '));
  for (const given of ['discord', {}, 3]) assert.ok(providersProblems(given).length > 0, JSON.stringify(given));
});
