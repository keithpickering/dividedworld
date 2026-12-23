/**
 * A spun thread's stamp (the press-and-landing-sounds plan, Task 6): the press that spins clicks once, the still stamp plays when the new
 * thread shows, and its file is fetched with the form.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { keyedSound } from '../audio/test-sound.ts';
import { resetSound } from '../audio/sound.ts';
import { threadWorld } from '../composer/support.tsx';
import { NavClick } from '../frame/NavClick.tsx';
import { LoadedThread } from '../loaded.tsx';
import { useLocation } from '../router.tsx';
import { renderIn } from '../test-world.tsx';
import { SpinForm } from './SpinForm.tsx';

beforeEach(() => { localStorage.clear(); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); resetSound(); });

const settle = async () => { for (let i = 0; i < 10; i++) await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)); }); };

function At({ first }: { readonly first: string }) {
  const { path } = useLocation();
  return <LoadedThread thread={/^\/t\/([^/]+)$/u.exec(path)?.[1] ?? first} />;
}

describe('spinning a thread', () => {
  test('the Spin thread press is the one click, and the still stamp plays when the new thread shows', async () => {
    const sound = keyedSound();
    const w = threadWorld(3);
    /* The server answers after a moment, as a real one does: the press's mark is gone by then, so only `clicked` keeps the move quiet. */
    const spin = w.fake.spin.bind(w.fake);
    w.fake.spin = async (...args) => { await new Promise<void>((resolve) => setTimeout(resolve, 30)); return spin(...args); };
    renderIn(w.fake, <><NavClick isGlass={() => false} /><At first={w.thread} /></>, { ...sound.world, path: `/t/${w.thread}` });
    const article = await screen.findByRole('article', { name: /^Post 2 /u });
    await sound.unlock();
    fireEvent.click(within(article).getByRole('button', { name: 'Spin thread' }));
    await settle();
    const form = within(article).getByRole('form');
    fireEvent.change(within(form).getByLabelText('Thread title'), { target: { value: 'Spun off' } });
    sound.heard.length = 0;
    fireEvent.click(within(form).getByRole('button', { name: 'Spin thread' }));
    await screen.findByRole('heading', { level: 1, name: /Spun off/u });
    await settle();
    expect(sound.heard).toEqual(['board.navigate', 'board.land-still']);
  });

  test('the still stamp is fetched with the form, and nothing with Interface sounds off', async () => {
    for (const on of [true, false]) {
      const sound = keyedSound({ on });
      const w = threadWorld(3);
      renderIn(w.fake, <SpinForm origin={w.ids[1]!} label="post 2" onClose={() => {}} />, sound.world);
      await screen.findByLabelText('Thread title');
      await sound.unlock();
      await act(async () => {});
      if (on) expect(sound.fetched).toContain('board.land-still');
      else expect(sound.fetched).not.toContain('board.land-still');
      expect(sound.heard).toEqual([]);
      cleanup();
    }
  });

  test('an instance that names no board sounds draws the form and fetches nothing', async () => {
    const sound = keyedSound();
    const w = threadWorld(3);
    renderIn(w.fake, <SpinForm origin={w.ids[1]!} label="post 2" onClose={() => {}} />, { sounds: sound.world.sounds });
    expect(await screen.findByLabelText('Thread title')).toBeInTheDocument();
    await sound.unlock();
    expect(sound.fetched).toEqual([]);
  });

  test('an instance that names a click and no stamp draws the form and fetches nothing', async () => {
    const sound = keyedSound({ named: false });
    const w = threadWorld(3);
    renderIn(w.fake, <SpinForm origin={w.ids[1]!} label="post 2" onClose={() => {}} />, sound.world);
    expect(await screen.findByLabelText('Thread title')).toBeInTheDocument();
    await sound.unlock();
    expect(sound.fetched).not.toContain('board.land-still');
  });
});
