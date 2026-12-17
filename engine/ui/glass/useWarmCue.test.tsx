/** The warm of one cue (docs/plans/2026-12-17-cold-cues-plan.md, Task 1): the key a cue would play now is fetched before the press, and a cue the map leaves silent fetches nothing. */
import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { AudioContextLike, MixerDeps } from '../audio/mixer.ts';
import { resetSound, stageSound } from '../audio/sound.ts';
import { renderInWorld } from '../test-world.tsx';
import { GlassButton } from './Button.tsx';
import { Overlay } from './Overlay.tsx';
import { Layers } from './layer.tsx';
import { Page } from './Page.tsx';
import { useWarmCue } from './useCue.ts';

const KEYS = ['btn.secondary', 'btn.primary', 'dead', 'dialog.confirm', 'step:3', 'menu.back', 'pane.screen:smooth:right', 'pane.strip:snappy:left'] as const;
const sounds = { slots: KEYS.map((k) => ({ key: `glass.${k}`, src: `/${k}.mp3`, bus: 'interface' as const, caption: k, captionKind: 'incidental' as const })) };
const glassSounds = { cues: Object.fromEntries(KEYS.map((k) => [k, `glass.${k}`])) };

const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
function rig(): string[] {
  const fetched: string[] = [];
  const makeContext = (): AudioContextLike => ({
    currentTime: 0, destination: {}, state: 'suspended',
    resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}),
    decodeAudioData: vi.fn(async () => ({ duration: 1 })),
    createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
    createBufferSource: () => ({ buffer: null, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }),
  }) as unknown as AudioContextLike;
  const deps: MixerDeps = { makeContext, fetchBytes: async (src) => { fetched.push(src); return new ArrayBuffer(8); }, now: () => 0 };
  resetSound(deps);
  return fetched;
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
let release: (() => void) | null = null;
afterEach(() => { cleanup(); release?.(); release = null; resetSound(); });
const on = () => { release = stageSound({ gameSound: 'off', interfaceSound: 'on' }); };

function Warm({ cue, step }: { readonly cue: Parameters<typeof useWarmCue>[0]; readonly step?: number }) {
  useWarmCue(cue, step === undefined ? undefined : { step });
  return null;
}

describe('useWarmCue', () => {
  test('warms the key the cue names at its variant', async () => {
    const fetched = rig(); on();
    renderInWorld(<Warm cue="step" step={3} />, { sounds, glassSounds });
    await settle();
    expect(fetched).toEqual(['/step:3.mp3']);
  });
  test('a cue the map leaves silent, and null, warm nothing', async () => {
    const fetched = rig(); on();
    renderInWorld(<><Warm cue="toast" /><Warm cue={null} /></>, { sounds, glassSounds });
    await settle();
    expect(fetched).toEqual([]);
  });
});

describe('a glass button warms the cue it would play now', () => {
  test('a primary in a dialog warms dialog.confirm', async () => {
    const fetched = rig(); on();
    renderInWorld(<Layers><Overlay title="Turn" surface="turn" onClose={() => {}}><GlassButton kind="primary">Confirm</GlassButton></Overlay></Layers>, { sounds, glassSounds });
    await settle();
    expect(fetched).toContain('/dialog.confirm.mp3');
    expect(fetched).not.toContain('/btn.primary.mp3');
  });
  test('a button turned disabled warms dead then, and its first cue is fetched once', async () => {
    const fetched = rig(); on();
    function Turning() {
      const [off, setOff] = useState(false);
      return <><GlassButton aria-disabled={off}>Go</GlassButton><button type="button" onClick={() => setOff(true)}>Turn</button></>;
    }
    renderInWorld(<Turning />, { sounds, glassSounds });
    await settle();
    expect(fetched).toEqual(['/btn.secondary.mp3']);
    await userEvent.click(screen.getByRole('button', { name: 'Turn' }));
    await settle();
    expect(fetched).toEqual(['/btn.secondary.mp3', '/dead.mp3']);
  });
  test('a button whose kind changes warms its new cue', async () => {
    const fetched = rig(); on();
    function Turning() {
      const [kind, setKind] = useState<'secondary' | 'primary'>('secondary');
      return <><GlassButton kind={kind}>Go</GlassButton><GlassButton cue={null} onClick={() => setKind('primary')}>Turn</GlassButton></>;
    }
    renderInWorld(<Turning />, { sounds, glassSounds });
    await settle();
    expect(fetched).toEqual(['/btn.secondary.mp3']);
    await userEvent.click(screen.getByRole('button', { name: 'Turn' }));
    await settle();
    expect(fetched).toEqual(['/btn.secondary.mp3', '/btn.primary.mp3']);
  });
  test('a button with cue={null} warms nothing', async () => {
    const fetched = rig(); on();
    renderInWorld(<GlassButton cue={null}>Quiet</GlassButton>, { sounds, glassSounds });
    await settle();
    expect(fetched).toEqual([]);
  });
});

describe('a glass page warms what its crossings play', () => {
  test('its leaving, and every variant of its screen and strip moves', async () => {
    const fetched = rig(); on();
    renderInWorld(<Page surface="log"><h1>Settings</h1></Page>, { sounds, glassSounds });
    await settle();
    expect([...fetched].sort()).toEqual(['/menu.back.mp3', '/pane.screen:smooth:right.mp3', '/pane.strip:snappy:left.mp3']);
  });
});
