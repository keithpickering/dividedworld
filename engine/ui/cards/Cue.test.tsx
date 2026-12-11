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

  test('reduced motion and Motion Off set animation none on the drawing and its parts', () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*?:root:not\(\[data-kb-motion="full"\]\) \.kb-g \*[\s\S]*?animation: none/);
    expect(css).toMatch(/:root\[data-kb-motion="reduce"\] \.kb-g \*[\s\S]*?animation: none/);
  });
});
