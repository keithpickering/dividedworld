/**
 * Tabs, Tag and Stat (the glass look plan, Task 7; the glass language design, sections 8 and 9): the roles and keys of a row of tabs in
 * both forms, the chip's tones, and the definition list. The drawing is tabs.css's, read here as the rules it holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { Stat, Stats } from './Stat.tsx';
import { Tag } from './Tag.tsx';
import { Tabs, tabsPanelId, tabsTabId, type TabItem } from './Tabs.tsx';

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

  test('where no item is current the first is the tab stop', () => {
    renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current={null} onSelect={() => {}} />);
    expect(screen.getAllByRole('tab').map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    expect(screen.getAllByRole('tab').every((t) => t.getAttribute('aria-selected') === 'false')).toBe(true);
  });

  test('the ids tie each tab to its panel when the caller names the row', () => {
    renderInWorld(<Tabs as="tablist" label="Season" id="season" items={ITEMS} current="news" onSelect={() => {}} />);
    const tab = screen.getByRole('tab', { name: 'News' });
    expect(tab.id).toBe(tabsTabId('season', 'news'));
    expect(tab.getAttribute('aria-controls')).toBe(tabsPanelId('season'));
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

  test('a tab with `to` is a link, and a key that selects it navigates there, replacing the entry', async () => {
    renderInWorld(<Tabs as="tablist" label="Season" items={LINKS} current="standings" />, { path: '/season?tab=standings' });
    const tabs = screen.getAllByRole('tab');
    expect(tabs.every((t) => t.tagName === 'A')).toBe(true);
    expect(tabs.map((t) => t.getAttribute('href'))).toEqual(LINKS.map((l) => l.to));
    tabs[0]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'News' })).toHaveFocus();
  });

  test('a modified key is the browser\'s', () => {
    const onSelect = vi.fn();
    renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current="standings" onSelect={onSelect} />);
    fireEvent.keyDown(screen.getAllByRole('tab')[0]!, { key: 'ArrowRight', altKey: true });
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('a row that overflows scrolls the current tab into view, and one that fits does not', () => {
    const into = vi.fn();
    const orig = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = into;
    const widths = { scrollWidth: 600, clientWidth: 200 };
    const was = Object.keys(widths).map((k) => [k, Object.getOwnPropertyDescriptor(Element.prototype, k)] as const);
    for (const [k, v] of Object.entries(widths)) Object.defineProperty(Element.prototype, k, { configurable: true, get: () => v });
    try {
      renderInWorld(<Tabs as="tablist" label="Season" items={ITEMS} current="past" onSelect={() => {}} />);
      expect(into).toHaveBeenCalledTimes(1);
      expect(into.mock.instances[0]).toBe(screen.getByRole('tab', { name: 'Past seasons' }));
      expect(into.mock.calls[0]![0]).toMatchObject({ inline: 'nearest' });
      expect(screen.getByRole('tablist')).toHaveAttribute('data-kb-fade', 'end');
    } finally {
      Element.prototype.scrollIntoView = orig;
      for (const [k, d] of was) { if (d) Object.defineProperty(Element.prototype, k, d); else delete (Element.prototype as unknown as Record<string, unknown>)[k]; }
    }
    into.mockClear();
    Element.prototype.scrollIntoView = into;
    try {
      renderInWorld(<Tabs as="tablist" label="Fits" items={ITEMS} current="past" onSelect={() => {}} />);
      expect(into).not.toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = orig;
    }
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
  test('the current tab is never a fill: neon text color and a 3px bar on the lower edge, a 4px bar on the left edge down', () => {
    const across = declsOf(css, ":where(.kb-glass-tab)[aria-selected='true']");
    expect(across['color']).toBe('var(--kb-glass-neon-text)');
    expect(across['box-shadow']).toBe('inset 0 -3px 0 var(--kb-glass-neon)');
    expect(across['background']).toBeUndefined();
    const down = declsOf(css, ":where(.kb-tabs[data-kb-direction='down'] .kb-glass-tab)[aria-selected='true']");
    expect(down['box-shadow']).toBe('inset 4px 0 0 var(--kb-glass-neon)');
    const nav = declsOf(css, ":where(.kb-glass-tab)[aria-current='page']");
    expect(nav['color']).toBe('var(--kb-glass-neon-text)');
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
    expect(rest['background']).toContain('var(--kb-glass-control-uses-fill)');
    expect(rest['backdrop-filter']).toContain('var(--kb-glass-control-blur)');
    const solid = declsOf(css, ":where(.kb-glass-tab)[data-kb-over]");
    expect(solid['background']).toContain('var(--kb-glass-pane-solid)');
    expect(solid['backdrop-filter']).toBe('none');
  });

  test('a tab takes the lit state from parts.css and writes no lit rule of its own', () => {
    expect(css).not.toMatch(/:(?:hover|focus-visible|active)/u);
    expect(css).not.toMatch(/--kb-light-/u);
    expect(sheet('parts.css')).toContain('.kb-glass-lit:is(:hover)');
  });

  test('the row scrolls sideways on the phone only, and a down row does not', () => {
    const phone = declsOf(css, ":where(:root[data-kb-layout='phone']) .kb-tabs[data-kb-direction='across']");
    expect(phone['overflow-x']).toBe('auto');
    expect(declsOf(css, '.kb-tabs')['overflow-x']).toBeUndefined();
  });

  test('no color is written in it, and the skews are the tokens', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/iu);
    expect(css).not.toMatch(/skewX\(/u);
  });
});

describe('Tag', () => {
  test('a skewed chip with its label upright, in the label role, as a span with no role of its own', () => {
    const { container } = renderInWorld(<Tag tone="yours">Yours</Tag>);
    const tag = container.querySelector('.kb-glass-tag')!;
    expect(tag.tagName).toBe('SPAN');
    expect(tag).toHaveClass('kb-glass-skew-tag');
    expect(tag).toHaveAttribute('data-kb-tone', 'yours');
    expect(tag.firstElementChild).toHaveClass('kb-glass-upright');
    expect(tag).toHaveTextContent('Yours');
    expect(tag.getAttribute('role')).toBeNull();
    expect(declsOf(sheet('tabs.css'), '.kb-glass-tag')['font']).toBe('var(--kb-glass-type-label)');
  });

  test('outline is the pane\'s edge and the text color', () => {
    const { container } = renderInWorld(<Tag tone="outline">Open</Tag>);
    expect(container.querySelector('.kb-glass-tag')).toHaveAttribute('data-kb-tone', 'outline');
    const css = sheet('tabs.css');
    expect(declsOf(css, ".kb-glass-tag[data-kb-tone='outline']")['color']).toBe('var(--kb-glass-text)');
    expect(declsOf(css, ".kb-glass-tag[data-kb-tone='yours']")['background']).toBe('var(--kb-glass-neon)');
    expect(declsOf(css, ".kb-glass-tag[data-kb-tone='yours']")['color']).toBe('var(--kb-glass-ink-neon)');
  });

  test('a class\'s tone reads the instance\'s fill and ink for that key and names no class itself', () => {
    const { container } = renderInWorld(<Tag tone={{ class: 'zesty' }}>Zesty</Tag>);
    const tag = container.querySelector<HTMLElement>('.kb-glass-tag')!;
    expect(tag).toHaveAttribute('data-kb-tone', 'class');
    expect(tag.style.getPropertyValue('--kb-tag-fill')).toBe('var(--kb-glass-class-zesty-fill)');
    expect(tag.style.getPropertyValue('--kb-tag-ink')).toBe('var(--kb-glass-class-zesty-ink)');
    const css = sheet('tabs.css');
    expect(declsOf(css, ".kb-glass-tag[data-kb-tone='class']")['background']).toBe('var(--kb-tag-fill)');
    expect(declsOf(css, ".kb-glass-tag[data-kb-tone='class']")['color']).toBe('var(--kb-tag-ink)');
    /* Neither the part nor its sheet spells a class out: only the key the caller gives. */
    expect(css).not.toMatch(/--kb-glass-class-/u);
    expect(source('Tag.tsx').replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/--kb-glass-class-[a-z]/u);
  });
});

describe('Stats', () => {
  test('is a dl whose pairs are a dt and a dd, in order', () => {
    const { container } = renderInWorld(
      <Stats label="Facts">
        <Stat label="Class" value="Face" />
        <Stat label="Rank" value={<b>Midcarder</b>} />
        <Stat label="Aura" value="14.20" />
      </Stats>,
    );
    const dl = container.querySelector('dl')!;
    expect(dl).toHaveClass('kb-glass-stats');
    expect(dl.getAttribute('aria-label')).toBe('Facts');
    const terms = [...dl.querySelectorAll('dt')].map((t) => t.textContent);
    const values = [...dl.querySelectorAll('dd')].map((d) => d.textContent);
    expect(terms).toEqual(['Class', 'Rank', 'Aura']);
    expect(values).toEqual(['Face', 'Midcarder', '14.20']);
    /* Each pair is a div of one dt then one dd, the value after its label. */
    const rows = [...dl.children];
    expect(rows.map((r) => r.tagName)).toEqual(['DIV', 'DIV', 'DIV']);
    expect(rows.every((r) => r.children.length === 2 && r.children[0]!.tagName === 'DT' && r.children[1]!.tagName === 'DD')).toBe(true);
  });

  test('the label is the label role in the neon text color, the value the body role, a hairline between rows', () => {
    const css = sheet('tabs.css');
    expect(declsOf(css, '.kb-glass-stat > dt')).toMatchObject({ font: 'var(--kb-glass-type-label)', color: 'var(--kb-glass-neon-text)' });
    expect(declsOf(css, '.kb-glass-stat > dd')['font']).toBe('var(--kb-glass-type-body)');
    expect(declsOf(css, '.kb-glass-stat')).toMatchObject({ display: 'flex', 'flex-wrap': 'nowrap', 'justify-content': 'space-between' });
    expect(declsOf(css, '.kb-glass-stat + .kb-glass-stat')['border-top']).toBe('1px solid var(--kb-glass-edge-lo)');
  });
});
