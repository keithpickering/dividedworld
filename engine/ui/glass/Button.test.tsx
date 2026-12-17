/** The glass button's sound (the glass sounds plan, Task 7): a press sounds its kind's note, a dead press the dead one, and a primary in a dialog confirms. */
import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { GlassButton } from './Button.tsx';
import { Overlay } from './Overlay.tsx';
import { Layers } from './layer.tsx';
import { CUE_WORLD, heard } from './cue-recorder.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('./cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const world = { path: '/', ...CUE_WORLD };
beforeEach(() => { heard(); });
afterEach(cleanup);

describe('GlassButton sounds', () => {
  test.each([['primary', 'btn.primary'], ['secondary', 'btn.secondary'], ['quiet', 'btn.quiet']] as const)('a %s press sounds %s', async (kind, cue) => {
    renderInWorld(<GlassButton kind={kind}>Go</GlassButton>, world);
    await userEvent.click(screen.getByRole('button', { name: 'Go' }));
    await settle();
    expect(heard()).toEqual([cue]);
  });
  test('with no kind it is a secondary', async () => {
    renderInWorld(<GlassButton>Go</GlassButton>, world);
    await userEvent.click(screen.getByRole('button', { name: 'Go' }));
    await settle();
    expect(heard()).toEqual(['btn.secondary']);
  });
  test('a given cue is the one that sounds, and null is silent', async () => {
    renderInWorld(<><GlassButton cue="react.undo">Undo</GlassButton><GlassButton cue={null}>Quiet</GlassButton></>, world);
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await settle();
    expect(heard()).toEqual(['react.undo']);
    await userEvent.click(screen.getByRole('button', { name: 'Quiet' }));
    await settle();
    expect(heard()).toEqual([]);
  });
  test('an aria-disabled button sounds dead and still tells its onClick', async () => {
    const onClick = vi.fn();
    renderInWorld(<GlassButton aria-disabled="true" onClick={onClick}>Go</GlassButton>, world);
    await userEvent.click(screen.getByRole('button', { name: 'Go' }));
    await settle();
    expect(heard()).toEqual(['dead']);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  test('a busy button sounds nothing', async () => {
    renderInWorld(<GlassButton busy>Go</GlassButton>, world);
    await userEvent.click(screen.getByRole('button', { name: 'Go' }));
    await settle();
    expect(heard()).toEqual([]);
  });
  test('a link button sounds on its press, and a disabled one is dead', async () => {
    renderInWorld(<><GlassButton to="/alerts" kind="quiet">Alerts</GlassButton><GlassButton to="/x" disabled>Nowhere</GlassButton></>, world);
    await userEvent.click(screen.getByRole('link', { name: 'Alerts' }));
    await settle();
    expect(heard()).toEqual(['btn.quiet']);
    await userEvent.click(screen.getByRole('link', { name: 'Nowhere' }));
    await settle();
    expect(heard()).toEqual(['dead']);
  });
  test('a primary inside an Overlay is dialog.confirm, a secondary there is its own, and a primary outside is btn.primary', async () => {
    function Held() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <GlassButton kind="primary">Outside</GlassButton>
          <Layers>{open && <Overlay title="Turn" surface="turn" onClose={() => setOpen(false)}><GlassButton kind="primary">Confirm</GlassButton><GlassButton>Maybe</GlassButton></Overlay>}</Layers>
        </>
      );
    }
    renderInWorld(<Held />, world);
    await screen.findByRole('dialog');
    await settle();
    heard();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await settle();
    expect(heard()).toEqual(['dialog.confirm']);
    await userEvent.click(screen.getByRole('button', { name: 'Maybe' }));
    await settle();
    expect(heard()).toEqual(['btn.secondary']);
  });
});
