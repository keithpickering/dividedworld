/**
 * The themes above the end card's line (Skins.tsx, skins.css; issue #2545). Its looks are by eye; held here: that it is every theme the board has, in the order
 * that goes from dark to white once, each with its own theme's values and no other's, and that nothing in it can be pressed or read out.
 */
import fs from 'node:fs';
import path from 'node:path';
import { cleanup } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../../../../engine/ui/test-world.tsx';
import { instance } from '../../index.ts';
import { instanceUi } from '../index.ts';
import { SKINS, Skins, skinSheet } from './Skins.tsx';

const added: HTMLStyleElement[] = [];
afterEach(() => { cleanup(); for (const s of added.splice(0)) s.remove(); });

/** The page puts the sheet on by a constructed one, which jsdom has not: here it is a style element. */
function put(css: string) {
  const s = document.createElement('style');
  s.textContent = css;
  document.head.append(s);
  added.push(s);
}
/** A value without its spaces and quotes: jsdom writes its own. */
const bare = (v: string | undefined) => v?.replace(/[\s"'\\]+/g, '');
const draw = () => renderIn(buildWorld(undefined, instance), <Skins />, { instance }).container.querySelector<HTMLElement>('.kb-deck-end-skins')!;
const skin = (root: HTMLElement, key: string) => root.querySelector<HTMLElement>(`[data-skin="${key}"]`)!;
/** What the first rule of a sheet, a theme's own `:root`, sets a property to. */
const set = (sheet: string, name: string) => new RegExp(`\\n\\s*${name}:\\s*([^;]*?(?:"[^"]*"[^;]*?)*);`).exec(sheet.replace(/\/\*[\s\S]*?\*\//g, ''))?.[1];

test('it is every theme the board has, each in a mode it has, from dark to light once, with House last', () => {
  expect(SKINS.map((s) => s.key)).toEqual(['fan-site', 'hot-rod', 'midnight', 'minimal-green', 'blue-steel', 'house']);
  expect([...SKINS.map((s) => s.key)].sort()).toEqual(instanceUi.themes.map((t) => t.key).sort());
  for (const s of SKINS) expect(['both', s.mode], s.key).toContain(instanceUi.themes.find((t) => t.key === s.key)!.modes);
  expect(SKINS.map((s) => s.mode)).toEqual(['dark', 'dark', 'dark', 'dark', 'light', 'light']);
});

test('no theme opens over one with the same plain ground, where its circle could not be seen', () => {
  /* One color in full, however it is written: #000 is #000000. */
  const plain = (sheet: string) => set(sheet, '--kb-banner-bg')!.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
  expect(plain(SKINS.find((s) => s.key === 'hot-rod')!.sheet)).toBe(plain(SKINS.find((s) => s.key === 'minimal-green')!.sheet));
  for (const [i, s] of SKINS.entries()) if (i > 0) expect(plain(s.sheet), `${s.key} over ${SKINS[i - 1]!.key}`).not.toBe(plain(SKINS[i - 1]!.sheet));
});

test('each banner has its own theme\'s ground, and what its theme leaves unset is the engine\'s, though the page is House', () => {
  put(fs.readFileSync(path.join(import.meta.dirname, '../theme.css'), 'utf8'));
  put(skinSheet());
  const root = draw();
  const tokens = fs.readFileSync(path.join(import.meta.dirname, '../../../../engine/ui/tokens.css'), 'utf8');
  const value = (key: string, name: string) => getComputedStyle(skin(root, key)).getPropertyValue(name).trim();
  for (const s of SKINS) {
    expect(bare(value(s.key, '--kb-banner-bg')), s.key).toBe(bare(set(s.sheet, '--kb-banner-bg')));
    expect(bare(value(s.key, '--kb-banner-glow')), s.key).toBe(bare(set(s.sheet, '--kb-banner-glow') ?? set(tokens, '--kb-banner-glow')));
  }
});

test('its sheet is on the page while it is drawn, beside what was there, and off once it goes', () => {
  class Sheet { css = ''; replaceSync(css: string) { this.css = css; } }
  vi.stubGlobal('CSSStyleSheet', Sheet);
  const other = new Sheet();
  const page = document as unknown as { adoptedStyleSheets?: Sheet[] };
  page.adoptedStyleSheets = [other];
  try {
    draw();
    expect(page.adoptedStyleSheets.map((s) => s.css)).toEqual(['', skinSheet()]);
    cleanup();
    expect(page.adoptedStyleSheets).toEqual([other]);
  } finally {
    cleanup();
    delete page.adoptedStyleSheets;
    vi.unstubAllGlobals();
  }
});

test('Fan Site has its level, with the coin and the mushroom; Hot Debate its flames; Minimal Green its bar; and no other has them', () => {
  const root = draw();
  const has = (s: string) => SKINS.map((k) => k.key).filter((k) => skin(root, k).querySelector(s));
  expect(has('.kb-toy-level')).toEqual(['fan-site']);
  expect(has('.kb-toy-coin')).toEqual(['fan-site']);
  expect(has('.kb-toy-mushroom')).toEqual(['fan-site']);
  expect(has('.kb-deck-skin-fire')).toEqual(['hot-rod']);
  expect(has('.kb-deck-skin-bar')).toEqual(['minimal-green']);
  expect(skin(root, 'fan-site').querySelector('.kb-banner')).toHaveAttribute('data-kb-toy');
  expect(skin(root, 'fan-site').querySelector<HTMLElement>('.kb-banner-toy')!.style.getPropertyValue('--walk')).toBe('48px');
  expect(skin(root, 'hot-rod').querySelector<HTMLElement>('.kb-deck-skin-fire')!.style.backgroundImage).toContain('flames');
});

test('it is decoration: hidden from a screen reader, inert, and without a word', () => {
  const root = draw();
  expect(root).toHaveAttribute('aria-hidden', 'true');
  expect(root).toHaveAttribute('inert');
  expect(root.textContent).toBe('');
});

test('each waits its turn to open (skins.css reads its place from --i)', () => {
  const root = draw();
  const at = SKINS.map((s) => Number(skin(root, s.key).style.getPropertyValue('--i')));
  expect(at).toEqual([0, 1, 2, 3, 4, 5]);
});

test('the flames in skins.css are the strip\'s own: a frame to each step, and the last one holds', () => {
  const png = fs.readFileSync(path.join(import.meta.dirname, 'flames.png'));
  const css = fs.readFileSync(path.join(import.meta.dirname, 'skins.css'), 'utf8');
  const [, ms, steps] = /animation: kb-deck-skin-fire (\d+)ms steps\((\d+), jump-none\)/.exec(css)!.map(Number);
  const [, from, width] = /background: 0 -([\d.]+)px \/ (\d+)px auto repeat-x/.exec(css)!.map(Number);
  const to = Number(/background-position-y: -([\d.]+)px/.exec(css)![1]);
  const scale = width! / png.readUInt32BE(16), pitch = (png.readUInt32BE(20) / steps!) * scale;
  expect(ms! / steps!).toBeCloseTo(1000 / 30);
  /* They start as their banner opens, wherever it is in the order, and `both` holds the last frame. */
  expect(/animation: kb-deck-skin-fire .* (calc\(.*\)) both;/.exec(css)![1]).toBe(/animation: kb-deck-skin-open .* (calc\(.*\)) both/.exec(css)![1]);
  /* A frame's first row is its second drawn twice, so a frame starts one row in. */
  expect(from).toBeCloseTo(scale);
  expect(to).toBeCloseTo(from! + (steps! - 1) * pitch);
  expect(Number(/\.kb-deck-skin-fire \{[^}]*height: (\d+)px/.exec(css)![1])).toBeCloseTo(pitch - 2 * scale);
});

test('nothing in it is the theme\'s own fire, which is another\'s work', () => {
  const root = draw();
  expect(root.innerHTML).not.toMatch(/hot-debate|fire\.gif|fire-still/);
  /* The board draws the art the page has, moving or, under reduced motion, still (frame.css): the banner has neither, though the page wears Hot Debate. */
  put(fs.readFileSync(path.join(import.meta.dirname, 'skins.css'), 'utf8'));
  document.documentElement.style.setProperty('--kb-banner-art-moving', 'url("fire.gif")');
  document.documentElement.style.setProperty('--kb-banner-art-still', 'url("fire-still.png")');
  try {
    const banners = root.querySelectorAll('.kb-banner');
    expect(banners).toHaveLength(SKINS.length);
    for (const b of banners) {
      for (const art of ['moving', 'still']) expect(getComputedStyle(b).getPropertyValue(`--kb-banner-art-${art}`).trim(), art).toBe('none');
    }
  } finally {
    document.documentElement.removeAttribute('style');
  }
});
