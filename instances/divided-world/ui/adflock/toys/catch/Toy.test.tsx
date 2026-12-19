/**
 * The catching toy, drawn (docs/plans/2026-12-19-adflock-toys-plan.md, Task 9): the whack and fly motions' press paths, the keyboard's
 * Swing, a win and its call to action, a timeout, Play again, reduced motion's jumps, a version's still, and nothing running after the toy goes.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PUNCH, DUCK } from './fixtures.ts';
import CatchToy from './Toy.tsx';
import { WIN_WORDS } from '../../ads.ts';
import type { Ad } from '../../ads.ts';

const hub = vi.hoisted(() => ({ play: vi.fn(async (_key: string) => null) }));
vi.mock('../../../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../../../engine/ui/audio/sound.ts')>();
  return { ...actual, useSound: () => ({ play: hub.play, loop: vi.fn(), caption: vi.fn() }) };
});
const played = () => hub.play.mock.calls.map(([k]) => k);

beforeEach(() => {
  hub.play.mockClear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

type Props = Partial<Parameters<typeof CatchToy>[0]>;
/** Draws a toy; the random sits at the middle by default, so a flier starts on the crosshair and a first hole is 3. */
function draw(ad: Ad, props: Props = {}) {
  const setCta = vi.fn();
  const spawn = vi.fn();
  const toy = ad.toy as Parameters<typeof CatchToy>[0]['toy'];
  const view = render(<CatchToy toy={toy} ad={ad} reduced={false} random={() => 0.5} still={false} spawn={spawn} setCta={setCta} {...props} />);
  return { setCta, spawn, ...view };
}
const hole = (k: number) => screen.getByRole('button', { name: new RegExp(`^Hole ${k} of 6`, 'u') });
const upHole = () => screen.getByRole('button', { name: /the target is up/u });
const elapse = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const target = () => document.querySelector('.dw-ad-catch-target') as HTMLElement;
const swing = () => screen.getByRole('button', { name: 'Swing: hits when the target crosses the crosshair' });

test('whack: six holes named by number, one of them with the target up, and the HUD', () => {
  draw(PUNCH);
  for (let k = 1; k <= 6; k++) expect(hole(k)).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /the target is up$/u })).toHaveLength(1);
  expect(screen.getByText('HITS: 0/5')).toBeTruthy();
  expect(screen.getByText('TIME: 0:15')).toBeTruthy();
});

test('whack: pressing the hole the target is up in is a hit with its words and a bonk', () => {
  draw(PUNCH);
  fireEvent.click(upHole());
  expect(screen.getByText('HITS: 1/5')).toBeTruthy();
  expect(screen.getByText(PUNCH.toy.hit)).toBeTruthy();
  expect(played()).toEqual(['adflock.bonk']);
  expect(screen.queryAllByRole('button', { name: /the target is up/u })).toHaveLength(0);
});

test('whack: pressing another hole is a miss with its words and a whiff', () => {
  draw(PUNCH);
  const up = upHole().getAttribute('aria-label');
  const other = screen.getAllByRole('button', { name: /^Hole/u }).find((b) => b.getAttribute('aria-label') !== up)!;
  fireEvent.click(other);
  expect(screen.getByText('MISSED!')).toBeTruthy();
  expect(screen.getByText('HITS: 0/5')).toBeTruthy();
  expect(played()).toEqual(['adflock.whiff']);
});

test('whack: the target stays up 900 ms, is down 400 ms, and comes up in another hole', () => {
  draw(PUNCH);
  const first = upHole().getAttribute('aria-label');
  elapse(899);
  expect(upHole().getAttribute('aria-label')).toBe(first);
  elapse(1);
  expect(screen.queryAllByRole('button', { name: /the target is up/u })).toHaveLength(0);
  elapse(399);
  expect(screen.queryAllByRole('button', { name: /the target is up/u })).toHaveLength(0);
  elapse(1);
  expect(upHole().getAttribute('aria-label')).not.toBe(first);
});

test('whack: five hits win: the prize screen, the fanfare, the call to action relabeled, and Play again gives it back', () => {
  const { setCta, spawn } = draw(PUNCH);
  for (let i = 0; i < 5; i++) {
    fireEvent.click(upHole());
    elapse(400);
  }
  expect(screen.getByText(WIN_WORDS.heading)).toBeTruthy();
  expect(screen.getByText(PUNCH.toy.prize)).toBeTruthy();
  expect(played()).toContain('adflock.fanfare');
  expect(setCta).toHaveBeenCalledTimes(1);
  const cta = setCta.mock.calls[0]![0];
  expect(cta.words).toBe('CLAIM PRIZE');
  cta.press();
  expect(spawn).toHaveBeenCalledTimes(1);
  expect(screen.queryAllByRole('button', { name: /^Hole/u })).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: WIN_WORDS.again }));
  expect(setCta).toHaveBeenLastCalledWith(null);
  expect(screen.getByText('HITS: 0/5')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /^Hole/u })).toHaveLength(6);
});

test('whack: after Play again the target never comes up twice running in the same hole', () => {
  draw(PUNCH);
  for (let i = 0; i < 5; i++) {
    fireEvent.click(upHole());
    elapse(400);
  }
  fireEvent.click(screen.getByRole('button', { name: WIN_WORDS.again }));
  const first = upHole().getAttribute('aria-label');
  elapse(900);
  elapse(400);
  expect(upHole().getAttribute('aria-label')).not.toBe(first);
});

test('the winner heading blinks at 2 Hz, and is steady under reduced motion', () => {
  const win = (props: Props) => {
    draw(PUNCH, props);
    for (let i = 0; i < 5; i++) { fireEvent.click(upHole()); elapse(400); }
    return screen.getByText(WIN_WORDS.heading);
  };
  const blink = win({});
  expect(blink.className).toContain('dw-ad-catch-blink');
  cleanup();
  hub.play.mockClear();
  expect(win({ reduced: true }).className).not.toContain('dw-ad-catch-blink');
});

test('whack: 15 seconds after the first press the game times out with its words, Play again and a wah-wah', () => {
  const { setCta } = draw(PUNCH);
  fireEvent.click(upHole());
  elapse(14000);
  expect(screen.queryByText("TIME'S UP!")).toBeNull();
  expect(screen.getByText('TIME: 0:01')).toBeTruthy();
  elapse(1100);
  expect(screen.getByText("TIME'S UP!")).toBeTruthy();
  expect(played()).toContain('adflock.wahwah');
  expect(setCta).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: WIN_WORDS.again }));
  expect(screen.getByText('TIME: 0:15')).toBeTruthy();
  expect(screen.getByText('HITS: 0/5')).toBeTruthy();
  expect(setCta).toHaveBeenLastCalledWith(null);
});

test('the clock does not start until the first press', () => {
  draw(PUNCH);
  elapse(60_000);
  expect(screen.getByText('TIME: 0:15')).toBeTruthy();
  expect(screen.queryByText("TIME'S UP!")).toBeNull();
});

test('fly: the HUD counts CAUGHT, shows no time with no limit, and the Swing is named for its job', () => {
  draw(DUCK);
  expect(screen.getByText('CAUGHT: 0/3')).toBeTruthy();
  expect(screen.queryByText(/TIME:/u)).toBeNull();
  expect(swing()).toBeTruthy();
});

test('fly: pressing the target is a hit, and pressing the stage elsewhere is a miss', () => {
  draw(DUCK);
  fireEvent.click(target());
  expect(screen.getByText('CAUGHT: 1/3')).toBeTruthy();
  expect(screen.getByText('GOTCHA!')).toBeTruthy();
  expect(played()).toEqual(['adflock.bonk']);
  fireEvent.click(document.querySelector('.dw-ad-stage')!);
  expect(screen.getByText('*quack*')).toBeTruthy();
  expect(screen.getByText('CAUGHT: 1/3')).toBeTruthy();
  expect(played()).toEqual(['adflock.bonk', 'adflock.whiff']);
});

test('fly: Swing is a hit while the target is on the crosshair and a miss once it has drifted off', () => {
  draw(DUCK);
  fireEvent.click(swing());
  expect(screen.getByText('CAUGHT: 1/3')).toBeTruthy();
  elapse(1500);
  fireEvent.click(swing());
  expect(screen.getByText('CAUGHT: 1/3')).toBeTruthy();
  expect(screen.getByText('*quack*')).toBeTruthy();
});

test('fly: the target drifts at 90 px a second and stays inside the stage', () => {
  draw(DUCK);
  const x0 = Number(target().dataset.x);
  const y0 = Number(target().dataset.y);
  elapse(500);
  const moved = Math.hypot(Number(target().dataset.x) - x0, Number(target().dataset.y) - y0);
  expect(moved).toBeGreaterThan(40);
  expect(moved).toBeLessThan(50);
  elapse(30_000);
  const x = Number(target().dataset.x);
  const y = Number(target().dataset.y);
  expect(x).toBeGreaterThanOrEqual(0);
  expect(y).toBeGreaterThanOrEqual(0);
  expect(y).toBeLessThanOrEqual(130);
});

test('fly: reduced motion moves the target in jumps every 400 ms, none between', () => {
  draw(DUCK, { reduced: true });
  const x0 = target().dataset.x;
  const y0 = target().dataset.y;
  elapse(399);
  expect(target().dataset.x).toBe(x0);
  elapse(1);
  expect(`${target().dataset.x},${target().dataset.y}`).not.toBe(`${x0},${y0}`);
  const x1 = target().dataset.x;
  elapse(399);
  expect(target().dataset.x).toBe(x1);
});

test('fly: three catches win, with the prize, the fanfare and the call to action', () => {
  const { setCta } = draw(DUCK);
  for (let i = 0; i < 3; i++) fireEvent.click(target());
  expect(screen.getByText(WIN_WORDS.heading)).toBeTruthy();
  expect(screen.getByText(DUCK.toy.prize)).toBeTruthy();
  expect(setCta).toHaveBeenCalledWith({ words: 'CLAIM PRIZE', press: expect.any(Function) });
  expect(played().at(-1)).toBe('adflock.fanfare');
});

test('a version still draws one frame: no timers run, nothing moves and a press changes nothing', () => {
  draw(PUNCH, { still: true });
  const up = upHole().getAttribute('aria-label');
  expect(vi.getTimerCount()).toBe(0);
  elapse(5000);
  expect(upHole().getAttribute('aria-label')).toBe(up);
  fireEvent.click(upHole());
  expect(screen.getByText('HITS: 0/5')).toBeTruthy();
  cleanup();
  draw(DUCK, { still: true });
  expect(vi.getTimerCount()).toBe(0);
  fireEvent.click(swing());
  expect(screen.getByText('CAUGHT: 0/3')).toBeTruthy();
  expect(played()).toEqual([]);
});

test('nothing keeps running after the toy goes, in play or on the prize screen', () => {
  const a = draw(PUNCH);
  fireEvent.click(upHole());
  a.unmount();
  expect(vi.getTimerCount()).toBe(0);
  const b = draw(DUCK);
  b.unmount();
  expect(vi.getTimerCount()).toBe(0);
  const c = draw(DUCK, { reduced: true });
  c.unmount();
  expect(vi.getTimerCount()).toBe(0);
  const d = draw(DUCK);
  for (let i = 0; i < 3; i++) fireEvent.click(target());
  expect(vi.getTimerCount()).toBe(0);
  d.unmount();
});
