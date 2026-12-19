/**
 * Acceptance (docs/plans/2026-12-19-moment-plate-plan.md, Task 5): the frame as a deployed build draws it. The build's mode is stubbed to a deployed one before anything of the engine
 * is imported (`vi.stubEnv('MODE', 'production')`, then `vi.resetModules()` and dynamic imports), so `engine/ui/where.ts`'s `WHERE` is 'deployed' and the plan's flag, were it still
 * there, would be dark. A `MomentFrame` is rendered in a test world with a play, a read moment, a back, a reset, and a `MomentSlotCtx.Provider` whose `plate` and `frame` are two
 * elements the test made. It draws its plate in the one and marks the other, and draws no ring and no tag.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

let plate: HTMLElement;
let frame: HTMLElement;

beforeEach(() => {
  vi.stubEnv('MODE', 'production');
  vi.resetModules();
  plate = document.body.appendChild(document.createElement('div'));
  frame = document.body.appendChild(document.createElement('div'));
});

afterEach(() => {
  cleanup();
  plate.remove();
  frame.remove();
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** Renders the frame inside the slot, from modules imported after the mode was stubbed. */
async function draw() {
  const { MomentFrame } = await import('./Moment.tsx');
  const { MomentSlotCtx } = await import('./moment-slot.tsx');
  const { buildWorld, renderIn, testInstance } = await import('../test-world.tsx');
  const play = { id: 'play-1', card: testInstance.cards[0]!.key, layer: 1, caster: null, message: '', config: {}, playedAt: '2026-11-03T12:00:00.000Z', post: 'post-1' };
  const back = vi.fn();
  const reset = vi.fn();
  const fake = buildWorld();
  renderIn(
    fake,
    <MomentSlotCtx.Provider value={{ plate, frame, keep: false }}>
      <MomentFrame play={play} read="read" back={back} reset={reset} named={[]} unrecorded={false}>
        <span>The words as they were.</span>
      </MomentFrame>
    </MomentSlotCtx.Provider>,
  );
  return { back, reset };
}

describe('the frame as a deployed build draws it', () => {
  test('D1 the slot\'s plate element holds a .kb-moment-plate with buttons Reset and Back to now', async () => {
    await draw();
    await waitFor(() => expect(plate.querySelector('.kb-moment-plate')).not.toBeNull());
    const inside = within(plate.querySelector<HTMLElement>('.kb-moment-plate')!);
    expect(inside.getByRole('button', { name: 'Reset' })).toBeTruthy();
    expect(inside.getByRole('button', { name: 'Back to now' })).toBeTruthy();
  });

  test('D2 the slot\'s frame element has data-kb-moment="moment"', async () => {
    await draw();
    await waitFor(() => expect(frame.getAttribute('data-kb-moment')).toBe('moment'));
  });

  test('D3 the document holds no .kb-moment-ring and no .kb-moment-tag', async () => {
    await draw();
    /* The frame has drawn: its words are there. */
    expect(await screen.findByText('The words as they were.')).toBeTruthy();
    expect(document.querySelector('.kb-moment-ring')).toBeNull();
    expect(document.querySelector('.kb-moment-tag')).toBeNull();
  });
});
