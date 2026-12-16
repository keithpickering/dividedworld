/**
 * readEntrants over the real shared glass parts (the glass entrances plan, Task 2), so a part that renames its class is seen here. The role table,
 * the cuts and the cap are held by the acceptance test over hand-made markup; this holds what the acceptance test leaves to the builder.
 */
import { afterEach, describe, expect, test } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { entrance } from './entrance.ts';
import { MAX_ENTRANTS, readEntrants, type Found } from './entrants.ts';
import { GlassButton } from './Button.tsx';
import { Choice } from './Choice.tsx';
import { GlassLink } from './Link.tsx';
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

/** `id role within` of every entrant, the shape the plan's worked table gives. */
const shape = (found: readonly Found[]): string[] => found.map((f) => `${f.el.id || f.el.localName} ${f.role} ${f.within}`);

describe('the reader knows a control (the entrance coverage plan, Task 1): the real parts', () => {
  test('a GlassButton in a pane is a control inside it, and a GlassLink in a paragraph rides with the paragraph', () => {
    const { container } = renderInWorld(
      <Pane>
        <p>
          See <GlassLink to="/x">here</GlassLink>
        </p>
        <GlassButton onClick={() => {}}>Go</GlassButton>
      </Pane>,
    );
    expect(shape(readEntrants(container, 800))).toEqual(['div pane -1', 'p text 0', 'button control 0']);
  });

  test('a Choice option label wraps a glass tab, so it is no entrant: the radio inside it is a control of the group, and the tab and hint enter', () => {
    const { container } = renderInWorld(
      <Choice label="Pick one" value="a" onChange={() => {}} options={[{ value: 'a', label: 'Alpha', hint: 'The first' }, { value: 'b', label: 'Beta' }]} />,
    );
    const found = readEntrants(container, 800);
    expect(found.some((f) => f.el.localName === 'label')).toBe(false);
    const radios = found.filter((f) => f.el.localName === 'input');
    expect(radios).toHaveLength(2);
    expect(radios.every((f) => f.role === 'control' && f.within === 0)).toBe(true);
    expect(found.filter((f) => f.role === 'tab')).toHaveLength(2);
    expect(found.filter((f) => f.el.classList.contains('kb-glass-choice-hint'))).toMatchObject([{ role: 'text', within: 0 }]);
  });

  test('PageHead actions: a button in its row is a control of the head, within -1, and the strip stays a pane', () => {
    const { container } = renderInWorld(<PageHead title="Plain" lead="x" actions={<GlassButton onClick={() => {}}>Act</GlassButton>} />);
    const found = readEntrants(container, 800);
    expect(found.map((f) => f.role)).toEqual(['slab', 'title', 'text', 'control']);
    expect(found.every((f) => f.head && f.within === -1)).toBe(true);
  });

  test('entrance does not throw on a page of real controls', () => {
    const { container } = renderInWorld(
      <Pane>
        <h2>Settings</h2>
        <GlassButton onClick={() => {}}>Save</GlassButton>
        <GlassLink to="/y">Back</GlassLink>
      </Pane>,
    );
    expect(() => entrance(readEntrants(container, 800))).not.toThrow();
  });
});

describe('the reader knows a control: left to the builder, decided in the plan', () => {
  test('a label with a for and no input inside is a control like any other', () => {
    expect(shape(readEntrants(screenOf('<label id="l" for="x">Name</label>'), 800))).toEqual(['l control -1']);
  });

  test('radio and checkbox inputs are controls', () => {
    expect(shape(readEntrants(screenOf('<input id="r" type="radio"><input id="c" type="checkbox">'), 800))).toEqual(['r control -1', 'c control -1']);
  });

  test('a disabled button is a control', () => {
    expect(shape(readEntrants(screenOf('<button id="b" disabled></button>'), 800))).toEqual(['b control -1']);
  });

  test('whether an element holds a part looks only inside it, never at the element itself', () => {
    // A row's own role is no part of it: a lone link in a row rides with the row, which holds no part. Were the row's own line
    // counted, the row would hold a part and the link would be a control entrant of its own.
    expect(shape(readEntrants(screenOf('<ul><li id="r"><a id="a" href="/x"></a></li></ul>'), 800))).toEqual(['r row -1']);
    const given = screenOf('<div id="r" data-kb-enter="row"><a id="a" href="/x"></a></div>');
    expect(shape(readEntrants(given, 800))).toEqual(['r row -1']);
    // A part inside it does count, at any depth.
    const deep = screenOf('<ul><li id="r"><span><a id="a" href="/x"></a><i data-kb-enter="tag" id="t"></i></span></li></ul>');
    expect(shape(readEntrants(deep, 800))).toEqual(['r row -1', 'a control 0', 't tag 0']);
  });

  test('whether an element holds a part is answered once per element in a read, however many controls ask', () => {
    const k = 300;
    const links = Array.from({ length: k }, (_, i) => `<a href="/${i}"></a>`).join('');
    const screen = screenOf(`<ul><li id="r">${links}</li></ul>`);
    const elements = screen.querySelectorAll('*').length;
    const real = Element.prototype.getAttribute;
    let calls = 0;
    Element.prototype.getAttribute = function (this: Element, name: string): string | null {
      calls += 1;
      return real.call(this, name);
    };
    let found: Found[];
    try {
      found = readEntrants(screen, 800);
    } finally {
      Element.prototype.getAttribute = real;
    }
    // Every link rides with the row, which holds no part: one entrant.
    expect(shape(found)).toEqual(['r row -1']);
    expect(calls).toBeLessThan(elements * 10);
  });

  test('a control below the viewport is left out, and takes nothing with it but what is inside it', () => {
    const screen = screenOf('<button id="b"><span id="s" data-kb-enter="tag"></span></button><button id="c"></button>');
    box(screen.querySelector('#b')!, 900, 920);
    // b holds a part, so it is no entrant and is not measured: the tag inside is measured by itself, here in the window.
    box(screen.querySelector('#s')!, 10, 20);
    box(screen.querySelector('#c')!, 900, 920);
    expect(shape(readEntrants(screen, 800))).toEqual(['s tag -1']);
  });

  test('a control entrant below the viewport is left out with what is inside it', () => {
    const screen = screenOf('<button id="b"><span id="s"></span></button><button id="c"></button>');
    box(screen.querySelector('#b')!, 900, 920);
    box(screen.querySelector('#c')!, 10, 20);
    expect(shape(readEntrants(screen, 800))).toEqual(['c control -1']);
  });

  test('an input type is compared without regard to case', () => {
    expect(shape(readEntrants(screenOf('<input id="a" type="HIDDEN"><input id="b" type="Text">'), 800))).toEqual(['b control -1']);
  });

  test('an a with an href but nothing else, inside a row that holds a part, is a control of the row', () => {
    expect(shape(readEntrants(screenOf('<ul><li id="r"><p id="p"></p><a id="a" href="/x"></a></li></ul>'), 800))).toEqual(['r row -1', 'p text 0', 'a control 0']);
  });

  test('a control inside a control with nothing else in it is one entrant', () => {
    expect(shape(readEntrants(screenOf('<label id="l"><button id="b"></button></label>'), 800))).toEqual(['l control -1']);
  });
});
