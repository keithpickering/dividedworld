/**
 * A board reached from the glass starts at its top (#1838). The app's shell swaps the glass's page for the board's frame on that move
 * (web/src/App.tsx, Shell), so the frame mounts afresh with the window still scrolled where the glass was; a move to a page starts at its top
 * (Frame.tsx), and the frame's first page is no exception unless its address names a fragment or the browser's back or forward brought it.
 */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { forgetBoard, rememberBoard, useBackToBoard } from '../glass/back.ts';
import { Link, useLocation } from '../router.tsx';
import { renderInWorld } from '../test-world.tsx';
import { Frame } from './Frame.tsx';

const signedIn = (fake: Fake) => fake.signInAs(fake.seed.account('me'));

/* jsdom has no scrolling: the page's move to its top is watched instead. */
const scrolled = vi.fn();
beforeEach(() => { scrolled.mockReset(); vi.stubGlobal('scrollTo', scrolled); });
afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); forgetBoard(); });

/* A glass page or a board page, as the app's shell draws one or the other: a move from the glass to a board mounts the frame afresh. */
function Crossing() {
  const { path } = useLocation();
  const back = useBackToBoard();
  if (path === '/guide') return <><Link to="/">out</Link><Link to="/#post-3">to a post</Link><button type="button" onClick={back}>Back</button></>;
  return <Frame><p>board</p></Frame>;
}

describe('a board reached from the glass', () => {
  /* The glass page was scrolled to its foot when it was left. */
  beforeEach(() => vi.stubGlobal('scrollY', 545));

  test('starts at its top, wherever the glass was scrolled', async () => {
    renderInWorld(<Crossing />, { path: '/guide', seed: signedIn });
    await userEvent.click(await screen.findByRole('link', { name: 'out' }));
    await screen.findByText('board');
    expect(scrolled).toHaveBeenCalledWith(0, 0);
  });

  test('an address with a fragment, or the browser\'s back, keeps its own scroll', async () => {
    renderInWorld(<Crossing />, { path: '/guide', seed: signedIn });
    await userEvent.click(await screen.findByRole('link', { name: 'to a post' }));
    await screen.findByText('board');
    expect(scrolled).not.toHaveBeenCalled();
    act(() => { window.history.pushState(null, '', '/guide'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await screen.findByRole('link', { name: 'out' });
    act(() => { window.history.pushState(null, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await screen.findByText('board');
    expect(scrolled).not.toHaveBeenCalled();
  });

  test('a document opened on a board at its top is not moved', async () => {
    vi.stubGlobal('scrollY', 0);
    renderInWorld(<Crossing />, { path: '/', seed: signedIn });
    await screen.findByText('board');
    expect(scrolled).not.toHaveBeenCalled();
  });

  test('a kept place on a page with no posts is brought back, and the frame does not take the board to its top under it', async () => {
    /* The board was left 545 down, with no post in view, and is tall enough to be brought back there. */
    rememberBoard('/', document);
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(3000);
    renderInWorld(<Crossing />, { path: '/guide', seed: signedIn });
    await userEvent.click(await screen.findByRole('button', { name: 'Back' }));
    await screen.findByText('board');
    await waitFor(() => expect(scrolled).toHaveBeenCalledWith(0, 545));
    expect(scrolled).not.toHaveBeenCalledWith(0, 0);
  });
});
