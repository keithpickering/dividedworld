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
/** A press as a browser sends it from a mouse's main button or a first finger (jsdom's own default is not primary). */
const PRIMARY = { isPrimary: true, button: 0 } as const;
const swing = () => screen.getByRole('button', { name: 'Swing: hits when the target crosses the crosshair' });

test('whack: six holes named by number, one of them with the target up, and the HUD', () => {
  draw(PUNCH);
  for (let k = 1; k <= 6; k++) expect(hole(k)).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /the target is up$/u })).toHaveLength(1);
  expect(screen.getByText('HITS: 0/5')).toBeTruthy();
  expect(screen.getByText('TIME: 0:15')).toBeTruthy();
});

test('whack: the sprite shows in the hole the target is up in, and the other holes are empty', () => {
  draw(PUNCH);
  expect(upHole().textContent).toBe(PUNCH.toy.sprite);
  const down = screen.getAllByRole('button', { name: /^Hole \d of 6$/u });
  expect(down).toHaveLength(5);
  for (const b of down) expect(b.textContent).toBe('');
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
  expect(screen.getAllByText(PUNCH.toy.prize).length).toBeGreaterThan(0);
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
  expect(screen.getAllByText("TIME'S UP!").length).toBeGreaterThan(0);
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

test('fly: a press with another mouse button, or by a pointer that is not the primary one, is neither a hit nor a miss', () => {
  draw(DUCK);
  fireEvent.pointerDown(target(), { ...PRIMARY, button: 2 });
  fireEvent.pointerDown(document.querySelector('.dw-ad-stage')!, { ...PRIMARY, button: 1 });
  fireEvent.pointerDown(document.querySelector('.dw-ad-stage')!, { isPrimary: false });
  expect(screen.getByText('CAUGHT: 0/3')).toBeTruthy();
  expect(played()).toEqual([]);
});

test('fly: pressing the target is a hit, and pressing the stage elsewhere is a miss', () => {
  draw(DUCK);
  fireEvent.pointerDown(target(), PRIMARY);
  expect(screen.getByText('CAUGHT: 1/3')).toBeTruthy();
  expect(screen.getByText('GOTCHA!')).toBeTruthy();
  expect(played()).toEqual(['adflock.bonk']);
  fireEvent.pointerDown(document.querySelector('.dw-ad-stage')!, PRIMARY);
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
});

test('fly: a diagonal flier bounces off every wall and is never outside the stage', () => {
  /* The angle's draw is an eighth of a turn, the start the middle: it runs into the walls on both axes. */
  const draws = [0.125, 0.5, 0.5];
  let i = 0;
  draw(DUCK, { random: () => draws[i++] ?? 0.5 });
  for (let t = 0; t < 300; t++) {
    elapse(100);
    const x = Number(target().dataset.x);
    const y = Number(target().dataset.y);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(300 - 24);
    expect(y).toBeLessThanOrEqual(130 - 24);
  }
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

/** A `random` that gives these values in order, then 0.5 (the first is the punch hole's, drawn before the flier). */
const seq = (...v: number[]) => { let i = 0; return () => v[i++] ?? 0.5; };
const at = () => ({ x: Number(target().dataset.x), y: Number(target().dataset.y) });

test('fly: under reduced motion each jump is the distance the drift would cover in 400 ms (90 px/s: 36 px) along the heading, not a fifth of the stage (#2064)', () => {
  /* 0.125 is a heading of 45 degrees; the start is mid-stage. */
  draw(DUCK, { reduced: true, random: seq(0, 0.125) });
  /* Two jumps, which keep clear of the floor (y 53 to 104 of 106). */
  for (let n = 0; n < 2; n++) {
    const a = at();
    elapse(400);
    const b = at();
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(36, 0);
    expect(b.x - a.x).toBeCloseTo(36 * Math.SQRT1_2, 0);
    expect(b.y - a.y).toBeCloseTo(36 * Math.SQRT1_2, 0);
  }
});

test('fly: a reduced-motion jump turns back off a wall as the drift does', () => {
  /* Heading left (0.5 of a turn), starting 13.8 px from the left wall: the 36 px jump folds back to 22.2, and the next one goes right. */
  draw(DUCK, { reduced: true, random: seq(0, 0.5, 0.05, 0.5) });
  expect(at().x).toBeCloseTo(13.8, 1);
  elapse(400);
  expect(at().x).toBeCloseTo(22.2, 1);
  elapse(400);
  expect(at().x).toBeCloseTo(58.2, 1);
});

test('whack: a polite, visually hidden live region names the hole each time the target rises while focus is in the holes, and says nothing while it is down (#2081)', () => {
  draw(PUNCH);
  const live = () => document.querySelector('.dw-ad-catch-rise') as HTMLElement;
  expect(live()).not.toBeNull();
  expect(live().getAttribute('aria-live')).toBe('polite');
  expect(live().classList.contains('kb-visually-hidden')).toBe(true);
  act(() => { hole(1).focus(); });
  const upNow = () => Number(/^Hole (\d+) of/u.exec(upHole().getAttribute('aria-label')!)![1]);
  expect(live().textContent).toBe(`Hole ${upNow()}`);
  fireEvent.click(upHole());
  expect(live().textContent).toBe('');
  elapse(400);
  expect(live().textContent).toBe(`Hole ${upNow()}`);
});

test('whack: with focus outside the holes a rise leaves the region empty, and moving focus out empties it', () => {
  draw(PUNCH);
  const live = () => document.querySelector('.dw-ad-catch-rise') as HTMLElement;
  expect(live()).not.toBeNull();
  expect(live().textContent).toBe('');
  elapse(2000);
  expect(live().textContent).toBe('');
  act(() => { hole(2).focus(); });
  for (let i = 0; i < 30 && screen.queryByRole('button', { name: /the target is up/u }) === null; i++) elapse(100);
  expect(live().textContent).toMatch(/^Hole \d$/u);
  act(() => { hole(2).blur(); });
  expect(live().textContent).toBe('');
  elapse(2000);
  expect(live().textContent).toBe('');
});

test('whack: the rise is not announced in a version\'s still or once the game is over, and the duck has no such region', () => {
  const a = draw(PUNCH, { still: true });
  const rise = () => document.querySelector('.dw-ad-catch-rise') as HTMLElement | null;
  expect(rise()).not.toBeNull();
  expect(rise()!.textContent).toBe('');
  a.unmount();
  draw(PUNCH);
  act(() => { hole(1).focus(); });
  for (let i = 0; i < 4; i++) { fireEvent.click(upHole()); elapse(400); }
  fireEvent.click(upHole());
  expect(screen.getByRole('button', { name: WIN_WORDS.again })).toBeTruthy();
  expect(rise()).not.toBeNull();
  expect(rise()!.textContent).toBe('');
  cleanup();
  draw(DUCK);
  expect(document.querySelector('.dw-ad-catch-rise')).toBeNull();
});

test('whack: a game ended with focus in the holes does not leave Play again by mouse announcing rises to a player who is not in the holes', () => {
  draw(PUNCH);
  const live = () => document.querySelector('.dw-ad-catch-rise') as HTMLElement;
  act(() => { hole(1).focus(); });
  for (let i = 0; i < 4; i++) { fireEvent.click(upHole()); elapse(400); }
  fireEvent.click(upHole());
  const again = screen.getByRole('button', { name: WIN_WORDS.again });
  /* The player's focus is outside the holes (the page itself), and Play again is pressed by mouse. */
  act(() => { (document.activeElement as HTMLElement | null)?.blur(); });
  expect(document.querySelector('.dw-ad-catch-root')!.contains(document.activeElement)).toBe(false);
  fireEvent.click(again);
  expect(screen.getByText('HITS: 0/5')).toBeTruthy();
  expect(live().textContent).toBe('');
  elapse(2000);
  expect(live().textContent).toBe('');
});

test('fly: three catches win, with the prize, the fanfare and the call to action', () => {
  const { setCta } = draw(DUCK);
  for (let i = 0; i < 3; i++) fireEvent.pointerDown(target(), PRIMARY);
  expect(screen.getByText(WIN_WORDS.heading)).toBeTruthy();
  expect(screen.getAllByText(DUCK.toy.prize).length).toBeGreaterThan(0);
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
  for (let i = 0; i < 3; i++) fireEvent.pointerDown(target(), PRIMARY);
  expect(vi.getTimerCount()).toBe(0);
  d.unmount();
});

test('keyboard: when a hole press wins, focus moves to Play again, and Play again hands it to Hole 1', () => {
  draw(PUNCH);
  for (let i = 0; i < 4; i++) { fireEvent.click(upHole()); elapse(400); }
  upHole().focus();
  fireEvent.click(upHole());
  const again = screen.getByRole('button', { name: WIN_WORDS.again });
  expect(document.activeElement).toBe(again);
  fireEvent.click(again);
  expect(document.activeElement).toBe(hole(1));
});

test('keyboard: a timeout moves focus to Play again, and for the fly toy Play again hands it to Swing', () => {
  draw(PUNCH);
  hole(1).focus();
  fireEvent.click(hole(1));
  elapse(15_100);
  expect(document.activeElement).toBe(screen.getByRole('button', { name: WIN_WORDS.again }));
  cleanup();
  draw(DUCK);
  swing().focus();
  for (let i = 0; i < 3; i++) fireEvent.click(swing());
  const again = screen.getByRole('button', { name: WIN_WORDS.again });
  expect(document.activeElement).toBe(again);
  fireEvent.click(again);
  expect(document.activeElement).toBe(swing());
});

test('keyboard: a game that ends while focus is elsewhere on the page does not take it', () => {
  const outside = document.createElement('button');
  document.body.appendChild(outside);
  draw(PUNCH);
  outside.focus();
  for (let i = 0; i < 5; i++) { fireEvent.click(upHole()); elapse(400); }
  expect(screen.getByRole('button', { name: WIN_WORDS.again })).toBeTruthy();
  expect(document.activeElement).toBe(outside);
  outside.remove();
});

test('the one status region is always there, and holds the hit words, then the prize line after a win', () => {
  draw(PUNCH);
  const region = screen.getByRole('status');
  expect(region.textContent).toBe('');
  fireEvent.click(upHole());
  expect(screen.getByRole('status')).toBe(region);
  expect(region.textContent).toBe(PUNCH.toy.hit);
  for (let i = 0; i < 4; i++) { elapse(400); fireEvent.click(upHole()); }
  expect(screen.getByRole('status')).toBe(region);
  expect(region.textContent).toContain(PUNCH.toy.prize);
  expect(screen.getAllByRole('status')).toHaveLength(1);
});

test('the status region holds the timeout words after a timeout', () => {
  draw(PUNCH);
  const region = screen.getByRole('status');
  fireEvent.click(upHole());
  elapse(15_100);
  expect(screen.getByRole('status')).toBe(region);
  expect(region.textContent).toBe("TIME'S UP!");
});

test('a version still takes no presses: the holes, Swing and Play again are disabled', () => {
  draw(PUNCH, { still: true });
  for (const b of screen.getAllByRole('button')) expect((b as HTMLButtonElement).disabled).toBe(true);
  cleanup();
  draw(DUCK, { still: true });
  expect(swing().hasAttribute('disabled')).toBe(true);
});
