import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { addressPreference, applyAppearance, motionReduced, resolveAppearance, smokeLevel, stageEffects, stageTheme, textSize, themeLanded } from './appearance.ts';
import { SPLASH_KEY, SPLASH_TOKENS, parseStored } from './frame/splash/stored.ts';
import type { GlassTheme, ThemeOption } from './types.ts';
import { testPanes } from './test-world.tsx';

const themes: ThemeOption[] = [
  { key: 'house', name: 'House', href: '/house.css', modes: 'both', preview: {} },
  { key: 'midnight', name: 'Midnight', href: '/midnight.css', modes: 'dark', preview: {} },
];

const fire = { moving: '/fire.gif', still: '/fire.png', height: 56, clear: 40, credit: { work: 'Fire', author: 'A. Painter', source: 'https://example.com/fire', license: 'CC BY-SA 3.0', licenseUrl: 'https://example.com/by-sa' } };

describe('a theme\'s banner art', () => {
  const art: ThemeOption[] = [...themes, { key: 'flames', name: 'Flames', href: '/flames.css', modes: 'dark', preview: {}, banner: fire }];
  test('resolves with its theme, and a theme without art resolves to none', () => {
    expect(resolveAppearance({ theme: 'flames', motion: 'system' }, art)).toMatchObject({ key: 'flames', banner: fire });
    expect(resolveAppearance({ theme: 'midnight', motion: 'system' }, art)).toMatchObject({ key: 'midnight', banner: null });
  });
  test('is put on the root as the properties frame.css paints, with the theme\'s key, and taken off with a theme that has none', () => {
    const root = document.documentElement;
    applyAppearance(document, { theme: 'flames', motion: 'system' }, art);
    expect(root.getAttribute('data-kb-theme')).toBe('flames');
    expect(root.style.getPropertyValue('--kb-banner-art-moving')).toBe('url("/fire.gif")');
    expect(root.style.getPropertyValue('--kb-banner-art-still')).toBe('url("/fire.png")');
    expect(root.style.getPropertyValue('--kb-banner-art-height')).toBe('56px');
    expect(root.style.getPropertyValue('--kb-banner-art-clear')).toBe('40px');
    applyAppearance(document, { theme: 'midnight', motion: 'system' }, art);
    expect(root.getAttribute('data-kb-theme')).toBe('midnight');
    for (const p of ['--kb-banner-art-moving', '--kb-banner-art-still', '--kb-banner-art-height', '--kb-banner-art-clear']) expect(root.style.getPropertyValue(p), p).toBe('');
  });
});

describe('the theme a preference resolves to', () => {
  test('"system" is the house theme, following the device', () => {
    expect(resolveAppearance({ theme: 'default', motion: 'system' }, themes)).toEqual({ key: 'house', href: '/house.css', banner: null, mode: null, motion: null, feel: 'smooth', bars: 'gel' });
  });
  test('the default theme in a mode the player chose', () => {
    expect(resolveAppearance({ theme: 'default', mode: 'light', motion: 'system' }, themes)).toMatchObject({ href: '/house.css', mode: 'light' });
    expect(resolveAppearance({ theme: 'default', mode: 'dark', motion: 'system' }, themes)).toMatchObject({ href: '/house.css', mode: 'dark' });
    expect(resolveAppearance({ theme: 'default', mode: 'system', motion: 'system' }, themes).mode).toBe(null);
  });
  test('a stored dark theme, once the migration has rewritten it, reads back as the default theme in dark', () => {
    expect(resolveAppearance({ theme: 'default', mode: 'dark', motion: 'system' }, themes)).toEqual({ key: 'house', href: '/house.css', banner: null, mode: 'dark', motion: null, feel: 'smooth', bars: 'gel' });
  });
  test('the first theme resolves whatever its key is: the engine names no theme', () => {
    const odd: ThemeOption[] = [{ key: 'ink', name: 'Ink', href: '/ink.css', modes: 'both', preview: {} }];
    expect(resolveAppearance({ theme: 'default', mode: 'dark', motion: 'system' }, odd)).toMatchObject({ href: '/ink.css', mode: 'dark' });
    expect(resolveAppearance({ theme: 'ink', mode: 'light', motion: 'system' }, odd)).toMatchObject({ href: '/ink.css', mode: 'light' });
  });
  test('a one-mode theme fixes the mode whatever mode says, and the stored mode is left alone', () => {
    const pref = { theme: 'midnight', mode: 'light' as const, motion: 'system' as const };
    expect(resolveAppearance(pref, themes)).toEqual({ key: 'midnight', href: '/midnight.css', banner: null, mode: 'dark', motion: null, feel: 'smooth', bars: 'gel' });
    expect(pref.mode).toBe('light');
    /* choosing the house theme again returns the player's own mode */
    expect(resolveAppearance({ ...pref, theme: 'default' }, themes)).toMatchObject({ href: '/house.css', mode: 'light' });
  });
  test('an instance theme with one mode is that mode', () => {
    expect(resolveAppearance({ theme: 'midnight', motion: 'system' }, themes)).toEqual({ key: 'midnight', href: '/midnight.css', banner: null, mode: 'dark', motion: null, feel: 'smooth', bars: 'gel' });
  });
  test('a theme the instance no longer offers falls back to the house theme on the device', () => {
    expect(resolveAppearance({ theme: 'gone', motion: 'system' }, themes)).toEqual({ key: 'house', href: '/house.css', banner: null, mode: null, motion: null, feel: 'smooth', bars: 'gel' });
  });
  test('a motion the engine does not know follows the device', () => {
    expect(resolveAppearance({ theme: 'default', motion: 'Reduce' as 'reduce' }, themes).motion).toBe(null);
    expect(resolveAppearance({ theme: 'default', motion: null as unknown as 'system' }, themes).motion).toBe(null);
  });
  test('motion: the device unless overridden', () => {
    expect(resolveAppearance({ theme: 'default', motion: 'reduce' }, themes).motion).toBe('reduce');
    expect(resolveAppearance({ theme: 'default', motion: 'full' }, themes).motion).toBe('full');
  });
  test('snappy is full motion at the snappy feel; full is the smooth feel; reduce and system keep the smooth feel', () => {
    expect(resolveAppearance({ theme: 'default', motion: 'snappy' }, themes)).toMatchObject({ motion: 'full', feel: 'snappy' });
    expect(resolveAppearance({ theme: 'default', motion: 'full' }, themes)).toMatchObject({ motion: 'full', feel: 'smooth', bars: 'gel' });
    expect(resolveAppearance({ theme: 'default', motion: 'reduce' }, themes)).toMatchObject({ motion: 'reduce', feel: 'smooth', bars: 'gel' });
    expect(resolveAppearance({ theme: 'default', motion: 'system' }, themes)).toMatchObject({ motion: null, feel: 'smooth', bars: 'gel' });
  });
  test('a stored Snappy survives a theme and a mode chosen beside it', () => {
    expect(resolveAppearance({ theme: 'default', mode: 'dark', motion: 'snappy' }, themes)).toEqual({ key: 'house', href: '/house.css', banner: null, mode: 'dark', motion: 'full', feel: 'snappy', bars: 'gel' });
    expect(resolveAppearance({ theme: 'midnight', mode: 'light', motion: 'snappy' }, themes)).toEqual({ key: 'midnight', href: '/midnight.css', banner: null, mode: 'dark', motion: 'full', feel: 'snappy', bars: 'gel' });
  });
});

describe('applying it to the page', () => {
  test('the device\'s own choice sets no attribute, so the theme\'s media query decides', () => {
    applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
    expect(document.documentElement.hasAttribute('data-kb-mode')).toBe(false);
    expect(document.documentElement.hasAttribute('data-kb-motion')).toBe(false);
    expect(document.querySelector<HTMLLinkElement>('link#kb-theme')?.getAttribute('href')).toBe('/house.css');
  });
  test('an override sets the attributes, and the theme link is swapped, never doubled', () => {
    applyAppearance(document, { theme: 'midnight', motion: 'reduce' }, themes);
    expect(document.documentElement.getAttribute('data-kb-mode')).toBe('dark');
    expect(document.documentElement.getAttribute('data-kb-motion')).toBe('reduce');
    expect(document.querySelectorAll('link#kb-theme')).toHaveLength(1);
    expect(document.querySelector<HTMLLinkElement>('link#kb-theme')?.getAttribute('href')).toBe('/midnight.css');
    applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
    expect(document.documentElement.hasAttribute('data-kb-mode')).toBe(false);
    expect(document.documentElement.hasAttribute('data-kb-motion')).toBe(false);
  });
});

describe('the motion feel on the page', () => {
  test('snappy marks full motion and the snappy feel; full the smooth feel; reduce reduce; system neither', () => {
    const root = document.documentElement;
    applyAppearance(document, { theme: 'default', motion: 'snappy' }, themes);
    expect(root.getAttribute('data-kb-motion')).toBe('full');
    expect(root.getAttribute('data-kb-motion-feel')).toBe('snappy');
    applyAppearance(document, { theme: 'default', motion: 'full' }, themes);
    expect(root.getAttribute('data-kb-motion')).toBe('full');
    expect(root.getAttribute('data-kb-motion-feel')).toBe('smooth');
    applyAppearance(document, { theme: 'default', motion: 'reduce' }, themes);
    expect(root.getAttribute('data-kb-motion')).toBe('reduce');
    applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
    expect(root.hasAttribute('data-kb-motion')).toBe(false);
    expect(root.hasAttribute('data-kb-motion-feel')).toBe(false);
  });
});

describe('whether motion is reduced', () => {
  const device = (reduce: boolean) => {
    window.matchMedia = ((q: string) => ({ matches: reduce && q.includes('reduce'), media: q })) as unknown as typeof window.matchMedia;
  };
  test('the device decides when the player has not overridden it', () => {
    applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
    device(true);
    expect(motionReduced()).toBe(true);
    device(false);
    expect(motionReduced()).toBe(false);
  });
  test('the player\'s override wins over the device either way', () => {
    device(false);
    applyAppearance(document, { theme: 'default', motion: 'reduce' }, themes);
    expect(motionReduced()).toBe(true);
    device(true);
    applyAppearance(document, { theme: 'default', motion: 'full' }, themes);
    expect(motionReduced()).toBe(false);
  });
});

describe('the glass\'s three preferences on the page', () => {
  const root = document.documentElement;
  const glass = {
    keys: {
      standard: { '--kb-glass-text': { value: '#f1ecff', tags: ['body'] } },
      high: { '--kb-glass-text': { value: '#ffffff', tags: ['body'] } },
    },
    smoke: { recipes: {}, surfaces: {} }, panes: testPanes, calm: { opacity: 0.85, feather: 32 }, dim: { opacity: 0.5 }, type: {}, weights: {}, leadings: {}, trackings: {}, strengths: {}, lines: {}, space: {}, measures: {}, fonts: [], classes: {}, orbs: { gradients: [], body: {} },
  } as unknown as GlassTheme;
  const marks = () => ['data-kb-smoke-level', 'data-kb-contrast', 'data-kb-text-size', 'data-kb-glass-key'].map((a) => root.getAttribute(a));

  test('the effects mark is on the root only while the choice is bright, and goes with the account', () => {
    const effects = () => root.getAttribute('data-kb-effects');
    applyAppearance(document, { theme: 'default', motion: 'system', effects: 'standard' }, themes, glass);
    expect(effects()).toBeNull();
    applyAppearance(document, { theme: 'default', motion: 'system', effects: 'bright' }, themes, glass);
    expect(effects()).toBe('bright');
    applyAppearance(document, { theme: 'default', motion: 'system' }, themes, glass);
    expect(effects()).toBeNull();
  });

  test('their defaults set no mark, and the glass keeps its standard key', () => {
    applyAppearance(document, { theme: 'default', motion: 'system', smoke: 'full', contrast: 'standard', textSize: 100 }, themes, glass);
    expect(marks()).toEqual([null, null, null, 'standard']);
    expect(root.style.getPropertyValue('--kb-glass-text')).toBe('#f1ecff');
  });

  test('each choice away from its default marks the root, and high contrast puts the high key\'s values on it', () => {
    applyAppearance(document, { theme: 'default', motion: 'system', smoke: 'off', contrast: 'high', textSize: 200 }, themes, glass);
    expect(marks()).toEqual(['off', 'high', '200', 'high']);
    expect(root.style.getPropertyValue('--kb-glass-text')).toBe('#ffffff');
    expect(smokeLevel()).toBe('off');
    expect(textSize()).toBe(200);
    applyAppearance(document, { theme: 'default', motion: 'system', smoke: 'low', textSize: 125 }, themes, glass);
    expect(marks()).toEqual(['low', null, '125', 'standard']);
    expect(root.style.getPropertyValue('--kb-glass-text')).toBe('#f1ecff');
  });

  test('a preference left out or one the engine does not know is its default, so signing out takes every mark off', () => {
    applyAppearance(document, { theme: 'default', motion: 'system', smoke: 'off', contrast: 'high', textSize: 150 }, themes, glass);
    applyAppearance(document, { theme: 'default', motion: 'system', smoke: 'thick' as 'off', textSize: 175 as 150 }, themes, glass);
    expect(marks()).toEqual([null, null, null, 'standard']);
    applyAppearance(document, { theme: 'default', motion: 'system', smoke: 'off', contrast: 'high', textSize: 150 }, themes, glass);
    applyAppearance(document, { theme: 'default', motion: 'system' }, themes, glass);
    expect(marks()).toEqual([null, null, null, 'standard']);
    expect(smokeLevel()).toBe('full');
    expect(textSize()).toBe(100);
  });
});

describe('the front door stages the effects mark over the account\'s', () => {
  const effects = () => document.documentElement.getAttribute('data-kb-effects');
  const apply = (e?: 'standard' | 'bright') => applyAppearance(document, { theme: 'default', motion: 'system', ...(e ? { effects: e } : {}) }, themes);
  afterEach(() => { document.documentElement.removeAttribute('data-kb-effects'); });

  test('a stage marks bright, a later standard preference keeps it, and the release puts back what was last asked', () => {
    apply('standard');
    const release = stageEffects('bright');
    expect(effects()).toBe('bright');
    apply('standard');
    expect(effects()).toBe('bright');
    release();
    expect(effects()).toBeNull();
    apply('bright');
    const again = stageEffects('bright');
    apply('standard');
    apply('bright');
    again();
    expect(effects()).toBe('bright');
  });

  test('staging standard over a preference of bright removes the mark while held', () => {
    apply('bright');
    expect(effects()).toBe('bright');
    const release = stageEffects('standard');
    expect(effects()).toBeNull();
    apply('bright');
    expect(effects()).toBeNull();
    release();
    expect(effects()).toBe('bright');
  });

  test('a release twice, or after a newer stage, releases only its own', () => {
    apply('bright');
    const first = stageEffects('bright');
    const second = stageEffects('standard');
    expect(effects()).toBeNull();
    first();
    first();
    expect(effects()).toBeNull();
    second();
    expect(effects()).toBe('bright');
  });

  test('stage, release, stage (a StrictMode double effect): held after the second, back to the preference after its release', () => {
    apply('standard');
    stageEffects('bright')();
    const release = stageEffects('bright');
    expect(effects()).toBe('bright');
    release();
    expect(effects()).toBeNull();
  });
});

describe('remembering the splash colors once the theme is on', () => {
  const root = document.documentElement;
  const link = () => document.querySelector<HTMLLinkElement>('link#kb-theme');
  const colors = ['#101010', '#fafafa', '#202020', '#303030', '#404040', '#505050', '#606060', '#707070'];
  const setup = () => {
    document.querySelector('link#kb-theme')?.remove();
    localStorage.clear();
    SPLASH_TOKENS.forEach((t, i) => root.style.setProperty(t, colors[i]!));
    root.style.setProperty('--kb-titlebar-default-from', '#000080');
    root.style.setProperty('--kb-titlebar-default-to', '#1084d0');
  };
  afterEach(() => {
    SPLASH_TOKENS.forEach((t) => root.style.removeProperty(t));
    root.style.removeProperty('--kb-titlebar-default-from');
    root.style.removeProperty('--kb-titlebar-default-to');
    localStorage.clear();
    vi.restoreAllMocks();
  });

  test('a new href writes on the link\'s load and not before', () => {
    setup();
    applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
    expect(localStorage.getItem(SPLASH_KEY)).toBeNull();
    link()!.dispatchEvent(new Event('load'));
    expect(parseStored(localStorage.getItem(SPLASH_KEY))).toMatchObject({ mode: 'light', fixed: false, motion: null });
  });

  test('the title bar colors go to the splash record, the defaults standing for null', () => {
    setup();
    applyAppearance(document, { theme: 'default', motion: 'system', titlebarFrom: '#ff0000', titlebarTo: null }, themes);
    link()!.dispatchEvent(new Event('load'));
    expect(parseStored(localStorage.getItem(SPLASH_KEY))).toMatchObject({ titlebarFrom: '#ff0000', titlebarTo: '#1084d0' });
    root.style.removeProperty('--kb-titlebar-from');
  });

  test('the same href with its sheet already there writes at once', () => {
    setup();
    applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
    Object.defineProperty(link()!, 'sheet', { value: {}, configurable: true });
    applyAppearance(document, { theme: 'default', mode: 'dark', motion: 'reduce' }, themes);
    expect(parseStored(localStorage.getItem(SPLASH_KEY))).toMatchObject({ mode: 'dark', fixed: true, motion: 'reduce' });
  });

  test('ten applies leave one media listener, and a change writes only while the mode follows the device', () => {
    setup();
    let dark = false;
    const handlers: Array<() => void> = [];
    const adds = vi.fn((_: string, h: () => void) => { handlers.push(h); });
    vi.stubGlobal('matchMedia', () => ({ get matches() { return dark; }, addEventListener: adds, removeEventListener: () => {} }));
    for (let i = 0; i < 10; i++) applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
    expect(adds).toHaveBeenCalledTimes(1);
    dark = true;
    handlers[0]!();
    expect(parseStored(localStorage.getItem(SPLASH_KEY))).toMatchObject({ mode: 'dark', fixed: false });
    localStorage.clear();
    applyAppearance(document, { theme: 'default', mode: 'light', motion: 'system' }, themes);
    handlers[0]!();
    expect(localStorage.getItem(SPLASH_KEY)).toBeNull();
    vi.unstubAllGlobals();
  });

  test('applies of one href made before the load leave the latest appearance stored, not the first', () => {
    setup();
    applyAppearance(document, { theme: 'default', mode: 'dark', motion: 'reduce' }, themes);
    applyAppearance(document, { theme: 'default', mode: 'light', motion: 'full' }, themes);
    link()!.dispatchEvent(new Event('load'));
    expect(parseStored(localStorage.getItem(SPLASH_KEY))).toMatchObject({ mode: 'light', fixed: true, motion: 'full' });
  });
  describe('with remember: false', () => {
    const quiet = { remember: false } as const;
    test('a new href writes nothing on the link\'s load', () => {
      setup();
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes, undefined, quiet);
      link()!.dispatchEvent(new Event('load'));
      expect(localStorage.getItem(SPLASH_KEY)).toBeNull();
    });
    test('the same href with its sheet already there writes nothing at once', () => {
      setup();
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
      Object.defineProperty(link()!, 'sheet', { value: {}, configurable: true });
      applyAppearance(document, { theme: 'default', mode: 'dark', motion: 'system' }, themes, undefined, quiet);
      expect(localStorage.getItem(SPLASH_KEY)).toBeNull();
      expect(root.getAttribute('data-kb-mode')).toBe('dark');
    });
    test('a load listener left by an earlier remembered apply writes nothing once the unremembered apply is latest', () => {
      setup();
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
      applyAppearance(document, { theme: 'default', mode: 'dark', motion: 'system' }, themes, undefined, quiet);
      link()!.dispatchEvent(new Event('load'));
      expect(localStorage.getItem(SPLASH_KEY)).toBeNull();
    });
    test('a device change writes nothing while the unremembered apply is latest, and writes again after a remembered one', () => {
      /* The device listener is one per document and an earlier test has taken this one's, so a document of its own. */
      const frame = document.createElement('iframe');
      document.body.append(frame);
      const win = frame.contentWindow!;
      const doc = frame.contentDocument!;
      const handlers: Array<() => void> = [];
      Object.defineProperty(win, 'matchMedia', { configurable: true, value: () => ({ matches: true, addEventListener: (type: string, h: () => void) => { if (type === 'change') handlers.push(h); }, removeEventListener: () => {} }) });
      SPLASH_TOKENS.forEach((t, i) => doc.documentElement.style.setProperty(t, colors[i]!));
      doc.documentElement.style.setProperty('--kb-titlebar-default-from', '#000080');
      doc.documentElement.style.setProperty('--kb-titlebar-default-to', '#1084d0');
      const stored = () => win.localStorage.getItem(SPLASH_KEY);
      applyAppearance(doc, { theme: 'default', motion: 'system' }, themes, undefined, quiet);
      expect(handlers).toHaveLength(1);
      handlers[0]!();
      expect(stored()).toBeNull();
      applyAppearance(doc, { theme: 'default', motion: 'system' }, themes);
      handlers[0]!();
      expect(parseStored(stored())).toMatchObject({ mode: 'dark', fixed: false });
      applyAppearance(doc, { theme: 'default', motion: 'system' }, themes, undefined, quiet);
      win.localStorage.clear();
      handlers[0]!();
      expect(stored()).toBeNull();
      frame.remove();
    });
    test('a later remembered apply remembers again on its load', () => {
      setup();
      applyAppearance(document, { theme: 'default', motion: 'system' }, themes, undefined, quiet);
      applyAppearance(document, { theme: 'midnight', motion: 'system' }, themes);
      link()!.dispatchEvent(new Event('load'));
      expect(parseStored(localStorage.getItem(SPLASH_KEY))).toMatchObject({ mode: 'dark', fixed: true });
    });
  });
});

describe('the title bar colors', () => {
  const props = () => ['--kb-titlebar-from', '--kb-titlebar-to'].map((n) => document.documentElement.style.getPropertyValue(n));
  afterEach(() => { for (const n of ['--kb-titlebar-from', '--kb-titlebar-to']) document.documentElement.style.removeProperty(n); });

  test('are put on the root when set, and taken off when null', () => {
    applyAppearance(document, { theme: 'default', motion: 'system', titlebarFrom: '#ff0000', titlebarTo: '#00ff00' }, themes);
    expect(props()).toEqual(['#ff0000', '#00ff00']);
    applyAppearance(document, { theme: 'default', motion: 'system', titlebarFrom: null, titlebarTo: '#0000ff' }, themes);
    expect(props()).toEqual(['', '#0000ff']);
    applyAppearance(document, { theme: 'default', motion: 'system' }, themes);
    expect(props()).toEqual(['', '']);
  });
});

describe('the look an address names', () => {
  test('none, or none that counts, is null', () => {
    for (const s of ['', '?', '?mode=sepia', '?mode=', '?theme=', '?theme=&mode=bogus', '?mode=DARK']) expect(addressPreference(s), s).toBeNull();
  });
  test('a theme or a mode counts, the other standing for the default', () => {
    expect(addressPreference('?theme=midnight')).toEqual({ theme: 'midnight', mode: 'system', motion: 'system' });
    expect(addressPreference('theme=midnight')).toEqual({ theme: 'midnight', mode: 'system', motion: 'system' });
    expect(addressPreference('?mode=dark')).toEqual({ theme: 'default', mode: 'dark', motion: 'system' });
    expect(addressPreference('?theme=house&mode=light')).toEqual({ theme: 'house', mode: 'light', motion: 'system' });
    expect(addressPreference('?theme=nope&mode=sepia')).toEqual({ theme: 'nope', mode: 'system', motion: 'system' });
  });
  test('the first of a repeated parameter is read', () => {
    expect(addressPreference('?theme=a&theme=b&mode=dark&mode=light')).toEqual({ theme: 'a', mode: 'dark', motion: 'system' });
  });
});

describe('a theme\'s bar style', () => {
  const styled: ThemeOption[] = [
    { key: 'house', name: 'House', href: '/house.css', modes: 'both', preview: {} },
    { key: 'steel', name: 'Steel', href: '/steel.css', modes: 'both', preview: {}, bars: 'pixel' },
    { key: 'green', name: 'Green', href: '/green.css', modes: 'both', preview: {}, bars: 'flat' },
    { key: 'odd', name: 'Odd', href: '/odd.css', modes: 'both', preview: {}, bars: 'neon' as unknown as 'gel' },
  ];
  const bars = (theme: string) => resolveAppearance({ theme, motion: 'system' }, styled).bars;
  test('resolves to the chosen theme\'s style, and the gel bar for none, an unknown style or an unoffered theme', () => {
    expect(bars('steel')).toBe('pixel');
    expect(bars('green')).toBe('flat');
    expect(bars('default')).toBe('gel');
    expect(bars('odd')).toBe('gel');
    expect(bars('nowhere')).toBe('gel');
    expect(resolveAppearance({ theme: 'default', motion: 'system' }, [{ ...styled[0]!, bars: 'pixel' }]).bars).toBe('pixel');
    expect(resolveAppearance({ theme: 'nowhere', motion: 'system' }, [{ ...styled[0]!, bars: 'pixel' }, styled[2]!]).bars).toBe('pixel');
  });
  test('is marked on the root as flat or pixel, absent for gel, and replaced by a later apply', () => {
    const root = document.documentElement;
    applyAppearance(document, { theme: 'steel', motion: 'system' }, styled);
    expect(root.getAttribute('data-kb-bars')).toBe('pixel');
    applyAppearance(document, { theme: 'green', motion: 'system' }, styled);
    expect(root.getAttribute('data-kb-bars')).toBe('flat');
    applyAppearance(document, { theme: 'default', motion: 'system' }, styled);
    expect(root.hasAttribute('data-kb-bars')).toBe(false);
  });
});

describe('a change of theme waits for its sheet', () => {
  const root = document.documentElement;
  const styled: ThemeOption[] = [
    { key: 'house', name: 'House', href: '/house.css', modes: 'both', preview: {} },
    { key: 'midnight', name: 'Midnight', href: '/midnight.css', modes: 'dark', preview: {}, bars: 'pixel', banner: fire },
    { key: 'steel', name: 'Steel', href: '/steel.css', modes: 'both', preview: {} },
  ];
  const links = () => [...document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
  const hrefs = () => links().map((l) => l.getAttribute('href'));
  const shown = () => document.querySelector<HTMLLinkElement>('link#kb-theme')!;
  const linkTo = (href: string) => links().find((l) => l.getAttribute('href') === href)!;
  /** The browser has the sheet: jsdom reads none, so it is set by hand and the event sent. */
  const loads = (link: HTMLLinkElement) => { Object.defineProperty(link, 'sheet', { value: {}, configurable: true }); link.dispatchEvent(new Event('load')); };
  const fails = (link: HTMLLinkElement) => { link.dispatchEvent(new Event('error')); };
  const apply = (theme: string, extra: Partial<Parameters<typeof applyAppearance>[1]> = {}, options?: { remember: boolean }) =>
    applyAppearance(document, { theme, motion: 'system', ...extra }, styled, undefined, options);
  const marks = () => [root.getAttribute('data-kb-theme'), root.getAttribute('data-kb-mode'), root.getAttribute('data-kb-bars'), root.style.getPropertyValue('--kb-banner-art-height')];
  const stored = () => parseStored(localStorage.getItem(SPLASH_KEY));
  /** Whether the promise has settled, read after the microtasks have run. */
  const settled = async (p: Promise<void>) => { let done = false; void p.then(() => { done = true; }); await new Promise((r) => setTimeout(r, 0)); return done; };

  beforeEach(() => {
    links().forEach((l) => l.remove());
    localStorage.clear();
    SPLASH_TOKENS.forEach((t, i) => root.style.setProperty(t, `#${String(i + 1).repeat(6)}`));
    root.style.setProperty('--kb-titlebar-default-from', '#000080');
    root.style.setProperty('--kb-titlebar-default-to', '#1084d0');
  });
  afterEach(() => {
    links().forEach((l) => l.remove());
    for (const t of [...SPLASH_TOKENS, '--kb-titlebar-default-from', '--kb-titlebar-default-to', '--kb-titlebar-from']) root.style.removeProperty(t);
    for (const a of ['data-kb-theme', 'data-kb-mode', 'data-kb-bars', 'data-kb-motion', 'data-kb-text-size']) root.removeAttribute(a);
    localStorage.clear();
  });
  const houseShown = () => { apply('house'); loads(shown()); };

  test('the new link stands right after the old one, not yet matching, ahead of a later stylesheet', () => {
    houseShown();
    const after = document.createElement('link');
    after.rel = 'stylesheet';
    after.setAttribute('href', '/after.css');
    document.head.append(after);
    apply('midnight');
    expect(hrefs()).toEqual(['/house.css', '/midnight.css', '/after.css']);
    expect(shown().getAttribute('href')).toBe('/midnight.css');
    expect(shown().getAttribute('media')).toBe('not all');
    loads(shown());
    expect(hrefs()).toEqual(['/midnight.css', '/after.css']);
    expect(shown().hasAttribute('media')).toBe(false);
  });

  test('the look waits and everything else is written at once; the look then changes in one step', () => {
    houseShown();
    apply('midnight', { motion: 'reduce', textSize: 150, titlebarFrom: '#ff0000' });
    expect(marks()).toEqual(['house', null, null, '']);
    expect([root.getAttribute('data-kb-motion'), root.getAttribute('data-kb-text-size'), root.style.getPropertyValue('--kb-titlebar-from')]).toEqual(['reduce', '150', '#ff0000']);
    loads(shown());
    expect(marks()).toEqual(['midnight', 'dark', 'pixel', '56px']);
  });

  test('a second apply while one is pending drops the pending link', () => {
    houseShown();
    apply('midnight');
    const dropped = shown();
    apply('steel');
    expect(hrefs()).toEqual(['/house.css', '/steel.css']);
    loads(dropped);
    expect(marks()[0]).toBe('house');
    loads(shown());
    expect(marks()[0]).toBe('steel');
    expect(hrefs()).toEqual(['/steel.css']);
  });

  test('an apply back to the theme on show drops the pending one and writes at once', () => {
    houseShown();
    apply('midnight');
    apply('house', { mode: 'dark' });
    expect(hrefs()).toEqual(['/house.css']);
    expect(shown().getAttribute('href')).toBe('/house.css');
    expect(marks()).toEqual(['house', 'dark', null, '']);
  });

  test('a failed sheet leaves the old look, and is asked for again', () => {
    houseShown();
    apply('midnight');
    const first = shown();
    fails(first);
    expect(hrefs()).toEqual(['/house.css']);
    expect(shown().getAttribute('href')).toBe('/house.css');
    expect(marks()[0]).toBe('house');
    expect(stored()?.tokens).toBeDefined();
    apply('midnight');
    expect(shown().getAttribute('href')).toBe('/midnight.css');
    expect(shown()).not.toBe(first);
  });

  test('what is not the theme\'s is remembered at once with the look on show, so a sheet that fails loses none of it', () => {
    houseShown();
    localStorage.clear();
    apply('midnight', { motion: 'reduce', titlebarFrom: '#ff0000' });
    expect(stored()).toMatchObject({ theme: 'house', mode: 'light', motion: 'reduce', titlebarFrom: '#ff0000' });
    apply('midnight', { motion: 'full', titlebarFrom: '#00ff00' });
    fails(shown());
    expect(stored()).toMatchObject({ theme: 'house', mode: 'light', motion: 'full', titlebarFrom: '#00ff00' });
  });

  /** A browser may leave a failed link an empty sheet (Chromium does), so having one says nothing of the theme being in. */
  const failsEmpty = (link: HTMLLinkElement) => { Object.defineProperty(link, 'sheet', { value: {}, configurable: true }); fails(link); };

  test.each(['house', 'midnight'])('a first theme that failed is asked for again, or another is, where its link stood: %s', async (next) => {
    apply('house');
    const first = shown();
    const after = document.createElement('link');
    after.rel = 'stylesheet';
    after.setAttribute('href', '/after.css');
    document.head.append(after);
    failsEmpty(first);
    apply(next);
    expect(shown()).not.toBe(first);
    expect(hrefs()).toEqual([`/${next}.css`, '/after.css']);
    expect(shown().hasAttribute('media')).toBe(false);
    expect(marks()[0]).toBe(next);
    const landed = themeLanded(document);
    expect(await settled(landed)).toBe(false);
    loads(shown());
    expect(await settled(landed)).toBe(true);
    expect(stored()).toMatchObject({ theme: next });
  });

  test('after a first theme that failed, a staged sheet that is in is swapped to by the apply itself', () => {
    apply('house');
    failsEmpty(shown());
    void stageTheme(document, { theme: 'midnight', motion: 'system' }, styled);
    const staged = linkTo('/midnight.css');
    loads(staged);
    apply('midnight');
    expect(links()).toEqual([staged]);
    expect(shown()).toBe(staged);
    expect(staged.hasAttribute('media')).toBe(false);
    expect(marks()[0]).toBe('midnight');
  });

  test('a stage of the first theme that failed asks for it again', async () => {
    apply('house');
    failsEmpty(shown());
    const staged = stageTheme(document, { theme: 'house', motion: 'system' }, styled);
    expect(await settled(staged)).toBe(false);
    const link = links()[1]!;
    loads(link);
    expect(await settled(staged)).toBe(true);
    apply('house');
    expect(links()).toEqual([link]);
  });

  test('after a first theme that failed, a stage still loading leaves one link behind it', async () => {
    apply('house');
    failsEmpty(shown());
    const staged = stageTheme(document, { theme: 'midnight', motion: 'system' }, styled);
    apply('midnight');
    expect(links()).toEqual([shown()]);
    expect(shown().hasAttribute('media')).toBe(false);
    expect(await settled(staged)).toBe(true);
  });

  test('a first theme that fails under a change already asked for leaves that change alone', () => {
    apply('house');
    const first = shown();
    /* The browser has made the link's empty sheet and has not yet said it failed. */
    Object.defineProperty(first, 'sheet', { value: {}, configurable: true });
    apply('midnight');
    const next = shown();
    fails(first);
    apply('midnight', { mode: 'light' });
    expect(shown()).toBe(next);
    apply('steel');
    expect(links()).toEqual([shown()]);
    expect(hrefs()).toEqual(['/steel.css']);
    loads(shown());
    expect(marks()[0]).toBe('steel');
  });

  test('a first theme that failed is never remembered: not by its error, a later apply or the device', () => {
    let turn = () => {};
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const win = frame.contentWindow!;
    const doc = frame.contentDocument!;
    Object.defineProperty(win, 'matchMedia', { configurable: true, value: () => ({ matches: true, addEventListener: (_: string, h: () => void) => { turn = h; }, removeEventListener: () => {} }) });
    SPLASH_TOKENS.forEach((t) => doc.documentElement.style.setProperty(t, '#123456'));
    doc.documentElement.style.setProperty('--kb-titlebar-default-from', '#000080');
    doc.documentElement.style.setProperty('--kb-titlebar-default-to', '#1084d0');
    win.localStorage.clear();
    const link = () => doc.querySelector<HTMLLinkElement>('link#kb-theme')!;
    applyAppearance(doc, { theme: 'house', motion: 'system' }, styled);
    failsEmpty(link());
    turn();
    expect(win.localStorage.getItem(SPLASH_KEY)).toBeNull();
    applyAppearance(doc, { theme: 'house', motion: 'reduce' }, styled);
    failsEmpty(link());
    expect(win.localStorage.getItem(SPLASH_KEY)).toBeNull();
    frame.remove();
  });

  test('two applies of the pending theme keep one link, and the latest is written and remembered', () => {
    houseShown();
    localStorage.clear();
    apply('midnight', {}, { remember: false });
    const link = shown();
    apply('midnight', { motion: 'full' });
    expect(shown()).toBe(link);
    expect(stored()).toMatchObject({ theme: 'house' });
    const set = vi.spyOn(Storage.prototype, 'setItem');
    loads(link);
    expect(set).toHaveBeenCalledTimes(1);
    expect(stored()).toMatchObject({ mode: 'dark', motion: 'full' });
    set.mockRestore();
  });

  test('a remembered apply of the href an unremembered one is still loading is remembered on load', () => {
    apply('midnight', {}, { remember: false });
    apply('midnight');
    loads(shown());
    expect(stored()).toMatchObject({ mode: 'dark', fixed: true });
  });

  test('a device change while pending stores the theme on show, not the one coming', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const win = frame.contentWindow!;
    const doc = frame.contentDocument!;
    const handlers: Array<() => void> = [];
    Object.defineProperty(win, 'matchMedia', { configurable: true, value: () => ({ matches: true, addEventListener: (_: string, h: () => void) => handlers.push(h), removeEventListener: () => {} }) });
    SPLASH_TOKENS.forEach((t) => doc.documentElement.style.setProperty(t, '#123456'));
    doc.documentElement.style.setProperty('--kb-titlebar-default-from', '#000080');
    doc.documentElement.style.setProperty('--kb-titlebar-default-to', '#1084d0');
    applyAppearance(doc, { theme: 'house', motion: 'system' }, styled);
    loads(doc.querySelector<HTMLLinkElement>('link#kb-theme')!);
    applyAppearance(doc, { theme: 'midnight', motion: 'system' }, styled);
    win.localStorage.clear();
    handlers[0]!();
    expect(parseStored(win.localStorage.getItem(SPLASH_KEY))).toMatchObject({ theme: 'house', mode: 'dark', fixed: false });
    frame.remove();
  });

  test('a staged sheet that is in is swapped to by the apply itself', async () => {
    houseShown();
    const staged = stageTheme(document, { theme: 'midnight', motion: 'system' }, styled);
    expect(hrefs()).toEqual(['/house.css', '/midnight.css']);
    expect(linkTo('/midnight.css').getAttribute('media')).toBe('not all');
    expect(shown().getAttribute('href')).toBe('/house.css');
    expect(await settled(staged)).toBe(false);
    loads(linkTo('/midnight.css'));
    expect(await settled(staged)).toBe(true);
    expect(marks()[0]).toBe('house');
    apply('midnight');
    expect(hrefs()).toEqual(['/midnight.css']);
    expect(marks()[0]).toBe('midnight');
  });

  test('a theme staged and still loading is the one the apply waits for', () => {
    houseShown();
    void stageTheme(document, { theme: 'midnight', motion: 'system' }, styled);
    const link = linkTo('/midnight.css');
    apply('midnight');
    expect(shown()).toBe(link);
    expect(marks()[0]).toBe('house');
    loads(link);
    expect(marks()[0]).toBe('midnight');
  });

  test('a stage that fails settles, and the apply asks again', async () => {
    houseShown();
    const staged = stageTheme(document, { theme: 'midnight', motion: 'system' }, styled);
    const first = linkTo('/midnight.css');
    fails(first);
    expect(await settled(staged)).toBe(true);
    apply('midnight');
    expect(shown().getAttribute('href')).toBe('/midnight.css');
    expect(shown()).not.toBe(first);
    expect(hrefs()).toEqual(['/house.css', '/midnight.css']);
  });

  test('a stage replaced by another settles, and the theme on show needs none', async () => {
    houseShown();
    const first = stageTheme(document, { theme: 'midnight', motion: 'system' }, styled);
    void stageTheme(document, { theme: 'steel', motion: 'system' }, styled);
    expect(await settled(first)).toBe(true);
    expect(hrefs()).toEqual(['/house.css', '/steel.css']);
    expect(await settled(stageTheme(document, { theme: 'house', motion: 'system' }, styled))).toBe(true);
  });

  test('a stage leaves a pending apply alone', () => {
    houseShown();
    apply('midnight');
    const pending = shown();
    void stageTheme(document, { theme: 'steel', motion: 'system' }, styled);
    loads(pending);
    expect(marks()[0]).toBe('midnight');
    expect(hrefs()).toEqual(['/steel.css', '/midnight.css']);
    expect(linkTo('/steel.css').getAttribute('media')).toBe('not all');
  });

  test('a stage made before any theme is on goes when the first one is put on', async () => {
    const staged = stageTheme(document, { theme: 'midnight', motion: 'system' }, styled);
    expect(hrefs()).toEqual(['/midnight.css']);
    apply('midnight');
    expect(links()).toEqual([shown()]);
    expect(shown().hasAttribute('media')).toBe(false);
    expect(await settled(staged)).toBe(true);
  });

  test('a first theme changed in place before it is in takes a stage still loading off the page', async () => {
    apply('house');
    const staged = stageTheme(document, { theme: 'midnight', motion: 'system' }, styled);
    apply('midnight');
    expect(hrefs()).toEqual(['/midnight.css']);
    expect(shown().hasAttribute('media')).toBe(false);
    expect(await settled(staged)).toBe(true);
  });

  test('themeLanded waits for the first sheet of a page, through load or error', async () => {
    apply('house');
    const first = themeLanded(document);
    expect(await settled(first)).toBe(false);
    loads(shown());
    expect(await settled(first)).toBe(true);
    links().forEach((l) => l.remove());
    apply('house');
    const failed = themeLanded(document);
    expect(await settled(failed)).toBe(false);
    fails(shown());
    expect(await settled(failed)).toBe(true);
  });

  test('themeLanded waits on for the newer of two changes', async () => {
    houseShown();
    apply('midnight');
    const landed = themeLanded(document);
    apply('steel');
    expect(await settled(landed)).toBe(false);
    loads(shown());
    expect(await settled(landed)).toBe(true);
  });

  test('themeLanded settles when the change is called off', async () => {
    houseShown();
    apply('midnight');
    const landed = themeLanded(document);
    expect(await settled(landed)).toBe(false);
    apply('house');
    expect(await settled(landed)).toBe(true);
  });
});
