/**
 * Acceptance: the corner plate (docs/plans/2026-12-30-glass-loading-plan.md, Task 2). Held on a glass screen, on a fake
 * clock: the corner for every move once it is shown, nothing for a silent re-read, and what the page's own status says.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { useNavigate, useRouterInternals } from '../router.tsx';
import { Routes, type Route } from '../routes.tsx';
import { renderInWorld } from '../test-world.tsx';
import { GlassButton } from './Button.tsx';
import { GlassLink } from './Link.tsx';
import { Page } from './Page.tsx';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

function Controls() {
  const navigate = useNavigate();
  const { retry } = useRouterInternals();
  return (
    <>
      <GlassLink to="/x/link">content link</GlassLink>
      <GlassButton to="/x/button">content button</GlassButton>
      <button type="button" onClick={() => navigate('/x/nav')}>navigate</button>
      <button type="button" onClick={retry}>read again</button>
    </>
  );
}

async function mount(menu = true) {
  vi.stubGlobal('scrollTo', () => undefined);
  const loads: { resolve: (doc: unknown) => void; reject: (error: unknown) => void }[] = [];
  const load = () => new Promise<unknown>((resolve, reject) => { loads.push({ resolve, reject }); });
  const routes: Route[] = [
    { path: '/', render: () => <p>start words</p> },
    { path: '/log', load, key: () => 'log', render: () => <p>log words</p> },
    { path: '/season', load, key: () => 'season', render: () => <p>season words</p> },
    { path: '/x/:id', load, key: (p) => p.id!, render: (p) => <p>words of {p.id}</p> },
  ];
  renderInWorld(<Page surface="settings" menu={menu}><Controls /><Routes routes={routes} /></Page>, { path: '/', seed: (fake) => fake.signInAs(fake.seed.account('me')) });
  await screen.findByText('start words');
  if (menu) await within(screen.getByRole('navigation', { name: 'Menu' })).findByRole('link', { name: 'Season' });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
  return {
    loads: () => loads.length,
    land: async () => { await act(async () => { loads.at(-1)!.resolve('doc'); }); },
    fail: async () => { await act(async () => { loads.at(-1)!.reject(new Error('refused')); }); },
  };
}

const press = (el: Element) => act(async () => { fireEvent.click(el); });
const tab = (name: string) => within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('link', { name });
const inMain = (role: 'link' | 'button', name: string) => within(screen.getByRole('main')).getAllByRole(role, { name }).at(-1)!;
const corner = () => document.querySelector('.kb-glass-menu-corner[data-kb-on]');
const status = () => document.querySelector('main')!.parentElement!.querySelector(':scope > [role="status"]')!;

const began = [
  ['a tab', () => tab('Season')],
  ['a GlassLink in the content', () => inMain('link', 'content link')],
  ['a GlassButton with to', () => inMain('link', 'content button')],
  ['a navigate with no source', () => inMain('button', 'navigate')],
] as const;

/** Presses, and holds that there is no corner for 150 ms and one with one meter from then. */
async function shownAfter(el: Element) {
  await press(el);
  expect(corner()).toBeNull();
  await tick(149);
  expect(corner()).toBeNull();
  await tick(1);
  expect(corner()).not.toBeNull();
  expect(corner()!.querySelectorAll('.kb-spinner')).toHaveLength(1);
}

describe('the corner', () => {
  for (const [what, control] of began) {
    test(`is there once the move of ${what} is shown, and not in its first 150 ms`, async () => {
      const at = await mount();
      await shownAfter(control());
      await tick(1000);
      await at.land();
      await tick(0);
      expect(corner()).toBeNull();
    });
  }

  test('is not there at all for a move that lands inside 150 ms', async () => {
    const at = await mount();
    for (const control of [() => tab('Season'), () => inMain('link', 'content link')]) {
      await press(control());
      expect(corner()).toBeNull();
      await tick(100);
      expect(corner()).toBeNull();
      await at.land();
      expect(corner()).toBeNull();
      await tick(1000);
      expect(corner()).toBeNull();
    }
  });

  test('stays 400 ms once there, while a move that lands 50 ms after it showed draws the new screen at once', async () => {
    const at = await mount();
    await shownAfter(tab('Season'));
    await tick(50);
    await at.land();
    expect(screen.getByText('season words')).toBeInTheDocument();
    expect(corner()).not.toBeNull();
    await tick(349);
    expect(corner()).not.toBeNull();
    await tick(1000);
    expect(corner()).toBeNull();
  });

  test('stays on without a break when a second press is made while it is shown', async () => {
    const at = await mount();
    await shownAfter(tab('Season'));
    let gone = false;
    const watch = new MutationObserver(() => { if (!corner()) gone = true; });
    watch.observe(document.body, { subtree: true, childList: true, attributes: true });
    await press(tab('My log'));
    expect(at.loads()).toBe(2);
    expect(corner()).not.toBeNull();
    await tick(149);
    expect(corner()).not.toBeNull();
    await tick(1000);
    watch.disconnect();
    expect(gone).toBe(false);
    expect(corner()).not.toBeNull();
  });

  for (const [what, control] of began.slice(1)) {
    test(`is there on a page with no menu bar, for the move of ${what}`, async () => {
      await mount(false);
      expect(screen.queryByRole('navigation', { name: 'Menu' })).toBeNull();
      await shownAfter(control());
    });
  }
});

describe('a silent load', () => {
  for (const end of ['lands', 'fails', 'runs out of time'] as const) {
    test(`shows no corner, sets no aria-busy and says nothing, however long it takes, when it ${end}`, async () => {
      const at = await mount();
      await press(tab('Season'));
      await at.land();
      await tick(5000);
      expect(status()).toHaveTextContent('');
      const seen = new Set<string>();
      const look = () => {
        if (corner()) seen.add('the corner');
        if (screen.queryByRole('main')?.hasAttribute('aria-busy')) seen.add('aria-busy on main');
        if (status().textContent) seen.add(`status "${status().textContent}"`);
      };
      const watch = new MutationObserver(look);
      watch.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
      await press(inMain('button', 'read again'));
      expect(at.loads()).toBe(2);
      look();
      for (let i = 0; i < 6; i++) { await tick(1000); look(); }
      if (end === 'lands') await at.land();
      else if (end === 'fails') await at.fail();
      else await tick(30_000);
      look();
      await tick(1000);
      look();
      watch.disconnect();
      expect([...seen]).toEqual([]);
    });
  }
});

describe('the page\'s status', () => {
  test('says Loading once a move is shown, and Screen loaded when it lands', async () => {
    const at = await mount();
    await press(tab('Season'));
    expect(status()).toHaveTextContent('');
    await tick(149);
    expect(status()).toHaveTextContent('');
    await tick(1);
    expect(status()).toHaveTextContent(/^Loading$/);
    await at.land();
    expect(status()).toHaveTextContent(/^Screen loaded$/);
  });

  test('for a move that lands inside 150 ms says only Screen loaded [holds]', async () => {
    const at = await mount();
    const said = new Set<string>();
    const watch = new MutationObserver(() => { said.add(status().textContent ?? ''); });
    watch.observe(status(), { subtree: true, childList: true, characterData: true });
    await press(tab('Season'));
    await tick(100);
    await at.land();
    await tick(100);
    watch.disconnect();
    said.delete('');
    expect([...said]).toEqual(['Screen loaded']);
  });

  for (const end of ['is stopped', 'fails'] as const) {
    test(`is emptied when a shown move ${end}`, async () => {
      const at = await mount();
      await press(tab('Season'));
      await tick(150);
      expect(status()).toHaveTextContent(/^Loading$/);
      if (end === 'fails') await at.fail();
      else await act(async () => { fireEvent.keyDown(document.body, { key: 'Escape' }); });
      expect(status().textContent).toBe('');
    });
  }
});
