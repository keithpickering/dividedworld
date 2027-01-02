/** The glass picker's wait past the plan's acceptance (combobox-wait.acceptance.test.tsx): the flag dark, what else ends it, and where its line stands. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GlassCombobox } from './GlassCombobox.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

function draw(props: { readonly allowEmpty?: boolean; readonly trailing?: (q: string) => { id: string; label: string } } = {}) {
  const answers: ((v: never[]) => void)[] = [];
  const { container } = render(<GlassCombobox label="Thread" source={() => new Promise<never[]>((answer) => { answers.push(answer); })} onChoose={() => {}} {...props} />);
  const box = screen.getByRole('combobox');
  const shown = () => ({ line: container.querySelectorAll('.kb-wait-line').length, busy: box.getAttribute('aria-busy') });
  const type = (value: string) => { fireEvent.change(box, { target: { value } }); };
  return { answers, box, container, shown, type };
}
const WAITING = { line: 1, busy: 'true' };
const REST = { line: 0, busy: null };

test('dark, a picker whose source is out is drawn as it was', async () => {
  where.value = 'deployed';
  const d = draw();
  d.type('wari');
  await wait(1_000);
  expect(d.answers).toHaveLength(1);
  expect(d.shown()).toEqual(REST);
});

test('the line stays up through the pause between a keystroke and its query, and nothing waits before the first query is asked', async () => {
  const d = draw();
  d.type('wari');
  await wait(149);
  expect(d.answers).toHaveLength(0);
  await wait(1);
  await wait(149);
  expect(d.shown()).toEqual(REST);
  await wait(1);
  expect(d.shown()).toEqual(WAITING);
  d.type('wario');
  await wait(100);
  expect(d.answers).toHaveLength(1);
  expect(d.shown()).toEqual(WAITING);
  await act(async () => { d.answers[0]!([]); });
  expect(d.shown()).toEqual(WAITING);
  await wait(50);
  await act(async () => { d.answers[1]!([]); });
  expect(d.shown()).toEqual(REST);
});

test('the newest threads asked for on focus wait as a typed query does', async () => {
  const d = draw({ allowEmpty: true });
  await act(async () => { d.box.focus(); });
  await wait(150);
  expect(d.shown()).toEqual(WAITING);
  await act(async () => { d.answers[0]!([]); });
  expect(d.shown()).toEqual(REST);
});

test('Escape drops the query on its way, and its wait', async () => {
  const d = draw();
  d.type('wari');
  await wait(150);
  await wait(150);
  expect(d.shown()).toEqual(WAITING);
  fireEvent.keyDown(d.box, { key: 'Escape' });
  expect(d.shown()).toEqual(REST);
});

test('a choice made before the answer ends the wait', async () => {
  const d = draw({ trailing: (q) => ({ id: 'all', label: `All of ${q}` }) });
  d.type('wari');
  await wait(150);
  await wait(150);
  expect(d.shown()).toEqual(WAITING);
  fireEvent.keyDown(d.box, { key: 'Enter' });
  expect(d.shown()).toEqual(REST);
});

test('the line is the last thing in the field, which places it: at the input\'s foot, above the list', async () => {
  const d = draw();
  d.type('wari');
  await wait(150);
  await wait(150);
  const field = d.container.querySelector('.kb-glass-combo > .kb-glass-field')!;
  expect([...field.children].map((e) => e.className)).toEqual(['', 'kb-glass-input', 'kb-wait-line']);
  const css = readFileSync(resolve(import.meta.dirname, 'glass-search.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(/\.kb-glass-combo > \.kb-glass-field \{([^}]*)\}/.exec(css)?.[1]?.trim()).toBe('position: relative;');
});
