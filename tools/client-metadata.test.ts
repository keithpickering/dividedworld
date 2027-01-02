/** The dev server's half of tools/client-metadata.mjs; the build's half is held by client-metadata.acceptance.test.ts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLIENT_METADATA_PATH, clientMetadata } from '../engine/rules/providers.ts';
import { clientMetadataPlugin } from './client-metadata.mjs';

type Handle = (req: { url?: string }, res: { setHeader(k: string, v: string): void; end(body: string): void }, next: () => void) => void;

/** One request through what the plugin adds to the dev server: what it answered, or that it passed the request on. */
function ask(providers: readonly string[], url: string) {
  const added: Handle[] = [];
  const plugin = clientMetadataPlugin({ site: 'https://board.test', name: 'Test Board', providers });
  (plugin.configureServer as (server: unknown) => void)({ middlewares: { use: (fn: Handle) => { added.push(fn); } } });
  const got = { passed: added.length === 0, headers: {} as Record<string, string>, body: null as string | null };
  for (const fn of added) fn({ url }, { setHeader: (k, v) => { got.headers[k] = v; }, end: (b) => { got.body = b; } }, () => { got.passed = true; });
  return got;
}

test('the dev server answers the file as JSON, with a query or without', () => {
  for (const url of [CLIENT_METADATA_PATH, `${CLIENT_METADATA_PATH}?x=1`]) {
    const got = ask(['atproto', 'discord'], url);
    assert.equal(got.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(got.body!), clientMetadata('https://board.test', 'Test Board'));
    assert.equal(got.passed, false);
  }
});

test('every other path is passed on', () => {
  for (const url of ['/', '/connect', `${CLIENT_METADATA_PATH}/x`, `/a${CLIENT_METADATA_PATH}`]) {
    const got = ask(['atproto'], url);
    assert.equal(got.passed, true, url);
    assert.equal(got.body, null, url);
  }
});

test('without atproto nothing answers at that path', () => {
  const got = ask(['discord'], CLIENT_METADATA_PATH);
  assert.equal(got.passed, true);
  assert.equal(got.body, null);
});
