/** Deplatformer's colors from the board's theme, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { colorIn, lightness, skinOf } from './skin.ts';

test('a dark theme whose frame and bars are near black still has trim that can be seen', () => {
  const theme: Record<string, string> = { '--kb-bg': '#121018', '--kb-frame': '#000000', '--kb-bar-bg': '#1e1a2c' };
  const trim = skinOf((name) => theme[name] ?? '').trim;
  assert.ok(lightness(colorIn(trim)!) >= 0.2, trim);
});

test('the first color that can be seen is taken, however the theme writes it', () => {
  const cases: [string, readonly number[] | null][] = [
    ['#abc', [170, 187, 204]],
    ['#1e2f40', [30, 47, 64]],
    ['#1e2f40cc', [30, 47, 64]],
    ['#1e2f4020', null],
    ['#00000000 #abcd', [170, 187, 204]],
    ['rgb(30, 47, 64)', [30, 47, 64]],
    ['rgba(30, 47, 64, 0.8)', [30, 47, 64]],
    ['rgb(30 47 64 / 20%)', null],
    ['rgb(30 47 64 / 80%)', [30, 47, 64]],
    ['linear-gradient(180deg, rgba(255,255,255,0) 0%, #1e2f40 40%, #fff)', [30, 47, 64]],
    ['transparent', null],
  ];
  for (const [value, want] of cases) assert.deepEqual(colorIn(value), want, value);
});

test('green reads as far lighter than blue, and a pale frame on a day sky and a black one on a night sky are made to show', () => {
  const close = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-6, `${got} is not ${want}`);
  ([[[255, 0, 0], 0.2126], [[0, 255, 0], 0.7152], [[0, 0, 255], 0.0722], [[255, 255, 255], 1]] as const).forEach(([c, want]) => close(lightness(c), want));
  const trim = (theme: Record<string, string>) => lightness(colorIn(skinOf((name) => theme[name] ?? '').trim)!);
  assert.ok(trim({ '--kb-bg': '#ffffff', '--kb-frame': '#e0f0e0' }) < 0.62);
  /* A mid blue is dark enough by eye to need lifting at night, though its blue is high. */
  assert.ok(trim({ '--kb-bg': '#000000', '--kb-frame': '#3030f0' }) >= 0.22);
});
