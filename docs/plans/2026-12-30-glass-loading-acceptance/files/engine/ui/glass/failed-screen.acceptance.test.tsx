/**
 * Acceptance tests for a failed load as a new screen (Task 10): focus and scroll as the error screen lands and as Try again
 * reads, and what a second failure says.
 * Boundary: engine/ui/glass/Page.tsx, engine/ui/glass/Unavailable.tsx, engine/ui/routes.tsx, engine/ui/router.tsx,
 * engine/ui/context.tsx, engine/ui/glass/prepared.ts.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Link } from '../router.tsx';
import { Routes, type Failures, type Route } from '../routes.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Page } from './Page.tsx';
import { PREPARED_FAILED } from './prepared.ts';
import { GlassCannotDisplay } from './Unavailable.tsx';

/* jsdom has no scrolling: the move to the top is watched instead. */
const scrolled = vi.fn();
beforeEach(() => { localStorage.clear(); scrolled.mockReset(); vi.stubGlobal('scrollTo', scrolled); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const failures: Failures = {
  display: ({ kind, onRetry }) => <GlassCannotDisplay kind={kind} onRetry={onRetry} />,
  find: () => <p>nothing there</p>,
};

/** The page at /settings?section=account, landed; every later load is held for the test to land or fail. */
async function open() {
  const held: { readonly land: () => void; readonly fail: () => void }[] = [];
  let first = true;
  const load: Route['load'] = ({ query }) => {
    const doc = query.get('section') ?? 'other';
    if (first) { first = false; return Promise.resolve(doc); }
    return new Promise((resolve, reject) => { held.push({ land: () => resolve(doc), fail: () => reject(new Error('down')) }); });
  };
  const render = (_: unknown, doc?: unknown) => (
    <>
      <h1>Section {String(doc)}</h1>
      <Link to="/settings?section=board">board</Link>
      <Link to="/other">elsewhere</Link>
    </>
  );
  const routes: Route[] = [
    { path: '/settings', key: (_p, q) => q.get('section') ?? '', load, render },
    { path: '/other', load, render },
  ];
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('me'));
  renderIn(fake, <Page surface="settings"><Routes routes={routes} failures={failures} /></Page>, { path: '/settings?section=account' });
  await screen.findByRole('heading', { name: 'Section account' });
  scrolled.mockClear();
  const settle = async (what: 'land' | 'fail') => {
    await waitFor(() => expect(held.length).toBeGreaterThan(0));
    await act(async () => { held.shift()![what](); });
  };
  return { main: screen.getByRole('main'), settle };
}

/** The page after its link's load has failed. */
async function failed() {
  const page = await open();
  await userEvent.click(screen.getByRole('link', { name: 'board' }));
  await page.settle('fail');
  const again = await screen.findByRole('button', { name: 'Try again' });
  return { ...page, again };
}

test('a load that fails moves focus to main and scrolls the window to its top', async () => {
  const { main } = await failed();
  expect(main).toHaveFocus();
  expect(scrolled).toHaveBeenCalledWith(0, 0);
});

test('Try again is busy with focus while its load is out; landing, the screen has focus on main at its top', async () => {
  const { main, settle, again } = await failed();
  scrolled.mockClear();
  await userEvent.click(again);
  expect(again).toHaveAttribute('aria-busy', 'true');
  expect(again).toHaveFocus();
  await settle('land');
  expect(await screen.findByRole('heading', { name: 'Section board' })).toBeInTheDocument();
  expect(main).toHaveFocus();
  expect(scrolled).toHaveBeenCalledWith(0, 0);
});

test('Try again failing too leaves the button at rest with focus, moves and scrolls nothing, and says so in an alert until the next press', async () => {
  const { main, settle, again } = await failed();
  const panel = () => document.querySelector<HTMLElement>('.kb-glass-unavailable-panel')!;
  expect(screen.queryByText(PREPARED_FAILED)).toBeNull();
  scrolled.mockClear();
  await userEvent.click(again);
  expect(again).toHaveAttribute('aria-busy', 'true');
  await settle('fail');
  const alert = await within(panel()).findByRole('alert');
  expect(alert).toHaveTextContent(PREPARED_FAILED);
  const button = screen.getByRole('button', { name: 'Try again' });
  expect(button).not.toHaveAttribute('aria-busy');
  expect(button).toHaveFocus();
  expect(main).not.toHaveFocus();
  expect(scrolled).not.toHaveBeenCalled();
  await userEvent.click(button);
  expect(screen.queryByText(PREPARED_FAILED)).toBeNull();
});

test('a change of section that lands moves neither focus nor scroll [holds]', async () => {
  const { main, settle } = await open();
  const link = screen.getByRole('link', { name: 'board' });
  await userEvent.click(link);
  await settle('land');
  await screen.findByRole('heading', { name: 'Section board' });
  expect(main).not.toHaveFocus();
  expect(scrolled).not.toHaveBeenCalled();
});

test('a move to another path that fails moves focus to main and scrolls once [holds]', async () => {
  const { main, settle } = await open();
  await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
  await settle('fail');
  await screen.findByRole('button', { name: 'Try again' });
  expect(main).toHaveFocus();
  expect(scrolled).toHaveBeenCalledTimes(1);
  expect(scrolled).toHaveBeenCalledWith(0, 0);
});
