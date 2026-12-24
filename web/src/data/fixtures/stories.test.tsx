/**
 * The end-to-end build's story route (web/src/data/fixtures/stories.tsx): the board match's stories,
 * found by the id Storybook gives them, rendered with the preview's decorators as Storybook renders
 * them; an id it does not have fails by name, listing the ones it has, so a manifest that names a
 * story wrong says so on the error screen. The address is read apart from the stories
 * (address.ts), so the app's own pages never load the preview to ask.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../../engine/ui/data/api.ts';
import { storyFromAddress } from './address.ts';
import { boardStory, BOARD_STORY_IDS } from './stories.tsx';

/** Every preference the story route tells the page's sound, in order. */
const told = vi.hoisted(() => ({ calls: [] as unknown[] }));
vi.mock('../../../../engine/ui/audio/sound.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../../engine/ui/audio/sound.ts')>();
  return { ...real, setSoundPreference: (p: unknown) => { told.calls.push(p); real.setSoundPreference(p as never); } };
});

/** Story ids the test marks `parameters.silent`, as a story's own file would. */
const silent = vi.hoisted(() => ({ ids: new Set<string>() }));
vi.mock('@storybook/react-vite', async (importOriginal) => {
  const real = await importOriginal<typeof import('@storybook/react-vite')>();
  type Composed = { readonly id: string; readonly parameters?: object };
  return {
    ...real,
    composeStories: (...a: Parameters<typeof real.composeStories>) => Object.fromEntries(
      Object.entries(real.composeStories(...a) as Record<string, Composed>).map(([name, s]) => [name, new Proxy(s, {
        get: (t, k, r) => (k === 'parameters' && silent.ids.has(t.id) ? { ...t.parameters, silent: true } : Reflect.get(t, k, r)),
      })]),
    ),
  };
});

describe('the story route', () => {
  it('turns the game bus on for a story, so a sound story can be listened to, and leaves the interface bus as the device has it', () => {
    told.calls.length = 0;
    boardStory('boards-04-orbs--board');
    expect(told.calls.at(-1)).toEqual({ ...DEFAULT_PREFERENCES, gameSound: 'on' });
  });

  it('leaves the game bus off for a story that says parameters.silent', () => {
    told.calls.length = 0;
    silent.ids.add('boards-04-orbs--board');
    try { boardStory('boards-04-orbs--board'); } finally { silent.ids.delete('boards-04-orbs--board'); }
    expect(told.calls.at(-1)).toEqual({ ...DEFAULT_PREFERENCES, gameSound: 'off' });
  });

  it('has every board story, by the id Storybook gives it', () => {
    expect(BOARD_STORY_IDS).toContain('boards-04-orbs--board');
    /* The board match's stories are all `boards-`; the end-to-end build's own test-only stories (e2e/*.board.stories.tsx) are `e2e-` and are no board. */
    expect(BOARD_STORY_IDS.every((id) => id.startsWith('boards-') || id.startsWith('e2e-'))).toBe(true);
    expect(BOARD_STORY_IDS.filter((id) => id.startsWith('e2e-'))).toEqual(['e2e-axe-obstacle--crowded', 'e2e-brought-pieces--last-post', 'e2e-brought-pieces--rewound', 'e2e-card-names--every', 'e2e-float-over-the-page--docked', 'e2e-fold-pictured--folded', 'e2e-late-room--grows', 'e2e-tip-pile--aired', 'e2e-tip-pile--inks', 'e2e-tip-pile--pile', 'e2e-tip-pile--washed']);
  });

  it('renders a story with its args and the preview around it, as Storybook does', async () => {
    const Story = boardStory('boards-04-orbs--board');
    render(<Story />);
    expect(await screen.findByRole('img', { name: 'Wallet 4.62 of 6 orbs, 0.40 to be lost at the next settlement (estimate)' })).toBeInTheDocument();
    expect(screen.getByText(/Daily at 08:17 UTC/)).toBeInTheDocument();
  });

  /** A cell's words as a reader hears them: a face is decoration, and its letter is not the name's. */
  const spoken = (cell: Element) => {
    const copy = cell.cloneNode(true) as Element;
    copy.querySelectorAll('[aria-hidden="true"]').forEach((e) => e.remove());
    return copy.textContent;
  };

  it('renders Rankings\' story for the owner: the season in its order, the player\'s own rows marked, a stranger\'s class only as revealed', async () => {
    const Story = boardStory('boards-13-rankings--season');
    render(<Story />);
    await screen.findAllByRole('row');
    /* The player's own rows are the provider's, and mark the table once they have been read. */
    await waitFor(() => {
      expect(screen.getAllByRole('row').map((r) => r.querySelector('th[scope="row"]')).filter((th) => th !== null).map(spoken)).toEqual([
        'Spritey Yours', 'Mrs. Hooligan Yours', 'Pipewrench Yours', 'Gloomba', 'Thwompson', 'Ringside 1', 'Ringside 2', 'Ringside 3', 'Ringside 4',
      ]);
    });
    expect(screen.getAllByText('Yours')).toHaveLength(3);
    expect(screen.getAllByText(/^Revealed /)).toHaveLength(1);
    expect(screen.queryAllByText(/^Has Turned since /)).toHaveLength(0);
    expect(screen.getAllByText('Not revealed')).toHaveLength(5);
  });

  it('renders the React board\'s story on the fixture\'s moment: the rival\'s view of #42, the picker as the board draws it', async () => {
    expect(BOARD_STORY_IDS).toContain('boards-03-react--board');
    const Story = boardStory('boards-03-react--board');
    render(<Story />);
    const post = await screen.findByRole('article', { name: 'Post 42 by Mrs. Hooligan' });
    /* Opened at the moment's own route, as the app is: the post is found by the address the fixture gives, not by a title. */
    expect(window.location.pathname).toMatch(/^\/t\/[^/]+$/u);
    expect(window.location.hash).toBe('#post-42');
    await userEvent.click(await within(post).findByRole('button', { name: 'React' }));
    const picker = screen.getByRole('dialog', { name: 'React to Mrs. Hooligan\'s post' });
    expect(within(picker).getByRole('status')).toHaveTextContent('2 of 3 left');
    expect(within(picker).getAllByRole('group').map((g) => g.querySelector('.kb-picker-label')?.textContent)).toEqual(['Heat', 'Hype', 'Groan', 'Calm']);
    expect(within(picker).getByRole('button', { name: 'Folded hands, Calm, your reaction' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(picker).getByText('Arrow keys move, Enter reacts. Outlined: yours.')).toBeInTheDocument();
  });

  it('fails on an id it does not have, naming it and the ones it has', () => {
    expect(() => boardStory('boards-99-nope--board')).toThrow(/boards-99-nope--board[\s\S]*boards-04-orbs--board/);
  });

  it('reads the story from the boards fixture address only', () => {
    expect(storyFromAddress('?fixture=boards&story=boards-04-orbs--board')).toBe('boards-04-orbs--board');
    expect(storyFromAddress('?fixture=boards&moment=01-main')).toBeNull();
    expect(storyFromAddress('?story=boards-04-orbs--board')).toBeNull();
    expect(storyFromAddress('')).toBeNull();
  });
});
