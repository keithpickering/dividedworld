/** The guide's renderer (render.tsx) on its own: a prose icon is the fill's picture, hidden from a screen reader, and a list item that opens with a drawn one wears it in place of its bullet. */
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, test } from 'vitest';
import type { ScreenSettings } from '../data/api.ts';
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
