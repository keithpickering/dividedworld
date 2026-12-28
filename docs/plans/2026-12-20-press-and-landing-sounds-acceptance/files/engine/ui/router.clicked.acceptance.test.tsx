/**
 * Acceptance (the press-and-landing-sounds plan, Task 3): a `navigate` asked with `clicked: true` is told with `clicked: true`; one asked
 * without it, and a press of a router `Link`, are told with `clicked` not `true`.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { Link, RouterProvider, useMoveStart, useNavigate, useRouterInternals, type MoveStart, type NavigateOptions, type RouteLike } from './router.tsx';

const ROUTES: readonly RouteLike[] = [{ path: '/' }, { path: '/plain/:x' }, { path: '/t/:id' }];

let told: MoveStart[] = [];
let nav: ReturnType<typeof useNavigate>;
/* `clicked` is not on the base's types: it is added to the options, and read off a told move, through a cast. */
const clickedOption = (clicked: boolean): NavigateOptions => ({ clicked }) as unknown as NavigateOptions;
const clickedOf = (s: MoveStart) => (s as unknown as { clicked?: boolean }).clicked;

function Capture() {
  nav = useNavigate();
  const { attach } = useRouterInternals();
  useEffect(() => { attach(ROUTES); }, [attach]);
  return null;
}
function Probe() { useMoveStart((s) => { told.push(s); }); return null; }

const mount = async (path: string) => {
  window.history.replaceState(null, '', path);
  render(<RouterProvider><Probe /><Capture /><Link to="/t/4">Go to four</Link></RouterProvider>);
  await act(async () => {});
};

beforeEach(() => { told = []; window.history.replaceState(null, '', '/'); });
afterEach(cleanup);

describe('a navigate is told whether it was a click', () => {
  test('asked with clicked: true, it is told with clicked: true', async () => {
    await mount('/plain/a');
    act(() => nav('/t/4', clickedOption(true)));
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'navigate', to: '/t/4', replace: false });
    expect(clickedOf(told[0]!)).toBe(true);
  });

  test('asked with clicked: true and replace, it is told with both', async () => {
    await mount('/plain/a');
    act(() => nav('/t/4', Object.assign({ replace: true }, clickedOption(true))));
    expect(told).toHaveLength(1);
    expect(told[0]!.replace).toBe(true);
    expect(clickedOf(told[0]!)).toBe(true);
  });

  test('[holds] asked with no options, it is told with clicked not true', async () => {
    await mount('/plain/a');
    act(() => nav('/t/4'));
    expect(told).toHaveLength(1);
    expect(clickedOf(told[0]!)).not.toBe(true);
  });

  test('[holds] asked with clicked: false, it is told with clicked not true', async () => {
    await mount('/plain/a');
    act(() => nav('/t/4', clickedOption(false)));
    expect(told).toHaveLength(1);
    expect(clickedOf(told[0]!)).not.toBe(true);
  });

  test('[holds] a press of a router Link is told with clicked not true', async () => {
    await mount('/plain/a');
    await userEvent.click(screen.getByText('Go to four'));
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'navigate', to: '/t/4' });
    expect(clickedOf(told[0]!)).not.toBe(true);
  });
});
