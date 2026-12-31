/**
 * Acceptance: the light on links and tabs (docs/plans/2026-12-30-glass-loading-plan.md, Task 3). Held on a fake clock: a
 * waiting GlassLink's children as at rest, a waiting tab's words and line, and the line's own element.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Routes, type Route } from '../routes.tsx';
import { renderInWorld } from '../test-world.tsx';
import { GlassWaits } from '../wait.ts';
import { GlassLink } from './Link.tsx';
import { Tabs } from './Tabs.tsx';
import { WaitLine } from './WaitLine.tsx';

afterEach(() => { cleanup(); vi.useRealTimers(); });

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const press = (el: Element) => act(async () => { fireEvent.click(el); });

const routes: Route[] = [
  { path: '/', render: () => <p>here</p> },
  { path: '/t/:id', load: () => new Promise<unknown>(() => undefined), key: (p) => p.id!, render: () => <p>there</p> },
];

function mount(element: React.ReactElement) {
  renderInWorld(<><GlassWaits value={true}>{element}</GlassWaits><Routes routes={routes} /></>, { path: '/' });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
}

test('a GlassLink whose wait is shown holds no meter, and its children are as they were', async () => {
  mount(<GlassLink to="/t/a"><em>Alpha</em> words</GlassLink>);
  const link = screen.getByRole('link', { name: 'Alpha words' });
  const rest = link.innerHTML;
  await press(link);
  await tick(150);
  expect(link).toHaveAttribute('data-kb-waiting');
  expect(link.querySelector('.kb-spinner')).toBeNull();
  expect(link.innerHTML).toBe(rest);
});

test('[holds] a tab whose load is out keeps its words, is busy, and once shown holds the wait line', async () => {
  mount(<Tabs as="nav" label="Places" current="one" items={[{ id: 'one', label: 'One', to: '/' }, { id: 'two', label: 'Two', to: '/t/two' }]} />);
  const two = screen.getByRole('link', { name: 'Two' });
  await press(two);
  expect(two).toHaveAttribute('aria-busy', 'true');
  expect(two).toHaveTextContent(/^Two$/);
  await tick(149);
  expect(two.querySelector('.kb-wait-line')).toBeNull();
  await tick(1);
  expect(two.querySelectorAll('.kb-wait-line')).toHaveLength(1);
  expect(two).toHaveAttribute('aria-busy', 'true');
  expect(two).toHaveTextContent(/^Two$/);
  expect(two).toHaveAccessibleName('Two');
  expect(screen.getByRole('link', { name: 'One' }).querySelector('.kb-wait-line')).toBeNull();
});

describe('WaitLine', () => {
  test('on, is one span.kb-wait-line hidden from assistive technology', () => {
    const { container } = render(<WaitLine on />);
    expect(container.childNodes).toHaveLength(1);
    const line = container.firstElementChild!;
    expect(line.tagName).toBe('SPAN');
    expect(line).toHaveAttribute('class', 'kb-wait-line');
    expect(line).toHaveAttribute('aria-hidden', 'true');
    expect(line.childNodes).toHaveLength(0);
  });

  test('off, is nothing', () => {
    const { container } = render(<WaitLine on={false} />);
    expect(container.childNodes).toHaveLength(0);
  });
});
