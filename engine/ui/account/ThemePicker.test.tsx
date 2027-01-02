import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { axeViolations, describeViolations } from '../a11y.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { SettingsScreen } from './Settings.tsx';
import { KayfaProvider, useKayfa } from '../context.tsx';
import type { ThemeOption } from '../types.ts';
import { ModeRow, ThemeRow, tileColumns } from './ThemePicker.tsx';

/** A section shows its heading while its settings are read, so what it holds is looked for once the wait has ended. */
const landed = () => waitFor(() => expect(document.querySelector('.kb-reading[aria-busy]')).toBeNull());

/* The test world offers House (light and dark) and Sepia (light only), each with a preview whose banner token differs by mode. */
const MARKS = ['data-kb-mode', 'data-kb-motion', 'data-kb-smoke-level', 'data-kb-contrast', 'data-kb-text-size', 'data-kb-glass-key'];
beforeEach(() => { localStorage.clear(); for (const m of MARKS) document.documentElement.removeAttribute(m); });
afterEach(() => { cleanup(); });

function world() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.signInAs(me);
  return { fake, me };
}
const open = (fake: ReturnType<typeof world>['fake']) => renderIn(fake, <SettingsScreen />, { path: '/settings?section=board' });
const tiles = () => screen.getByRole('radiogroup', { name: 'Theme' });
const tile = (name: RegExp) => within(tiles()).getByRole('radio', { name });
const mode = (name: string) => within(screen.getByRole('radiogroup', { name: 'Mode' })).getByRole('radio', { name });
const banner = () => document.querySelector<HTMLElement>('.kb-tp-banner')!;

describe('Settings › The board', () => {
  test('is a section of its own between Accessibility and Notifications, and holds Theme then Mode', async () => {
    open(world().fake);
    const nav = await screen.findByRole('navigation', { name: 'Settings sections' });
    expect(within(nav).getByRole('link', { name: 'The board' })).toHaveAttribute('href', '/settings?section=board');
    expect(within(nav).getByRole('link', { name: 'The board' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('heading', { level: 2, name: 'The board' })).toBeInTheDocument();
    await landed();
    expect(screen.getAllByRole('radiogroup').map((g) => within(g).getByRole('heading').textContent)).toEqual(['Theme', 'Mode']);
    expect(screen.getByText('Applies to the board at once, on every device you sign in on.')).toBeInTheDocument();
  });

  test('one tile per theme, each with its modes in words, as one radio group', async () => {
    open(world().fake);
    await screen.findByRole('radiogroup', { name: 'Theme' });
    expect(within(tiles()).getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual(['HouseLight and dark', 'SepiaLight only']);
    expect(tile(/^House/u)).toBeChecked();
  });

  test('a tile keeps its miniature and its radio; its name plate is what lights (`kb-glass-lit` beside the radio, so the keys light it), and the picture stands outside the plate', async () => {
    open(world().fake);
    await screen.findByRole('radiogroup', { name: 'Theme' });
    const house = tile(/^House/u);
    const plate = house.nextElementSibling as HTMLElement;
    expect(plate).toHaveClass('kb-tp-plate', 'kb-glass-lit');
    expect(plate).toHaveTextContent('HouseLight and dark');
    const thumb = house.closest('label')!.querySelector('.kb-tp-thumb')!;
    expect(plate.contains(thumb)).toBe(false);
    expect(thumb).toHaveAttribute('aria-hidden', 'true');
    /* The group wears the Choice's class, which writes the lit state's key focus for a plate beside the radio. */
    expect(tiles()).toHaveClass('kb-glass-choice', 'kb-glass-stat-row');
    expect(house.closest('label')).not.toHaveClass('kb-glass-lit');
  });

  test('arrows move between the tiles, and the choice saves as a theme alone', async () => {
    const w = world();
    await w.fake.setPreferences({ mode: 'dark' });
    open(w.fake);
    await screen.findByRole('radiogroup', { name: 'Theme' });
    tile(/^House/u).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(tile(/^Sepia/u)).toBeChecked();
    expect(tile(/^Sepia/u)).toHaveFocus();
    await waitFor(async () => expect(await w.fake.preferences()).toMatchObject({ theme: 'sepia', mode: 'dark' }));
    await userEvent.keyboard('{ArrowLeft}');
    expect(tile(/^House/u)).toBeChecked();
    /* Choosing House again saves the theme alone, so the player's own mode (dark) is what they return to. */
    await waitFor(async () => expect(await w.fake.preferences()).toMatchObject({ theme: 'default', mode: 'dark' }));
  });

  test('a theme that holds one mode holds the Mode row to it, disables the others and says why', async () => {
    const w = world();
    open(w.fake);
    await screen.findByRole('radiogroup', { name: 'Mode' });
    expect(mode('Follow my device')).toBeEnabled();
    expect(screen.getByText("The game's own pieces (orbs, cards, reactions, marks) keep their colors.")).toBeInTheDocument();
    await userEvent.click(tile(/^Sepia/u).closest('label')!);
    expect(mode('Light')).toBeChecked();
    /* The held mode stays reachable, checked; only the others are greyed. */
    expect(mode('Light')).toBeEnabled();
    expect(mode('Dark')).toBeDisabled();
    expect(mode('Follow my device')).toBeDisabled();
    expect(screen.getByText('Sepia comes in light only, so the board stays light whatever your device says. Choose House for light and dark.')).toBeInTheDocument();
    /* The mode the player chose is kept: House again returns them to it. */
    await userEvent.click(tile(/^House/u).closest('label')!);
    expect(mode('Follow my device')).toBeChecked();
    expect(mode('Dark')).toBeEnabled();
  });

  test('the preview draws the chosen theme\'s own tokens in the resolved mode, and is decoration', async () => {
    const w = world();
    open(w.fake);
    await screen.findByRole('radiogroup', { name: 'Theme' });
    const preview = banner().closest<HTMLElement>('.kb-tp-big')!;
    expect(preview).toHaveAttribute('aria-hidden', 'true');
    expect(preview.style.getPropertyValue('--tp-banner')).toBe('banner-light');
    await userEvent.click(mode('Dark').closest('label')!);
    expect(preview.style.getPropertyValue('--tp-banner')).toBe('banner-dark');
    await userEvent.click(tile(/^Sepia/u).closest('label')!);
    expect(preview.style.getPropertyValue('--tp-banner')).toBe('banner-sepia');
    expect(within(preview).getByText('Start a thread')).toBeInTheDocument();
  });

  test('the preview carries the chosen theme\'s corners and heading font, for the miniature and the thumbs to draw', async () => {
    const w = world();
    open(w.fake);
    await screen.findByRole('radiogroup', { name: 'Theme' });
    const preview = banner().closest<HTMLElement>('.kb-tp-big')!;
    expect(preview.style.getPropertyValue('--tp-radius')).toBe('test--kb-radius');
    expect(preview.style.getPropertyValue('--tp-font-heading')).toBe('test--kb-font-heading');
    /* each tile's thumb is drawn from its own theme's tokens too */
    expect(document.querySelector<HTMLElement>('.kb-tp-thumb')!.style.getPropertyValue('--tp-radius')).toBe('test--kb-radius');
  });

  test('the miniature\'s button wears the theme\'s own letter case, not one case for every theme', async () => {
    const w = world();
    open(w.fake);
    await screen.findByRole('radiogroup', { name: 'Theme' });
    const preview = banner().closest<HTMLElement>('.kb-tp-big')!;
    const start = within(preview).getByText('Start a thread');
    expect(preview.style.getPropertyValue('--tp-button-case')).toBe('lowercase');
    expect(start).toBeInTheDocument();
    /* jsdom does not resolve var(); the rule that reads the property is read from the stylesheet. */
    expect(readFileSync(join(process.cwd(), 'engine/ui/account/account.css'), 'utf8')).toMatch(/\.kb-tp-btn \{[^}]*text-transform: var\(--tp-button-case/u);
    await userEvent.click(tile(/^Sepia/u).closest('label')!);
    expect(preview.style.getPropertyValue('--tp-button-case')).toBe('none');
  });

  test('the miniature\'s Start a thread wears the theme\'s creating face, as the board\'s opener does', async () => {
    const w = world();
    open(w.fake);
    await screen.findByRole('radiogroup', { name: 'Theme' });
    const preview = banner().closest<HTMLElement>('.kb-tp-big')!;
    expect(preview.style.getPropertyValue('--tp-button')).toBe('test--kb-button-create-bg');
    expect(preview.style.getPropertyValue('--tp-button-edge')).toBe('test--kb-button-create-edge');
    expect(preview.style.getPropertyValue('--tp-button-fg')).toBe('test--kb-button-create-fg');
  });

  test('the miniature\'s button label stands upright inside a skewed button, as the board\'s does', async () => {
    const w = world();
    open(w.fake);
    await screen.findByRole('radiogroup', { name: 'Theme' });
    const preview = banner().closest<HTMLElement>('.kb-tp-big')!;
    expect(within(preview).getByText('Start a thread').tagName).toBe('SPAN');
    expect(readFileSync(join(process.cwd(), 'engine/ui/account/account.css'), 'utf8')).toMatch(/\.kb-tp-btn > span \{[^}]*transform: skewX\(calc\(-1 \* var\(--tp-button-skew, 0deg\)\)\)/u);
  });

  test('a refused theme is put back', async () => {
    const w = world();
    w.fake.setPreferences = async () => ({ ok: false, error: 'the theme could not be saved' });
    open(w.fake);
    await screen.findByRole('radiogroup', { name: 'Theme' });
    await userEvent.click(tile(/^Sepia/u).closest('label')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('The theme could not be saved');
    expect(tile(/^House/u)).toBeChecked();
  });

  test('has no accessibility violations, with a one-mode theme chosen too', async () => {
    const w = world();
    open(w.fake);
    await screen.findByRole('radiogroup', { name: 'Theme' });
    expect(describeViolations(await axeViolations(document.body))).toBe('');
    await userEvent.click(tile(/^Sepia/u).closest('label')!);
    expect(describeViolations(await axeViolations(document.body))).toBe('');
  });
});

describe('the Mode row', () => {
  test('a look with no mode stored follows the device', async () => {
    renderIn(buildWorld(), <ModeRow value={{ theme: 'default' }} onChange={() => undefined} />, { path: '/settings?section=board' });
    expect(within(screen.getByRole('radiogroup', { name: 'Mode' })).getByRole('radio', { name: 'Follow my device' })).toBeChecked();
  });
});

describe('tileColumns: the tile row\'s column count at a width, at 120px a tile and 12px a gap', () => {
  test.each([
    [4, 658, 4], [4, 400, 2], [4, 1000, 4],
    [5, 658, 5], [5, 400, 3], [5, 300, 2], [5, 780, 5],
    [6, 780, 6], [6, 658, 3], [6, 585, 3], [6, 355, 2], [6, 820, 6],
    [7, 820, 5], [7, 658, 5], [7, 1000, 7], [7, 400, 2],
    [8, 658, 4], [8, 1100, 8], [8, 400, 2],
  ])('%i tiles in %ipx take %i columns', (n, width, cols) => { expect(tileColumns(n, width)).toBe(cols); });

  test('no row is ever one tile alone, for any count and width where two columns fit', () => {
    /* Where every column count that fits leaves a lone tile (seven tiles where only two or three fit), the floor of two columns is kept. */
    for (let n = 3; n <= 14; n++) for (let w = 252; w <= 1400; w += 7) {
      const possible = Array.from({ length: n - 1 }, (_, i) => i + 2).some((k) => k * 120 + (k - 1) * 12 <= w && n % k !== 1);
      const c = tileColumns(n, w);
      expect(c, `${n} tiles in ${w}px`).toBeGreaterThanOrEqual(2);
      if (possible) expect(n % c, `${n} tiles in ${w}px, ${c} columns`).not.toBe(1);
    }
  });

  test('where two columns do not fit, the row is one column: even rows, no tile alone', () => {
    expect(tileColumns(6, 251)).toBe(1);
    expect(tileColumns(6, 252)).toBe(2);
    expect(tileColumns(5, 200)).toBe(1);
    expect(tileColumns(6, 300, 160, 12)).toBe(1);
    expect(tileColumns(6, 332, 160, 12)).toBe(2);
  });

  test('the floor and the gap are the stylesheet\'s: three of 96px tiles with 8px gaps fit 304px', () => {
    expect(tileColumns(6, 304, 96, 8)).toBe(3);
    expect(tileColumns(6, 303, 96, 8)).toBe(2);
  });
});

describe('the tile row\'s column count, from what the browser measures', () => {
  /* jsdom lays nothing out, so the measure is fed exact numbers: the width of a text range is ten times its characters, the row's box is a width the test gives, and the tiles and their
     plates carry inline padding, border and margin that are all different, so each term of a tile's floor changes the column count at a width one pixel either side of it. */
  const TILE = { paddingLeft: 3, paddingRight: 5, borderLeftWidth: 7, borderRightWidth: 11, marginLeft: 13, marginRight: 17 };
  const PLATE = { paddingLeft: 1, paddingRight: 2, borderLeftWidth: 4, borderRightWidth: 8, marginLeft: 16, marginRight: 32 };
  const EDGES = 56 + 63;
  const GAP = 12;

  function Six({ names, modes, children }: { readonly names: readonly string[]; readonly modes: readonly ThemeOption['modes'][]; readonly children: React.ReactNode }) {
    const kayfa = useKayfa();
    const themes = names.map((name, i) => ({ ...kayfa.ui.themes[0]!, key: `t${i}`, name, modes: modes[i]! }));
    return <KayfaProvider value={{ ...kayfa, ui: { ...kayfa.ui, themes } }}>{children}</KayfaProvider>;
  }

  /** Draws the row, lays the numbers in, and returns what the row's measure does at a width. */
  function measured(names: readonly string[], modes: readonly ThemeOption['modes'][], gap: boolean) {
    const watchers: Array<() => void> = [];
    class Watcher { constructor(cb: () => void) { watchers.push(cb); } observe() {} unobserve() {} disconnect() {} }
    vi.stubGlobal('ResizeObserver', Watcher);
    const range = Object.getOwnPropertyDescriptor(Range.prototype, 'getBoundingClientRect');
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, writable: true, value(this: Range) { return { width: (this.commonAncestorContainer.textContent ?? '').length * 10 } as DOMRect; } });
    renderIn(buildWorld(), <Six names={names} modes={modes}><ThemeRow value={{ theme: 'default' }} onChange={() => undefined} /></Six>, { path: '/settings?section=board' });
    const box = document.querySelector<HTMLElement>('.kb-tp-box')!;
    const grid = document.querySelector<HTMLElement>('.kb-tp-tiles')!;
    const px = (e: HTMLElement, v: typeof TILE) => { for (const [k, n] of Object.entries(v)) e.style.setProperty(k.replace(/[A-Z]/gu, (c) => `-${c.toLowerCase()}`), `${n}px`); e.style.borderLeftStyle = 'solid'; e.style.borderRightStyle = 'solid'; };
    for (const t of document.querySelectorAll<HTMLElement>('.kb-tp-tile')) { px(t, TILE); px(t.querySelector<HTMLElement>('.kb-tp-plate')!, PLATE); }
    if (gap) grid.style.setProperty('column-gap', `${GAP}px`);
    let width = 0;
    box.getBoundingClientRect = () => ({ width } as DOMRect);
    return {
      grid,
      at(w: number) { width = w; act(() => { for (const cb of watchers) cb(); }); return grid.getAttribute('data-cols'); },
      restore() { vi.unstubAllGlobals(); if (range) Object.defineProperty(Range.prototype, 'getBoundingClientRect', range); else delete (Range.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect; },
    };
  }

  test('a tile\'s floor is its widest line, its own padding, border and margin, and its plate\'s: three columns fit at exactly three floors and two gaps', () => {
    /* The first tile's name is the widest line in the row: 20 characters, 200px, and 119px round it. Six tiles take 2, 3 or 6 columns by what fits. */
    const row = measured(['N'.repeat(20), 'Bb', 'Cc', 'Dd', 'Ee', 'Ff'], ['light', 'both', 'dark', 'light', 'both', 'dark'], true);
    try {
      expect(getComputedStyle(row.grid).columnGap).toBe(`${GAP}px`);
      const floor = 200 + EDGES;
      expect(row.at(0)).toBeNull();
      expect(row.at(3 * floor + 2 * GAP)).toBe('3');
      expect(row.at(3 * floor + 2 * GAP - 1)).toBe('2');
      expect(row.at(2 * floor + GAP)).toBe('2');
      expect(row.at(2 * floor + GAP - 1)).toBe('1');
      expect(row.at(6 * floor + 5 * GAP)).toBe('6');
      expect(row.at(6 * floor + 5 * GAP - 1)).toBe('3');
    } finally { row.restore(); }
  });

  test('where the names are short, the tile\'s other line (its modes in words) is the widest, and the widest tile sets the floor', () => {
    /* "Light and dark" is 14 characters, 140px, on the tiles that hold both modes; the tiles with one mode need less, so the floor is the both-modes tile's. */
    const row = measured(['Aa', 'Bb', 'Cc', 'Dd', 'Ee', 'Ff'], ['dark', 'both', 'light', 'dark', 'light', 'dark'], true);
    try {
      const floor = 140 + EDGES;
      expect(row.at(3 * floor + 2 * GAP)).toBe('3');
      expect(row.at(3 * floor + 2 * GAP - 1)).toBe('2');
    } finally { row.restore(); }
  });

  test('a row with no gap in its style has none to count, and a row with no width or no words is left as it is', () => {
    const row = measured(['N'.repeat(20), 'Bb', 'Cc', 'Dd', 'Ee', 'Ff'], ['light', 'both', 'dark', 'light', 'both', 'dark'], false);
    try {
      const floor = 200 + EDGES;
      expect(row.at(3 * floor)).toBe('3');
      expect(row.at(3 * floor - 1)).toBe('2');
      expect(row.at(0)).toBe('2');
    } finally { row.restore(); }
  });
});
