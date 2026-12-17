/**
 * Acceptance (the glass stand-in plan, Task 1): the cut-off mark, `holdCutOff`, counted per element, and `cutsOff`,
 * which says whether a move's keyframes name a property that cuts an element's contents off from the smoke. Under
 * Vitest with jsdom, for a real Element.
 */
import { describe, expect, test } from 'vitest';
import { CUT_OFF_ATTR, cutsOff, holdCutOff } from './cutoff.ts';

const div = () => document.createElement('div');
const marked = (el: Element) => el.getAttribute('data-kb-cut-off');

describe('holdCutOff', () => {
  test('names the attribute data-kb-cut-off, and a hold puts it on at once with an empty value', () => {
    expect(CUT_OFF_ATTR).toBe('data-kb-cut-off');
    const el = div();
    holdCutOff(el);
    expect(marked(el)).toBe('');
  });

  test('is counted per element: the mark stays until the last of two holds is released', () => {
    const el = div();
    const a = holdCutOff(el);
    const b = holdCutOff(el);
    a();
    expect(marked(el)).toBe('');
    b();
    expect(el.hasAttribute('data-kb-cut-off')).toBe(false);
  });

  test('a release works once: calling one release twice does not release the other hold', () => {
    const el = div();
    const a = holdCutOff(el);
    const b = holdCutOff(el);
    a();
    a();
    expect(marked(el)).toBe('');
    b();
    expect(el.hasAttribute('data-kb-cut-off')).toBe(false);
  });

  test('a release called again after the mark is off does not count against a later hold', () => {
    const el = div();
    const a = holdCutOff(el);
    a();
    expect(el.hasAttribute('data-kb-cut-off')).toBe(false);
    const b = holdCutOff(el);
    a();
    expect(marked(el)).toBe('');
    b();
    expect(el.hasAttribute('data-kb-cut-off')).toBe(false);
  });

  test('holds on two elements are independent', () => {
    const one = div();
    const two = div();
    const a = holdCutOff(one);
    const b = holdCutOff(two);
    a();
    expect(one.hasAttribute('data-kb-cut-off')).toBe(false);
    expect(marked(two)).toBe('');
    b();
    expect(two.hasAttribute('data-kb-cut-off')).toBe(false);
  });

  test('after the last release a new hold puts the mark back, counting from there', () => {
    const el = div();
    holdCutOff(el)();
    const a = holdCutOff(el);
    expect(marked(el)).toBe('');
    const b = holdCutOff(el);
    a();
    expect(marked(el)).toBe('');
    b();
    expect(el.hasAttribute('data-kb-cut-off')).toBe(false);
  });

  test('an element that already wore the mark before its first hold loses it at the last release', () => {
    const el = div();
    el.setAttribute('data-kb-cut-off', '');
    const a = holdCutOff(el);
    expect(marked(el)).toBe('');
    a();
    expect(el.hasAttribute('data-kb-cut-off')).toBe(false);
  });
});

describe('cutsOff', () => {
  test('is true for a frame that names opacity, filter, a clip-path or a mask, under each spelling', () => {
    for (const key of ['opacity', 'filter', 'clipPath', 'clip-path', 'mask', 'maskImage', 'WebkitMaskImage', 'webkitMaskImage']) {
      expect(cutsOff({ [key]: 'x' }), key).toBe(true);
      expect(cutsOff([{ transform: 'none' }, { [key]: 'x' }]), key).toBe(true);
    }
  });

  test('reads keys, never values: a filter of none still cuts off', () => {
    expect(cutsOff({ filter: 'none' })).toBe(true);
    expect(cutsOff([{ opacity: 1 }])).toBe(true);
  });

  test('is true for the cases the spec names', () => {
    expect(cutsOff([{ transform: 'x' }, { opacity: 1, offset: 0.5 }])).toBe(true);
    expect(cutsOff({ clipPath: 'inset(0)' })).toBe(true);
    expect(cutsOff([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0)' }])).toBe(true);
    expect(cutsOff({ WebkitMaskImage: 'none' })).toBe(true);
  });

  test('is false for a move of transforms alone, while one frame of opacity among them makes it true', () => {
    expect(cutsOff([])).toBe(false);
    expect(cutsOff({})).toBe(false);
    expect(cutsOff([{ transform: 'scale(0.4)' }, { transform: 'scale(1)' }])).toBe(false);
    expect(cutsOff({ x: 10, y: 0, scale: 1, rotate: 5 })).toBe(false);
    expect(cutsOff([{ translate: '0 10px' }])).toBe(false);
    expect(cutsOff([{ transform: 'scale(0.4)' }, { transform: 'scale(1)', opacity: 1 }])).toBe(true);
  });

  test('never reads inside transition, transitionEnd, offset, easing or composite', () => {
    expect(cutsOff({ x: 0, transitionEnd: { filter: 'none' } })).toBe(false);
    expect(cutsOff({ x: 0, transition: { opacity: { duration: 1 } }, offset: 0.5, easing: 'linear', composite: 'add' })).toBe(false);
    expect(cutsOff({ x: 0, transitionEnd: { filter: 'none' }, filter: 'none' })).toBe(true);
  });

  test('reads own keys only, not inherited ones', () => {
    const inherited = Object.create({ opacity: 0 }) as Record<string, unknown>;
    inherited.x = 1;
    expect(cutsOff(inherited)).toBe(false);
    expect(cutsOff([inherited, { opacity: 1 }])).toBe(true);
  });
});
