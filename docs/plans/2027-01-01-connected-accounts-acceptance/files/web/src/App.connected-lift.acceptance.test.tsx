/**
 * Acceptance for Task 8 (case 3) of docs/plans/2027-01-01-connected-accounts-plan.md: the lift. Read as a deployed build reads it
 * (the mode is `production` before anything of the app is imported), the way in and the Settings row are there.
 */
import { afterAll, beforeAll, expect, test, vi } from 'vitest';

const WAIT = { timeout: 8_000 };

let lib: typeof import('@testing-library/react');
let appModule: typeof import('./App.tsx');
let fakes: typeof import('../../engine/ui/data/fake.ts');
let demos: typeof import('./demo.ts');
let settingsModule: typeof import('./data/settings.ts');
let instances: typeof import('../../instances/divided-world/index.ts');

beforeAll(async () => {
  vi.stubEnv('MODE', 'production');
  vi.resetModules();
  vi.stubGlobal('scrollTo', () => undefined);
  lib = await import('@testing-library/react');
  appModule = await import('./App.tsx');
  fakes = await import('../../engine/ui/data/fake.ts');
  demos = await import('./demo.ts');
  settingsModule = await import('./data/settings.ts');
  instances = await import('../../instances/divided-world/index.ts');
}, 60_000);

afterAll(() => {
  lib.cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('3. as deployed, Sign in has the button and Settings has the row', async () => {
  const { cleanup, render, screen } = lib;
  const { App } = appModule;
  const fake = fakes.createFake({ instance: instances.instance, settings: settingsModule.fallbackSettings });
  const demo = demos.seedDemo(fake);

  await fake.signOut();
  window.history.pushState(null, '', '/sign-in');
  render(<App api={fake} />);
  await screen.findByRole('button', { name: 'Send a code' }, WAIT);
  expect(await screen.findByRole('button', { name: 'Continue with Discord' }, WAIT)).toBeInTheDocument();

  cleanup();
  fake.signInAs(demo.me);
  window.history.pushState(null, '', '/settings?section=account');
  render(<App api={fake} />);
  expect(await screen.findByRole('group', { name: 'Connected accounts' }, WAIT)).toBeInTheDocument();
}, 45_000);
