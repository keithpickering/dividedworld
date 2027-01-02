/** `/connect` and the Settings row as a story or a test draws them: one screen, with no hand above it (providers/hand.tsx). */
import { renderHook, screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { LoadedConnect } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { useConnectHand } from './providers/hand.tsx';
import { SettingsScreen } from './Settings.tsx';

beforeEach(() => localStorage.clear());

test('with nothing begun it says so, and the way on is Sign in', async () => {
  renderIn(buildWorld(), <LoadedConnect />, { path: '/connect?state=x&code=y' });
  expect(await screen.findByText('That did not finish. Start again.')).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
});

test('a screen with no hand above it keeps one of its own', () => {
  const { result, rerender } = renderHook(() => useConnectHand());
  const first = result.current;
  first.say({ kind: 'status', words: 'said' }, 'a');
  rerender();
  expect(result.current).toBe(first);
  expect(result.current.takeSaid('b')).toBeNull();
  expect(result.current.takeSaid('a')).toBeNull();
});

test('the row waits, and offers nothing, until the page has its document', async () => {
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('one'));
  renderIn(fake, <SettingsScreen />, { path: '/settings?section=account', instance: { ...testInstance, providers: ['discord'] }, boot: await fake.boot() });
  const row = await screen.findByRole('group', { name: 'Connected accounts' });
  expect(row.querySelector('[aria-busy="true"]')).not.toBeNull();
  expect(screen.queryByRole('button', { name: 'Connect Discord' })).toBeNull();
});
