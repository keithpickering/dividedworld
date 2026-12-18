/**
 * A screen's entrance (enter.ts): the beats of `entrance` played with the glass's moves, each animation filled backwards; ended early by a press
 * or a key inside the screen; nothing left on any element at rest; nothing under Off. The Web Animations a test page lacks are stood in for by this
 * file's own `Element.prototype.animate` (never a mock of moves.ts); the rows a press brings (`enterRows`) still play through motion's `animate`,
 * which is stood in for as it was.
 */
import { frame } from 'motion/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { enterRows, enterScreen } from './enter.ts';
import { entrance } from './entrance.ts';
import { readEntrants } from './entrants.ts';
import { lateShift } from './late.ts';
import { feelTokens, type ActiveFeel } from './motion.ts';

/* Per test: what the stagger's first frame holds (the real one cuts a backdrop off), and whether `animate` throws. */
const rig = vi.hoisted(() => ({ plainFrame: false, throws: false }));
vi.mock('./motion.ts', async (orig) => {
  const real = await orig<typeof import('./motion.ts')>();
  return {
    ...real,
    staggerItem: (...args: Parameters<typeof real.staggerItem>) => {
      const p = real.staggerItem(...args);
      return rig.plainFrame ? { ...p, initial: { y: 8 }, animate: { ...(p.animate as object), opacity: undefined, filter: undefined, y: 0 } } : p;
    },
  };
});

const played: Array<{ el: Element; delay: number }> = [];
/* What an animation does when it ends, as motion does it: the promise settles first, and the last frame is written to the element on the frame's render step after. */
const ends: Array<{ settle: () => void; commit: () => void }> = [];
vi.mock('motion/react', async (orig) => ({
  ...(await orig<typeof import('motion/react')>()),
  animate: (el: HTMLElement, frames: Record<string, unknown[]>, t: { delay?: number }) => {
    if (rig.throws) throw new Error('no animation');
    played.push({ el, delay: t.delay ?? 0 });
    const last = () => { for (const [k, v] of Object.entries(frames)) el.style.setProperty(k, String(v[v.length - 1])); };
    last();
    let settle: () => void = () => {};
    ends.push({ settle: () => settle(), commit: last });
    return { then: (done: () => void) => { settle = done; }, stop: () => {} };
  },
}));
/** Every animation ends: the promises settle, the frame renders, and a frame after that has passed. */
async function endAll() {
  ends.forEach((e) => e.settle());
  frame.render(() => ends.forEach((e) => e.commit()));
  await new Promise((done) => setTimeout(done, 100));
}

/** This test's own Web Animations: each `animate` is recorded, and can finish (its promise settles) or be cancelled (its promise rejects, as a real one does). */
interface Anim { readonly el: Element; readonly keyframes: Keyframe[]; readonly options: KeyframeAnimationOptions; state: 'running' | 'finished' | 'cancelled'; wasFinished: boolean; readonly finished: Promise<Anim>; finish(): void; cancel(): void }
const anims: Anim[] = [];
const realAnimate = Element.prototype.animate;
function installAnimate() {
  Element.prototype.animate = function (this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    let ok: (a: Anim) => void = () => {};
    let no: (e: unknown) => void = () => {};
    const a: Anim = {
      el: this, keyframes, options, state: 'running', wasFinished: false,
      finished: new Promise<Anim>((res, rej) => { ok = res; no = rej; }),
      finish() { if (a.state === 'running') { a.state = 'finished'; a.wasFinished = true; ok(a); } },
      cancel() { const was = a.state; a.state = 'cancelled'; if (was === 'running') no(new DOMException('cancelled', 'AbortError')); },
    };
    a.finished.catch(() => undefined);
    anims.push(a);
    return a as unknown as Animation;
  } as typeof Element.prototype.animate;
}
const settle = () => new Promise((done) => setTimeout(done, 0));
const finishAll = () => anims.forEach((a) => a.finish());

const feel: ActiveFeel = { name: 'smooth', ...feelTokens('smooth') };
let host: HTMLElement;
beforeEach(installAnimate);
/* Fake timers are never left on for the next test, whether an assertion failed or not. */
afterEach(() => { rig.plainFrame = false; rig.throws = false; vi.useRealTimers(); host?.remove(); played.length = 0; ends.length = 0; anims.length = 0; Element.prototype.animate = realAnimate; });

function screenOf(rows: number): HTMLElement {
  host = document.createElement('div');
  host.innerHTML = `<div class="kb-page-head"><span class="kb-page-head-slab"></span><span class="kb-page-head-title-text">Title</span></div>
    <section class="kb-glass-pane"><h2>Heading</h2><p>words</p><span class="kb-glass-tag">tag</span><span data-kb-enter="figure">12</span><button type="button">press</button></section>
    <table><tbody>${'<tr><td>row</td></tr>'.repeat(rows)}</tbody></table>`;
  document.body.append(host);
  return host;
}
const press = (el: Element, type: 'pointerdown' | 'keydown' = 'pointerdown') => el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
const beatsOf = (screen: HTMLElement, kind: 'full' | 'brief' = 'full', pace = 1) => {
  const found = readEntrants(screen);
  return { found, made: entrance(found.map((f) => ({ role: f.role, within: f.within, head: f.head })), { kind, pace }) };
};

describe('playing a screen\'s entrance', () => {
  test('one animation per beat, at the beat\'s time and length, each filled backwards so a waiting part shows its first frame', () => {
    const screen = screenOf(3);
    const { found, made } = beatsOf(screen);
    const got = enterScreen(feel, screen, 'full');
    expect(made.beats.length).toBeGreaterThan(8);
    expect(anims).toHaveLength(made.beats.length);
    anims.forEach((a, i) => {
      expect(a.options.delay).toBe(made.beats[i]!.at);
      expect(a.options.duration).toBe(made.beats[i]!.ms);
      /* The second beats play on an overlay that rests out of sight; every other animation holds its first frame while it waits. */
      if (a.el.localName !== 'i') expect(a.options.fill).toBe('backwards');
      else expect(found.map((f) => f.el)).toContain(a.el.parentElement);
    });
    expect(got.fills).toEqual(made.fills);
    got.stop();
  });
  test('the feel\'s pace is the beats\': Snappy halves every time', () => {
    const screen = screenOf(1);
    enterScreen({ name: 'snappy', ...feelTokens('snappy') }, screen, 'full').stop();
    const { made } = beatsOf(screen, 'full', 0.5);
    expect(anims.map((a) => a.options.delay)).toEqual(made.beats.map((b) => b.at));
  });
  test('a brief entrance is the brief beats, with no fills', () => {
    const screen = screenOf(2);
    const got = enterScreen(feel, screen, 'brief');
    expect(got.fills).toEqual([]);
    expect(anims.map((a) => a.options.delay)).toEqual(beatsOf(screen, 'brief').made.beats.map((b) => b.at));
    expect(Math.max(...anims.map((a) => Number(a.options.delay) + Number(a.options.duration)))).toBeLessThanOrEqual(300);
    got.stop();
  });
  test('a tag\'s glint and a figure\'s flare play on a hidden, inert bar the entrance lays inside the part, and nowhere else', () => {
    const screen = screenOf(0);
    const got = enterScreen(feel, screen, 'full');
    const bars = Array.from(screen.querySelectorAll('i[data-kb-entrance]'));
    expect(bars.map((b) => [b.getAttribute('data-kb-entrance'), b.parentElement?.className || b.parentElement?.getAttribute('data-kb-enter'), b.getAttribute('aria-hidden')]))
      .toEqual([['glint', 'kb-glass-tag', 'true'], ['flare', 'figure', 'true']]);
    expect(anims.filter((a) => a.el.localName === 'i')).toHaveLength(2);
    got.stop();
  });
  test('a part that cannot hold a child (an image, an svg) is given no bar, no position and no second beat', () => {
    const screen = screenOf(0);
    const pane = screen.querySelector('.kb-glass-pane')!;
    pane.insertAdjacentHTML('beforeend', '<img class="kb-glass-tag" alt=""><svg data-kb-enter="figure"></svg>');
    const childless = Array.from(pane.querySelectorAll<HTMLElement>('img, svg'));
    expect(readEntrants(screen).filter((f) => ['img', 'svg'].includes(f.el.localName)).map((f) => f.role).sort(), 'both are parts of the page').toEqual(['figure', 'tag']);
    const got = enterScreen(feel, screen, 'full');
    expect(childless.map((el) => el.querySelector('i'))).toEqual([null, null]);
    expect(childless.map((el) => el.style.position)).toEqual(['', '']);
    expect(anims.filter((a) => ['img', 'svg'].includes(a.el.localName)), 'the parts\' first beats play, their second beats do not').toHaveLength(2);
    expect(anims.filter((a) => a.el.localName === 'i')).toHaveLength(2);
    got.stop();
  });
  test('under Off nothing is read and nothing plays', () => {
    const screen = screenOf(3);
    /* What reading a screen calls: it measures each part that has a role. */
    const read = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    const got = enterScreen(null, screen, 'full');
    expect(anims).toHaveLength(0);
    expect(read).not.toHaveBeenCalled();
    enterScreen(feel, screen, 'full').stop();
    expect(read).toHaveBeenCalled();
    read.mockRestore();
    expect(got.fills).toEqual([]);
    got.stop();
  });
  test('a page of a thousand rows plays at most 240 parts\' animations, in one pass', () => {
    const screen = screenOf(1000);
    const got = enterScreen(feel, screen, 'full');
    expect(anims.length).toBeLessThanOrEqual(240 * 2);
    expect(new Set(anims.map((a) => a.el)).size).toBeLessThanOrEqual(240 + 2);
    got.stop();
  });
});

describe('ending early', () => {
  test('a pointerdown inside the screen finishes every animation in that event, so the press lands on the page at rest, and ends the entrance', async () => {
    const screen = screenOf(2);
    const got = enterScreen(feel, screen, 'full');
    let atPress: Array<[string, boolean]> = [];
    screen.querySelector('button')!.addEventListener('pointerdown', () => { atPress = anims.map((a) => [a.state, a.wasFinished]); });
    press(screen.querySelector('button')!);
    /* Capture runs before the target's own listeners: by the time the press reaches the button every animation is already over, finished (so a held animation ends on its last frame) and then cancelled. */
    expect(atPress).toHaveLength(anims.length);
    expect(atPress.every(([state, finished]) => state === 'cancelled' && finished)).toBe(true);
    expect(anims.every((a) => a.state === 'cancelled')).toBe(true);
    await expect(got.ended).resolves.toBeUndefined();
  });
  test('a keydown inside the screen does the same, and one on a part of the page that does not hold it does not', () => {
    const screen = screenOf(2);
    const aside = document.createElement('aside');
    document.body.append(aside);
    enterScreen(feel, screen, 'full');
    press(aside, 'keydown');
    press(aside, 'pointerdown');
    expect(anims.some((a) => a.state === 'running')).toBe(true);
    press(screen.querySelector('p')!, 'keydown');
    expect(anims.every((a) => a.state === 'cancelled')).toBe(true);
    aside.remove();
  });
  test('a key with focus on a holder of the screen (main, the body) ends it too: a first Tab does not land on a part still waiting', () => {
    const screen = screenOf(2);
    enterScreen(feel, screen, 'full');
    press(document.body, 'keydown');
    expect(anims.every((a) => a.state === 'cancelled')).toBe(true);
  });
  test('a pointerdown outside the screen\'s elements but inside its box ends it: what lay under a part still clipped away is the page behind', () => {
    const screen = screenOf(1);
    screen.getBoundingClientRect = () => ({ left: 0, right: 500, top: 0, bottom: 500, width: 500, height: 500 }) as DOMRect;
    const behind = document.createElement('main');
    document.body.append(behind);
    enterScreen(feel, screen, 'full');
    behind.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 900, clientY: 10 }));
    expect(anims.some((a) => a.state === 'running')).toBe(true);
    behind.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 20, clientY: 10 }));
    expect(anims.every((a) => a.state === 'cancelled')).toBe(true);
    behind.remove();
  });
  test('the listeners are passive and capture, and are removed when the entrance ends, however it ends', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const screen = screenOf(1);
    const got = enterScreen(feel, screen, 'full');
    const types = (spy: typeof add) => spy.mock.calls.filter(([t]) => t === 'pointerdown' || t === 'keydown');
    expect(types(add).map(([t, , o]) => [t, o])).toEqual([['pointerdown', { capture: true, passive: true }], ['keydown', { capture: true, passive: true }]]);
    finishAll();
    await vi.advanceTimersByTimeAsync(300);
    expect(types(remove).map(([t, , o]) => [t, o])).toEqual([['pointerdown', { capture: true }], ['keydown', { capture: true }]]);
    await expect(got.ended).resolves.toBeUndefined();
    add.mockRestore(); remove.mockRestore();
  });
  test('the stop the caller holds does the same, and is idempotent', async () => {
    const screen = screenOf(1);
    const got = enterScreen(feel, screen, 'full');
    got.stop();
    got.stop();
    expect(anims.every((a) => a.state === 'cancelled')).toBe(true);
    await expect(got.ended).resolves.toBeUndefined();
  });
});

describe('a press that lands on what lay behind a part still clipped', () => {
  /* jsdom has no layout: what is under the pointer once the page is at rest is this test's say. */
  function pressed(under: () => Element | null) {
    const screen = screenOf(0);
    const pane = screen.querySelector<HTMLElement>('.kb-glass-pane')!;
    const button = screen.querySelector<HTMLButtonElement>('button')!;
    const clicks = vi.fn();
    button.addEventListener('click', clicks);
    const paneClicks = vi.fn();
    pane.addEventListener('click', (e) => { if (e.target === pane) paneClicks(); });
    document.elementFromPoint = () => under();
    enterScreen(feel, screen, 'full');
    return { screen, pane, button, clicks, paneClicks };
  }
  const down = (el: Element, x = 0, y = 0) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }));
  afterEach(() => { delete (document as { elementFromPoint?: unknown }).elementFromPoint; });

  test('the click that follows goes to the thing under the pointer at rest, which is focused, and the click on what lay behind is stopped', () => {
    const { pane, button, clicks, paneClicks } = pressed(() => document.querySelector('button'));
    down(pane);
    pane.click();
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(paneClicks).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button);
  });
  test('a press that did land on it is left alone: one click, not two', () => {
    const { button, clicks } = pressed(() => document.querySelector('button'));
    down(button);
    button.click();
    expect(clicks).toHaveBeenCalledTimes(1);
  });
  test('it is for one click: the next pointerdown drops it, and so does a second', () => {
    vi.useFakeTimers();
    try {
      const { pane, clicks } = pressed(() => document.querySelector('button'));
      down(pane);
      pane.click();
      pane.click();
      expect(clicks).toHaveBeenCalledTimes(1);
      down(pane);
      vi.advanceTimersByTime(1500);
      pane.click();
      expect(clicks).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });
  const clickAt = (el: Element, x: number, y: number) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  const up = (el: Element) => el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  test('a drag is not carried: a click that lands far from where the press went down goes where it went', () => {
    const { pane, paneClicks, clicks } = pressed(() => document.querySelector('button'));
    down(pane, 10, 10);
    clickAt(pane, 200, 10);
    expect(paneClicks).toHaveBeenCalledTimes(1);
    expect(clicks).not.toHaveBeenCalled();
  });
  test('a click within a few pixels of the press is carried', () => {
    const { pane, paneClicks, clicks } = pressed(() => document.querySelector('button'));
    down(pane, 10, 10);
    up(pane);
    clickAt(pane, 13, 14);
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(paneClicks).not.toHaveBeenCalled();
  });
  test('the second it is kept for starts when the press is released, so a press held past it is still carried', () => {
    vi.useFakeTimers();
    try {
      const { pane, clicks } = pressed(() => document.querySelector('button'));
      down(pane);
      vi.advanceTimersByTime(2500);
      up(pane);
      vi.advanceTimersByTime(900);
      clickAt(pane, 0, 0);
      expect(clicks).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });
  test('a press that is cancelled starts the same second: a click within it is carried', () => {
    vi.useFakeTimers();
    try {
      const { pane, clicks } = pressed(() => document.querySelector('button'));
      down(pane);
      pane.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
      vi.advanceTimersByTime(900);
      clickAt(pane, 0, 0);
      expect(clicks).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });
  test('and a click a second after the cancel is dropped', () => {
    vi.useFakeTimers();
    try {
      const { pane, paneClicks, clicks } = pressed(() => document.querySelector('button'));
      down(pane);
      pane.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
      vi.advanceTimersByTime(1100);
      clickAt(pane, 0, 0);
      expect(clicks).not.toHaveBeenCalled();
      expect(paneClicks).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });
  test('and it ends a second after the release', () => {
    vi.useFakeTimers();
    try {
      const { pane, paneClicks, clicks } = pressed(() => document.querySelector('button'));
      down(pane);
      up(pane);
      vi.advanceTimersByTime(1100);
      clickAt(pane, 0, 0);
      expect(clicks).not.toHaveBeenCalled();
      expect(paneClicks).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });
  test('where nothing at the pointer is made to be pressed, the click goes where it went', () => {
    const { pane, paneClicks, clicks } = pressed(() => document.querySelector('p'));
    down(pane);
    pane.click();
    expect(paneClicks).toHaveBeenCalledTimes(1);
    expect(clicks).not.toHaveBeenCalled();
  });
});

describe('at rest', () => {
  test('when the last beat ends nothing is left: no animation kept, no inline style on any part, no bar laid', async () => {
    const screen = screenOf(2);
    const parts = readEntrants(screen).map((f) => f.el);
    const got = enterScreen(feel, screen, 'full');
    finishAll();
    await got.ended;
    await settle();
    expect(anims.every((a) => a.state === 'cancelled')).toBe(true);
    expect(screen.querySelector('i[data-kb-entrance]')).toBeNull();
    for (const el of parts) expect(el.getAttribute('style')).toBeNull();
  });
  test('a part\'s own inline style is put back as it was', async () => {
    const screen = screenOf(0);
    const tag = screen.querySelector<HTMLElement>('.kb-glass-tag')!;
    tag.style.position = 'sticky';
    tag.style.color = 'red';
    const got = enterScreen(feel, screen, 'full');
    expect(tag.querySelector('i')).not.toBeNull();
    got.stop();
    expect(tag.getAttribute('style')).toBe('position: sticky; color: red;');
  });
  test('a part that was not positioned is not left positioned or clipped', () => {
    const screen = screenOf(0);
    const got = enterScreen(feel, screen, 'full');
    got.stop();
    const tag = screen.querySelector<HTMLElement>('.kb-glass-tag')!;
    expect([tag.style.position, tag.style.overflow]).toEqual(['', '']);
  });
});

describe('what an entrance leaves behind', () => {
  const worn = (el: HTMLElement) => ['opacity', 'transform', 'filter'].map((k) => el.style.getPropertyValue(k));
  test('nothing: the inline opacity, transform and filter it wrote are gone when it ends, motion\'s last write to the element included', async () => {
    const row = screenOf(1).querySelector<HTMLElement>('tr')!;
    enterRows(feel, [row]);
    expect(worn(row).some((v) => v !== '')).toBe(true);
    await endAll();
    expect(worn(row)).toEqual(['', '', '']);
  });
  test('nothing, when a second entrance starts on the row while the first is still playing', async () => {
    /* A row that is on a screen's entrance and in the rows a press brought: the second finds the first's inline frames on it, which are not the row's own. */
    const row = screenOf(1).querySelector<HTMLElement>('tr')!;
    enterRows(feel, [row]);
    enterRows(feel, [row]);
    await endAll();
    expect(worn(row)).toEqual(['', '', '']);
  });
  test('a transform the row wore itself is still there after two entrances', async () => {
    const row = screenOf(1).querySelector<HTMLElement>('tr')!;
    row.style.transform = 'rotate(3deg)';
    enterRows(feel, [row]);
    enterRows(feel, [row]);
    await endAll();
    expect(row.style.transform).toBe('rotate(3deg)');
    expect(row.style.opacity).toBe('');
  });
});

describe('the rows a press brought', () => {
  test('only the rows given enter, in order, each after the one before', () => {
    const screen = screenOf(6);
    const rows = Array.from(screen.querySelectorAll<HTMLElement>('tr')).slice(3);
    enterRows(feel, rows);
    expect(played.map((p) => p.el)).toEqual(rows);
    const delays = played.map((p) => p.delay);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(delays[2]!).toBeGreaterThan(delays[0]!);
  });
  test('at most MAX_ROWS, and none below the window', () => {
    const screen = screenOf(500);
    const rows = Array.from(screen.querySelectorAll<HTMLElement>('tr'));
    enterRows(feel, rows);
    expect(played).toHaveLength(60);
    played.length = 0;
    rows.forEach((tr, i) => { tr.getBoundingClientRect = () => ({ top: i * 40, bottom: i * 40 + 40 }) as DOMRect; });
    enterRows(feel, rows, 100);
    expect(played.length).toBeLessThanOrEqual(3);
  });
  test('each row whose first frame cuts a backdrop off wears the cut-off mark until its animation has ended and its last frame is written', async () => {
    const rows = Array.from(screenOf(2).querySelectorAll<HTMLElement>('tr'));
    enterRows(feel, rows);
    expect(rows.map((r) => r.hasAttribute('data-kb-cut-off'))).toEqual([true, true]);
    ends.forEach((e) => e.settle());
    expect(rows.map((r) => r.hasAttribute('data-kb-cut-off'))).toEqual([true, true]);
    await endAll();
    expect(rows.map((r) => r.hasAttribute('data-kb-cut-off'))).toEqual([false, false]);
  });
  test('stop clears the mark on every row at once', () => {
    const rows = Array.from(screenOf(2).querySelectorAll<HTMLElement>('tr'));
    const stop = enterRows(feel, rows);
    expect(rows.every((r) => r.hasAttribute('data-kb-cut-off'))).toBe(true);
    stop();
    expect(rows.some((r) => r.hasAttribute('data-kb-cut-off'))).toBe(false);
  });
  test('a row whose first frame cuts nothing off never wears the mark', () => {
    rig.plainFrame = true;
    const rows = Array.from(screenOf(2).querySelectorAll<HTMLElement>('tr'));
    enterRows(feel, rows);
    expect(played).toHaveLength(2);
    expect(rows.some((r) => r.hasAttribute('data-kb-cut-off'))).toBe(false);
  });
  test('a row whose animation throws is left with no mark', () => {
    rig.throws = true;
    const rows = Array.from(screenOf(2).querySelectorAll<HTMLElement>('tr'));
    expect(() => enterRows(feel, rows)).not.toThrow();
    expect(rows.some((r) => r.hasAttribute('data-kb-cut-off'))).toBe(false);
  });
  test('nothing under Off', () => {
    const rows = Array.from(screenOf(3).querySelectorAll<HTMLElement>('tr'));
    enterRows(null, rows)();
    expect(played).toHaveLength(0);
  });
});

/**
 * The entrance stays open (enter.ts, entrance coverage design section 4): a part that lands while it is open is played as a late batch, shifted so a body
 * part never starts before the head's rhythm; once it has closed a part that lands is an ordinary change. Time is the fake clock's; the observer's own
 * delivery is a microtask, so `advance` lets it run.
 */
describe('the entrance stays open', () => {
  const PANE = '<section class="kb-glass-pane"><h2>Late</h2><p>words</p></section>';
  const batchOf = [{ role: 'pane', within: -1, head: false }, { role: 'heading', within: 0, head: false }, { role: 'text', within: 0, head: false }] as const;
  const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
  /** Whether `ended` has settled yet. */
  const watch = (e: { readonly ended: Promise<void> }) => { const w = { settled: false }; void e.ended.then(() => { w.settled = true; }); return w; };

  test('a part appended while the entrance plays is played, shifted to start no sooner than the body\'s start', async () => {
    const screen = screenOf(0);
    const got = enterScreen(feel, screen, 'full');
    const before = anims.length;
    await advance(30);
    screen.insertAdjacentHTML('beforeend', PANE);
    await advance(0);
    const made = entrance([...batchOf], { kind: 'full', pace: 1 });
    const shift = lateShift(30, { pace: 1, kind: 'full', headPlayed: true, headInBatch: false });
    expect(shift).toBe(170);
    const late = anims.slice(before);
    expect(late.map((a) => a.el.localName === 'i' ? 'bar' : a.el.localName)).toEqual(expect.arrayContaining(['section', 'h2', 'p']));
    expect(late.map((a) => a.options.delay)).toEqual(made.beats.map((b) => b.at + shift));
    got.stop();
  });
  test('a screen that mounts as one empty element with aria-busy and then fills is played whole, head included, and ended settles only after', async () => {
    const content = screenOf(2).innerHTML;
    host.remove();
    host = document.createElement('div');
    host.setAttribute('aria-busy', 'true');
    document.body.append(host);
    const got = enterScreen(feel, host, 'full');
    const closed = watch(got);
    expect(anims).toHaveLength(0);
    await advance(100);
    host.innerHTML = content;
    await advance(0);
    const whole = beatsOf(host).made.beats;
    expect(anims.map((a) => a.options.delay), 'the whole entrance, the head unshifted').toEqual(whole.map((b) => b.at));
    expect(anims.some((a) => a.el.classList.contains('kb-page-head-slab'))).toBe(true);
    await advance(3000);
    finishAll();
    await advance(0);
    expect(closed.settled, 'still busy').toBe(false);
    host.removeAttribute('aria-busy');
    await advance(0);
    expect(closed.settled).toBe(true);
  });
  test('it closes at the first moment when nothing runs, nothing is busy and the body\'s start has passed: not before', async () => {
    const screen = screenOf(0);
    const got = enterScreen(feel, screen, 'full');
    const closed = watch(got);
    finishAll();
    await advance(100);
    expect(closed.settled, 'the body\'s start (260ms) has not passed').toBe(false);
    await advance(200);
    expect(closed.settled).toBe(true);
  });
  test('a late batch\'s running animation holds the close: ended settles only when it finishes', async () => {
    const screen = screenOf(0);
    const got = enterScreen(feel, screen, 'full');
    const closed = watch(got);
    const first = anims.length;
    await advance(30);
    screen.insertAdjacentHTML('beforeend', PANE);
    await advance(0);
    const late = anims.slice(first);
    expect(late.length, 'the batch played').toBeGreaterThan(0);
    anims.slice(0, first).forEach((a) => a.finish());
    await advance(400);
    expect(closed.settled, 'the late batch still runs past the body\'s start').toBe(false);
    late.forEach((a) => a.finish());
    await advance(0);
    expect(closed.settled).toBe(true);
  });
  test('a descendant that says aria-busy="true" holds the close, and it closes when that is removed', async () => {
    const screen = screenOf(0);
    const got = enterScreen(feel, screen, 'full');
    const closed = watch(got);
    const p = screen.querySelector('p')!;
    p.setAttribute('aria-busy', 'true');
    finishAll();
    await advance(400);
    expect(closed.settled, 'a part of the screen is still busy').toBe(false);
    p.removeAttribute('aria-busy');
    await advance(0);
    expect(closed.settled).toBe(true);
  });
  test('a text node added inside a taken element is no part landing: nothing is read; an added element is', async () => {
    const screen = screenOf(0);
    const got = enterScreen(feel, screen, 'full');
    await advance(30);
    const read = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    screen.querySelector('h2')!.append(document.createTextNode(' more'));
    await advance(0);
    expect(read, 'a text node holds no element').not.toHaveBeenCalled();
    screen.insertAdjacentHTML('beforeend', PANE);
    await advance(0);
    expect(read, 'an added element is read').toHaveBeenCalled();
    got.stop();
  });
  test('a part appended after it closed is not played', async () => {
    const screen = screenOf(0);
    const got = enterScreen(feel, screen, 'full');
    finishAll();
    await advance(400);
    await expect(got.ended).resolves.toBeUndefined();
    const count = anims.length;
    screen.insertAdjacentHTML('beforeend', PANE);
    await advance(100);
    expect(anims).toHaveLength(count);
  });
  test('a part already taken and moved in the tree is not played twice', async () => {
    const screen = screenOf(1);
    const got = enterScreen(feel, screen, 'full');
    const count = anims.length;
    const pane = screen.querySelector('.kb-glass-pane')!;
    screen.append(pane);
    await advance(0);
    expect(anims).toHaveLength(count);
    got.stop();
  });
  test('a press closes it, and a part appended after is not played', async () => {
    const screen = screenOf(0);
    const got = enterScreen(feel, screen, 'full');
    press(screen.querySelector('button')!);
    await expect(got.ended).resolves.toBeUndefined();
    const count = anims.length;
    screen.insertAdjacentHTML('beforeend', PANE);
    await advance(0);
    expect(anims).toHaveLength(count);
  });
  test('stop disconnects the observer', () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const got = enterScreen(feel, screenOf(0), 'full');
    expect(disconnect).not.toHaveBeenCalled();
    got.stop();
    expect(disconnect).toHaveBeenCalled();
  });
  test('under Off nothing is watched', () => {
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    enterScreen(null, screenOf(0), 'full').stop();
    expect(observe).not.toHaveBeenCalled();
  });
  test('onLate is called with the batch\'s fills, each at moved by the shift, and a batch with no fill makes no call', async () => {
    const screen = screenOf(0);
    const onLate = vi.fn();
    const got = enterScreen(feel, screen, 'full', onLate);
    await advance(30);
    screen.insertAdjacentHTML('beforeend', PANE);
    await advance(0);
    const made = entrance([...batchOf], { kind: 'full', pace: 1 });
    expect(made.fills.length, 'the batch has fills').toBeGreaterThan(0);
    expect(onLate).toHaveBeenCalledTimes(1);
    expect(onLate.mock.calls[0]![0]).toEqual(made.fills.map((f) => ({ ...f, at: f.at + 170 })));
    onLate.mockClear();
    screen.insertAdjacentHTML('beforeend', '<span data-kb-enter="count"></span>');
    await advance(0);
    expect(onLate).not.toHaveBeenCalled();
    got.stop();
  });
});

/**
 * A layout shift is read as a change to the markup is (enter.ts): the screen's size changing, and the faces landing, each make one read, and a part that was below
 * the window at the first read and is in it now is played as a late batch. The observer and the fonts are this file's own stand-ins; boxes are stubbed as above.
 */
describe('a screen that is sliding in', () => {
  test('a row that rests inside the window but is drawn below it by the screen\'s own scale and move is read; one that rests below it is not', () => {
    const screen = screenOf(2);
    const rows = Array.from(screen.querySelectorAll<HTMLElement>('tr'));
    /* The window is 768 high. The screen's center is at 1000, scaled to 0.9 and moved down 0: its edge as drawn is 1000 + 0.9 * (768 - 1000) = 791.2. */
    const real = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => (el === screen ? ({ transform: 'matrix(0.9, 0, 0, 0.9, 0, 0)' } as CSSStyleDeclaration) : real(el, pseudo)));
    screen.getBoundingClientRect = () => ({ left: 0, right: 400, top: 0, bottom: 2000, width: 400, height: 2000 }) as DOMRect;
    rows[0]!.getBoundingClientRect = () => ({ top: 780, bottom: 820 }) as DOMRect;
    rows[1]!.getBoundingClientRect = () => ({ top: 800, bottom: 840 }) as DOMRect;
    const got = enterScreen(feel, screen, 'full');
    expect(anims.some((a) => rows[0]!.contains(a.el)), 'the row drawn at 780').toBe(true);
    expect(anims.some((a) => rows[1]!.contains(a.el)), 'the row drawn at 800').toBe(false);
    got.stop();
    vi.restoreAllMocks();
  });
  /** Two rows of a screen centered at 1000 and drawn with `transform`, at the given tops: which of them an entrance reads. The window is 768 high. */
  function readWith(transform: string, tops: readonly [number, number]): readonly [boolean, boolean] {
    const screen = screenOf(2);
    const rows = Array.from(screen.querySelectorAll<HTMLElement>('tr'));
    const real = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => (el === screen ? ({ transform } as CSSStyleDeclaration) : real(el, pseudo)));
    screen.getBoundingClientRect = () => ({ left: 0, right: 400, top: 0, bottom: 2000, width: 400, height: 2000 }) as DOMRect;
    rows.forEach((r, i) => { r.getBoundingClientRect = () => ({ top: tops[i]!, bottom: tops[i]! + 40 }) as DOMRect; });
    const got = enterScreen(feel, screen, 'full');
    const read = rows.map((r) => anims.some((a) => r.contains(a.el)));
    got.stop();
    vi.restoreAllMocks();
    return [read[0]!, read[1]!];
  }
  test('the screen\'s move counts: moved down 100, a row drawn at 800 rests inside the window and is read, one at 900 is not (the edge is 1000 + 1 * (768 - 1000 + 100) = 868)', () => {
    expect(readWith('matrix(1, 0, 0, 1, 0, 100)', [800, 900])).toEqual([true, false]);
  });
  test('the screen\'s move counts: moved up 100, a row drawn at 650 is read and one at 690 is not (the edge is 668, not the window\'s 768)', () => {
    expect(readWith('matrix(1, 0, 0, 1, 0, -100)', [650, 690])).toEqual([true, false]);
  });
  test('a matrix that flattens the screen (a scale of 0) falls back to the window\'s edge: a row drawn at 760 is read, one at 780 is not', () => {
    expect(readWith('matrix(1, 0, 0, 0, 0, 0)', [760, 780])).toEqual([true, false]);
  });
  test('a transform this cannot read (matrix3d) falls back to the window\'s edge: a row drawn at 760 is read, one at 780 is not', () => {
    expect(readWith('matrix3d(0.9, 0, 0, 0, 0, 0.9, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)', [760, 780])).toEqual([true, false]);
  });
});

describe('a layout shift', () => {
  const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const watchers: Array<{ cb: () => void; observed: Element[]; disconnected: boolean }> = [];
  let fonts: EventTarget;
  const box = (top: number, height = 100) => ({ left: 0, right: 500, top, bottom: top + height, width: 500, height }) as DOMRect;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    watchers.length = 0;
    vi.stubGlobal('ResizeObserver', class {
      readonly w: { cb: () => void; observed: Element[]; disconnected: boolean };
      constructor(cb: () => void) { this.w = { cb, observed: [], disconnected: false }; watchers.push(this.w); }
      observe(el: Element) { this.w.observed.push(el); }
      disconnect() { this.w.disconnected = true; }
    });
    fonts = new EventTarget();
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); Reflect.deleteProperty(document, 'fonts'); });
  /** A screen of one pane in the window and one pane below it, 500 high. */
  function tall() {
    const screen = screenOf(0);
    const below = document.createElement('section');
    below.className = 'kb-glass-pane';
    below.innerHTML = '<h2>Below</h2>';
    screen.append(below);
    let top = 2000;
    below.getBoundingClientRect = () => box(top);
    let height = 500;
    screen.getBoundingClientRect = () => box(0, height);
    /* The layout size, which no transform changes (jsdom has none of its own). */
    Object.defineProperty(screen, 'offsetWidth', { get: () => 500, configurable: true });
    Object.defineProperty(screen, 'offsetHeight', { get: () => height, configurable: true });
    return { screen, below, lift: () => { top = 100; height = 560; }, resize: (h: number) => { height = h; } };
  }
  const shift = () => { expect(watchers, 'the screen is watched').toHaveLength(1); watchers[0]!.cb(); };
  const playedOn = (el: Element, from: number) => anims.slice(from).filter((a) => a.el === el || el.contains(a.el));

  test('a part below the window at the first read that is in it when the screen\'s size changes is played as a late batch, shifted', async () => {
    const { screen, below, lift } = tall();
    const got = enterScreen(feel, screen, 'full');
    const first = anims.length;
    expect(playedOn(below, 0), 'below the window: not read').toHaveLength(0);
    await advance(30);
    lift();
    shift();
    const late = playedOn(below, first);
    expect(late.length).toBeGreaterThan(0);
    const made = entrance([{ role: 'pane', within: -1, head: false }, { role: 'heading', within: 0, head: false }], { kind: 'full', pace: 1 });
    expect(late.map((a) => a.options.delay)).toEqual(made.beats.map((b) => b.at + 170));
    got.stop();
  });
  test('the screen is watched by one observer, on the screen', () => {
    const { screen } = tall();
    const got = enterScreen(feel, screen, 'full');
    expect(watchers).toHaveLength(1);
    expect(watchers[0]!.observed).toEqual([screen]);
    got.stop();
  });
  test('a size callback with no change in the size makes no read (the observer\'s first delivery is one): what is now in the window waits for a change', async () => {
    const { screen, below } = tall();
    const got = enterScreen(feel, screen, 'full');
    await advance(30);
    below.getBoundingClientRect = () => box(100);
    const count = anims.length;
    shift();
    expect(anims, 'the screen\'s size is what it was at the first read').toHaveLength(count);
    got.stop();
  });
  test('a screen drawn scaled by its own slide but with the layout size it had is no size change: the callback makes no read', async () => {
    const { screen, below } = tall();
    const got = enterScreen(feel, screen, 'full');
    await advance(30);
    below.getBoundingClientRect = () => box(100);
    screen.getBoundingClientRect = () => box(0, 450);
    const count = anims.length;
    shift();
    expect(anims, 'the transform changed the bounding box, not the layout').toHaveLength(count);
    got.stop();
  });
  test('a part already taken is not played again on a shift', async () => {
    const { screen, lift, resize } = tall();
    const got = enterScreen(feel, screen, 'full');
    await advance(30);
    lift();
    shift();
    const count = anims.length;
    resize(900);
    shift();
    expect(anims).toHaveLength(count);
    got.stop();
  });
  test('the faces landing makes the same read, and plays what was below the window and is in it now', async () => {
    const { screen, below, lift } = tall();
    const got = enterScreen(feel, screen, 'full');
    const first = anims.length;
    await advance(30);
    lift();
    fonts.dispatchEvent(new Event('loadingdone'));
    expect(playedOn(below, first).length).toBeGreaterThan(0);
    got.stop();
  });
  test('a face still loading holds the close, and the faces landing asks again: it closes then, though that read finds nothing fresh', async () => {
    Object.assign(fonts, { status: 'loading' });
    const got = enterScreen(feel, screenOf(0), 'full');
    let settled = false;
    void got.ended.then(() => { settled = true; });
    finishAll();
    await advance(400);
    expect(settled, 'a face is still loading').toBe(false);
    Object.assign(fonts, { status: 'loaded' });
    fonts.dispatchEvent(new Event('loadingdone'));
    await advance(0);
    expect(settled).toBe(true);
  });
  test('a drawn part is never hidden again: a link riding in a taken row becomes an entrant when a part lands in the row, is not played by that read, and is not played by a later shift', async () => {
    const screen = screenOf(0);
    screen.insertAdjacentHTML('beforeend', '<ul><li><a href="/x">link</a></li></ul>');
    const li = screen.querySelector('li')!;
    const link = li.querySelector('a')!;
    let height = 500;
    Object.defineProperty(screen, 'offsetHeight', { get: () => height, configurable: true });
    const got = enterScreen(feel, screen, 'full');
    expect(playedOn(link, 0), 'it rides with the row').toHaveLength(0);
    await advance(30);
    const first = anims.length;
    li.insertAdjacentHTML('beforeend', '<p>part</p>');
    await advance(0);
    expect(playedOn(li.querySelector('p')!, first).length, 'the part plays').toBeGreaterThan(0);
    expect(playedOn(link, first), 'the link stands in no added node').toHaveLength(0);
    const count = anims.length;
    height = 900;
    shift();
    expect(anims, 'a drawn part is not hidden for its fade').toHaveLength(count);
    /* The link moved in the tree stands in an added node, and is still not played: it was taken when it rode. */
    li.append(link);
    await advance(0);
    expect(playedOn(link, count), 'a rider is taken, so a move in the tree does not play it').toHaveLength(0);
    got.stop();
  });
  test('a part below the window at the first read, brought into it by a mutation elsewhere (the screen\'s size unchanged), is played by that mutation\'s read, shifted', async () => {
    const { screen, below } = tall();
    const got = enterScreen(feel, screen, 'full');
    const first = anims.length;
    await advance(30);
    /* The pane above gains an element with no part in it, and the layout moves `below` into the window; the screen's own size is what it was, so no shift read comes. */
    below.getBoundingClientRect = () => box(100);
    screen.querySelector('.kb-glass-pane')!.insertAdjacentHTML('beforeend', '<span>plain</span>');
    await advance(0);
    const late = playedOn(below, first);
    expect(late.length, 'played by the mutation read').toBeGreaterThan(0);
    const made = entrance([{ role: 'pane', within: -1, head: false }, { role: 'heading', within: 0, head: false }], { kind: 'full', pace: 1 });
    expect(late.map((a) => a.options.delay)).toEqual(made.beats.map((b) => b.at + lateShift(30, { pace: 1, kind: 'full', headPlayed: true, headInBatch: false })));
    got.stop();
  });
  test('nothing is played twice across a mutation read followed by a shift read', async () => {
    const { screen, below, lift, resize } = tall();
    const got = enterScreen(feel, screen, 'full');
    const first = anims.length;
    await advance(30);
    lift();
    screen.querySelector('.kb-glass-pane')!.insertAdjacentHTML('beforeend', '<span>plain</span>');
    await advance(0);
    const once = playedOn(below, first).length;
    expect(once, 'played by the mutation read').toBeGreaterThan(0);
    const count = anims.length;
    resize(900);
    shift();
    expect(anims, 'the shift read finds it taken').toHaveLength(count);
    expect(playedOn(below, first)).toHaveLength(once);
    got.stop();
  });
  test('a part that stands in an added node inside a taken row plays, and the link riding in the row does not', async () => {
    const screen = screenOf(0);
    screen.insertAdjacentHTML('beforeend', '<ul><li><a href="/x">link</a></li></ul>');
    const li = screen.querySelector('li')!;
    const link = li.querySelector('a')!;
    const got = enterScreen(feel, screen, 'full');
    await advance(30);
    const first = anims.length;
    li.insertAdjacentHTML('beforeend', '<div><span class="kb-glass-tag">new</span></div>');
    await advance(0);
    expect(playedOn(li.querySelector('.kb-glass-tag')!, first).length, 'the tag in the added node plays').toBeGreaterThan(0);
    expect(playedOn(link, first), 'the link rides').toHaveLength(0);
    got.stop();
  });
  test('after it closed a shift plays nothing, and the observer and the fonts listener are gone', async () => {
    const { screen, below, lift } = tall();
    const removed = vi.spyOn(fonts, 'removeEventListener');
    const got = enterScreen(feel, screen, 'full');
    press(screen.querySelector('button')!);
    await expect(got.ended).resolves.toBeUndefined();
    expect(watchers, 'the screen was watched').toHaveLength(1);
    expect(watchers[0]!.disconnected).toBe(true);
    expect(removed).toHaveBeenCalledWith('loadingdone', expect.any(Function));
    const count = anims.length;
    lift();
    shift();
    fonts.dispatchEvent(new Event('loadingdone'));
    expect(anims).toHaveLength(count);
    expect(playedOn(below, 0)).toHaveLength(0);
  });
  test('stop disconnects it, and under Off nothing is watched', () => {
    const got = enterScreen(feel, tall().screen, 'full');
    got.stop();
    expect(watchers, 'the screen was watched').toHaveLength(1);
    expect(watchers[0]!.disconnected).toBe(true);
    watchers.length = 0;
    enterScreen(null, tall().screen, 'full').stop();
    expect(watchers).toHaveLength(0);
  });
  test('where there is no ResizeObserver, and no document.fonts, it goes without them', () => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'fonts');
    expect(() => enterScreen(feel, tall().screen, 'full').stop()).not.toThrow();
  });
});
