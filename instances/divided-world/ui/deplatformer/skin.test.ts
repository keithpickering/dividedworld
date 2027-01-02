/** Deplatformer's colors from the board's theme, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { colorIn, lightness, skinOf } from './skin.ts';

test('a dark theme whose frame and bars are near black still has trim that can be seen', () => {
  const theme: Record<string, string> = { '--kb-bg': '#121018', '--kb-frame': '#000000', '--kb-bar-bg': '#1e1a2c' };
  const trim = skinOf((name) => theme[name] ?? '').trim;
  assert.ok(lightness(colorIn(trim)!) >= 0.2, trim);
});
