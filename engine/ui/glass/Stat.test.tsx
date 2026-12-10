/**
 * Stats (the glass look plan, Task 7; the glass language design, section 9): the definition list. The drawing is tabs.css's, read here as the rules it holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { screen, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { Stat, Stats } from './Stat.tsx';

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
    expect(declsOf(css, '.kb-glass-stat + .kb-glass-stat')['border-top']).toBe('var(--kb-glass-line-edge) solid var(--kb-glass-edge-lo)');
  });

  test('a list given a name is a group of that name around the dl, since a dl cannot carry a name; one with none has no group', () => {
    const named = renderInWorld(<Stats label="Facts"><Stat label="Class" value="Face" /></Stats>);
    const group = screen.getByRole('group', { name: 'Facts' });
    const dl = group.querySelector('dl')!;
    expect(dl.parentElement).toBe(group);
    expect(dl.hasAttribute('aria-label')).toBe(false);
    expect(within(group).getByText('Face').tagName).toBe('DD');
    named.unmount();
    const bare = renderInWorld(<Stats><Stat label="Class" value="Face" /></Stats>);
    expect(screen.queryByRole('group')).toBeNull();
    expect(bare.container.firstElementChild!.tagName).toBe('DL');
  });

  test('a long label or value wraps inside its own cell and the value stays at the end', () => {
    const css = sheet('tabs.css');
    for (const cell of ['.kb-glass-stat > dt', '.kb-glass-stat > dd']) {
      expect(declsOf(css, cell)['min-width'], cell).toBe('0');
      expect(declsOf(css, cell)['overflow-wrap'], cell).toBe('anywhere');
    }
    expect(declsOf(css, '.kb-glass-stat > dd')['text-align']).toBe('end');
  });
});
