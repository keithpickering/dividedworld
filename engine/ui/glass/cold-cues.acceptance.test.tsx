/**
 * Cold cues (docs/plans/2026-12-17-cold-cues-plan.md, Task 1): the glass's crossings and buttons warm their cues. A cue is warmed when the mixer's
 * `fetchBytes` is called with the `src` of the slot the instance's `glassSounds.cues` names for it, before anything plays it.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PlayProvider } from '../cards/play.tsx';
import { Hud } from '../frame/Hud.tsx';
import type { AudioContextLike, MixerDeps } from '../audio/mixer.ts';
import { resetSound, stageSound } from '../audio/sound.ts';
import { renderInWorld } from '../test-world.tsx';
import { GlassButton } from './Button.tsx';
import { Page } from './Page.tsx';

const CUES = [
  'react.press', 'react.tick', 'react.undo', 'react.land', 'picker.open', 'picker.close',
  'menu.open', 'menu.back', 'tab.major', 'tab.minor', 'pane.screen', 'pane.strip',
  'dialog.open', 'dialog.close', 'dialog.confirm', 'btn.primary', 'btn.secondary', 'btn.quiet',
  'dead', 'toggle.on', 'toggle.off', 'step', 'toast', 'refusal', 'pane.open', 'pane.close',
] as const;

/* A slot for each cue, keyed `glass.<cue>` with a src of its own, all on the interface bus. */
const slots = CUES.map((cue) => ({ key: `glass.${cue}`, src: `/sounds/${cue}.mp3`, bus: 'interface' as const, caption: `The ${cue}`, captionKind: 'incidental' as const }));
const sounds = { slots };
const glassSounds = { cues: Object.fromEntries(CUES.map((cue) => [cue, `glass.${cue}`])) };
const srcOf = (cue: (typeof CUES)[number]): string => `/sounds/${cue}.mp3`;
const ALL_SRCS = CUES.map(srcOf);

const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });

interface Rig { readonly deps: MixerDeps; readonly fetched: string[]; readonly started: ReturnType<typeof vi.fn>[] }
/** Deps that record each fetched `src`; with `stepMs` the clock moves that far forward with each fetch. */
function rig(stepMs = 0): Rig {
  const fetched: string[] = [];
  const started: ReturnType<typeof vi.fn>[] = [];
  let t = 0;
  const makeContext = (): AudioContextLike => {
    let running = false;
    return {
      currentTime: 0, destination: {},
      get state() { return running ? 'running' : 'suspended'; },
      resume: vi.fn(async () => { running = true; }),
      suspend: vi.fn(async () => {}),
      decodeAudioData: vi.fn(async () => ({ duration: 1 })),
      createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
      createBufferSource: () => {
        const start = vi.fn();
        started.push(start);
        return { buffer: null, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), start, stop: vi.fn() };
      },
    } as unknown as AudioContextLike;
  };
  const deps: MixerDeps = {
    makeContext,
    fetchBytes: async (src) => { fetched.push(src); t += stepMs; return new ArrayBuffer(8); },
    now: () => t,
  };
  return { deps, fetched, started };
}
const settle = async () => { await act(async () => { await new Promise<void>((r) => setTimeout(r, 20)); }); };

let release: (() => void) | null = null;
const holdInterfaceOn = () => { release = stageSound({ gameSound: 'off', interfaceSound: 'on' }); };
afterEach(() => { cleanup(); release?.(); release = null; resetSound(); });

/** Draw with the bus held on, and say what was fetched once it settles. */
async function drawn(element: ReactElement, over: { seed?: Parameters<typeof renderInWorld>[1] extends infer O ? (O extends { seed?: infer S } ? S : never) : never } = {}): Promise<readonly string[]> {
  const r = rig();
  resetSound(r.deps);
  holdInterfaceOn();
  renderInWorld(element, { sounds, glassSounds, ...(over.seed ? { seed: over.seed } : {}) });
  await settle();
  return r.fetched;
}

describe('a button warms the cue a press of it plays', () => {
  test('a secondary button warms btn.secondary', async () => {
    expect(await drawn(<GlassButton kind="secondary">Go</GlassButton>)).toContain(srcOf('btn.secondary'));
  });
  test('a primary button warms btn.primary', async () => {
    expect(await drawn(<GlassButton kind="primary">Go</GlassButton>)).toContain(srcOf('btn.primary'));
  });
  test('a button with no kind warms btn.secondary', async () => {
    expect(await drawn(<GlassButton>Go</GlassButton>)).toContain(srcOf('btn.secondary'));
  });
  test('a quiet button warms btn.quiet', async () => {
    expect(await drawn(<GlassButton kind="quiet">Go</GlassButton>)).toContain(srcOf('btn.quiet'));
  });
  test('an aria-disabled button warms dead, and not btn.secondary', async () => {
    const fetched = await drawn(<GlassButton aria-disabled="true">Go</GlassButton>);
    expect(fetched).toContain(srcOf('dead'));
    expect(fetched).not.toContain(srcOf('btn.secondary'));
  });
  test('a button with a cue of its own warms that cue', async () => {
    expect(await drawn(<GlassButton cue="toggle.on">Go</GlassButton>)).toContain(srcOf('toggle.on'));
  });
  test('[holds] a button with cue={null} warms none of the map\'s cues', async () => {
    const fetched = await drawn(<GlassButton cue={null}>Go</GlassButton>);
    expect(fetched.filter((s) => ALL_SRCS.includes(s))).toEqual([]);
  });
  test('a link button warms btn.secondary', async () => {
    expect(await drawn(<GlassButton to="/somewhere">Go</GlassButton>)).toContain(srcOf('btn.secondary'));
  });
});

describe('the HUD and the page warm the cues of the crossings they make', () => {
  test('the signed-out HUD warms menu.open', async () => {
    expect(await drawn(<PlayProvider><Hud /></PlayProvider>)).toContain(srcOf('menu.open'));
  });
  test('the signed-in HUD warms menu.open', async () => {
    expect(await drawn(<PlayProvider><Hud /></PlayProvider>, { seed: (fake) => fake.signInAs(fake.seed.account('me')) })).toContain(srcOf('menu.open'));
  });
  test('a glass page warms menu.back', async () => {
    expect(await drawn(<Page surface="log"><h1>Settings</h1></Page>)).toContain(srcOf('menu.back'));
  });
});

describe('nothing is warmed while the interface bus is off', () => {
  test('[holds] with the bus off, a primary button and the signed-out HUD fetch nothing', async () => {
    const r = rig();
    resetSound(r.deps);
    renderInWorld(<><GlassButton kind="primary">Go</GlassButton><PlayProvider><Hud /></PlayProvider></>, { sounds, glassSounds });
    await settle();
    expect(r.fetched).toEqual([]);
  });

  test('a button drawn with the bus off fetches its cue once a stage turns the bus on, without a press', async () => {
    const r = rig();
    resetSound(r.deps);
    renderInWorld(<GlassButton kind="primary">Go</GlassButton>, { sounds, glassSounds });
    await settle();
    expect(r.fetched).toEqual([]);
    holdInterfaceOn();
    await settle();
    expect(r.fetched).toContain(srcOf('btn.primary'));
  });
});

describe('the front door\'s first press', () => {
  test('after the page unlocks, the first press of the HUD\'s Sign in button sounds', async () => {
    const r = rig(300);
    resetSound(r.deps);
    holdInterfaceOn();
    renderInWorld(<PlayProvider><Hud /></PlayProvider>, { sounds, glassSounds });
    await settle();
    act(() => { fireEvent.pointerDown(document); });
    await settle();
    const before = r.started.length;
    const signIn = await screen.findByRole('link', { name: /sign in/iu });
    await userEvent.click(signIn);
    await settle();
    const sounded = r.started.slice(before).filter((start) => start.mock.calls.length > 0);
    expect(sounded.length).toBeGreaterThan(0);
  });
});
