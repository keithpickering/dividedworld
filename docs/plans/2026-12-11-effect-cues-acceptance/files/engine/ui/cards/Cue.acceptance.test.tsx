/**
 * The cue and its gestures (the effect-cues plan, Task 4): the words, one Close tip button, one decorative drawing per
 * gesture, no live region and no focus taken. The drawing itself is checked by eye in the Cue board stories.
 */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { Cue, CUE_GESTURES, type CueGesture } from './Cue.tsx';

function show(gesture: CueGesture = 'scrub', words = 'Scrub the goop!', onClose: () => void = () => {}) {
  return renderInWorld(<Cue id="cue-words" words={words} gesture={gesture} onClose={onClose} />);
}

describe('the gestures', () => {
  test('[holds] there are exactly seven, in this order', () => {
    expect([...CUE_GESTURES]).toEqual(['scrub', 'peel', 'tap', 'sweep', 'turn', 'type', 'catch']);
  });

  test.each(['scrub', 'peel', 'tap', 'sweep', 'turn', 'type', 'catch'] as const)('the %s gesture is one hidden drawing that names it', (gesture) => {
    const { container } = show(gesture);
    const drawings = container.querySelectorAll('svg');
    expect(drawings).toHaveLength(1);
    expect(drawings[0]!.getAttribute('aria-hidden')).toBe('true');
    expect(drawings[0]!.getAttribute('data-kb-gesture')).toBe(gesture);
  });
});

describe('the words and the button', () => {
  test('the element named by id has exactly the words', () => {
    const { container } = show('peel', 'Peel the tape!');
    const words = container.querySelector('#cue-words');
    expect(words).not.toBeNull();
    expect(words!.textContent).toBe('Peel the tape!');
  });

  test('one button, named Close tip, of type button', () => {
    show();
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Close tip' })).toBe(buttons[0]);
    expect(buttons[0]!.getAttribute('type')).toBe('button');
  });

  test('a click calls onClose once', async () => {
    const onClose = vi.fn();
    show('scrub', 'Scrub the goop!', onClose);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Close tip' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('Enter and Space on the focused button each call onClose once a press', async () => {
    const onClose = vi.fn();
    show('scrub', 'Scrub the goop!', onClose);
    const user = userEvent.setup();
    const button = screen.getByRole('button', { name: 'Close tip' });
    button.focus();
    await user.keyboard('{Enter}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.keyboard(' ');
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('what the cue is to a reader', () => {
  test('the root carries data-kb-cue', () => {
    const { container } = show();
    expect(container.querySelector('[data-kb-cue]')).not.toBeNull();
  });

  test('nothing is a live region, status, alert or tooltip', () => {
    const { container } = show();
    expect(container.querySelector('[role="status"], [role="alert"], [role="tooltip"], [aria-live]')).toBeNull();
  });

  test('nothing takes focus on mount', () => {
    const before = document.activeElement;
    show();
    expect(document.activeElement).toBe(before);
  });

  test('the accessible text is the words and the button\'s name alone: the drawing adds none', () => {
    const { container } = show('tap', 'Close the ads!');
    const root = container.querySelector('[data-kb-cue]')!;
    const drawing = root.querySelector('svg')!;
    expect(drawing.textContent).toBe('');
    expect(drawing.querySelector('title, desc, text')).toBeNull();
    const button = screen.getByRole('button', { name: 'Close tip' });
    /* What a reader meets beside the button and the hidden drawing is the words. */
    const clone = root.cloneNode(true) as Element;
    clone.querySelectorAll('svg, button').forEach((n) => n.remove());
    expect(clone.textContent!.trim()).toBe('Close the ads!');
    expect(button.textContent).not.toContain('Close the ads!');
  });
});
