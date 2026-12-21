/** The guide's renderer (render.tsx) on its own: a prose icon is the fill's picture, hidden from a screen reader, and a list item that opens with a drawn one wears it in place of its bullet. */
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, test, vi } from 'vitest';
import type { ScreenSettings } from '../data/api.ts';
import type { GuideAside } from '../types.ts';
import { parse, type Block } from './markdown.ts';
import { Blocks, type Fill } from './render.tsx';

const fillWith = (icon?: (name: string) => ReactNode): Fill => ({ settings: {} as ScreenSettings, path: '/x', marker: () => null, ...(icon ? { icon } : {}) });
const draw = (blocks: readonly Block[], fill: Fill) => render(<Blocks blocks={blocks} fill={fill} />).container;

describe('prose icons', () => {
  test('an icon the fill has is drawn inside a span hidden from a screen reader, mid-paragraph as in a list', () => {
    const c = draw(parse('A {{icon:mask}} word.'), fillWith((n) => (n === 'mask' ? <svg data-name={n} /> : null)));
    const span = c.querySelector('p > .kb-prose-icon')!;
    expect(span).toHaveAttribute('aria-hidden', 'true');
    expect(span.querySelector('svg')).toHaveAttribute('data-name', 'mask');
  });
  test('a fill with no icons, or none of that name, draws nothing for it and no bullet change', () => {
    for (const fill of [fillWith(), fillWith(() => undefined)]) {
      const c = draw(parse('- {{icon:mask}} One.\n\nA {{icon:mask}} word.'), fill);
      expect(c.querySelector('.kb-prose-icon')).toBeNull();
      expect(c.querySelector('li')).not.toHaveClass('kb-prose-icon-item');
      expect(c.textContent).toBe(' One.A  word.');
    }
  });
  test('only an item that opens with a drawn icon is marked: not one with words first, nor an empty one', () => {
    const c = draw([...parse('- {{icon:mask}} One.\n- Two {{icon:mask}}.'), { t: 'ul', items: [[]] }], fillWith(() => <svg />));
    const items = [...c.querySelectorAll('li')];
    expect(items.map((li) => li.classList.contains('kb-prose-icon-item'))).toEqual([true, false, false]);
  });
});

describe('asides', () => {
  const aside = (over: Partial<GuideAside> = {}): GuideAside => ({ draw: <b data-testid="d" />, alt: 'A picture.', width: { desktop: 200, phone: 100 }, ...over });
  const withAside = (pick: Fill['aside']): Fill => ({ ...fillWith(), ...(pick ? { aside: pick } : {}) });
  const tree = parse('Before.\n<!-- kayfabb:aside pic -->\nAfter.');
  test('with no fill.aside, or one answering undefined, nothing is drawn but the paragraphs', () => {
    for (const fill of [withAside(undefined), withAside(() => undefined)]) {
      const c = draw(tree, fill);
      expect(c.querySelector('figure')).toBeNull();
      expect([...c.children].map((e) => e.tagName)).toEqual(['P', 'P']);
    }
  });
  test('an aside whose drawing throws while it renders draws nothing in its place, and the words around it stay', () => {
    const Broken = (): ReactNode => { throw new Error('chunk 404'); };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const c = draw(tree, withAside(() => aside({ draw: <Broken /> })));
      expect(c.textContent).toBe('Before.After.');
      expect(c.querySelector('figure.kb-guide-aside')).not.toBeNull();
      expect(c.querySelector('.kb-guide-aside-drawing')?.childElementCount).toBe(0);
    } finally { quiet.mockRestore(); }
  });
  test('an aside inside a `when` passage that is shown is drawn, and one inside a passage not shown is not', () => {
    const blocks = parse('<!-- kayfabb:if system-on -->\n<!-- kayfabb:aside pic -->\n<!-- kayfabb:end -->');
    const fill = (on: boolean): Fill => ({ ...withAside(() => aside()), settings: { systemEnabled: on } as ScreenSettings });
    expect(draw(blocks, fill(true)).querySelectorAll('figure')).toHaveLength(1);
    expect(draw(blocks, fill(false)).querySelectorAll('figure')).toHaveLength(0);
  });
  test('the figure is the only element the aside adds, and its label is the alt, not the drawing\'s words', () => {
    const c = draw(tree, withAside(() => aside({ draw: 'Words in the drawing', alt: 'The alt.' })));
    const figure = c.querySelector('figure')!;
    expect(figure.getAttribute('aria-label')).toBe('The alt.');
    expect(figure.querySelector('.kb-guide-aside-drawing')!.textContent).toBe('Words in the drawing');
    expect(figure.querySelectorAll('*')).toHaveLength(1);
  });
});
