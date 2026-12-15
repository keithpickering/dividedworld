/**
 * Present For You's flying lid (docs/plans/2026-12-05-present-renders-design.md, section 3, step 3): a frame of the tinted `lid` sheet drawn at the arc's place, placed from the manifest's `lidFrom`
 * (in the rest frame's pixels, scaled by the box's drawn width over the rest frame's), taking no pointer, gone after LID_SECONDS, and never mounted under reduced motion or when the sheet will not tint.
 */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import manifest from './art/manifest.json';
import { Lid } from './Lid.tsx';
import { rng } from '../steel-chair/body.ts';
import { seedOfIds } from '../steel-chair/seed.ts';
import { LID_FRAMES, LID_SECONDS, presentLidArcOf, presentLidAt } from './lid.ts';

const tinted = vi.hoisted(() => ({ answer: 'blob:tinted-lid' as string | null, asked: [] as unknown[][], released: [] as unknown[][], deferred: null as Promise<string | null> | null }));
vi.mock('./sheets.ts', () => ({ decodedSheet: async () => {}, tintedSheet: async (...args: unknown[]) => { tinted.asked.push(args); return tinted.deferred ?? tinted.answer; }, releaseSheet: (...args: unknown[]) => { tinted.released.push(args); } }));

const wrapping = { paper: 'cherry', ribbon: 'gold' };
const area = { width: 600, height: 300 };
const drawn = { left: 10, top: 20, width: 96 };
const mount = (over: Partial<Parameters<typeof Lid>[0]> = {}) => render(<Lid wrapping={wrapping} play="box-1" area={area} drawn={drawn} {...over} />);
const lid = () => document.querySelector<HTMLElement>('.dw-present-flying-lid');
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => { vi.useFakeTimers(); tinted.answer = 'blob:tinted-lid'; tinted.asked.length = 0; tinted.released.length = 0; tinted.deferred = null; document.documentElement.removeAttribute('data-kb-motion'); });
afterEach(() => { cleanup(); vi.useRealTimers(); document.documentElement.removeAttribute('data-kb-motion'); });

describe('the lid', () => {
  test('releases the sheet it held when it is unmounted, once', async () => {
    const view = mount();
    await later(0);
    expect(tinted.released).toEqual([]);
    view.unmount();
    expect(tinted.released).toEqual([['lid', wrapping]]);
  });
  test('releases at once a sheet that answers after it was unmounted', async () => {
    let answer!: (u: string | null) => void;
    tinted.deferred = new Promise((res) => { answer = res; });
    const view = mount();
    view.unmount();
    await act(async () => { answer('blob:late'); await Promise.resolve(); });
    expect(tinted.released).toEqual([['lid', wrapping]]);
  });
  test('holds nothing, and so releases nothing, when the sheet will not tint', async () => {
    tinted.answer = null;
    const view = mount();
    await later(0);
    view.unmount();
    expect(tinted.released).toEqual([]);
  });
  test("draws the tinted lid sheet for the wrapping, sized from the box's drawn width, taking no pointer", async () => {
    mount();
    await later(0);
    expect(tinted.asked).toEqual([['lid', wrapping]]);
    const el = lid()!;
    const scale = drawn.width / manifest.frame.w;
    const size = manifest.sheets.lid.frame.w * scale;
    expect(el).toBeInTheDocument();
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.style.pointerEvents).toBe('none');
    expect(el.style.backgroundImage).toContain('blob:tinted-lid');
    expect(parseFloat(el.style.width)).toBeCloseTo(size, 3);
    expect(parseFloat(el.style.height)).toBeCloseTo(size, 3);
    expect(el.style.backgroundSize).toBe(`${(LID_FRAMES * size).toFixed(2)}px ${size.toFixed(2)}px`);
  });

  test("starts with its middle on the manifest's lidFrom, scaled to the drawn box", async () => {
    mount();
    await later(0);
    const scale = drawn.width / manifest.frame.w;
    const half = (manifest.sheets.lid.frame.w * scale) / 2;
    const x = drawn.left + manifest.lidFrom.x * scale - half;
    const y = drawn.top + manifest.lidFrom.y * scale - half;
    expect(lid()!.style.transform).toBe(`translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0px)`);
    expect(lid()!.style.backgroundPosition).toBe('0px 0px');
  });

  test('flies up and away: later it is above where it started and on another frame', async () => {
    mount();
    await later(0);
    const y0 = parseFloat(lid()!.style.transform.split(',')[1]!);
    await later(250);
    const el = lid()!;
    expect(parseFloat(el.style.transform.split(',')[1]!)).toBeLessThan(y0);
    expect(el.style.backgroundPosition).not.toBe('0px 0px');
  });

  test('is gone after LID_SECONDS, and says so once', async () => {
    const onDone = vi.fn();
    mount({ onDone });
    await later(0);
    expect(lid()).toBeInTheDocument();
    await later(LID_SECONDS * 1000 + 100);
    expect(lid()).toBeNull();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('is the same flight for the same play, and another for another', async () => {
    const flightOf = async (play: string) => { const v = mount({ play }); await later(0); await later(16); await later(160); const t = lid()!.style.transform; v.unmount(); return t; };
    const a = await flightOf('box-1');
    expect(await flightOf('box-1')).toBe(a);
    expect(await flightOf('box-2')).not.toBe(a);
  });

  test('never mounts under reduced motion, and never asks for the sheet', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const onDone = vi.fn();
    mount({ onDone });
    await later(LID_SECONDS * 1000 + 100);
    expect(lid()).toBeNull();
    expect(tinted.asked).toEqual([]);
  });

  test('draws nothing when the sheet will not tint', async () => {
    tinted.answer = null;
    mount();
    await later(LID_SECONDS * 1000 + 100);
    expect(lid()).toBeNull();
  });

  test('stops flying when it is unmounted: no frame is left waiting', async () => {
    const v = mount();
    await later(100);
    v.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  test("flies the arc of presentLidArcOf(rng(seedOfIds([play, 'present-lid']))) from the scaled lidFrom", async () => {
    mount();
    await later(0); await later(16); await later(160);
    const scale = drawn.width / manifest.frame.w, half = (manifest.sheets.lid.frame.w * scale) / 2;
    const arc = presentLidArcOf(rng(seedOfIds(['box-1', 'present-lid'])), { x: drawn.left + manifest.lidFrom.x * scale, y: drawn.top + manifest.lidFrom.y * scale }, area);
    const s = presentLidAt(arc, 0.16);
    expect(lid()!.style.transform).toBe(`translate3d(${(s.position.x - half).toFixed(2)}px, ${(s.position.y - half).toFixed(2)}px, 0px)`);
  });

  test('a sheet that answers after the lid was unmounted changes nothing and does not call onDone', async () => {
    let answer!: (u: string | null) => void;
    tinted.deferred = new Promise((res) => { answer = res; });
    const onDone = vi.fn();
    const v = mount({ onDone });
    v.unmount();
    await act(async () => { answer(null); await vi.advanceTimersByTimeAsync(0); });
    expect(onDone).not.toHaveBeenCalled();
    expect(lid()).toBeNull();
  });

  test('once done, a new wrapping asks for nothing and onDone is not called again', async () => {
    const onDone = vi.fn();
    const v = mount({ onDone });
    await later(0);
    await later(LID_SECONDS * 1000 + 100);
    expect(onDone).toHaveBeenCalledTimes(1);
    v.rerender(<Lid wrapping={{ paper: 'mint', ribbon: 'gold' }} play="box-1" area={area} drawn={drawn} onDone={onDone} />);
    await later(LID_SECONDS * 1000 + 100);
    expect(tinted.asked).toHaveLength(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(lid()).toBeNull();
  });

  test('a resize mid-flight does not restart the flight', async () => {
    const v = mount();
    await later(0); await later(16); await later(160);
    const before = lid()!.style.transform;
    v.rerender(<Lid wrapping={wrapping} play="box-1" area={{ width: 900, height: 500 }} drawn={{ left: 50, top: 60, width: 120 }} />);
    await later(16);
    const y = (t: string) => parseFloat(t.split(',')[1]!);
    expect(y(lid()!.style.transform)).toBeLessThan(y(before) + 20);
    expect(lid()!.style.backgroundPosition).not.toBe('0px 0px');
  });
});
