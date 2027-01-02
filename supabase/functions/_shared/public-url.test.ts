import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicUrl } from './public-url.ts';

test('https on its usual port to a public name is answered as a URL', () => {
  for (const [given, href] of [
    ['https://Pds.Test/a?b', 'https://pds.test/a?b'], ['https://pds.test:443/', 'https://pds.test/'], ['https://pds.test./', 'https://pds.test./'],
    ['https://locally.test/', 'https://locally.test/'], ['https://a.localhost.test/', 'https://a.localhost.test/'],
    ['https://home.test/', 'https://home.test/'], ['https://ahome.corps/', 'https://ahome.corps/'],
  ] as const) assert.equal(publicUrl(given)?.href, href, given);
  assert.equal(publicUrl('/b', new URL('https://pds.test/a'))?.href, 'https://pds.test/b');
});

test('anything else is null', () => {
  for (const address of [
    'junk', '/b', 'http://pds.test/', 'https://pds.test:8443/', 'https://u@pds.test/', 'https://:p@pds.test/', 'https://intranet/', 'https://intranet./',
    'https://pds.test../', 'https://pds..test/', 'https://127.0.0.1/', 'https://0x7f.1/', 'https://[::1]/', 'https://a.localhost/', 'https://a.local/',
    'https://a.internal/', 'https://a.internal./', 'https://a.lan/', 'https://home.arpa/', 'https://a.home.arpa/',
    'https://localhost.localdomain/', 'https://a.svc/', 'https://a.intranet/', 'https://a.home/', 'https://a.corp./',
  ]) assert.equal(publicUrl(address), null, address);
});
