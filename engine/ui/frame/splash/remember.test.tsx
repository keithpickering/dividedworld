import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { rememberSplash } from './remember.ts';
import { SPLASH_KEY, SPLASH_TOKENS, parseStored } from './stored.ts';

/* Made-up colors: the engine names no instance's palette. */
const PALETTE: Record<string, string> = {
  '--kb-page-bg': '#102030',
  '--kb-fg': '#f0e0d0',
  '--kb-meter-face': 'rgb(10, 20, 30)',
  '--kb-meter-lo': '#abc',
  '--kb-meter-hi': '#ff8800',
  '--kb-meter-dark': '#000011',
  '--kb-meter-fill': '#33aa55',
  '--kb-glass-ground': '#07050d',
};

function memory(): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => { data.delete(k); },
    setItem: (k: string, v: string) => { data.set(k, v); },
  };
}

const appearance = { key: 'house', href: '/house.css', banner: null, mode: null, motion: null, feel: 'smooth', bars: 'gel' } as const;

const DEFAULTS = { '--kb-titlebar-default-from': '#000080', '--kb-titlebar-default-to': '#1084d0' };
beforeEach(() => { for (const [k, v] of Object.entries({ ...PALETTE, ...DEFAULTS })) document.documentElement.style.setProperty(k, v); });
afterEach(() => { for (const k of [...SPLASH_TOKENS, ...Object.keys(DEFAULTS)]) document.documentElement.style.removeProperty(k); });

describe('remembering the splash colors', () => {
  test('a write holds the eight resolved colors, the mode and fixed', () => {
    const storage = memory();
    rememberSplash(document, { ...appearance, mode: 'dark', motion: 'reduce' }, storage, false);
    const stored = parseStored(storage.getItem(SPLASH_KEY));
    expect(stored).not.toBeNull();
    expect(stored).toMatchObject({ v: 2, mode: 'dark', fixed: true, motion: 'reduce' });
    expect(Object.keys(stored!.tokens).sort()).toEqual([...SPLASH_TOKENS].sort());
    expect(stored!.tokens['--kb-page-bg']).toBe('rgb(16, 32, 48)');
    expect(stored!.tokens['--kb-meter-face']).toBe('rgb(10, 20, 30)');
    expect(stored!.tokens['--kb-glass-ground']).toBe('rgb(7, 5, 13)');
    expect(document.body.children.length).toBe(0);
  });

  test('a default the minified stylesheet gives as a color name is remembered as its #rrggbb', () => {
    const storage = memory();
    document.documentElement.style.setProperty('--kb-titlebar-default-from', 'navy');
    rememberSplash(document, appearance, storage, false);
    expect(parseStored(storage.getItem(SPLASH_KEY))).toMatchObject({ titlebarFrom: '#000080', titlebarTo: '#1084d0' });
  });

  test('a write holds the title bar colors on the root, or the defaults where there are none', () => {
    const storage = memory();
    rememberSplash(document, appearance, storage, false);
    expect(parseStored(storage.getItem(SPLASH_KEY))).toMatchObject({ titlebarFrom: '#000080', titlebarTo: '#1084d0' });
    document.documentElement.style.setProperty('--kb-titlebar-from', '#ff0000');
    document.documentElement.style.setProperty('--kb-titlebar-to', '#00ff00');
    rememberSplash(document, appearance, storage, false);
    document.documentElement.style.removeProperty('--kb-titlebar-from');
    document.documentElement.style.removeProperty('--kb-titlebar-to');
    expect(parseStored(storage.getItem(SPLASH_KEY))).toMatchObject({ titlebarFrom: '#ff0000', titlebarTo: '#00ff00' });
  });

  test('a mode that follows the device is the device\'s, and not fixed', () => {
    const storage = memory();
    rememberSplash(document, appearance, storage, true);
    expect(parseStored(storage.getItem(SPLASH_KEY))).toMatchObject({ mode: 'dark', fixed: false, motion: null });
    rememberSplash(document, { ...appearance, motion: 'full' }, storage, false);
    expect(parseStored(storage.getItem(SPLASH_KEY))).toMatchObject({ mode: 'light', fixed: false, motion: 'full' });
  });

  test('a missing token writes nothing', () => {
    const storage = memory();
    document.documentElement.style.removeProperty('--kb-meter-fill');
    rememberSplash(document, appearance, storage, false);
    expect(storage.getItem(SPLASH_KEY)).toBeNull();
  });

  test('a token that is not a color writes nothing', () => {
    const storage = memory();
    document.documentElement.style.setProperty('--kb-fg', 'url(x)');
    rememberSplash(document, appearance, storage, false);
    expect(storage.getItem(SPLASH_KEY)).toBeNull();
  });

  test('a setItem that throws throws nothing', () => {
    const storage = { ...memory(), setItem: () => { throw new DOMException('full', 'QuotaExceededError'); } } as Storage;
    expect(() => rememberSplash(document, appearance, storage, false)).not.toThrow();
  });

  test('no storage at all throws nothing', () => {
    expect(() => rememberSplash(document, appearance, null, false)).not.toThrow();
  });

  test('the root\'s computed font size is saved in px, and 16 when the root has none set', () => {
    const storage = memory();
    document.documentElement.style.fontSize = '24px';
    try {
      rememberSplash(document, appearance, storage, false);
      expect(parseStored(storage.getItem(SPLASH_KEY))?.rem).toBe(24);
    } finally { document.documentElement.style.removeProperty('font-size'); }
    rememberSplash(document, appearance, storage, false);
    expect(parseStored(storage.getItem(SPLASH_KEY))?.rem).toBe(16);
  });

  test('a root size parseStored would refuse is written as the 16 it would read back', () => {
    const storage = memory();
    document.documentElement.style.fontSize = '200px';
    try {
      rememberSplash(document, appearance, storage, false);
      expect(JSON.parse(storage.getItem(SPLASH_KEY)!).rem).toBe(16);
    } finally { document.documentElement.style.removeProperty('font-size'); }
  });

  test('the theme\'s key is kept, and a key of another shape is left off with the colors written', () => {
    const storage = memory();
    rememberSplash(document, { ...appearance, key: 'hot-rod' }, storage, false);
    expect(JSON.parse(storage.getItem(SPLASH_KEY)!).theme).toBe('hot-rod');
    rememberSplash(document, { ...appearance, key: 'Not A Key' }, storage, false);
    expect(JSON.parse(storage.getItem(SPLASH_KEY)!)).not.toHaveProperty('theme');
  });

  test('what it writes, parseStored reads back equal', () => {
    const storage = memory();
    rememberSplash(document, { ...appearance, mode: 'light', motion: 'full' }, storage, true);
    const text = storage.getItem(SPLASH_KEY);
    const stored = parseStored(text);
    expect(stored).toEqual(JSON.parse(text!));
  });
});
