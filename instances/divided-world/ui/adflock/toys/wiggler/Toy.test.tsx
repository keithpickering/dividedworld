/**
 * The Wiggler toy (docs/plans/2026-12-19-adflock-toys-plan.md, Task 7), as a reader meets it: the four segment buttons and their labels, a press by pointer and by key, the cancel, the sounds each moment plays,
 * the launch handed to the effect, the clock that stops with the toy, and reduced motion. The model's own cases are model.test.ts's; time is faked, so a frame is 16 ms of it.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Ad } from '../../ads.ts';
import { LANDING_CAPTION, LANDING_MS } from '../../sounds.ts';
import { PULSE_MS, TURN_STEP_MS, SEGMENTS } from './model.ts';

const heard = vi.hoisted(() => ({ plays: [] as { key: string; opts: Record<string, unknown> | undefined }[], loops: [] as { key: string; id: string; gains: number[]; stops: number[] }[] }));
vi.mock('../../../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../../../engine/ui/audio/sound.ts')>();
  const sound = {
    play: async (key: string, opts?: Record<string, unknown>) => { heard.plays.push({ key, opts }); return null; },
    caption() {},
    loop(key: string, o: { id: string }) {
      const l = { key, id: o.id, gains: [] as number[], stops: [] as number[] };
      heard.loops.push(l);
      return { setGain(g: number) { l.gains.push(g); }, setRate() {}, setTone() {}, stop(ms: number) { l.stops.push(ms); } };
    },
  };
  return { ...actual, useSound: () => sound };
});
import WigglerToy from './Toy.tsx';

const ad = { key: 'wigglers', look: 'chat', title: 'Wigglers', art: '🐛', text: '', cta: 'Meet them', decoy: null } as Ad;
const WIDTH = 220;
const FRAME = 16;

interface Opts { reduced?: boolean; still?: boolean; random?: () => number; launch?: (from: DOMRect, draw: unknown) => void }
const mount = (o: Opts = {}) => render(<WigglerToy toy={{ kind: 'wiggler' }} ad={ad} reduced={o.reduced ?? false} random={o.random ?? (() => 0)} still={o.still ?? false} spawn={() => {}} setCta={() => {}} {...(o.launch ? { launch: o.launch as never } : {})} />);
const advance = (ms: number): void => { act(() => { vi.advanceTimersByTime(ms); }); };
const seg = (k: number): HTMLElement => screen.getByRole('button', { name: `Wiggler segment ${k} of 4` });
const tap = (k: number, hold = 50): void => { fireEvent.pointerDown(seg(k)); advance(hold); fireEvent.pointerUp(seg(k)); advance(FRAME); };
const allFour = (): void => { for (let k = 1; k <= SEGMENTS; k++) tap(k); };
const played = (key: string) => heard.plays.filter((p) => p.key === key);
const stage = (): HTMLElement => document.querySelector<HTMLElement>('.dw-ad-stage')!;
const headLeft = (): number => parseFloat(([...document.querySelectorAll<HTMLElement>('div.dw-wig-part')].at(-1))!.style.left);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date'] });
  heard.plays.length = 0;
  heard.loops.length = 0;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => WIDTH });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

describe('the segments', () => {
  test('there are four buttons, labeled "Wiggler segment k of 4", none pressed, and the head is not one', () => {
    mount();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([1, 2, 3, 4].map((k) => `Wiggler segment ${k} of 4`));
    for (const b of screen.getAllByRole('button')) expect(b.getAttribute('aria-pressed')).toBe('false');
  });

  test('a pointer press squeaks at rate 1, and its release leaves the segment pressed (pink); a second press squeaks higher', () => {
    mount();
    fireEvent.pointerDown(seg(1));
    expect(played('adflock.squeak').map((p) => p.opts?.rate)).toEqual([1]);
    fireEvent.pointerUp(seg(1));
    expect(seg(1).getAttribute('aria-pressed')).toBe('true');
    tap(2);
    expect(played('adflock.squeak').map((p) => p.opts?.rate)).toEqual([1, 1.12, ]);
  });

  test('pressing a pink segment and releasing it toggles it off', () => {
    mount();
    tap(3);
    expect(seg(3).getAttribute('aria-pressed')).toBe('true');
    tap(3);
    expect(seg(3).getAttribute('aria-pressed')).toBe('false');
  });

  test('Space and Enter press on key down (once, however long held) and release on key up', () => {
    mount();
    fireEvent.keyDown(seg(2), { key: ' ' });
    fireEvent.keyDown(seg(2), { key: ' ', repeat: true });
    expect(played('adflock.squeak').length).toBe(1);
    fireEvent.keyUp(seg(2), { key: ' ' });
    expect(seg(2).getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyDown(seg(4), { key: 'Enter' });
    fireEvent.keyUp(seg(4), { key: 'Enter' });
    expect(seg(4).getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyDown(seg(1), { key: 'a' });
    fireEvent.keyUp(seg(1), { key: 'a' });
    expect(seg(1).getAttribute('aria-pressed')).toBe('false');
    expect(played('adflock.squeak').length).toBe(2);
  });

  test('a pointer leaving a pressed segment cancels the press: it is as it was, and another segment can be pressed', () => {
    mount();
    fireEvent.pointerDown(seg(1));
    fireEvent.pointerLeave(seg(1));
    fireEvent.pointerUp(seg(1));
    expect(seg(1).getAttribute('aria-pressed')).toBe('false');
    tap(2);
    expect(seg(2).getAttribute('aria-pressed')).toBe('true');
  });

  test('a pointer cancel and a blur cancel too', () => {
    mount();
    fireEvent.pointerDown(seg(1));
    fireEvent.pointerCancel(seg(1));
    expect(seg(1).getAttribute('aria-pressed')).toBe('false');
    fireEvent.keyDown(seg(2), { key: 'Enter' });
    fireEvent.blur(seg(2));
    fireEvent.keyUp(seg(2), { key: 'Enter' });
    expect(seg(2).getAttribute('aria-pressed')).toBe('false');
  });

  test('a secondary mouse button does not press', () => {
    mount();
    fireEvent.pointerDown(seg(1), { pointerType: 'mouse', button: 2 });
    expect(played('adflock.squeak')).toEqual([]);
  });
});

describe('the walk', () => {
  test('he walks WALK px a second along the floor (the stage less the head), and turns at the far wall', () => {
    mount();
    const from = headLeft();
    advance(1000);
    expect(headLeft() - from).toBeGreaterThan(30);
    expect(headLeft() - from).toBeLessThan(50);
    advance(6000);
    expect(headLeft()).toBeLessThanOrEqual(WIDTH - 46);
    expect(headLeft()).toBeGreaterThanOrEqual(0);
  });
});

describe('the mad turn, the charge and the launch', () => {
  test('all four pink: the growl, then the stomping loop at 640 ms, held until the launch', () => {
    mount();
    allFour();
    expect(played('adflock.growl').length).toBe(1);
    expect(heard.loops).toEqual([]);
    advance(TURN_STEP_MS * SEGMENTS + PULSE_MS);
    expect(heard.loops.map((l) => [l.key, l.gains])).toEqual([['adflock.stomp', [1]]]);
    advance(2000);
    expect(heard.loops[0]!.stops).toEqual([]);
  });

  test('the turn pulses the head and then each segment, and the head is lit on its beat', () => {
    mount();
    allFour();
    expect(document.querySelectorAll('.dw-wig-pulse').length).toBeGreaterThan(0);
    advance(TURN_STEP_MS * 5 + PULSE_MS);
    expect(document.querySelectorAll('.dw-wig-pulse').length).toBe(0);
  });

  test('while charging the stage shakes by up to 2 px', () => {
    mount({ random: () => 1 });
    allFour();
    advance(TURN_STEP_MS * SEGMENTS + PULSE_MS + 100);
    expect(stage().style.transform).toBe('translate(2px, 2px)');
  });

  test('at the launch: the stomp stops, the whoosh plays, the effect is handed his box and a drawing, and the buttons go', () => {
    const launch = vi.fn();
    mount({ launch });
    allFour();
    advance(640 + 3000 + 100);
    expect(heard.loops[0]!.stops.length).toBe(1);
    expect(played('adflock.whoosh').length).toBe(1);
    expect(launch).toHaveBeenCalledTimes(1);
    const [from, draw] = launch.mock.calls[0]!;
    expect(from.width).toBeGreaterThan(0);
    expect(from.height).toBeGreaterThan(0);
    expect(draw).toBeTruthy();
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(document.querySelector('[data-wig-flower]')).not.toBeNull();
    expect(stage().style.transform).toBe('');
  });

  test('his landing is a can-settle take, with the landing words, LANDING_MS after the whoosh', () => {
    mount();
    allFour();
    advance(640 + 3000 + 100);
    expect(played('steel-chair.can-settle-1').length + played('steel-chair.can-settle-2').length).toBe(0);
    advance(LANDING_MS);
    const take = heard.plays.filter((p) => p.key.startsWith('steel-chair.can-settle-'));
    expect(take.length).toBe(1);
    expect(take[0]!.opts).toEqual({ caption: LANDING_CAPTION });
  });

  test('the flower stays, and no more is played however long the window stays open', () => {
    mount();
    allFour();
    advance(20000);
    expect(document.querySelectorAll('[data-wig-flower]').length).toBe(1);
    expect(played('adflock.whoosh').length).toBe(1);
    expect(played('adflock.growl').length).toBe(1);
  });

  test('once mad, a press changes nothing and makes no sound', () => {
    mount();
    allFour();
    const squeaks = played('adflock.squeak').length;
    tap(1);
    expect(played('adflock.squeak').length).toBe(squeaks);
  });
});

describe('the clock stops with the toy', () => {
  test('unmounting mid-charge stops the loop, clears the frame loop and never plays the landing', () => {
    const view = mount();
    allFour();
    advance(1000);
    expect(heard.loops.length).toBe(1);
    view.unmount();
    expect(heard.loops[0]!.stops.length).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    advance(10000);
    expect(played('adflock.whoosh')).toEqual([]);
  });

  test('unmounting after the launch clears the landing, which is then never heard', () => {
    const view = mount();
    allFour();
    advance(640 + 3000 + 100);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    advance(LANDING_MS * 2);
    expect(heard.plays.filter((p) => p.key.startsWith('steel-chair.can-settle-'))).toEqual([]);
  });

  test('once launched the frame loop has ended, though the window stays', () => {
    mount();
    allFour();
    advance(640 + 3000 + 100 + LANDING_MS + 100);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a version\'s still runs no clock, draws him at the middle and takes no press', () => {
    mount({ still: true });
    expect(vi.getTimerCount()).toBe(0);
    for (const b of screen.getAllByRole('button')) expect((b as HTMLButtonElement).disabled).toBe(true);
    expect(headLeft()).toBeCloseTo((WIDTH - 46) / 2, 5);
    advance(2000);
    expect(headLeft()).toBeCloseTo((WIDTH - 46) / 2, 5);
  });
});

describe('reduced motion', () => {
  test('he does not walk: one frame at the middle of the floor', () => {
    mount({ reduced: true });
    const at = headLeft();
    expect(at).toBeCloseTo((WIDTH - 46) / 2, 5);
    advance(3000);
    expect(headLeft()).toBe(at);
  });

  test('no shake and no pulse, but the colors still change and the sounds are the same', () => {
    const launch = vi.fn();
    mount({ reduced: true, launch, random: () => 1 });
    tap(1);
    expect(seg(1).getAttribute('aria-pressed')).toBe('true');
    tap(2); tap(3); tap(4);
    expect(document.querySelectorAll('.dw-wig-pulse').length).toBe(0);
    advance(TURN_STEP_MS * SEGMENTS + PULSE_MS + 100);
    expect(stage().style.transform).toBe('');
    expect(seg(1).style.backgroundPosition).toBe(`${-108 * 2}px ${-202 * 2}px`);
    expect(played('adflock.growl').length).toBe(1);
    expect(heard.loops.map((l) => l.key)).toEqual(['adflock.stomp']);
    advance(3000);
    expect(played('adflock.whoosh').length).toBe(1);
    advance(LANDING_MS);
    expect(heard.plays.filter((p) => p.key.startsWith('steel-chair.can-settle-')).length).toBe(1);
  });

  test('at the launch he is removed without flight: the effect is never asked to fly him, and the flower is on the floor', () => {
    const launch = vi.fn();
    mount({ reduced: true, launch });
    allFour();
    advance(640 + 3000 + 100);
    expect(launch).not.toHaveBeenCalled();
    expect(screen.queryAllByRole('button')).toEqual([]);
    const flower = document.querySelector<HTMLElement>('[data-wig-flower]')!;
    expect(flower).not.toBeNull();
    expect(flower.classList.contains('dw-wig-flower')).toBe(false);
  });
});
