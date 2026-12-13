/**
 * The dial's body follows the dial (the Tune It Out, rendered plan, Task 3): as the reader turns it, the root names the strip's picture for
 * the knob's new angle, and a drag on the slider still turns it with the body laid under it.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { Dial, type DialProps } from './Dial.tsx';

afterEach(cleanup);

const strip = { flutes: 12, frames: 15 };
const props = (over: Partial<DialProps> = {}): DialProps => ({
  label: 'Vertical hold', value: 0, step: 0.008, turns: 1.5, locked: false, text: 'Rolling', describedBy: 'how', onTurn: () => undefined, strip, ...over,
});
const frame = (container: HTMLElement): string => (container.firstElementChild as HTMLElement).style.getPropertyValue('--dw-knob-frame');

test('a turn of the dial moves the body to the picture for its new angle', () => {
  const { container, rerender } = render(<Dial {...props()} />);
  expect(frame(container)).toBe('0');
  rerender(<Dial {...props({ value: 0.016 })} />); // 8.64 degrees: the fourth picture, 2 degrees apart
  expect(frame(container)).toBe('4');
  rerender(<Dial {...props({ value: 0.016, strip: { flutes: 6, frames: 15 } })} />); // 4 degrees apart: the second
  expect(frame(container)).toBe('2');
});

test('a strip taken away takes the frame with it', () => {
  const { container, rerender } = render(<Dial {...props({ value: 0.016 })} />);
  rerender(<Dial {...props({ value: 0.016, strip: undefined })} />);
  expect(frame(container)).toBe('');
});
