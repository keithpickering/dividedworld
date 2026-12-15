/**
 * readEntrants over the real shared glass parts (the glass entrances plan, Task 2), so a part that renames its class is seen here. The role table,
 * the cuts and the cap are held by the acceptance test over hand-made markup; this holds what the acceptance test leaves to the builder.
 */
import { afterEach, describe, expect, test } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { entrance } from './entrance.ts';
import { MAX_ENTRANTS, readEntrants, type Found } from './entrants.ts';
import { Choice } from './Choice.tsx';
import { PageHead } from './PageHead.tsx';
import { Pane } from './Pane.tsx';
import { Stat, Stats } from './Stat.tsx';
import { Tabs } from './Tabs.tsx';
import { Tag } from './Tag.tsx';

const mounted: HTMLElement[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

/** A screen holding raw markup, mounted in the document. */
function screenOf(html: string): HTMLElement {
  const screen = document.createElement('div');
  screen.innerHTML = html;
  document.body.appendChild(screen);
  mounted.push(screen);
  return screen;
}
const ids = (found: readonly Found[]): string[] => found.map((f) => f.el.id);
const classOf = (f: Found): string => f.el.className;
function box(el: Element, top: number, bottom: number): void {
  (el as HTMLElement).getBoundingClientRect = () => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
}

describe('the real parts', () => {
  test('PageHead: the slab, its title, the strip (a pane) with its eyebrow and count, the tabs, the lead are all head entrants', () => {
    const { container } = renderInWorld(
      <PageHead
        title="Inbox"
        eyebrow="Mail"
        count="3 new"
        lead="Here is the mail."
        tabs={<Tabs as="tablist" label="Boxes" id="t" items={[{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]} current="a" />}
      />,
    );
    const found = readEntrants(container, 800);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((f) => f.head && f.within === -1)).toBe(true);
    const roles = found.map((f) => f.role);
    expect(roles[0]).toBe('slab');
    expect(roles).toContain('title');
    // The strip is drawn by Pane, so it carries kb-glass-pane, which the table reads before .kb-page-head-strip: it is a pane, never a control.
    const strip = found.find((f) => f.el.classList.contains('kb-page-head-strip'))!;
    expect(strip.role).toBe('pane');
    expect(roles).not.toContain('control');
    expect(roles.filter((r) => r === 'tab')).toHaveLength(2);
    expect(roles).toContain('bar');
    const text = found.filter((f) => f.role === 'text').map(classOf);
    expect(text.some((c) => c.includes('kb-page-head-lead'))).toBe(true);
    // The eyebrow and the count are text inside the strip, a pane, so they are entrants (still head, within -1).
    expect(text.some((c) => c.includes('kb-page-head-eyebrow'))).toBe(true);
    expect(text.some((c) => c.includes('kb-page-head-count'))).toBe(true);
    // The h1 is no entrant (it is none of the table's), and the title is read inside it.
    expect(found.some((f) => f.el.tagName === 'H1')).toBe(false);
  });

  test('PageHead without a strip has no control, and its entrants are in document order', () => {
    const { container } = renderInWorld(<PageHead title="Plain" lead="x" />);
    const found = readEntrants(container, 800);
    expect(found.map((f) => f.role)).toEqual(['slab', 'title', 'text']);
  });

  test('Pane holds its words and rows by index, and a Stats list gives rows of text', () => {
    const { container } = renderInWorld(
      <Pane>
        <h2>Numbers</h2>
        <Stats>
          <Stat label="Aura" value="12" />
          <Stat label="Posts" value="4" />
        </Stats>
      </Pane>,
    );
    const found = readEntrants(container, 800);
    expect(found.map((f) => [f.role, f.within])).toEqual([
      ['pane', -1],
      ['heading', 0],
      ['row', 0],
      ['text', 2],
      ['text', 2],
      ['row', 0],
      ['text', 5],
      ['text', 5],
    ]);
    expect(found.every((f) => !f.head)).toBe(true);
  });

  test('Choice is a group, its hint is text, and its option labels (spans in labels) are not entrants', () => {
    const { container } = renderInWorld(
      <Choice label="Pick one" value="a" onChange={() => {}} options={[{ value: 'a', label: 'Alpha', hint: 'The first' }, { value: 'b', label: 'Beta' }]} />,
    );
    const found = readEntrants(container, 800);
    expect(found[0]!.role).toBe('group');
    const hints = found.filter((f) => f.el.classList.contains('kb-glass-choice-hint'));
    expect(hints).toHaveLength(1);
    expect(hints[0]).toMatchObject({ role: 'text', within: 0 });
  });

  test('Tag is a tag, and sits inside a row by index', () => {
    const { container } = renderInWorld(
      <ul>
        <li>
          <Tag tone="yours">Yours</Tag>
        </li>
      </ul>,
    );
    const found = readEntrants(container, 800);
    expect(found.map((f) => [f.role, f.within])).toEqual([['row', -1], ['tag', 0]]);
  });

  test('a rendered page reads without changing the document, and entrance does not throw on it', () => {
    const { container } = renderInWorld(
      <div>
        <PageHead title="Page" eyebrow="e" count="2" lead="l" />
        <Pane>
          <Stats>
            <Stat label="a" value="b" />
          </Stats>
          <Tag tone="outline">t</Tag>
        </Pane>
      </div>,
    );
    const before = document.body.outerHTML;
    const found = readEntrants(container, 800);
    expect(document.body.outerHTML).toBe(before);
    expect(() => entrance(found)).not.toThrow();
  });
});

describe('left to the builder, decided in the plan', () => {
  test('the siblings left out after a row below the window are every later sibling element, whatever its role', () => {
    const screen = screenOf('<div><li id="a"></li><li id="b"></li><div id="c"></div><p id="d"></p><h2 id="e"></h2><span id="f" class="kb-glass-tag"></span></div>');
    box(screen.querySelector('#b')!, 900, 950);
    expect(ids(readEntrants(screen, 800))).toEqual(['a']);
  });

  test('a later sibling that holds no role but holds entrants is cut too', () => {
    const screen = screenOf('<div><li id="a"></li><li id="b"></li><section><p id="deep"></p></section></div>');
    box(screen.querySelector('#b')!, 900, 950);
    expect(ids(readEntrants(screen, 800))).toEqual(['a']);
  });

  test('a data-kb-enter value is matched exactly: Pane, a trailing space and upper case are not roles', () => {
    for (const value of ['Pane', 'pane ', ' pane', 'PANE', 'pane pane']) {
      const screen = screenOf(`<div id="x" data-kb-enter="${value}"><p id="in"></p></div>`);
      expect(ids(readEntrants(screen, 800))).toEqual(['in']);
    }
  });

  test('an entrant cut by the cap takes nothing else with it: nothing after it is read, and nothing before it is lost', () => {
    const items = Array.from({ length: MAX_ENTRANTS + 20 }, (_, i) => `<p id="p${i}"><span class="kb-glass-tag" id="g${i}"></span></p>`).join('');
    const found = readEntrants(screenOf(items), 800);
    expect(found).toHaveLength(MAX_ENTRANTS);
    expect(found[MAX_ENTRANTS - 1]!.el.id).toBe(`g${MAX_ENTRANTS / 2 - 1}`);
    found.forEach((f, i) => expect(f.within).toBeLessThan(i));
    expect(() => entrance(found)).not.toThrow();
  });

  test('a cut on the cap leaves the later siblings out even when they hold no role', () => {
    const paras = Array.from({ length: MAX_ENTRANTS }, (_, i) => `<p id="p${i}"></p>`).join('');
    const found = readEntrants(screenOf(`${paras}<div><section><h2 id="late"></h2></section></div>`), 800);
    expect(found).toHaveLength(MAX_ENTRANTS);
    expect(ids(found)).not.toContain('late');
  });

  test('an empty screen has no entrants', () => {
    expect(readEntrants(screenOf(''), 800)).toEqual([]);
  });

  test('the default viewport is measured against: a child below the window height is left out', () => {
    const screen = screenOf('<p id="a"></p><p id="b"></p>');
    box(screen.querySelector('#b')!, window.innerHeight + 1, window.innerHeight + 50);
    expect(ids(readEntrants(screen))).toEqual(['a']);
  });
});
