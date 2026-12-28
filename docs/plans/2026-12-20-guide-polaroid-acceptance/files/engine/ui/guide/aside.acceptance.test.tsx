/**
 * The guide's aside (docs/plans/2026-12-20-guide-polaroid-plan.md, Task 2): a picture an instance draws and the engine places. The reader's table
 * (`parse`, `asideNames`), what `Blocks` draws, the page at /guide, and the problems `instanceUiProblems` finds.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { renderInWorld, testInstance } from '../test-world.tsx';
import { instanceUiProblems } from '../tips/problems.ts';
import type { GuideAside, GuideUi } from '../types.ts';
import { Guide } from './Guide.tsx';
import { asideNames, parse, type Block } from './markdown.ts';
import { Blocks, type Fill } from './render.tsx';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const ALT = 'A figure of the test, with words.';
const aside = (over: Partial<GuideAside> = {}): GuideAside => ({ draw: <i data-testid="drawn" />, alt: ALT, width: { desktop: 389, phone: 259 }, ...over });

/* --------------------------------------------------------------------------------------- the reader ---- */

describe('the reader', () => {
  const only = (line: string): Block[] => parse(line);

  test('`<!-- kayfabb:aside gabe-beach -->` alone on a line is an aside block', () => {
    expect(only('<!-- kayfabb:aside gabe-beach -->')).toEqual([{ t: 'aside', name: 'gabe-beach' }]);
  });

  test('spaces around the line, and around the name, are allowed as for a marker', () => {
    expect(only('<!--kayfabb:aside   a-b2-->')).toEqual([{ t: 'aside', name: 'a-b2' }]);
    expect(only('   <!-- kayfabb:aside gabe-beach -->   ')).toEqual([{ t: 'aside', name: 'gabe-beach' }]);
  });

  test('[holds] `<!-- kayfabb:aside -->`, with no name, is a marker named aside', () => {
    expect(only('<!-- kayfabb:aside -->')).toEqual([{ t: 'marker', name: 'aside' }]);
  });

  test('a name that is not lowercase words and hyphens is read as a marker the engine does not know', () => {
    expect(only('<!-- kayfabb:aside Gabe_Beach -->')).toEqual([{ t: 'marker', name: 'aside Gabe_Beach' }]);
    expect(only('<!-- kayfabb:aside a b -->')).toEqual([{ t: 'marker', name: 'aside a b' }]);
    expect(only('<!-- kayfabb:aside Gabe-Beach -->')).toEqual([{ t: 'marker', name: 'aside Gabe-Beach' }]);
    expect(only('<!-- kayfabb:aside a--b -->')).toEqual([{ t: 'marker', name: 'aside a--b' }]);
  });

  test('inside a system-on passage, the passage\'s when block holds the aside block', () => {
    expect(only('<!-- kayfabb:if system-on -->\n<!-- kayfabb:aside gabe-beach -->\n<!-- kayfabb:end -->')).toEqual([
      { t: 'when', system: 'on', blocks: [{ t: 'aside', name: 'gabe-beach' }] },
    ]);
  });

  test('[holds] an aside line that is not alone on its line is a paragraph, as any marker not alone is', () => {
    const blocks = only('Text <!-- kayfabb:aside x --> text');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.t).toBe('p');
  });

  test('an aside between two paragraphs ends the first and does not join the second', () => {
    expect(only('First line.\n<!-- kayfabb:aside x -->\nSecond line.')).toEqual([
      { t: 'p', children: [{ t: 'text', text: 'First line.' }] },
      { t: 'aside', name: 'x' },
      { t: 'p', children: [{ t: 'text', text: 'Second line.' }] },
    ]);
  });

  test('asideNames lists every name a tree uses, inside passages too, once each', () => {
    const tree = parse([
      '## One', '', '<!-- kayfabb:aside gabe-beach -->', '', 'Words.', '',
      '<!-- kayfabb:if system-on -->', '<!-- kayfabb:aside inside-it -->', '<!-- kayfabb:aside gabe-beach -->', '<!-- kayfabb:end -->', '',
      '<!-- kayfabb:letter -->', '', '<!-- kayfabb:aside Not_A_Name -->',
    ].join('\n'));
    const names = asideNames(tree);
    expect(names).toBeInstanceOf(Set);
    expect([...names].sort()).toEqual(['gabe-beach', 'inside-it']);
    /* A tree with none names none. */
    expect(asideNames(parse('## One\n\nWords.\n\n<!-- kayfabb:classes -->'))).toEqual(new Set());
    expect(asideNames([])).toEqual(new Set());
  });
});

/* -------------------------------------------------------------------------------------- the drawing ---- */

describe('what Blocks draws for an aside', () => {
  const settings = {} as Fill['settings'];
  const fillWith = (pick?: Fill['aside']): Fill => ({ settings, path: '/guide', marker: () => null, ...(pick ? { aside: pick } : {}) });
  const blocks: Block[] = [{ t: 'p', children: [{ t: 'text', text: 'Before.' }] }, { t: 'aside', name: 'gabe-beach' }, { t: 'p', children: [{ t: 'text', text: 'After.' }] }];

  test('[holds] with no fill.aside, nothing', () => {
    const { container } = render(<Blocks blocks={[{ t: 'aside', name: 'gabe-beach' }]} fill={fillWith()} />);
    expect(container.innerHTML).toBe('');
  });

  test('with a fill.aside that returns undefined, nothing, and the blocks about it are drawn', () => {
    const pick = vi.fn(() => undefined);
    const { container } = render(<Blocks blocks={blocks} fill={fillWith(pick)} />);
    expect(pick).toHaveBeenCalledWith('gabe-beach');
    expect(container.querySelector('figure')).toBeNull();
    expect([...container.children].map((e) => e.textContent)).toEqual(['Before.', 'After.']);
  });

  test('otherwise one figure kb-guide-aside, role img, named by the alt, with its widths as inline custom properties', () => {
    const pick = vi.fn((name: string) => (name === 'gabe-beach' ? aside() : undefined));
    const { container } = render(<Blocks blocks={blocks} fill={fillWith(pick)} />);
    expect(pick).toHaveBeenCalledWith('gabe-beach');
    const figures = container.querySelectorAll('figure');
    expect(figures).toHaveLength(1);
    const figure = figures[0]!;
    expect(figure.classList.contains('kb-guide-aside')).toBe(true);
    expect(figure.getAttribute('role')).toBe('img');
    expect(figure.getAttribute('aria-label')).toBe(ALT);
    expect(figure.style.getPropertyValue('--kb-guide-aside-width')).toBe('389px');
    expect(figure.style.getPropertyValue('--kb-guide-aside-width-phone')).toBe('259px');
    expect(screen.getByRole('img', { name: ALT })).toBe(figure);
  });

  test('inside the figure, one div kb-guide-aside-drawing, hidden from a screen reader, holding what is drawn', () => {
    const { container } = render(<Blocks blocks={blocks} fill={fillWith(() => aside())} />);
    const figure = container.querySelector('figure')!;
    expect(figure.children).toHaveLength(1);
    const drawing = figure.firstElementChild!;
    expect(drawing.tagName.toLowerCase()).toBe('div');
    expect(drawing.classList.contains('kb-guide-aside-drawing')).toBe(true);
    expect(drawing.getAttribute('aria-hidden')).toBe('true');
    expect(within(drawing as HTMLElement).getByTestId('drawn')).toBeTruthy();
  });

  test('it stands in its place among the blocks, and the widths are the aside\'s own', () => {
    const { container } = render(<Blocks blocks={blocks} fill={fillWith(() => aside({ width: { desktop: 120, phone: 80.5 } }))} />);
    const order = [...container.children].map((e) => e.tagName.toLowerCase());
    expect(order).toEqual(['p', 'figure', 'p']);
    const figure = container.querySelector('figure')!;
    expect(figure.style.getPropertyValue('--kb-guide-aside-width')).toBe('120px');
    expect(figure.style.getPropertyValue('--kb-guide-aside-width-phone')).toBe('80.5px');
  });
});

/* ------------------------------------------------------------------------------- the page at /guide ---- */

describe('the Strategy Guide at /guide', () => {
  const instance = testInstance;
  const HINTS = { face: 'Get behind the posts you like.', heel: 'Being hated is a living.' };
  const page = (markdown: string, asides?: Readonly<Record<string, GuideAside>>) => {
    const guide: GuideUi = { markdown, hints: HINTS, ...(asides ? { asides } : {}) };
    return renderInWorld(<Guide />, { path: '/guide', instance, guide });
  };
  const sectionOf = (title: string) => screen.getByRole('region', { name: title });
  const MD = '## One\n\nBefore.\n\n<!-- kayfabb:aside pic -->\n\nAfter.\n\n## Two\n\nTwo words.';

  test('an aside the guide names and asides holds is drawn in its section, in its place among the section\'s blocks', () => {
    page(MD, { pic: aside() });
    const one = sectionOf('One');
    const figure = within(one).getByRole('img', { name: ALT });
    expect(figure.tagName.toLowerCase()).toBe('figure');
    expect(figure.classList.contains('kb-guide-aside')).toBe(true);
    const before = within(one).getByText('Before.');
    const after = within(one).getByText('After.');
    expect(before.compareDocumentPosition(figure) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(figure.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(sectionOf('Two')).queryByRole('img', { name: ALT })).toBeNull();
    expect(screen.getAllByRole('img', { name: ALT })).toHaveLength(1);
  });

  test('[holds] an aside the guide names and asides does not hold draws nothing, and the rest of the section is drawn', () => {
    page(MD, { other: aside() });
    const one = sectionOf('One');
    expect(within(one).queryByRole('img', { name: ALT })).toBeNull();
    expect(document.querySelector('figure.kb-guide-aside')).toBeNull();
    expect(within(one).getByText('Before.')).toBeTruthy();
    expect(within(one).getByText('After.')).toBeTruthy();
    expect(within(sectionOf('Two')).getByText('Two words.')).toBeTruthy();
  });

  test('[holds] with no asides at all, nothing is drawn and the page stands', () => {
    page(MD);
    expect(document.querySelector('figure.kb-guide-aside')).toBeNull();
    expect(within(sectionOf('One')).getByText('After.')).toBeTruthy();
  });

  test('[holds] a name that is only an inherited property of the record is not held', () => {
    page('## One\n\nBefore.\n\n<!-- kayfabb:aside constructor -->\n\nAfter.\n\n## Two\n\nTwo words.', { pic: aside() });
    expect(document.querySelector('figure.kb-guide-aside')).toBeNull();
    expect(within(sectionOf('One')).getByText('Before.')).toBeTruthy();
    expect(within(sectionOf('One')).getByText('After.')).toBeTruthy();
    expect(within(sectionOf('Two')).getByText('Two words.')).toBeTruthy();
  });

  test('two asides of the guide are each drawn with their own words', () => {
    page('## One\n\n<!-- kayfabb:aside a -->\n\nWords.\n\n## Two\n\n<!-- kayfabb:aside b -->', { a: aside({ alt: 'First picture.' }), b: aside({ alt: 'Second picture.' }) });
    expect(within(sectionOf('One')).getByRole('img', { name: 'First picture.' })).toBeTruthy();
    expect(within(sectionOf('Two')).getByRole('img', { name: 'Second picture.' })).toBeTruthy();
  });
});

/* ------------------------------------------------------------------------------ instanceUiProblems ---- */

describe('instanceUiProblems and the guide\'s asides', () => {
  /** Only the guide is given; every other part of the ui is missing, so the world's other problems are a baseline each case is held to by reading only the aside ones. */
  const problemsOf = (guide: GuideUi): string[] => {
    const ui = { guide, onboarding: { tips: {}, letter: '' }, copy: {}, frontDoor: { cast: [], posts: [] }, cards: [], classLooks: {}, conduct: { version: 1, sections: [] }, licensing: { source: '', terms: '', credits: [] } };
    return instanceUiProblems(ui as unknown as Parameters<typeof instanceUiProblems>[0], testInstance).filter((p) => /aside/iu.test(p));
  };
  const md = (lines = ''): string => `## One\n\nWords.\n${lines}`;
  const HINTS = { face: 'F.', heel: 'H.' };

  test('the Strategy Guide names an aside that asides does not hold', () => {
    expect(problemsOf({ markdown: md('\n<!-- kayfabb:aside gabe-beach -->\n'), hints: HINTS, asides: { other: aside() } })).toEqual([
      'the Strategy Guide names the aside "gabe-beach", which the instance\'s guide.asides do not have',
    ]);
  });

  test('the Strategy Guide names an aside and there is no asides at all', () => {
    expect(problemsOf({ markdown: md('\n<!-- kayfabb:aside gabe-beach -->\n'), hints: HINTS })).toEqual([
      'the Strategy Guide names the aside "gabe-beach", which the instance\'s guide.asides do not have',
    ]);
  });

  test('the Strategy Guide names an aside inside a passage that asides does not hold', () => {
    expect(problemsOf({ markdown: md('\n<!-- kayfabb:if system-on -->\n<!-- kayfabb:aside gabe-beach -->\n<!-- kayfabb:end -->\n'), hints: HINTS })).toEqual([
      'the Strategy Guide names the aside "gabe-beach", which the instance\'s guide.asides do not have',
    ]);
  });

  test('a name asides only inherits is not held', () => {
    expect(problemsOf({ markdown: md('\n<!-- kayfabb:aside constructor -->\n'), hints: HINTS, asides: { pic: aside() } })).toEqual([
      'the Strategy Guide names the aside "constructor", which the instance\'s guide.asides do not have',
    ]);
  });

  test('an aside\'s alt that is empty or only white space has no alt text', () => {
    for (const alt of ['', '   ', '\n\t ']) {
      expect(problemsOf({ markdown: md('\n<!-- kayfabb:aside pic -->\n'), hints: HINTS, asides: { pic: aside({ alt }) } }), JSON.stringify(alt)).toEqual([
        'the guide aside "pic" has no alt text',
      ]);
    }
  });

  test('an aside\'s width that is not a finite number above 0 is not a positive number of pixels', () => {
    const bad = [{ desktop: 0, phone: 259 }, { desktop: 389, phone: 0 }, { desktop: -4, phone: 259 }, { desktop: 389, phone: Number.NaN }, { desktop: Number.POSITIVE_INFINITY, phone: 259 }, { desktop: 389, phone: Number.NEGATIVE_INFINITY }];
    for (const width of bad) {
      expect(problemsOf({ markdown: md('\n<!-- kayfabb:aside pic -->\n'), hints: HINTS, asides: { pic: aside({ width }) } }), JSON.stringify(width)).toEqual([
        'the guide aside "pic" has a width that is not a positive number of pixels',
      ]);
    }
  });

  test('[holds] a guide with no aside line and no asides has none of these problems', () => {
    expect(problemsOf({ markdown: md(), hints: HINTS })).toEqual([]);
  });

  test('[holds] a named aside that asides holds, with words and widths, is no problem', () => {
    expect(problemsOf({ markdown: md('\n<!-- kayfabb:aside pic -->\n'), hints: HINTS, asides: { pic: aside() } })).toEqual([]);
  });

  test('[holds] an aside asides holds that the guide does not name is not a problem', () => {
    expect(problemsOf({ markdown: md(), hints: HINTS, asides: { pic: aside(), another: aside() } })).toEqual([]);
  });
});
