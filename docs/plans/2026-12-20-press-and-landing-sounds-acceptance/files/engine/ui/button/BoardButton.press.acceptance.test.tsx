/**
 * Acceptance (the press-and-landing-sounds plan, Task 3): a board button that loads clicks as it is pressed, and its press covers the move it
 * starts, so one press is one click; a button that is quiet, disabled, a link or a span says nothing of its own.
 */
import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MixerDeps } from '../audio/mixer.ts';
import { resetSound, setSoundPreference, useSound } from '../audio/sound.ts';
import { NavClick } from '../frame/NavClick.tsx';
import { useNavigate, type NavigateOptions } from '../router.tsx';
import { renderInWorld } from '../test-world.tsx';
import { BoardButton, type BoardButtonProps } from './BoardButton.tsx';

/* The sounds are heard as a source's `start`, carrying the src through the bytes, the decoded buffer and the source. */
const started: string[] = [];
const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
const deps: MixerDeps = {
  makeContext: () => ({
    currentTime: 0, destination: {},
    resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}),
    decodeAudioData: vi.fn(async (bytes: ArrayBuffer) => ({ duration: 1, src: new TextDecoder().decode(bytes) })),
    createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
    createBufferSource: () => {
      const source = { buffer: null as unknown, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), stop: vi.fn(), start: vi.fn(() => { started.push((source.buffer as { src: string }).src); }) };
      return source;
    },
  }) as unknown as ReturnType<MixerDeps['makeContext']>,
  fetchBytes: async (src) => new TextEncoder().encode(src).buffer as ArrayBuffer,
  now: () => 0,
};

const KEY = 'b.click';
const slots = [{ key: KEY, src: `/${KEY}.wav`, bus: 'interface' as const, caption: 'Click', captionKind: 'incidental' as const }];
const BOARD = { navigate: KEY };
/** The clicks heard so far, and forgotten. */
const heard = () => started.splice(0).map((s) => s.slice(1, -'.wav'.length));

const ticks = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise<void>((r) => setTimeout(r, 0)); }); };
const wait = (ms: number) => act(async () => { await new Promise<void>((r) => setTimeout(r, ms)); });
/* `clicked` is not on the base's NavigateOptions: it is added through a cast, and the test holds what it does once it exists. */
const clickedOption = (): NavigateOptions => ({ clicked: true }) as unknown as NavigateOptions;

/** Holds the page's sound hook, so the page listens for the gesture that unlocks it. */
function Unlock() { useSound(); return null; }

async function setup(element: React.ReactElement, o: { board?: boolean } = {}) {
  renderInWorld(<><Unlock />{element}</>, { path: '/', sounds: { slots }, ...(o.board === false ? {} : { boardSounds: BOARD }) });
  await act(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
  await ticks();
  await wait(30);
  started.length = 0;
}

/* `press` is not on the base's props: it is added through a cast, and the test holds what it does once it is. */
const pressOf = (press: 'loads' | 'quiet') => ({ press }) as object;
const press = async (name: string) => { await userEvent.click(screen.getByText(name)); await ticks(); };

beforeEach(() => {
  started.length = 0;
  resetSound(deps);
  setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
});
afterEach(() => { cleanup(); resetSound(); });

describe('a BoardButton in a world whose instance names a board click', () => {
  test('type="button" with no press clicks once, and its onClick runs', async () => {
    const onClick = vi.fn();
    await setup(<BoardButton type="button" onClick={onClick}>Plain</BoardButton>);
    await press('Plain');
    expect(heard()).toEqual([KEY]);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('type="submit" in a form clicks once, and the form submits', async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    await setup(<form onSubmit={onSubmit}><BoardButton type="submit">Send</BoardButton></form>);
    await press('Send');
    expect(heard()).toEqual([KEY]);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  test('press="loads" clicks once', async () => {
    await setup(<BoardButton type="button" {...pressOf('loads')}>Loads</BoardButton>);
    await press('Loads');
    expect(heard()).toEqual([KEY]);
  });

  test('[holds] press="quiet" says nothing, and its onClick runs', async () => {
    const onClick = vi.fn();
    await setup(<BoardButton type="button" {...pressOf('quiet')} onClick={onClick}>Quiet</BoardButton>);
    await press('Quiet');
    expect(heard()).toEqual([]);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('[holds] disabled says nothing', async () => {
    const onClick = vi.fn();
    await setup(<BoardButton type="button" disabled onClick={onClick}>Off</BoardButton>);
    await press('Off');
    expect(heard()).toEqual([]);
    expect(onClick).not.toHaveBeenCalled();
  });

  test('[holds] aria-disabled="true" says nothing, and its onClick runs', async () => {
    const onClick = vi.fn();
    await setup(<BoardButton type="button" aria-disabled="true" onClick={onClick}>Dim</BoardButton>);
    await press('Dim');
    expect(heard()).toEqual([]);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('[holds] a button drawn as a link (to) says nothing of its own', async () => {
    await setup(<BoardButton to="/t/4">Elsewhere</BoardButton>);
    await press('Elsewhere');
    expect(heard()).toEqual([]);
  });

  test('[holds] as="span" says nothing', async () => {
    await setup(<BoardButton as="span">Label</BoardButton>);
    await press('Label');
    expect(heard()).toEqual([]);
  });
});

describe('a BoardButton in a world whose instance names no board click', () => {
  test('[holds] type="button" says nothing, and its onClick runs', async () => {
    const onClick = vi.fn();
    await setup(<BoardButton type="button" onClick={onClick}>Plain</BoardButton>, { board: false });
    await press('Plain');
    expect(heard()).toEqual([]);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

/** A button whose onClick moves, with the board's click mounted beside it. */
function Mover({ later, options, props }: { readonly later?: number; readonly options?: NavigateOptions; readonly props?: Partial<BoardButtonProps> }) {
  const navigate = useNavigate();
  const go = () => navigate('/t/4', options);
  return (
    <>
      <NavClick isGlass={() => false} />
      <BoardButton type="button" {...(props as object)} onClick={() => { if (later === undefined) go(); else setTimeout(go, later); }}>Move</BoardButton>
    </>
  );
}

describe('a BoardButton that starts a move, with NavClick mounted', () => {
  test('[holds] whose onClick navigates at once is one click in all', async () => {
    await setup(<Mover />);
    await press('Move');
    await wait(100);
    expect(heard()).toEqual([KEY]);
  });

  test('whose onClick navigates in a setTimeout of 50 is two clicks: the press, and the move', async () => {
    await setup(<Mover later={50} />);
    await press('Move');
    await wait(150);
    expect(heard()).toEqual([KEY, KEY]);
  });

  test('[holds] whose later navigate passes clicked: true is one click', async () => {
    await setup(<Mover later={50} options={clickedOption()} />);
    await press('Move');
    await wait(150);
    expect(heard()).toEqual([KEY]);
  });

  test('[holds] a quiet button that navigates at once is one click: the move\'s', async () => {
    await setup(<Mover props={pressOf('quiet') as Partial<BoardButtonProps>} />);
    await press('Move');
    await wait(100);
    expect(heard()).toEqual([KEY]);
  });
});
