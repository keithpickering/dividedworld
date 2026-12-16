import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MixerDeps } from '../audio/mixer.ts';
import { resetSound, setSoundPreference, useSound } from '../audio/sound.ts';
import { renderInWorld } from '../test-world.tsx';
import { Overlay } from './Overlay.tsx';

const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
const fetched: string[] = [];
const deps: MixerDeps = {
  makeContext: () => ({
    currentTime: 0, destination: {},
    resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}),
    decodeAudioData: vi.fn(async () => ({ duration: 1 })),
    createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
    createBufferSource: () => ({ buffer: null, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }),
  }) as unknown as ReturnType<MixerDeps['makeContext']>,
  fetchBytes: async (src) => { fetched.push(src); return new ArrayBuffer(8); },
  now: () => 0,
};

const FEELS = ['smooth', 'snappy', 'still'];
const namesOf = (cues: readonly string[]) => Object.fromEntries(cues.flatMap((c) => FEELS.map((f) => [`${c}:${f}`, `${c}-${f}`])));
const slotsOf = (cues: Readonly<Record<string, string>>) => Object.values(cues).map((key) => ({ key, src: `/${key}.wav`, bus: 'interface' as const, caption: key, captionKind: 'incidental' as const }));
const BOTH = namesOf(['pane.open', 'pane.close', 'dialog.open', 'dialog.close']);

/** A button that opens an Overlay, and a button that closes it; the opener holds a sound hook so the page listens for the gesture that unlocks it. */
function Opener({ sounds }: { readonly sounds?: 'dialog' | 'pane' }) {
  const [open, setOpen] = useState(false);
  useSound();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open it</button>
      {open && <Overlay title="Test" surface="turn" onClose={() => setOpen(false)} {...(sounds ? { sounds } : {})}><p>Inside</p></Overlay>}
    </>
  );
}

const ticks = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise<void>((r) => setTimeout(r, 0)); }); };

/** Opens an Overlay in a world whose map is `cues`, closes it (by its Close button, or Esc), and says which files were fetched after the open and after the close. */
async function run(cues: Readonly<Record<string, string>>, sounds: 'dialog' | 'pane' | undefined, opts: { strict?: boolean; esc?: boolean } = {}) {
  const el = <Opener sounds={sounds} />;
  renderInWorld(opts.strict ? <StrictMode>{el}</StrictMode> : el, { sounds: { slots: slotsOf(cues) }, glassSounds: { cues } });
  await act(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
  await ticks();
  await userEvent.click(screen.getByRole('button', { name: 'Open it' }));
  await ticks();
  const opened = [...fetched];
  if (opts.esc) await userEvent.keyboard('{Escape}'); else await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  await ticks();
  return { opened, closed: fetched.slice(opened.length), all: [...fetched] };
}

beforeEach(() => {
  fetched.length = 0;
  resetSound(deps);
  setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
});
afterEach(() => { cleanup(); resetSound(); });

const ONLY = (names: string[]) => (src: string) => names.some((n) => src.startsWith(`/${n}-`));

describe('an Overlay with sounds="pane"', () => {
  test('plays pane.open as it mounts and pane.close as it leaves, and no dialog cue', async () => {
    const r = await run(BOTH, 'pane');
    expect(r.opened.filter(ONLY(['pane.open']))).toHaveLength(1);
    expect(r.closed.filter(ONLY(['pane.close']))).toHaveLength(1);
    expect(r.all.filter(ONLY(['dialog.open', 'dialog.close']))).toEqual([]);
  });

  test('plays each once under StrictMode', async () => {
    const r = await run(BOTH, 'pane', { strict: true });
    expect(r.all.filter(ONLY(['pane.open']))).toHaveLength(1);
    expect(r.all.filter(ONLY(['pane.close']))).toHaveLength(1);
  });

  test('plays pane.close when it is closed by Esc', async () => {
    const r = await run(BOTH, 'pane', { esc: true });
    expect(r.closed.filter(ONLY(['pane.close']))).toHaveLength(1);
  });

  test('with a map that names only dialog cues, nothing plays', async () => {
    const r = await run(namesOf(['dialog.open', 'dialog.close']), 'pane');
    expect(r.all).toEqual([]);
  });
});

describe('an Overlay with sounds="dialog" or no sounds', () => {
  test('[holds] sounds="dialog" plays dialog.open then dialog.close, and no pane cue', async () => {
    const r = await run(BOTH, 'dialog');
    expect(r.opened.filter(ONLY(['dialog.open']))).toHaveLength(1);
    expect(r.closed.filter(ONLY(['dialog.close']))).toHaveLength(1);
    expect(r.all.filter(ONLY(['pane.open', 'pane.close']))).toEqual([]);
  });

  test('[holds] with no sounds prop it plays dialog.open then dialog.close, and no pane cue', async () => {
    const r = await run(BOTH, undefined);
    expect(r.opened.filter(ONLY(['dialog.open']))).toHaveLength(1);
    expect(r.closed.filter(ONLY(['dialog.close']))).toHaveLength(1);
    expect(r.all.filter(ONLY(['pane.open', 'pane.close']))).toEqual([]);
  });

  test('[holds] with no sounds prop and under StrictMode each plays once', async () => {
    const r = await run(BOTH, undefined, { strict: true });
    expect(r.all.filter(ONLY(['dialog.open']))).toHaveLength(1);
    expect(r.all.filter(ONLY(['dialog.close']))).toHaveLength(1);
  });
});
