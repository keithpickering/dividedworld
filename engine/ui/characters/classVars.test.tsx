/** A class's three colors are three custom properties that name the instance's tokens by the class's key and no color of their own. */
import { expect, test } from 'vitest';
import { classVars } from './classVars.ts';

test('names the fill, the ink and the large-text token of the class, in that order, and nothing else', () => {
  expect(classVars('gadfly')).toEqual({
    '--kb-class-fill': 'var(--kb-glass-class-gadfly-fill)',
    '--kb-class-ink': 'var(--kb-glass-class-gadfly-ink)',
    '--kb-class-large': 'var(--kb-glass-class-gadfly-large)',
  });
});

test('a different key names a different class', () => {
  expect(classVars('x')['--kb-class-fill' as never]).toBe('var(--kb-glass-class-x-fill)');
});
