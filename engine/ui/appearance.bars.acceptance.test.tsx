/**
 * Acceptance (the bar styles plan, Task 2): a theme's bar style. `resolveAppearance` carries the chosen theme's `bars`
 * (the gel bar where it names none or anything else), and `applyAppearance` marks the root `data-kb-bars` for the flat
 * and pixel bars and leaves the gel bar unmarked.
 */
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { applyAppearance, resolveAppearance, type AppearancePreference } from './appearance.ts';
import type { BarStyle } from './types.ts';

type Themes = Parameters<typeof applyAppearance>[2];
type Theme = Themes[number];
const theme = (key: string, bars?: BarStyle): Theme => ({ key, name: key, href: `/${key}.css`, modes: 'both', preview: {}, ...(bars ? { bars } : {}) });
const pref = (name: string): AppearancePreference => ({ theme: name, motion: 'system' });

const root = document.documentElement;
const mark = () => root.getAttribute('data-kb-bars');

beforeEach(() => {
  document.querySelector('link#kb-theme')?.remove();
  root.removeAttribute('data-kb-bars');
});
afterEach(() => {
  document.querySelector('link#kb-theme')?.remove();
  for (const a of ['data-kb-bars', 'data-kb-theme']) root.removeAttribute(a);
});

describe('resolveAppearance(...).bars', () => {
  test('a house theme with no bars is the gel bar', () => {
    expect(resolveAppearance(pref('default'), [theme('house')]).bars).toBe('gel');
  });
  test('a house theme with bars gel is the gel bar', () => {
    expect(resolveAppearance(pref('default'), [theme('house', 'gel')]).bars).toBe('gel');
  });
  test('a chosen theme with bars pixel is the pixel bar', () => {
    expect(resolveAppearance(pref('steel'), [theme('house'), theme('steel', 'pixel')]).bars).toBe('pixel');
  });
  test('a chosen theme with bars flat is the flat bar', () => {
    expect(resolveAppearance(pref('green'), [theme('house'), theme('green', 'flat')]).bars).toBe('flat');
  });
  test('"default" is the first theme, and then bars is the first theme\'s', () => {
    expect(resolveAppearance(pref('default'), [theme('house', 'pixel'), theme('steel')]).bars).toBe('pixel');
  });
  test('a key the instance does not offer is the first theme, whose bars is the gel bar here', () => {
    expect(resolveAppearance(pref('nowhere'), [theme('house'), theme('steel', 'pixel')]).bars).toBe('gel');
  });
  test('a key the instance does not offer is the first theme, and then bars is the first theme\'s', () => {
    expect(resolveAppearance(pref('nowhere'), [theme('house', 'flat'), theme('steel', 'pixel')]).bars).toBe('flat');
  });
  test('a theme that holds anything else for bars is the gel bar', () => {
    const odd = { ...theme('odd'), bars: 'neon' as unknown as BarStyle };
    expect(resolveAppearance(pref('odd'), [theme('house', 'pixel'), odd]).bars).toBe('gel');
  });
  test('[holds] every other field of the result is as on main', () => {
    const a = resolveAppearance({ theme: 'steel', mode: 'dark', motion: 'snappy' }, [theme('house'), { ...theme('steel', 'pixel'), modes: 'both' }]);
    expect(a).toMatchObject({ key: 'steel', href: '/steel.css', banner: null, mode: 'dark', motion: 'full', feel: 'snappy' });
  });
});

describe('applyAppearance marks the root data-kb-bars', () => {
  test('[holds] a house theme with no bars leaves the root unmarked', () => {
    applyAppearance(document, pref('default'), [theme('house')]);
    expect(mark()).toBeNull();
  });
  test('[holds] a house theme with bars gel leaves the root unmarked', () => {
    applyAppearance(document, pref('default'), [theme('house', 'gel')]);
    expect(mark()).toBeNull();
  });
  test('a theme with bars pixel marks the root pixel', () => {
    applyAppearance(document, pref('steel'), [theme('house'), theme('steel', 'pixel')]);
    expect(mark()).toBe('pixel');
  });
  test('a theme with bars flat marks the root flat', () => {
    applyAppearance(document, pref('green'), [theme('house'), theme('green', 'flat')]);
    expect(mark()).toBe('flat');
  });
  test('"default" marks what the first theme says', () => {
    applyAppearance(document, pref('default'), [theme('house', 'pixel'), theme('steel')]);
    expect(mark()).toBe('pixel');
  });
  test('[holds] a key the instance does not offer is the first theme, and with no bars there the root is unmarked', () => {
    applyAppearance(document, pref('nowhere'), [theme('house'), theme('steel', 'pixel')]);
    expect(mark()).toBeNull();
  });
  test('[holds] a theme that holds anything else for bars leaves the root unmarked', () => {
    const odd = { ...theme('odd'), bars: 'neon' as unknown as BarStyle };
    applyAppearance(document, pref('odd'), [theme('house', 'pixel'), odd]);
    expect(mark()).toBeNull();
  });
  test('applying pixel and then a theme with no bars takes the mark off', () => {
    const themes = [theme('house'), theme('steel', 'pixel')];
    applyAppearance(document, pref('steel'), themes);
    expect(mark()).toBe('pixel');
    applyAppearance(document, pref('default'), themes);
    expect(mark()).toBeNull();
  });
  test('applying pixel and then flat replaces the mark', () => {
    const themes = [theme('house'), theme('steel', 'pixel'), theme('green', 'flat')];
    applyAppearance(document, pref('steel'), themes);
    expect(mark()).toBe('pixel');
    applyAppearance(document, pref('green'), themes);
    expect(mark()).toBe('flat');
  });
  test('[holds] everything else it does is as on main: the theme link and the theme mark', () => {
    applyAppearance(document, pref('steel'), [theme('house'), theme('steel', 'pixel')]);
    expect(document.querySelector('link#kb-theme')?.getAttribute('href')).toBe('/steel.css');
    expect(root.getAttribute('data-kb-theme')).toBe('steel');
  });
});
