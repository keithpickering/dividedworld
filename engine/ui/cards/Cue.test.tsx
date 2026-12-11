/**
 * The cue beyond its acceptance test (the effect-cues plan, Task 4): each gesture draws its own parts, and a drawing that animates
 * leaves its last frame standing in the stylesheet (the still frame reduced motion and Motion Off show).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { Cue, CUE_GESTURES, type CueGesture } from './Cue.tsx';

const PARTS: Record<CueGesture, readonly string[]> = {
  scrub: ['kb-g-sa-p', 'kb-g-sa-dot'],
  peel: ['kb-g-pa-r'],
  tap: ['kb-g-t-dot', 'kb-g-tb-r1', 'kb-g-tb-r2'],
  sweep: ['kb-g-wc-1', 'kb-g-wc-2', 'kb-g-wc-3'],
  turn: ['kb-g-uc-n', 'kb-g-uc-1', 'kb-g-uc-2', 'kb-g-uc-3'],
  type: ['kb-g-ya-1', 'kb-g-ya-2', 'kb-g-ya-3'],
  catch: ['kb-g-c-t1', 'kb-g-c-t2', 'kb-g-c-t3', 'kb-g-ca-ring', 'kb-g-c-dot'],
};

const DRAWN: Record<CueGesture, string> = {
  scrub: "<svg class=\"kb-g\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" data-kb-gesture=\"scrub\"><path class=\"kb-g-d kb-g-sa-p\" pathLength=\"1\" d=\"M2.5 13.5q2.125-7 4.25 0t4.25 0 4.25 0 4.25 0\"></path><circle class=\"kb-g-f kb-g-al kb-g-sa-dot\" r=\"2\" style=\"offset-path: path('M2.5 13.5q2.125-7 4.25 0t4.25 0 4.25 0 4.25 0');\"></circle></svg>",
  peel: "<svg class=\"kb-g\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" data-kb-gesture=\"peel\"><path d=\"M2.5 18H13\"></path><g class=\"kb-g-pa-r\" style=\"transform-origin: 13px 18px;\"><path d=\"M13 18h2.1\"></path><g class=\"kb-g-pa-r\" style=\"transform-origin: 15.1px 18px;\"><path d=\"M15.1 18h2.1\"></path><g class=\"kb-g-pa-r\" style=\"transform-origin: 17.2px 18px;\"><path d=\"M17.2 18h2.1\"></path><g class=\"kb-g-pa-r\" style=\"transform-origin: 19.3px 18px;\"><path d=\"M19.3 18h2.1\"></path><g class=\"kb-g-pa-r\" style=\"transform-origin: 21.4px 18px;\"><path d=\"M21.4 18h2.1\"></path></g></g></g></g></g></svg>",
  tap: "<svg class=\"kb-g\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" data-kb-gesture=\"tap\"><circle class=\"kb-g-pc kb-g-tb-r2\" cx=\"12\" cy=\"12\" r=\"10\"></circle><circle class=\"kb-g-pc kb-g-tb-r1\" cx=\"12\" cy=\"12\" r=\"6\"></circle><circle class=\"kb-g-f kb-g-pc kb-g-t-dot\" cx=\"12\" cy=\"12\" r=\"2.6\"></circle></svg>",
  sweep: "<svg class=\"kb-g\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" data-kb-gesture=\"sweep\"><path class=\"kb-g-d kb-g-wc-1\" pathLength=\"1\" d=\"M3 7.5c4-2 7 2 11 0\"></path><path class=\"kb-g-d kb-g-wc-2\" pathLength=\"1\" d=\"M6 12.5c4-2 8 2 15-.5\"></path><path class=\"kb-g-d kb-g-wc-3\" pathLength=\"1\" d=\"M3 17.5c4-2 7 2 12 0\"></path></svg>",
  turn: "<svg class=\"kb-g\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" data-kb-gesture=\"turn\"><circle cx=\"12\" cy=\"14.5\" r=\"5.5\"></circle><path class=\"kb-g-uc-n\" d=\"M12 14.5v-3.6\"></path><circle class=\"kb-g-f kb-g-uc-1\" cx=\"4.4\" cy=\"9.2\" r=\"1.3\"></circle><circle class=\"kb-g-f kb-g-uc-2\" cx=\"12\" cy=\"4.8\" r=\"1.3\"></circle><circle class=\"kb-g-f kb-g-uc-3\" cx=\"19.6\" cy=\"9.2\" r=\"1.3\"></circle></svg>",
  type: "<svg class=\"kb-g\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" data-kb-gesture=\"type\"><rect class=\"kb-g-ya-k kb-g-ya-1\" x=\"1.5\" y=\"9.5\" width=\"5\" height=\"5\" rx=\"1\"></rect><rect class=\"kb-g-ya-k kb-g-ya-2\" x=\"9.5\" y=\"9.5\" width=\"5\" height=\"5\" rx=\"1\"></rect><rect class=\"kb-g-ya-k kb-g-ya-3\" x=\"17.5\" y=\"9.5\" width=\"5\" height=\"5\" rx=\"1\"></rect></svg>",
  catch: "<svg class=\"kb-g\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" data-kb-gesture=\"catch\"><circle class=\"kb-g-f kb-g-c-t1\" cx=\"6.2\" cy=\"4.9\" r=\"0.8\"></circle><circle class=\"kb-g-f kb-g-c-t2\" cx=\"9.3\" cy=\"6\" r=\"1\"></circle><circle class=\"kb-g-f kb-g-c-t3\" cx=\"11.9\" cy=\"8.4\" r=\"1.2\"></circle><circle class=\"kb-g-pc kb-g-ca-ring\" cx=\"14\" cy=\"13\" r=\"5.8\"></circle><circle class=\"kb-g-f kb-g-al kb-g-c-dot\" r=\"2.2\" style=\"offset-path: path('M3.5 5C8 4 12.5 7 14 13');\"></circle></svg>",
};

const css = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'cue.css'), 'utf8');

describe('the drawings', () => {
  test.each(CUE_GESTURES)('%s draws its own parts and none of another gesture\'s', (gesture) => {
    const { container } = renderInWorld(<Cue id="w" words="Words" gesture={gesture} onClose={() => {}} />);
    const svg = container.querySelector('svg')!;
    for (const part of PARTS[gesture]) expect(svg.querySelector(`.${part}`), part).not.toBeNull();
    for (const other of CUE_GESTURES.filter((g) => g !== gesture)) for (const part of PARTS[other]) expect(svg.querySelector(`.${part}`), part).toBeNull();
  });

  test('peel nests five segments, each turned about its own start', () => {
    const { container } = renderInWorld(<Cue id="w" words="Words" gesture="peel" onClose={() => {}} />);
    const turned = container.querySelectorAll('g.kb-g-pa-r');
    expect(turned).toHaveLength(5);
    expect((turned[1] as SVGElement).style.transformOrigin).toBe('15.1px 18px');
  });

  test('scrub and catch place their dot with an offset path', () => {
    for (const [gesture, dot] of [['scrub', 'kb-g-sa-dot'], ['catch', 'kb-g-c-dot']] as const) {
      const { container } = renderInWorld(<Cue id="w" words="Words" gesture={gesture} onClose={() => {}} />);
      expect((container.querySelector(`.${dot}`) as SVGElement).style.offsetPath).toMatch(/^path\('M/);
    }
  });
});

describe('the stylesheet', () => {
  test('it is the glass\'s and says so on its first line', () => {
    expect(css.split('\n')[0]).toBe('/* world: glass */');
  });

  test('every part of every gesture is animated, and none uses a non-scaling stroke', () => {
    for (const parts of Object.values(PARTS)) for (const part of parts) expect(css, part).toContain(`.${part}`);
    expect(css).not.toContain('vector-effect');
  });

  test('the entrance never clips the cue: clip-path stops a press (the close is hit-tested through it), so the unroll is a mask', () => {
    expect(css).not.toMatch(/clip-path/u);
    for (const name of ['kb-cue-in', 'kb-cue-up']) expect(css, name).toMatch(new RegExp(`@keyframes ${name} \\{[^@]*mask-size`, 'u'));
    expect(css).toMatch(/\.kb-cue \{[^}]*mask-image:[^}]*mask-clip: no-clip;[^}]*animation: kb-cue-in /u);
  });

  test('reduced motion and Motion Off each set animation none on the drawing and its parts, in a block of their own', () => {
    const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((m) => ({ selector: m[1]!.replace(/\s+/gu, ' ').trim(), body: m[2]!.trim() }));
    const still = blocks.filter((b) => b.body === 'animation: none;');
    expect(still.map((b) => b.selector)).toEqual([
      ":root:not([data-kb-motion='full']) .kb-g, :root:not([data-kb-motion='full']) .kb-g *",
      ":root[data-kb-motion='reduce'] .kb-g, :root[data-kb-motion='reduce'] .kb-g *",
      /* The box's own entrance (Task 5) is off in Motion Off; under reduced motion it is a short fade, not none. */
      ":root[data-kb-motion='reduce'] .kb-cue, :root[data-kb-motion='reduce'] .kb-cue[data-kb-side='above']",
    ]);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*:root:not\(\[data-kb-motion='full'\]\) \.kb-g,/u);
  });
});

describe('the whole cue', () => {
  const show = (gesture: CueGesture = 'scrub', side?: 'left' | 'above') => renderInWorld(<Cue id="w" words="Words" gesture={gesture} {...(side ? { side } : {})} onClose={() => {}} />).container;

  test.each(CUE_GESTURES)('%s draws exactly the markup the bench chose', (gesture) => {
    expect(show(gesture).querySelector('svg')!.outerHTML).toBe(DRAWN[gesture]);
  });

  test('the side lands on the root as data-kb-side, left unless told', () => {
    expect(show().querySelector('[data-kb-cue]')!.getAttribute('data-kb-side')).toBe('left');
    expect(show('scrub', 'above').querySelector('[data-kb-cue]')!.getAttribute('data-kb-side')).toBe('above');
  });

  test('the parts wear their classes, and the rule, the tail and the cross are hidden from a reader', () => {
    const root = show().querySelector('[data-kb-cue]')!;
    expect(root.className).toBe('kb-cue');
    expect(root.querySelector('#w')!.className).toBe('kb-cue-words');
    const rule = root.querySelector('.kb-cue-rule')!;
    const tail = root.querySelector('.kb-cue-tail')!;
    expect(rule.getAttribute('aria-hidden')).toBe('true');
    expect(tail.getAttribute('aria-hidden')).toBe('true');
    const button = root.querySelector('button')!;
    expect(button.className).toBe('kb-cue-close');
    expect(button.querySelector('span')!.getAttribute('aria-hidden')).toBe('true');
    expect(button.textContent).toBe('✕');
  });

  test('the drawing is not focusable and its box is 24 by 24', () => {
    const svg = show().querySelector('svg')!;
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
  });
});
