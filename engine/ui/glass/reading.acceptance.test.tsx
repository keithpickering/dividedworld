/**
 * Acceptance tests for a part that reads by itself (Task 8): `Reading` while its read is out, at rest, failed, read again
 * and landed.
 * Boundary: engine/ui/glass/Reading.tsx, engine/ui/wait.ts, engine/ui/context.tsx, engine/ui/router.tsx.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Reading } from './Reading.tsx';

interface State { readonly busy: boolean; readonly failed: string | null; readonly retry?: boolean; readonly lines?: number }
const FAILED = 'The trophies could not be read.';

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

/** The part under a caller whose state the test sets; `onRetry` is given unless `retry` is false. */
function draw(first: State) {
  const onRetry = vi.fn();
  let set!: (s: State) => void;
  function Caller() {
    const [s, setS] = useState(first);
    set = setS;
    return (
      <Reading what="the trophies" busy={s.busy} failed={s.failed} {...(s.retry === false ? {} : { onRetry })} {...(s.lines === undefined ? {} : { lines: s.lines })}>
        <p>Three gold cups.</p>
      </Reading>
    );
  }
  const { container } = renderIn(buildWorld(), <Caller />);
  const part = () => container.querySelector<HTMLElement>('.kb-reading')!;
  return { onRetry, part, set: (s: State) => act(() => set(s)), status: () => within(part()).getByRole('status') };
}
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

test('while busy it is aria-busy without its children, and after 150ms says what is loading, with one meter', async () => {
  const d = draw({ busy: true, failed: null });
  expect(d.part()).toHaveAttribute('aria-busy', 'true');
  expect(screen.queryByText('Three gold cups.')).toBeNull();
  expect(d.status().textContent).toBe('');
  expect(d.status()).toHaveClass('kb-visually-hidden');
  await wait(149);
  expect(d.status().textContent).toBe('');
  await wait(1);
  expect(d.status().textContent).toBe('Loading the trophies.');
  expect(d.part().querySelectorAll('.kb-spinner')).toHaveLength(1);
});

test('lines is on it as --kb-reading-lines', () => {
  const d = draw({ busy: true, failed: null, lines: 7 });
  expect(d.part().style.getPropertyValue('--kb-reading-lines')).toBe('7');
});

test('with no lines given it holds three', () => {
  const d = draw({ busy: true, failed: null });
  expect(d.part().style.getPropertyValue('--kb-reading-lines')).toBe('3');
});

test('neither busy nor failed, it draws the children with no wait and an empty status', async () => {
  const d = draw({ busy: false, failed: null });
  await wait(200);
  expect(screen.getByText('Three gold cups.')).toBeInTheDocument();
  expect(d.part()).not.toHaveAttribute('aria-busy');
  expect(d.part().querySelector('.kb-spinner')).toBeNull();
  expect(d.status().textContent).toBe('');
});

test('failed, it says the sentence in an alert with Try again, which calls onRetry, and draws no children', () => {
  const d = draw({ busy: false, failed: FAILED });
  expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
  expect(screen.queryByText('Three gold cups.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(d.onRetry).toHaveBeenCalledTimes(1);
});

test('failed with no onRetry, there is no button', () => {
  draw({ busy: false, failed: FAILED, retry: false });
  expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
  expect(screen.queryByRole('button')).toBeNull();
});

test('read again after failing, the sentence goes and Try again stays, busy with focus; failing again it is at rest with focus', async () => {
  const d = draw({ busy: false, failed: FAILED });
  const button = screen.getByRole('button', { name: 'Try again' });
  button.focus();
  await d.set({ busy: true, failed: null });
  expect(screen.queryByText(FAILED)).toBeNull();
  expect(screen.getByRole('button', { name: 'Try again' })).toBe(button);
  expect(button).toHaveAttribute('aria-busy', 'true');
  expect(button).toHaveFocus();
  await wait(200);
  await d.set({ busy: false, failed: FAILED });
  expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
  expect(screen.getByRole('button', { name: 'Try again' })).toBe(button);
  expect(button).not.toHaveAttribute('aria-busy');
  expect(button).toHaveFocus();
});

test('when the read again lands, the children are drawn and focus moves from the button to the part', async () => {
  const d = draw({ busy: false, failed: FAILED });
  screen.getByRole('button', { name: 'Try again' }).focus();
  await d.set({ busy: true, failed: null });
  await wait(200);
  await d.set({ busy: false, failed: null });
  expect(screen.getByText('Three gold cups.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  expect(d.part()).toHaveFocus();
});
