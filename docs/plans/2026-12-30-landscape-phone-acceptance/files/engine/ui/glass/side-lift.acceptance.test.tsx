/**
 * Acceptance: the lift (docs/plans/2026-12-30-landscape-phone-plan.md, Task 10). Held: read as a deployed build reads it (the
 * mode is `production` before anything of the engine is imported), the side HUD's rule answers for the window it is in.
 */
import { afterAll, beforeAll, expect, test, vi } from 'vitest';

type Side = typeof import('./side.ts');
let side: Side;

beforeAll(async () => {
  vi.stubEnv('MODE', 'production');
  vi.resetModules();
  side = await import('./side.ts');
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function windowOf(width: number, height: number): void {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('innerHeight', height);
  vi.stubGlobal('matchMedia', (media: string) => {
    const matches = media.split(',').some((one) => [...one.matchAll(/\(\s*([a-z-]+)\s*:\s*([a-z0-9.]+)\s*\)/gu)].every(([, name, value]) => {
      const n = parseFloat(value!) * (value!.endsWith('em') ? 16 : 1);
      if (name === 'orientation') return value === (width > height ? 'landscape' : 'portrait');
      if (name === 'min-width') return width >= n;
      if (name === 'max-width') return width <= n;
      if (name === 'min-height') return height >= n;
      if (name === 'max-height') return height <= n;
      return false;
    }));
    return { media, matches, addEventListener() {}, removeEventListener() {} };
  });
}

test('a deployed build has the side HUD on a phone held sideways, and not upright', () => {
  windowOf(844, 390);
  expect(side.sideHudHere(100)).toBe(true);
  windowOf(390, 844);
  expect(side.sideHudHere(100)).toBe(false);
});

test('a deployed build takes the text size into account: 844 by 560 is sideways at 200% and not at 100%', () => {
  windowOf(844, 560);
  expect(side.sideHudHere(200)).toBe(true);
  expect(side.sideHudHere(100)).toBe(false);
});
