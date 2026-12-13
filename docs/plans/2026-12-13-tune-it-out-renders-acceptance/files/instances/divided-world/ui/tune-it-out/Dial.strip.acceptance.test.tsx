/**
 * Acceptance (the Tune It Out, rendered plan, Task 3): a dial is a body (a picture), the slider and the name, in that order, and where the
 * set has a strip the root names the frame the knob shows. The slider keeps every behavior it has.
 */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Dial, type DialProps } from './Dial.tsx';

afterEach(cleanup);

const strip = { flutes: 12, frames: 15 };
const base = (over: Partial<DialProps> = {}): DialProps => ({
  label: 'Fine tuning', value: 0.36, step: 0.008, turns: 1.5, locked: false, text: 'Static light', describedBy: 'how', onTurn: () => undefined, ...over,
});
const root = (container: HTMLElement): HTMLElement => {
  expect(container.children).toHaveLength(1);
  const el = container.firstElementChild as HTMLElement;
  expect(el.tagName).toBe('DIV');
  expect(el.classList.contains('dw-tune-dial')).toBe(true);
  return el;
};
const slider = (container: HTMLElement): HTMLElement => container.querySelector('[role="slider"]') as HTMLElement;

describe('what a dial renders', () => {
  test('a body, then the slider, then the name, inside the one root', () => {
    const { container } = render(<Dial {...base({ strip })} />);
    const kids = [...root(container).children];
    expect(kids.map((k) => `${k.tagName}.${[...k.classList].join('.')}`)).toEqual(['SPAN.dw-tune-body', 'DIV.dw-tune-knob', 'SPAN.dw-tune-name']);
  });

  test('the body is a picture: hidden from a screen reader, with no role, no tabindex and no text', () => {
    const { container } = render(<Dial {...base({ strip })} />);
    const body = root(container).children[0] as HTMLElement;
    expect(body.classList.contains('dw-tune-body')).toBe(true);
    expect(body.getAttribute('aria-hidden')).toBe('true');
    expect(body.hasAttribute('role')).toBe(false);
    expect(body.hasAttribute('tabindex')).toBe(false);
    expect(body.textContent).toBe('');
  });

  test('the body is there without a strip too', () => {
    const { container } = render(<Dial {...base()} />);
    expect((root(container).children[0] as HTMLElement).classList.contains('dw-tune-body')).toBe(true);
  });

  test('the name is hidden from a screen reader and holds the label', () => {
    const { container } = render(<Dial {...base({ strip })} />);
    const name = root(container).children[2] as HTMLElement;
    expect(name.classList.contains('dw-tune-name')).toBe(true);
    expect(name.getAttribute('aria-hidden')).toBe('true');
    expect(name.textContent).toBe('Fine tuning');
  });

  test('the body is not in the tab order: the root holds exactly one element with a tabindex', () => {
    const { container } = render(<Dial {...base({ strip })} />);
    expect(root(container).querySelectorAll('[tabindex]')).toHaveLength(1);
    expect(slider(container).getAttribute('tabindex')).toBe('0');
    expect(root(container).querySelectorAll('.dw-tune-body')).toHaveLength(1);
  });
});

type Row = { readonly value: number; readonly turns: number; readonly strip: { flutes: number; frames: number }; readonly frame: string; readonly rotate: string };
const rows: readonly Row[] = [
  { value: 0, turns: 1.5, strip, frame: '0', rotate: 'rotate(0.0deg)' },
  { value: 0.008, turns: 1.5, strip, frame: '2', rotate: 'rotate(4.3deg)' },
  { value: 0.36, turns: 1.5, strip, frame: '7', rotate: 'rotate(194.4deg)' },
  { value: 1, turns: 1.5, strip, frame: '0', rotate: 'rotate(540.0deg)' },
];
describe('the frame the root names and the slider turns', () => {
  test.each(rows)('value $value, turns $turns, strip $strip: frame $frame', (row) => {
    const { container } = render(<Dial {...base({ value: row.value, turns: row.turns, strip: row.strip })} />);
    const el = root(container);
    expect(el.style.getPropertyValue('--dw-knob-frame')).toBe(row.frame);
    expect(slider(container).style.transform).toBe(row.rotate);
  });

  test('[holds] without a strip the root has no --dw-knob-frame and the slider still turns to rotate(194.4deg)', () => {
    const { container } = render(<Dial {...base()} />);
    expect(root(container).style.getPropertyValue('--dw-knob-frame')).toBe('');
    expect(slider(container).style.transform).toBe('rotate(194.4deg)');
    expect(root(container).getAttribute('style') ?? '').not.toContain('--dw-knob-frame');
  });
});

describe('the slider', () => {
  test('[holds] its role, label and values at value 0.36', () => {
    const { container } = render(<Dial {...base()} />);
    const s = slider(container);
    expect(s.tagName).toBe('DIV');
    expect(s.classList.contains('dw-tune-knob')).toBe(true);
    expect(s.getAttribute('aria-label')).toBe('Fine tuning');
    expect(s.getAttribute('aria-describedby')).toBe('how');
    expect(s.getAttribute('aria-valuemin')).toBe('0');
    expect(s.getAttribute('aria-valuemax')).toBe('1000');
    expect(s.getAttribute('aria-valuenow')).toBe('360');
    expect(s.getAttribute('aria-valuetext')).toBe('Static light');
  });

  const keys: readonly (readonly [string, number])[] = [
    ['ArrowRight', 0.008], ['ArrowUp', 0.008], ['ArrowLeft', -0.008], ['ArrowDown', -0.008], ['PageUp', 0.04], ['PageDown', -0.04], ['Home', -0.36], ['End', 0.64],
  ];
  test.each(keys)('[holds] %s turns by %d', (key, by) => {
    const onTurn = vi.fn();
    const { container } = render(<Dial {...base({ onTurn })} />);
    fireEvent.keyDown(slider(container), { key });
    expect(onTurn).toHaveBeenCalledTimes(1);
    expect(onTurn.mock.calls[0]![0]).toBeCloseTo(by, 10);
  });

  test('[holds] while locked no key calls onTurn', () => {
    const onTurn = vi.fn();
    const { container } = render(<Dial {...base({ onTurn, locked: true })} />);
    for (const [key] of keys) fireEvent.keyDown(slider(container), { key });
    expect(onTurn).not.toHaveBeenCalled();
  });

  test.each(keys)('with a strip, %s still turns by %d and the body is there beside the slider', (key, by) => {
    const onTurn = vi.fn();
    const { container } = render(<Dial {...base({ onTurn, strip })} />);
    expect((root(container).children[0] as HTMLElement).classList.contains('dw-tune-body')).toBe(true);
    fireEvent.keyDown(slider(container), { key });
    expect(onTurn).toHaveBeenCalledTimes(1);
    expect(onTurn.mock.calls[0]![0]).toBeCloseTo(by, 10);
  });

  test('with a strip, a locked dial still takes no key', () => {
    const onTurn = vi.fn();
    const { container } = render(<Dial {...base({ onTurn, locked: true, strip })} />);
    expect(root(container).children).toHaveLength(3);
    for (const [key] of keys) fireEvent.keyDown(slider(container), { key });
    expect(onTurn).not.toHaveBeenCalled();
  });
});
