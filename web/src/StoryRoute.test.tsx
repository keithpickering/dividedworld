/**
 * The story route lets the story mark go once the story has drawn, and at once when it cannot draw: a story that throws as it renders
 * says so on the root (`data-kb-story-failed`), so the harness (e2e/settled.ts) fails on the story's own error instead of waiting out
 * its timeout for a mark nothing will ever let go.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { STORY_BUSY, STORY_FAILED, storyBusy, useStoryMove } from '../../engine/ui/story-moves.ts';
import { StoryRoute } from './StoryRoute.tsx';

const root = document.documentElement;
afterEach(() => { cleanup(); root.removeAttribute(STORY_BUSY); root.removeAttribute(STORY_FAILED); vi.restoreAllMocks(); });

describe('the story route', () => {
  test('lets the mark go at the story\'s first commit, its own move still holding it', () => {
    function Story() { useStoryMove(null, []); return <p>Drawn</p>; }
    render(<StoryRoute Story={Story} release={storyBusy()} />);
    expect(screen.getByText('Drawn')).toBeInTheDocument();
    expect(root.getAttribute(STORY_BUSY)).toBe('1');
    expect(root.hasAttribute(STORY_FAILED)).toBe(false);
  });

  test('a story that throws as it renders lets the mark go, says it failed and why, and shows that it could not start', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Story(): never { throw new Error('the story broke'); }
    await act(async () => { render(<StoryRoute Story={Story} release={storyBusy()} />); });
    expect(root.hasAttribute(STORY_BUSY)).toBe(false);
    expect(root.getAttribute(STORY_FAILED)).toBe('the story broke');
    expect(screen.getByRole('heading', { level: 1, name: 'This site could not start' })).toBeInTheDocument();
  });
});
