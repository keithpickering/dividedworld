/**
 * The kit's sounds (the owner, 2026-12-15: "Tabs in the lens, and button controls for each effect don't make noise. Regular button sounds,
 * again, will probably work"): each press of a card's control sounds btn.secondary once, as the glass's own buttons do. A hold sounds as it
 * starts, by its pointer or its key; the click a pointer's release sends after its own press is no second press, and a key's auto-repeat is
 * none. A click with no pointer under it (a screen reader's) is a press. Through the real `useCue` path.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { CUE_WORLD, heard } from '../glass/cue-recorder.ts';
import { HOLD_PULSE_MS, Kit } from './Kit.tsx';
import type { KitControl } from './types.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

const draw = (controls: readonly KitControl[]) => renderIn(buildWorld(), <Kit card="whoops" controls={controls} ink="var(--kb-glass-neon)" />, { ...CUE_WORLD });
const hold: KitControl = { kind: 'hold', label: 'Hold to scrub', start: () => {}, stop: () => {} };
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const sounded = async () => { await settle(); return heard(); };

beforeEach(() => { heard(); });
afterEach(async () => { cleanup(); vi.useRealTimers(); await settle(); heard(); });

describe('each press of a control sounds as a button', () => {
  test('press, toggle and each option of a choice', async () => {
    draw([
      { kind: 'press', label: 'Wash', run: () => {} },
      { kind: 'toggle', label: 'Lights', on: false, set: () => {} },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Wash' }));
    expect(await sounded()).toEqual(['btn.secondary']);
    fireEvent.click(screen.getByRole('button', { name: 'Lights' }));
    expect(await sounded()).toEqual(['btn.secondary']);
    cleanup();
    draw([{ kind: 'choose', label: 'Size', value: 's', options: [{ value: 's', label: 'Small' }, { value: 'l', label: 'Large' }], choose: () => {} }]);
    fireEvent.click(screen.getByRole('button', { name: 'Large' }));
    expect(await sounded()).toEqual(['btn.secondary']);
  });

  test('go sounds on a plain click', async () => {
    draw([{ kind: 'go', label: 'See it', to: '/somewhere' }]);
    fireEvent.click(screen.getByRole('link', { name: 'See it' }));
    expect(await sounded()).toEqual(['btn.secondary']);
  });
});

describe('a hold sounds once, as it starts', () => {
  test('a pointer press and the click its release sends are one press', async () => {
    draw([hold]);
    const b = screen.getByRole('button', { name: 'Hold to scrub' });
    fireEvent.pointerDown(b);
    fireEvent.pointerUp(b);
    fireEvent.click(b);
    expect(await sounded()).toEqual(['btn.secondary']);
  });

  test('a key down sounds once, its auto-repeat never', async () => {
    draw([hold]);
    const b = screen.getByRole('button', { name: 'Hold to scrub' });
    fireEvent.keyDown(b, { key: ' ' });
    fireEvent.keyDown(b, { key: ' ', repeat: true });
    fireEvent.keyDown(b, { key: ' ', repeat: true });
    fireEvent.keyUp(b, { key: ' ' });
    expect(await sounded()).toEqual(['btn.secondary']);
  });

  test('a click with no pointer under it is a press each time, as each holds again', async () => {
    vi.useFakeTimers();
    draw([hold]);
    const b = screen.getByRole('button', { name: 'Hold to scrub' });
    fireEvent.click(b);
    fireEvent.click(b);
    vi.advanceTimersByTime(HOLD_PULSE_MS);
    vi.useRealTimers();
    expect(await sounded()).toEqual(['btn.secondary', 'btn.secondary']);
  });

  test('a pointer that left before its release leaves no click unsounded after it', async () => {
    draw([hold]);
    const b = screen.getByRole('button', { name: 'Hold to scrub' });
    fireEvent.pointerDown(b);
    fireEvent.pointerLeave(b);
    expect(await sounded()).toEqual(['btn.secondary']);
    fireEvent.click(b);
    expect(await sounded()).toEqual(['btn.secondary']);
  });
});
