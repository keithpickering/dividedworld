/**
 * Acceptance (the glass entrances plan, Task 2): `readEntrants`, which reads a screen's DOM into the list `entrance`
 * takes. It holds the role table, what is left out (and what is never measured), prose in prose, head and within,
 * the cap, the viewport default, and that `entrance(readEntrants(screen))` never throws.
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

function shape(found: readonly Found[]): Array<[string, string, number, boolean]> {
  return found.map((f) => [f.el.id, f.role, f.within, f.head]);
}
const ids = (found: readonly Found[]): string[] => found.map((f) => f.el.id);

/** Gives an element a box of its own. */
function box(el: Element, top: number, bottom: number): void {
  (el as HTMLElement).getBoundingClientRect = () =>
    ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
}

describe('the role of an element', () => {
  // [what the element is, markup with the element at id "x", the role]
  const rows: Array<[string, string, string]> = [
    ['.kb-page-head-slab', '<div id="x" class="kb-page-head-slab"></div>', 'slab'],
    ['.kb-page-head-title-text', '<div id="x" class="kb-page-head-title-text"></div>', 'title'],
    ['.kb-glass-tab-bar', '<div id="x" class="kb-glass-tab-bar"></div>', 'bar'],
    ['.kb-glass-tab', '<div id="x" class="kb-glass-tab"></div>', 'tab'],
    ['.kb-glass-tag', '<span id="x" class="kb-glass-tag"></span>', 'tag'],
    ['.kb-pip', '<span id="x" class="kb-pip"></span>', 'count'],
    ['.kb-orb', '<span id="x" class="kb-orb"></span>', 'count'],
    ['.kb-glass-pane', '<div id="x" class="kb-glass-pane"></div>', 'pane'],
    ['.kb-glass-choice', '<div id="x" class="kb-glass-choice"></div>', 'group'],
    ['.kb-glass-stat', '<div id="x" class="kb-glass-stat"></div>', 'row'],
    ['tr', '<table><tbody><tr id="x"></tr></tbody></table>', 'row'],
    ['li', '<ul><li id="x"></li></ul>', 'row'],
    ['h2', '<h2 id="x"></h2>', 'heading'],
    ['h3', '<h3 id="x"></h3>', 'heading'],
    ['h4', '<h4 id="x"></h4>', 'heading'],
    ['p', '<p id="x"></p>', 'text'],
    ['dt', '<dl><dt id="x"></dt></dl>', 'text'],
    ['dd', '<dl><dd id="x"></dd></dl>', 'text'],
    ['th', '<table><tbody><tr><th id="x"></th></tr></tbody></table>', 'text'],
    ['td', '<table><tbody><tr><td id="x"></td></tr></tbody></table>', 'text'],
    ['legend', '<fieldset><legend id="x"></legend></fieldset>', 'text'],
    ['.kb-page-head-lead', '<span id="x" class="kb-page-head-lead"></span>', 'text'],
    ['.kb-page-head-eyebrow', '<span id="x" class="kb-page-head-eyebrow"></span>', 'text'],
    ['.kb-page-head-count', '<span id="x" class="kb-page-head-count"></span>', 'text'],
    ['.kb-glass-choice-hint', '<span id="x" class="kb-glass-choice-hint"></span>', 'text'],
    ['.kb-page-head-strip', '<div id="x" class="kb-page-head-strip"></div>', 'control'],
  ];
  for (const [what, html, role] of rows) {
    test(`${what} is a ${role}`, () => {
      const found = readEntrants(screenOf(html), 800);
      const x = found.find((f) => f.el.id === 'x');
      expect(x?.role).toBe(role);
    });
  }

  for (const role of ['slab', 'title', 'pane', 'group', 'row', 'heading', 'text', 'tab', 'bar', 'tag', 'figure', 'count', 'picture', 'control']) {
    test(`data-kb-enter="${role}" makes any element a ${role}`, () => {
      const found = readEntrants(screenOf(`<div id="x" data-kb-enter="${role}"></div>`), 800);
      expect(shape(found)).toEqual([['x', role, -1, false]]);
    });
  }

  test('data-kb-enter comes before every class and tag', () => {
    expect(shape(readEntrants(screenOf('<h2 id="x" data-kb-enter="count"></h2>'), 800))).toEqual([['x', 'count', -1, false]]);
    expect(shape(readEntrants(screenOf('<div id="x" class="kb-glass-pane" data-kb-enter="tag"></div>'), 800))).toEqual([['x', 'tag', -1, false]]);
    expect(shape(readEntrants(screenOf('<li id="x" data-kb-enter="figure"></li>'), 800))).toEqual([['x', 'figure', -1, false]]);
  });

  test('the first row of the table that fits wins', () => {
    const role = (html: string) => readEntrants(screenOf(html), 800).find((f) => f.el.id === 'x')?.role;
    expect(role('<div id="x" class="kb-page-head-slab kb-page-head-title-text"></div>')).toBe('slab');
    expect(role('<div id="x" class="kb-page-head-title-text kb-glass-tab-bar"></div>')).toBe('title');
    expect(role('<div id="x" class="kb-glass-tab kb-glass-tab-bar"></div>')).toBe('bar');
    expect(role('<div id="x" class="kb-glass-tab kb-glass-tag"></div>')).toBe('tab');
    expect(role('<div id="x" class="kb-glass-tag kb-glass-pane"></div>')).toBe('tag');
    expect(role('<div id="x" class="kb-pip kb-glass-pane"></div>')).toBe('count');
    expect(role('<div id="x" class="kb-glass-pane kb-glass-choice"></div>')).toBe('pane');
    expect(role('<div id="x" class="kb-glass-choice kb-glass-stat"></div>')).toBe('group');
    expect(role('<h2 id="x" class="kb-glass-pane"></h2>')).toBe('pane');
    expect(role('<h2 id="x" class="kb-glass-stat"></h2>')).toBe('row');
    expect(role('<p id="x" class="kb-glass-stat"></p>')).toBe('row');
    expect(role('<p id="x" class="kb-glass-choice"></p>')).toBe('group');
    expect(role('<h3 id="x" class="kb-page-head-lead"></h3>')).toBe('heading');
    expect(role('<p id="x" class="kb-page-head-strip"></p>')).toBe('text');
    expect(role('<li id="x" class="kb-glass-tag"></li>')).toBe('tag');
  });

  test('an element that fits none is not an entrant, and what is inside it is still read', () => {
    const found = readEntrants(screenOf('<div id="a"><section id="b"><p id="p"></p><span class="kb-glass-tag" id="g"></span></section></div>'), 800);
    expect(shape(found)).toEqual([['p', 'text', -1, false], ['g', 'tag', -1, false]]);
  });

  test('a data-kb-enter whose value is neither a role nor none is ignored', () => {
    expect(shape(readEntrants(screenOf('<div id="x" data-kb-enter="bogus"><p id="in"></p></div>'), 800))).toEqual([['in', 'text', -1, false]]);
    expect(shape(readEntrants(screenOf('<p id="x" data-kb-enter="bogus"></p>'), 800))).toEqual([['x', 'text', -1, false]]);
    expect(shape(readEntrants(screenOf('<div id="x" class="kb-glass-pane" data-kb-enter=""></div>'), 800))).toEqual([['x', 'pane', -1, false]]);
  });

  test('the screen itself is never read, only what is inside it', () => {
    const screen = screenOf('<p id="in"></p>');
    screen.className = 'kb-glass-pane';
    screen.setAttribute('data-kb-enter', 'pane');
    screen.id = 'screen';
    expect(ids(readEntrants(screen, 800))).toEqual(['in']);
  });

  test('the result holds the elements themselves, in document order', () => {
    const screen = screenOf('<div id="a" class="kb-glass-pane"><h2 id="b"></h2><p id="c"></p></div><p id="d"></p>');
    const found = readEntrants(screen, 800);
    expect(ids(found)).toEqual(['a', 'b', 'c', 'd']);
    found.forEach((f) => expect(f.el).toBe(screen.querySelector(`#${f.el.id}`)));
  });

  test('reading changes nothing in the document', () => {
    const screen = screenOf(
      '<div class="kb-page-head" id="hd"><div class="kb-page-head-slab"><p>x</p></div></div><ul><li id="r1"><p>a</p></li><li id="r2" hidden></li></ul><div data-kb-enter="none"><p>z</p></div>',
    );
    const before = document.body.outerHTML;
    const found = readEntrants(screen, 800);
    expect(found.length).toBeGreaterThan(0);
    expect(document.body.outerHTML).toBe(before);
  });
});

describe('what is left out, with everything inside it', () => {
  const variants: Array<[string, string]> = [
    ['data-kb-enter="none"', 'data-kb-enter="none"'],
    ['the hidden attribute', 'hidden'],
    ['data-kb-exiting', 'data-kb-exiting'],
    ['data-kb-exiting set to a value', 'data-kb-exiting="true"'],
    ['the class kb-visually-hidden', 'class="kb-visually-hidden"'],
    ['the class kb-glass-menu', 'class="kb-glass-menu"'],
  ];
  for (const [what, attr] of variants) {
    test(`${what} leaves out an element with no role and what is inside it`, () => {
      const found = readEntrants(screenOf(`<p id="before"></p><div id="x" ${attr}><p id="in"><span class="kb-glass-tag" id="deep"></span></p></div><p id="after"></p>`), 800);
      expect(ids(found)).toEqual(['before', 'after']);
    });
    test(`${what} leaves out an element that has a role and what is inside it`, () => {
      const found = readEntrants(screenOf(`<p id="before"></p><h2 id="x" ${attr}><span class="kb-glass-tag" id="deep"></span></h2><p id="after"></p>`), 800);
      expect(ids(found)).toEqual(['before', 'after']);
    });
  }
  test('an element that is not left out but holds a class of its own still reads', () => {
    expect(ids(readEntrants(screenOf('<p id="a" class="menu hidden visually-hidden"></p>'), 800))).toEqual(['a']);
  });
});

describe('the viewport', () => {
  test('an element with a role whose box starts below the viewport is left out with what is inside it', () => {
    const screen = screenOf('<p id="keep"></p><div id="pn" class="kb-glass-pane"><p id="in"></p></div>');
    box(screen.querySelector('#pn')!, 900, 950);
    expect(ids(readEntrants(screen, 800))).toEqual(['keep']);
  });

  test('a box that starts exactly at the viewport is in the window', () => {
    const screen = screenOf('<p id="a"></p>');
    box(screen.querySelector('#a')!, 800, 850);
    expect(ids(readEntrants(screen, 800))).toEqual(['a']);
    box(screen.querySelector('#a')!, 801, 850);
    expect(ids(readEntrants(screen, 800))).toEqual([]);
  });

  test('a box that ends above the window is left out and one that ends at 0 is in', () => {
    const screen = screenOf('<p id="a"></p><p id="b"></p><p id="c"></p>');
    box(screen.querySelector('#a')!, -50, -1);
    box(screen.querySelector('#b')!, -50, 0);
    expect(ids(readEntrants(screen, 800))).toEqual(['b', 'c']);
  });

  test('a box of no size at the top (a page without layout) is in the window', () => {
    expect(ids(readEntrants(screenOf('<p id="a"></p><div class="kb-glass-pane" id="b"><p id="c"></p></div>'), 800))).toEqual(['a', 'b', 'c']);
  });

  test('an element with no role is not measured, so an off-window box on it leaves its entrants in', () => {
    const screen = screenOf('<div id="wrap"><p id="in"></p></div>');
    box(screen.querySelector('#wrap')!, 5000, 6000);
    expect(ids(readEntrants(screen, 800))).toEqual(['in']);
  });

  test('a child with its own off-window box is left out and its siblings stay', () => {
    const screen = screenOf('<div class="kb-glass-pane" id="pn"><p id="a"></p><p id="b"></p><p id="c"></p></div>');
    box(screen.querySelector('#b')!, 2000, 2050);
    expect(ids(readEntrants(screen, 800))).toEqual(['pn', 'a', 'c']);
  });

  test('the viewport defaults to the height of the window', () => {
    const before = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 500 });
    try {
      const screen = screenOf('<p id="a"></p><p id="b"></p>');
      box(screen.querySelector('#a')!, 400, 450);
      box(screen.querySelector('#b')!, 600, 650);
      expect(ids(readEntrants(screen))).toEqual(['a']);
      expect(ids(readEntrants(screen, 700))).toEqual(['a', 'b']);
    } finally {
      Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: before });
    }
  });
});

describe('the later siblings of a row below the viewport', () => {
  test('are left out without being measured, with what is inside them, whatever their own boxes', () => {
    const screen = screenOf('<ul><li id="a"><p id="a1"></p></li><li id="b"></li><li id="c"><p id="c1"></p></li><li id="d"></li></ul>');
    const measured: string[] = [];
    for (const id of ['c', 'c1', 'd']) {
      const el = screen.querySelector(`#${id}`) as HTMLElement;
      el.getBoundingClientRect = () => {
        measured.push(id);
        return { top: 0, bottom: 10, left: 0, right: 0, width: 0, height: 10, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      };
    }
    box(screen.querySelector('#b')!, 900, 950);
    expect(ids(readEntrants(screen, 800))).toEqual(['a', 'a1']);
    expect(measured).toEqual([]);
  });

  test('a row that is in the window leaves its later siblings to their own boxes', () => {
    const screen = screenOf('<ul><li id="a"></li><li id="b"></li><li id="c"></li></ul>');
    box(screen.querySelector('#b')!, 100, 150);
    box(screen.querySelector('#c')!, 5000, 5050);
    expect(ids(readEntrants(screen, 800))).toEqual(['a', 'b']);
  });

  test('a row above the window does not leave out its later siblings', () => {
    const screen = screenOf('<ul><li id="a"></li><li id="b"></li><li id="c"></li></ul>');
    box(screen.querySelector('#a')!, -200, -100);
    expect(ids(readEntrants(screen, 800))).toEqual(['b', 'c']);
  });

  test('an element that is not a row below the viewport leaves its later siblings in', () => {
    const screen = screenOf('<p id="a"></p><p id="b"></p><p id="c"></p>');
    box(screen.querySelector('#a')!, 900, 950);
    expect(ids(readEntrants(screen, 800))).toEqual(['b', 'c']);
  });

  test('also holds for table rows and stat rows', () => {
    const table = screenOf('<table><tbody><tr id="a"><td id="a1"></td></tr><tr id="b"><td id="b1"></td></tr><tr id="c"><td id="c1"></td></tr></tbody></table>');
    box(table.querySelector('#b')!, 900, 950);
    expect(ids(readEntrants(table, 800))).toEqual(['a', 'a1']);
    const stats = screenOf('<div><div class="kb-glass-stat" id="a"></div><div class="kb-glass-stat" id="b"></div><div class="kb-glass-stat" id="c"></div></div>');
    box(stats.querySelector('#b')!, 900, 950);
    expect(ids(readEntrants(stats, 800))).toEqual(['a']);
  });

  test('only the siblings are cut: what follows the row\'s parent is read as usual', () => {
    const screen = screenOf('<div class="kb-glass-pane" id="pn"><ul><li id="a"></li><li id="b"></li><li id="c"></li></ul><p id="after"></p></div>');
    box(screen.querySelector('#b')!, 900, 950);
    expect(ids(readEntrants(screen, 800))).toEqual(['pn', 'a', 'after']);
  });
});

describe('prose in prose', () => {
  test('a heading or text inside a heading is not an entrant', () => {
    expect(shape(readEntrants(screenOf('<h2 id="h"><p id="p">x</p></h2>'), 800))).toEqual([['h', 'heading', -1, false]]);
    expect(shape(readEntrants(screenOf('<h2 id="h"><span class="kb-page-head-lead" id="l"></span></h2>'), 800))).toEqual([['h', 'heading', -1, false]]);
  });

  test('a heading or text inside text is not an entrant', () => {
    expect(ids(readEntrants(screenOf('<dl><dd id="d"><h3 id="h"></h3><p id="p"></p></dd></dl>'), 800))).toEqual(['d']);
  });

  test('inside a tab or a control it is not an entrant', () => {
    expect(ids(readEntrants(screenOf('<div class="kb-glass-tab" id="t"><p id="p"></p><h4 id="h"></h4></div>'), 800))).toEqual(['t']);
    expect(ids(readEntrants(screenOf('<div class="kb-page-head-strip" id="c"><p id="p"></p></div>'), 800))).toEqual(['c']);
  });

  test('the nearest ancestor that is an entrant is the one that counts, through elements that are not', () => {
    expect(ids(readEntrants(screenOf('<dl><dd id="d"><div><section><h3 id="h"></h3></section></div></dd></dl>'), 800))).toEqual(['d']);
  });

  test('a dropped prose element does not stand in as the nearest entrant: the one above it still counts', () => {
    // The lead is dropped (inside the heading); the span of prose inside the lead is dropped too, as the heading is the nearest entrant.
    expect(ids(readEntrants(screenOf('<h2 id="h"><i class="kb-page-head-lead" id="l"><b class="kb-page-head-count" id="c"></b></i></h2>'), 800))).toEqual(['h']);
  });

  test('what is inside a dropped prose element is still read, and within names the entrant above it', () => {
    const found = readEntrants(screenOf('<div class="kb-glass-pane" id="pn"><p id="p1"><em><b class="kb-page-head-count" id="l"><i class="kb-glass-tag" id="g"></i></b></em></p></div>'), 800);
    expect(shape(found)).toEqual([['pn', 'pane', -1, false], ['p1', 'text', 0, false], ['g', 'tag', 1, false]]);
  });

  test('inside a row or a pane, text is an entrant', () => {
    const found = readEntrants(screenOf('<dl><dd id="d"><ul><li id="li"><p id="p"></p></li></ul></dd></dl>'), 800);
    expect(shape(found)).toEqual([['d', 'text', -1, false], ['li', 'row', 0, false], ['p', 'text', 1, false]]);
  });

  test('a tag or a count inside text or a tab is an entrant', () => {
    const found = readEntrants(screenOf('<p id="p"><span class="kb-glass-tag" id="g"></span></p><div class="kb-glass-tab" id="t"><span class="kb-pip" id="c"></span></div>'), 800);
    expect(shape(found)).toEqual([['p', 'text', -1, false], ['g', 'tag', 0, false], ['t', 'tab', -1, false], ['c', 'count', 2, false]]);
  });

  test('an element given its role by data-kb-enter is always an entrant', () => {
    expect(shape(readEntrants(screenOf('<p id="p"><span id="s" data-kb-enter="text"></span></p>'), 800))).toEqual([['p', 'text', -1, false], ['s', 'text', 0, false]]);
    expect(shape(readEntrants(screenOf('<h2 id="h"><span id="s" data-kb-enter="heading"></span></h2>'), 800))).toEqual([['h', 'heading', -1, false], ['s', 'heading', 0, false]]);
  });

  test('prose inside an element that data-kb-enter made text is dropped', () => {
    expect(ids(readEntrants(screenOf('<div id="d" data-kb-enter="text"><p id="p"></p></div>'), 800))).toEqual(['d']);
  });
});

describe('head and within', () => {
  test('an entrant inside .kb-page-head is head and within -1, however deep, and the rest hold within by index', () => {
    const html = [
      '<div class="kb-page-head" id="hd">',
      '<div class="kb-page-head-slab" id="slab"><p id="sp"></p></div>',
      '<div class="kb-page-head-title-text" id="title"></div>',
      '<p class="kb-page-head-lead" id="lead"></p>',
      '<div class="kb-glass-tab-bar" id="bar"><button class="kb-glass-tab" id="tab1"></button></div>',
      '<div class="kb-page-head-strip" id="strip"><p id="in-strip"></p></div>',
      '</div>',
      '<div class="kb-glass-pane" id="pane"><p id="bp"></p></div>',
    ].join('');
    expect(shape(readEntrants(screenOf(html), 800))).toEqual([
      ['slab', 'slab', -1, true],
      ['sp', 'text', -1, true], // inside the slab, yet a head entrant: within -1
      ['title', 'title', -1, true],
      ['lead', 'text', -1, true],
      ['bar', 'bar', -1, true],
      ['tab1', 'tab', -1, true],
      ['strip', 'control', -1, true],
      ['pane', 'pane', -1, false],
      ['bp', 'text', 7, false],
    ]);
  });

  test('within is the index in the result of the nearest ancestor that is an entrant, or -1', () => {
    const html =
      '<h2 id="top"></h2><div class="kb-glass-pane" id="pane"><h2 id="h"></h2><ul><li id="r1"><p id="p1"></p></li><li id="r2"></li></ul></div><p id="last"></p>';
    expect(shape(readEntrants(screenOf(html), 800))).toEqual([
      ['top', 'heading', -1, false],
      ['pane', 'pane', -1, false],
      ['h', 'heading', 1, false],
      ['r1', 'row', 1, false], // the list is no entrant, so the pane is the nearest one
      ['p1', 'text', 3, false],
      ['r2', 'row', 1, false],
      ['last', 'text', -1, false],
    ]);
  });

  test('an index counts what was returned: left-out elements and dropped prose take none', () => {
    const html =
      '<p id="gone" hidden></p><h2 id="h"><p id="dropped"></p></h2><div class="kb-glass-pane" id="pane"><p id="x" hidden></p><p id="y"></p></div>';
    expect(shape(readEntrants(screenOf(html), 800))).toEqual([
      ['h', 'heading', -1, false],
      ['pane', 'pane', -1, false],
      ['y', 'text', 1, false],
    ]);
  });

  test('a head is a head by its container only: .kb-page-head elements are not entrants themselves', () => {
    expect(ids(readEntrants(screenOf('<div class="kb-page-head" id="hd"><span id="plain"></span></div><p id="after"></p>'), 800))).toEqual(['after']);
  });
});

describe('the cap', () => {
  test('MAX_ENTRANTS is 240', () => {
    expect(MAX_ENTRANTS).toBe(240);
  });

  test('exactly 240 entrants are all returned and 241 are cut to the first 240', () => {
    const paras = (n: number) => Array.from({ length: n }, (_, i) => `<p id="p${i}"></p>`).join('');
    expect(readEntrants(screenOf(paras(240)), 800)).toHaveLength(240);
    const cut = readEntrants(screenOf(paras(241)), 800);
    expect(cut).toHaveLength(240);
    expect(cut[0]!.el.id).toBe('p0');
    expect(cut[239]!.el.id).toBe('p239');
  });

  test('only entrants are counted: left-out elements before them take no place', () => {
    const hidden = Array.from({ length: 100 }, (_, i) => `<p id="h${i}" hidden></p>`).join('');
    const shown = Array.from({ length: 300 }, (_, i) => `<p id="v${i}"></p>`).join('');
    const found = readEntrants(screenOf(hidden + shown), 800);
    expect(found).toHaveLength(240);
    expect(found[0]!.el.id).toBe('v0');
    expect(found[239]!.el.id).toBe('v239');
  });

  test('within never names an entrant that was not returned', () => {
    const rows = Array.from({ length: 300 }, (_, i) => `<li id="r${i}"><p id="t${i}"></p></li>`).join('');
    const found = readEntrants(screenOf(`<div class="kb-glass-pane" id="pane"><ul>${rows}</ul></div>`), 800);
    expect(found).toHaveLength(240);
    found.forEach((f, i) => {
      expect(f.within).toBeLessThan(i);
      expect(f.within).toBeGreaterThanOrEqual(-1);
    });
    expect(found[0]!.el.id).toBe('pane');
    expect(found[1]).toMatchObject({ role: 'row', within: 0 });
    expect(found[2]).toMatchObject({ role: 'text', within: 1 });
  });
});

describe('entrance(readEntrants(screen))', () => {
  test('does not throw for a page with a head, a body, nesting and left-out parts', () => {
    const html = [
      '<div class="kb-page-head"><div class="kb-page-head-slab"><p>Inbox</p></div><div class="kb-page-head-title-text"></div>',
      '<p class="kb-page-head-lead"></p><div class="kb-glass-tab-bar"><button class="kb-glass-tab"></button><button class="kb-glass-tab"></button></div></div>',
      '<div class="kb-glass-pane"><h2>Mail</h2><ul><li><p>one</p><span class="kb-glass-tag"></span></li><li hidden></li></ul>',
      '<div class="kb-glass-choice"><p class="kb-glass-choice-hint"></p><span class="kb-pip"></span></div></div>',
      '<table><tbody><tr><th>a</th><td>b</td></tr></tbody></table>',
    ].join('');
    const found = readEntrants(screenOf(html), 800);
    expect(found).toHaveLength(18);
    const result = entrance(found);
    expect(() => entrance(found)).not.toThrow();
    expect(result.beats.length).toBeGreaterThan(0);
  });

  test('does not throw where the cap cuts a deep chain or a row follows a row below the viewport', () => {
    const chain = Array.from({ length: 100 }, () => '<div class="kb-glass-pane"><ul><li><p>').join('') + Array.from({ length: 100 }, () => '</p></li></ul></div>').join('');
    const found = readEntrants(screenOf(chain), 800);
    expect(found).toHaveLength(240);
    expect(() => entrance(found)).not.toThrow();
  });

  test('does not throw for generated markup of any nesting', () => {
    const classes = [
      '', 'kb-glass-pane', 'kb-glass-tab-bar', 'kb-glass-tab', 'kb-glass-tag', 'kb-pip', 'kb-orb', 'kb-glass-choice', 'kb-glass-stat',
      'kb-page-head', 'kb-page-head-slab', 'kb-page-head-title-text', 'kb-page-head-lead', 'kb-page-head-strip', 'kb-glass-choice-hint',
    ];
    const tags = ['div', 'p', 'h2', 'h3', 'li', 'tr', 'td', 'dt', 'span', 'legend'];
    const enters = ['slab', 'title', 'pane', 'group', 'row', 'heading', 'text', 'tab', 'bar', 'tag', 'figure', 'count', 'picture', 'control', 'none', 'bogus'];
    let seed = 99;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let total = 0;
    for (let round = 0; round < 25; round++) {
      const screen = screenOf('');
      let made = 0;
      const grow = (parent: HTMLElement, depth: number) => {
        const n = Math.floor(rand() * 4);
        for (let i = 0; i < n && made < 90; i++) {
          const el = document.createElement(tags[Math.floor(rand() * tags.length)]!);
          const cls = classes[Math.floor(rand() * classes.length)]!;
          if (cls) el.className = cls;
          if (rand() < 0.12) el.setAttribute('data-kb-enter', enters[Math.floor(rand() * enters.length)]!);
          parent.appendChild(el);
          made++;
          if (depth < 6) grow(el, depth + 1);
        }
      };
      while (made < 40) grow(screen, 0);
      const found = readEntrants(screen, 800);
      total += found.length;
      found.forEach((f, i) => {
        expect(f.within).toBeLessThan(i);
        if (f.head) expect(f.within).toBe(-1);
      });
      expect(() => entrance(found)).not.toThrow();
      expect(() => entrance(found, { kind: 'brief' })).not.toThrow();
    }
    expect(total).toBeGreaterThan(100);
  });
});
