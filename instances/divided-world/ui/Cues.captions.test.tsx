/**
 * The Cues story opens with the captions at All (Cues.stories.tsx; docs/plans/2026-12-14-glass-sounds-plan.md, Task 8), so its caption bar shows a line for a
 * captioned cue and none for a button press, and it puts the level back when it unmounts.
 */
import { cleanup, screen } from '@testing-library/react';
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

beforeEach(() => { fakeSound(); });
afterEach(async () => { cleanup(); await new Promise((r) => setTimeout(r, 20)); heard(); captions.reset(); captions.setLevel('important'); resetSound(); });
const Story = meta.component!;
const draw = () => renderInWorld(<Story />, { path: '/settings', sounds, glassSounds });
const press = (name: string) => userEvent.click(document.querySelector(`[data-cue="${name}"]`)!);

describe('the Cues story captions', () => {
  test('a captioned cue shows a line and a button press shows none', async () => {
    captions.setLevel('important');
    draw();
    expect(captions.level()).toBe('all');
    await press('btn.primary');
    await new Promise((r) => setTimeout(r, 50));
    expect(captions.lines()).toEqual([]);
    await press('toast');
    await vi.waitFor(() => expect(captions.lines().length).toBeGreaterThan(0));
    expect(screen.getAllByText(/./, { selector: '[class*="caption"] *' }).length).toBeGreaterThan(0);
  });

  test('the level it found comes back when it unmounts', () => {
    captions.setLevel('off');
    const { unmount } = draw();
    expect(captions.level()).toBe('all');
    unmount();
    expect(captions.level()).toBe('off');
  });
});
