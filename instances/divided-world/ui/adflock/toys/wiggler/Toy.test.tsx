/**
 * The Wiggler toy (docs/plans/2026-12-19-adflock-toys-plan.md, Task 7), as a reader meets it: the four segment buttons and their labels, a press by pointer and by key, the cancel, the sounds each moment plays,
 * the launch handed to the effect, the clock that stops with the toy, and reduced motion. The model's own cases are model.test.ts's; time is faked, so a frame is 16 ms of it.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Ad } from '../../ads.ts';
import { LANDING_MS } from '../../sounds.ts';
import { CHARGE, PULSE_MS, TURN_STEP_MS, SEGMENTS } from './model.ts';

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
const ANNOYED = 150;
/** The floor of the 220 px stage, less the widest head (46 px). */
const FLOOR = WIDTH - 46;
/** From his going mad to his breakout, at the most: the turn, the charge, and the longest run after it to the wall he leaves by, past the other one, two floors at CHARGE (#2122). */
const OUT = 640 + 3000 + Math.ceil(((2 * FLOOR) / CHARGE) * 1000) + FRAME * 2;

interface Opts { reduced?: boolean; still?: boolean; random?: () => number; launch?: (from: DOMRect, draw: unknown, dir: 1 | -1) => void }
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
  vi.restoreAllMocks();
  vi.useRealTimers();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

describe('the picture', () => {
  const head = (): HTMLElement => ([...document.querySelectorAll<HTMLElement>('div.dw-wig-part')].at(-1))!;

  test('the calm head alternates its two frames as time goes on', () => {
    mount();
    const seen = new Set<string>();
    for (let t = 0; t < 700; t += FRAME) { advance(FRAME); seen.add(head().style.backgroundPosition); }
    expect(seen).toEqual(new Set([`${-28 * 2}px ${-190 * 2}px`, `${-52 * 2}px ${-190 * 2}px`]));
  });

  test('his feet stand centered under the body as drawn: the middle of the leftmost edge of any part and the rightmost, folded at a wall or not', () => {
    mount();
    for (const ms of [1000, 3000, 5000, 7000]) {
      advance(ms === 1000 ? 1000 : 2000);
      const parts = [...document.querySelectorAll<HTMLElement>('.dw-wig-part')];
      const feet = parts[0]!;
      const body = parts.slice(1);
      const left = Math.min(...body.map((p) => parseFloat(p.style.left))), right = Math.max(...body.map((p) => parseFloat(p.style.left) + parseFloat(p.style.width)));
      expect(parseFloat(feet.style.width)).toBe(80);
      expect(parseFloat(feet.style.left), `after ${ms} ms`).toBeCloseTo((left + right) / 2 - 40, 6);
    }
  });

  /* The owner's "wiggler only has 3 body segments when going to the left, 4 as expected when going to the right". On the 220 px stage the floor is 174 px: at 3 s all five parts walk right in open floor, at 7.5 s all five walk left. */
  const shown = (): number[] => {
    const parts = [...document.querySelectorAll<HTMLElement>('.dw-wig-part')].filter((p) => Number(p.style.zIndex) > 0).map((p) => ({ el: p, l: parseFloat(p.style.left), r: parseFloat(p.style.left) + parseFloat(p.style.width), z: Number(p.style.zIndex) }));
    return [1, 2, 3, 4].map((k) => {
      const me = parts.find((p) => p.el === seg(k))!;
      /* The part's box less every part drawn over it (a higher level), as px along the floor. */
      let free = [[me.l, me.r]];
      for (const o of parts.filter((p) => p.z > me.z)) free = free.flatMap(([a, b]) => [[a!, Math.min(b!, o.l)], [Math.max(a!, o.r), b!]]).filter(([a, b]) => b! > a!);
      return free.reduce((n, [a, b]) => n + b! - a!, 0);
    });
  };

  test('every segment shows at least 16 px of itself past the parts drawn over it, walking right and walking left', () => {
    mount();
    advance(3000);
    expect(headLeft(), 'walking right, mid-floor').toBeGreaterThan(80);
    for (const [k, px] of shown().entries()) expect(px, `walking right, segment ${k + 1}`).toBeGreaterThanOrEqual(16);
    advance(4500);
    for (const [k, px] of shown().entries()) expect(px, `walking left, segment ${k + 1}`).toBeGreaterThanOrEqual(16);
    /* Both calm heads (22 and 23 sheet columns wide) are met walking left. */
    for (let t = 0; t < 500; t += FRAME) { advance(FRAME); for (const [k, px] of shown().entries()) expect(px, `walking left, segment ${k + 1}, +${t} ms`).toBeGreaterThanOrEqual(16); }
  });

  test('no part jumps: each part\'s middle moves less than a px a frame, through both walls and every turn of a sprite', () => {
    mount();
    let was: number[] | null = null;
    for (let t = 0; t < 12_000; t += FRAME) {
      advance(FRAME);
      const mids = [1, 2, 3, 4].map((k) => seg(k)).map((p) => parseFloat(p.style.left) + parseFloat(p.style.width) / 2);
      if (was) for (const [k, m] of mids.entries()) expect(Math.abs(m - was[k]!), `segment ${k + 1} at ${t} ms`).toBeLessThan(1);
      was = mids;
    }
  });

  test('a leg with no body over it is clipped away in the feet\'s own columns: on a stage narrower than his body, folded at a wall the feet carry an inset, and walking straight they carry none', () => {
    /* A stage of 86 px, a floor of 40: at 220 the body covers every leg at both walls (contact.test.tsx), so nothing is clipped there. */
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 86 });
    mount();
    const seen = new Set<string>();
    for (let i = 0; i < 700; i++) { advance(FRAME); seen.add(document.querySelector<HTMLElement>('div.dw-wig-part')!.style.clipPath); }
    expect(seen.has('')).toBe(true);
    const clips = [...seen].filter((c) => c !== '');
    expect(clips.length).toBeGreaterThan(0);
    for (const c of clips) expect(c).toMatch(/^inset\(0(px)? \d+px 0(px)? \d+px\)$/);
  });

  test('his feet step through the sheet\'s seven frames by the distance walked: a frame every six px', () => {
    mount();
    const feet = (): string => document.querySelector<HTMLElement>('div.dw-wig-part')!.style.backgroundPosition;
    expect(feet()).toBe(`${-107 * 2}px ${-45 * 2}px`);
    advance(1000);
    /* About 40 px walked: the seventh frame (the one of 9 rows, at y 146). */
    expect(feet()).toBe(`${-107 * 2}px ${-146 * 2}px`);
  });

  test('the head is drawn over the first segment, that over the second, and the feet under all', () => {
    mount();
    const z = (el: Element): number => Number((el as HTMLElement).style.zIndex);
    const levels = [1, 2, 3, 4].map((k) => z(seg(k)));
    expect(levels).toEqual([...levels].sort((a, b) => b - a));
    expect(new Set(levels).size).toBe(4);
    expect(z(head())).toBeGreaterThan(levels[0]!);
    expect(z(document.querySelector('div.dw-wig-part')!)).toBeLessThan(levels[3]!);
  });
});

describe('which way he faces', () => {
  /* The sheet's sprites face LEFT, so a part walking right is drawn flipped (-1) and one walking left as the sheet has it (1). A frame is 16 ms; he walks 40 px/s along a floor of 220 - 46 = 174 px and turns there. */
  const flip = (el: Element): string => (el as HTMLElement).style.getPropertyValue('--dw-wig-flip');
  const headEl = (): HTMLElement => ([...document.querySelectorAll<HTMLElement>('div.dw-wig-part')].at(-1))!;

  test('walking right, the head and every segment are drawn flipped, so the left-facing art faces right', () => {
    mount();
    advance(2000);
    expect(flip(headEl())).toBe('-1');
    for (let k = 1; k <= SEGMENTS; k++) expect(flip(seg(k)), `segment ${k}`).toBe('-1');
  });

  test('past the wall the head walks left and is drawn as the sheet has it, while a segment still to reach the wall stays flipped', () => {
    mount();
    advance(5500);
    expect(flip(headEl())).toBe('1');
    expect(flip(seg(1))).toBe('1');
    /* About 220 px walked on a floor of 174: segment 1 trails the head by 27 px of path (`SPACING` and the 11 of `GAP`, half of what the widest head is wider than a segment) and has turned; segment 4 trails by 75 and has not yet reached the wall. */
    expect(flip(seg(4))).toBe('-1');
  });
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

  test('a pointer that leaves a pressed segment does not end the press: the pointer is captured, and its release still turns the segment pink (#2079)', () => {
    mount();
    const capture = vi.fn();
    (seg(1) as unknown as { setPointerCapture: (id: number) => void }).setPointerCapture = capture;
    (seg(1) as unknown as { hasPointerCapture: (id: number) => boolean }).hasPointerCapture = (id) => id === 7;
    fireEvent.pointerDown(seg(1), { pointerId: 7 });
    expect(capture).toHaveBeenCalledWith(7);
    fireEvent.pointerLeave(seg(1), { pointerId: 7 });
    fireEvent.pointerUp(seg(1), { pointerId: 7 });
    expect(seg(1).getAttribute('aria-pressed')).toBe('true');
    tap(2);
    expect(seg(2).getAttribute('aria-pressed')).toBe('true');
  });

  test('a pointer that leaves a pressed segment ends the press when capture failed: setPointerCapture throwing, or the element not holding the pointer', () => {
    mount();
    (seg(1) as unknown as { setPointerCapture: (id: number) => void }).setPointerCapture = () => { throw new Error('gone'); };
    fireEvent.pointerDown(seg(1), { pointerId: 7 });
    fireEvent.pointerLeave(seg(1), { pointerId: 7 });
    fireEvent.pointerUp(seg(1), { pointerId: 7 });
    expect(seg(1).getAttribute('aria-pressed')).toBe('false');
    (seg(2) as unknown as { hasPointerCapture: (id: number) => boolean }).hasPointerCapture = () => false;
    fireEvent.pointerDown(seg(2), { pointerId: 8 });
    fireEvent.pointerLeave(seg(2), { pointerId: 8 });
    fireEvent.pointerUp(seg(2), { pointerId: 8 });
    expect(seg(2).getAttribute('aria-pressed')).toBe('false');
  });

  test('a lost pointer capture with the press still held ends it, and an element without setPointerCapture still presses', () => {
    mount();
    fireEvent.pointerDown(seg(1));
    fireEvent.lostPointerCapture(seg(1));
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
  test('he charges at three times his walk: the charge covers a stretch of floor three times as long as a walk does', () => {
    mount();
    allFour();
    advance(640 + 50);
    const at = headLeft();
    advance(200);
    const charged = headLeft() - at;
    expect(charged).toBeGreaterThan(18);
    expect(charged).toBeLessThan(30);
  });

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
    const [x, y] = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(stage().style.transform)!.slice(1).map(Number);
    expect(Math.abs(x!)).toBeLessThanOrEqual(2);
    expect(Math.abs(y!)).toBeLessThanOrEqual(2);
    expect(x === 0 && y === 0).toBe(false);
  });

  test('at the launch: the stomp stops, the whoosh plays, the effect is handed his box and a drawing, and the buttons go', () => {
    const launch = vi.fn();
    mount({ launch });
    allFour();
    advance(OUT);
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

  test('the landing is the effect\'s: the toy plays no can-settle of its own, however long it stays', () => {
    mount();
    allFour();
    advance(OUT + LANDING_MS * 2);
    expect(heard.plays.filter((p) => p.key.startsWith('steel-chair.can-settle-'))).toEqual([]);
  });

  test('the box handed to the effect is the body\'s on the page: the stage\'s border box moved by where the parts stand', () => {
    const launch = vi.fn();
    const at = { left: 100, top: 300, right: 100 + WIDTH, bottom: 300 + 130, width: WIDTH, height: 130, x: 100, y: 300, toJSON: () => ({}) };
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(at as DOMRect);
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 130 });
    mount({ launch });
    allFour();
    advance(OUT);
    const [from] = launch.mock.calls[0]!;
    /* The parts stand on the stage's floor: the body's bottom is the floor's height up from the stage's bottom, its top the head's top; it lies in the stage across. */
    expect(from.bottom).toBe(300 + 130 - 12);
    expect(from.top).toBe(from.bottom - from.height);
    /* The box runs from the feet's bottom (the floor's 12, the lowest part) to the head's top. The head is 24 sheet rows, 48 px, and stands 32 px over the stage's bottom, or 34 on the hop, with the parts under it
     * (Toy.tsx `OVERLAP`, the legs' tops at 34 and 36), so its top is at 80 or 82 and the box is 80 - 12 = 68 to 82 - 12 = 70 px tall. A box taller or shorter than that means the head or the feet moved. */
    expect(from.height).toBeGreaterThanOrEqual(68);
    expect(from.height).toBeLessThanOrEqual(70);
    expect(from.left).toBeGreaterThanOrEqual(100 - 64);
    expect(from.right).toBeLessThanOrEqual(100 + WIDTH);
    expect(from.width).toBeGreaterThanOrEqual(46);
    delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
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
  test('unmounting mid-charge stops the loop and clears the frame loop and every timer', () => {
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

  test('once launched the frame loop has ended, though the window stays', () => {
    mount();
    allFour();
    advance(OUT);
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
    expect(launch).toHaveBeenCalledTimes(1);
  });

  test('at the launch he is removed without flight: the effect is told there is nothing to fly (a null drawing, so it still plays the landing), and the flower is on the floor', () => {
    const launch = vi.fn();
    mount({ reduced: true, launch });
    allFour();
    advance(640 + 3000 + 100);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(launch.mock.calls[0]![1]).toBeNull();
    expect(screen.queryAllByRole('button')).toEqual([]);
    const flower = document.querySelector<HTMLElement>('[data-wig-flower]')!;
    expect(flower).not.toBeNull();
    expect(flower.classList.contains('dw-wig-flower')).toBe(false);
    expect(flower.className).toBe('dw-wig-part');
    /* The flower is drawn as the sheet has it (facing left), so it is not flipped. */
    expect(flower.style.getPropertyValue('--dw-wig-flip')).toBe('1');
  });
});

describe('which segment an event is for', () => {
  test('another segment\'s blur, key up or pointer leaving ends nothing: the held one stays held', () => {
    mount();
    fireEvent.keyDown(seg(1), { key: ' ' });
    fireEvent.blur(seg(2));
    fireEvent.keyUp(seg(2), { key: ' ' });
    fireEvent.pointerLeave(seg(3));
    fireEvent.pointerCancel(seg(4));
    expect(seg(1).style.backgroundPosition).toBe(`${-108 * 2}px ${-202 * 2}px`);
    fireEvent.keyUp(seg(1), { key: ' ' });
    expect(seg(1).getAttribute('aria-pressed')).toBe('true');
  });

  test('a mouse press of a second segment while the first is held by a key is ignored, and the first\'s blur then cancels only the first', () => {
    mount();
    fireEvent.keyDown(seg(1), { key: ' ' });
    fireEvent.pointerDown(seg(2));
    expect(played('adflock.squeak').length).toBe(1);
    fireEvent.blur(seg(1));
    expect(seg(1).getAttribute('aria-pressed')).toBe('false');
    expect(seg(2).getAttribute('aria-pressed')).toBe('false');
  });

  test('a mouse hold on one segment survives a Space press and release on another', () => {
    mount();
    fireEvent.pointerDown(seg(1));
    fireEvent.keyDown(seg(2), { key: ' ' });
    fireEvent.keyUp(seg(2), { key: ' ' });
    fireEvent.pointerUp(seg(1));
    expect(seg(1).getAttribute('aria-pressed')).toBe('true');
    expect(seg(2).getAttribute('aria-pressed')).toBe('false');
  });

  test('Space is kept from scrolling the page, held or repeating, and Enter likewise', () => {
    mount();
    expect(fireEvent.keyDown(seg(1), { key: ' ' })).toBe(false);
    expect(fireEvent.keyDown(seg(1), { key: ' ', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(seg(1), { key: 'Enter' })).toBe(false);
    expect(fireEvent.keyDown(seg(1), { key: 'a' })).toBe(true);
  });
});

describe('the clock is not kept for nothing', () => {
  class Watch {
    static all: Watch[] = [];
    constructor(readonly cb: (e: { isIntersecting: boolean }[]) => void) { Watch.all.push(this); }
    observe() {}
    unobserve() {}
    disconnect() { Watch.all = Watch.all.filter((w) => w !== this); }
    static report(isIntersecting: boolean): void { act(() => { for (const w of Watch.all) w.cb([{ isIntersecting }]); }); }
  }
  beforeEach(() => { Watch.all = []; vi.stubGlobal('IntersectionObserver', Watch); });
  afterEach(() => { vi.unstubAllGlobals(); });

  test('no frame is requested under reduced motion or in a still, but the turn still happens by timers', () => {
    const raf = vi.spyOn(globalThis, 'requestAnimationFrame');
    mount({ reduced: true });
    allFour();
    advance(640 + 3000 + 100);
    expect(raf).not.toHaveBeenCalled();
    expect(played('adflock.whoosh').length).toBe(1);
    cleanup();
    mount({ still: true });
    advance(1000);
    expect(raf).not.toHaveBeenCalled();
  });

  test('the head is calm again 150 ms after a release even with no frame loop', () => {
    mount({ reduced: true });
    tap(1);
    const calmHead = (): string => ([...document.querySelectorAll<HTMLElement>('div.dw-wig-part')].at(-1))!.style.backgroundPosition;
    advance(ANNOYED + 20);
    expect(calmHead()).toBe(`${-28 * 2}px ${-190 * 2}px`);
  });

  test('the loop is paused while the stage is out of view and resumes, without a jump, when it is back', () => {
    mount();
    Watch.report(true);
    const raf = vi.spyOn(globalThis, 'requestAnimationFrame');
    advance(500);
    const moved = headLeft();
    expect(moved).toBeGreaterThan(0);
    Watch.report(false);
    raf.mockClear();
    advance(5000);
    expect(raf).not.toHaveBeenCalled();
    expect(headLeft()).toBe(moved);
    Watch.report(true);
    advance(FRAME * 2);
    expect(raf).toHaveBeenCalled();
    expect(headLeft() - moved).toBeLessThan(5);
  });

  test('out of view he still turns and charges on time, and at the charge\'s end breaks out at once through the wall facing more of the screen, with no one watching him run there (#2122)', () => {
    const launch = vi.fn();
    mount({ launch });
    Watch.report(false);
    allFour();
    advance(640 + 3000 + FRAME);
    expect(played('adflock.growl').length).toBe(1);
    expect(played('adflock.whoosh').length).toBe(1);
    /* jsdom's stage stands at the window's left edge, so the room is on the right. */
    expect(launch).toHaveBeenCalledTimes(1);
    expect(launch.mock.calls[0]![2]).toBe(1);
    expect(parseFloat(document.querySelector<HTMLElement>('[data-wig-flower]')!.style.left)).toBe(FLOOR);
  });

  test('a run to the wall that goes out of view is finished at once: he breaks out through his wall, and the stomping stops (#2122)', () => {
    const launch = vi.fn();
    mount({ launch });
    Watch.report(true);
    allFour();
    /* The charge's time runs out in view, and he is still short of the right wall (the room is on the right in jsdom). */
    advance(640 + 3000 + FRAME);
    expect(launch).not.toHaveBeenCalled();
    Watch.report(false);
    advance(FRAME);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(launch.mock.calls[0]![2]).toBe(1);
    expect(heard.loops[0]!.stops.length).toBe(1);
    expect(parseFloat(document.querySelector<HTMLElement>('[data-wig-flower]')!.style.left)).toBe(FLOOR);
  });

  test('a launch reached by a late first frame (frames skipped) plays the growl and the whoosh once each, in order, and starts no stomp it would never stop', () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t);
    mount();
    Watch.report(true);
    for (let k = 1; k <= 4; k++) { fireEvent.pointerDown(seg(k)); fireEvent.pointerUp(seg(k)); }
    t += 20000;
    advance(FRAME * 2);
    expect(heard.plays.map((p) => p.key).filter((k) => k.startsWith('adflock.') && k !== 'adflock.squeak')).toEqual(['adflock.growl', 'adflock.whoosh']);
    expect(heard.loops).toEqual([]);
  });

  test('his shake draws from a generator of its own: the screen\'s random is drawn once for it, not once a frame', () => {
    const random = vi.fn(() => 0.5);
    mount({ random });
    allFour();
    advance(640 + 1500);
    expect(random).toHaveBeenCalledTimes(1);
  });
});

describe('focus at the launch', () => {
  test('focus that was on a segment goes to the stage when his buttons go, and focus elsewhere is left alone', () => {
    mount();
    seg(2).focus();
    allFour();
    advance(OUT);
    expect(document.activeElement).toBe(stage());
    expect(stage().getAttribute('tabindex')).toBe('-1');
    cleanup();
    const outside = document.createElement('button');
    document.body.append(outside);
    mount();
    outside.focus();
    allFour();
    advance(OUT);
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });
});

/* #2122, the owner's words: "anytime one of his segments is turned pink, he should speed up a little bit. Slow back down if it's turned yellow again. And I think the breakout should happen only when he collides with
 * either the left or right edge. And it should happen in that direction of force." */
describe('his mood and his breakout (#2122)', () => {
  /** How far the head walks in `ms`, in open floor walking right. */
  const walked = (ms: number): number => { const from = headLeft(); advance(ms); return headLeft() - from; };

  test('he walks a step faster for each pink segment, all four pink the fastest, and back at his calm walk once they are yellow again', () => {
    mount();
    expect(walked(320)).toBeCloseTo(40 * 0.32, 0);
    tap(1);
    expect(walked(320)).toBeCloseTo(48 * 0.32, 0);
    tap(1);
    expect(walked(320)).toBeCloseTo(40 * 0.32, 0);
    cleanup();
    mount();
    allFour();
    /* The turn, 640 ms, is walked at his fastest walk; the charge after it at CHARGE. */
    expect(walked(400)).toBeCloseTo(72 * 0.4, 0);
  });

  /** Mounts him on a stage standing `left` px from the window's left edge, lets him walk `pre` ms, makes him mad, and runs frames until he breaks out: what was seen at the charge's end, and at the breakout. */
  const run = (pre: number, left = 0) => {
    cleanup();
    vi.restoreAllMocks();
    heard.plays.length = 0;
    heard.loops.length = 0;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left, right: left + WIDTH, top: 300, bottom: 430, width: WIDTH, height: 130, x: left, y: 300, toJSON: () => ({}) } as DOMRect);
    const launch = vi.fn();
    mount({ launch });
    advance(pre);
    allFour();
    advance(640 + 3000);
    const atEnd = { out: launch.mock.calls.length > 0, whoosh: played('adflock.whoosh').length, stops: heard.loops[0]?.stops.length ?? -1, shaken: stage().style.transform !== '', head: launch.mock.calls.length > 0 ? null : headLeft() };
    const moved = atEnd.out ? 0 : walked(FRAME * 3);
    advance(OUT - 640 - 3000);
    const flower = document.querySelector<HTMLElement>('[data-wig-flower]');
    return { atEnd, moved, calls: launch.mock.calls.length, dir: launch.mock.calls[0]?.[2], flowerX: flower ? parseFloat(flower.style.left) : null };
  };
  const pres = [0, 300, 700, 1100, 1500, 1900, 2300, 2700, 3100, 3500];
  /* The window is jsdom's, 1024 px wide: a stage at 0 has all its room on the right, one at 1024 - 220 - 20 has the most on the left. */
  const NEAR_RIGHT = window.innerWidth - WIDTH - 20;

  test('he breaks out only at a wall: wherever the charge ends, he leaves from the left wall or the right one', () => {
    for (const left of [0, NEAR_RIGHT]) for (const pre of pres) {
      const r = run(pre, left);
      expect(r.calls, `after ${pre} ms at ${left}`).toBe(1);
      expect([0, FLOOR], `after ${pre} ms at ${left}`).toContain(r.flowerX);
    }
  });

  /* The owner, on this issue: "check which side of the window has more empty space on it and pick that one to be the one that Wiggler breaks out of so we see more of the animation, especially on a smaller screen." */
  test('he leaves through the wall facing more of the screen, wherever the charge ends, the way he is going: rightward through the right wall, leftward through the left', () => {
    for (const pre of pres) {
      const r = run(pre, 0);
      expect([r.flowerX, r.dir], `room on the right, after ${pre} ms`).toEqual([FLOOR, 1]);
      const l = run(pre, NEAR_RIGHT);
      expect([l.flowerX, l.dir], `room on the left, after ${pre} ms`).toEqual([0, -1]);
    }
  });

  test('a charge that ends in open floor does not break out there: the stomping, the shake and the run go on until he meets the wall', () => {
    let open = 0;
    for (const left of [0, NEAR_RIGHT]) for (const pre of pres) {
      const r = run(pre, left);
      if (r.atEnd.head === null || r.atEnd.head <= 0 || r.atEnd.head >= FLOOR) continue;
      open++;
      expect(r.atEnd.out, `after ${pre} ms`).toBe(false);
      expect(r.atEnd.whoosh).toBe(0);
      expect(r.atEnd.stops).toBe(0);
      expect(r.atEnd.shaken).toBe(true);
      expect(Math.abs(r.moved)).toBeGreaterThan(4);
    }
    expect(open).toBeGreaterThan(0);
  });
});
