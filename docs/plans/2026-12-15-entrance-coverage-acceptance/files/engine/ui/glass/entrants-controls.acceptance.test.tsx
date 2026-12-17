/**
 * Acceptance (the entrance coverage plan, Task 1): `readEntrants` with a control read by its tag. It holds the added line of
 * the table of roles, the three rules for the elements that line finds (a part held, a control inside another entrant, a
 * control inside a row), every worked row, the cap, and that `entrance(readEntrants(screen))` never throws.
 * Cases named `[holds]` pass before the build: they guard what the glass entrances plan's Task 2 gives and this change leaves
 * as it was (or a rule that, today, comes out the same by another road).
 */
import { afterEach, describe, expect, test } from 'vitest';
import { entrance } from './entrance.ts';
import { MAX_ENTRANTS, readEntrants, type Found } from './entrants.ts';

const mounted: HTMLElement[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

/** A screen holding the markup, mounted in the document (no layout: every box is of no size at the top). */
function screenOf(html: string): HTMLElement {
  const screen = document.createElement('div');
  screen.innerHTML = html;
  document.body.appendChild(screen);
  mounted.push(screen);
  return screen;
}

/** `id role within`, as the spec's worked table writes a result. */
function shape(found: readonly Found[]): string[] {
  return found.map((f) => `${f.el.id} ${f.role} ${f.within}`);
}
const read = (html: string): string[] => shape(readEntrants(screenOf(html), 800));

/** Gives an element a box of its own. */
function box(el: Element, top: number, bottom: number): void {
  (el as HTMLElement).getBoundingClientRect = () =>
    ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
}

describe('the worked table: a control by its tag is an entrant', () => {
  const rows: Array<[string, string, string[]]> = [
    ['a button', '<button id="a"></button>', ['a control -1']],
    ['an a with an href, and an a with none', '<a id="a" href="/x"></a><a id="b"></a>', ['a control -1']],
    [
      'an input, a hidden input, a select, a textarea and a summary',
      '<input id="a"><input id="b" type="hidden"><select id="c"></select><textarea id="d"></textarea><summary id="e"></summary>',
      ['a control -1', 'c control -1', 'd control -1', 'e control -1'],
    ],
    ['a label with an input inside it', '<label id="l"><span></span><input id="i"></label>', ['l control -1']],
    [
      'a label that holds a tab: the label is not an entrant, the input beside the tab is',
      '<label id="l"><span class="kb-glass-tab" id="t"></span><input id="i"></label>',
      ['t tab -1', 'i control -1'],
    ],
    [
      'a pane with a heading and a button',
      '<div class="kb-glass-pane" id="p"><h2 id="h"></h2><button id="b"></button></div>',
      ['p pane -1', 'h heading 0', 'b control 0'],
    ],
    [
      'a choice group with a label and an input in it',
      '<fieldset class="kb-glass-choice" id="g"><label id="l"><input></label></fieldset>',
      ['g group -1', 'l control 0'],
    ],
    [
      'a row that holds a part, with a control in a div in it',
      '<ul><li id="r"><p id="p"></p><div><a id="a" href="/x"></a></div></li></ul>',
      ['r row -1', 'p text 0', 'a control 0'],
    ],
    [
      'a control in the page head',
      '<div class="kb-page-head"><div><button id="b"></button></div></div>',
      ['b control -1'],
    ],
    ['a button that holds a left-out part', '<button id="b"><p id="p" data-kb-enter="none"></p></button>', ['b control -1']],
  ];
  for (const [what, html, result] of rows) {
    test(`reads ${what}`, () => {
      expect(read(html)).toEqual(result);
    });
  }

  test('marks the control in the page head as head, with a within of -1', () => {
    const found = readEntrants(screenOf('<div class="kb-page-head"><div><button id="b"></button></div></div>'), 800);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ role: 'control', within: -1, head: true });
    expect(found[0]!.el.id).toBe('b');
  });

  test('marks a control in a body as not head', () => {
    const found = readEntrants(screenOf('<button id="b"></button>'), 800);
    expect(found[0]).toMatchObject({ role: 'control', within: -1, head: false });
  });
});

describe('the worked table: what reads as before [holds]', () => {
  const rows: Array<[string, string, string[]]> = [
    ['a text with an a in it: the a is not an entrant', '<p id="p">See <a id="a" href="/x"></a></p>', ['p text -1']],
    ['a heading with a button in it', '<h2 id="h"><button id="b"></button></h2>', ['h heading -1']],
    ['a row with only an a in it', '<ul><li id="r"><a id="a" href="/x"></a></li></ul>', ['r row -1']],
    ['a row with words and a button in it', '<ul><li id="r">words <button id="b"></button></li></ul>', ['r row -1']],
    [
      'a table row with a button in a cell: the cell is a text, so the button is not an entrant',
      '<table><tr id="r"><td id="d"><button id="b"></button></td></tr></table>',
      ['r row -1', 'd text 0'],
    ],
    ['a button that is a tab by its class', '<button id="b" class="kb-glass-tab"></button>', ['b tab -1']],
    [
      'a button given the pane role, with a tag in it',
      '<button id="b" data-kb-enter="pane"><span class="kb-glass-tag" id="t"></span></button>',
      ['b pane -1', 't tag 0'],
    ],
    ['a button that is left out by data-kb-enter', '<button id="b" data-kb-enter="none"></button>', []],
    ['a tag with a button in it', '<div class="kb-glass-tag" id="t"><button id="b"></button></div>', ['t tag -1']],
    ['a button that holds a text: the text is the entrant', '<button id="b"><p id="p"></p></button>', ['p text -1']],
  ];
  for (const [what, html, result] of rows) {
    test(`[holds] reads ${what}`, () => {
      expect(read(html)).toEqual(result);
    });
  }

  test('[holds] a pane holding a heading and a text reads as before', () => {
    expect(read('<div class="kb-glass-pane" id="p"><h2 id="h"></h2><p id="t"></p></div>')).toEqual(['p pane -1', 'h heading 0', 't text 0']);
  });

  test('[holds] prose in prose reads as before', () => {
    expect(read('<h2 id="h"><span class="kb-page-head-count" id="c"></span></h2>')).toEqual(['h heading -1']);
    expect(read('<div class="kb-page-head-lead" id="l"><h3 id="h"></h3></div>')).toEqual(['l text -1']);
  });

  test('[holds] a head reads as before', () => {
    const found = readEntrants(
      screenOf('<div class="kb-page-head"><div class="kb-page-head-slab" id="s"></div><div class="kb-page-head-title-text" id="t"></div></div>'),
      800,
    );
    expect(shape(found)).toEqual(['s slab -1', 't title -1']);
    expect(found.map((f) => f.head)).toEqual([true, true]);
  });
});

describe('the added line of the table of roles', () => {
  test('takes a button, an a with an href attribute (even an empty one), an input that is not hidden, a select, a textarea, a label and a summary', () => {
    expect(read('<button id="a"></button><a id="b" href=""></a><input id="c" type="text"><select id="d"></select><textarea id="e"></textarea><label id="f"></label><summary id="g"></summary>')).toEqual([
      'a control -1', 'b control -1', 'c control -1', 'd control -1', 'e control -1', 'f control -1', 'g control -1',
    ]);
  });

  test('takes neither an a without an href nor a hidden input', () => {
    expect(read('<a id="a" name="x"></a><input id="b" type="hidden"><button id="c"></button>')).toEqual(['c control -1']);
  });

  test('[holds] gives an element that fits an earlier line that line\'s role: a pane, a tag, a group, a row', () => {
    expect(read('<a id="a" href="/x" class="kb-glass-pane"></a><button id="b" class="kb-glass-tag"></button><label id="c" class="kb-glass-choice"></label><label id="d" class="kb-glass-stat"></label>')).toEqual([
      'a pane -1', 'b tag -1', 'c group -1', 'd row -1',
    ]);
  });

  test('gives a button the role of its data-kb-enter before its tag', () => {
    expect(read('<button id="a" data-kb-enter="figure"></button><button id="b" data-kb-enter="Pane"></button>')).toEqual(['a figure -1', 'b control -1']);
  });
});

describe('rule 1: a control that holds a part is not an entrant', () => {
  test('holds a part at any depth: the part is the entrant, the control is not', () => {
    expect(read('<button id="b"><div><div><p id="p"></p></div></div></button><a id="a" href="/x"></a>')).toEqual(['p text -1', 'a control -1']);
  });

  test('holds a part by a data-kb-enter with a role, so the part is the entrant', () => {
    expect(read('<a id="a" href="/x"><span data-kb-enter="figure" id="f"></span></a><button id="c"></button>')).toEqual(['f figure -1', 'c control -1']);
  });

  test('holds a part by a nested element that fits a line of the table other than the added one', () => {
    for (const markup of [
      '<span class="kb-glass-tag" id="x"></span>',
      '<span class="kb-pip" id="x"></span>',
      '<span class="kb-glass-tab" id="x"></span>',
      '<h3 id="x"></h3>',
      '<span class="kb-page-head-strip" id="x"></span>',
      '<span class="kb-glass-stat" id="x"></span>',
    ]) {
      const got = read(`<button id="b">${markup}</button><button id="z"></button>`);
      expect(got).toHaveLength(2);
      expect(got[0]!.startsWith('x ')).toBe(true);
      expect(got[1]).toBe('z control -1');
    }
  });

  test('does not count an element with an unknown data-kb-enter as a part', () => {
    expect(read('<button id="b"><span data-kb-enter="bogus"></span></button>')).toEqual(['b control -1']);
  });

  test('does not count a part that is left out, whether by the part or by an element between it and the control', () => {
    const left = [
      '<p hidden></p>',
      '<p data-kb-exiting></p>',
      '<p class="kb-visually-hidden"></p>',
      '<p class="kb-glass-menu"></p>',
      '<p data-kb-enter="none"></p>',
      '<div hidden><p></p></div>',
      '<div data-kb-exiting><p></p></div>',
      '<div class="kb-visually-hidden"><div><p></p></div></div>',
      '<div class="kb-glass-menu"><p></p></div>',
      '<div data-kb-enter="none"><h2></h2></div>',
      '<div><div data-kb-enter="none"><span class="kb-glass-tag"></span></div></div>',
    ];
    for (const inside of left) {
      expect(read(`<button id="b">${inside}</button>`), inside).toEqual(['b control -1']);
    }
  });

  test('[holds] counts a part by its markup and not by its box: a part below the window still makes the control not an entrant', () => {
    // The control is not an entrant, and the part, below the window, is left out as any entrant is: nothing is read.
    const screen = screenOf('<button id="b"><p id="p"></p></button>');
    box(screen.querySelector('#p')!, 2000, 2040);
    expect(shape(readEntrants(screen, 800))).toEqual([]);
  });

  test('does not look at the control\'s own box: a control that is not an entrant is not measured, so a part in the window is still read [holds]', () => {
    const screen = screenOf('<button id="b"><p id="p"></p></button>');
    box(screen.querySelector('#b')!, 2000, 2040);
    expect(shape(readEntrants(screen, 800))).toEqual(['p text -1']);
  });
});

describe('rule 2: a control inside an entrant other than a pane, a group or a row is not an entrant', () => {
  const hosts: Array<[string, string]> = [
    ['slab', '<div class="kb-page-head-slab" id="h">%</div>'],
    ['title', '<div class="kb-page-head-title-text" id="h">%</div>'],
    ['bar', '<div class="kb-glass-tab-bar" id="h">%</div>'],
    ['tab', '<div class="kb-glass-tab" id="h">%</div>'],
    ['tag', '<div class="kb-glass-tag" id="h">%</div>'],
    ['count', '<div class="kb-pip" id="h">%</div>'],
    ['heading', '<h2 id="h">%</h2>'],
    ['text', '<p id="h">%</p>'],
    ['figure', '<div data-kb-enter="figure" id="h">%</div>'],
    ['picture', '<div data-kb-enter="picture" id="h">%</div>'],
    ['control by data-kb-enter', '<div data-kb-enter="control" id="h">%</div>'],
    ['control by the page head strip', '<div class="kb-page-head-strip" id="h">%</div>'],
  ];
  for (const [role, markup] of hosts) {
    test(`[holds] reads a button inside a ${role} as nothing but the ${role}`, () => {
      const got = read(markup.replace('%', '<button id="b"></button>'));
      expect(got).toHaveLength(1);
      expect(got[0]!.startsWith('h ')).toBe(true);
    });
  }

  test('does not make a control by its tag an entrant inside another control by its tag', () => {
    expect(read('<button id="b"><a id="a" href="/x"></a></button>')).toEqual(['b control -1']);
    expect(read('<a id="a" href="/x"><button id="b"></button></a>')).toEqual(['a control -1']);
    expect(read('<label id="l"><input id="i"><select id="s"></select><textarea id="t"></textarea></label>')).toEqual(['l control -1']);
  });

  test('reads a control inside a pane inside a tab as the nearest entrant\'s role decides: a pane makes it an entrant', () => {
    expect(read('<div class="kb-glass-tab" id="t"><div class="kb-glass-pane" id="p"><button id="b"></button></div></div>')).toEqual([
      't tab -1', 'p pane 0', 'b control 1',
    ]);
  });

  test('judges a control by the nearest entrant above it, through elements that are not entrants', () => {
    expect(read('<div class="kb-glass-pane" id="p"><div><div><button id="b"></button></div></div></div>')).toEqual(['p pane -1', 'b control 0']);
    expect(read('<h2 id="h"><div><div><button id="b"></button></div></div></h2>')).toEqual(['h heading -1']);
  });

  test('is an entrant inside a pane, a group or a row that holds a part, with the within of that entrant', () => {
    expect(
      read(
        '<div class="kb-glass-pane" id="p"><button id="a"></button></div>' +
          '<fieldset class="kb-glass-choice" id="g"><button id="b"></button></fieldset>' +
          '<ul><li id="r"><p id="t"></p><button id="c"></button></li></ul>',
      ),
    ).toEqual(['p pane -1', 'a control 0', 'g group -1', 'b control 2', 'r row -1', 't text 4', 'c control 4']);
  });
});

describe('rule 3: a control inside a row that holds no part is not an entrant', () => {
  test('[holds] reads only the row, whatever controls are inside it', () => {
    expect(read('<ul><li id="r"><button id="a"></button><a id="b" href="/x"></a><label id="c"><input></label></li></ul>')).toEqual(['r row -1']);
    expect(read('<div class="kb-glass-stat" id="r"><button id="a"></button></div>')).toEqual(['r row -1']);
  });

  test('reads a control as an entrant once the row holds a part, however deep the part is', () => {
    expect(read('<ul><li id="r"><div><div><p id="p"></p></div></div><button id="b"></button></li></ul>')).toEqual(['r row -1', 'p text 0', 'b control 0']);
    expect(read('<div class="kb-glass-stat" id="r"><span class="kb-glass-tag" id="t"></span><button id="b"></button></div>')).toEqual([
      'r row -1', 't tag 0', 'b control 0',
    ]);
  });

  test('[holds] does not count a left-out part as a part of the row', () => {
    expect(read('<ul><li id="r"><p hidden></p><button id="b"></button></li></ul>')).toEqual(['r row -1']);
    expect(read('<ul><li id="r"><p data-kb-enter="none"></p><button id="b"></button></li></ul>')).toEqual(['r row -1']);
  });

  test('[holds] reads a row with only a button, in a pane, as the row alone', () => {
    expect(read('<div class="kb-glass-pane" id="p"><h2 id="h"></h2><ul><li id="r"><button id="b"></button></li></ul></div>')).toEqual([
      'p pane -1', 'h heading 0', 'r row 0',
    ]);
  });
});

describe('a control by its tag among the other rules', () => {
  test('is read in a head with the head\'s own within of -1, in a pane that is the strip of the head', () => {
    const found = readEntrants(
      screenOf('<div class="kb-page-head"><div class="kb-glass-pane kb-page-head-strip" id="s"><button id="b"></button><a id="a" href="/x"></a></div><p id="t"></p></div>'),
      800,
    );
    expect(shape(found)).toEqual(['s pane -1', 'b control -1', 'a control -1', 't text -1']);
    expect(found.map((f) => f.head)).toEqual([true, true, true, true]);
  });

  test('is measured against the viewport as any entrant is, and what is left out leaves the rest', () => {
    const screen = screenOf('<div class="kb-glass-pane" id="p"><button id="a"></button><button id="b"></button><button id="c"></button></div>');
    box(screen.querySelector('#a')!, 900, 940);
    box(screen.querySelector('#c')!, -60, -10);
    expect(shape(readEntrants(screen, 800))).toEqual(['p pane -1', 'b control 0']);
  });

  test('is not an entrant inside a left-out part, and a control that is left out takes nothing else with it', () => {
    expect(read('<div class="kb-glass-pane" id="p"><div hidden><button id="a"></button></div><button id="b"></button></div>')).toEqual(['p pane -1', 'b control 0']);
  });

  test('keeps the glass entrances plan\'s prose rule for a data-kb-enter control: a text inside it is dropped, and the control is always an entrant [holds]', () => {
    expect(read('<button data-kb-enter="control" id="b"><p id="p"></p></button>')).toEqual(['b control -1']);
    expect(read('<button class="kb-page-head-strip" id="b"><p id="p"></p></button>')).toEqual(['b control -1']);
    expect(read('<h2 id="h"><button data-kb-enter="control" id="b"></button><button id="c"></button></h2>')).toEqual(['h heading -1', 'b control 0']);
  });

  test('changes nothing in the document and gives equal results for equal calls', () => {
    const screen = screenOf(
      '<div class="kb-page-head"><button id="h"></button></div><div class="kb-glass-pane" id="p"><label id="l"><input id="i"></label><ul><li id="r"><p id="t"></p><a id="a" href="/x"></a></li></ul></div>',
    );
    const before = screen.outerHTML;
    const first = shape(readEntrants(screen, 800));
    expect(first).toEqual(['h control -1', 'p pane -1', 'l control 1', 'r row 1', 't text 3', 'a control 3']);
    expect(shape(readEntrants(screen, 800))).toEqual(first);
    expect(screen.outerHTML).toBe(before);
  });
});

describe('the cap', () => {
  test('counts controls: only the first MAX_ENTRANTS are returned', () => {
    const buttons = Array.from({ length: 300 }, (_, i) => `<button id="b${i}"></button>`).join('');
    const found = readEntrants(screenOf(buttons), 800);
    expect(found).toHaveLength(MAX_ENTRANTS);
    expect(found[0]!.el.id).toBe('b0');
    expect(found[MAX_ENTRANTS - 1]!.el.id).toBe(`b${MAX_ENTRANTS - 1}`);
  });

  test('never has a within that names an entrant that was not returned, with controls in rows', () => {
    const rows = Array.from({ length: 300 }, (_, i) => `<li id="r${i}"><p id="t${i}"></p><button id="b${i}"></button></li>`).join('');
    const found = readEntrants(screenOf(`<div class="kb-glass-pane" id="pane"><ul>${rows}</ul></div>`), 800);
    expect(found).toHaveLength(MAX_ENTRANTS);
    expect(found[0]!.el.id).toBe('pane');
    expect(found[1]).toMatchObject({ role: 'row', within: 0 });
    expect(found[2]).toMatchObject({ role: 'text', within: 1 });
    expect(found[3]).toMatchObject({ role: 'control', within: 1 });
    found.forEach((f, i) => {
      expect(f.within).toBeLessThan(i);
      expect(f.within).toBeGreaterThanOrEqual(-1);
    });
  });
});

describe('entrance(readEntrants(screen)) with controls', () => {
  test('does not throw for a page with a head, a pane, a group, a row and controls in them', () => {
    const html = [
      '<div class="kb-page-head"><div class="kb-page-head-slab"></div><div class="kb-page-head-title-text"></div><button></button></div>',
      '<div class="kb-glass-pane"><h2>Mail</h2><button></button><ul><li><p>one</p><a href="/x"></a></li><li><button></button></li></ul>',
      '<fieldset class="kb-glass-choice"><label><input type="radio"></label><label><input type="radio"></label></fieldset></div>',
    ].join('');
    const found = readEntrants(screenOf(html), 800);
    expect(found.filter((f) => f.role === 'control')).toHaveLength(5);
    expect(() => entrance(found)).not.toThrow();
    expect(() => entrance(found, { kind: 'brief' })).not.toThrow();
  });

  test('does not throw for generated markup of any nesting, and reads each control by its tag by the three rules', () => {
    const classes = [
      '', 'kb-glass-pane', 'kb-glass-tab', 'kb-glass-tag', 'kb-pip', 'kb-glass-choice', 'kb-glass-stat', 'kb-page-head', 'kb-page-head-slab',
      'kb-page-head-lead', 'kb-page-head-strip', 'kb-visually-hidden',
    ];
    const tags = ['div', 'p', 'h2', 'li', 'tr', 'td', 'span', 'button', 'a', 'label', 'input', 'select', 'textarea', 'summary', 'button', 'a', 'label'];
    const enters = ['pane', 'group', 'row', 'text', 'control', 'none', 'bogus'];
    const BY_TAG = new Set(['button', 'a', 'input', 'select', 'textarea', 'label', 'summary']);
    let seed = 4242;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let controls = 0;
    for (let round = 0; round < 120; round++) {
      const screen = screenOf('');
      let made = 0;
      const grow = (parent: HTMLElement, depth: number) => {
        const n = Math.floor(rand() * 4);
        for (let i = 0; i < n && made < 90; i++) {
          const el = document.createElement(tags[Math.floor(rand() * tags.length)]!);
          const cls = classes[Math.floor(rand() * classes.length)]!;
          if (cls) el.className = cls;
          if (el.localName === 'a' && rand() < 0.7) el.setAttribute('href', '/x');
          if (rand() < 0.1) el.setAttribute('data-kb-enter', enters[Math.floor(rand() * enters.length)]!);
          parent.appendChild(el);
          made++;
          if (depth < 6) grow(el, depth + 1);
        }
      };
      while (made < 40) grow(screen, 0);
      const found = readEntrants(screen, 800);
      found.forEach((f, i) => {
        expect(f.within).toBeLessThan(i);
        if (f.head) expect(f.within).toBe(-1);
        const byTag =
          f.role === 'control' && BY_TAG.has(f.el.localName) && !f.el.hasAttribute('data-kb-enter') && !f.el.classList.contains('kb-page-head-strip');
        if (!byTag) return;
        controls++;
        if (f.el.localName === 'a') expect(f.el.hasAttribute('href')).toBe(true);
        // A control by its tag holds no part, so nothing is read inside it.
        expect(found.some((g) => g.within === i)).toBe(false);
        // Outside the head, its nearest entrant is a pane, a group or a row, or it has none.
        if (!f.head && f.within >= 0) expect(['pane', 'group', 'row']).toContain(found[f.within]!.role);
      });
      expect(() => entrance(found)).not.toThrow();
      expect(() => entrance(found, { kind: 'brief' })).not.toThrow();
    }
    expect(controls).toBeGreaterThan(30);
  });
});
