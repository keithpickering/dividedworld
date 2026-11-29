import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { JOLT, jolt, joltFrames } from './jolt.ts';

type Call = { readonly el: Element; readonly frames: Keyframe[]; readonly opts: KeyframeAnimationOptions; readonly cancel: ReturnType<typeof vi.fn> };
let calls: Call[] = [];
const original = Element.prototype.animate;

/** The page: four marked parts and an unmarked fixed div (the glass's kind). */
function page() {
  document.body.innerHTML = `<header data-kb-jolt></header><nav data-kb-jolt></nav><main data-kb-jolt></main><footer data-kb-jolt></footer><div style="position:fixed" class="glass"></div>`;
}

beforeEach(() => {
  calls = [];
  Element.prototype.animate = function (this: Element, frames: Keyframe[], opts: KeyframeAnimationOptions) {
    const cancel = vi.fn();
    calls.push({ el: this, frames, opts, cancel });
    return { cancel } as unknown as Animation;
  } as unknown as typeof Element.prototype.animate;
  document.documentElement.removeAttribute('data-kb-motion');
  page();
});
afterEach(() => {
  Element.prototype.animate = original;
  document.documentElement.removeAttribute('data-kb-motion');
  document.body.innerHTML = '';
});

const dy = (f: Keyframe) => Number(/translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(String(f.transform))![2]);

describe('joltFrames', () => {
  test('starts and ends at rest, with two frames per bounce between', () => {
    const f = joltFrames();
    expect(f).toHaveLength(2 * JOLT.bounces + 2);
    expect(f[0]!.transform).toBe('translate(0px, 0px)');
    expect(f.at(-1)!.transform).toBe('translate(0px, 0px)');
  });
  test('its offsets alternate in sign, shrink, and stay under the amplitude', () => {
    const ys = joltFrames().slice(1, -1).map(dy);
    expect(Math.max(...ys.map(Math.abs))).toBeLessThan(JOLT.amplitudePx);
    ys.forEach((y, i) => {
      expect(Math.sign(y)).toBe(i % 2 === 0 ? 1 : -1);
      if (i > 0) expect(Math.abs(y)).toBeLessThan(Math.abs(ys[i - 1]!));
    });
  });
  test('moves sideways a quarter as far as up and down, the other way', () => {
    const [first] = joltFrames().slice(1);
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(String(first!.transform))!;
    expect(Number(m[1])).toBeCloseTo(-Number(m[2]) * JOLT.side, 1);
  });
});

describe('jolt', () => {
  test('animates exactly the marked parts, 260ms linear, with no fill', () => {
    jolt();
    expect(calls.map((c) => c.el.tagName)).toEqual(['HEADER', 'NAV', 'MAIN', 'FOOTER']);
    for (const c of calls) {
      expect(c.opts.duration).toBe(260);
      expect(c.opts.easing).toBe('linear');
      expect(c.opts).not.toHaveProperty('fill');
    }
  });
  test('does nothing under reduced motion', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    jolt();
    expect(calls).toHaveLength(0);
  });
  test('does nothing, and throws nothing, where animate is not a function', () => {
    (Element.prototype as { animate?: unknown }).animate = undefined;
    expect(() => jolt()).not.toThrow();
    expect(calls).toHaveLength(0);
  });
  test('a second jolt cancels every animation of the first before starting its own', () => {
    jolt();
    const first = [...calls];
    jolt();
    expect(calls).toHaveLength(8);
    for (const c of first) expect(c.cancel).toHaveBeenCalledTimes(1);
    expect(calls.slice(4).every((c) => c.cancel.mock.calls.length === 0)).toBe(true);
  });
});
