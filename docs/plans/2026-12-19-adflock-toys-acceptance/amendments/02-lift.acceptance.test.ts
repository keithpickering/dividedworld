/**
 * Acceptance tests for the lift (Task 10): with `adflock-toys` lifted the toy ads are in the deal where deployed, the placeholder
 * wigglers is the Wigglers, the flag is gone, and the Lens has no report.
 * Boundary: instances/divided-world/ui/adflock/ads.ts, instances/divided-world/ui/adflock/words.ts, instances/divided-world/flags.ts.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dealt } from './ads.ts';
import * as words from './words.ts';
import { dividedWorldFlags } from '../../flags.ts';

/* The flag is read through a loose type: once lifted it is no name of the registry. */
const flag = dividedWorldFlags as unknown as { names: readonly string[] };

test("dealt('deployed') is fourteen ads: the nine, cookies, then wigglers, keygen, punch and duck", () => {
  const got = dealt('deployed');
  assert.equal(got.length, 14);
  assert.deepEqual(got.map((a) => a.key), ['aura-finance', 'visitor', 'mod-bot', 'ram', 'toast', 'warranty', 'companion', 'doctors', 'rate', 'cookies', 'wigglers', 'keygen', 'punch', 'duck']);
});

test('the ad keyed wigglers is the Wigglers, with the wiggler toy, and no ad says Caterpillar', () => {
  const got = dealt('deployed');
  const w = got.find((a) => a.key === 'wigglers')!;
  assert.equal(w.title, 'Hot Wigglers in your thread');
  assert.equal(w.text, 'Calm, single Wigglers want to meet YOU. Must love flowers.');
  assert.deepEqual(w.toy, { kind: 'wiggler' });
  for (const a of got) assert.doesNotMatch(`${a.title} ${a.text}`, /Caterpillar/, a.key);
});

test("dealt('dev') is dealt('deployed')", () => {
  assert.deepEqual(dealt('dev'), dealt('deployed'));
});

test('the adflock-toys flag is lifted: no longer in the registry, and the keygen is in the deal it guarded', () => {
  assert.equal(flag.names.includes('adflock-toys'), false);
  assert.ok(dealt('deployed').some((a) => a.key === 'keygen'));
});

test("AdFlock's words export no Lens report: the Lens reads only its state and its ends", () => {
  assert.equal('LENS_REPORT' in words, false);
  assert.deepEqual(Object.keys(words).sort(), ['ENDS', 'STATE_CLEARED', 'STATE_COVERED']);
});
