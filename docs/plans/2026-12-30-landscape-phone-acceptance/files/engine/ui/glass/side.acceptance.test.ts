/**
 * Acceptance: the rule for the side HUD (docs/plans/2026-12-30-landscape-phone-plan.md, Task 1). Held: `sideHud` is true exactly
 * when the window is wider than tall, 560 or more wide, and under 480 tall (under 600 from 150% text); `sideHudHere` reads this
 * window while the feature is lit, as it is under node.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sideHud, sideHudHere } from './side.ts';

type Row = readonly [width: number, height: number, textSize: number, side: boolean];

function held(rows: readonly Row[]): void {
  const got = rows.map(([width, height, textSize]) => [width, height, textSize, sideHud({ width, height, textSize })]);
  assert.deepEqual(got, rows.map((r) => [...r]));
}

test('phones held sideways are in, and one held upright is out', () => {
  held([[844, 390, 100, true], [667, 375, 200, true], [568, 320, 100, true], [390, 844, 100, false]]);
});

test('the window is wider than it is tall', () => {
  held([[600, 450, 100, true], [600, 600, 200, false]]);
});

test('the window is 560 or more wide', () => {
  held([[560, 479, 100, true], [559, 300, 100, false]]);
});

test('under 150% text the window is under 480 tall', () => {
  held([[1280, 450, 100, true], [844, 480, 100, false], [844, 480, 125, false]]);
});

test('from 150% text the window is under 600 tall', () => {
  held([[844, 480, 150, true], [1000, 599, 200, true], [1000, 600, 200, false]]);
});

/** Runs `read` in a window of this size, set as a browser would say it. */
function inWindow<T>(width: number, height: number, read: () => T): T {
  const matches = (query: string): boolean => query.split(',').some((one) => {
    const clauses = [...one.matchAll(/\(\s*([a-z-]+)\s*:\s*([a-z0-9.]+)\s*\)/gu)];
    return clauses.every(([, name, value]) => {
      const n = parseFloat(value!) * (value!.endsWith('em') ? 16 : 1);
      if (name === 'orientation') return value === (width > height ? 'landscape' : 'portrait');
      if (name === 'min-width') return width >= n;
      if (name === 'max-width') return width <= n;
      if (name === 'min-height') return height >= n;
      if (name === 'max-height') return height <= n;
      return false;
    });
  });
  const stubs: Record<string, unknown> = {
    window: globalThis,
    innerWidth: width,
    innerHeight: height,
    matchMedia: (media: string) => ({ media, matches: matches(media), addEventListener() {}, removeEventListener() {} }),
    document: { documentElement: { clientWidth: width, clientHeight: height, getAttribute: () => null, hasAttribute: () => false } },
  };
  const was = Object.keys(stubs).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(stubs)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  try {
    return read();
  } finally {
    for (const [key, descriptor] of was) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as unknown as Record<string, unknown>)[key];
    }
  }
}

test('this window is judged by the rule while the feature is lit', () => {
  assert.equal(inWindow(844, 390, () => sideHudHere(100)), true);
  assert.equal(inWindow(390, 844, () => sideHudHere(100)), false);
  assert.equal(inWindow(844, 560, () => sideHudHere(200)), true);
  assert.equal(inWindow(844, 560, () => sideHudHere(100)), false);
});
