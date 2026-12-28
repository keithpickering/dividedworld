/**
 * A new thread's stamp (the press-and-landing-sounds plan, Task 6): the press that starts a thread clicks once, the still stamp plays when
 * the thread's page first shows and never again, and its file is fetched while the form is open.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { keyedSound } from '../audio/test-sound.ts';
import { resetSound } from '../audio/sound.ts';
import { NavClick } from '../frame/NavClick.tsx';
import { LoadedThread } from '../loaded.tsx';
import { useLocation, useNavigate } from '../router.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { NewThread } from './NewThread.tsx';

beforeEach(() => { localStorage.clear(); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); resetSound(); });

const go: { navigate: ReturnType<typeof useNavigate> | null } = { navigate: null };
/** The board's form at `/b/general`, and the thread at its own address. */
function At({ boardId }: { readonly boardId: string }) {
  const { path } = useLocation();
  go.navigate = useNavigate();
  const thread = /^\/t\/([^/]+)$/u.exec(path)?.[1];
  return thread ? <LoadedThread thread={thread} /> : <NewThread board="general" boardId={boardId} />;
}

const settle = async () => { for (let i = 0; i < 10; i++) await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)); }); };

async function setup(o: { on?: boolean; named?: boolean; silent?: boolean } = {}) {
  const sound = keyedSound(o);
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'heel');
  fake.signInAs(me);
  /* The server answers after a moment, as a real one does: the press's mark is gone by then, so only `clicked` keeps the move quiet. */
  const start = fake.startThread.bind(fake);
  fake.startThread = async (...args) => { await new Promise<void>((resolve) => setTimeout(resolve, 30)); return start(...args); };
  const boardId = (await fake.boot()).boards.find((b) => b.slug === 'general')!.id;
  renderIn(fake, <><NavClick isGlass={() => false} /><At boardId={boardId} /></>, { ...(o.silent ? { sounds: sound.world.sounds } : sound.world), path: '/b/general' });
  await screen.findByRole('button', { name: 'Start a thread' });
  await sound.unlock();
  return sound;
}
async function openForm() {
  fireEvent.click(screen.getByRole('button', { name: 'Start a thread' }));
  await settle();
}
function fill() {
  fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'A new one' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'First post' }), { target: { value: 'Hello.' } });
}
const shown = async () => { await screen.findByRole('article', { name: /^Post 1 /u }); await settle(); };

describe('starting a thread', () => {
  test('the Start thread press is the one click, the still stamp plays when the page shows, and Back to it later plays nothing', async () => {
    const sound = await setup();
    await openForm();
    fill();
    sound.heard.length = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Start thread' }));
    await shown();
    expect(sound.heard).toEqual(['board.navigate', 'board.land-still']);
    sound.heard.length = 0;
    await act(async () => { go.navigate!('/b/general'); });
    await settle();
    await act(async () => { window.history.back(); });
    await shown();
    expect(sound.heard).not.toContain('board.land-still');
  });

  test('by Ctrl+Enter: the move clicks once, and the still stamp plays', async () => {
    const sound = await setup();
    await openForm();
    fill();
    sound.heard.length = 0;
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'First post' }), { key: 'Enter', ctrlKey: true });
    await shown();
    expect(sound.heard).toEqual(['board.navigate', 'board.land-still']);
  });

  test('the still stamp is fetched while the form is open, and not before', async () => {
    const sound = await setup();
    await settle();
    expect(sound.fetched).not.toContain('board.land-still');
    await openForm();
    expect(sound.fetched).toContain('board.land-still');
    expect(sound.heard).not.toContain('board.land-still');
  });

  test('with Interface sounds off, the form fetches no stamp', async () => {
    const sound = await setup({ on: false });
    await openForm();
    expect(sound.fetched).toEqual([]);
  });

  test('an instance that names no board sounds opens the form and starts the thread in silence', async () => {
    const sound = await setup({ silent: true });
    await openForm();
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Start thread' }));
    await shown();
    expect(sound.heard).toEqual([]);
  });

  test('an instance that names a click and no stamp clicks once and stamps nothing', async () => {
    const sound = await setup({ named: false });
    await openForm();
    fill();
    sound.heard.length = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Start thread' }));
    await shown();
    expect(sound.heard).toEqual(['board.navigate']);
    expect(sound.fetched).not.toContain('board.land-still');
  });
});
