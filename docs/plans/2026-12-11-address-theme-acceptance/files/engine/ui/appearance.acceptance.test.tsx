/**
 * Acceptance: the address's look, and applying a look without remembering it (docs/plans/2026-12-11-address-theme-plan.md,
 * Task 1). Written from the plan's Spec before the code; laid in unchanged by the build.
 *
 * The splash is remembered only when its eight tokens resolve, so each case puts them on the root (as a theme's stylesheet
 * would) and clears storage first. The device's light or dark is a stubbed `matchMedia` set up before the file's first apply,
 * so the one listener `applyAppearance` adds per document is the one these cases fire.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { addressPreference, applyAppearance, type AppearancePreference } from './appearance.ts';
import { SPLASH_KEY, SPLASH_TOKENS, parseStored } from './frame/splash/stored.ts';

/** The themes as applyAppearance takes them (their type is the engine's ThemeOption, reached through the boundary). */
const themes: Parameters<typeof applyAppearance>[2] = [
  { key: 'house', name: 'House', href: '/house.css', modes: 'both', preview: {} },
  { key: 'midnight', name: 'Midnight', href: '/midnight.css', modes: 'dark', preview: {} },
];

describe('addressPreference: the look an address names', () => {
  const table: readonly (readonly [string, AppearancePreference | null])[] = [
    ['', null],
    ['?', null],
    ['?theme=midnight', { theme: 'midnight', mode: 'system', motion: 'system' }],
    ['theme=midnight', { theme: 'midnight', mode: 'system', motion: 'system' }],
    ['?mode=dark', { theme: 'default', mode: 'dark', motion: 'system' }],
    ['?theme=house&mode=light', { theme: 'house', mode: 'light', motion: 'system' }],
    ['?fixture=boards&theme=hot-rod', { theme: 'hot-rod', mode: 'system', motion: 'system' }],
    ['?theme=midnight&theme=fan-site', { theme: 'midnight', mode: 'system', motion: 'system' }],
    ['?theme=nope', { theme: 'nope', mode: 'system', motion: 'system' }],
    ['?theme=midnight&mode=blue', { theme: 'midnight', mode: 'system', motion: 'system' }],
    ['?theme=', null],
    ['?mode=blue', null],
    ['?mode=Dark', null],
    ['?page=2', null],
  ];
  test.each(table)('%j names %j', (search, expected) => {
    const got = addressPreference(search);
    /* Exactly these keys: toStrictEqual refuses an extra key, even one holding undefined. */
    expect(got).toStrictEqual(expected);
    if (got !== null) expect(Object.keys(got).sort()).toEqual(['mode', 'motion', 'theme']);
  });
});

describe('applyAppearance and the splash memory', () => {
  const root = document.documentElement;
  const link = () => document.querySelector<HTMLLinkElement>('link#kb-theme');
  const colors = ['#101010', '#fafafa', '#202020', '#303030', '#404040', '#505050', '#606060', '#707070'];
  const stored = () => localStorage.getItem(SPLASH_KEY);
  let dark = false;
  const handlers: Array<() => void> = [];
  /** The device turning light or dark, as its media query reports it. */
  const deviceTurns = (to: 'light' | 'dark') => { dark = to === 'dark'; for (const h of handlers) h(); };
  /** The theme link's sheet is in: the browser has loaded it. */
  const sheetIn = () => Object.defineProperty(link()!, 'sheet', { value: {}, configurable: true });

  beforeAll(() => {
    vi.stubGlobal('matchMedia', () => ({
      get matches() { return dark; },
      addEventListener: (_: string, h: () => void) => { handlers.push(h); },
      removeEventListener: () => {},
    }));
  });
  afterAll(() => { vi.unstubAllGlobals(); });
  beforeEach(() => {
    document.querySelector('link#kb-theme')?.remove();
    localStorage.clear();
    dark = false;
    SPLASH_TOKENS.forEach((t, i) => root.style.setProperty(t, colors[i]!));
    root.style.setProperty('--kb-titlebar-default-from', '#000080');
    root.style.setProperty('--kb-titlebar-default-to', '#1084d0');
  });
  afterEach(() => {
    SPLASH_TOKENS.forEach((t) => root.style.removeProperty(t));
    for (const p of ['--kb-titlebar-default-from', '--kb-titlebar-default-to', '--kb-titlebar-from', '--kb-titlebar-to']) root.style.removeProperty(p);
    localStorage.clear();
  });

  describe('with options left out, or remember: true, as on main', () => {
    test('[holds] options left out: nothing before the link loads, the appearance on its load', () => {
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
      expect(stored()).toBeNull();
      link()!.dispatchEvent(new Event('load'));
      expect(parseStored(stored())).toMatchObject({ mode: 'light', fixed: false, motion: null });
    });

    test('[holds] remember: true: the appearance on the link\'s load', () => {
      applyAppearance(document, { theme: 'midnight', motion: 'reduce' }, themes, undefined, { remember: true });
      expect(stored()).toBeNull();
      link()!.dispatchEvent(new Event('load'));
      expect(parseStored(stored())).toMatchObject({ mode: 'dark', fixed: true, motion: 'reduce' });
    });

    test('[holds] options left out: at once when the same href\'s sheet is already in', () => {
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
      sheetIn();
      applyAppearance(document, { theme: 'default', mode: 'dark', motion: 'reduce' }, themes);
      expect(parseStored(stored())).toMatchObject({ mode: 'dark', fixed: true, motion: 'reduce' });
    });

    test('[holds] options left out: again when the device changes while the mode follows it', () => {
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
      deviceTurns('dark');
      expect(parseStored(stored())).toMatchObject({ mode: 'dark', fixed: false });
    });
  });

  describe('with remember: false', () => {
    /** Everything applyAppearance puts on the page: the link's href, every data-kb-* mark on the root, and the root's inline style. */
    const marks = () => ({
      href: link()?.getAttribute('href') ?? null,
      attributes: Object.fromEntries([...root.attributes].filter((a) => a.name.startsWith('data-kb-')).map((a) => [a.name, a.value]).sort()),
      style: root.getAttribute('style'),
    });
    const full: AppearancePreference = {
      theme: 'midnight', mode: 'light', motion: 'snappy', smoke: 'low', contrast: 'high', textSize: 150, effects: 'bright',
      titlebarFrom: '#ff0000', titlebarTo: '#00ff00',
    };

    test('shows the page as remember: true does, and writes nothing at once or on the link\'s load', () => {
      applyAppearance(document, full, themes, undefined, { remember: true });
      const remembered = marks();
      document.querySelector('link#kb-theme')?.remove();
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
      document.querySelector('link#kb-theme')?.remove();
      localStorage.clear();

      applyAppearance(document, full, themes, undefined, { remember: false });
      expect(marks()).toEqual(remembered);
      expect(root.getAttribute('data-kb-theme')).toBe('midnight');
      expect(root.getAttribute('data-kb-mode')).toBe('dark');
      expect(root.getAttribute('data-kb-motion')).toBe('full');
      expect(link()!.getAttribute('href')).toBe('/midnight.css');
      expect(stored()).toBeNull();
      link()!.dispatchEvent(new Event('load'));
      expect(stored()).toBeNull();
    });

    test('writes nothing at once when the same href\'s sheet is already in', () => {
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
      sheetIn();
      localStorage.clear();
      applyAppearance(document, { theme: 'default', mode: 'dark', motion: 'reduce' }, themes, undefined, { remember: false });
      expect(root.getAttribute('data-kb-mode')).toBe('dark');
      expect(stored()).toBeNull();
    });

    test('a load listener left by an earlier remembered apply writes nothing while the unremembered apply is the latest', () => {
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
      applyAppearance(document, { theme: 'default', mode: 'dark', motion: 'system' }, themes, undefined, { remember: false });
      link()!.dispatchEvent(new Event('load'));
      expect(stored()).toBeNull();
    });

    test('writes nothing when the device changes light or dark while it is the latest apply', () => {
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes, undefined, { remember: false });
      link()!.dispatchEvent(new Event('load'));
      deviceTurns('dark');
      deviceTurns('light');
      expect(stored()).toBeNull();
    });

    test('a later apply without remember: false remembers again on its link\'s load', () => {
      applyAppearance(document, { theme: 'midnight', motion: 'system' }, themes, undefined, { remember: false });
      link()!.dispatchEvent(new Event('load'));
      expect(stored()).toBeNull();
      applyAppearance(document, { theme: 'default', mode: 'light', motion: 'reduce' }, themes);
      expect(stored()).toBeNull();
      link()!.dispatchEvent(new Event('load'));
      expect(parseStored(stored())).toMatchObject({ mode: 'light', fixed: true, motion: 'reduce' });
    });

    test('a later apply without remember: false remembers again at once when its sheet is already in', () => {
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes, undefined, { remember: false });
      link()!.dispatchEvent(new Event('load'));
      sheetIn();
      expect(stored()).toBeNull();
      applyAppearance(document, { theme: 'default', mode: 'dark', motion: 'full' }, themes, undefined, { remember: true });
      expect(parseStored(stored())).toMatchObject({ mode: 'dark', fixed: true, motion: 'full' });
    });

    test('a later apply without remember: false remembers again on a device change while its mode follows the device', () => {
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes, undefined, { remember: false });
      deviceTurns('dark');
      expect(stored()).toBeNull();
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
      localStorage.clear();
      deviceTurns('light');
      expect(parseStored(stored())).toMatchObject({ mode: 'light', fixed: false });
    });
  });
});
