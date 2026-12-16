/**
 * Whoops!'s drawn cursor (refinements design section 8; plan Task 8). It is a `.test.tsx` file, whatever it holds, because
 * `test:engine` runs every `.test.ts` under plain node, which has no DOM and so no `document` to draw a sponge into.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { seededRng } from '../../../../engine/ui/chance.ts';
import { existsSync, readFileSync } from 'node:fs';
import { CAN_SHEET } from '../graffiti/can-sheet.ts';
import { cursor, IDLE_MS } from './cursor.ts';

const FINE = '(hover: hover) and (pointer: fine)';
let fine = true;
let host: HTMLElement;
/** The frames asked for and not yet run, by id: a stub that hands out increasing ids, as a browser does. */
let pending: Map<number, (t: number) => void>;
let nextId = 1;

/** The cursor's `over`, with the draw a test that places no drop does not care about. */
const over = (el: HTMLElement, e: Parameters<typeof cursor.over>[1], want: Parameters<typeof cursor.over>[2], ink?: string) => cursor.over(el, e, want, ink, seededRng('cursor-test'));
const mouse = (x = 100, y = 100, pointerType = 'mouse') => ({ clientX: x, clientY: y, pointerType });
const sponge = () => document.querySelector<HTMLElement>('[data-kb-cursor="sponge"]');
const pen = () => document.querySelector<HTMLElement>('[data-kb-cursor="pen"]');
const can = () => document.querySelector<HTMLElement>('[data-kb-cursor="can"]');
const shown = (el: Element | null) => el !== null && !el.hasAttribute('hidden');

beforeEach(() => {
  vi.useFakeTimers();
  fine = true;
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === FINE ? fine : false, media: query, addEventListener() {}, removeEventListener() {} }));
  pending = new Map();
  nextId = 1;
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => { const id = nextId++; pending.set(id, cb); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { pending.delete(id); });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  document.documentElement.removeAttribute('data-kb-motion');
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(() => {
  cursor.leave(host);
  vi.runAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  host.remove();
});

/** Runs the oldest frame asked for, as the browser would, at time t. */
function runFrame(t: number): void {
  const first = pending.entries().next().value;
  if (!first) throw new Error('no frame is waiting');
  pending.delete(first[0]);
  first[1](t);
}

/** A 2D context that records what is drawn and accepts everything else. */
function recordingContext() {
  const calls: string[] = [];
  const ctx: Record<string, unknown> = {};
  for (const m of ['setTransform', 'clearRect', 'drawImage', 'beginPath', 'moveTo', 'bezierCurveTo', 'arc', 'closePath', 'fill', 'stroke', 'ellipse']) {
    ctx[m] = vi.fn(() => { calls.push(m); });
  }
  ctx.createLinearGradient = () => ({ addColorStop() {} });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, fns: ctx as Record<string, ReturnType<typeof vi.fn>> };
}

/** Frames of 16ms, enough of them that a rate of about two a second would show. */
function frames(count: number, from = 1000): number {
  let t = from;
  for (let i = 0; i < count; i++) { t += 16; cursor.tick(t); }
  return t;
}

describe('the sponge', () => {
  test('a mouse over ink shows the sponge and hides the system cursor on the host', () => {
    over(host, mouse(), 'sponge');
    expect(shown(sponge())).toBe(true);
    expect(host.style.cursor).toBe('none');
    expect(sponge()?.getAttribute('aria-hidden')).toBe('true');
    expect(sponge()?.style.pointerEvents).toBe('none');
  });

  test('over a lifted element, where the mode is null, it shows neither and leaves the cursor alone', () => {
    over(host, mouse(), 'sponge');
    over(host, mouse(), null);
    expect(shown(sponge())).toBe(false);
    expect(shown(pen())).toBe(false);
    expect(host.style.cursor).toBe('');
    const other = document.createElement('div');
    other.style.cursor = 'help';
    document.body.append(other);
    over(other, mouse(), null);
    expect(other.style.cursor).toBe('help');
    other.remove();
  });

  test('a touch or a pen pointer never shows it', () => {
    for (const type of ['touch', 'pen']) {
      over(host, mouse(5, 5, type), 'sponge');
      expect(sponge()).toBeNull();
      expect(host.style.cursor).toBe('');
    }
  });

  test('without a fine pointer it never shows', () => {
    fine = false;
    over(host, mouse(), 'sponge');
    expect(sponge()).toBeNull();
    expect(host.style.cursor).toBe('');
  });

  test('it follows the pointer and squishes while pressed', () => {
    over(host, mouse(100, 100), 'sponge');
    over(host, mouse(130, 140), 'sponge');
    // The hot spot is the rendered sponge's middle, (30, 22.5) of its 60 by 45.
    expect(sponge()?.style.transform).toBe('translate(100px, 117.5px)');
    cursor.press(true);
    expect(sponge()?.classList.contains('kb-whoops-pressing')).toBe(true);
    cursor.press(false);
    expect(sponge()?.classList.contains('kb-whoops-pressing')).toBe(false);
  });

  describe('its sheet, warmed before the first hover', () => {
    let asked: string[];
    beforeEach(() => {
      asked = [];
      vi.stubGlobal('Image', class { set src(v: string) { asked.push(v); } decoding = ''; });
    });

    /* Warming is once a page, so this runs before the test that warms it. */
    test('on a device with no fine pointer, where the sponge never shows, warm asks for nothing', () => {
      fine = false;
      cursor.warm();
      expect(asked).toEqual([]);
    });

    test('warm asks for the sponge sheet once, however many effects mount, so the first hover never shows an empty sponge', () => {
      cursor.warm();
      cursor.warm();
      expect(asked).toHaveLength(3);
      expect(asked[0]).toMatch(/sponge-sheet.*\.webp/u);
      expect(asked.some((u) => /can-paint.*\.webp/u.test(u))).toBe(true);
      expect(asked.some((u) => /can-over.*\.webp/u.test(u))).toBe(true);
    });
  });

  describe('its pose', () => {
    /** The sheet's frame shown, as (column, row) of the 5 by 5, from the image's offset into the sheet. */
    const pose = () => {
      const img = sponge()!.querySelector('[data-kb-sponge-sheet]')!;
      return [Math.abs(Number(img.getAttribute('x'))) / 64, Math.abs(Number(img.getAttribute('y'))) / 48];
    };
    const at = (left: number, top: number, width: number, height: number) =>
      vi.spyOn(host, 'getBoundingClientRect').mockReturnValue({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} } as DOMRect);

    test('follows the pointer across the post: its corners are the sheet\'s corners, its middle the middle', () => {
      vi.stubGlobal('innerHeight', 1000);
      at(100, 100, 400, 200);
      over(host, mouse(100, 100), 'sponge');
      expect(pose()).toEqual([0, 0]);
      over(host, mouse(500, 300), 'sponge');
      expect(pose()).toEqual([4, 4]);
      over(host, mouse(300, 200), 'sponge');
      expect(pose()).toEqual([2, 2]);
      // Three quarters across and one quarter down: column 3, row 1.
      over(host, mouse(400, 150), 'sponge');
      expect(pose()).toEqual([3, 1]);
    });

    test('a post taller than the window is measured by its part on screen, so every row is reachable', () => {
      vi.stubGlobal('innerHeight', 800);
      at(0, -1000, 400, 3000);
      over(host, mouse(200, 0), 'sponge');
      expect(pose()).toEqual([2, 0]);
      over(host, mouse(200, 800), 'sponge');
      expect(pose()).toEqual([2, 4]);
    });

    test('a pointer past the post\'s edge keeps the edge\'s pose', () => {
      vi.stubGlobal('innerHeight', 1000);
      at(100, 100, 400, 200);
      over(host, mouse(40, 900), 'sponge');
      expect(pose()).toEqual([0, 4]);
    });
  });

  test('leaving the host restores the system cursor it had', () => {
    host.style.cursor = 'crosshair';
    over(host, mouse(), 'sponge');
    expect(host.style.cursor).toBe('none');
    cursor.leave(host);
    expect(host.style.cursor).toBe('crosshair');
    expect(shown(sponge())).toBe(false);
  });

  test('another host taking the cursor gives the first host its own back', () => {
    const second = document.createElement('div');
    document.body.append(second);
    over(host, mouse(), 'sponge');
    over(second, mouse(), 'sponge');
    expect(host.style.cursor).toBe('');
    expect(second.style.cursor).toBe('none');
    cursor.leave(host);
    expect(second.style.cursor).toBe('none');
    cursor.leave(second);
    second.remove();
  });

  test('the drawn elements are removed once no host has used them for a while', () => {
    over(host, mouse(), 'sponge');
    cursor.leave(host);
    expect(sponge()).not.toBeNull();
    vi.advanceTimersByTime(IDLE_MS + 10);
    expect(sponge()).toBeNull();
    expect(document.querySelector('[data-kb-cursor="drips"]')).toBeNull();
    over(host, mouse(), 'sponge');
    expect(shown(sponge())).toBe(true);
  });
});

describe('the pen', () => {
  test('shows in the ink\'s color in place of the sponge', () => {
    over(host, mouse(), 'sponge');
    over(host, mouse(), 'pen', '#c0392b');
    expect(shown(pen())).toBe(true);
    expect(shown(sponge())).toBe(false);
    expect(pen()?.style.getPropertyValue('--kb-pen-ink')).toBe('#c0392b');
    expect(pen()?.getAttribute('aria-hidden')).toBe('true');
    expect(host.style.cursor).toBe('none');
  });

  test('its tip is at the pointer', () => {
    over(host, mouse(200, 150), 'pen', '#000');
    const tip = pen()!;
    const dx = Number(tip.dataset.kbTipX), dy = Number(tip.dataset.kbTipY);
    expect(tip.style.transform).toBe(`translate(${200 - dx}px, ${150 - dy}px)`);
  });

  test('sheds no drips', () => {
    over(host, mouse(), 'pen', '#000');
    frames(300);
    expect(cursor.drips()).toBe(0);
  });
});

describe('the can', () => {
  const posOf = () => can()!.style.getPropertyValue('--kb-can-pos');
  /** The sheet's cell shown, as (column, row) of the 5 by 5, from the position the cursor writes (a share of the sheet's travel). */
  const cell = () => posOf().split(' ').map((v) => Math.round(parseFloat(v) / 25));
  const at = (left: number, top: number, width: number, height: number) =>
    vi.spyOn(host, 'getBoundingClientRect').mockReturnValue({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} } as DOMRect);

  test('shows in the color of the can held, in place of the sponge and the pen, one element of two layers', () => {
    over(host, mouse(), 'sponge');
    over(host, mouse(), 'can', '#ff3d9a');
    expect(shown(can())).toBe(true);
    expect(shown(sponge())).toBe(false);
    expect(shown(pen())).toBe(false);
    expect(can()?.style.getPropertyValue('--kb-can-color')).toBe('#ff3d9a');
    expect(can()?.getAttribute('aria-hidden')).toBe('true');
    expect(can()?.style.pointerEvents).toBe('none');
    expect(can()?.classList.contains('kb-graffiti-canart')).toBe(true);
    expect(can()?.querySelector('svg, g')).toBeNull();
    expect(host.style.cursor).toBe('none');
  });

  test('its cell follows the pointer across the post, as the sponge\'s does', () => {
    vi.stubGlobal('innerHeight', 1000);
    at(100, 100, 400, 200);
    over(host, mouse(100, 100), 'can', '#000');
    expect(cell()).toEqual([0, 0]);
    over(host, mouse(500, 300), 'can', '#000');
    expect(cell()).toEqual([4, 4]);
    over(host, mouse(300, 300), 'can', '#000');
    expect(cell()).toEqual([2, 4]);
    over(host, mouse(400, 150), 'can', '#000');
    expect(cell()).toEqual([3, 1]);
  });

  test('the cell is written only when it changes', () => {
    vi.stubGlobal('innerHeight', 1000);
    at(100, 100, 400, 200);
    over(host, mouse(100, 100), 'can', '#000');
    const writes = vi.spyOn(can()!.style, 'setProperty');
    over(host, mouse(105, 103), 'can', '#000');
    over(host, mouse(110, 106), 'can', '#000');
    expect(writes.mock.calls.filter(([name]) => name === '--kb-can-pos')).toEqual([]);
    over(host, mouse(500, 300), 'can', '#000');
    expect(writes.mock.calls.filter(([name]) => name === '--kb-can-pos')).toHaveLength(1);
  });

  test('its nozzle is at the pointer: the hot spot is the sheet\'s tip at 72 px a cell', () => {
    over(host, mouse(200, 150), 'can', '#000');
    const el = can()!;
    expect(Number(el.dataset.kbTipX)).toBeCloseTo(CAN_SHEET.tip.x * 72);
    expect(Number(el.dataset.kbTipY)).toBeCloseTo(CAN_SHEET.tip.y * 72);
    expect(el.style.transform).toBe(`translate(${200 - CAN_SHEET.tip.x * 72}px, ${150 - CAN_SHEET.tip.y * 72}px)`);
  });

  test('its two layers are masked with both the standard and the -webkit- property, at 500% of the sheet, and keep their color under forced colors', () => {
    const css = readFileSync('instances/divided-world/cards/graffiti/graffiti.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
    const rule = /\.kb-graffiti-canart::before\s*\{([^}]*)\}/u.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/(?<!-)mask-image:\s*url\([^)]*can-paint\.webp/u);
    expect(rule).toMatch(/-webkit-mask-image:\s*url\([^)]*can-paint\.webp/u);
    expect(rule).toMatch(/(?<!-)mask-size:\s*500% 500%/u);
    expect(rule).toMatch(/-webkit-mask-size:\s*500% 500%/u);
    expect(rule).toMatch(/background-color:\s*var\(--kb-can-color/u);
    expect(/\.kb-graffiti-canart\s*\{[^}]*forced-color-adjust:\s*none/u.test(css)).toBe(true);
    expect(css).toMatch(/\.kb-graffiti-canart::after\s*\{[^}]*can-over\.webp[^}]*500% 500%/u);
    expect(css).not.toMatch(/blend/u);
  });

  test('can.svg.ts is gone', () => {
    expect(existsSync('instances/divided-world/cards/graffiti/can.svg.ts')).toBe(false);
    expect(readFileSync('instances/divided-world/cards/whoops/cursor.ts', 'utf8')).not.toMatch(/can\.svg/u);
  });

  test('the next can shown takes the color it is given, and the sponge comes back in its place', () => {
    over(host, mouse(), 'can', '#ff3d9a');
    over(host, mouse(), 'can', '#14b8a6');
    expect(can()?.style.getPropertyValue('--kb-can-color')).toBe('#14b8a6');
    over(host, mouse(), 'sponge');
    expect(shown(can())).toBe(false);
    expect(shown(sponge())).toBe(true);
  });

  test('a touch or a pen pointer never shows it', () => {
    over(host, mouse(100, 100, 'touch'), 'can', '#000');
    over(host, mouse(100, 100, 'pen'), 'can', '#000');
    expect(can()).toBeNull();
  });

  test('sheds no drips', () => {
    over(host, mouse(), 'can', '#000');
    cursor.press(true);
    frames(300);
    expect(cursor.drips()).toBe(0);
    cursor.press(false);
  });

  test('puffs spray while pressed and not otherwise, and the puffs thin out once it lets go', () => {
    over(host, mouse(), 'can', '#ff3d9a');
    const rest = frames(60);
    expect(cursor.puffs()).toBe(0);
    cursor.press(true);
    const t = frames(40, rest);
    expect(cursor.puffs()).toBeGreaterThan(0);
    cursor.press(false);
    frames(80, t);
    expect(cursor.puffs()).toBe(0);
  });

  test('puffs are drawn on the cursor\'s canvas in the can\'s color', () => {
    const { ctx, fns } = recordingContext();
    const styles: unknown[] = [];
    Object.defineProperty(ctx, 'fillStyle', { set: (v: unknown) => { styles.push(v); }, get: () => '' });
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(ctx);
    over(host, mouse(), 'can', '#ff3d9a');
    fns.arc!.mockClear();
    fns.fill!.mockClear();
    styles.length = 0;
    cursor.press(true);
    frames(40);
    expect(fns.arc!.mock.calls.length).toBeGreaterThan(0);
    expect(fns.fill!.mock.calls.length).toBeGreaterThan(0);
    expect(styles).toContain('#ff3d9a');
    cursor.press(false);
  });

  test('under reduced motion the can still shows and no puff is made', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    over(host, mouse(), 'can', '#000');
    expect(shown(can())).toBe(true);
    cursor.press(true);
    frames(120);
    expect(cursor.puffs()).toBe(0);
    cursor.press(false);
  });

  test('the can does not squish the sponge: pressing marks no sponge', () => {
    over(host, mouse(), 'can', '#000');
    cursor.press(true);
    expect(sponge()?.classList.contains('kb-whoops-pressing') ?? false).toBe(false);
    cursor.press(false);
  });
});


describe('the drips', () => {
  test('a sponge at rest sheds drops, more while pressed', () => {
    over(host, mouse(), 'sponge');
    cursor.tick(1000);
    frames(125); // two seconds of 16ms frames
    const rest = cursor.drips();
    expect(rest).toBeGreaterThan(0);
    cursor.press(true);
    const t = frames(125, 3000);
    expect(cursor.drips()).toBeGreaterThan(rest);
    frames(80, t); // 0.9s and more later, the drops have fallen away
    cursor.press(false);
  });

  test('under reduced motion the sponge shows, squishes not, and no drop is spawned', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    over(host, mouse(), 'sponge');
    expect(shown(sponge())).toBe(true);
    cursor.press(true);
    expect(sponge()?.classList.contains('kb-whoops-pressing')).toBe(false);
    cursor.tick(1000);
    frames(300);
    expect(cursor.drips()).toBe(0);
    cursor.press(false);
  });
});

describe('the frame loop', () => {
  test('it stops when nothing is shown and no drop is falling, and starts again when a cursor shows', () => {
    over(host, mouse(), 'sponge');
    expect(pending.size).toBe(1);
    cursor.leave(host);
    runFrame(1000);
    expect(pending.size).toBe(0);
    over(host, mouse(), 'sponge');
    expect(pending.size).toBe(1);
  });

  test('it runs on while drops fall after the cursor is gone, then stops', () => {
    over(host, mouse(), 'sponge');
    let t = 1000;
    runFrame(t);
    for (let i = 0; i < 125; i++) runFrame(t += 16);
    expect(cursor.drips()).toBeGreaterThan(0);
    cursor.leave(host);
    runFrame(t += 16);
    expect(pending.size).toBe(1);
    for (let i = 0; i < 100 && pending.size; i++) runFrame(t += 16);
    expect(cursor.drips()).toBe(0);
    expect(pending.size).toBe(0);
  });

  test('a host removed from the page while it holds the cursor releases it', () => {
    host.style.cursor = 'crosshair';
    over(host, mouse(), 'sponge');
    host.remove();
    runFrame(1000);
    expect(shown(sponge())).toBe(false);
    expect(host.style.cursor).toBe('crosshair');
    let t = 1000;
    for (let i = 0; i < 100 && pending.size; i++) runFrame(t += 16);
    expect(pending.size).toBe(0);
  });
});

describe('drawing', () => {
  test('drips and puffs are placed by the generator the effect hands over, and Math.random is never read', () => {
    const read = vi.spyOn(Math, 'random');
    const drawnWith = (mode: 'sponge' | 'can') => {
      const { ctx, fns } = recordingContext();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
      /* A generator that always says one half: a drop is put at the pointer (no sideways offset), a puff leaves at half a turn. */
      cursor.over(host, mouse(100, 100), mode, '#ff3d9a', () => 0.5);
      cursor.press(true);
      let t = 1000;
      runFrame(t);
      for (let i = 0; i < 60; i++) runFrame(t += 16);
      const got = mode === 'sponge' ? fns.drawImage!.mock.calls.map((c) => ({ x: c[1] as number, r: (c[3] as number) / 2 })) : fns.arc!.mock.calls.filter((c) => c[2] !== 9).map((c) => ({ x: c[0] as number, y: c[1] as number, r: c[2] as number }));
      cursor.press(false);
      cursor.leave(host);
      vi.runAllTimers();
      return got;
    };
    const drops = drawnWith('sponge');
    expect(drops.length).toBeGreaterThan(0);
    for (const d of drops) expect(d.x + d.r, 'a drop starts at the pointer and falls straight').toBeCloseTo(100, 6);
    const puffs = drawnWith('can');
    expect(puffs.length).toBeGreaterThan(0);
    for (const p of puffs) expect(p, 'a puff leaves at half a turn, along the pointer\'s row').toMatchObject({ y: expect.closeTo(100, 6), r: expect.closeTo(1.9, 6) });
    expect(read).not.toHaveBeenCalled();
  });

  test('drips are drawn, the canvas follows the window and the pixel ratio, and a frame whose draw throws does not stop the loop', () => {
    const { ctx, calls, fns } = recordingContext();
    vi.stubGlobal('devicePixelRatio', 2);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    over(host, mouse(), 'sponge');
    const drips = document.querySelector<HTMLCanvasElement>('[data-kb-cursor="drips"]')!;
    expect(drips.width).toBe(innerWidth * 2);
    expect(drips.height).toBe(innerHeight * 2);
    let t = 1000;
    runFrame(t);
    for (let i = 0; i < 125; i++) runFrame(t += 16);
    expect(cursor.drips()).toBeGreaterThan(0);
    expect(calls).toContain('drawImage');
    expect(calls).toContain('clearRect');
    vi.stubGlobal('devicePixelRatio', 1);
    runFrame(t += 16);
    expect(drips.width).toBe(innerWidth);
    expect(drips.height).toBe(innerHeight);
    fns.drawImage!.mockImplementationOnce(() => { throw new Error('draw failed'); });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    runFrame(t += 16);
    expect(log).toHaveBeenCalledOnce();
    expect(pending.size).toBe(1);
    const before = fns.drawImage!.mock.calls.length;
    runFrame(t += 16);
    expect(fns.drawImage!.mock.calls.length).toBeGreaterThan(before);
  });
});

describe('without matchMedia', () => {
  test('over() shows nothing and throws nothing', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(() => over(host, mouse(), 'sponge')).not.toThrow();
    expect(sponge()).toBeNull();
    expect(host.style.cursor).toBe('');
  });
});

describe('rate and cleanup', () => {
  test('a sponge at rest sheds about 1.8 drops a second', () => {
    over(host, mouse(), 'sponge');
    cursor.tick(1000);
    let t = frames(100, 1000); // one second for the pointer's earlier speed and the first drops to settle
    let live = 0;
    for (let i = 0; i < 625; i++) { t += 16; cursor.tick(t); live += cursor.drips() * 0.016; }
    // Each drop lives 0.9s, so drop-seconds in the air over ten seconds, divided by 0.9, is how many were shed.
    const shed = live / 0.9;
    expect(shed).toBeGreaterThanOrEqual(14);
    expect(shed).toBeLessThanOrEqual(22);
  });

  test('the idle timer is cleared when a host returns before it fires', () => {
    over(host, mouse(), 'sponge');
    cursor.leave(host);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(IDLE_MS - 100);
    over(host, mouse(), 'sponge');
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(IDLE_MS * 2);
    expect(shown(sponge())).toBe(true);
  });

  test('disposing removes the resize listener and the pending frame', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    over(host, mouse(), 'sponge');
    const added = add.mock.calls.find((c) => c[0] === 'resize')?.[1];
    expect(added).toBeTypeOf('function');
    cursor.leave(host);
    vi.advanceTimersByTime(IDLE_MS + 10);
    expect(sponge()).toBeNull();
    expect(remove.mock.calls.some((c) => c[0] === 'resize' && c[1] === added)).toBe(true);
    expect(pending.size).toBe(0);
  });
});
