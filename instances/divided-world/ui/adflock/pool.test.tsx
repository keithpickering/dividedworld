/**
 * The ad pool and the four alerts (ads.ts `ADS`, sounds.ts `ALERTS`): tables built as their files load, imported afresh inside each test so what a reader meets is what is checked.
 */
import { describe, expect, test, vi } from 'vitest';

describe('the tables a load deals from', () => {
  test('the pool is the ten placeholders and then the four toy ads, in that order', async () => {
    vi.resetModules();
    const { ADS, TOY_ADS } = await import('./ads.ts');
    expect(ADS.filter((a) => !a.toy)).toHaveLength(10);
    expect(ADS).toHaveLength(10 + TOY_ADS.length);
    expect(ADS.slice(-TOY_ADS.length)).toEqual(TOY_ADS);
    expect(ADS.slice(0, 10).every((a) => !a.toy)).toBe(true);
  });

  test('a window arrives with one of four alerts: chord, ding, chimes or error', async () => {
    vi.resetModules();
    const { ALERTS } = await import('./sounds.ts');
    expect(ALERTS).toEqual(['chord', 'ding', 'chimes', 'error']);
  });
});
