/**
 * A mention from the composer to the Alerts page (the mentions plan, Task 6): one player types `@` in the real reply box and chooses another player's
 * character with the keyboard; the post draws that character's avatar and current name, its owner is told in plain words with the way to the post, and a
 * rename of the character (its row only) redraws the old post under the new name.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { replyBox, threadWorld } from '../composer/support.tsx';
import { LoadedAlerts, LoadedThread } from '../loaded.tsx';
import { renderIn } from '../test-world.tsx';

beforeEach(() => { localStorage.clear(); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('a mention end to end', () => {
  test('is chosen in the composer, drawn with the character\'s avatar and current name, tells its owner, and follows a rename', async () => {
    const w = threadWorld();
    const second = w.fake.seed.character(w.other, 'Pipewrench II', 'face');

    /* The first player types, chooses with the keyboard, and sends. */
    const shown = renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}` });
    const box = (await replyBox()) as HTMLTextAreaElement;
    await userEvent.click(box);
    await userEvent.paste('hi @pi');
    await screen.findByRole('listbox');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(box).toHaveValue(`hi @[Pipewrench II](${second}) `);
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    const post = await screen.findByRole('article', { name: /^Post 3 /u });
    const link = await within(post).findByRole('link', { name: '@Pipewrench II' });
    expect(link).toHaveAttribute('href', `/c/${second}`);
    expect(link.closest('strong.kb-mention')!.querySelector('.kb-mini')).not.toBeNull();

    /* The other player's Alerts page says so, with the way to the post. */
    shown.unmount();
    w.fake.signInAs(w.other);
    renderIn(w.fake, <LoadedAlerts />, { path: '/alerts', boot: await w.fake.boot() });
    const line = await screen.findByText('Pipewrench II was mentioned');
    const row = line.closest('li')!;
    expect(within(row).getByText(/post #3/u)).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Go to the post' })).toHaveAttribute('href', `/t/${w.thread}?page=1#post-3`);
    cleanup();

    /* A rename touches the characters row only; the old post reads the new name. */
    w.fake.seed.rename(second, 'Pipewrench III');
    w.fake.signInAs(w.me);
    /* A reload: the screens' loaders are kept per backend object, so a fresh handle on the same world is a page that has not read the character yet. */
    renderIn(Object.create(w.fake) as typeof w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}` });
    const again = await screen.findByRole('article', { name: /^Post 3 /u });
    await waitFor(() => expect(within(again).getByRole('link', { name: '@Pipewrench III' })).toHaveAttribute('href', `/c/${second}`));
    expect(again.textContent).not.toMatch(/Pipewrench II(?!I)/u);
  });
});
