/**
 * Acceptance tests for Unfollow on Alerts while its call is out (Task 7): the button is busy and keeps focus, and a second
 * press calls nothing more.
 * Boundary: engine/ui/alerts/Alerts.tsx, engine/ui/data/fake.ts, engine/ui/data/api.ts, engine/ui/context.tsx,
 * engine/ui/router.tsx.
 */
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { AlertsScreen } from './Alerts.tsx';

const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 10, 2);

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test('while the unfollow is out its button is busy with focus, and a second press calls nothing more', async () => {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', pipe, 'best ink color', 'opening', { at: T0 + HOUR });
  fake.seed.post(thread, spritey, 'more words', { at: T0 + 2 * HOUR });
  fake.signInAs(me);
  const doc = await fake.alertsPage(null);
  const boot = await fake.boot();
  const spy = vi.spyOn(fake, 'follow').mockImplementation(() => new Promise(() => {}));
  renderIn(fake, <AlertsScreen doc={doc} />, { path: '/alerts', boot });
  const unfollow = await screen.findByRole('button', { name: 'Unfollow \u2018best ink color\u2019' });
  await userEvent.click(unfollow);
  await waitFor(() => expect(spy).toHaveBeenCalledWith(thread, false));
  expect(unfollow).toHaveAttribute('aria-busy', 'true');
  expect(unfollow).toHaveFocus();
  await userEvent.click(unfollow);
  expect(spy).toHaveBeenCalledTimes(1);
});
