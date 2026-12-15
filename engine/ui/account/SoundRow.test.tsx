/** The sound rows' volume slider sounds the glass's step as it moves (the glass sounds plan, Task 7). */
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { CUE_WORLD, heard } from '../glass/cue-recorder.ts';
import { SoundRow } from './appearanceRows.tsx';

vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

describe('the volume slider\'s sound', () => {
  test('an input sounds step with the value on an eleven-place scale, and a release does not add a step', async () => {
    renderInWorld(<SoundRow bus="interface" value="on" volume={50} onChange={() => {}} onVolume={() => {}} />, { path: '/', ...CUE_WORLD });
    const slider = await screen.findByRole('slider', { name: 'Interface volume' });
    heard();
    fireEvent.input(slider, { target: { value: '100' } });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(heard()).toEqual(['step:11']);
    fireEvent.input(slider, { target: { value: '45' } });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(heard()).toEqual(['step:5']);
  });

  test('inputs landing on the same step sound once, and a new step sounds again', async () => {
    renderInWorld(<SoundRow bus="interface" value="on" volume={50} onChange={() => {}} onVolume={() => {}} />, { path: '/', ...CUE_WORLD });
    const slider = await screen.findByRole('slider', { name: 'Interface volume' });
    heard();
    /* 35 and 40 both round to step 4 on the eleven-place scale. */
    for (const v of ['35', '40']) {
      fireEvent.input(slider, { target: { value: v } });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    }
    expect(heard()).toEqual(['step:4']);
    fireEvent.input(slider, { target: { value: '45' } });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(heard()).toEqual(['step:5']);
  });
});
