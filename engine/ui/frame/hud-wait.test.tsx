/**
 * The HUD's waits past the plan's browser acceptance (e2e/loading-hud.acceptance.spec.ts): when each control's mark comes and goes, that
 * a second press on Menu leaves the first load alone, which row of the account menu is marked, and what is drawn while the flag is dark.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PlayProvider } from '../cards/play.tsx';
import { Routes, type Route } from '../routes.tsx';
import { useNavigation } from '../router.tsx';
import { buildWorld, renderIn, testGlass } from '../test-world.tsx';
import { Hud } from './Hud.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => {
  localStorage.clear();
  where.value = 'dev';
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const press = (el: HTMLElement) => act(async () => { fireEvent.click(el); });
const el = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const meter = (selector: string) => el(selector).querySelector('.kb-spinner');

/** The HUD on a board whose other screens load until `land` or `fail` is called. */
async function board() {
  const loads: { readonly signal: AbortSignal; readonly land: (doc: unknown) => void; readonly fail: (e: unknown) => void }[] = [];
  const startedAt: { current: number | null } = { current: null };
  function Started() { startedAt.current = useNavigation().pending?.startedAt ?? null; return null; }
  const load = ({ signal }: { readonly signal: AbortSignal }) => new Promise<unknown>((land, fail) => { loads.push({ signal, land, fail }); });
  const routes: Route[] = [
    { path: '/', render: () => <PlayProvider><Hud /><Started /></PlayProvider> },
    ...['/log', '/alerts', '/characters', '/settings'].map((path): Route => ({ path, load, key: () => path, render: () => <p>there</p> })),
  ];
  const fake = buildWorld();
  const me = fake.seed.account('me', { seasoned: true });
  fake.seed.character(me, 'Pipewrench', 'face');
  fake.signInAs(me);
  window.history.replaceState(null, '', '/');
  /* No stylesheet is read here, and a link's form is read from its display. */
  renderIn(fake, <><style>{'.kb-hud-orbs, .kb-account-item { display: block; }'}</style><Routes routes={routes} /></>, { glass: testGlass });
  await tick(0);
  return { fake, loads, startedAt };
}

describe('the orbs', () => {
  test('are marked as a box from 150 ms, with the line and never the meter', async () => {
    await board();
    await press(el('.kb-hud-orbs'));
    await tick(149);
    expect(el('.kb-hud-orbs')).not.toHaveAttribute('data-kb-waiting');
    expect(meter('.kb-hud-orbs')).toBeNull();
    await tick(1);
    expect(el('.kb-hud-orbs')).toHaveAttribute('data-kb-waiting', 'box');
    expect(el('.kb-hud-orbs').querySelector('.kb-wait-line')).not.toBeNull();
    expect(meter('.kb-hud-orbs')).toBeNull();
  });

  test('dark, they have the meter from the press and no mark', async () => {
    where.value = 'deployed';
    await board();
    await press(el('.kb-hud-orbs'));
    expect(meter('.kb-hud-orbs')).not.toBeNull();
    await tick(200);
    expect(el('.kb-hud-orbs')).not.toHaveAttribute('data-kb-waiting');
    expect(el('.kb-hud-orbs').querySelector('.kb-wait-line')).toBeNull();
  });
});

test('the orbs have the room under them that the line stands in, and dark they have none', async () => {
  await board();
  expect(el('.kb-hud-orbs')).toHaveClass('kb-hud-orbs', 'kb-glass-lit', 'kb-hud-orbs--footed', { exact: true });
  cleanup();
  where.value = 'deployed';
  await board();
  expect(el('.kb-hud-orbs')).toHaveClass('kb-hud-orbs', 'kb-glass-lit', { exact: true });
});

describe.each(['.kb-hud-menu', '.kb-hud-alerts'])('%s', (control) => {
  test('is busy from the press, swaps for one meter at 150 ms, and is at rest when the load is stopped', async () => {
    await board();
    await press(el(control));
    expect(el(control)).toHaveAttribute('aria-busy', 'true');
    await tick(149);
    expect(el(control)).not.toHaveAttribute('data-kb-waiting');
    expect(meter(control)).toBeNull();
    await tick(1);
    expect(el(control)).toHaveAttribute('data-kb-waiting', 'own');
    expect(el(control).querySelectorAll('.kb-hud-wait > .kb-spinner')).toHaveLength(1);
    expect(el(control).querySelector('.kb-wait-line')).toBeNull();
    await act(async () => { fireEvent.keyDown(document.body, { key: 'Escape' }); });
    expect(el(control)).not.toHaveAttribute('data-kb-waiting');
    expect(el(control)).not.toHaveAttribute('aria-busy');
    expect(meter(control)).toBeNull();
  });

  test('dark, swaps at the press', async () => {
    where.value = 'deployed';
    await board();
    await press(el(control));
    expect(el(control)).toHaveAttribute('data-kb-waiting', 'own');
    expect(meter(control)).not.toBeNull();
  });
});

describe('a second press on Menu', () => {
  test('while its load is out leaves that load as it was', async () => {
    const at = await board();
    await press(el('.kb-hud-menu'));
    const first = at.startedAt.current;
    expect(first).not.toBeNull();
    await tick(300);
    await press(el('.kb-hud-menu'));
    expect(at.startedAt.current).toBe(first);
    expect(at.loads).toHaveLength(1);
    expect(at.loads[0]!.signal.aborted).toBe(false);
  });

  test('after the load was stopped starts one', async () => {
    const at = await board();
    await press(el('.kb-hud-menu'));
    await act(async () => { fireEvent.keyDown(document.body, { key: 'Escape' }); });
    expect(at.loads[0]!.signal.aborted).toBe(true);
    await press(el('.kb-hud-menu'));
    expect(at.loads).toHaveLength(2);
  });

  test('while another control\'s load is out takes its place', async () => {
    const at = await board();
    await press(el('.kb-hud-alerts'));
    await press(el('.kb-hud-menu'));
    expect(at.loads[0]!.signal.aborted).toBe(true);
    expect(at.loads).toHaveLength(2);
    expect(el('.kb-hud-alerts')).not.toHaveAttribute('aria-busy');
    expect(el('.kb-hud-menu')).toHaveAttribute('aria-busy', 'true');
  });
});

describe('the account menu', () => {
  const row = (name: string) => within(screen.getByRole('menu')).getByRole('menuitem', { name });
  const choose = async (name: string) => { await press(el('.kb-hud-avatar')); await press(row(name)); };

  test.each(['My characters', 'Settings'])('a chosen %s waits on the avatar, whose meter comes at 150 ms', async (name) => {
    await board();
    await choose(name);
    expect(el('.kb-hud-avatar')).toHaveAttribute('aria-busy', 'true');
    await tick(149);
    expect(meter('.kb-hud-avatar')).toBeNull();
    await tick(1);
    expect(meter('.kb-hud-avatar')).not.toBeNull();
  });

  test('opened again while a page is out, it marks the row that was chosen and no other', async () => {
    await board();
    await choose('Settings');
    await press(el('.kb-hud-avatar'));
    await tick(150);
    expect(row('Settings')).toHaveAttribute('data-kb-waiting', 'box');
    expect(row('My characters')).not.toHaveAttribute('data-kb-pending');
    expect(row('My characters')).not.toHaveAttribute('data-kb-waiting');
  });

  test('a slow sign-out has the line along its row, and dark the meter at its end', async () => {
    const at = await board();
    at.fake.signOut = () => new Promise<void>(() => undefined);
    await choose('Sign out');
    expect(row('Sign out')).toHaveAttribute('aria-busy', 'true');
    await tick(149);
    expect(row('Sign out').querySelector('.kb-wait-line')).toBeNull();
    await tick(1);
    expect(row('Sign out').querySelector('.kb-wait-line')).not.toBeNull();
    expect(row('Sign out').querySelector('.kb-spinner')).toBeNull();
    cleanup();
    where.value = 'deployed';
    const dark = await board();
    dark.fake.signOut = () => new Promise<void>(() => undefined);
    await choose('Sign out');
    expect(row('Sign out').querySelector('.kb-spinner')).not.toBeNull();
    await tick(200);
    expect(row('Sign out').querySelector('.kb-wait-line')).toBeNull();
  });
});
