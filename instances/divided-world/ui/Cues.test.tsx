/**
 * The Cues story (Cues.stories.tsx; docs/plans/2026-12-14-glass-sounds-plan.md, Task 8): every cue of the table is in a group, every cue
 * and variant Divided World's map names has a button, and pressing one plays that cue's sound through the real `useCue` path, with the
 * sound the map names. The sound itself is by ear.
 */
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { GLASS_CUES } from '../../../engine/ui/glass/cues.ts';
import { heard } from '../../../engine/ui/glass/cue-recorder.ts';
import { renderInWorld } from '../../../engine/ui/test-world.tsx';
import { GROUPS } from './cue-groups.ts';
import meta from './Cues.stories.tsx';
import { glassSounds } from './glass-sounds.ts';
import { sounds } from './sounds.ts';

vi.mock('../../../engine/ui/audio/mixer.ts', async (orig) => (await import('../../../engine/ui/glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../../../engine/ui/audio/mixer.ts')>()));

/* The page sounds menu.back a tick after it unmounts (Page.tsx), so a test's own teardown sounds it: let that tick pass before the next test listens. */
afterEach(async () => { cleanup(); await new Promise((r) => setTimeout(r, 20)); heard(); });
const Story = meta.component!;
const draw = () => renderInWorld(<Story />, { path: '/settings', sounds, glassSounds });

describe('the Cues story', () => {
  test('the groups hold every cue of the table once', () => {
    expect(GROUPS.flatMap((g) => g.cues).sort()).toEqual([...GLASS_CUES].sort());
  });

  test('a button for every name the instance maps, each in its cue group', () => {
    draw();
    for (const name of Object.keys(glassSounds.cues)) {
      expect(document.querySelectorAll(`[data-cue="${name}"]`), name).toHaveLength(1);
    }
    for (const g of GROUPS) expect(within(screen.getByRole('region', { name: g.title })).getAllByRole('button').length).toBeGreaterThan(0);
  });

  test('a press plays its cue with the sound the map names', async () => {
    draw();
    for (const name of ['btn.quiet', 'tab.major:3', 'pane.screen:snappy:left', 'dialog.open:still', 'react.land:calmPositive', 'toast']) {
      await userEvent.click(document.querySelector(`[data-cue="${name}"]`)!);
      expect(heard(), name).toEqual([glassSounds.cues[name]]);
    }
  });
});
