/**
 * The Cues story opens with the captions at All (Cues.stories.tsx; docs/plans/2026-12-14-glass-sounds-plan.md, Task 8), so its caption bar shows a line for a
 * captioned cue and none for a button press, and it puts the level back when it unmounts.
 */
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { captions } from '../../../engine/ui/audio/captions.ts';
import { resetSound } from '../../../engine/ui/audio/sound.ts';
import { fakeSound } from '../../../engine/ui/audio/test-sound.ts';
import { heard } from '../../../engine/ui/glass/cue-recorder.ts';
import { renderInWorld } from '../../../engine/ui/test-world.tsx';
import meta from './Cues.stories.tsx';
import { glassSounds } from './glass-sounds.ts';
import { sounds } from './sounds.ts';

vi.mock('../../../engine/ui/audio/mixer.ts', async (orig) => (await import('../../../engine/ui/glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../../../engine/ui/audio/mixer.ts')>()));

let found: ReturnType<typeof captions.level>;
beforeEach(() => { fakeSound(); found = captions.level(); });
afterEach(async () => { cleanup(); await new Promise((r) => setTimeout(r, 20)); heard(); captions.reset(); captions.setLevel(found); resetSound(); });
const Story = meta.component!;
const draw = () => renderInWorld(<Story />, { path: '/settings', sounds, glassSounds });
const press = (name: string) => userEvent.click(document.querySelector(`[data-cue="${name}"]`)!);

describe('the Cues story captions', () => {
  test('a captioned cue shows a line and a button press shows none', async () => {
    captions.setLevel('important');
    draw();
    expect(captions.level()).toBe('all');
    /* The announcer is the bar's accessible face (Captions.tsx); the drawn stack is aria-hidden. */
    const bar = screen.getByRole('status', { name: 'Sound captions' });
    await press('btn.primary');
    /* A press that adds no line is judged after the mixer has had its turn: the toast press below goes through the same path and does add one. */
    await vi.waitFor(() => expect(heard()).toEqual([glassSounds.cues['btn.primary']]));
    expect(captions.lines()).toEqual([]);
    expect(within(bar).queryAllByText(/./)).toEqual([]);
    await press('toast');
    await vi.waitFor(() => expect(within(bar).getAllByText(/./)).toHaveLength(1));
    expect(within(bar).getByText('Alert chimes')).toBeTruthy();
    expect(captions.lines().map((l) => l.text)).toEqual(['Alert chimes']);
  });

  test('the level it found comes back when it unmounts', () => {
    captions.setLevel('off');
    const { unmount } = draw();
    expect(captions.level()).toBe('all');
    unmount();
    expect(captions.level()).toBe('off');
  });
});
