/**
 * Acceptance tests for the glass picker's wait (Task 9): while its source is out for 150ms the field holds the wait line and
 * the input is busy, keeping focus and the words typed.
 * Boundary: engine/ui/glass/GlassCombobox.tsx.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GlassCombobox } from './GlassCombobox.tsx';

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
/** The hook's debounce: a keystroke asks the source this long after. */
const DEBOUNCE = 150;

function draw() {
  const asks: { readonly query: string; readonly answer: (v: never[]) => void; readonly reject: (e: Error) => void }[] = [];
  const source = vi.fn((query: string) => new Promise<never[]>((answer, reject) => { asks.push({ query, answer, reject }); }));
  const { container } = render(<GlassCombobox label="Thread" source={source} onChoose={() => {}} />);
  const box = screen.getByRole<HTMLInputElement>('combobox');
  box.focus();
  const line = () => container.querySelector('.kb-glass-combo .kb-wait-line');
  /** Types `words` and lets the source be asked. */
  const type = async (words: string) => {
    fireEvent.change(box, { target: { value: words } });
    await wait(DEBOUNCE);
  };
  return { asks, box, line, type };
}
const atRest = (d: ReturnType<typeof draw>) => {
  expect(d.line()).toBeNull();
  expect(d.box).not.toHaveAttribute('aria-busy', 'true');
};
const waiting = (d: ReturnType<typeof draw>) => {
  expect(d.line()).not.toBeNull();
  expect(d.box).toHaveAttribute('aria-busy', 'true');
};

test('once the source is out 150ms the field holds the wait line and the input is busy, keeping focus and its words; the answer ends both', async () => {
  const d = draw();
  await d.type('wari');
  expect(d.asks).toHaveLength(1);
  await wait(100);
  expect(d.line()).toBeNull();
  await wait(100);
  waiting(d);
  expect(d.box).toHaveFocus();
  expect(d.box).toHaveValue('wari');
  await act(async () => { d.asks[0]!.answer([]); });
  atRest(d);
  expect(d.box).toHaveFocus();
});

test('a source that rejects ends the wait', async () => {
  const d = draw();
  await d.type('wari');
  await wait(200);
  waiting(d);
  await act(async () => { d.asks[0]!.reject(new Error('down')); });
  atRest(d);
});

test('clearing the text ends the wait', async () => {
  const d = draw();
  await d.type('wari');
  await wait(200);
  waiting(d);
  await act(async () => { fireEvent.change(d.box, { target: { value: '' } }); });
  atRest(d);
});

test('an older query answering does not end a newer query\'s wait', async () => {
  const d = draw();
  await d.type('wari');
  await wait(200);
  await d.type('wario');
  expect(d.asks.map((a) => a.query)).toEqual(['wari', 'wario']);
  await act(async () => { d.asks[0]!.answer([]); });
  await wait(200);
  waiting(d);
  await act(async () => { d.asks[1]!.answer([]); });
  atRest(d);
});
