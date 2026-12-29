/** The builder's tests of the foot (Foot.tsx). */
import { cleanup, render, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Foot } from './Foot.tsx';

afterEach(cleanup);
const foot = (over: Partial<Parameters<typeof Foot>[0]> = {}) => render(<Foot placed={3} of={24} open={false} held={false} said="Row 1, column 1." onToggle={() => {}} onKey={() => {}} onAgain={() => {}} {...over} />);

describe('the foot', () => {
  test('shut: the count, the button, and what was said kept for a screen reader alone', () => {
    const view = foot();
    expect(view.container.textContent).toContain('3 of 24 in place');
    expect(view.getByRole('button').textContent).toBe('Solve by words');
    expect(view.getByRole('status').className).toContain('kb-visually-hidden');
  });

  test('open: the line shows, and each button is its key; an arrow is named and draws only its mark', () => {
    const onKey = vi.fn();
    const view = foot({ open: true, held: true, onKey });
    expect(view.getByRole('status').className).not.toContain('kb-visually-hidden');
    for (const name of ['Left', 'Up', 'Down', 'Right', 'Drop it', 'Put back']) fireEvent.click(view.getByRole('button', { name }));
    expect(onKey.mock.calls.map(([k]) => k)).toEqual(['left', 'up', 'down', 'right', 'go', 'back']);
    expect(view.getByRole('button', { name: 'Left' }).textContent).not.toContain('Left');
  });
});
