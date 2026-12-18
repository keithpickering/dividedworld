/**
 * Tabs (the glass look plan, Task 7; the glass language design, sections 8 and 9): the roles and keys of a row of tabs in
 * both forms. The drawing is tabs.css's, read here as the rules it holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { useState } from 'react';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { Routes } from '../routes.tsx';
import { Tabs, tabsPanelId, tabsTabId, type TabItem, type TabsProps } from './Tabs.tsx';
import { CUE_WORLD, heard } from './cue-recorder.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('./cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

const here = path.dirname(fileURLToPath(import.meta.url));
const source = (name: string) => fs.readFileSync(path.join(here, name), 'utf8');
const sheet = (name: string) => source(name).replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the rules whose selector list contains exactly `selector`, whitespace squashed. */
function declsOf(css: string, selector: string): Record<string, string> {
  const squash = (x: string) => x.replace(/\s+/g, ' ').trim();
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!m[1]!.split(/,(?![^(]*\))/).map(squash).includes(selector)) continue;
    for (const d of m[2]!.split(';')) {
      const i = d.indexOf(':');
      if (i > 0) out[d.slice(0, i).trim()] = squash(d.slice(i + 1));
    }
  }
  return out;
}

const ITEMS: readonly TabItem[] = [{ id: 'standings', label: 'Standings' }, { id: 'news', label: 'News' }, { id: 'past', label: 'Past seasons' }];
const LINKS: readonly TabItem[] = ITEMS.map((i) => ({ ...i, to: `/season?tab=${i.id}` }));

/** A row whose props a test changes after it is drawn (`renderInWorld` returns a `rerender` that would drop the providers). */
function renderTabs(initial: TabsProps) {
  let put!: (next: TabsProps) => void;
  const now = { props: initial };
  function Host() { const [props, setProps] = useState(initial); put = setProps; return <Tabs {...props} />; }
  const view = renderInWorld(<Host />);
  return { ...view, set: (next: Partial<TabsProps>) => { now.props = { ...now.props, ...next }; act(() => put(now.props)); } };
}

describe('Tabs as a tablist', () => {
  test('a tablist named by its label, a tab for each item, the current one selected and alone in the tab order', () => {
    renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current="news" onSelect={() => {}} />);
    const list = screen.getByRole('tablist', { name: 'Season' });
    const tabs = within(list).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Standings', 'News', 'Past seasons']);
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(tabs.map((t) => t.tabIndex)).toEqual([-1, 0, -1]);
    expect(tabs.every((t) => t.tagName === 'BUTTON' && t.getAttribute('type') === 'button')).toBe(true);
    expect(list).toHaveAttribute('aria-orientation', 'horizontal');
  });

  test('a tab is skewed with its label upright, and is lit by the lit state\'s own class', () => {
    renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current="news" onSelect={() => {}} />);
    const tab = screen.getByRole('tab', { name: 'News' });
    expect(tab).toHaveClass('kb-glass-tab', 'kb-glass-lit', 'kb-glass-skew');
    expect(tab.firstElementChild).toHaveClass('kb-glass-upright');
    expect(tab.firstElementChild).toHaveTextContent('News');
  });

  test('the current tab alone carries the bar, a mark with no words; the others and every tab\'s name are as they were', () => {
    renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current="news" onSelect={() => {}} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.querySelector('.kb-glass-tab-bar') !== null)).toEqual([false, true, false]);
    const bar = tabs[1]!.querySelector('.kb-glass-tab-bar')!;
    expect(bar).toHaveAttribute('aria-hidden', 'true');
    expect(bar.textContent).toBe('');
    expect(tabs.map((t) => t.textContent)).toEqual(['Standings', 'News', 'Past seasons']);
    expect(screen.getByRole('tab', { name: 'News' })).toBe(tabs[1]);
  });

  test('where no item is current the first is the tab stop', () => {
    renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current={null} onSelect={() => {}} />);
    expect(screen.getAllByRole('tab').map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    expect(screen.getAllByRole('tab').every((t) => t.getAttribute('aria-selected') === 'false')).toBe(true);
  });

  test('the ids tie each tab to its panel when the caller names the row, and only the selected tab names the panel it controls', () => {
    renderInWorld(<Tabs as="tablist" label="Season" id="season" items={ITEMS} current="news" onSelect={() => {}} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.id)).toEqual(ITEMS.map((i) => tabsTabId('season', i.id)));
    /* The panel drawn is the selected tab's alone; the others would point at one that is not there, or at another tab's words. */
    expect(tabs.map((t) => t.getAttribute('aria-controls'))).toEqual([null, tabsPanelId('season'), null]);
  });

  test('a click selects; the arrow keys select the next or previous and move focus, wrapping; Home and End go to the ends', async () => {
    const onSelect = vi.fn();
    const { rerender: _r } = renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current="standings" onSelect={onSelect} />);
    const tabs = () => screen.getAllByRole('tab');
    await userEvent.click(tabs()[1]!);
    expect(onSelect).toHaveBeenLastCalledWith('news');
    tabs()[0]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onSelect).toHaveBeenLastCalledWith('news');
    expect(tabs()[1]).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(onSelect).toHaveBeenLastCalledWith('past');
    expect(tabs()[2]).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onSelect).toHaveBeenLastCalledWith('standings');
    expect(tabs()[0]).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(onSelect).toHaveBeenLastCalledWith('past');
    await userEvent.keyboard('{Home}');
    expect(onSelect).toHaveBeenLastCalledWith('standings');
    expect(tabs()[0]).toHaveFocus();
  });

  test('across, the up and down keys are not the row\'s; down, they are, and left and right are not', async () => {
    const across = vi.fn();
    const first = renderInWorld(<Tabs as="tablist" label="Across" items={ITEMS} current="standings" onSelect={across} />);
    screen.getAllByRole('tab')[0]!.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(across).not.toHaveBeenCalled();
    first.unmount();
    const down = vi.fn();
    renderInWorld(<Tabs as="tablist" label="Down" direction="down" items={ITEMS} current="standings" onSelect={down} />);
    const list = screen.getByRole('tablist', { name: 'Down' });
    expect(list).toHaveAttribute('aria-orientation', 'vertical');
    within(list).getAllByRole('tab')[0]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(down).not.toHaveBeenCalled();
    await userEvent.keyboard('{ArrowDown}');
    expect(down).toHaveBeenLastCalledWith('news');
    await userEvent.keyboard('{ArrowUp}');
    expect(down).toHaveBeenLastCalledWith('standings');
  });

  test('with no id from the caller, no tab has an id or names a panel', () => {
    renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current="news" onSelect={() => {}} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.hasAttribute('id'))).toEqual([false, false, false]);
    expect(tabs.map((t) => t.hasAttribute('aria-controls'))).toEqual([false, false, false]);
  });

  test('a key that selects a tab with no `to` calls onSelect and leaves the address where it is', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current="standings" onSelect={onSelect} />, { path: '/season?tab=standings' });
    const entries = window.history.length;
    screen.getByRole('tab', { name: 'Standings' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onSelect).toHaveBeenLastCalledWith('news');
    expect(window.location.pathname + window.location.search).toBe('/season?tab=standings');
    expect(window.history.length).toBe(entries);
  });

  test('a tab with `to` is a link, and a key that selects it navigates there, replacing the entry', async () => {
    renderInWorld(<Tabs as="tablist" label="Season" items={LINKS} current="standings" />, { path: '/season?tab=standings' });
    const tabs = screen.getAllByRole('tab');
    expect(tabs.every((t) => t.tagName === 'A')).toBe(true);
    expect(tabs.map((t) => t.getAttribute('href'))).toEqual(LINKS.map((l) => l.to));
    const entries = window.history.length;
    tabs[0]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'News' })).toHaveFocus();
    /* The address moved, and replaced the entry it left: Back does not walk through every tab the arrow keys passed. */
    expect(window.location.pathname + window.location.search).toBe('/season?tab=news');
    expect(window.history.length).toBe(entries);
    await userEvent.keyboard('{End}');
    expect(window.location.search).toBe('?tab=past');
    expect(window.history.length).toBe(entries);
  });

  test('a key and a click agree where an item has `to` and the caller listens: each navigates, replacing the entry, and calls onSelect', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="tablist" label="Season" items={LINKS} current="standings" onSelect={onSelect} />, { path: '/season?tab=standings' });
    const entries = window.history.length;
    screen.getAllByRole('tab')[0]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onSelect).toHaveBeenLastCalledWith('news');
    expect(window.location.search).toBe('?tab=news');
    await userEvent.click(screen.getByRole('tab', { name: 'Past seasons' }));
    expect(onSelect).toHaveBeenLastCalledWith('past');
    expect(window.location.search).toBe('?tab=past');
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(window.history.length).toBe(entries);
  });

  describe('a key that goes to a link tab waits as a click does', () => {
    const waiting: { to: string; signal: AbortSignal }[] = [];
    /* The page the row stands on loads; every other tab's load stays out, so what a key starts can be watched. */
    const never = ({ query, signal }: { query: URLSearchParams; signal: AbortSignal }) => { waiting.push({ to: query.get('tab') ?? '', signal }); return query.get('tab') === 'standings' ? Promise.resolve({}) : new Promise<never>(() => undefined); };
    const started = () => waiting.filter((w) => w.to !== 'standings');
    const page = (onSelect?: (id: string) => void) => (
      <>
        <Tabs as="tablist" label="Season" items={LINKS} current="standings" {...(onSelect ? { onSelect } : {})} />
        <Routes routes={[{ path: '/season', load: never, render: () => null }]} />
      </>
    );

    test('the tab it chose is busy, as a clicked one is, and an arrow press after it takes its place instead of queueing another load', async () => {
      waiting.length = 0;
      renderInWorld(page(), { path: '/season?tab=standings' });
      await waitFor(() => expect(waiting).toHaveLength(1));
      screen.getAllByRole('tab')[0]!.focus();
      await userEvent.keyboard('{ArrowRight}');
      await waitFor(() => expect(screen.getByRole('tab', { name: 'News' })).toHaveAttribute('aria-busy', 'true'));
      expect(screen.getByRole('tab', { name: 'News' })).toHaveFocus();
      expect(started().map((w) => w.to)).toEqual(['news']);
      await userEvent.keyboard('{ArrowRight}');
      await waitFor(() => expect(screen.getByRole('tab', { name: 'Past seasons' })).toHaveAttribute('aria-busy', 'true'));
      expect(screen.getByRole('tab', { name: 'News' })).not.toHaveAttribute('aria-busy');
      expect(started().map((w) => w.to)).toEqual(['news', 'past']);
      /* The first load was given up when the second began: one load is out, not two. */
      expect(started()[0]!.signal.aborted).toBe(true);
      expect(started()[1]!.signal.aborted).toBe(false);
      expect(screen.getAllByRole('tab').filter((t) => t.hasAttribute('aria-busy'))).toHaveLength(1);
    });

    test('a key-chosen tab whose load is still out when the focus has rested on it is not read a second time (#1889)', async () => {
      waiting.length = 0;
      renderInWorld(page(), { path: '/season?tab=standings' });
      await waitFor(() => expect(waiting).toHaveLength(1));
      screen.getAllByRole('tab')[0]!.focus();
      await userEvent.keyboard('{ArrowRight}');
      await waitFor(() => expect(screen.getByRole('tab', { name: 'News' })).toHaveAttribute('aria-busy', 'true'));
      /* Longer than a link's focus rest (100 ms), as a slow tick under the mutation check is. */
      await act(async () => { await new Promise((r) => setTimeout(r, 250)); });
      expect(started().map((w) => w.to)).toEqual(['news']);
      expect(screen.getByRole('tab', { name: 'News' })).toHaveAttribute('aria-busy', 'true');
    });

    test('a key to the tab whose load is already out neither starts it again nor tells the caller twice', async () => {
      waiting.length = 0;
      const onSelect = vi.fn();
      renderInWorld(page(onSelect), { path: '/season?tab=standings' });
      await waitFor(() => expect(waiting).toHaveLength(1));
      screen.getAllByRole('tab')[0]!.focus();
      await userEvent.keyboard('{End}');
      await waitFor(() => expect(screen.getByRole('tab', { name: 'Past seasons' })).toHaveAttribute('aria-busy', 'true'));
      await userEvent.keyboard('{End}');
      expect(started().map((w) => w.to)).toEqual(['past']);
      expect(started()[0]!.signal.aborted).toBe(false);
      expect(onSelect).toHaveBeenCalledTimes(1);
    });
  });

  test('a modified key is the browser\'s', () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current="standings" onSelect={onSelect} />);
    fireEvent.keyDown(screen.getAllByRole('tab')[0]!, { key: 'ArrowRight', altKey: true });
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('a tab list across draws the arrow keys as the row reads: in a right-to-left row Left goes forward and Right back', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current="news" onSelect={onSelect} />);
    const list = screen.getByRole('tablist');
    list.style.direction = 'rtl';
    screen.getByRole('tab', { name: 'News' }).focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(onSelect).toHaveBeenLastCalledWith('past');
    await userEvent.keyboard('{ArrowRight}');
    expect(onSelect).toHaveBeenLastCalledWith('news');
    await userEvent.keyboard('{ArrowRight}');
    expect(onSelect).toHaveBeenLastCalledWith('standings');
    /* Home and End stay the first and the last, and a column is not mirrored by the direction of its words. */
    await userEvent.keyboard('{End}');
    expect(onSelect).toHaveBeenLastCalledWith('past');
  });

  test('a column is not mirrored by a right-to-left page: Down is still forward', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="tablist" label="Settings" direction="down" items={ITEMS} current="standings" onSelect={onSelect} />);
    screen.getByRole('tablist').style.direction = 'rtl';
    screen.getByRole('tab', { name: 'Standings' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(onSelect).toHaveBeenLastCalledWith('news');
  });
});

/** The row's geometry, which jsdom does not lay out: a row 200 wide holding tabs 90 wide every 100, the scroll position kept in `at`. */
function laidOut(widthOf: (row: Element) => number = () => 600) {
  const at = { left: 0 };
  const scrollTo = vi.fn((o: { left: number }) => { at.left = o.left; });
  const scrollIntoView = vi.fn();
  const restores: (() => void)[] = [];
  const define = (target: object, key: string, value: PropertyDescriptor) => {
    const was = Object.getOwnPropertyDescriptor(target, key);
    Object.defineProperty(target, key, { configurable: true, ...value });
    restores.push(() => { if (was) Object.defineProperty(target, key, was); else delete (target as Record<string, unknown>)[key]; });
  };
  const isRow = (el: Element) => el.classList.contains('kb-tabs');
  define(Element.prototype, 'scrollWidth', { get(this: Element) { return isRow(this) ? widthOf(this) : 0; } });
  define(Element.prototype, 'clientWidth', { get(this: Element) { return isRow(this) ? 200 : 0; } });
  define(Element.prototype, 'scrollLeft', { get() { return at.left; }, set(v: number) { at.left = v; } });
  define(Element.prototype, 'scrollTo', { value: scrollTo, writable: true });
  define(Element.prototype, 'scrollIntoView', { value: scrollIntoView, writable: true });
  define(Element.prototype, 'getBoundingClientRect', {
    value(this: Element): DOMRect {
      if (isRow(this)) return { left: 0, right: 200, top: 0, bottom: 40, width: 200, height: 40, x: 0, y: 0, toJSON: () => ({}) };
      /* A list's tabs each stand in an item of their own: the item's place in the list is the tab's. */
      const slot = this.parentElement?.tagName === 'LI' ? this.parentElement : this;
      const i = slot.parentElement ? [...slot.parentElement.children].indexOf(slot) : 0;
      const left = i * 100 - at.left;
      return { left, right: left + 90, top: 0, bottom: 40, width: 90, height: 40, x: left, y: 0, toJSON: () => ({}) };
    },
  });
  return { at, scrollTo, scrollIntoView, restore: () => { for (const r of restores.reverse()) r(); } };
}

/* #1632: a tab may be disabled, as Present For You's wardrobe tab is while it is read or empty; `compact` narrows the tabs so two fit a narrow panel. */
describe('a disabled tab and a compact row', () => {
  const FOUR: readonly TabItem[] = [{ id: 'a', label: 'Alpha', disabled: true }, { id: 'b', label: 'Beta' }, { id: 'c', label: 'Gamma', disabled: true }, { id: 'd', label: 'Delta' }];
  const tabs = () => screen.getAllByRole('tab');

  test('a disabled tab says aria-disabled, is not lit, is no tab stop, and a press on it selects nothing', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="tablist" label="Pick" items={FOUR} current="b" onSelect={onSelect} />);
    expect(tabs().map((t) => t.getAttribute('aria-disabled'))).toEqual(['true', null, 'true', null]);
    expect(tabs()[0]).not.toHaveClass('kb-glass-lit');
    expect(tabs()[1]).toHaveClass('kb-glass-lit');
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, 0, -1, -1]);
    await userEvent.click(tabs()[0]!);
    expect(onSelect).not.toHaveBeenCalled();
    await userEvent.click(tabs()[3]!);
    expect(onSelect).toHaveBeenCalledWith('d');
  });

  test('where no tab is current, the first tab that is not disabled is the tab stop', () => {
    renderInWorld(<Tabs as="tablist" label="Pick" items={FOUR} current={null} onSelect={() => {}} />);
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, 0, -1, -1]);
  });

  test('the arrow keys, Home and End skip a disabled tab, and wrap past it', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="tablist" label="Pick" items={FOUR} current="b" onSelect={onSelect} />);
    tabs()[1]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onSelect).toHaveBeenLastCalledWith('d');
    expect(tabs()[3]).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onSelect).toHaveBeenLastCalledWith('b');
    await userEvent.keyboard('{ArrowLeft}');
    expect(onSelect).toHaveBeenLastCalledWith('d');
    await userEvent.keyboard('{Home}');
    expect(onSelect).toHaveBeenLastCalledWith('b');
    expect(tabs()[1]).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(onSelect).toHaveBeenLastCalledWith('d');
  });

  test('Home with only the last tab enabled, and End with only the first, step all the way round to it', async () => {
    const onSelect = vi.fn();
    const only = (at: number) => FOUR.map((i, k) => ({ ...i, disabled: k !== at }));
    const { unmount } = renderInWorld(<Tabs as="tablist" label="Pick" items={only(3)} current="a" onSelect={onSelect} />);
    tabs()[0]!.focus();
    await userEvent.keyboard('{Home}');
    expect(onSelect).toHaveBeenLastCalledWith('d');
    expect(tabs()[3]).toHaveFocus();
    unmount();
    onSelect.mockClear();
    renderInWorld(<Tabs as="tablist" label="Pick" items={only(0)} current="c" onSelect={onSelect} />);
    tabs()[2]!.focus();
    await userEvent.keyboard('{End}');
    expect(onSelect).toHaveBeenLastCalledWith('a');
    expect(tabs()[0]).toHaveFocus();
  });

  test('a row of nothing but disabled tabs has no key to move', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="tablist" label="Pick" items={FOUR.map((i) => ({ ...i, disabled: true }))} current={null} onSelect={onSelect} />);
    tabs()[0]!.focus();
    await userEvent.keyboard('{ArrowRight}{End}{Home}');
    expect(onSelect).not.toHaveBeenCalled();
    /* No key moves focus, either. */
    expect(tabs()[0]).toHaveFocus();
  });

  test('a disabled link tab is no link to follow: a press neither goes to it nor tells the caller', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="tablist" label="Pick" items={[{ id: 'a', label: 'Alpha', to: '/season?tab=a', disabled: true }, { id: 'b', label: 'Beta', to: '/season?tab=b' }]} current="b" onSelect={onSelect} />, { path: '/season?tab=b' });
    await userEvent.click(screen.getAllByRole('tab')[0]!);
    expect(onSelect).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?tab=b');
  });

  test('in a tab list of links the roving tab stop holds when the current tab, or every tab, is a disabled link', () => {
    const links = (off: (i: number) => boolean) => FOUR.map((i, k) => ({ ...i, to: `/season?tab=${i.id}`, disabled: off(k) }));
    const { unmount } = renderInWorld(<Tabs as="tablist" label="Pick" items={links((k) => k === 0)} current="a" onSelect={() => {}} />, { path: '/season?tab=a' });
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1, -1]);
    expect(tabs()[0]).toHaveAttribute('role', 'tab');
    unmount();
    renderInWorld(<Tabs as="tablist" label="Pick" items={links(() => true)} current={null} onSelect={() => {}} />, { path: '/season?tab=a' });
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1, -1]);
  });

  test('a press on a tab of a row with no listener is harmless', async () => {
    renderInWorld(<Tabs as="tablist" label="Pick" items={ITEMS} current="news" />);
    await userEvent.click(screen.getAllByRole('tab')[0]!);
    expect(screen.getAllByRole('tab')).toHaveLength(3);
  });

  test('`compact` is the row\'s own mark, and tabs.css narrows the tabs under it and dims a disabled one', () => {
    renderInWorld(<Tabs as="tablist" label="Pick" items={ITEMS} current="news" onSelect={() => {}} compact />);
    expect(screen.getByRole('tablist')).toHaveAttribute('data-kb-compact', '');
    const css = sheet('tabs.css');
    expect(declsOf(css, ".kb-tabs[data-kb-compact] > .kb-glass-tab")).toMatchObject({ flex: '1 1 0', 'min-width': '0', 'min-height': '44px', 'white-space': 'normal' });
    /* The compact rule outranks the phone's nowrap row on its own: no second rule for the phone. */
    expect(css).not.toMatch(/data-kb-layout='phone'\][^{]*data-kb-compact/u);
    expect(declsOf(css, ".kb-glass-tab[aria-disabled='true']")).toMatchObject({ opacity: '0.55', cursor: 'default' });
  });

  /* #1632's review: `disabled` holds in every form, and what it does to the tab order is stated: a tab list keeps its one tab stop (on the current tab, even if that is disabled, which aria-disabled allows, else the first tab that is not); a toggle or a nav item that is disabled is no tab stop. */
  test('the tab stop stays on the current tab even if it is disabled, and a row of nothing but disabled tabs still has one stop, on its first', () => {
    const { unmount } = renderInWorld(<Tabs as="tablist" label="Pick" items={FOUR} current="a" onSelect={() => {}} />);
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1, -1]);
    unmount();
    renderInWorld(<Tabs as="tablist" label="Pick" items={FOUR.map((i) => ({ ...i, disabled: true }))} current={null} onSelect={() => {}} />);
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1, -1]);
  });

  test('a disabled toggle says aria-disabled, is not lit, is no tab stop, and a press on it selects nothing', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="toggles" label="Filter" items={[{ id: 'a', label: 'Alpha', disabled: true }, { id: 'b', label: 'Beta' }]} current="b" onSelect={onSelect} />);
    const [a, b] = screen.getAllByRole('button') as [HTMLElement, HTMLElement];
    expect(a).toHaveAttribute('aria-disabled', 'true');
    expect(a).not.toHaveClass('kb-glass-lit');
    expect(a.tabIndex).toBe(-1);
    expect(b.tabIndex).toBe(0);
    await userEvent.click(a);
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('a disabled nav link has no href and is no tab stop, and is read as a link that is disabled (role link, aria-disabled); its neighbors are links as before', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="nav" label="Sections" items={[{ id: 'a', label: 'Alpha', to: '/season?tab=a', disabled: true }, { id: 'b', label: 'Beta', to: '/season?tab=b' }]} current="b" onSelect={onSelect} />, { path: '/season?tab=b' });
    /* No href, so no link to follow and no tab stop; it is read as a link that is disabled (role="link" with aria-disabled, the APG's pattern), not as plain text. */
    const off = screen.getByRole('link', { name: 'Alpha' });
    expect(off).not.toHaveAttribute('href');
    expect(off).toHaveAttribute('aria-disabled', 'true');
    expect(off.tabIndex).toBe(-1);
    expect(screen.getByRole('link', { name: 'Beta' })).toHaveAttribute('href', '/season?tab=b');
    await userEvent.click(off);
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('a row that is not compact carries no mark', () => {
    renderInWorld(<Tabs as="tablist" label="Pick" items={ITEMS} current="news" onSelect={() => {}} />);
    expect(screen.getByRole('tablist')).not.toHaveAttribute('data-kb-compact');
  });
});

describe('Tabs on a row that does not fit', () => {
  test('the current tab is scrolled into view by the row alone, never by the page, and a row that fits is not scrolled', () => {
    const g = laidOut();
    try {
      renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current="past" onSelect={() => {}} />);
      expect(g.scrollIntoView, 'scrollIntoView would scroll every ancestor, the page included').not.toHaveBeenCalled();
      expect(g.scrollTo).toHaveBeenCalledTimes(1);
      expect(g.scrollTo.mock.contexts[0]).toBe(screen.getByRole('tablist'));
    } finally { g.restore(); }
    const fits = laidOut(() => 200);
    try {
      renderInWorld(<Tabs as="tablist" label="Fits" items={ITEMS} current="past" onSelect={() => {}} />);
      expect(fits.scrollTo).not.toHaveBeenCalled();
      expect(fits.scrollIntoView).not.toHaveBeenCalled();
    } finally { fits.restore(); }
  });

  test('it lands clear of the edge fade: the tab ends the fade\'s width short of the row\'s end, and begins that far in from its start', () => {
    const g = laidOut();
    try {
      const view = renderTabs({ as: 'tablist', label: 'Season', items: ITEMS, current: 'past', onSelect: () => {} });
      /* Past is 200 to 290 in a row of 200 with a 40px fade: its end belongs at 160, so the row moves 130. */
      expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 130, behavior: 'auto' });
      view.set({ current: 'news' });
      /* News is at -30 to 60 now, and its start belongs at 40: the row moves back 70. */
      expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 60, behavior: 'smooth' });
      view.set({ current: 'standings' });
      /* Standings would belong at -40, which is past the row's start: the row goes to its start and no further. */
      expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' });
      expect(g.scrollTo).toHaveBeenCalledTimes(3);
      /* A tab already clear of both fades is left where it is. */
      g.at.left = 50;
      view.set({ current: 'news' });
      expect(g.scrollTo).toHaveBeenCalledTimes(3);
      /* The fade's width is the stylesheet's own (`--kb-tabs-fade`), read where the row stands. */
      screen.getByRole('tablist').style.setProperty('--kb-tabs-fade', '20px');
      g.at.left = 0;
      view.set({ current: 'past' });
      expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 110, behavior: 'smooth' });
    } finally { g.restore(); }
  });

  test('the first placement is at once, a later one eases, and none eases under reduced motion', () => {
    const g = laidOut();
    try {
      const view = renderTabs({ as: 'tablist', label: 'Season', items: ITEMS, current: 'past', onSelect: () => {} });
      expect(g.scrollTo.mock.calls[0]![0]).toMatchObject({ behavior: 'auto' });
      view.set({ current: 'standings' });
      expect(g.scrollTo.mock.calls[1]![0]).toMatchObject({ behavior: 'smooth' });
      document.documentElement.setAttribute('data-kb-motion', 'reduce');
      try {
        g.at.left = 0;
        view.set({ current: 'past' });
        expect(g.scrollTo.mock.calls[2]![0]).toMatchObject({ behavior: 'auto' });
      } finally { document.documentElement.removeAttribute('data-kb-motion'); }
    } finally { g.restore(); }
  });

  test('the fade is read again when the labels change and the row does not resize', () => {
    /* The row's content is as wide as its words are many: 5px a letter in a row 200 wide. */
    const g = laidOut((row) => (row.textContent ?? '').length * 5);
    try {
      const short: TabItem[] = [{ id: 'a', label: 'One' }, { id: 'b', label: 'Two' }, { id: 'c', label: 'Six' }];
      const long: TabItem[] = [{ id: 'a', label: 'One thousand' }, { id: 'b', label: 'Two thousand' }, { id: 'c', label: 'Six thousand and one' }];
      const view = renderTabs({ as: 'tablist', label: 'Fade', items: short, current: 'a', onSelect: () => {} });
      expect(screen.getByRole('tablist')).toHaveAttribute('data-kb-fade', 'none');
      view.set({ items: long });
      expect(screen.getByRole('tablist')).toHaveAttribute('data-kb-fade', 'end');
      view.set({ items: short });
      expect(screen.getByRole('tablist')).toHaveAttribute('data-kb-fade', 'none');
    } finally { g.restore(); }
  });
});

describe('Tabs as a nav', () => {
  test('a nav of links named by its label, the current one aria-current="page", no tab roles and the keys the browser\'s', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="nav" label="Settings sections" items={LINKS} current="news" onSelect={onSelect} />, { path: '/season' });
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Standings', 'News', 'Past seasons']);
    expect(links.map((l) => l.getAttribute('aria-current'))).toEqual([null, 'page', null]);
    expect(links.map((l) => l.querySelector('.kb-glass-tab-bar') !== null)).toEqual([false, true, false]);
    expect(within(nav).queryAllByRole('tab')).toHaveLength(0);
    expect(screen.queryByRole('tablist')).toBeNull();
    /* Every link is in the tab order and no key is the row's. */
    expect(links.map((l) => l.tabIndex)).toEqual([0, 0, 0]);
    links[0]!.focus();
    await userEvent.keyboard('{ArrowRight}{End}');
    expect(links[0]).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
    expect(links.every((l) => l.classList.contains('kb-glass-tab') && l.classList.contains('kb-glass-lit') && l.classList.contains('kb-glass-skew'))).toBe(true);
  });

  test('a link\'s own press selects too, where the caller listens', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="nav" label="Sections" items={LINKS} current="news" onSelect={onSelect} />, { path: '/season' });
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Standings' })); });
    expect(onSelect).toHaveBeenCalledWith('standings');
  });
});

describe('the tabs\' drawing (tabs.css)', () => {
  const css = sheet('tabs.css');
  test('the current tab is never a fill: neon text color, and a bar element, 3px along the lower edge, 4px down the left edge in a column', () => {
    const across = declsOf(css, ":where(.kb-glass-tab)[aria-selected='true']");
    expect(across['color']).toBe('var(--kb-glass-neon-text)');
    expect(across['box-shadow'], 'an inset shadow is dropped by forced colors and cleared by the lit state').toBeUndefined();
    expect(across['background']).toBeUndefined();
    const nav = declsOf(css, ":where(.kb-glass-tab)[aria-current='page']");
    expect(nav['color']).toBe('var(--kb-glass-neon-text)');
    /* The bar is a child, painted above the lit fill (which is a ::before behind the content), in the tab's ink: neon at rest and the dark ink when lit. */
    const bar = declsOf(css.slice(0, css.indexOf('@media (forced-colors: active)')), '.kb-glass-tab-bar');
    expect(bar).toMatchObject({ position: 'absolute', height: '3px', background: 'currentColor', 'pointer-events': 'none' });
    expect(bar['inset-inline']).toBe('0');
    expect(bar['bottom']).toBe('0');
    const down = declsOf(css, ".kb-tabs[data-kb-direction='down'] > .kb-glass-tab > .kb-glass-tab-bar");
    /* One rule draws the column's bar, for a tab list's tabs and a Choice's faces alike, as wide as the glass's side line. */
    expect(down).toMatchObject({ width: 'var(--kb-glass-line-side)', height: 'auto', 'inset-block': '0', 'inset-inline': '0 auto' });
    expect(declsOf(css, ".kb-glass-choice[data-kb-direction='down'] .kb-glass-tab > .kb-glass-tab-bar")).toEqual(down);
    expect(css.match(/inset-inline: 0 auto/gu)).toHaveLength(1);
  });

  test('in forced colors the bar is the system highlight, never the author\'s color, which would be dropped', () => {
    const forced = css.slice(css.lastIndexOf('@media (forced-colors: active)', css.indexOf('.kb-glass-tag')));
    expect(declsOf(forced, '.kb-glass-tab-bar')['background']).toBe('Highlight');
  });

  test('the current rule is no more specific than a lit state, so lit wins', () => {
    for (const m of css.matchAll(/([^{}]+)\{/g)) {
      for (const sel of m[1]!.split(/,(?![^(]*\))/).map((s) => s.trim())) {
        if (!/aria-selected|aria-current/u.test(sel)) continue;
        /* The tab class is inside a `:where`, so the rule is an attribute's weight, (0,1,0), under a lit state's (0,2,0). */
        expect(sel).toMatch(/^:where\([^)]*\.kb-glass-tab\)\[/u);
        expect(sel).not.toMatch(/:(?:hover|focus-visible|active)/u);
      }
    }
  });

  test('a tab has the control pane\'s face, and the solid one over art, with the high key\'s', () => {
    const rest = declsOf(css, '.kb-glass-tab');
    expect(rest['background']).toBe('color-mix(in srgb, var(--kb-glass-control-uses-solid) var(--kb-stand-in), var(--kb-glass-control-uses-fill))');
    expect(rest['border-color']).toBe('var(--kb-glass-control-edge)');
    /* The blur is drawn in base.css, where the light is (tools/check-ui-tokens.mjs, LIGHT). */
    expect(rest['backdrop-filter']).toBeUndefined();
    expect(declsOf(sheet('base.css'), '.kb-glass-tab')['backdrop-filter']).toContain('var(--kb-glass-control-blur)');
    const solid = declsOf(css, ":where(.kb-glass-tab)[data-kb-over]");
    expect(solid['background']).toBe('var(--kb-glass-pane-solid)');
    expect(solid['border-color']).toBe('var(--kb-glass-control-edge)');
    expect(solid['backdrop-filter']).toBe('none');
  });

  test('a tab inside a dialog, or under the held haze, does not blur: blurs never nest, as the buttons\' do not (#1505)', () => {
    const base = sheet('base.css');
    const none = (selector: string) => expect(declsOf(base, selector)['backdrop-filter'], selector).toBe('none');
    none('.kb-glass-dialog .kb-glass-tab');
    none(":root[data-kb-smoke-held] .kb-glass-page .kb-glass-tab");
  });

  test('a tab\'s spinner animates only while the tab is busy, so an idle one holds no compositor layers', () => {
    expect(declsOf(css, ".kb-glass-tab:not([aria-busy='true']) .kb-spinner > i")['animation']).toBe('none');
  });

  test('a tab takes the lit state from parts.css and writes no lit rule of its own', () => {
    expect(css).not.toMatch(/:(?:hover|focus-visible|active)/u);
    expect(css).not.toMatch(/--kb-light-/u);
    expect(sheet('parts.css')).toContain('.kb-glass-lit:is(:hover)');
  });

  test('the row scrolls sideways on the phone only, and a down row does not', () => {
    const phone = declsOf(css, ":where(:root[data-kb-layout='phone']) .kb-tabs[data-kb-direction='across']");
    expect(phone['overflow-x']).toBe('auto');
    /* The fade is one width, named once: the masks and the scroll that keeps the current tab clear of them read the same property. */
    expect(declsOf(css, '.kb-tabs')['--kb-tabs-fade']).toBe('40px');
    expect(css).not.toMatch(/\b40px\)/u);
    expect(declsOf(css, '.kb-tabs')['overflow-x']).toBeUndefined();
  });

  test('no color is written in it, and the skews are the tokens', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/iu);
    expect(css).not.toMatch(/skewX\(/u);
  });
});

describe('as="toggles" (the glass screens plan, Task 1)', () => {
  const FILTERS: readonly TabItem[] = [{ id: 'all', label: 'All' }, { id: 'mine', label: 'Mine' }, { id: 'theirs', label: 'Theirs' }];

  test('is a group of buttons named by its label, each with aria-pressed, the current one true', () => {
    renderInWorld(<Tabs as="toggles" label="Characters" items={FILTERS} current="mine" onSelect={() => {}} />);
    const group = screen.getByRole('group', { name: 'Characters' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.tagName)).toEqual(['BUTTON', 'BUTTON', 'BUTTON']);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect(buttons.every((b) => b.classList.contains('kb-glass-tab'))).toBe(true);
    expect(screen.queryByRole('tab')).toBeNull();
    expect(buttons.map((b) => b.hasAttribute('aria-selected'))).toEqual([false, false, false]);
  });

  test('the current button alone carries the bar, as every current tab does', () => {
    renderInWorld(<Tabs as="toggles" label="Characters" items={FILTERS} current="mine" onSelect={() => {}} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.querySelector('.kb-glass-tab-bar') !== null)).toEqual([false, true, false]);
  });

  test('every button is a tab stop, and no arrow key moves focus', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="toggles" label="Characters" items={FILTERS} current="mine" onSelect={onSelect} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.tabIndex)).toEqual([0, 0, 0]);
    buttons[0]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(buttons[0]).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(buttons[0]).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
    await userEvent.tab();
    expect(buttons[1]).toHaveFocus();
  });

  test('a press calls onSelect with the id, and Enter and Space press as on any button', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="toggles" label="Characters" items={FILTERS} current="all" onSelect={onSelect} />);
    await userEvent.click(screen.getByRole('button', { name: 'Theirs' }));
    expect(onSelect).toHaveBeenLastCalledWith('theirs');
    screen.getByRole('button', { name: 'Mine' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenLastCalledWith('mine');
  });

  test('an item that has `to` is still a button: no link, no href, and a press only calls onSelect', async () => {
    const onSelect = vi.fn();
    const items: readonly TabItem[] = [{ id: 'all', label: 'All', to: '/characters' }, { id: 'mine', label: 'Mine', to: '/characters?mine' }];
    renderInWorld(<Tabs as="toggles" label="Characters" items={items} current="all" onSelect={onSelect} />, { path: '/start' });
    expect(screen.queryByRole('link')).toBeNull();
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.tagName)).toEqual(['BUTTON', 'BUTTON']);
    expect(buttons.map((b) => b.hasAttribute('href'))).toEqual([false, false]);
    await userEvent.click(screen.getByRole('button', { name: 'Mine' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenLastCalledWith('mine');
    expect(window.location.pathname).toBe('/start');
  });

  test('where no item is current, none is pressed', () => {
    renderInWorld(<Tabs as="toggles" label="Characters" items={FILTERS} current={null} onSelect={() => {}} />);
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false']);
  });
});

/* The list form (the glass screens plan, Task 1; the owner's answer on #1554, 2026-12-11): a toggle group whose buttons are a list's items, as the wardrobe's Worn now is. */
describe('as="toggles" with `list`', () => {
  const FILTERS: readonly TabItem[] = [{ id: 'all', label: 'All' }, { id: 'mine', label: 'Mine' }, { id: 'theirs', label: 'Theirs' }];

  test('keeps the group and its name, with a list of one item to a button around the buttons', () => {
    renderInWorld(<Tabs as="toggles" list label="Worn now" direction="down" items={FILTERS} current="mine" onSelect={() => {}} />);
    const group = screen.getByRole('group', { name: 'Worn now' });
    const list = within(group).getByRole('list');
    expect(list.tagName).toBe('UL');
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.tagName)).toEqual(['LI', 'LI', 'LI']);
    expect(items.map((li) => within(li).getAllByRole('button').length)).toEqual([1, 1, 1]);
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect(buttons.every((b) => b.classList.contains('kb-glass-tab'))).toBe(true);
    expect(buttons.map((b) => b.tabIndex)).toEqual([0, 0, 0]);
  });

  test('a press calls onSelect, the current one carries the bar, and no arrow key moves focus', async () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="toggles" list label="Worn now" items={FILTERS} current="mine" onSelect={onSelect} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.querySelector('.kb-glass-tab-bar') !== null)).toEqual([false, true, false]);
    buttons[0]!.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(buttons[0]).toHaveFocus();
    await userEvent.click(buttons[2]!);
    expect(onSelect).toHaveBeenLastCalledWith('theirs');
  });

  test('without `list` there is no list, as before', () => {
    renderInWorld(<Tabs as="toggles" label="Worn now" items={FILTERS} current="mine" onSelect={() => {}} />);
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryAllByRole('listitem')).toEqual([]);
  });

  test('the list is laid out as the row is: a column down, the bar on the left edge, no bullets', () => {
    const css = fs.readFileSync(path.join(here, 'tabs.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\.kb-tabs-list\s*\{[^}]*list-style:\s*none/u);
    expect(css).toMatch(/\.kb-tabs\[data-kb-direction='down'\] > \.kb-tabs-list\s*\{[^}]*flex-direction:\s*column/u);
    expect(css).toMatch(/\.kb-tabs-list > li > \.kb-glass-tab > \.kb-glass-tab-bar/u);
  });
});

/* The list form for a nav (the owner's answer on #1594, 2026-12-11): a nav whose links are a list's items, as Settings' rail was on main, so a reader hears how many there are. */
describe('as="nav" with `list`', () => {
  test('keeps the navigation and its name, with a list of one item to a link around the links', () => {
    renderInWorld(<Tabs as="nav" list label="Sections" direction="down" items={LINKS} current="news" />, { path: '/season?tab=news' });
    const nav = screen.getByRole('navigation', { name: 'Sections' });
    const list = within(nav).getByRole('list');
    expect(list.tagName).toBe('UL');
    expect(list).toHaveClass('kb-tabs-list');
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.tagName)).toEqual(['LI', 'LI', 'LI']);
    expect(items.map((li) => within(li).getAllByRole('link').length)).toEqual([1, 1, 1]);
    expect(within(nav).getAllByRole('link').map((l) => l.getAttribute('aria-current'))).toEqual([null, 'page', null]);
  });

  test('without `list` a nav has no list, as before', () => {
    renderInWorld(<Tabs as="nav" label="Sections" items={LINKS} current="news" />, { path: '/season?tab=news' });
    expect(screen.queryByRole('list')).toBeNull();
  });
});

describe('a nav\'s `mark` (the glass screens plan, Task 1)', () => {
  test('is `page` by default, and `location` names the current link as a place in the page', () => {
    const first = renderInWorld(<Tabs as="nav" label="Sections" items={LINKS} current="news" />, { path: '/season?tab=news' });
    expect(screen.getAllByRole('link').map((l) => l.getAttribute('aria-current'))).toEqual([null, 'page', null]);
    first.unmount();
    renderInWorld(<Tabs as="nav" label="Sections" mark="location" items={LINKS} current="news" />, { path: '/season?tab=news' });
    expect(screen.getAllByRole('link').map((l) => l.getAttribute('aria-current'))).toEqual([null, 'location', null]);
  });
});

describe('a row of toggles or links that does not fit brings its current one in, as a tab list does', () => {
  const FILTERS: readonly TabItem[] = [{ id: 'all', label: 'All' }, { id: 'mine', label: 'Mine' }, { id: 'theirs', label: 'Theirs' }];

  test('toggles: the pressed button is scrolled in', () => {
    const g = laidOut();
    try {
      renderInWorld(<Tabs as="toggles" label="Characters" items={FILTERS} current="theirs" onSelect={() => {}} />);
      /* Theirs is 200 to 290 in a row of 200 with a 40px fade: the row moves 130, as for the tab list. */
      expect(g.scrollTo).toHaveBeenCalledTimes(1);
      expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 130, behavior: 'auto' });
    } finally { g.restore(); }
  });

  test('a nav: the current link is scrolled in, whether its mark is `page` or `location`', () => {
    const g = laidOut();
    try {
      renderInWorld(<Tabs as="nav" label="Sections" items={LINKS} current="past" />, { path: '/season?tab=past' });
      expect(g.scrollTo).toHaveBeenCalledTimes(1);
      expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 130, behavior: 'auto' });
    } finally { g.restore(); }
    const h = laidOut();
    try {
      renderInWorld(<Tabs as="nav" label="Places" mark="location" items={LINKS} current="past" />, { path: '/season?tab=past' });
      expect(h.scrollTo).toHaveBeenCalledTimes(1);
      expect(h.scrollTo).toHaveBeenLastCalledWith({ left: 130, behavior: 'auto' });
    } finally { h.restore(); }
  });

  test('a nav whose mark changes finds its current link by the new mark', () => {
    const g = laidOut();
    try {
      const view = renderTabs({ as: 'nav', label: 'Sections', items: LINKS, current: 'past' });
      expect(g.scrollTo).toHaveBeenCalledTimes(1);
      g.at.left = 0;
      view.set({ mark: 'location' });
      expect(g.scrollTo).toHaveBeenCalledTimes(2);
      expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 130, behavior: 'smooth' });
    } finally { g.restore(); }
  });

  test('a row that is turned from a column to a row places its current tab', () => {
    const g = laidOut();
    try {
      const view = renderTabs({ as: 'tablist', label: 'Season', direction: 'down', items: ITEMS, current: 'past', onSelect: () => {} });
      expect(g.scrollTo).not.toHaveBeenCalled();
      view.set({ direction: 'across' });
      expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 130, behavior: 'smooth' });
    } finally { g.restore(); }
  });
});

describe('a row that watches its tabs\' own widths', () => {
  test('each tab is watched for a change of size, in a tab list and in a row of toggles, and a row is watched as well', () => {
    const watched: Element[] = [];
    class Watcher { observe(el: Element) { watched.push(el); } unobserve() {} disconnect() {} }
    vi.stubGlobal('ResizeObserver', Watcher);
    try {
      for (const as of ['tablist', 'toggles'] as const) {
        watched.length = 0;
        const view = renderInWorld(<Tabs as={as} label="Season" items={ITEMS} current="news" onSelect={() => {}} />);
        const row = view.container.querySelector('.kb-tabs')!;
        const tabs = [...row.querySelectorAll('[data-kb-tab]')];
        expect(tabs).toHaveLength(3);
        for (const tab of tabs) expect(watched).toContain(tab);
        expect(watched).toContain(row);
        view.unmount();
      }
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('a column the stylesheet lays across (Settings\' sections on the phone)', () => {
  /* jsdom has no layout but does cascade, and tabs.css (loaded with the part) lays a `down` row as a column: a later sheet lays it across, as account.css does on the phone. */
  const lay = (css: string) => { const style = document.createElement('style'); style.textContent = css; document.head.append(style); return () => style.remove(); };

  test('is placed and faded as a row across is, by its own computed direction; a column that stays a column is left alone', () => {
    const g = laidOut();
    const off = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: row; }");
    try {
      renderInWorld(<Tabs as="nav" list label="Sections" direction="down" items={LINKS} current="past" />, { path: '/season?tab=past' });
      expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 130, behavior: 'auto' });
      expect(screen.getByRole('navigation')).toHaveAttribute('data-kb-fade', 'both');
    } finally { off(); g.restore(); }
    cleanup();
    const h = laidOut();
    const column = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: column; }");
    try {
      renderInWorld(<Tabs as="nav" list label="Sections" direction="down" items={LINKS} current="past" />, { path: '/season?tab=past' });
      expect(h.scrollTo).not.toHaveBeenCalled();
      expect(screen.getByRole('navigation')).toHaveAttribute('data-kb-fade', 'none');
    } finally { column(); h.restore(); }
  });

  test('a tab that changes its own width, the row not changing (a font that arrives late), has the current tab brought in again; the watch ends with the row', () => {
    const watches: Array<{ readonly cb: () => void; readonly on: Element[]; disconnected: boolean }> = [];
    class Watcher {
      private readonly mine: { readonly cb: () => void; readonly on: Element[]; disconnected: boolean };
      constructor(cb: () => void) { this.mine = { cb, on: [], disconnected: false }; watches.push(this.mine); }
      observe(el: Element) { this.mine.on.push(el); }
      unobserve() {}
      disconnect() { this.mine.disconnected = true; }
    }
    vi.stubGlobal('ResizeObserver', Watcher);
    let wide = 600;
    const g = laidOut(() => wide);
    const off = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: row; }");
    try {
      const view = renderInWorld(<Tabs as="nav" list label="Sections" direction="down" items={LINKS} current="past" />, { path: '/season?tab=past' });
      expect(screen.getByRole('navigation')).toHaveAttribute('data-kb-fade', 'both');
      /* Placed once at mount; then the font lands and the tab is pushed to the left edge, the row's own size the same. */
      g.scrollTo.mockClear();
      g.at.left = 250;
      const tab = view.container.querySelector('[aria-current]')!;
      act(() => { for (const w of watches) if (w.on.includes(tab)) w.cb(); });
      /* The tab lies at -50 to 40 in a row of 200 with a 40px fade clear: the row moves back 90. */
      expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 160, behavior: 'auto' });
      /* The fade is read again at the same time: the narrower words leave the row fitting, and nothing fades. */
      wide = 200;
      act(() => { for (const w of watches) if (w.on.includes(tab)) w.cb(); });
      expect(screen.getByRole('navigation')).toHaveAttribute('data-kb-fade', 'none');
      view.unmount();
      expect(watches.every((w) => w.disconnected)).toBe(true);
    } finally { vi.unstubAllGlobals(); off(); g.restore(); }
  });

  test('a row says it is across by its prop whatever the sheet lays, and a reversed row is left alone (its scroll runs from zero down, which placing does not reach)', () => {
    const g = laidOut();
    const off = lay(":root .kb-tabs[data-kb-direction='across'] { flex-direction: column; }");
    try {
      renderInWorld(<Tabs as="nav" list label="Sections" direction="across" items={LINKS} current="past" />, { path: '/season?tab=past' });
      expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 130, behavior: 'auto' });
    } finally { off(); g.restore(); }
    cleanup();
    const h = laidOut();
    const reversed = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: row-reverse; }");
    try {
      renderInWorld(<Tabs as="nav" list label="Sections" direction="down" items={LINKS} current="past" />, { path: '/season?tab=past' });
      expect(h.scrollTo).not.toHaveBeenCalled();
      expect(screen.getByRole('navigation')).toHaveAttribute('data-kb-fade', 'none');
    } finally { reversed(); h.restore(); }
  });

  test('a row the sheet turns back into a column drops its fade when it is read again', () => {
    const watches: Array<() => void> = [];
    class Watcher { constructor(cb: () => void) { watches.push(cb); } observe() {} unobserve() {} disconnect() {} }
    vi.stubGlobal('ResizeObserver', Watcher);
    const g = laidOut();
    const across = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: row; }");
    let column: (() => void) | null = null;
    try {
      renderInWorld(<Tabs as="nav" list label="Sections" direction="down" items={LINKS} current="past" />, { path: '/season?tab=past' });
      expect(screen.getByRole('navigation')).toHaveAttribute('data-kb-fade', 'both');
      /* The phone is turned to the desk: the row is a column again, and its tabs are read. */
      across();
      column = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: column; }");
      act(() => { for (const w of watches) w(); });
      expect(screen.getByRole('navigation')).toHaveAttribute('data-kb-fade', 'none');
    } finally { vi.unstubAllGlobals(); column?.(); g.restore(); }
  });

  test('a row turned to a column and back to a row brings its current tab in again, as when it first came to overflow', () => {
    const watches: Array<{ readonly cb: () => void; readonly on: Element[] }> = [];
    class Watcher { private readonly mine: { readonly cb: () => void; readonly on: Element[] }; constructor(cb: () => void) { this.mine = { cb, on: [] }; watches.push(this.mine); } observe(el: Element) { this.mine.on.push(el); } unobserve() {} disconnect() {} }
    vi.stubGlobal('ResizeObserver', Watcher);
    const g = laidOut();
    let sheet = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: row; }");
    try {
      renderInWorld(<Tabs as="nav" list label="Sections" direction="down" items={LINKS} current="past" />, { path: '/season?tab=past' });
      const nav = screen.getByRole('navigation');
      const rowWatch = () => act(() => { for (const w of watches) if (w.on.includes(nav)) w.cb(); });
      /* The desk: a column. */
      sheet(); sheet = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: column; }");
      rowWatch();
      g.scrollTo.mockClear();
      g.at.left = 0;
      /* The phone again: the row overflows anew, and its current tab is brought in. */
      sheet(); sheet = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: row; }");
      rowWatch();
      expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 130, behavior: 'auto' });
    } finally { vi.unstubAllGlobals(); sheet(); g.restore(); }
  });

  test('a column the phone layout turns into a row, with no resize heard, is placed and faded when the root says the layout changed (#1612)', async () => {
    /* A browser that does not call the observer for the change (its box keeps its size): only the root's `data-kb-layout` tells the row. */
    class Silent { observe() {} unobserve() {} disconnect() {} }
    vi.stubGlobal('ResizeObserver', Silent);
    const g = laidOut();
    const column = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: column; }");
    let row: (() => void) | null = null;
    try {
      const view = renderInWorld(<Tabs as="nav" list label="Sections" direction="down" items={LINKS} current="past" />, { path: '/season?tab=past' });
      expect(g.scrollTo).not.toHaveBeenCalled();
      expect(screen.getByRole('navigation')).toHaveAttribute('data-kb-fade', 'none');
      column();
      row = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: row; }");
      document.documentElement.setAttribute('data-kb-layout', 'phone');
      await waitFor(() => expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 130, behavior: 'auto' }));
      expect(screen.getByRole('navigation')).toHaveAttribute('data-kb-fade', 'both');
      /* The watch ends with the row: a later change places nothing. */
      view.unmount();
      g.scrollTo.mockClear();
      document.documentElement.setAttribute('data-kb-layout', 'main');
      await new Promise((r) => setTimeout(r, 0));
      expect(g.scrollTo).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); document.documentElement.removeAttribute('data-kb-layout'); row?.(); g.restore(); }
  });

  test('a same-value write of the root\'s layout (the board\'s scale moving) places nothing, and a changed value still does (#1612)', async () => {
    class Silent { observe() {} unobserve() {} disconnect() {} }
    vi.stubGlobal('ResizeObserver', Silent);
    const g = laidOut();
    const column = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: column; }");
    let row: (() => void) | null = null;
    document.documentElement.setAttribute('data-kb-layout', 'main');
    try {
      renderInWorld(<Tabs as="nav" list label="Sections" direction="down" items={LINKS} current="past" />, { path: '/season?tab=past' });
      column();
      row = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: row; }");
      g.scrollTo.mockClear();
      /* The board's scale writes the same layout on every resize frame: a row the reader scrolled by hand is not snapped back to its tab. */
      document.documentElement.setAttribute('data-kb-layout', 'main');
      await new Promise((r) => setTimeout(r, 0));
      expect(g.scrollTo, 'the same value is no change').not.toHaveBeenCalled();
      document.documentElement.setAttribute('data-kb-layout', 'phone');
      await waitFor(() => expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 130, behavior: 'auto' }));
    } finally { vi.unstubAllGlobals(); document.documentElement.removeAttribute('data-kb-layout'); row?.(); g.restore(); }
  });

  test('a change and a same-value write the observer hears in one batch still place the row: one changed record is enough (#1612)', async () => {
    class Silent { observe() {} unobserve() {} disconnect() {} }
    vi.stubGlobal('ResizeObserver', Silent);
    const g = laidOut();
    const column = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: column; }");
    let row: (() => void) | null = null;
    document.documentElement.setAttribute('data-kb-layout', 'main');
    try {
      renderInWorld(<Tabs as="nav" list label="Sections" direction="down" items={LINKS} current="past" />, { path: '/season?tab=past' });
      column();
      row = lay(":root .kb-tabs[data-kb-direction='down'] { flex-direction: row; }");
      g.scrollTo.mockClear();
      /* Two writes before the observer runs: main to phone, then the board's scale writing phone again. The batch's last record is no change; its first is. */
      document.documentElement.setAttribute('data-kb-layout', 'phone');
      document.documentElement.setAttribute('data-kb-layout', 'phone');
      await waitFor(() => expect(g.scrollTo).toHaveBeenLastCalledWith({ left: 130, behavior: 'auto' }));
    } finally { vi.unstubAllGlobals(); document.documentElement.removeAttribute('data-kb-layout'); row?.(); g.restore(); }
  });

  test('the root watch is disconnected with the row, does nothing where there is no MutationObserver, and reads the row\'s current props when the layout changes (#1612)', async () => {
    class Silent { observe() {} unobserve() {} disconnect() {} }
    vi.stubGlobal('ResizeObserver', Silent);
    const g = laidOut();
    /* Tabs' own watch is the observer whose observe() targets the root with `data-kb-layout` in its filter; the test's own waitFor observers are not it. */
    const watches = new Set<MutationObserver>();
    const disconnected = new Set<MutationObserver>();
    const realObserve = MutationObserver.prototype.observe;
    const realDisconnect = MutationObserver.prototype.disconnect;
    const observe = vi.spyOn(MutationObserver.prototype, 'observe').mockImplementation(function (this: MutationObserver, target: Node, options?: MutationObserverInit) {
      if (target === document.documentElement && options?.attributeFilter?.includes('data-kb-layout')) watches.add(this);
      return realObserve.call(this, target, options);
    });
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect').mockImplementation(function (this: MutationObserver) { disconnected.add(this); return realDisconnect.call(this); });
    const sheetColumn = lay(":root .kb-tabs { flex-direction: column; }");
    try {
      /* Where the page has no MutationObserver the row still draws. */
      vi.stubGlobal('MutationObserver', undefined);
      const bare = renderInWorld(<Tabs as="nav" list label="Sections" direction="down" items={LINKS} current="past" />, { path: '/season?tab=past' });
      expect(screen.getByRole('navigation')).toBeInTheDocument();
      bare.unmount();
      vi.unstubAllGlobals();
      vi.stubGlobal('ResizeObserver', Silent);
      /* The first render says down; the row is then told across, and the root's layout changes with no resize heard: the new direction's reading is the one used. */
      const Host = () => { const [d, setD] = useState<'down' | 'across'>('down'); return <><button type="button" onClick={() => setD('across')}>turn</button><Tabs as="nav" list label="Sections" direction={d} items={LINKS} current="past" /></>; };
      const view = renderInWorld(<Host />, { path: '/season?tab=past' });
      expect(g.scrollTo).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'turn' }));
      g.scrollTo.mockClear();
      g.at.left = 0;
      document.documentElement.setAttribute('data-kb-layout', 'phone');
      await waitFor(() => expect(g.scrollTo).toHaveBeenCalled());
      /* The watch is set again when the row's direction turns; the one in place is the last, and it stays until the row goes. */
      expect(watches.size, 'the row watches the root').toBeGreaterThan(0);
      const live = [...watches].filter((w) => !disconnected.has(w));
      expect(live.length, 'one watch is in place while the row stands').toBe(1);
      view.unmount();
      expect(disconnected.has(live[0]!), 'the watch ends with the row').toBe(true);
    } finally { vi.unstubAllGlobals(); document.documentElement.removeAttribute('data-kb-layout'); sheetColumn(); observe.mockRestore(); disconnect.mockRestore(); g.restore(); }
  });

  test('a row that is turned from down to across reads its fade again, with its new direction', () => {
    const g = laidOut();
    /* Both laid as columns, so only the prop says the turned row is across. */
    const column = lay(":root .kb-tabs { flex-direction: column; }");
    try {
      const view = renderTabs({ as: 'nav', list: true, label: 'Sections', direction: 'down', items: LINKS, current: 'past' });
      expect(screen.getByRole('navigation')).toHaveAttribute('data-kb-fade', 'none');
      view.set({ direction: 'across' });
      expect(screen.getByRole('navigation')).toHaveAttribute('data-kb-fade', 'both');
    } finally { column(); g.restore(); }
  });
});

/* The tabs' notes (the glass sounds plan, Task 7). */
describe('Tabs sounds', () => {
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  const world = { path: '/', ...CUE_WORLD };
  test('a tablist press sounds tab.minor with the tab\'s index, by click and by an arrow key', async () => {
    renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current="standings" onSelect={() => {}} />, world);
    heard();
    await userEvent.click(screen.getByRole('tab', { name: 'Past seasons' }));
    await settle();
    expect(heard()).toEqual(['tab.minor:2']);
    screen.getByRole('tab', { name: 'Standings' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    await settle();
    expect(heard()).toEqual(['tab.minor:1']);
  });
  test('a nav link press sounds tab.minor with its index', async () => {
    renderInWorld(<Tabs as="nav" label="Pages" items={LINKS} current="standings" />, world);
    heard();
    await userEvent.click(screen.getByRole('link', { name: 'News' }));
    await settle();
    expect(heard()).toEqual(['tab.minor:1']);
  });
  test('a toggle sounds toggle.on as it comes on and toggle.off as it goes off', async () => {
    function Held() { const [on, setOn] = useState<string | null>(null); return <Tabs as="toggles" label="Filter" items={[{ id: 'mine', label: 'Mine' }]} current={on} onSelect={(id) => setOn((was) => (was === id ? null : id))} />; }
    renderInWorld(<Held />, world);
    heard();
    await userEvent.click(screen.getByRole('button', { name: 'Mine' }));
    await settle();
    expect(heard()).toEqual(['toggle.on']);
    await userEvent.click(screen.getByRole('button', { name: 'Mine' }));
    await settle();
    expect(heard()).toEqual(['toggle.off']);
  });
  test('a disabled tab sounds nothing', async () => {
    renderInWorld(<Tabs as="tablist" label="Season" items={[{ id: 'a', label: 'A' }, { id: 'b', label: 'B', disabled: true }]} current="a" onSelect={() => {}} />, world);
    heard();
    await userEvent.click(screen.getByRole('tab', { name: 'B' }));
    await settle();
    expect(heard()).toEqual([]);
  });
});
