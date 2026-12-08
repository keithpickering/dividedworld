/**
 * Present For You's wrapping (docs/plans/2026-12-05-present-renders-design.md, section 2): ten papers and ten ribbons, each a key, a name and a color, and the default a box
 * played with no wrapping is drawn in.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_WRAP, PAPERS, RIBBONS } from './present-wrapping.ts';

const HEX = /^#[0-9a-f]{6}$/;

for (const [label, list] of [['papers', PAPERS], ['ribbons', RIBBONS]] as const) {
  test(`${label} are ten entries with unique lowercase keys and six-digit hex colors`, () => {
    assert.equal(list.length, 10);
    const keys = list.map((w) => w.key);
    assert.equal(new Set(keys).size, keys.length, 'keys are unique');
    for (const w of list) {
      assert.match(w.key, /^[a-z]+$/u, `key ${w.key} is lowercase letters only`);
      assert.match(w.hex, HEX, `${w.key} has a six-digit hex color`);
    }
  });
}

test('the default wrapping is cherry paper with a gold ribbon, and both are in their lists', () => {
  assert.deepEqual(DEFAULT_WRAP, { paper: 'cherry', ribbon: 'gold' });
  assert.ok(PAPERS.some((p) => p.key === DEFAULT_WRAP.paper));
  assert.ok(RIBBONS.some((r) => r.key === DEFAULT_WRAP.ribbon));
});
