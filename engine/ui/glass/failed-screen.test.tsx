/**
 * A failed load as a new screen (Page.tsx, Unavailable.tsx), past the acceptance tests: what counts as a turn into or out of a failure, and
 * what Try again says when its read is stopped, or when another address fails in its place.
 */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Link, useRouterAccount } from '../router.tsx';
import { Routes, type Failures, type Route } from '../routes.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import * as enter from './enter.ts';
import { Page } from './Page.tsx';
import { PREPARED_FAILED } from './prepared.ts';
import { GlassCannotDisplay, GlassCannotFind } from './Unavailable.tsx';

vi.mock('./enter.ts', async (orig) => {
  const real = await orig<typeof import('./enter.ts')>();
  return { ...real, enterScreen: vi.fn(real.enterScreen) };
});

/* jsdom has no scrolling: the move to the top is watched instead. */
const scrolled = vi.fn();
beforeEach(() => { scrolled.mockReset(); vi.mocked(enter.enterScreen).mockClear(); vi.stubGlobal('scrollTo', scrolled); });
afterEach(() => { vi.unstubAllGlobals(); });

const failures: Failures = {
  display: ({ kind, onRetry }) => <GlassCannotDisplay kind={kind} onRetry={onRetry} />,
  find: () => <GlassCannotFind />,
};

/** Names the account to the router, as the app does; the button signs another one in under the page. */
function Account() {
  const [id, setId] = useState('a');
  useRouterAccount(id);
  return <button type="button" onClick={() => setId('b')}>other account</button>;
}

/** The page at `path`. Every load is held: `settle` ends the oldest one out as it is told to. */
async function open(path: string) {
  const held: { readonly resolve: (doc: unknown) => void; readonly reject: (e: Error) => void }[] = [];
  const load = () => new Promise<unknown>((resolve, reject) => { held.push({ resolve, reject }); });
  const links = (name: string) => () => <h1>{name}</h1>;
  const routes: Route[] = [
    { path: '/settings', key: (_p, q) => q.get('section') ?? '', load, render: links('settings') },
    /* As the app's contact page: a route with no key of its own. */
    { path: '/contact', load, render: links('contact') },
    { path: '/season', key: () => 'season', load, render: links('season') },
  ];
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('me'));
  renderIn(fake, (
    <>
      <Account />
      <Page surface="settings"><Routes routes={routes} failures={failures} /></Page>
      <Link to="/settings?section=sound">sound</Link>
      <Link to="/settings?section=board">board</Link>
      <Link to="/season">season</Link>
    </>
  ), { path });
  await screen.findByRole('navigation', { name: 'Menu' });
  const settle = async (how: 'land' | 'fail' | 'nothing') => {
    await waitFor(() => expect(held.length).toBeGreaterThan(0));
    await act(async () => { const one = held.shift()!; if (how === 'fail') one.reject(new Error('down')); else one.resolve(how === 'land' ? 'doc' : null); });
  };
  return { settle };
}
const press = (name: string) => userEvent.click(screen.getByRole('link', { name }));
const again = () => screen.getByRole('button', { name: 'Try again' });
const main = () => screen.getByRole('main');
/** How many screens have entered, the first included. */
const entered = () => vi.mocked(enter.enterScreen).mock.calls.length;

describe('what counts as a new screen', () => {
  test('a load that fails within one path enters as a screen of its own, and so does the one Try again brings; a second failure does not', async () => {
    const { settle } = await open('/settings');
    await settle('land');
    expect(entered()).toBe(1);
    await press('board');
    await settle('fail');
    expect(entered()).toBe(2);
    await userEvent.click(again());
    await settle('fail');
    expect(entered()).toBe(2);
    await userEvent.click(again());
    await settle('land');
    await screen.findByRole('heading', { name: 'settings' });
    expect(entered()).toBe(3);
  });

  test('an address that finds nothing is a failure too', async () => {
    const { settle } = await open('/settings');
    await settle('land');
    await press('board');
    await settle('nothing');
    await screen.findByRole('heading', { name: 'There\'s nothing here' });
    expect(main()).toHaveFocus();
    expect(scrolled.mock.calls).toEqual([[0, 0]]);
  });

  test('a Try again that finds nothing is a turn from the one error screen to the other, since the button pressed goes', async () => {
    const { settle } = await open('/settings');
    await settle('fail');
    await userEvent.click(again());
    await settle('nothing');
    await screen.findByRole('heading', { name: 'There\'s nothing here' });
    expect(entered()).toBe(2);
    expect(main()).toHaveFocus();
    expect(scrolled.mock.calls).toEqual([[0, 0]]);
  });

  test('the first page failing is that page landing: no second screen, no scroll and no focus; the page Try again brings has all three', async () => {
    const { settle } = await open('/settings');
    await settle('fail');
    await screen.findByRole('button', { name: 'Try again' });
    expect(entered()).toBe(1);
    expect(main()).not.toHaveFocus();
    expect(scrolled).not.toHaveBeenCalled();
    await userEvent.click(again());
    await settle('land');
    await screen.findByRole('heading', { name: 'settings' });
    expect(entered()).toBe(2);
    expect(main()).toHaveFocus();
    expect(scrolled.mock.calls).toEqual([[0, 0]]);
  });

  test('a route with no key of its own turns out of its failure as the others do', async () => {
    const { settle } = await open('/contact');
    await settle('fail');
    await userEvent.click(again());
    await settle('land');
    await screen.findByRole('heading', { name: 'contact' });
    expect(entered()).toBe(2);
    expect(main()).toHaveFocus();
  });

  test('a move to another path counts once, into a failure and out of one', async () => {
    const { settle } = await open('/settings');
    await settle('land');
    await press('season');
    await settle('fail');
    expect(entered()).toBe(2);
    expect(scrolled.mock.calls).toEqual([[0, 0]]);
    await press('sound');
    await settle('land');
    await screen.findByRole('heading', { name: 'settings' });
    expect(entered()).toBe(3);
    expect(scrolled.mock.calls).toEqual([[0, 0], [0, 0]]);
  });

  test('a page read again for another account is the same screen, blank or not; failing then is a turn', async () => {
    const { settle } = await open('/settings');
    await settle('land');
    await userEvent.click(screen.getByRole('button', { name: 'other account' }));
    expect(screen.queryByRole('heading', { name: 'settings' })).toBeNull();
    expect(entered()).toBe(1);
    await settle('fail');
    await screen.findByRole('button', { name: 'Try again' });
    expect(entered()).toBe(2);
    expect(main()).toHaveFocus();
  });

  test('a failed page read again for another account, and failing, stays the one screen', async () => {
    const { settle } = await open('/settings');
    await settle('fail');
    await userEvent.click(screen.getByRole('button', { name: 'other account' }));
    await settle('fail');
    await screen.findByRole('button', { name: 'Try again' });
    expect(entered()).toBe(1);
    expect(main()).not.toHaveFocus();
  });
});

describe('Try again', () => {
  const fail = async (path = '/settings?section=board') => {
    const page = await open(path);
    await page.settle('fail');
    await screen.findByRole('button', { name: 'Try again' });
    return page;
  };
  const said = () => screen.queryByRole('alert')?.textContent ?? null;

  test('stopped with Escape, it is at rest with focus, and says nothing failed', async () => {
    const { settle } = await fail();
    await userEvent.click(again());
    await settle('fail');
    expect(said()).toBe(PREPARED_FAILED);
    await userEvent.click(again());
    expect(again()).toHaveAttribute('aria-busy', 'true');
    await userEvent.keyboard('{Escape}');
    expect(again()).not.toHaveAttribute('aria-busy');
    expect(again()).toHaveFocus();
    expect(said()).toBeNull();
  });

  test('it waits for its own address, a fragment included, and not for a link pressed beside it', async () => {
    await fail('/settings?section=board#end');
    await press('sound');
    expect(again()).not.toHaveAttribute('aria-busy');
    await userEvent.click(again());
    expect(again()).toHaveAttribute('aria-busy', 'true');
  });

  test('another address that fails in its place is a first failure: nothing is said', async () => {
    const { settle } = await fail();
    await userEvent.click(again());
    await settle('fail');
    expect(said()).toBe(PREPARED_FAILED);
    await press('sound');
    await settle('fail');
    expect(window.location.search).toBe('?section=sound');
    expect(said()).toBeNull();
    await userEvent.click(again());
    await settle('fail');
    expect(said()).toBe(PREPARED_FAILED);
  });

  test('the first address again, from another that failed, is a first failure too', async () => {
    const { settle } = await fail('/settings?section=sound');
    await press('board');
    await settle('fail');
    await press('sound');
    await settle('fail');
    expect(window.location.search).toBe('?section=sound');
    expect(said()).toBeNull();
  });
});
