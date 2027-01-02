/** The part that reads by itself past the plan's acceptance (reading.acceptance.test.tsx): one meter in a retry, whose focus it moves, and the styles that hold its space. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, cleanup, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Reading } from './Reading.tsx';

interface State { readonly busy: boolean; readonly failed: string | null; readonly retry?: boolean }
const FAILED = 'The trophies could not be read.';

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

function draw(first: State) {
  let set!: (s: State) => void;
  function Caller() {
    const [s, setS] = useState(first);
    set = setS;
    return (
      <>
        <Reading what="the trophies" busy={s.busy} failed={s.failed} {...(s.retry === false ? {} : { onRetry: () => undefined })}>
          <p>Three gold cups.</p>
        </Reading>
        <input aria-label="Elsewhere" />
      </>
    );
  }
  const { container } = renderIn(buildWorld(), <Caller />);
  const part = () => container.querySelector<HTMLElement>('.kb-reading')!;
  return { part, set: (s: State) => act(() => set(s)), status: () => within(part()).getByRole('status').textContent, meters: () => part().querySelectorAll('.kb-spinner').length };
}
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const again = () => screen.getByRole('button', { name: 'Try again' });

test('a retry draws no meter but the button\'s, and the status still speaks', async () => {
  const d = draw({ busy: false, failed: FAILED });
  await d.set({ busy: true, failed: null });
  await wait(200);
  expect(d.status()).toBe('Loading the trophies.');
  expect(d.meters()).toBe(1);
  expect(again().querySelector('.kb-spinner')).not.toBeNull();
});

test('a reader who moved elsewhere during a retry keeps their focus when it lands', async () => {
  const d = draw({ busy: false, failed: FAILED });
  again().focus();
  await d.set({ busy: true, failed: null });
  screen.getByRole('textbox', { name: 'Elsewhere' }).focus();
  await d.set({ busy: false, failed: null });
  expect(screen.getByRole('textbox', { name: 'Elsewhere' })).toHaveFocus();
});

test('a landing takes no focus when the button never had it', async () => {
  const d = draw({ busy: false, failed: FAILED });
  await d.set({ busy: true, failed: null });
  await d.set({ busy: false, failed: null });
  expect(document.body).toHaveFocus();
});

test('failed with no onRetry, then busy, is a first wait again, with the part\'s meter', async () => {
  const d = draw({ busy: false, failed: FAILED, retry: false });
  await d.set({ busy: true, failed: null, retry: false });
  await wait(200);
  expect(screen.queryByRole('button')).toBeNull();
  expect(d.part().querySelector('.kb-reading-meter .kb-spinner')).not.toBeNull();
});

test('a wait shorter than 150ms shows nothing', async () => {
  const d = draw({ busy: true, failed: null });
  await wait(100);
  await d.set({ busy: false, failed: null });
  await wait(100);
  expect(d.status()).toBe('');
  expect(d.meters()).toBe(0);
  expect(screen.getByText('Three gold cups.')).toBeInTheDocument();
});

describe('the styles', () => {
  const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'wait.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (selector: string) => css.split('}').find((r) => r.split('{')[0]!.trim() === selector)?.split('{')[1] ?? '';

  test('the space is held at the lines of its own text, only while it is not at rest', async () => {
    expect(rule('.kb-reading[data-kb-held]')).toMatch(/min-height: calc\(var\(--kb-reading-lines\) \* 1lh\)/u);
    const d = draw({ busy: true, failed: null });
    expect(d.part()).toHaveAttribute('data-kb-held');
    await d.set({ busy: false, failed: FAILED });
    expect(d.part()).toHaveAttribute('data-kb-held');
    await d.set({ busy: false, failed: null });
    expect(d.part()).not.toHaveAttribute('data-kb-held');
  });

  test('the meter stands in the middle, and the part shows no ring when focus lands on it', () => {
    expect(rule('.kb-reading-meter')).toMatch(/align-items: center;[\s\S]*justify-content: center;/u);
    expect(rule('.kb-glass .kb-reading:focus')).toMatch(/outline: none/u);
  });
});
