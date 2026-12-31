/**
 * Acceptance: a link that marks its own wait (docs/plans/2026-12-30-glass-loading-plan.md, Task 1). Held: the router's
 * `Link` under `GlassWaits`, pressed toward a load that is out, on a fake clock; and outside it, no mark at all.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from './context.tsx';
import { Link, RouterProvider, useNavigate } from './router.tsx';
import { Routes, type Route } from './routes.tsx';
import { GlassWaits } from './wait.ts';

const kayfa = { ui: { copy: { siteName: 'Test Board' } } } as unknown as Kayfa;

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

function mount(links: ReactNode, waits: boolean | null = true) {
  const loads: { resolve: (doc: unknown) => void; reject: (error: unknown) => void }[] = [];
  const load = () => new Promise<unknown>((resolve, reject) => { loads.push({ resolve, reject }); });
  const routes: Route[] = [
    { path: '/', render: () => <p>here</p> },
    { path: '/t/:id', load, key: (p) => p.id!, render: () => <p>there</p> },
  ];
  window.history.replaceState(null, '', '/');
  render(
    <KayfaProvider value={kayfa}>
      <RouterProvider>
        {waits === null ? links : <GlassWaits value={waits}>{links}</GlassWaits>}
        <Routes routes={routes} />
      </RouterProvider>
    </KayfaProvider>,
  );
  return {
    land: async () => { await act(async () => { loads.at(-1)!.resolve('doc'); }); },
    fail: async () => { await act(async () => { loads.at(-1)!.reject(new Error('refused')); }); },
  };
}

const link = (name: string) => screen.getByRole('link', { name });
const press = (name: string) => act(async () => { fireEvent.click(link(name)); });
const line = (name: string) => link(name).querySelector('.kb-wait-line');
const unmarked = (name: string) => {
  expect(link(name)).not.toHaveAttribute('data-kb-pending');
  expect(link(name)).not.toHaveAttribute('data-kb-waiting');
  expect(line(name)).toBeNull();
};
/* `wait` is given through a spread, so this file says nothing of the prop's type. */
const own = { wait: 'own' } as object;
const words = <><em>Alpha</em> words</>;

describe('a link under GlassWaits', () => {
  test('is pending at once and waiting only once 150 ms have passed', async () => {
    mount(<Link to="/t/a">First</Link>);
    unmarked('First');
    await press('First');
    expect(link('First')).toHaveAttribute('data-kb-pending', '');
    expect(link('First')).not.toHaveAttribute('data-kb-waiting');
    await tick(149);
    expect(link('First')).not.toHaveAttribute('data-kb-waiting');
    await tick(1);
    expect(link('First')).toHaveAttribute('data-kb-waiting');
  });

  test('an inline link says text, keeps its children and its name', async () => {
    mount(<Link to="/t/a">{words}</Link>);
    const rest = link('Alpha words').innerHTML;
    await press('Alpha words');
    await tick(150);
    expect(link('Alpha words')).toHaveAttribute('data-kb-waiting', 'text');
    expect(link('Alpha words').innerHTML).toBe(rest);
  });

  test('a link of any other display says box and ends in the wait line', async () => {
    mount(<><Link to="/t/a" style={{ display: 'block' }}>{words}</Link><Link to="/t/b" style={{ display: 'inline-flex' }}>Flex</Link></>);
    for (const name of ['Alpha words', 'Flex']) {
      await press(name);
      expect(link(name)).toHaveAccessibleName(name);
      await tick(150);
      expect(link(name)).toHaveAttribute('data-kb-waiting', 'box');
      const last = link(name).lastElementChild!;
      expect(last.tagName).toBe('SPAN');
      expect(last).toHaveAttribute('class', 'kb-wait-line');
      expect(last).toHaveAttribute('aria-hidden', 'true');
    }
  });

  test('a link given wait="own" says own and keeps its children', async () => {
    mount(<Link to="/t/a" style={{ display: 'block' }} {...own}>{words}</Link>);
    const rest = link('Alpha words').innerHTML;
    await press('Alpha words');
    await tick(150);
    expect(link('Alpha words')).toHaveAttribute('data-kb-waiting', 'own');
    expect(link('Alpha words').innerHTML).toBe(rest);
  });

  for (const end of ['lands', 'fails', 'is stopped'] as const) {
    test(`loses both marks and the line once the load ${end}`, async () => {
      const at = mount(<Link to="/t/a" style={{ display: 'block' }}>First</Link>);
      await press('First');
      await tick(150);
      expect(link('First')).toHaveAttribute('data-kb-waiting', 'box');
      expect(line('First')).not.toBeNull();
      if (end === 'lands') await at.land();
      else if (end === 'fails') await at.fail();
      else await act(async () => { fireEvent.keyDown(document.body, { key: 'Escape' }); });
      unmarked('First');
    });
  }

  test('another link to the same address is never marked', async () => {
    const at = mount(<><Link to="/t/a">First</Link><Link to="/t/a">Second</Link></>);
    await press('First');
    unmarked('Second');
    await tick(150);
    expect(link('First')).toHaveAttribute('data-kb-waiting');
    unmarked('Second');
    await at.land();
    unmarked('Second');
  });

  test('pressed while another link\'s load is out, the mark is on the second alone', async () => {
    mount(<><Link to="/t/a">First</Link><Link to="/t/b">Second</Link></>);
    await press('First');
    await tick(150);
    expect(link('First')).toHaveAttribute('data-kb-waiting');
    await press('Second');
    unmarked('First');
    expect(link('Second')).toHaveAttribute('data-kb-pending', '');
    await tick(150);
    expect(link('Second')).toHaveAttribute('data-kb-waiting');
    unmarked('First');
  });

  test('a link given a source marks a load that names it, whoever started it', async () => {
    function Elsewhere() {
      const navigate = useNavigate();
      return <button type="button" onClick={() => navigate('/t/a', { source: 'mine' })}>go</button>;
    }
    const at = mount(<><Link to="/t/z" source="mine">Mine</Link><Elsewhere /></>);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'go' })); });
    expect(link('Mine')).toHaveAttribute('data-kb-pending', '');
    await tick(150);
    expect(link('Mine')).toHaveAttribute('data-kb-waiting');
    await at.land();
    unmarked('Mine');
  });
});

for (const [where, waits] of [['outside GlassWaits', null], ['with GlassWaits false', false]] as const) {
  test(`${where}, a pressed link is never marked [holds]`, async () => {
    const at = mount(<><Link to="/t/a">Inline</Link><Link to="/t/b" style={{ display: 'block' }}>Block</Link></>, waits);
    for (const name of ['Inline', 'Block']) {
      await press(name);
      unmarked(name);
      await tick(150);
      unmarked(name);
      await tick(1000);
      unmarked(name);
      await at.land();
      unmarked(name);
    }
  });
}
