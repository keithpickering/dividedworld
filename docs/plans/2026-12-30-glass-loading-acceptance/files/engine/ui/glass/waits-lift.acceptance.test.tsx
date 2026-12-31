/**
 * Acceptance: the lift (docs/plans/2026-12-30-glass-loading-plan.md, Task 12). Held: read as a deployed build reads it (the
 * mode is `production` before anything of the engine is imported), a waiting link holds no meter and the corner is there.
 */
import { afterAll, beforeAll, expect, test, vi } from 'vitest';

let lib: typeof import('@testing-library/react');
let world: typeof import('../test-world.tsx');
let routing: typeof import('../routes.tsx');
let page: typeof import('./Page.tsx');
let glassLink: typeof import('./Link.tsx');

beforeAll(async () => {
  vi.stubEnv('MODE', 'production');
  vi.resetModules();
  vi.stubGlobal('scrollTo', () => undefined);
  lib = await import('@testing-library/react');
  world = await import('../test-world.tsx');
  routing = await import('../routes.tsx');
  page = await import('./Page.tsx');
  glassLink = await import('./Link.tsx');
});

afterAll(() => {
  lib.cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('a deployed build shows the new wait: the link waits with no meter, and the corner is on', async () => {
  const { act, fireEvent, screen } = lib;
  const { Page } = page;
  const { GlassLink } = glassLink;
  const { Routes } = routing;
  const routes = [
    { path: '/', render: () => <p>start words</p> },
    { path: '/t', load: () => new Promise<unknown>(() => undefined), key: () => 't', render: () => <p>there</p> },
  ];
  world.renderInWorld(<Page surface="settings"><GlassLink to="/t">onward</GlassLink><Routes routes={routes} /></Page>, {
    path: '/',
    seed: (fake) => fake.signInAs(fake.seed.account('me')),
  });
  const link = await screen.findByRole('link', { name: 'onward' });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
  await act(async () => { fireEvent.click(link); });
  await act(async () => { await vi.advanceTimersByTimeAsync(150); });
  expect(link.hasAttribute('data-kb-waiting')).toBe(true);
  expect(link.querySelector('.kb-spinner')).toBeNull();
  expect(document.querySelector('.kb-glass-menu-corner[data-kb-on]')).not.toBeNull();
});
