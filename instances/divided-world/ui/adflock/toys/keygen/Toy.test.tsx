/**
 * The keygen toy (docs/plans/2026-12-19-adflock-toys-plan.md, Task 8), read as a reader gets it: GENERATE crawls a log line by line with a blip each step and the error at the last,
 * opens one ad per run, and the name typed in is never sent anywhere. The sound is the instance's own slot list played through `useSound`, faked here as the Effect's tests do.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TOY_ADS, type Toy } from '../../ads.ts';
import { STEP_MS } from './model.ts';

const played = vi.hoisted(() => ({ keys: [] as string[] }));
vi.mock('../../../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../../../engine/ui/audio/sound.ts')>();
  const sound = { play: async (key: string) => { played.keys.push(key); return null; }, caption() {}, loop: () => ({ setGain() {}, setRate() {}, setTone() {}, stop() {} }) };
  return { ...actual, useSound: () => sound };
});
import KeygenToy from './Toy.tsx';

const ad = TOY_ADS.find((a) => a.toy?.kind === 'keygen')!;
const toy = ad.toy as Extract<Toy, { kind: 'keygen' }>;
type Cta = { words: string; press(): void } | null;

function mount(over: { still?: boolean; reduced?: boolean } = {}) {
  const spawn = vi.fn();
  let cta: Cta = null;
  const setCta = vi.fn((c: Cta) => { cta = c; });
  const view = render(<KeygenToy toy={toy} ad={ad} reduced={over.reduced ?? false} random={() => 0} still={over.still ?? false} spawn={spawn} setCta={setCta} />);
  return { spawn, setCta, view, press: () => act(() => { cta!.press(); }), cta: () => cta };
}
const lines = () => screen.getByRole('log').textContent ?? '';

beforeEach(() => { vi.useFakeTimers(); played.keys = []; });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('the keygen toy', () => {
  test('draws its pieces and takes the call to action', () => {
    const m = mount();
    expect(screen.getByText(toy.logo)).toBeTruthy();
    expect(screen.getByText(toy.byline)).toBeTruthy();
    expect(screen.getByLabelText(toy.nameLabel)).toBeTruthy();
    const aura = screen.getByLabelText(toy.auraLabel) as HTMLInputElement;
    expect(aura.readOnly).toBe(true);
    expect(aura.value).toBe(toy.aura);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
    expect(lines()).toBe('');
    expect(m.cta()?.words).toBe(ad.cta);
  });

  test('gives the call to action back when it goes', () => {
    const m = mount();
    m.view.unmount();
    expect(m.setCta).toHaveBeenLastCalledWith(null);
  });

  test('a run shows a line each step, with a blip each and the error at the last', () => {
    const m = mount();
    m.press();
    expect(lines()).toContain(toy.log[0]);
    expect(lines()).not.toContain(toy.log[1]);
    expect(played.keys).toEqual(['adflock.blip']);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('25');
    act(() => { vi.advanceTimersByTime(STEP_MS - 1); });
    expect(lines()).not.toContain(toy.log[1]);
    act(() => { vi.advanceTimersByTime(1); });
    expect(lines()).toContain(toy.log[1]);
    expect(played.keys).toEqual(['adflock.blip', 'adflock.blip']);
    expect(m.spawn).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(STEP_MS * 2); });
    expect(lines()).toContain(toy.log[3]);
    expect(played.keys).toEqual(['adflock.blip', 'adflock.blip', 'adflock.blip', 'adflock.error']);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
    expect(m.spawn).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(STEP_MS * 10); });
    expect(m.spawn).toHaveBeenCalledTimes(1);
  });

  test('a press while running is ignored', () => {
    const m = mount();
    m.press();
    act(() => { vi.advanceTimersByTime(STEP_MS); });
    m.press();
    expect(lines()).toContain(toy.log[1]);
    expect(played.keys).toEqual(['adflock.blip', 'adflock.blip']);
  });

  test('a finished run starts over on the next press, and spawns once more', () => {
    const m = mount();
    m.press();
    act(() => { vi.advanceTimersByTime(STEP_MS * 3); });
    expect(m.spawn).toHaveBeenCalledTimes(1);
    m.press();
    expect(lines()).toContain(toy.log[0]);
    expect(lines()).not.toContain(toy.log[1]);
    act(() => { vi.advanceTimersByTime(STEP_MS * 3); });
    expect(m.spawn).toHaveBeenCalledTimes(2);
  });

  test('the name is never in any request', () => {
    const fetchSpy = vi.fn();
    const xhrSpy = vi.fn();
    const beaconSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('XMLHttpRequest', xhrSpy);
    Object.defineProperty(navigator, 'sendBeacon', { value: beaconSpy, configurable: true });
    const m = mount();
    fireEvent.change(screen.getByLabelText(toy.nameLabel), { target: { value: 'Secret Person' } });
    expect((screen.getByLabelText(toy.nameLabel) as HTMLInputElement).value).toBe('Secret Person');
    m.press();
    act(() => { vi.advanceTimersByTime(STEP_MS * 5); });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    expect(beaconSpy).not.toHaveBeenCalled();
  });

  test('in a still no clock runs', () => {
    const m = mount({ still: true });
    m.press();
    act(() => { vi.advanceTimersByTime(STEP_MS * 5); });
    expect(vi.getTimerCount()).toBe(0);
    expect(m.spawn).not.toHaveBeenCalled();
    expect(lines()).toBe('');
  });

  test('a run leaves no timer behind when the toy goes', () => {
    const m = mount();
    m.press();
    m.view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('the scroller holds still under reduced motion and in a still', () => {
    const moving = mount();
    const cls = (screen.getByText(toy.scroller).closest('.dw-ad-kg-scroll') as HTMLElement).className;
    expect(cls).not.toContain('is-still');
    moving.view.unmount();
    mount({ reduced: true });
    expect((screen.getByText(toy.scroller).closest('.dw-ad-kg-scroll') as HTMLElement).className).toContain('is-still');
    cleanup();
    mount({ still: true });
    expect((screen.getByText(toy.scroller).closest('.dw-ad-kg-scroll') as HTMLElement).className).toContain('is-still');
  });
  test('a run in flight stops when the toy turns still: no more steps, no ad, no timer', () => {
    const m = mount();
    m.press();
    expect(played.keys).toEqual(['adflock.blip']);
    m.view.rerender(<KeygenToy toy={toy} ad={ad} reduced={false} random={() => 0} still={true} spawn={m.spawn} setCta={m.setCta} />);
    expect(vi.getTimerCount()).toBe(0);
    act(() => { vi.advanceTimersByTime(STEP_MS * 10); });
    expect(played.keys).toEqual(['adflock.blip']);
    expect(m.spawn).not.toHaveBeenCalled();
  });

  test('the log and the bar are named by the logo', () => {
    mount();
    expect(screen.getByRole('log', { name: toy.logo })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: toy.logo })).toBeTruthy();
  });
  test('the name field starts empty, and the bar is drawn as far as the run has come', () => {
    const m = mount();
    expect((screen.getByLabelText(toy.nameLabel) as HTMLInputElement).value).toBe('');
    m.press();
    expect((screen.getByRole('progressbar').firstElementChild as HTMLElement).style.width).toBe('25%');
  });

  test('a finished run leaves no timer running', () => {
    const m = mount();
    m.press();
    act(() => { vi.advanceTimersByTime(STEP_MS * toy.log.length); });
    expect(m.spawn).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a toy drawn still and then live runs from the call to action the window holds now', () => {
    const m = mount({ still: true });
    m.press();
    expect(played.keys).toEqual([]);
    m.view.rerender(<KeygenToy toy={toy} ad={ad} reduced={false} random={() => 0} still={false} spawn={m.spawn} setCta={m.setCta} />);
    m.press();
    expect(played.keys).toEqual(['adflock.blip']);
  });

  test('a run stopped by a still starts again once the toy is live', () => {
    const m = mount();
    m.press();
    m.view.rerender(<KeygenToy toy={toy} ad={ad} reduced={false} random={() => 0} still={true} spawn={m.spawn} setCta={m.setCta} />);
    m.view.rerender(<KeygenToy toy={toy} ad={ad} reduced={false} random={() => 0} still={false} spawn={m.spawn} setCta={m.setCta} />);
    expect(lines()).toBe('');
    m.press();
    expect(played.keys).toEqual(['adflock.blip', 'adflock.blip']);
  });

  test('a shorter log runs to its own last line', () => {
    const m = mount();
    const short = { ...toy, log: toy.log.slice(0, 2) };
    m.view.rerender(<KeygenToy toy={short} ad={ad} reduced={false} random={() => 0} still={false} spawn={m.spawn} setCta={m.setCta} />);
    m.press();
    act(() => { vi.advanceTimersByTime(STEP_MS * 10); });
    expect(played.keys).toEqual(['adflock.blip', 'adflock.error']);
    expect(m.spawn).toHaveBeenCalledTimes(1);
  });
});
