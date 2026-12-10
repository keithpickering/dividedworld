/**
 * The seam (the glass look plan, Task 5; the glass language design, section 7): one line along the menu bar's foot and the HUD's top edge,
 * its stroke a gradient in user space from the dim ends through the mid and the neon text color to the hot spot, with a blurred bloom as wide
 * as the hot span only. The light moves the gradient's two ends and the bloom by setting attributes, with no render.
 */
import { act, render } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { Profiler } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Light, LightWrite } from './light.ts';
import { Seam } from './Seam.tsx';

const css = fs.readFileSync(path.join(__dirname, 'base.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** The rules outside the forced-colors block, whose seam rules would otherwise be found first. */
const plain = css.replace(/@media \(forced-colors: active\)\s*\{[\s\S]*?\n\}/, '');
const decl = (selector: string, prop: string): string | undefined => {
  const rule = new RegExp(`(?:^|\\n|,)\\s*${selector.replace(/[.[\]]/g, '\\$&')}\\s*[,{][^}]*?\\{?([^}]*)\\}`).exec(plain);
  return new RegExp(`${prop}:\\s*([^;]+);`).exec(rule?.[1] ?? '')?.[1]?.trim();
};

/** A stand-in light: it records who registered and hands each receiver's write back to the test. */
function standIn() {
  const writes: LightWrite[] = [];
  const registered = vi.fn();
  const source: Light = { register(el, write) { registered(el); writes.push(write); return () => { writes.splice(writes.indexOf(write), 1); }; } };
  return { source, writes, registered };
}

const WIDTH = 1000;
const rect = (width: number) => ({ x: 0, y: 0, left: 0, top: 0, right: width, bottom: 6, width, height: 6, toJSON: () => ({}) }) as DOMRect;
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const gradients = (svg: Element) => {
  const [line, bloom] = Array.from(svg.querySelectorAll('linearGradient'));
  return { line: line!, bloom: bloom! };
};
const offsets = (g: Element) => Array.from(g.querySelectorAll('stop')).map((s) => Math.round(Number(s.getAttribute('offset')) * 1e6) / 1e6);
const span = (g: Element) => [Number(g.getAttribute('x1')), Number(g.getAttribute('x2'))] as const;

describe('Seam', () => {
  it('is an aria-hidden svg of one polyline on the points given, and its bloom', () => {
    const { container } = render(<Seam points="0,1 10000,1" hot={0.5} parked />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    const lines = Array.from(svg.querySelectorAll('polyline'));
    expect(lines.map((p) => p.getAttribute('points'))).toEqual(['0,1 10000,1', '0,1 10000,1']);
    expect(lines.map((p) => p.getAttribute('class'))).toEqual(['kb-glass-seam-bloom', 'kb-glass-seam-line']);
  });

  it('draws its gradient in user space, its stops classes that read the four tokens and never a color', () => {
    const { container } = render(<Seam points="0,1 10000,1" hot={0.5} parked />);
    const { line, bloom } = gradients(container.querySelector('svg')!);
    expect(line.getAttribute('gradientUnits')).toBe('userSpaceOnUse');
    expect(bloom.getAttribute('gradientUnits')).toBe('userSpaceOnUse');
    const stops = Array.from(line.querySelectorAll('stop'));
    expect(stops.map((s) => s.getAttribute('class'))).toEqual([
      'kb-glass-seam-dim', 'kb-glass-seam-mid', 'kb-glass-seam-neon', 'kb-glass-seam-hot', 'kb-glass-seam-neon', 'kb-glass-seam-mid', 'kb-glass-seam-dim',
    ]);
    for (const s of container.querySelectorAll('stop')) {
      expect(s.getAttribute('stop-color')).toBeNull();
      expect(s.getAttribute('style')).toBeNull();
    }
    expect(decl('.kb-glass-seam-dim', 'stop-color')).toBe('var(--kb-glass-seam-dim)');
    expect(decl('.kb-glass-seam-mid', 'stop-color')).toBe('var(--kb-glass-seam-mid)');
    expect(decl('.kb-glass-seam-neon', 'stop-color')).toBe('var(--kb-glass-neon-text)');
    expect(decl('.kb-glass-seam-hot', 'stop-color')).toBe('var(--kb-glass-seam-hot)');
    expect(decl('.kb-glass-seam-bloom-stop', 'stop-color')).toBe('var(--kb-glass-bloom)');
    expect(decl('.kb-glass-seam-line', 'stroke-width')).toBe('2');
    expect(decl('.kb-glass-seam-bloom', 'filter')).toMatch(/^blur\(/);
  });

  it('is one line in the text color with no bloom under the high key', () => {
    expect(css).toMatch(/:root\[data-kb-contrast='high'\] \.kb-glass-seam-line\s*\{[^}]*stroke:\s*var\(--kb-glass-text-hi\)/);
    expect(css).toMatch(/:root\[data-kb-contrast='high'\] \.kb-glass-seam-bloom\s*\{[^}]*display:\s*none/);
  });

  it('is one line in CanvasText with no bloom under forced colors', () => {
    const block = /@media \(forced-colors: active\)\s*\{([\s\S]*?)\n\}/.exec(css)![1]!;
    expect(block).toMatch(/\.kb-glass-seam-line\s*\{[^}]*stroke:\s*CanvasText/);
    expect(block).toMatch(/\.kb-glass-seam-bloom\s*\{[^}]*display:\s*none/);
  });

  it('registers nothing while parked, and its svg with the light unless', () => {
    const parked = standIn();
    render(<Seam points="0,1 10000,1" hot={0.5} parked source={parked.source} />);
    expect(parked.registered).not.toHaveBeenCalled();
    const live = standIn();
    const { container } = render(<Seam points="0,1 10000,1" hot={0.5} source={live.source} />);
    expect(live.registered).toHaveBeenCalledTimes(1);
    expect(live.registered.mock.calls[0]![0]).toBe(container.querySelector('svg'));
  });

  it('rests its hot spot at `hot` along its width, and a write moves the gradient\'s ends and the bloom with no render', () => {
    vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(WIDTH));
    const { source, writes } = standIn();
    let renders = 0;
    const { container } = render(<Profiler id="seam" onRender={() => { renders += 1; }}><Seam points="0,1 10000,1" hot={0.25} source={source} /></Profiler>);
    const { line, bloom } = gradients(container.querySelector('svg')!);
    /* The line's vector spans the line; the hot stop stands at the hot spot's share. The bloom's vector is the hot span, a fifth of the width, and blurred over it alone. */
    expect(span(line)).toEqual([0, WIDTH]);
    expect(offsets(line)).toEqual([0, 0.05, 0.15, 0.25, 0.35, 0.45, 1]);
    expect(span(bloom)).toEqual([250 - WIDTH / 10, 250 + WIDTH / 10]);
    const before = renders;
    act(() => { writes[0]!(800, 3); });
    expect(offsets(line)).toEqual([0, 0.6, 0.7, 0.8, 0.9, 0.98, 1]);
    expect(span(bloom)).toEqual([800 - WIDTH / 10, 800 + WIDTH / 10]);
    expect(renders).toBe(before);
    act(() => { writes[0]!(null); });
    expect(offsets(line)).toEqual([0, 0.05, 0.15, 0.25, 0.35, 0.45, 1]);
    expect(renders).toBe(before);
  });

  it('keeps the hot spot on the line: a light past either end rests at the end', () => {
    vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(WIDTH));
    const { source, writes } = standIn();
    const { container } = render(<Seam points="0,1 10000,1" hot={0.5} source={source} />);
    const { bloom } = gradients(container.querySelector('svg')!);
    act(() => { writes[0]!(-40, 0); });
    expect(span(bloom)[0]! + WIDTH / 10).toBe(0);
    act(() => { writes[0]!(WIDTH + 90, 0); });
    expect(span(bloom)[1]! - WIDTH / 10).toBe(WIDTH);
  });

  it('follows a new `hot` when the light is not on it', () => {
    vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(WIDTH));
    const { source } = standIn();
    const { container, rerender } = render(<Seam points="0,1 10000,1" hot={0.25} source={source} />);
    rerender(<Seam points="0,1 10000,1" hot={0.75} source={source} />);
    expect(offsets(gradients(container.querySelector('svg')!).line)[3]).toBeCloseTo(0.75, 6);
  });

  it('keeps both ends of the line dim wherever the hot spot stands, and the hot spot where it is', () => {
    vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(WIDTH));
    for (const hot of [0.05, 0.95]) {
      const { container, unmount } = render(<Seam points="0,1 10000,1" hot={hot} parked />);
      const stops = Array.from(gradients(container.querySelector('svg')!).line.querySelectorAll('stop'));
      expect(stops[0]!.getAttribute('class')).toBe('kb-glass-seam-dim');
      expect(stops[0]!.getAttribute('offset')).toBe('0');
      expect(stops.at(-1)!.getAttribute('class')).toBe('kb-glass-seam-dim');
      expect(stops.at(-1)!.getAttribute('offset')).toBe('1');
      const hotStop = stops.find((s) => s.getAttribute('class') === 'kb-glass-seam-hot')!;
      expect(Number(hotStop.getAttribute('offset'))).toBeCloseTo(hot, 6);
      /* No inner stop reaches an end, so the dim stops are what the ends are drawn in. */
      const inner = stops.slice(1, -1).map((s) => Number(s.getAttribute('offset')));
      expect(Math.min(...inner)).toBeGreaterThan(0);
      expect(Math.max(...inner)).toBeLessThan(1);
      unmount();
    }
  });

  it('holds the hot spot to the width as it is now: a light placed at 900 on a wide line is not left past the end of a narrow one', () => {
    const wide = vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(WIDTH));
    const { source, writes } = standIn();
    const { container } = render(<Seam points="0,1 10000,1" hot={0.5} source={source} />);
    const { line, bloom } = gradients(container.querySelector('svg')!);
    act(() => { writes[0]!(900, 0); });
    expect(span(bloom)).toEqual([900 - WIDTH / 10, 900 + WIDTH / 10]);
    wide.mockReturnValue(rect(400));
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(span(line)).toEqual([0, 400]);
    expect(span(bloom)[0]! + 40).toBe(400);
    expect(Number(line.querySelectorAll('stop')[3]!.getAttribute('offset'))).toBe(0.98);
  });

  it('listens to the window only where there is no ResizeObserver', () => {
    vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(WIDTH));
    const add = vi.spyOn(window, 'addEventListener');
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    render(<Seam points="0,1 10000,1" hot={0.5} parked />);
    expect(add.mock.calls.filter(([t]) => t === 'resize')).toEqual([]);
    vi.unstubAllGlobals();
    vi.stubGlobal('ResizeObserver', undefined);
    render(<Seam points="0,1 10000,1" hot={0.5} parked />);
    expect(add.mock.calls.filter(([t]) => t === 'resize')).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('gives each seam its own gradient ids', () => {
    const { container } = render(<><Seam points="0,1 10000,1" hot={0.5} parked /><Seam points="0,1 10000,1" hot={0.5} parked /></>);
    const ids = Array.from(container.querySelectorAll('linearGradient')).map((g) => g.id);
    expect(new Set(ids).size).toBe(4);
    for (const p of container.querySelectorAll('polyline')) expect(p.getAttribute('stroke')).toMatch(/^url\(#[\w-]+\)$/);
  });
});
