/**
 * Acceptance for Task 8 of docs/plans/2027-01-01-connected-accounts-plan.md, cases 1 and 2: the client metadata file, and no flag.
 *
 * Not decided by the Spec, so not asserted: the dev server's answer, the plugin's name, and the file's spacing.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engineFlags } from '../engine/flags.ts';
import { clientMetadata } from '../engine/rules/providers.ts';
import { clientMetadataPlugin } from './client-metadata.mjs';

interface Emitted { type?: string; fileName?: string; source?: string | Uint8Array }

/** What the plugin's generateBundle emits, as Rollup calls it. */
async function emitted(providers: readonly ('atproto' | 'discord')[]): Promise<Emitted[]> {
  const out: Emitted[] = [];
  const plugin = clientMetadataPlugin({ site: 'https://board.test', name: 'Test Board', providers });
  const hook = plugin.generateBundle as unknown;
  const run = (typeof hook === 'function' ? hook : (hook as { handler: unknown }).handler) as (this: unknown, ...args: unknown[]) => unknown;
  await run.call({ emitFile: (file: Emitted) => { out.push(file); return 'ref'; } }, {}, {}, true);
  return out;
}

test('1. The build emits the file, and the flag is gone', async () => {
  const files = await emitted(['atproto', 'discord']);
  assert.equal(files.length, 1);
  assert.equal(files[0]!.type, 'asset');
  assert.equal(files[0]!.fileName, 'oauth-client-metadata.json');
  const source = files[0]!.source!;
  assert.deepEqual(JSON.parse(typeof source === 'string' ? source : new TextDecoder().decode(source)), clientMetadata('https://board.test', 'Test Board'));
  assert.ok(!(engineFlags.names as readonly string[]).includes('connected-accounts'), 'the flag is still in the registry');
});

test('2. No file without atproto, and one with it', async () => {
  assert.equal((await emitted(['discord'])).length, 0);
  assert.equal((await emitted([])).length, 0);
  assert.equal((await emitted(['atproto'])).length, 1);
});
